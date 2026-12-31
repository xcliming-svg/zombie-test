// Run: node rendering-native.test.cjs
// No external packages needed. Verifies shared zoom, native frame sizes and shadows.
const assert=require('node:assert/strict');
const {test}=require('node:test');
global.window=global;
require('./world-palette-source.js');
require('./rendering.js');
const {ObjectRenderer,presentationLayout,groundShadowRuns}=GameRendering;
const {buildWorldPalette,worldTone,markActionFeedback,actionFeedback,COMBAT_COLORS}=GameRendering;
const actor={};assert.equal(actionFeedback(actor,0),'none');
markActionFeedback(actor,'attack',100);assert.equal(actionFeedback(actor,100),'attack');
markActionFeedback(actor,'hurt',120);assert.equal(actionFeedback(actor,130),'hurt');
assert.equal(actionFeedback(actor,255),'none');
markActionFeedback(actor,'attack',300);assert.equal(actionFeedback(actor,310),'attack');
assert.equal(RuinedTownPaletteSource.length,116);
const world=buildWorldPalette([[48,31,43],[145,165,114]],RuinedTownPaletteSource);
assert.equal(world.colors.length,118);
for(const c of world.townSource){const t=worldTone(c);assert(Math.max(...c.map((v,i)=>Math.abs(v-t[i])))<=4);}
assert.deepEqual(worldTone([51,53,60]),[52,53,59]);
// Exercise the real palette-raster feedback path with an in-memory canvas.
global.document={createElement:()=>{
  const c={};c.getContext=()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4),width:w,height:h}),putImageData:i=>{c.image=i},drawImage:source=>{c.image=source.image||source},getImageData:()=>c.image});
  return c;
}};
const mock=Object.create(GameRendering.AssetStyleSystem.prototype);
mock.outlineColor=[20,20,20];
mock.profile=()=>({castsShadow:false,outline:'none'});
mock.mapWorldColor=rgb=>rgb;mock.gradeColor=(t,r,g,b)=>[r,g,b];mock.lightColor=rgb=>rgb;
mock.nearestPaletteColor=(...rgb)=>rgb;
const input={width:5,height:5,data:new Uint8ClampedArray(100)};
for(let y=1;y<=3;y++)for(let x=1;x<=3;x++)input.data.set([70,90,80,255],(y*5+x)*4);
// Use an existing lighting mode; the mock profile receives no light.

