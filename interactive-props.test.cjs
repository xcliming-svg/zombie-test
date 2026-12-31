// Run: node interactive-props.test.cjs
const assert=require('node:assert/strict');
const {test}=require('node:test');
global.window=global;
require('./interactive-prop-assets.js');
global.PropExplosionAssets=undefined;
require('./prop-ambient-assets.js');
require('./stage-two-glass-assets.js');
require('./interactive-props.js');
let zombies=[],vehicles=[],impacts=0,explosions=[],breaks=[],hits=[],waters=[];
for(const asset of Object.values(PropAmbientAssets))asset.image={};
const props=new InteractiveProps({
  width:640,height:352,assets:InteractivePropAssets,ambient:PropAmbientAssets,explosions:{drum:{id:'drum'},burnDrum:{id:'burnDrum'}},
  getZombies:()=>zombies,getVehicles:()=>vehicles,onZombieImpact:()=>impacts++,
  onExplosion:(p,fx)=>explosions.push([p.kind,fx.id]),
  onBottleHit:(z,p,dx,dy)=>{hits.push([z,dx,dy]);z.hp-=p.spec.damage;},
  onBottleBreak:(p,fx)=>breaks.push(fx.id),onWaterBurst:(p,fx)=>waters.push([p.kind,fx.id,p.spec.waterRadius,p.spec.waterDamage])
});
const live=()=>props.items.find(p=>p.kind==='glassBottle');
const expected=['drum','barricadeH','barricadeV','messyDrumFire','trashBagWhite','waterBottleBig','medkit','glassBottle','bananaPeel','soccerBall','manhole'];
for(const [roadTop,roadRows] of [[192,7],[224,5]]){
  props.reset(roadTop,roadRows);zombies=[];vehicles=[];
  assert.deepEqual(props.items.map(p=>p.kind),expected);assert.equal(props.colliders().length,8);assert.equal(props.items.find(p=>p.kind==='messyDrumFire').spec.blast,52);
  assert(!props.items.some(p=>['gas','officeTrashFire','waterBottleSmall'].includes(p.kind)),'removed props cannot respawn');
  for(const key of ['gas','officeTrashFire','waterBottleSmall'])assert.equal(InteractivePropAssets[key],undefined);
  assert.equal(PropAmbientAssets.waterSplashSmall,undefined);
  assert.deepEqual([InteractivePropAssets.waterBottleBig.w,InteractivePropAssets.waterBottleBig.h],[12,23]);
  assert(props.items.every(p=>p.spec.flush||p.spec.soccer||p.y+1<=roadTop-16));
  const hole=props.items.find(p=>p.kind==='manhole'),cy=hole.y-hole.height/2;
  assert.equal(cy,roadTop+(Math.floor(roadRows/2)+.5)*16);
  for(const p of props.items){
    assert.equal(p.asset.grid,32);assert.equal(p.width,p.asset.w);assert.equal(p.height,p.asset.h);
    assert.equal(!!props.colliders().find(b=>b.prop===p),p.spec.solid!==false);
    if(p.spec.solid===false||p.spec.bottle)continue;
    const all=props.items,px=p.x,py=p.y;props.items=[p];p.x=320;p.y=140;
    const actor={x:p.x-16,y:p.y+5-25};
    props.moveBody(actor,0,-10,{push:true,time:1000,dt:.1,minY:0,maxY:320});
    assert(p.y<139,'push '+p.kind);assert(!props.actorBlocked(actor.x,actor.y));
    p.x=px;p.y=py;props.items=all;
  }
  const submitted=[];props.submit({submit:o=>submitted.push(o)},1500);
  assert.equal(submitted.filter(o=>o.groundContact).length,8);
  assert.equal(submitted.filter(o=>o.assetType==='ground-prop').length,1);
  assert.equal(submitted.filter(o=>o.assetType==='prop-smoke').length,2);
  assert.equal(submitted.filter(o=>o.assetType==='prop-fire').length,1);
  assert(submitted.every(o=>o.outputPixelScale===undefined));
  // Two wall obstacles block even a large step.
  for(const p of props.items.filter(p=>p.kind.startsWith('barricade'))){
    const actor={x:p.x-16,y:p.y-p.spec.depth-34};props.moveBody(actor,0,120);
    assert(actor.y+33<=p.y-p.spec.depth+.01);
  }
  // Foot sweeps open the manhole, remove the zombie from combat, and restore.
  const z={x:hole.x-16,y:cy+18-29,previousFoot:{x:hole.x,y:cy-18},hp:5,escaped:false};
  zombies=[z];props.updateManhole(2000);
  assert(hole.activeFall===z&&z.manholeFall&&z.escaped&&z.hp===0);
  const open=[];props.submit({submit:o=>open.push(o)},2200);
  assert(open.some(o=>o.assetType==='manhole-open'));
  props.updateManhole(2779);assert(hole.activeFall===z);
  props.updateManhole(2780);assert(!hole.activeFall&&!z.manholeFall&&z.respawnAt===4580);
  const closed=[];props.submit({submit:o=>closed.push(o)},2780);assert(closed.some(o=>o.assetType==='ground-prop'));
  const outside={x:hole.x+14-16,y:cy-29,hp:5,escaped:false};zombies=[outside];props.updateManhole(3010);assert(!outside.manholeFall);
  const again={x:hole.x-16,y:cy-29,hp:5,escaped:false};zombies=[again];props.updateManhole(3020);assert(again.manholeFall);
  // Remaining fuel drum and big water bottle still explode.
  zombies=[];const drum=props.items.find(p=>p.kind==='drum');
  assert.equal(drum.spec.blast,64);assert(props.hit(drum,3000));assert(!props.hit(drum,3001));
  assert(!props.colliders().some(b=>b.prop===drum));
  for(const kind of ['waterBottleBig']){
    const p=props.items.find(p=>p.kind===kind);assert(props.hit(p,3100));assert(p.destroyed);
    assert(!props.hit(p,3101));assert(!props.colliders().some(b=>b.prop===p));
  }
}
assert.equal(explosions.length,2);assert.equal(waters.length,2);assert(waters.every(w=>w[0]==='waterBottleBig'&&w[2]===49&&w[3]===3));
// All deliberate kick directions launch a spinning bottle at its original dimensions.
for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1]]){
  props.reset(224,5);zombies=[];vehicles=[];
  const b=live();props.items=[b];b.x=320;b.y=150;
  assert(props.kickBottle(b,dx,dy,950));assert(b.launched);assert(Math.abs(Math.hypot(b.vx,b.vy)-350)<1e-9);
  const before=[b.x,b.y];props.update(1000,.05,{x:0,y:0});
  assert((b.x-before[0])*dx+(b.y-before[1])*dy>0&&b.angle!==0);
  assert(Math.abs(b.vx*dy-b.vy*dx)<1e-8);
  const out=[];props.submit({submit:o=>out.push(o)},1050);assert.notEqual(out[0].rotation,0);
}
// Walking pushes without launching; direct kick damages once on the first
// collision, then a second independent collision shatters and leaves shards.
props.reset(224,5);let b=live();props.items=[b];b.x=320;b.y=150;
const actor={x:b.x-16,y:b.y+5-25,facing:'up'};zombies=[];props.moveBody(actor,0,-10,{push:true,time:1000,dt:.1});
assert(!b.launched&&b.y<150&&b.impacts===0);
assert(props.kickNearBottle(actor,null,1150));assert(b.launched&&b.vy<0);
const enemy={x:304,y:90,hp:5,escaped:false};zombies=[enemy];
let now=1150;while(now<2000&&b.launched){now+=16;props.update(now,.016,actor);}
assert.equal(enemy.hp,3);assert.equal(hits.length,1);assert.equal(b.impacts,1);assert(b.bump&&!b.breaking);
assert(!props.kickBottle(b,0,-1,now+100));
assert(props.kickBottle(b,0,-1,now+350));props.update(now+366,.016,actor);
assert(b.breaking&&!b.destroyed);props.updateBreaking(now+686);
assert(b.destroyed&&enemy.hp===1&&hits.length===2&&breaks.length===1&&props.glassPatches.length===1);
props.update(now+700,.1,actor);assert.equal(hits.length,2);assert.equal(breaks.length,1);
for(const kind of ['wall','prop','car','shot']){
  props.reset(224,5);b=live();const obstacle=props.items.find(p=>p.kind==='medkit');zombies=[];vehicles=[];
  b.x=kind==='wall'?props.travelBounds(b).maxX-1:320;b.y=150;props.items=[b];
  if(kind==='prop'){obstacle.x=350;obstacle.y=150;props.items.push(obstacle);}
  if(kind==='car')vehicles=[{id:1,left:344,right:358,top:136,bottom:155,dx:0}];
  assert(props.kickBottle(b,1,0,1500));
  let t=1500;
  if(kind==='shot')assert(props.hit(b,t+16));
  else while(t<2000&&b.launched){t+=16;props.update(t,.016,actor);}
  assert(b.impacts===1&&b.bump&&!b.breaking,'first distinct '+kind);
  assert(!props.kickBottle(b,1,0,t+100));
  if(kind==='shot')assert(props.hit(b,t+350));
  else{
    if(kind==='car')vehicles=[{id:2,left:344,right:358,top:136,bottom:155,dx:0}];
    assert(props.kickBottle(b,1,0,t+350));
    for(let j=1;j<=20&&!b.breaking;j++)props.update(t+350+j*16,.016,actor);
  }
  assert(b.breaking&&!b.destroyed,'spins second on '+kind);props.updateBreaking(9000);
  assert(b.destroyed&&props.glassPatches.length===1,'shatters on '+kind);
}
assert.equal(breaks.length,5);assert(breaks.every(x=>x==='bottleShatter'));
console.log('Props: selection, upper placement, large water bottle, fire/smoke, manhole cycle, deliberate glass bottle kick, two impacts and shards passed.');

