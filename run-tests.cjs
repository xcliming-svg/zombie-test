// Run all regression tests: node run-tests.cjs (Node.js 22+, no dependencies).
const fs = require('node:fs');
const path = require('node:path');
const { availableParallelism } = require('node:os');
const { run } = require('node:test');
const { inspect } = require('node:util');

const root = __dirname;
const relative = file => file ? path.relative(root, file) : '(runner)';
function discover(dir, recursive = false) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isFile() && entry.name.endsWith('.test.cjs')) files.push(file);
    else if (recursive && entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules') {
      files.push(...discover(file, true));
    }
  }
  return files;
}

async function main() {
  if (Number(process.versions.node.split('.')[0]) < 22) throw new Error('Node.js 22 or newer is required.');
  const testDir = path.join(root, 'tests');
  const files = discover(root).concat(fs.existsSync(testDir) ? discover(testDir, true) : []).sort();
  if (!files.length) throw new Error('No *.test.cjs files found.');

  const failures = [], incomplete = [], stderr = new Map();
  let summary;
  // Separate processes isolate globals used by existing tests. Never stop on the first failure.
  for await (const { type, data } of run({
    files, concurrency: Math.min(4, availableParallelism()), timeout: 120_000
  })) {
    const file = data.entryFile || data.file;
    if (type === 'test:stderr') {
      // Bound large diagnostic logs without hiding failure counts or other failures.
      const log = stderr.get(file) || '';
      if (log.length < 16_000) stderr.set(file, (log + data.message).slice(0, 16_000));
    } else if (type === 'test:fail') {
      if (data.details?.error?.failureType !== 'subtestsFailed') failures.push({ ...data, entryFile: file });
    } else if (type === 'test:pass' && (data.skip || data.todo)) {
      incomplete.push(data);
    } else if (type === 'test:summary' && !data.file) {
      summary = data;
    }
    // Do not print successful test names, assertion logs or ordinary stdout.
  }

  if (!summary) throw new Error('Test runner finished without a summary.');
  const c = summary.counts;
  console.log(`Tests: total=${c.tests} passed=${c.passed} failed=${c.failed} cancelled=${c.cancelled} skipped=${c.skipped} todo=${c.todo} | files=${files.length} | ${(summary.duration_ms/1000).toFixed(2)}s`);
  const failedFiles = new Set();
  for (const f of failures) {
    const error = f.details?.error;
    const name = path.isAbsolute(f.name) ? relative(f.name) : f.name;
    console.error(`\nFAIL ${relative(f.file)}:${f.line || 1} — ${name}`);
    console.error(inspect(error?.cause instanceof Error ? error.cause : error, {
      colors: false, depth: 3, maxArrayLength: 30, maxStringLength: 3000
    }));
    failedFiles.add(f.entryFile);
  }
  for (const file of failedFiles) {
    const log = stderr.get(file);
    if (log) console.error(`\nStderr: ${relative(file)}\n${log.trimEnd()}${log.length >= 16_000 ? '\n[stderr truncated]' : ''}`);
  }
  for (const f of incomplete) {
    console.error(`INCOMPLETE ${relative(f.file)} — ${f.name}: ${f.skip || f.todo || 'not run'}`);
  }
  if (!summary.success || !c.tests || c.failed || c.cancelled || c.skipped || c.todo || c.passed !== c.tests) {
    process.exitCode = 1;
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
