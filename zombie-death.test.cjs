// Run: node zombie-death.test.cjs
const assert=require('node:assert/strict');
global.window=global;
require('./rendering.js');
require('./zombie-death.js');
const Z=ZombieDeathEffects;
const opaqueSource={getContext:()=>({getImageData:(x,y,w,h)=>{
  const data=new Uint8ClampedArray(w*h*4);
  for(let i=3;i<data.length;i+=4)data[i]=255;
  return {data,width:w,height:h};
}})};
const source=opaqueSource,headSource=opaqueSource;
const death=Z.snapshot({x:50,y:60,index:1,source,sx:32,sy:64,headSource,
  headRect:{x:32,y:0,width:32,height:18},dx:1,dy:0},1000);
assert.equal(death.pieces.length,6);
assert(death.dust.length>0&&death.dust.length<=20);
let initial=[];
Z.submit({submit:r=>initial.push(r)},death,1000);
assert.equal(initial.length,7);
const head=initial.at(-1);
assert.equal(head.x,66);assert.equal(head.y+head.offsetY,78);
assert.equal(head.source,headSource);
assert.equal(head.sourceRect.height,18);
assert(initial.every(r=>r.opacity===undefined&&r.assetType==='zombie-remains'&&r.dissolveStep===0));
assert(initial.slice(0,-1).every(r=>r.sortGroundY===head.sortGroundY&&r.sortOrder===0));
assert.equal(head.sortOrder,1);
assert.equal(death.pieces.reduce((area,p)=>area+p.rect.width*p.rect.height,0),32*15);
function render(age){
  const list=[];Z.submit({submit:r=>list.push(r)},death,1000+age);return list;
}
const headAt=age=>{const h=render(age).at(-1);return h.y+h.offsetY;};
assert.equal(headAt(85),78);
assert(headAt(300)>headAt(85));
assert.equal(headAt(405),89);
assert(headAt(480)<headAt(405),'head rebounds off ground');
assert.equal(headAt(560),89);
assert.equal(headAt(2500),89);
assert(render(1000).slice(0,6).every((r,i)=>r.offsetY===0&&r.rotation===death.pieces[i].rotation));
assert(render(Z.HOLD_MS).every(r=>r.dissolveStep===0));
const midpoint=Z.HOLD_MS+Z.STEP_MS*5;
const middle=render(midpoint);
assert(middle.filter(r=>r.assetType==='zombie-remains').every(r=>r.dissolveStep===5&&r.opacity===undefined));
const powder=middle.filter(r=>r.assetType==='zombie-dust');
assert(powder.length&&powder.length<=20);
assert(powder.every(r=>r.sourceRect.width===1&&r.sourceRect.height===1&&r.opacity===undefined));
const particle=death.dust.find(p=>p.start===Z.HOLD_MS+Z.STEP_MS*5);
if(particle){
 const atStart=middle.find(r=>r.assetType==='zombie-dust'&&r.sourceRect===particle.rect);
 const later=render(midpoint+100).find(r=>r.assetType==='zombie-dust'&&r.sourceRect===particle.rect);
 assert(later.x>atStart.x&&later.y<atStart.y);
}
assert(render(Z.HOLD_MS+Z.STEP_MS*GameRendering.DISSOLVE_STEPS).every(r=>r.assetType==='zombie-dust'));
assert.equal(render(Z.LIFETIME).length,0);
assert.equal(render(-1).length,0);
console.log('Native collapse, head-front sorting, full-opacity hold, deterministic pixel erosion and restrained wind dust passed.');