// The retained large water bottle keeps its radius and impulse.
props.reset(224,5);
const big=props.items.find(p=>p.kind==='waterBottleBig');
assert.equal(big.spec.waterRadius,49);assert.equal(big.spec.waterKnockback,26);
assert.equal(InteractivePropAssets.officeTrashFire,undefined);
// Bag bursts once; 36 independently moving attackers pursue live targets.
props.reset(224,5);
const bag=props.items.find(p=>p.kind==='trashBagWhite');const peel=props.items.find(p=>p.kind==='bananaPeel');
assert(props.hit(bag,1000));assert(!props.hit(bag,1001));assert.equal(props.flies.length,36);
let attacks=0;props.onFlyHit=()=>attacks++;
const victim={x:bag.x+24-16,y:bag.y-16,hp:5,escaped:false};zombies=[victim];
const pos=props.flies.map(f=>[f.x,f.y]);
for(let t=1016;t<2500;t+=16)props.updateFlies(t,.016);
assert(attacks>0);assert(props.flies.some((f,i)=>f.x!==pos[i][0]||f.y!==pos[i][1]));
props.updateFlies(7000,.016);assert.equal(props.flies.length,0);
peel.x=320;peel.y=260; // clear area: full glide, no wall/solid in the way
const trapped={x:peel.x-16,y:peel.y-peel.height/2-29,hp:5,escaped:false};
assert(props.triggerBanana(trapped));assert(trapped.bananaSlip);assert.equal(trapped.hp,5);
const startX=trapped.x;
for(let t=0;t<1800;t+=16)props.updateBananaSlip(trapped,t,16);
assert(!trapped.bananaSlip);assert(Math.abs(trapped.x-startX+80)<1e-6);assert.equal(trapped.hp,5);
props.reset(224,5);assert.equal(props.flies.length,0);
console.log('Unused game prop source art removed, enhanced water, fly swarm targeting/expiry and banana trap passed.');

// Burning drum: blast, then an independent flame that ticks and expires.
props.reset(224,5);
const burnDrum=props.items.find(p=>p.kind==='messyDrumFire');
assert(props.hit(burnDrum,1000));assert.deepEqual(explosions.at(-1),['messyDrumFire','burnDrum']);
const burned={x:100,y:100,hp:5,escaped:false};zombies=[burned];
let ticks=0;props.onBurnTick=(z,d)=>{ticks++;z.hp-=d;};
assert(props.ignite(burned,burnDrum.spec.burn,1000));assert(burned.engulfed);
for(let t=1000;t<=4100;t+=16)props.updateBurning(t);
assert.equal(ticks,6);assert(!burned.engulfed&&props.burning.size===0);
// Flies never chase beyond their burst area.
props.reset(224,5);const sack=props.items.find(p=>p.kind==='trashBagWhite');
props.hit(sack,1000);zombies=[{x:sack.x+200,y:sack.y,hp:5,escaped:false}];
for(let t=1016;t<3000;t+=16)props.updateFlies(t,.016);
assert(props.flies.every(f=>!f.target&&Math.hypot(f.x-f.homeX,f.y-f.homeY)<72));
console.log('Burning drum flames and local fly swarm passed.');

