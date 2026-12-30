// Run: node stage-two.test.cjs
const assert=require('node:assert/strict');
global.window=global;
require('./interactive-prop-assets.js');
require('./prop-ambient-assets.js');
require('./stage-two-glass-assets.js');
require('./interactive-props.js');
let zombies=[],vehicles=[],breaks=0,steps=0,direct=0,kicks=0;
for(const a of Object.values(PropAmbientAssets))a.image={id:a.id};
for(const a of Object.values(InteractivePropAssets))a.image={id:a.id};
const props=new InteractiveProps({width:640,height:352,assets:InteractivePropAssets,ambient:PropAmbientAssets,explosions:{},
  getZombies:()=>zombies,getVehicles:()=>vehicles,onZombieImpact(){},onBottleBreak(){breaks++},
  onBottleHit(z){z.hp-=2;direct++},onGlassStep(z){z.hp-=2;steps++},onSoccerKick(){kicks++}});
const reset=(top=224,rows=5)=>{zombies=[];vehicles=[];breaks=steps=direct=kicks=0;props.reset(top,rows,{stageTwo:true});return props.items[0]};
for(const [top,rows] of [[224,5],[192,7]]){
  reset(top,rows);assert.equal(props.items.length,10);assert(props.items.every(p=>p.kind==='glassBottle'&&props.positionAllowed(p,p.x,p.y)));
  assert.equal(new Set(props.items.map(p=>p.angle)).size,10);
  assert(props.items.every(p=>p.angle>=0&&p.angle<Math.PI*2));
  assert(props.items.every(p=>props.travelBounds(p).maxY>top+rows*16));
  assert.equal(props.glassPatches.length,0);
}
let p=reset();props.items=[p];p.x=300;p.y=210;
// Walking pushes without spending durability or launching. Kick uses native sprite and spins across curb.
const player={x:284,y:210-29-12,facing:'down'};
const moved=props.moveBody(player,0,10,{push:true,time:1000,...props.playerLimits()});
assert(moved.dy>0&&p.y>210);assert(!p.launched&&p.impacts===0);
assert(props.canKick(player,1000));assert(props.kickNearBottle(player,null,1000));assert.equal(kicks,1);
let t=1000;while(t<3500&&p.launched){t+=16;props.update(t,.016);}
assert(p.y>224);assert.equal(p.impacts,1);assert(!p.destroyed&&!p.breaking);assert(p.bump);
props.update(t+300,.016);assert.equal(p.impacts,1);
assert(props.kickBottle(p,0,1,t+350));props.update(t+366,.016);
assert(p.breaking);props.update(t+686,.016);assert(p.destroyed);assert.equal(breaks,1);assert.equal(props.glassPatches.length,1);
const patch=props.glassPatches[0];
// Ground hazard persists, does not double-hit on overlap, uses foot contact and jumps.
const z={x:patch.x-16,y:patch.y-29,hp:4};zombies=[z];
props.glassPatches.push({...patch,variant:(patch.variant+1)%12});
props.updateGlass(t+700);assert.equal(z.hp,2);assert.equal(steps,1);assert(props.glassHopPose(z,t+910).offsetY<=-7);
const reaction=Array.from({length:42},(_,i)=>props.glassHopPose(z,t+700+i*10));
assert(reaction.every(p=>p.rotation===0&&p.offsetX===0&&p.offsetY>=-8&&p.offsetY<=0));
assert.equal(reaction[0].offsetY,0);
assert.equal(reaction[10].walkPose,2);
assert.equal(reaction[41].offsetY,0);assert.equal(reaction[41].walkPose,0);
assert.equal(Math.min(...reaction.map(p=>p.offsetY)),-8);
const apex=reaction.findIndex(p=>p.offsetY===-8);
for(let i=1;i<=apex;i++)assert(reaction[i].offsetY<=reaction[i-1].offsetY);
for(let i=apex+1;i<reaction.length;i++)assert(reaction[i].offsetY>=reaction[i-1].offsetY);
assert.equal(props.glassHopPose(z,t+1120),null);
props.updateGlass(t+800);assert.equal(steps,1);
props.updateGlass(t+1350);assert.equal(z.hp,0);assert.equal(steps,2);
props.updateGlass(t+2000);assert.equal(steps,2);
const draw=[];props.submit({submit:o=>draw.push(o)},t+20000);
const mats=draw.filter(o=>o.assetType==='glass-ground');assert.equal(mats.length,2);assert.notDeepEqual(mats[0].sourceRect,mats[1].sourceRect);
assert(mats.every(o=>o.sourceRect.width===48&&o.sourceRect.height===32));
// Bottle/bottle contact damages each exactly once and can break both at once.
p=reset();const q=props.items[1];props.items=[p,q];let contacts=[];props.onContact=(x,y,time,kind)=>contacts.push(kind);p.x=260;q.x=300;p.y=q.y=250;
assert(props.kickBottle(p,1,0,1000));for(t=1016;t<1500&&p.launched;t+=16)props.update(t,.016);
assert.equal(p.impacts,1);assert.equal(q.impacts,1);assert.deepEqual(contacts,['prop']);
assert(props.kickBottle(p,1,0,1800));props.update(1816,.016);
assert(p.breaking&&q.breaking);props.update(2140,.016);
assert.equal(breaks,2);assert.deepEqual(contacts,['prop','prop']);assert.equal(props.glassPatches.length,2);assert.notEqual(props.glassPatches[0].variant,props.glassPatches[1].variant);
// Moving cars can hit rolling OR stationary bottles, without repeat overlap damage.
p=reset();contacts=[];props.items=[p];p.x=300;p.y=250;vehicles=[{id:1,left:310,right:350,top:230,bottom:255,dx:35}];
props.update(1000,.016);assert.equal(p.impacts,1);
props.update(1500,.016);assert.equal(p.impacts,1);assert.deepEqual(contacts,['car']);
vehicles=[];props.update(1600,.016);vehicles=[{id:2,left:280,right:320,top:230,bottom:255,dx:35}];
props.update(1700,.016);assert(p.breaking);assert.deepEqual(contacts,['car','car']);
p=reset();props.items=[p];p.x=300;p.y=250;zombies=[{x:284,y:190,hp:4}];
props.kickBottle(p,0,-1,1000);for(t=1016;t<1500&&p.launched;t+=16)props.update(t,.016);
assert.equal(direct,1);assert.equal(zombies[0].hp,2);assert.equal(p.impacts,1);
props.reset(224,5,{stageOne:true});assert.equal(props.items.length,1);assert.equal(props.glassPatches.length,0);assert(!props.stageTwo);
console.log('Stage 2: ten bottles, randomized positions/angles, push, kick, road crossing, two impacts, paired shatter, permanent glass, hop, cooldown, car contact and reset passed.');