const native=mock.styleRaster('zombie',input).canvas.image.data;
const attackPixels=mock.styleRaster('zombie',input,false,0,0,'attack').canvas.image.data;
const hurtPixels=mock.styleRaster('zombie',input,false,0,0,'hurt').canvas.image.data;
const center=48,boundary=24;
assert.deepEqual([...attackPixels.slice(boundary,boundary+3)],[239,237,228]);
assert.deepEqual([...attackPixels.slice(center,center+3)],[...native.slice(center,center+3)]);
assert.deepEqual([...hurtPixels.slice(boundary,boundary+3)],[208,0,1]);
assert.deepEqual([...hurtPixels.slice(center,center+3)],[...native.slice(center,center+3)]);
assert.equal(COMBAT_COLORS.attack,'#efede4');assert.equal(COMBAT_COLORS.hurt,'#d00001');
// Player and zombie use the exact same contour color and preserve internal pixels.
mock.profile=()=>({castsShadow:false,outline:'replace'});
for(const kind of ['attack','hurt']){
  const pixels=mock.styleRaster('player',input,false,0,0,kind).canvas.image.data;
  assert.deepEqual([...pixels],kind==='attack'?[...attackPixels]:[...hurtPixels]);
}
for(let i=3;i<100;i+=4){assert.equal(attackPixels[i],native[i]);assert.equal(hurtPixels[i],native[i]);}
// Native blood RGB/alpha is always preserved for every blood role.
const theme=new GameRendering.AssetStyleSystem(input,RuinedTownPaletteSource);
theme.registerType('zombie-bleed',{...theme.profile('blood-hit'),renderLayer:0});
const sample=[182,0,4];
const roles=['blood-hit','blood-stain','zombie-bleed'];
const bodyBefore=theme.gradeColor('zombie',70,90,80),whiteBefore=theme.combatColor('attack');
assert.equal(theme.setBloodColorMode,undefined);
const bloodInput={width:2,height:1,data:new Uint8ClampedArray([182,0,4,255,200,0,2,142])};
for(const role of roles){
  assert.deepEqual(theme.gradeColor(role,...sample),sample);
  assert.deepEqual([...theme.styleRaster(role,bloodInput).canvas.image.data],[...bloodInput.data]);
}
assert.equal(theme.cssCombatColor('bloodMid'),'#b60004');
assert.equal(theme.cssCombatColor('hurt'),'#d00001');
assert.equal(theme.cssCombatColor('hpTrack'),'#550208');
assert.deepEqual(theme.combatColor('attack'),whiteBefore);
assert.deepEqual(theme.gradeColor('zombie',70,90,80),bodyBefore);
const rawHurt=theme.styleRaster('zombie',input,false,0,0,'hurt').canvas.image.data;
assert.deepEqual([...rawHurt.slice(boundary,boundary+3)],[208,0,1]);
assert.deepEqual([...rawHurt.slice(center,center+3)],bodyBefore);
const fs=require('node:fs');
const draw=[],fills=[];
const ctx={drawImage:(...args)=>draw.push(args),fillRect:(...args)=>fills.push([ctx.fillStyle,...args])};
const canvas={getContext:()=>ctx};
const source={width:32,height:32};
const pixels={width:32,height:32,data:new Uint8ClampedArray(32*32*4)};
for(let y=4;y<30;y++)for(let x=8;x<24;x++)pixels.data[(y*32+x)*4+3]=255;
for(let x=12;x<20;x++)pixels.data[(30*32+x)*4+3]=255;
const runs=groundShadowRuns(pixels);
assert(runs.some(([x,y,w,level])=>y===31&&x<=16&&x+w>16&&level===2));
assert(runs.some(([x,y,w,level])=>y===32&&level===1));
const cells=new Set();for(const [x,y,w] of runs)for(let i=0;i<w;i++){const k=(x+i)+','+y;assert(!cells.has(k),'no stacked alpha');cells.add(k);}
const styles={
  outlineColor:[35,26,29],
  frame:()=>({width:32,height:32,canvas:source,pad:0,bounds:{left:8,top:4,right:24,bottom:31,empty:false},shadowRuns:runs}),
  profile:()=>({castsShadow:true})
};
const r=new ObjectRenderer({canvas,styles,width:640,height:360,scale:3});
r.submit({source,x:100.4,y:101.6});
const item=r.items[0];
assert.equal(item.width,32);assert.equal(item.height,32);
assert.equal(item.x,100);assert.equal(item.y,102);
r.drawSprite(item);
assert.deepEqual(draw[0].slice(1),[300,306,96,96]);
assert.throws(()=>r.submit({source,x:0,y:0,width:24,height:24}),/native pixel dimensions/);
assert.throws(()=>r.submit({source,x:0,y:0,outputPixelScale:2}),/shared camera zoom/);
r.drawShadow(item);
assert(fills.some(([color])=>color.endsWith(',0.3)')));
assert(fills.some(([color])=>color.endsWith(',0.52)')));
assert(fills.every(([,x,y,w,h])=>[x,y,w,h].every(v=>v%3===0)));
r.beginFrame();fills.length=0;
r.submit({source,x:100,y:100,groundContact:{left:104,right:124,top:121,bottom:131}});
assert.deepEqual(r.items[0].groundContact,{left:104,right:124,top:121,bottom:131});
r.drawShadow(r.items[0]);
assert(fills.some(([,x,y,w,h])=>y/3>=131),'contact band extends to the floor below the base');
const anchored=fills.slice();
r.beginFrame();fills.length=0;
r.submit({source,x:100,y:100,offsetY:1,groundContact:{left:104,right:124,top:121,bottom:131}});
r.drawShadow(r.items[0]);assert.deepEqual(fills,anchored,'visual bob must not lift the shadow');
assert.throws(()=>new ObjectRenderer({canvas,styles,width:640,height:360,scale:2}),/fixed at 3x/);
const html=fs.readFileSync(require('node:path').join(__dirname,'index.html'),'utf8');
assert.match(html,/<canvas id="game" width="640" height="360"/);
assert.match(html,/<canvas id="objects" width="1920" height="1080"/);
assert.match(html,/#game-stage\s*\{[^}]*aspect-ratio:\s*16\s*\/\s*9;/s);
const bg=fs.readFileSync(require('node:path').join(__dirname,'background.js'),'utf8');
assert.match(bg,/const RENDER_SCALE = 3;/);
assert.doesNotMatch(bg,/fitPixelCamera|pixelCameraLayout/);
for(const [w,h,dpr,physical] of [[1920,1080,1,3],[1366,768,1,2],[2560,1440,1,4],[3840,2160,1,6],[1280,720,2,4],[800,600,1,1],[320,180,1,.5]]){
  const l=presentationLayout(w,h,dpr);
  assert.equal(l.displayScale,physical);
  assert(l.width<=w&&l.height<=h);
  assert(Math.abs(l.width/l.height-16/9)<1e-8);
  assert(Math.abs(l.width*dpr-640*physical)<1e-8);
  assert(Math.abs(l.left*dpr-Math.round(l.left*dpr))<1e-8);
  assert.equal(r.scale,3);
}
console.log('Native rendering, fixed 3x camera, full-frame monitor presentation and shadow opacity passed.');

const shake=new GameRendering.ScreenShake();
assert.deepEqual(shake.sample(100),{x:0,y:0});
shake.trigger(100,{amplitude:2,duration:190});
assert.notDeepEqual(shake.sample(100),{x:0,y:0});
for(let t=100;t<290;t+=8){const {x,y}=shake.sample(t);assert(Number.isInteger(x)&&Number.isInteger(y)&&Math.abs(x)<=2&&Math.abs(y)<=2);}
shake.trigger(110,{amplitude:1,duration:100});assert.equal(shake.amplitude,2);
assert.deepEqual(shake.sample(290),{x:0,y:0});
shake.trigger(300,{amplitude:100,duration:3000});assert.equal(shake.amplitude,2);assert.equal(shake.duration,200);shake.reset();assert.deepEqual(shake.sample(301),{x:0,y:0});
const extended=buildWorldPalette([[48,31,43]],RuinedTownPaletteSource,[[255,120,66],[255,120,66]]);
assert.equal(extended.playerSource.length,1);
assert(extended.colors.some(c=>c.join(',')===worldTone([255,120,66]).join(',')));
console.log('Bounded non-additive shake, reset and original player palette slots passed.');

// The single retained light casts opposite the bottom-right source.
const {shadowGeometry,projectedShadowRuns,WORLD_LIGHT}=GameRendering;
const geo=shadowGeometry(pixels);
const reverse=projectedShadowRuns(geo,32,4,false,WORLD_LIGHT);
assert(reverse.length);
assert(WORLD_LIGHT.lightY>0&&WORLD_LIGHT.lightX>0&&WORLD_LIGHT.castX<0&&WORLD_LIGHT.castY<0);
assert.equal(GameRendering.LIGHTING_MODES,undefined);
assert.equal(r.setLightingMode,undefined);
assert.doesNotMatch(html,/<select id="lighting-mode"/);
assert.doesNotMatch(bg,/setLightingMode|window\.gameRendering|playerShoot/);
assert.match(bg,/const MAX_HP = 25;/);
r.beginFrame();
r.submit({source,x:100,y:100});r.submit({source,x:100,y:100});
fills.length=0;r.drawShadows();
const occupied=new Set();
for(const [,x,y,w,h] of fills){
  assert.equal(h,3);assert.equal(x%3,0);assert.equal(y%3,0);assert.equal(w%3,0);
  for(let i=0;i<w/3;i++){
    const key=(x/3+i)+','+y/3;assert(!occupied.has(key),'overlapping shadows compound opacity');occupied.add(key);
  }
}
assert(occupied.size>0);

console.log('Fixed reverse scene light, single light, reverse projection, max-opacity compositing and 25 HP passed.');

// HUD has a real frame, stays in game bounds and advances on actual game events.
assert.match(html,/id="mission-count"/);
assert.match(html,/id="hud-time"/);
assert.match(html,/id="hud-health-fill"/);
assert.match(html,/docs\/fusion-pixel-font\/ko\.woff2/);
assert.match(bg,/function recordMissionKill\(z,cause[^)]*\)\s*\{.*?if\(!stageOne\|\|cause==='soccer'\)missionKills\+\+/s);
assert.match(bg,/onZombieKilled:recordMissionKill/);
assert.match(html,/id="game-over-title"/);
assert.doesNotMatch(bg,/healthBand|hud-hp/);
assert.doesNotMatch(html,/hud-hp|hud-health-label/);
assert.match(bg,/castsShadow:true,receivesLight:false/);
let requestedStep=-1;const originalFrame=styles.frame;styles.frame=(...args)=>{requestedStep=args[5];return originalFrame();};
r.beginFrame();r.submit({assetType:'zombie-remains',source,x:0,y:0,dissolveStep:4});assert.equal(requestedStep,4);
console.log('HUD wiring, flat soccer light profile, original zombie colors and dissolve input passed.');

// Fading is a common compositor operation; it does not alter native frames.
r.beginFrame();
r.submit({source,x:100,y:100,opacity:1});
r.submit({source,x:100,y:100,opacity:.5});
r.submit({source,x:100,y:100,opacity:0});
assert.equal(r.items.length,2);
const shadowLevels=item=>{const levels=[];r.visitShadowRuns(item,(x,y,w,l)=>levels.push(l));return levels;};
assert.deepEqual(shadowLevels(r.items[1]),shadowLevels(r.items[0]).map(l=>Math.round(l*.5)));
let savedAlpha;ctx.globalAlpha=1;ctx.save=()=>{savedAlpha=ctx.globalAlpha};ctx.restore=()=>{ctx.globalAlpha=savedAlpha};
const oldDraw=ctx.drawImage;let drawnAlpha;
ctx.drawImage=(...args)=>{drawnAlpha=ctx.globalAlpha;oldDraw(...args)};
r.drawSprite(r.items[1]);assert.equal(drawnAlpha,.5);assert.equal(ctx.globalAlpha,1);
assert.match(html,/#hud-health\s*\{[^}]*left:0; right:0; bottom:0; height:8px;/);
assert.match(html,/#hud-health-track\s*\{[^}]*border-top:1px[^}]*border-bottom:1px/s);
assert.match(html,/#mission-panel\s*\{[^}]*left:16px; top:16px; width:128px;/);
assert.match(html,/<details id="mission-panel"[^>]* open>/);
assert.match(html,/<summary id="mission-header">[^\n]*id="hud-time"[^\n]*<\/summary>/);
assert.match(html,/#mission-panel\s*\{[^}]*68%,transparent[^}]*font-size:7px/s);
assert.match(html,/#mission-header\s*\{[^}]*pointer-events:auto[^}]*font-size:inherit/s);
assert.match(html,/#hud-time\s*\{[^}]*font-size:inherit/);
assert.match(html,/\.mission-row\s*\{[^}]*font-size:inherit[^}]*color:var\(--hud-text\)/s);
assert.match(html,/\.mission-row\[data-done="true"\] \{ color:var\(--hud-done\);/);
assert.match(html,/\.mission-row\[data-failed="true"\] \{ color:var\(--hud-failed\);/);
assert.match(html,/\.mission-row\[data-failed="true"\] \.mission-check::after \{ transform:rotate\(-45deg\);/);
assert.match(html,/#mission-kick-limit\[data-exhausted="true"\] \{ color:var\(--hud-failed\);/);
assert.match(bg,/'--hud-done':'#81b780','--hud-failed':'#e45c5c'/);
assert.match(bg,/assetStyles\.cssColor\('ui',color\)/);
assert.match(html,/\.mission-row\[data-done="true"\] \.mission-check::after \{ opacity:1;/);
assert.match(html,/animation:mission-complete 650ms/);
assert.match(html,/#game-hud\[data-final-celebration="true"\] \{ z-index:3;/);
assert(html.indexOf('id="mission-tutorial"')<html.indexOf('id="mission-kill"'));
assert.match(html,/\.mission-caption\s*\{[^}]*min-width:0; white-space:normal; overflow-wrap:anywhere;/);
assert.match(bg,/event.target===missionHeader&&event.code==='Space'/);
assert.doesNotMatch(html,/id="hud-clock"/);
assert.doesNotMatch(html,/<select id="soccer-style"/);
assert.doesNotMatch(bg,/selectSoccer|soccer-style/);
const propsCode=fs.readFileSync(require('node:path').join(__dirname,'interactive-props.js'),'utf8');
assert.doesNotMatch(propsCode,/soccerStyle|setSoccerStyle/);
console.log('Shared opacity and shadow fade, fixed full-width health strip and collapsible fixed-width top-left HUD passed.');

// Head is sorted above the pieces in its own corpse group, but not above a
// living actor closer to camera. The renderer's actual render sort is tested.
r.beginFrame();
r.submit({source,x:0,y:100,sortGroundY:120,sortOrder:1});
r.submit({source,x:0,y:110,sortGroundY:120,sortOrder:0});
r.submit({source,x:0,y:130,sortGroundY:130,sortOrder:0});
Object.assign(ctx,{clearRect(){},beginPath(){},rect(){},clip(){}});
const sorted=[];r.drawSprite=item=>sorted.push([item.groundY,item.sortOrder]);r.drawShadows=()=>{};
r.render();assert.deepEqual(sorted,[[120,0],[120,1],[130,0]]);
for(let y=0;y<18;y++)for(let x=0;x<32;x++){
 const rank=GameRendering.pixelDissolveRank(x,y,32,18);
 assert(rank>=1&&rank<=GameRendering.DISSOLVE_STEPS);
 assert.equal(rank,GameRendering.pixelDissolveRank(x,y,32,18));
}
console.log('Shared corpse depth and deterministic native-pixel erosion passed.');

// Flat native silhouettes include every solid pixel and a one-pixel fringe,
// and lift displaces the whole mask opposite the fixed world light.
const flatPixels={width:7,height:7,data:new Uint8ClampedArray(7*7*4)};
for(const [x,y] of [[2,2],[3,3],[4,4],[3,2]])flatPixels.data[(7*y+x)*4+3]=255;
const flatRuns=GameRendering.flatGroundShadowRuns(flatPixels);
const flatCells=new Map();
for(const [x,y,w,level] of flatRuns)for(let i=0;i<w;i++){
  const key=[x+i,y].join(',');assert(!flatCells.has(key));flatCells.set(key,level);
}
for(const key of ['2,2','3,3','4,4','3,2'])assert.equal(flatCells.get(key),2);
for(const key of ['1,2','4,2','4,5','5,4'])assert.equal(flatCells.get(key),1);
assert(!flatCells.has('0,0'));assert(!flatCells.has('1,1'));

const flatItem={...item,x:100,y:100,anchorX:3.5,anchorY:3.5,offsetX:0,offsetY:0,opacity:1,
  flatPose:{left:-4,top:-4,shadowRuns:flatRuns}};
const shadowAt=o=>{const result=[];r.visitShadowRuns(o,(...args)=>result.push(args));return result;};
const rollingShadow=shadowAt(flatItem),jumpShadow=shadowAt({...flatItem,offsetY:-10});
const groundShadow=shadowAt(item),liftedActorShadow=shadowAt({...item,shadowLift:18,offsetY:-18});
assert.equal(groundShadow.length,liftedActorShadow.length);
for(let i=0;i<groundShadow.length;i++){
 const [x,y,w,l]=groundShadow[i];
 assert.deepEqual(liftedActorShadow[i].slice(0,3),[x+Math.round(18*WORLD_LIGHT.castX),y+Math.round(18*WORLD_LIGHT.castY),w]);
 assert(liftedActorShadow[i][3]<l&&liftedActorShadow[i][3]>0);
}

assert.equal(rollingShadow.length,flatRuns.length);
const dx=Math.round(12*WORLD_LIGHT.castX)-Math.round(2*WORLD_LIGHT.castX);
const dy=Math.round(12*WORLD_LIGHT.castY)-Math.round(2*WORLD_LIGHT.castY);
assert(dx<0&&dy<0);
for(let i=0;i<rollingShadow.length;i++){
  const [x,y,w,l]=rollingShadow[i];
  assert.deepEqual(jumpShadow[i].slice(0,3),[x+dx,y+dy,w]);
  assert(jumpShadow[i][3]<l);
}
assert.match(html,/#mission-chevron\s*\{[^}]*transform:rotate\(45deg\)/s);
assert.match(html,/#mission-panel\[open\] #mission-chevron\s*\{\s*transform:rotate\(225deg\)/);
console.log('Full flat-pose native shadows, world-light displacement and attenuation, and up/down disclosure chevrons passed.');

// The actual 13x13 bottle silhouette from Messy Icons, with native
// representative texel colors. All 64 rotation frames must stay opaque,
// continuous and the same pixel area, without introducing new RGB values.
const bottleRows=[
  '..........##.','.........#oo#','........#*oo#','.....###***#.',
  '....#oooo*#..','...#o**oo#...','..#o****o#...','.#o*****o#...',
  '#o*****o#....','#o****o#.....','#oo**o#......','.#ooo#.......','..###........'
];
const bottleColors={'#':[23,23,29,255],o:[78,142,1,255],'*':[242,234,228,255]};
const tinyBottle={width:13,height:13,data:new Uint8ClampedArray(13*13*4)};
bottleRows.forEach((row,y)=>[...row].forEach((c,x)=>{if(c!=='.')tinyBottle.data.set(bottleColors[c],(y*13+x)*4);}));
for(let i=0;i<64;i++){
  const p=GameRendering.flatCoverageRaster(tinyBottle,6.5,6.5,false,i*Math.PI*2/64);
  const occupied=new Set();
  for(let j=0;j<p.width*p.height;j++){
    const rgba=[...p.data.slice(j*4,j*4+4)];
    assert(rgba[3]===0||rgba[3]===255);
    if(!rgba[3])continue;
    assert(Object.values(bottleColors).some(c=>c.every((v,n)=>v===rgba[n])));
    occupied.add(j);
  }
  assert.equal(occupied.size,81,'native bottle area at rotation '+i);
  const start=occupied.values().next().value,queue=[start];occupied.delete(start);
  for(let j=0;j<queue.length;j++){
    const n=queue[j],x=n%p.width,y=Math.floor(n/p.width);
    for(const k of [x>0?n-1:-1,x<p.width-1?n+1:-1,y>0?n-p.width:-1,y<p.height-1?n+p.width:-1])
      if(occupied.delete(k))queue.push(k);
  }
  assert.equal(occupied.size,0,'bottle detached pixels at rotation '+i);
  if(i===0){assert.deepEqual([p.width,p.height,p.left,p.top],[13,13,-7,-7]);assert.deepEqual(p.data,tinyBottle.data);}
}
console.log('Native glass bottle: all 64 poses preserve 81 opaque pixels, source colors, and a connected silhouette.');


test('player preserves its palette without directional darkening but still casts a ground shadow',()=>{
  const raw={width:5,height:5,data:new Uint8ClampedArray(100)};
  for(let i=0;i<100;i+=4)raw.data.set([70,90,80,255],i);
  const theme=new GameRendering.AssetStyleSystem(raw,RuinedTownPaletteSource);
  assert.equal(theme.profile('player').receivesLight,false);
  assert.equal(theme.profile('player').castsShadow,true);
  assert.equal(theme.profile('zombie').receivesLight,true);
  const expected=theme.gradeColor('player',70,90,80);
  for(const [flip,rotation] of [[false,0],[true,0],[false,Math.PI/2]]){
    const result=theme.styleRaster('player',raw,flip,rotation).canvas.image.data;
    for(let i=0;i<100;i+=4)assert.deepEqual([...result.slice(i,i+4)],[...expected,255]);
  }
  // Keep the directional-light pipeline active for other actor types.
  const deltas=new Set(),light=theme.lightColor.bind(theme);
  theme.lightColor=(rgb,delta)=>{deltas.add(delta);return light(rgb,delta);};
  theme.styleRaster('zombie',raw);
  assert(deltas.has(GameRendering.WORLD_LIGHT.dark)&&deltas.has(GameRendering.WORLD_LIGHT.bright));
});

test('rotated native props retain their real one-pixel contour, palette, area and world-aligned shadows',()=>{
  require('./interactive-prop-assets.js');
  require('./interactive-props.js');
  const meta=InteractivePropAssets.bananaPeel;
  const props=new InteractiveProps({width:640,height:360,assets:InteractivePropAssets,getZombies:()=>[],explosions:{}});
  props.reset(160,5,{placements:['bananaPeel','bananaPeelRight','bananaPeelUp','bananaPeelDown'].map((kind,i)=>[kind,100+i*40,100])});
  const peel={width:meta.w,height:meta.h,data:new Uint8ClampedArray(meta.w*meta.h*4)};
  for(let y=0;y<meta.h;y++)for(let x=0;x<meta.w;x++)if(meta.contactRows[y]&(1<<x))
    peel.data.set([230,195,73,255],(y*meta.w+x)*4);
  const theme=new GameRendering.AssetStyleSystem(input,RuinedTownPaletteSource);
  theme.registerType('banana-peel',{...theme.profile('interactive-prop'),renderLayer:-.5});
  const renderer=new ObjectRenderer({canvas,styles:theme,width:640,height:360,scale:3});
  const outline=theme.outlineColor.join(',');
  const palette=new Set(theme.referencePalette.map(c=>c.join(',')));
  const pixelsOf=pose=>pose.canvas.getContext('2d').getImageData(0,0,pose.canvas.width,pose.canvas.height);
  function verifyPixels(pixels,count){
    const {width:w,height:h,data}=pixels;
    let opaque=0,edges=0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=(y*w+x)*4;
      assert(data[i+3]===0||data[i+3]===255,'rotated native opacity');
      if(!data[i+3])continue;
      opaque++;
      const color=[...data.slice(i,i+3)].join(',');
      assert(palette.has(color),'rotated pixels stay inside the common palette');
      if([[-1,0],[1,0],[0,-1],[0,1]].some(([dx,dy])=>{
        const nx=x+dx,ny=y+dy;
        return nx<0||nx>=w||ny<0||ny>=h||!data[(ny*w+nx)*4+3];
      })){edges++;assert.equal(color,outline,'every rotated edge has the common outline');}
    }
    assert.equal(opaque,count);assert(edges>0);
  }
  for(const [assetType,source,count,angles] of [
    ['banana-peel',peel,98,[-Math.PI/2,Math.PI/2,0,Math.PI]],
    ['interactive-prop',tinyBottle,81,Array.from({length:64},(_,i)=>i*Math.PI*2/64)]
  ])for(const rotation of angles){
    renderer.beginFrame();renderer.submit({assetType,source,x:100,y:100,anchorX:6.5,anchorY:6.5,rotation,flatGround:true});
    const item=renderer.items[0],pose=item.flatPose,pixels=pixelsOf(pose);
    verifyPixels(pixels,count);
    assert.deepEqual(pose.shadowRuns,GameRendering.flatGroundShadowRuns(pixels));
    const shadow=shadowAt(item);
    const baseX=Math.round(item.x+item.anchorX)+pose.left,baseY=Math.round(item.y+item.anchorY)+pose.top;
    assert.deepEqual(shadow,pose.shadowRuns.map(([x,y,w,l])=>[
      baseX+x+Math.round(2*WORLD_LIGHT.castX),baseY+y+Math.round(2*WORLD_LIGHT.castY),w,
      l===2?WORLD_LIGHT.contactInner:WORLD_LIGHT.contactOuter
    ]));
    if(assetType==='banana-peel'){
      assert.deepEqual([pixels.width,pixels.height,pose.left,pose.top],[13,13,-7,-7]);
      const styled=pixelsOf(item.frame);
      const prop=props.items.find(p=>p.angle===rotation);
      const actual=new Set();
      for(const [y,left,right] of prop.bananaGroundRuns)for(let x=left;x<right;x++)actual.add(y*13+x);
      assert.equal(actual.size,98);
      for(let i=0;i<13*13;i++)assert.equal(!!pixels.data[i*4+3],actual.has(i),'collision silhouette matches drawn peel');
      for(let sy=0;sy<13;sy++)for(let sx=0;sx<13;sx++){
        const [x,y]=rotation===0?[sx,sy]:rotation===Math.PI?[12-sx,12-sy]:rotation>0?[12-sy,sx]:[sy,12-sx];
        assert.deepEqual([...pixels.data.slice((y*13+x)*4,(y*13+x)*4+4)],
          [...styled.data.slice((sy*13+sx)*4,(sy*13+sx)*4+4)],'quarter turn maps texels exactly');
      }
    }
  }
  // An outlined rotating sprite outside the flat-ground path uses the same
  // native rotation and contour restoration, without changing its shadow role.
  renderer.beginFrame();renderer.submit({assetType:'interactive-prop',source:tinyBottle,
    x:100,y:100,anchorX:6.5,anchorY:6.5,rotation:Math.PI/4});
  renderer.drawIntegerSprite(renderer.items[0]);
  verifyPixels(pixelsOf({canvas:renderer.rotationCanvas}),81);
});

test('rotated native sprite keeps the bright and dark bands in world space',()=>{
  const raw={width:13,height:13,data:new Uint8ClampedArray(13*13*4)};
  for(let i=0;i<raw.data.length;i+=4)raw.data.set([120,140,100,255],i);
  const theme=new GameRendering.AssetStyleSystem(input,RuinedTownPaletteSource);
  const base=theme.gradeColor('interactive-prop',120,140,100),bright=theme.lightColor(base,WORLD_LIGHT.bright),dark=theme.lightColor(base,WORLD_LIGHT.dark);
  assert.notDeepEqual(bright,dark);
  const renderer=new ObjectRenderer({canvas,styles:theme,width:640,height:360,scale:3});
  for(const rotation of [-Math.PI/2,0,Math.PI/2,Math.PI]){
    renderer.beginFrame();renderer.submit({assetType:'interactive-prop',source:raw,x:100,y:100,anchorX:6.5,anchorY:6.5,flatGround:true,rotation});
    const p=renderer.items[0].flatPose.canvas.image;
    const rgb=(x,y)=>[...p.data.slice((y*p.width+x)*4,(y*p.width+x)*4+3)];
    assert.deepEqual(rgb(2,2),dark,'upper-left remains shaded');
    assert.deepEqual(rgb(10,10),bright,'lower-right remains lit');
  }
});

test('floor-level shadow-casting props are drawn above their own shadows and below actors',()=>{
  const renderer=new ObjectRenderer({canvas,styles,width:640,height:360,scale:3});
  const item=(name,renderLayer,castsShadow,groundY=0)=>({name,renderLayer,castsShadow,groundY,sortOrder:0});
  renderer.items=[
    item('actor',0,true,120),item('peel B',-.5,true,100),item('blood stain',-1,false),
    item('glass patch',-2,false),item('peel A',-.5,true,80),item('effect',2,false)
  ];
  const order=[];
  renderer.drawSprite=item=>order.push(item.name);
  renderer.drawShadows=()=>order.push('shared shadows');
  renderer.render();
  assert.deepEqual(order,['glass patch','blood stain','shared shadows','peel A','peel B','actor','effect']);
});

test('boundary feedback changes only the native prop contour and uses a distinct shared world-palette gold',()=>{
  const rgba=mock.styleRaster('interactive-prop',input,false,0,0,'boundary').canvas.image.data;
  const expected=mock.styleRaster('interactive-prop',input,false,0,0,'none').canvas.image.data;
  assert.deepEqual([...rgba.slice(boundary,boundary+3)],[214,178,60]);
  assert.deepEqual([...rgba.slice(center,center+3)],[...expected.slice(center,center+3)]);
  for(let i=3;i<rgba.length;i+=4)assert.equal(rgba[i],expected[i]);
  const styled=theme.styleRaster('interactive-prop',input,false,0,0,'boundary');
  const normal=theme.styleRaster('interactive-prop',input,false,0,0,'none');
  const gold=theme.cssColor('ui',GameRendering.PROP_BOUNDARY_COLOR);
  assert.equal('#'+styled.contourColor.map(n=>n.toString(16).padStart(2,'0')).join(''),gold);
  assert.notEqual(gold,theme.cssCombatColor('attack'));assert.notEqual(gold,theme.cssCombatColor('hurt'));
  assert(theme.referencePalette.some(rgb=>rgb.join(',')===styled.contourColor.join(',')));
  assert.deepEqual([...styled.canvas.image.data.slice(center,center+3)],[...normal.canvas.image.data.slice(center,center+3)]);
});

test('boundary guide is a short integer-pixel dash strip at the real curb with no persistent overlay',()=>{
  const marks=[];
  const guideCtx={fillRect:(...args)=>marks.push([guideCtx.fillStyle,...args])};
  const renderer=new ObjectRenderer({canvas:{getContext:()=>guideCtx},styles:theme,width:640,height:360,scale:3,groundHeight:352});
  renderer.submitBoundaryGuide({x:320.4,y:208,width:24});
  assert.deepEqual(renderer.boundaryGuides,[{left:308,right:332,y:208}]);
  renderer.drawBoundaryGuides();
  const gold=theme.cssColor('ui',GameRendering.PROP_BOUNDARY_COLOR);
  assert.deepEqual(marks.filter(m=>m[0]===gold),[308,314,320,326].map(x=>[gold,x*3,208*3,12,3]));
  assert(marks.every(([,x,y,w,h])=>[x,y,w,h].every(v=>v%3===0)));
  assert(marks.filter(m=>m[0]!==gold).every(m=>m[2]===209*3),'one logical pixel backing');
  renderer.beginFrame();marks.length=0;renderer.drawBoundaryGuides();
  assert.equal(marks.length,0);
});