// Blue fire: immune to the drum flame, doused by water, relights after 6s.
props.reset(224,5);
const blue={x:100,y:100,hp:5,escaped:false,blueFire:{dousedUntil:0}};zombies=[blue];
assert(props.blueBurning(blue,1000));assert(!props.ignite(blue,{duration:3000,interval:500,damage:.6},1000));
assert(props.douse(blue,1000));assert(!props.blueBurning(blue,6999));assert.equal(blue.sootUntil,7000);
props.updateBlue(7000);assert(props.blueBurning(blue,7000)&&blue.blueFire.relit);
assert(!props.douse({x:0,y:0,hp:5,escaped:false},1000));
console.log('Blue fire zombie douse and relight passed.');

// Ordinary props cannot enter the last sidewalk/curb tile.
// Both soccer and glass bottles can cross the road in every mode.
for(const [roadTop,roadRows] of [[192,7],[224,5]]){
  props.reset(roadTop,roadRows);zombies=[];vehicles=[];
  const ball=props.items.find(p=>p.kind==='soccerBall');
  assert.deepEqual([ball.width,ball.height],[14,14]);
  assert.equal(ball.asset.frames,16);
  const drum=props.items.find(p=>p.kind==='drum');
  const bottle=live();
  props.items=[drum,bottle,ball];
  drum.x=100;drum.y=roadTop-18;
  assert(props.moveProp(drum,0,1,1000));
  assert(!props.moveProp(drum,0,1,1016));
  bottle.x=400;bottle.y=roadTop-25;
  assert(props.kickBottle(bottle,0,1,1000));
  for(let t=1016;t<1300;t+=16)props.update(t,.016,null);
  assert(bottle.y>roadTop+25&&!bottle.breaking&&props.propAllowed(bottle,bottle.y,true));
  ball.x=300;ball.y=roadTop-24;
  assert(props.kickSoccer(ball,0,1,2000));
  for(let t=2016;t<2300;t+=16)props.updateSoccer(t,.016);
  assert(ball.y>roadTop+25&&!ball.destroyed);
  assert(props.kickSoccer(ball,1,-1,3300));
  assert(ball.vx>0&&ball.vy<0&&Math.abs(ball.vx+ball.vy)<1e-9);
  const submitted=[];props.submit({submit:o=>submitted.push(o)},3300);
  const sprite=submitted.find(o=>o.assetType==='soccer-ball');
  assert(sprite&&sprite.fixedShadow&&sprite.sourceRect.width===14&&sprite.sourceRect.height===14&&sprite.sourceRect.y===14);
  assert.equal(ball.asset.squashFrames,2);
  assert(!props.colliders().some(o=>o.prop===ball));
  assert(!props.hit(ball,3400)&&!ball.destroyed);
}
// Walking can capture/dribble but never fires; aimed kicks support all eight directions.
for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]){
  props.reset(224,5);zombies=[];vehicles=[];
  const ball=props.items.find(p=>p.kind==='soccerBall');props.items=[ball];
  ball.x=320;ball.y=160;
  const c=props.soccerCenter(ball),d=Math.hypot(dx,dy);
  const actor={x:c.x-16-dx/d*17,y:c.y-29-dy/d*17};
  props.moveBody(actor,dx/d*10,dy/d*10,{push:true,time:1000});
  assert.equal(Math.hypot(ball.vx,ball.vy),0);
  props.updateSoccer(1000,.016,actor);
  assert.equal(ball.carrier,actor);
  assert(!props.kickNearPlayer({x:0,y:0},{x:c.x+dx*100,y:c.y+dy*100},1000));
  const aim=props.soccerCenter(ball);
  assert(props.kickNearPlayer(actor,{x:aim.x+dx*100,y:aim.y+dy*100},1000));
  assert.equal(ball.carrier,null);assert.equal(ball.pickupAfter,1300);
  assert(Math.hypot(ball.vx,ball.vy)>400);
  assert(ball.vx*dx+ball.vy*dy>0,'kick direction '+[dx,dy]);
  assert(Math.abs(ball.vx*dy-ball.vy*dx)<1e-7);
  const start=props.soccerCenter(ball);
  for(let t=1016;t<1220;t+=16)props.updateSoccer(t,.016);
  assert((ball.x-start.x)*dx+(props.soccerCenter(ball).y-start.y)*dy>0);
  assert(!ball.destroyed);
}
// A moving car hits a stationary ball; the ball never disappears.
props.reset(224,5);
let soccer=props.items.find(p=>p.kind==='soccerBall');
props.items=[soccer];soccer.x=320;soccer.y=260;
vehicles=[{left:295,right:345,top:240,bottom:272,dx:85}];
let carHits=0;props.onContact=(x,y,t,kind)=>{if(kind==='car')carHits++;};
props.updateSoccer(1000,.05);
assert(carHits===1&&soccer.vx>0&&!soccer.destroyed);
vehicles=[];soccer.x=630;soccer.y=160;soccer.nextKick=0;
props.kickSoccer(soccer,1,0,2000);props.updateSoccer(2050,.05);
assert(soccer.vx<0&&soccer.x<=640-props.soccerRadius(soccer));
for(let t=2066;t<6000;t+=16)props.updateSoccer(t,.016);
assert.equal(soccer.vx,0);assert.equal(soccer.vy,0);
assert(props.kickSoccer(soccer,-1,1,6100));
assert(!soccer.destroyed);
// Medical kit is consumed only once if a successful recovery is possible.
props.reset(224,5);const kit=props.items.find(p=>p.kind==='medkit');
props.items=[kit];let healed=0;props.onMedkit=()=>false;
const patient={x:kit.x-16,y:kit.y-29};
props.update(1000,.016,patient);assert(!kit.destroyed);
props.onMedkit=()=>{healed++;return true;};
props.update(1016,.016,patient);props.update(1032,.016,patient);
assert(kit.destroyed&&healed===1);
console.log('Soccer: eight directions, persistent rolling, road crossing, moving-car/wall collision; props curb exclusion and medical pickup passed.');