// Execute actual stage-level state functions, not a rewritten mission simulation.
const fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(require('node:path').join(__dirname,'background.js'),'utf8');
const boot=src.indexOf('  Promise.all(Object.entries(sources)');assert(boot>0);
const elements=new Map();
const element=id=>{if(!elements.has(id))elements.set(id,{style:{setProperty(){}},dataset:{},getContext:()=>({}),setAttribute(){}});return elements.get(id)};
require('./blood-game-assets.js');require('./rendering.js');
const context={window:{addEventListener(){},PropAmbientAssets:{stageOneImpact:{id:'impact'}}},document:{querySelector:id=>id==='#game-stage'?null:element(id),createElement:()=>element('canvas')},
  GameRendering,Math,console,testProps:props,testBloodAssets:BloodGameAssets};
vm.runInNewContext(src.slice(0,boot)+`
  props=testProps;combat={effects:[],bloodStains:[],deathRemains:[],hitReactions:[],bloodAssets:testBloodAssets,addEffect(){},contactImpact(){}};
  activeTopRows=14;activeRoadRows=5;stageTwo=true;resetGame(0);
  window.test={get enemies(){return getZombieLayout(activeTopRows)},get cars(){return carLanes},get kills(){return missionKills},get bonus(){return missionBonus()},
  updateZombieWalk,updateDefenseAttacks,finishGame,recordMissionKill,resetGame,tryKick,player,updateHUD,
  render(time){zombieWalkAtlas||={};const out=[];submitZombies({submit:o=>out.push(o)},time);return out},
  switchOriginal(){stageTwo=false;stageOne=false;resetGame(0);},switchOne(){stageTwo=false;stageOne=true;resetGame(0);}
  };
})();`,context);
const game=context.window.test;
assert.equal(game.enemies.length,10);assert.equal(game.cars.length,0);
assert(game.enemies.every(z=>z.active&&z.hp===4&&!z.blueFire));
assert.equal(game.enemies.filter(z=>z.speed===7.5).length,2);
assert.equal(element('#mission-count').textContent,'0/10');
const first=game.enemies[0],initialY=first.y;game.updateZombieWalk(1000,1000);assert.equal(first.y,initialY+first.speed);
first.glassHop={start:1000,duration:420,leftFoot:true};const yy=first.y;game.updateZombieWalk(1210,210);assert.equal(first.y,yy);
const hop=game.render(1210).find(o=>o.offsetY<0);assert(hop&&hop.fixedShadow&&hop.sourceRect.width===32);
assert.equal(hop.rotation,0);assert.equal(hop.offsetX,0);
assert.equal(hop.sourceRect.y,Math.floor(first.index/8)*32+2*256);
const landing=game.render(1390)[0];assert.equal(landing.offsetY,0);assert.equal(landing.sourceRect.y,Math.floor(first.index/8)*32);
game.updateZombieWalk(1430,10);assert(first.y>yy);
for(const z of game.enemies)game.recordMissionKill(z,'glass');assert(game.bonus&&game.kills===10);
props.addGlassPatch(props.items[1],1900); // required patch already exists
props.items[0].breaking={start:1999,angle:0};assert(game.finishGame(2000)); // unrelated shatter cannot delay clear

