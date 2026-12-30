// Regression tests for the shared runner using isolated, temporary test projects.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

function project(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zombie-test-runner-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.copyFileSync(path.join(__dirname, 'run-tests.cjs'), path.join(dir, 'run-tests.cjs'));
  for (const [name, source] of Object.entries(files)) {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, source);
  }
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, [path.join(dir, 'run-tests.cjs')], {
    cwd: dir, encoding: 'utf8', timeout: 30_000, env
  });
  assert.ifError(result.error);
  return result;
}

test('discovers root and nested tests; successful output is summary only', t => {
  const result = project(t, {
    'a.test.cjs': "console.log('PASS_LOG_SHOULD_BE_HIDDEN');",
    'tests/nested/b.test.cjs': "require('node:test').test('passing case', () => console.log('PASS_LOG_SHOULD_BE_HIDDEN'));"
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^Tests: total=2 passed=2 failed=0 cancelled=0 skipped=0 todo=0 \| files=2 \| [\d.]+s\s*$/);
  assert.equal(result.stderr, '');
});

test('reports all independent failures and later passes in one run', t => {
  const result = project(t, {
    'a.test.cjs': "require('node:assert/strict').fail('LEGACY_FAILURE');",
    'b.test.cjs': `
      const { test } = require('node:test');
      const assert = require('node:assert/strict');
      test('first failure', () => assert.fail('CASE_FAILURE_ONE'));
      test('second failure', () => assert.fail('CASE_FAILURE_TWO'));
      test('later pass', () => assert.ok(true));`,
    'z.test.cjs': "console.log('LATER_PASS_LOG_SHOULD_BE_HIDDEN');"
  });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /total=5 passed=2 failed=3 cancelled=0 skipped=0 todo=0 \| files=3/);
  for (const message of ['LEGACY_FAILURE', 'CASE_FAILURE_ONE', 'CASE_FAILURE_TWO']) {
    assert.match(result.stderr, new RegExp(message));
  }
  assert.doesNotMatch(result.stdout + result.stderr, /LATER_PASS_LOG_SHOULD_BE_HIDDEN/);
});

test('skipped and TODO tests cannot count as a clean pass', t => {
  const result = project(t, {
    'a.test.cjs': `
      const { test } = require('node:test');
      test('skipped', { skip: true }, () => {});
      test('pending', { todo: true }, () => {});`
  });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /skipped=1 todo=1/);
});

test('an empty test project cannot count as a clean pass', t => {
  const result = project(t, {});
  assert.equal(result.status, 1);
  assert.match(result.stderr, /No \*\.test\.cjs files found/);
});