// A kicked soccer ball is an attack: fast contacts damage and rebound,
// but idle balls or dead/escaped enemies cannot trigger damage.
for(const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1]]){
  props.reset(224,5);vehicles=[];
  const ball=props.items.find(p=>p.kind==='soccerBall');props.items=[ball];
  const d=Math.hypot(dx,dy),ux=dx/d,uy=dy/d;
  ball.x=320;ball.y=160+ball.height/2;
  const z={x:320+ux*35-16,y:160+uy*35-26,hp:5,escaped:false};zombies=[z];
  let hits=0;props.onSoccerHit=(enemy,p,damage,vx,vy)=>{
    hits++;assert(enemy===z&&p===ball);assert(vx*ux+vy*uy>.95);
    enemy.hp-=damage;
  };
  props.kickSoccer(ball,dx,dy,1000);
  for(let t=1016;t<1400;t+=16)props.updateSoccer(t,.016);
  assert.equal(hits,1,'hit '+[dx,dy]);assert.equal(z.hp,3);
  assert(ball.vx*ux+ball.vy*uy<0,'rebound '+[dx,dy]);assert(!ball.destroyed);
  // The same ball can be kicked and damage the same enemy again.
  ball.x=320;ball.y=160+ball.height/2;ball.vx=ball.vy=0;
  props.kickSoccer(ball,dx,dy,2000);
  for(let t=2016;t<2380;t+=16)props.updateSoccer(t,.016);
  assert.equal(hits,2);assert.equal(z.hp,1);
}
props.reset(224,5);vehicles=[];
const idleBall=props.items.find(p=>p.kind==='soccerBall');props.items=[idleBall];
idleBall.x=320;idleBall.y=167;
zombies=[{x:304,y:134,hp:5,escaped:false}];
props.onSoccerHit=()=>assert.fail('resting ball caused damage');
props.updateSoccer(1000,.05);assert.equal(zombies[0].hp,5);
assert(!idleBall.destroyed);
// Fly artwork is now a genuine 3x3 native sprite.
const previousDocument=global.document;
global.document={createElement:()=>({getContext:()=>({fillRect(){}})})};
for(const f of props.createFlyFrames())assert.deepEqual([f.width,f.height],[3,3]);
global.document=previousDocument;
console.log('Soccer damage, directional rebounds, re-kick and 3x3 flies passed.');

// Reachable travel limits are based on the player's real foot box, not the
// outermost visible pixel. Every movable prop can be approached from both
// sides and from above/below after reaching its permitted boundary.
for(const [roadTop,roadRows] of [[192,7],[224,5]]){
  props.onMedkit=()=>false;
  props.reset(roadTop,roadRows);zombies=[];vehicles=[];
  const all=props.items.slice(),limits=props.playerLimits();
  assert.deepEqual(limits,{minX:0,maxX:608,minY:0,maxY:320});
  for(const p of all){
    if(p.spec.flush)continue;
    assert(props.positionAllowed(p,p.x,p.y),'initial bounds '+p.kind);
    props.items=[p];
    const b=props.travelBounds(p);
    assert(b.minX<b.maxX&&b.minY<b.maxY);
    if(p.spec.soccer){
      // Kick back from all four corners, including diagonal directions.
      for(const sx of [-1,1])for(const sy of [-1,1]){
        p.x=sx<0?b.minX:b.maxX;p.y=sy<0?b.minY:b.maxY;
        p.vx=p.vy=0;p.nextKick=0;
        const actor={x:sx<0?limits.minX:limits.maxX,y:sy<0?limits.minY:limits.maxY};
        props.moveBody(actor,-sx*14,-sy*14,{...limits,push:true,time:4000});
        const c=props.soccerCenter(p);
        assert(props.kickNearPlayer(actor,{x:c.x-sx*100,y:c.y-sy*100},4000));
        assert(p.vx*sx<0&&p.vy*sy<0,'corner '+[sx,sy]);
        for(let i=0;i<70;i++){
          props.updateSoccer(4016+i*16,.016);
          assert(props.positionAllowed(p,p.x,p.y),'rolling ball left safe bounds');
        }
      }
      // A vehicle can knock a ball into an outer wall without trapping it.
      p.x=b.maxX;p.y=roadTop+30;p.vx=p.vy=0;
      const c=props.soccerCenter(p);vehicles=[{left:c.x-25,right:c.x+10,top:c.y-11,bottom:c.y+11,dx:45}];
      props.updateSoccer(6000,.05);vehicles=[];
      assert(props.positionAllowed(p,p.x,p.y)&&!p.destroyed);
      continue;
    }
    for(const side of ['left','right','top','bottom']){
      p.x=(side==='left'?b.minX:side==='right'?b.maxX:320);
      p.y=(side==='top'?b.minY:side==='bottom'?b.maxY:(b.minY+b.maxY)/2);
      p.launched=false;p.breaking=null;p.destroyed=false;p.vx=p.vy=0;
      const dx=side==='left'?1:side==='right'?-1:0,dy=side==='top'?1:side==='bottom'?-1:0;
      const original=[p.x,p.y];
      assert(props.positionAllowed(p,p.x,p.y));
      assert(!props.positionAllowed(p,p.x-dx,p.y-dy),p.kind+' beyond '+side);
      const face=p.y-p.spec.depth/2;
      const actor={x:side==='left'?limits.minX:side==='right'?limits.maxX:p.x-16,
        y:side==='top'?Math.max(0,p.y-p.spec.depth-33-3):
          side==='bottom'?p.y+1+3-25:face-29};
      props.moveBody(actor,dx*16,dy*16,{...limits,push:true,time:7000});
      if(p.spec.bottle)assert(!p.launched&&p.impacts===0&&(p.x-original[0])*dx+(p.y-original[1])*dy>0,'recover bottle '+side);
      else assert((p.x-original[0])*dx+(p.y-original[1])*dy>0,'recover '+p.kind+' '+side);
      assert(props.positionAllowed(p,p.x,p.y));
    }
  }
}
console.log('Four-corner soccer recovery and every movable prop accessible from each boundary in both road layouts passed.');

// Deliberate attack against a destroyable prop and three native squash phases.
props.reset(224,5);zombies=[];vehicles=[];
const attackBall=props.items.find(p=>p.spec.soccer),attackBag=props.items.find(p=>p.kind==='trashBagWhite');
props.items=[attackBall,attackBag];attackBall.x=200;attackBall.y=160;attackBag.x=253;attackBag.y=157;
const attacker={x:162,y:124,facing:'right'};
const propContacts=[];props.onContact=(x,y,time,kind)=>propContacts.push(kind);
assert(props.kickNearPlayer(attacker,{x:500,y:153},10000));
assert(!props.kickNearPlayer(attacker,{x:500,y:153},10010));
for(const [time,row] of [[10000,1],[10060,2],[10130,0]]){
  const submitted=[];props.submit({submit:o=>submitted.push(o)},time);
  assert.equal(submitted.find(o=>o.assetType==='soccer-ball').sourceRect.y,row*14);
}
for(let t=10016;t<10200;t+=16)props.updateSoccer(t,.016);
assert(attackBag.destroyed&&props.flies.length===36&&!attackBall.destroyed);
assert.deepEqual(propContacts,['prop']); // contact once; burst itself never emits a second
assert.equal(props.hit(attackBag,10201),false);assert.equal(propContacts.length,1);
console.log('Deliberate kick cooldown, native squash phases and destructible-prop attack passed.');