assert.match(element('#game-over-stats').textContent,/보너스 미션 달성/);
game.resetGame(3000);game.enemies[0].bottleHit=true;
for(const z of game.enemies)game.recordMissionKill(z,'glass');assert(!game.bonus&&game.kills===10);
assert.equal(game.finishGame(4000),false); // a missing required patch delays clear, not particles
props.breakBottle(props.items[0],4000);props.updateBreaking(4319);assert(!game.finishGame(4319));
props.updateBreaking(4320);assert.equal(props.glassPatches.length,1);assert(game.finishGame(4320));
game.resetGame(5000);game.recordMissionKill(game.enemies[0],'other');assert.equal(game.kills,0);
assert.equal(element('#mission-tutorial-caption').textContent,'유리병 깨기');
assert.equal(element('#mission-tutorial').hidden,false);
assert.equal(element('#mission-tutorial').dataset.done,'false');
const tutorialBottle=props.items[0];
assert(props.stageTwoImpact(tutorialBottle,5100));game.updateHUD(5100);
assert.equal(element('#mission-tutorial').dataset.done,'false');
assert(props.stageTwoImpact(tutorialBottle,5400));props.updateBreaking(5719);game.updateHUD(5719);
assert.equal(element('#mission-tutorial').dataset.done,'false');
props.updateBreaking(5720);game.updateHUD(5720);
assert.equal(props.glassPatches.length,1);assert.equal(element('#mission-tutorial').dataset.done,'true');
assert.equal(element('#mission-tutorial').dataset.celebrating,'true');
game.updateHUD(6370);assert.equal(element('#mission-tutorial').dataset.celebrating,'false');
assert(!game.finishGame(6370));
for(const z of game.enemies)game.recordMissionKill(z,'bottle');assert.equal(game.kills,10);assert(!game.bonus);
assert(game.finishGame(6371));
game.switchOne();assert.equal(element('#mission-tutorial-caption').textContent,'축구공 드리블하기');
assert.equal(element('#mission-tutorial').dataset.done,'false');
assert.equal(element('#mission-tutorial').dataset.celebrating,'false');
assert.equal(game.enemies.length,8);assert.equal(props.items[0].kind,'soccerBall');
game.switchOriginal();assert.equal(element('#mission-tutorial').hidden,true);
assert.equal(game.enemies.length,64);assert.equal(props.items.length,11);
console.log('Stage 2 state: fixed ten enemies, native hop, mission and strict shard-only bonus, clear, stage switching passed.');