// Only the existing thin pattern is stored; rotation and squash frame timing are unchanged.
props.reset(224,5);const patternBall=props.items.find(p=>p.spec.soccer);
patternBall.angle=Math.PI/2;patternBall.squashAt=20000;
assert.equal(props.setSoccerStyle,undefined);
assert.equal(InteractivePropAssets.soccerBall.styles,undefined);
const atlas=Buffer.from(InteractivePropAssets.soccerBall.src.split(',')[1],'base64');
assert.equal(atlas.readUInt32BE(16),224);assert.equal(atlas.readUInt32BE(20),42);
for(const [time,row] of [[20000,1],[20060,2],[20130,0]]){
  const list=[];props.submit({submit:r=>list.push(r)},time);
  assert.deepEqual(list.find(r=>r.assetType==='soccer-ball').sourceRect,{x:56,y:row*14,width:14,height:14});
}
console.log('Only thin pattern remains; native pixels and squash frame timing preserved.');

// Both prone traps and the glass bottle use the shared ground-plane silhouette.
// Its bounce lifts the sprite, not the ground/depth reference.
props.reset(224,5);zombies=[];vehicles=[];
const shadowBottle=live();
shadowBottle.angle=Math.PI/2;shadowBottle.launched=true;
const propFrames=time=>{const submitted=[];props.submit({submit:o=>submitted.push(o)},time);return submitted;};
const rolling=propFrames(1000);
assert.equal(rolling.filter(o=>o.flatGround).length,2);
assert(rolling.find(o=>o.assetType==='banana-peel').flatGround);
const bottleFrame=rolling.find(o=>o.assetType==='interactive-prop'&&o.flatGround);
assert.equal(bottleFrame.sortGroundY,shadowBottle.y);
assert.equal(bottleFrame.rotation,Math.PI/2);
assert.equal(bottleFrame.offsetY,0);
shadowBottle.breaking={start:1000,angle:shadowBottle.angle};
const bouncing=propFrames(1160).find(o=>o.assetType==='interactive-prop'&&o.flatGround);
assert(bouncing.offsetY<0);
assert.equal(bouncing.sortGroundY,shadowBottle.y);
assert.equal(bouncing.x,bottleFrame.x);assert.equal(bouncing.y,bottleFrame.y);
console.log('Rotating glass bottle uses a flat shadow with a fixed ground pivot even while hopping.');

{
// Player is a real attack target, with no self-hit from a deliberate launch,
// and no contact effect from merely standing on environmental hazards.
const playerHits=[],playerSteps=[],playerStings=[],manholeFinishes=[];
const actors=[];
const hazards=new InteractiveProps({
  width:640,height:352,assets:InteractivePropAssets,
  ambient:PropAmbientAssets,explosions:{},getZombies:()=>actors,
  onZombieImpact:()=>{},onExplosion:()=>{},
  onPlayerImpact:(...args)=>playerHits.push(args),
  onPlayerGlassStep:(...args)=>playerSteps.push(args),
  onPlayerFlyHit:(...args)=>playerStings.push(args),
  onManholeComplete:(...args)=>manholeFinishes.push(args)
});
const victimPlayer={x:280,y:100,facing:'down'};
hazards.reset(224,5,{stageOne:true});let shot=hazards.items[0];
shot.x=273;shot.y=125+shot.height/2;shot.vx=200;shot.vy=0;
shot.playerContactAfter=1100;hazards.updateSoccer(1000,.05,victimPlayer);
assert.equal(playerHits.length,0);
shot.x=273;shot.y=125+shot.height/2;shot.vx=200;shot.vy=0;
hazards.updateSoccer(1100,.05,victimPlayer);assert.equal(playerHits.length,1);assert(!shot.carrier);
assert(shot.vx<0,'fast player contact rebounds');assert(playerHits[0][0]>0);
hazards.reset(224,5,{stageOne:true});shot=hazards.items[0];
shot.x=296;shot.y=129+shot.height/2;shot.vx=0;shot.vy=0;
hazards.updateSoccer(2000,.016,victimPlayer);assert.equal(shot.carrier,victimPlayer);assert.equal(playerHits.length,1);
hazards.reset(224,5,{stageTwo:true});shot=hazards.items[0];hazards.items=[shot];
shot.x=270;shot.y=126+shot.height/2;shot.vx=350;shot.vy=0;shot.launched=true;shot.playerContactAfter=3000;
hazards.updateBottles(2990,.015,victimPlayer);assert.equal(playerHits.length,1);
hazards.updateBottles(3001,.04,victimPlayer);assert.equal(playerHits.length,2);assert.equal(shot.impacts,1);
hazards.glassPatches=[{x:296,y:129},{x:296,y:129}];
hazards.updateGlass(4000,victimPlayer,{x:260,y:129});
assert.equal(playerSteps.length,1,'overlapping patches produce one shared injury event');
hazards.updateGlass(4010,{x:100,y:100});assert.equal(playerSteps.length,1);
hazards.reset(224,5);const bag=hazards.items.find(p=>p.spec.swarm);
bag.x=296;bag.y=116+bag.height*.55;hazards.releaseFlies(bag,5000);
const insect=hazards.flies[0];hazards.flies=[insect];
Object.assign(insect,{x:296,y:116,nextTarget:0,nextHit:5000});
hazards.updateFlies(5001,.001,victimPlayer);
assert.equal(insect.target,victimPlayer);assert.equal(playerStings.length,1);
assert.equal(playerHits.length,2);
const hole=hazards.items.find(p=>p.kind==='manhole');
const falling={x:hole.x-16,y:hole.y-hole.height/2-29,hp:4};
actors.push(falling);hazards.updateManhole(6000);assert(falling.manholeFall);
hazards.updateManhole(6779);assert.equal(manholeFinishes.length,0);
hazards.updateManhole(6780);assert.equal(manholeFinishes.length,1);assert(!falling.manholeFall);
hazards.updateManhole(6781);assert.equal(manholeFinishes.length,1);
console.log('Fast player/ball and bottle contacts, safe pickup/launch, overlapping glass and fly attack, completed manhole kill passed.');
}

{
// Mixed original scene: selecting the kick is based on what is present,
// rather than the stage. Possession always wins over a closer bottle.
let enemies=[],cars=[],contacts=[],kicks=[],injuries=0,glassHits=0,playerGlass=0;
const scene=new InteractiveProps({width:640,height:352,assets:InteractivePropAssets,
  ambient:PropAmbientAssets,explosions:{},getZombies:()=>enemies,getVehicles:()=>cars,
  onZombieImpact(){},onExplosion(){},onContact(x,y,t,kind){contacts.push(kind);},
  onSoccerKick(p){kicks.push(p.kind);},onSoccerHit(){injuries++;},
  onGlassStep(z){z.hp-=2;glassHits++;},onPlayerGlassStep(){playerGlass++;}});
const reset=()=>{enemies=[];cars=[];contacts=[];kicks=[];injuries=glassHits=playerGlass=0;scene.reset(224,5);
  return [scene.soccerBall(),scene.items.find(p=>p.spec.bottle)];};
let [ball,bottle]=reset();
const player={x:304,y:131,facing:'right'};
scene.items=[ball,bottle];Object.assign(ball,{x:340,y:167});Object.assign(bottle,{x:320,y:166.5});
assert.equal(scene.nearKickable(player,1000),bottle);
assert(scene.kickToward(scene.nearKickable(player,1000),player,null,1000));
assert.deepEqual(kicks,['glassBottle']);assert.equal(bottle.vx,350);
Object.assign(ball,{x:320,y:167});Object.assign(bottle,{x:310,y:166.5});
assert(scene.captureSoccer(ball,player,1301));
assert.equal(scene.nearKickable(player,1301),ball);
assert(scene.kickToward(scene.nearKickable(player,1301),player,null,1301));
assert.deepEqual(kicks,['glassBottle','soccerBall']);assert.equal(ball.vx,420);
assert.equal(ball.pickupAfter,1601);assert(!ball.carrier);
assert(!scene.captureSoccer(ball,player,1400));

// A held soccer ball stays legal when its preferred front is blocked.
[ball,bottle]=reset();
const wall=scene.items.find(p=>p.kind==='barricadeV');
scene.items=[ball,wall];
Object.assign(player,{x:304,y:120,facing:'right'});
Object.assign(ball,{x:320,y:154});Object.assign(wall,{x:345,y:170});
scene.updateSoccer(2000,.016,player);assert.equal(ball.carrier,player);
for(let i=1;i<=24;i++){
  const t=2000+i*16;
  scene.moveBody(player,1,0,{push:true,time:t,...scene.playerLimits()});
  scene.updateSoccer(t,.016,player);
  const c=scene.soccerCenter(ball);
  assert(!scene.soccerContact(c.x,c.y,scene.soccerRadius(ball),scene.footprint(wall)),'held ball overlaps solid prop');
  assert(scene.positionAllowed(ball,ball.x,ball.y));
}
assert.equal(injuries,0);assert.deepEqual(contacts,[]);

// Moving car strikes a held ball exactly once; the ball is not destroyed.
[ball]=reset();scene.items=[ball];Object.assign(player,{x:304,y:235,facing:'down'});
Object.assign(ball,{x:320,y:269});
scene.updateSoccer(3000,.016,player);assert.equal(ball.carrier,player);
cars=[{id:'car-1',left:295,right:345,top:240,bottom:272,dx:85}];
scene.updateCarriedSoccerTraffic(3050,.05);
assert.equal(ball.carrier,null);assert(ball.vx>0&&!ball.destroyed);assert.deepEqual(contacts,['car']);
assert(!scene.soccerContact(ball.x,ball.y-ball.height/2,scene.soccerRadius(ball),cars[0]));
scene.updateCarriedSoccerTraffic(3050,.05);assert.deepEqual(contacts,['car']);

// The same soccer ball can hit a bottle twice without double-spending
// durability; actual shatter produces a permanent hazard in original mode.
[ball,bottle]=reset();scene.items=[ball,bottle];
Object.assign(bottle,{x:360,y:167});Object.assign(ball,{x:320,y:167});
assert(scene.kickSoccer(ball,1,0,4000));
for(let t=4016;t<4200;t+=16)scene.updateSoccer(t,.016);
assert.equal(bottle.impacts,1);assert(!bottle.breaking);assert.deepEqual(contacts,['prop']);
Object.assign(ball,{x:320,y:167,vx:0,vy:0});
assert(scene.kickSoccer(ball,1,0,4700));
for(let t=4716;t<4900;t+=16)scene.updateSoccer(t,.016);
assert(bottle.breaking);assert.deepEqual(contacts,['prop','prop']);
scene.updateBreaking(5300);assert(bottle.destroyed&&scene.glassPatches.length===1);
const patch=scene.glassPatches[0];
enemies=[{x:patch.x-16,y:patch.y-29,hp:5,index:1}];
Object.assign(player,{x:patch.x-16,y:patch.y-29});
scene.updateGlass(5301,player);assert.equal(enemies[0].hp,3);assert.equal(glassHits,1);assert.equal(playerGlass,1);
assert.equal(scene.glassHopPose(enemies[0],5511).offsetY,-8);
scene.updateGlass(5400);assert.equal(glassHits,1);
const submitted=[];scene.submit({submit:o=>submitted.push(o)},6000);
assert.equal(submitted.filter(o=>o.assetType==='glass-ground').length,1);
scene.updateGlass(5951);assert.equal(enemies[0].hp,1);assert.equal(glassHits,2);
scene.reset(192,7,{stageOne:true});assert.equal(scene.items.length,1);assert.equal(scene.glassPatches.length,0);
scene.reset(224,5,{stageTwo:true});assert.equal(scene.items.length,10);assert.equal(scene.glassPatches.length,0);
scene.reset(224,5);assert.equal(scene.items.length,11);assert.equal(scene.glassPatches.length,0);
console.log('Shared original-mode selection, carried solid/car contact, ball-to-bottle impacts, shard render/damage and stage switching passed.');
}


// Independent physical pair scenarios: all movement uses the real common
// soccer update, not a mock rebound or injected position after the hit.
function soccerPairScene(positions,enemies=[]){
  const contacts=[],kicks=[],hits=[];
  const scene=new InteractiveProps({width:640,height:352,assets:InteractivePropAssets,
    explosions:{},getZombies:()=>enemies,onZombieImpact(){},onExplosion(){},
    onContact(x,y,time,kind){contacts.push({x,y,time,kind});},
    onSoccerKick(p){kicks.push(p);},
    onSoccerHit(z,p,damage){z.hp-=damage;hits.push({z,p,damage});}});
  const h=InteractivePropAssets.soccerBall.h;
  scene.reset(224,5,{placements:positions.map(([x,y])=>['soccerBall',x,y+h/2])});
  const balls=scene.soccerBalls();
  const separate=(a,b)=>assert(Math.hypot(a.x-b.x,a.y-b.y)>=scene.soccerRadius(a)+scene.soccerRadius(b)-.02,'overlapping soccer balls');
  return {scene,balls,contacts,kicks,hits,separate};
}
test('kicked soccer ball transfers momentum to a resting ball with one contact',()=>{
  const {scene,balls:[a,b],contacts,kicks,separate}=soccerPairScene([[100,160],[132,160]]);
  assert(scene.kickSoccer(a,1,0,1000));scene.updateSoccer(1080,.08);
  assert(a.vx>=0&&a.vx<80&&b.vx>300);
  assert.equal(contacts.length,1);assert.equal(contacts[0].kind,'soccer');
  assert.equal(kicks.length,1);separate(a,b);
  scene.updateSoccer(1096,.016);assert.equal(contacts.length,1);separate(a,b);
});
test('head-on soccer balls reverse without crossing regardless of update order',()=>{
  const run=reverse=>{
    const {scene,balls:[a,b],contacts,separate}=soccerPairScene([[200,160],[242,160]]);
    scene.kickSoccer(a,1,0,1000);scene.kickSoccer(b,-1,0,1000);
    if(reverse)scene.items.reverse();
    scene.updateSoccer(1080,.08);
    assert(a.x<b.x&&a.vx< -250&&b.vx>250);separate(a,b);
    assert.equal(contacts.length,1);return [a.x,a.vx,b.x,b.vx];
  };
  const a=run(false),b=run(true);for(let i=0;i<a.length;i++)assert(Math.abs(a[i]-b[i])<1e-6);
});
test('oblique soccer impact deflects both balls along the contact normal',()=>{
  const {scene,balls:[a,b],contacts,separate}=soccerPairScene([[100,160],[135,168]]);
  scene.kickSoccer(a,1,0,1000);scene.updateSoccer(1100,.1);
  assert(a.vy< -50&&b.vx>100&&b.vy>50);
  assert.equal(contacts.length,1);separate(a,b);
});
test('resting overlaps and a slow carried ball separate without attacks or contact FX',()=>{
  const {scene,balls:[a,b],contacts,kicks,separate}=soccerPairScene([[320,160],[320,160]]);
  const player={x:304,y:131,facing:'up'};
  assert(scene.captureSoccer(a,player,1000));
  scene.updateSoccer(1016,.016,player,{except:a});
  assert.equal(a.carrier,player);assert.equal(b.carrier,undefined);
  assert.equal(b.vx,0);assert.equal(b.vy,0);separate(a,b);
  assert.equal(contacts.length,0);assert.equal(kicks.length,0);
  scene.releaseCarriedSoccer(a,1100);
  b.x=a.x;b.y=a.y;
  scene.updateSoccer(1116,.016);separate(a,b);
  assert.equal(contacts.length,0);
});
test('a fast soccer impact knocks a carried ball free with momentum and no extra kick',()=>{
  const {scene,balls:[a,b],contacts,kicks,separate}=soccerPairScene([[320,160],[355,160]]);
  const player={x:304,y:131,facing:'up'};
  assert(scene.captureSoccer(a,player,1000));assert(scene.kickSoccer(b,-1,0,1000));
  scene.updateSoccer(1080,.08,player,{except:a});
  assert(!a.carrier);assert(a.vx< -300);assert.equal(a.pickupAfter,1380);
  assert.equal(contacts.length,1);assert.equal(kicks.length,1);separate(a,b);
});
test('a ball accelerated by another ball can damage a zombie through the normal hit path',()=>{
  const z={x:175,y:131,hp:4};
  const {scene,balls:[a,b],kicks,hits}=soccerPairScene([[100,160],[135,160]],[z]);
  scene.kickSoccer(a,1,0,1000);
  for(let t=1016;t<=1320;t+=16)scene.updateSoccer(t,.016);
  assert.equal(z.hp,2);assert.equal(hits.length,1);assert.equal(hits[0].p,b);
  assert.equal(kicks.length,1);
});
test('ball pair separation stays inside travel bounds near a wall',()=>{
  const {scene,balls:[a,b],contacts,separate}=soccerPairScene([[31,160],[35,160]]);
  scene.updateSoccer(1016,.016);separate(a,b);
  for(const p of [a,b])assert(scene.positionAllowed(p,p.x,p.y,{moving:true}));
  assert.equal(contacts.length,0);
});

test('every sidewalk-limited movable prop shows gold and a short curb guide only on rejected downward pushes',()=>{
  const kinds=['drum','barricadeH','barricadeV','messyDrumFire','trashBagWhite','waterBottleBig','medkit'];
  for(const [roadTop,roadRows] of [[192,7],[224,5]]){
    for(const kind of kinds){
      let contacts=0;
      const local=new InteractiveProps({width:640,height:352,assets:InteractivePropAssets,
        getZombies:()=>[],onZombieImpact:()=>contacts++,onContact:()=>contacts++});
      local.reset(roadTop,roadRows,{placements:[[kind,320,roadTop-17]]});
      const p=local.items[0],edge=local.propBoundary;
      function rendered(time){
        const items=[],guides=[];
        local.submit({submit:o=>items.push(o),submitBoundaryGuide:g=>guides.push(g)},time);
        return {items,guides};
      }
      assert.equal(p.y,edge-1);
      assert.equal(rendered(999).items[0].feedback,'none');
      assert.equal(rendered(999).guides.length,0);
      // Exercise the actual player collision path rather than manually flagging.
      const actor={x:p.x-16,y:p.y-p.spec.depth-33};
      const pos=[p.x,p.y];
      local.moveBody(actor,0,2,{...local.playerLimits(),push:true,time:1000,dt:.016});
      assert.deepEqual([p.x,p.y],pos,kind+' stays on the sidewalk');
      let out=rendered(1000);
      assert.equal(out.items[0].feedback,'boundary',kind);
      assert.deepEqual(out.guides,[{x:p.x,y:edge,width:Math.max(p.width,p.spec.halfWidth*2)+8}]);
      assert.equal(rendered(1179).items[0].feedback,'boundary');
      assert.equal(rendered(1180).items[0].feedback,'none');
      assert.equal(rendered(1180).guides.length,0);
      local.moveBody(actor,0,2,{...local.playerLimits(),push:true,time:1200,dt:.016});
      assert.equal(rendered(1200).items[0].feedback,'boundary','holding down refreshes it');
      assert(local.moveProp(p,0,-1,1216),'moving away remains possible');
      assert.equal(rendered(1216).items[0].feedback,'none');
      assert.equal(rendered(1216).guides.length,0);
      p.x=local.travelBounds(p).minX;
      assert(!local.moveProp(p,-2,0,1300),'world wall still blocks');
      assert.equal(rendered(1300).items[0].feedback,'none','other walls do not claim a curb limit');
      assert.equal(contacts,0,'the cue is not a damage or physical impact event');
      local.reset(roadTop,roadRows,{placements:[[kind,320,roadTop-17]]});
      assert.equal(rendered(1310).guides.length,0,'no stale feedback on restart');
    }
    // The road-crossing exceptions must not receive a false warning.
    for(const kind of ['glassBottle','bananaPeel','soccerBall','manhole']){
      const local=new InteractiveProps({width:640,height:352,assets:InteractivePropAssets,getZombies:()=>[]});
      local.reset(roadTop,roadRows,{placements:[[kind,320,roadTop-17]]});
      const p=local.items[0];
      if(p.spec.bottle||p.spec.slip)assert(local.moveProp(p,0,20,1000));
      const guides=[];local.submit({submit(){},submitBoundaryGuide:g=>guides.push(g)},1000);
      assert.equal(guides.length,0,kind);
    }
  }
});

test('a fast kicked glass bottle bursts a bag once and keeps the normal two-impact bottle durability',()=>{
  for(const used of [0,1]){
    const contacts=[],bursts=[];
    const local=new InteractiveProps({width:640,height:352,assets:InteractivePropAssets,ambient:PropAmbientAssets,
      getZombies:()=>[],onContact:(x,y,t,kind)=>contacts.push(kind),onSwarm:p=>bursts.push(p)});
    local.reset(224,5,{placements:[['glassBottle',200,160],['trashBagWhite',253,157]]});
    const [bottle,bag]=local.items;bottle.impacts=used;
    // A walking push cannot trigger the bag, even when the two props meet.
    assert(!local.moveProp(bottle,50,0,900));
    assert(!bag.destroyed&&local.flies.length===0);
    assert(local.kickBottle(bottle,1,0,1000));
    for(let t=1016;t<=1400;t+=16)local.updateBottles(t,.016);
    assert(bag.destroyed);assert.deepEqual(bursts,[bag]);assert.equal(local.flies.length,36);
    assert.equal(bottle.impacts,used+1);assert(!bottle.launched);
    assert.deepEqual(contacts,['prop'],'single physical contact plus the dedicated bag burst');
    if(used===0){assert(!bottle.breaking&&!bottle.destroyed);}
    else{
      assert(bottle.breaking);local.updateBreaking(2000);
      assert(bottle.destroyed);assert.equal(local.glassPatches.length,1);
    }
    assert(!local.hit(bag,2100));assert.equal(bursts.length,1);
  }
  const local=new InteractiveProps({width:640,height:352,assets:InteractivePropAssets,getZombies:()=>[]});
  local.reset(224,5,{placements:[['glassBottle',200,160],['trashBagWhite',212,157]]});
  const [bottle,bag]=local.items;
  Object.assign(bottle,{launched:true,vx:20,vy:0});
  local.updateBottles(1000,.1);
  assert(!bag.destroyed&&local.flies.length===0,'a low-speed contact does not trigger a swarm');
});

test('2x2 garbage-bag cluster is locked by touching ground footprints, not necessarily touching artwork',()=>{
  for(const [roadTop,rows] of [[192,7],[224,5]]){
    const local=new InteractiveProps({width:640,height:352,assets:InteractivePropAssets,ambient:PropAmbientAssets,
      getZombies:()=>[]});
    const kind='trashBagWhite',x=320,y=120;
    const setup=(dx,dy)=>local.reset(roadTop,rows,{placements:[[kind,x,y],[kind,x+dx,y],[kind,x,y+dy],[kind,x+dx,y+dy]]});
    const positions=()=>local.items.map(p=>[p.x,p.y]);
    const push=(actor,dx,dy)=>local.moveBody(actor,dx,dy,{...local.playerLimits(),push:true,time:1000,dt:.016});
    // Footprints are 12px wide, 7px deep. Test player foot approaches
    // on all sides, including diagonal steps and offsets near corners.
    setup(12,7);const original=positions();
    for(let ay=y-46;ay<=y+10;ay++)for(let ax=x-42;ax<=x+38;ax++){
      if(local.actorBlocked(ax,ay))continue;
      for(const dx of [-2,0,2])for(const dy of [-2,0,2]){
        if(!dx&&!dy)continue;
        push({x:ax,y:ay},dx,dy);
        assert.deepEqual(positions(),original,'tight cluster does not move from '+[ax,ay,dx,dy]);
      }
    }
    assert(local.items.every(p=>!p.destroyed));
    // Visually touching sprites have a larger vertical separation than the
    // footprints, so the avatar can get between rows and push one outward.
    const asset=InteractivePropAssets[kind];
    setup(asset.w,asset.h);
    const top=local.items[0],before=top.y,actor={x:top.x-16,y:top.y+1-25};
    assert(!local.actorBlocked(actor.x,actor.y),'feet fit between visually touching rows');
    push(actor,0,-2);
    assert(top.y<before,'the upper bag can be pushed outward');
  }
});

test('zombies walk through intact garbage bags without moving or bursting them; player and prop collisions remain',()=>{
  const local=new InteractiveProps({width:640,height:352,assets:InteractivePropAssets,ambient:PropAmbientAssets,getZombies:()=>[]});
  local.reset(224,5,{placements:[['trashBagWhite',320,130]]});
  const [bag]=local.items,original=[bag.x,bag.y];
  for(const type of ['일반','강화','점프']){
    const zombie={x:304,y:60,type:{name:type},hp:4};
    const moved=local.moveBody(zombie,0,100,{time:1000});
    assert.equal(moved.dy,100,type);assert.deepEqual([bag.x,bag.y],original);
    assert(!bag.destroyed&&local.flies.length===0);
  }
  const player={x:304,y:60};
  local.moveBody(player,0,100,{time:1000});
  assert(player.y+33<=bag.y-bag.spec.depth+.01,'player knockback still collides');
  const blocker={x:player.x,y:player.y};
  local.moveBody(blocker,0,5,{push:true,time:1100,dt:.1});
  assert(bag.y>original[1],'player walking still pushes the bag');
  assert(!bag.destroyed&&local.flies.length===0);
  local.reset(224,5,{placements:[['trashBagWhite',320,130],['barricadeH',320,170]]});
  const zombie={x:304,y:60,type:{name:'일반'},hp:4};
  local.moveBody(zombie,0,130,{time:1200});
  assert(zombie.y+29>130,'passed bag');
  assert(zombie.y+33<=local.items[1].y-local.items[1].spec.depth+.01,'other solid props still block zombies');
});
