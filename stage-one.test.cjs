const assert=require('node:assert/strict');
global.window=global;
require('./interactive-prop-assets.js');
require('./interactive-props.js');
let zombies=[],hits=[];
const props=new InteractiveProps({
  width:640,height:352,assets:InteractivePropAssets,explosions:{},
  getZombies:()=>zombies,onSoccerHit:(z,p,damage,dx,dy,time,x,y,ricochet)=>{
    z.hp-=damage;hits.push({z,damage,ricochet,dx,dy});
  }
});
const start=()=>{zombies=[];hits=[];props.reset(224,5,{stageOne:true});return props.items[0];};
let p=start();
assert.deepEqual(props.items.map(p=>p.kind),['soccerBall']);
assert.deepEqual(props.soccerCenter(p),{x:320,y:264});
props.reset(192,7,{stageOne:true});
assert.deepEqual(props.soccerCenter(props.items[0]),{x:320,y:248});
// Contact captures the ball. It follows through turns and at all corner positions.
p=start();const player={x:304,y:264-29+15,facing:'up'};
props.moveBody(player,0,-15,{push:true,time:1000,...props.playerLimits()});
props.updateSoccer(1000,.016,player);
assert.equal(p.carrier,player);assert.equal(p.vx,0);assert.equal(p.vy,0);assert.equal(p.kickHits,null);
// The down/side dribble is projected onto the lower body, not far below the feet.
const centerOffset=()=>{const c=props.soccerCenter(p);return {x:c.x-player.x-16,y:c.y-player.y-29}};
const checkCarry=(settled=false)=>{
  const c=props.soccerCenter(p),box={left:player.x+10,right:player.x+22,top:player.y+25,bottom:player.y+33};
  const gap=Math.hypot(c.x-Math.max(box.left,Math.min(c.x,box.right)),c.y-Math.max(box.top,Math.min(c.y,box.bottom)));
  assert(gap<=props.soccerRadius(p)+10+1e-7,gap);
  // A carried ball may visually overlap the foot in the down/front pose.
  if(settled)assert(Number.isFinite(gap));
  assert(props.positionAllowed(p,p.x,p.y));assert.equal(props.nearSoccer(player),p);
};
const walk=(dx,dy,frames=15)=>{
  for(let i=0;i<frames;i++){
    props.moveBody(player,dx,dy,{push:true,time:1050+i*16,...props.playerLimits()});
    props.updateSoccer(1050+i*16,.016,player);checkCarry();
  }
  checkCarry(true);
};
walk(0,2);assert(Math.abs(centerOffset().x)<1e-6&&Math.abs(centerOffset().y+2)<1e-6);
const drawBall=()=>{const out=[];props.submit({submit:o=>out.push(o)},1100);return out.find(o=>o.assetType==='soccer-ball')};
assert.equal(drawBall().y,player.y+27);assert.equal(drawBall().sortGroundY,Math.round(player.y)+32);assert.equal(drawBall().sortOrder,1);
walk(2,0);assert(centerOffset().x>13&&Math.abs(centerOffset().y+5)<1e-6);assert.equal(drawBall().sortOrder,1);
// Reversing left/right must be a straight foot-level transfer, not an orbit.
let previous=centerOffset().x;
for(let i=0;i<15;i++){
  props.moveBody(player,-2,0,{push:true,time:1400+i*16,...props.playerLimits()});
  props.updateSoccer(1400+i*16,.016,player);
  const c=centerOffset();assert(Math.abs(c.y+5)<1e-6);
  assert(c.x<=previous+1e-6&&previous-c.x<=260*.016+1e-6);previous=c.x;checkCarry();
}
assert(centerOffset().x<-13);checkCarry(true);
walk(0,-2);assert(Math.abs(centerOffset().x)<1e-6&&centerOffset().y<-11);assert.equal(drawBall().sortGroundY,null);
// At all corners every orientation settles into a reachable, legal target.
for(const [x,y] of [[0,0],[608,0],[608,320],[0,320],[304,160]]){
  props.moveBody(player,x-player.x,y-player.y,{push:true,time:1800,...props.playerLimits()});
  for(const dir of ['up','right','down','left']){
    p.carryDirection=dir;
    for(let i=0;i<20;i++){props.updateSoccer(1800+i*16,.016,player);checkCarry();}
    checkCarry(true);assert.equal(p.carrier,player);
  }
}
assert.equal(hits.length,0);
assert(props.kickNearPlayer(player,{x:320,y:0},2000));assert.equal(p.carrier,null);assert.equal(drawBall().sortGroundY,null);
props.updateSoccer(2016,.016,player);assert.equal(p.carrier,null);
const cc=props.soccerCenter(p);player.x=cc.x-16;player.y=cc.y-29;
p.vx=2;p.vy=0;props.updateSoccer(2400,.016,player);assert.equal(p.carrier,player);assert.equal(p.vx,0);
// Same kick hits one zombie, rebounds into another with half speed.
p=start();const a={x:300,y:110,hp:4},b={x:300,y:190,hp:4};
zombies=[a,b];p.x=316;p.y=170+p.height/2;
assert(props.kickSoccer(p,0,-1,1000));
let firstBounce=null;
for(let i=1;i<=64;i++){
  const previous=hits.length;
  props.updateSoccer(1000+i*16,.016);
  if(!firstBounce&&hits.length>previous)firstBounce=Math.hypot(p.vx,p.vy);
}
assert(firstBounce>100&&firstBounce<210,firstBounce);
assert.equal(a.hp,2);assert.equal(b.hp,2);
assert.deepEqual(hits.map(h=>h.ricochet),[false,true]);
// A new kick resets the chain; two valid hits eliminate the same zombie.
p.x=316;p.y=170+p.height/2;b.x=500;
assert(props.kickSoccer(p,0,-1,3000));
for(let i=1;i<=30;i++)props.updateSoccer(3000+i*16,.016);
assert.equal(a.hp,0);assert.equal(hits.at(-1).ricochet,false);
// A zombie whose hands are at the HP bar must still be hittable.
p=start();const edge={x:300,y:329,hp:4};zombies=[edge];p.x=316;p.y=270+p.height/2;
assert(props.kickSoccer(p,0,1,5000));
for(let i=1;i<22;i++)props.updateSoccer(5000+i*16,.016);
assert.equal(edge.hp,2);
props.reset(224,5);
assert(!props.stageOne);assert.equal(props.items.length,11);
console.log('Stage 1 tutorial: isolated props, center ball, dribble, two hits, half-speed bounce, same-kick bonus and original mode reset passed.');

// Execute the actual background game-state functions without a browser or image loading.
const fs=require('node:fs'),vm=require('node:vm');
const gameSource=fs.readFileSync(require('node:path').join(__dirname,'background.js'),'utf8');
const boot=gameSource.indexOf('  Promise.all(Object.entries(sources)');
assert(boot>0);
const elements=new Map();
const element=id=>{
  if(!elements.has(id))elements.set(id,{style:{setProperty(key,value){this[key]=value}},dataset:{},getContext:()=>({}),setAttribute(){}});
  return elements.get(id);
};
const impactAsset={id:'kinetic-impact'};
require('./blood-game-assets.js');
const bloodAssets=BloodGameAssets.map(a=>({...a,image:{id:a.id}}));
require('./rendering.js');
const themeProbe={cssCombatColor(key){return {bloodMid:'#b60004',hurt:'#d00001',hpTrack:'#550208'}[key]}};
const context={window:{addEventListener(){},PropAmbientAssets:{stageOneImpact:impactAsset}},document:{querySelector:id=>id==='#game-stage'?null:element(id),createElement:()=>element('canvas')},
  GameRendering:{...GameRendering,ScreenShake:class{reset(){this.triggers=[]} trigger(time,settings){this.triggers.push({time,settings})} sample(){return {x:0,y:0}}}},Math,console,testProps:props,testBloodAssets:bloodAssets,testStyles:themeProbe,testImpactAsset:impactAsset};
vm.runInNewContext(gameSource.slice(0,boot)+`
  props=testProps;
  combat={effects:[],bloodStains:[],deathRemains:[],hitReactions:[],bloodAssets:testBloodAssets,addEffect(asset,x,y,time){this.effects.push({asset,x,y,time})},contactImpact(x,y,time){this.addEffect(testImpactAsset,x,y,time)}};
  activeTopRows=14;activeRoadRows=5;stageOne=true;
  resetGame(0);
  const enemies=getZombieLayout(activeTopRows);
  window.test={enemies,player,get cars(){return carLanes},get health(){return health},get gameOver(){return gameOver},get effects(){return combat.effects},
    get shakes(){return cameraShake.triggers},selectZombieBloodAsset,getZombieBloodOrigin,
    applyTheme(){const previous=assetStyles;assetStyles=testStyles;applyBloodTheme();assetStyles=previous;},
    updateZombieWalk,updateDefenseAttacks,defenseAttackPose,startZombieHitFlash,updateHUD,resetGame,setMouseMoveTarget,updatePlayer,pressedKeys,hurtPlayer,loseHealth,finishGame,recordMissionKill,checkPlayerCollisions,
    currentEnemies(){return getZombieLayout(activeTopRows)},
    setBonus(){missionRicochet=true;},get gameEndTime(){return gameEndTime},get missionKills(){return missionKills},
    render(time){zombieWalkAtlas ||= {id:'original-walk-atlas'};const out=[];submitZombies({submit:o=>out.push(o)},time);return out},
    original(){stageOne=false;resetGame(0);return getZombieLayout(activeTopRows)}};
})();`,context);
const game=context.window.test;
// Palette changes update both HUD and end-panel colors without resetting play.
const initialEnemies=game.enemies;
game.applyTheme();
assert.equal(element('#game-hud').style['--hp-fill'],'#b60004');
assert.equal(element('#game-over').style['--hp-hurt'],'#d00001');
assert.equal(element('#game-hud').style['--hp-track'],'#550208');
assert.equal(game.enemies,initialEnemies);assert.equal(game.health,25);
assert.equal(game.enemies.length,8);assert.equal(new Set(game.enemies.map(z=>z.index)).size,8);
assert.equal(game.enemies.filter(z=>z.speed===7.5).length,2);
assert.equal(game.enemies.filter(z=>z.speed===5).length,6);
assert(game.enemies.every(z=>z.active&&z.hp===4&&!z.blueFire&&z.x>=170&&z.x<=440&&z.y>=4&&z.y<=52));
assert.equal(game.cars.length,0);assert.equal(game.player.facing,'down');
assert.equal(element('#mission-count').textContent,'0/8');
assert.equal(element('#mission-kill-caption').textContent,'축구공으로 좀비 처치');
const initial=game.enemies.map(z=>({x:z.x,y:z.y}));
game.updateZombieWalk(1000,1000);
for(let i=0;i<8;i++){
  const z=game.enemies[i];assert.equal(z.x,initial[i].x);
  assert(Math.abs(z.y-initial[i].y-z.speed)<1e-8);
}
game.enemies[0].hp=0;
for(let i=2;i<75;i++)game.updateZombieWalk(i*1000,1000);
assert.equal(game.enemies[0].hp,0);assert(game.enemies.slice(1).every(z=>z.y===329&&!z.escaped));
// Isolate one edge attacker: two whole-body shoves, impact/dust at each contact.
for(const z of game.enemies.slice(2))z.hp=0;
const attacker=game.enemies[1];
game.updateDefenseAttacks(75000);
const startAt=attacker.edgeAttack.start;
assert.equal(game.health,25);
assert.equal(game.defenseAttackPose(attacker,startAt+140).offsetY,-3);
assert.equal(game.defenseAttackPose(attacker,startAt+140).rotation,0);
assert(!('frame' in game.defenseAttackPose(attacker,startAt+140)));
assert.equal(game.render(startAt+140).filter(o=>o.assetType==='zombie-bleed').length,0);
game.updateDefenseAttacks(startAt+220);assert.equal(game.health,24);
assert.equal(game.defenseAttackPose(attacker,startAt+220).offsetY,2);
assert.equal(game.defenseAttackPose(attacker,startAt+220).offsetX,0);
assert.equal(game.shakes.length,0);
assert.equal(GameRendering.actionFeedback(attacker,startAt+220),'attack');
assert.equal(GameRendering.actionFeedback(game.player,startAt+220),'none');
game.updateHUD(startAt+220);assert.equal(element('#hud-health').dataset.hurt,'true');
game.updateHUD(startAt+355);assert.equal(element('#hud-health').dataset.hurt,'false');
assert.equal(game.effects.length,1);assert.equal(game.effects[0].asset,impactAsset);
assert.equal(game.effects[0].y,351);assert.equal(game.effects[0].x,attacker.x+16);
game.updateDefenseAttacks(startAt+240);assert.equal(game.effects.length,1);
assert.equal(game.defenseAttackPose(attacker,startAt+280).offsetY,-1);
assert(game.defenseAttackPose(attacker,startAt+500).offsetY<0);
game.updateDefenseAttacks(startAt+650);assert.equal(game.effects.length,1);assert.equal(game.health,24);
assert.equal(game.defenseAttackPose(attacker,startAt+650).offsetY,2);
assert.equal(game.shakes.length,0); // no camera shake on any stage-one attack
assert.equal(game.effects[0].x,attacker.x+16);
assert.equal(game.defenseAttackPose(attacker,startAt+860),null);
// During attack the renderer submits the exact same source frame as idle.
const attackDraw=game.render(startAt+220)[0],idleDraw=game.render(startAt+860)[0];
assert.equal(attackDraw.source,idleDraw.source);
assert.deepEqual(attackDraw.sourceRect,idleDraw.sourceRect);
assert.equal(attackDraw.sourceRect.width,32);assert.equal(attackDraw.sourceRect.height,32);
assert.equal(attackDraw.fixedShadow,true);
// The four HP tiers use FULL original 34x34 hit animations, not cropped pixels.
const originalY=attacker.y;attacker.y=150;attacker.hp=4;
const bleedAt=t=>game.render(t).filter(o=>o.assetType==='zombie-bleed');
const hitAt=startAt+1000;attacker.firstDamageAt=hitAt;attacker.lastDamageAt=hitAt;
assert.equal(bleedAt(hitAt+3000).length,0); // healthy, no bleed
attacker.maxHp=12;
for(const [hp,id,pause] of [[10,'blood_hit_4',600],[6,'blood_hit_2',200],[4,'blood_hit_3',100],[2,'blood_hit_5',0]]){
  attacker.hp=hp;
  const asset=bloodAssets.find(a=>a.id===id),duration=asset.frames*1000/asset.fps;
  assert.equal(game.selectZombieBloodAsset(attacker,bloodAssets).id,id);
  const first=Math.ceil(hitAt+duration+65);
  assert.equal(bleedAt(hitAt+50).length,0); // don't overlap actual impact
  const marks=bleedAt(first);assert.equal(marks.length,1);assert.equal(marks[0].source.id,id);
  assert.equal(marks[0].sourceRect.width,34);assert.equal(marks[0].sourceRect.height,34);
  assert.equal(marks[0].anchorX,asset.anchor[0]);assert.equal(marks[0].anchorY,asset.anchor[1]);
  assert.equal(marks[0].y,attacker.y+22);
  const next=bleedAt(first+180);assert.equal(next.length,1);
  assert.notDeepEqual(next[0].sourceRect,marks[0].sourceRect);
  if(pause>0)assert.equal(bleedAt(Math.ceil(first+duration+pause/2)).length,0);
  assert.equal(bleedAt(Math.ceil(first+duration+pause+10)).length,1);
  for(let t=first;t<first+3000;t+=10)assert(bleedAt(t).length<=1);
}
// A normal two-hit zombie at 50% health immediately selects tier 2.
attacker.maxHp=4;attacker.hp=2;
assert.equal(game.selectZombieBloodAsset(attacker,bloodAssets).id,'blood_hit_2');
assert.equal(bleedAt(hitAt+1000)[0].source.id,'blood_hit_2');
assert.equal(game.getZombieBloodOrigin(attacker,attacker.x+16,attacker.y+15).y,attacker.y+22);
attacker.y=329;assert.equal(bleedAt(hitAt+1000)[0].y,349);
assert.equal(game.getZombieBloodOrigin(attacker,attacker.x+16,attacker.y+25).y,349);
attacker.y=150;
attacker.hp=0;assert.equal(bleedAt(hitAt+3000).length,0);
assert.equal(game.selectZombieBloodAsset(attacker,bloodAssets).id,'blood_hit_2');
attacker.y=originalY;attacker.hp=2;
// A later cycle can deduct health; taking a hit cancels it immediately.
game.updateDefenseAttacks(startAt+3000);
const next=attacker.edgeAttack.start;
game.updateDefenseAttacks(next+220);assert.equal(game.health,23);
game.startZombieHitFlash(attacker,next+240);
assert.equal(attacker.edgeAttack,null);
assert.equal(GameRendering.actionFeedback(attacker,next+240),'hurt');
game.updateDefenseAttacks(next+260);assert.equal(game.effects.length,2);
attacker.hp=0;game.updateDefenseAttacks(next+9000);assert.equal(game.health,23);
game.updateHUD(next+9000);assert.equal(element('#hud-health-fill').style.width,'92%');
// Fresh reset clears attacks, damage cooldown and health.
game.resetGame(next+10000);assert.equal(game.health,25);assert.equal(game.effects.length,0);
// Mouse click-to-move reaches the ground target and keyboard overrides it.
game.setMouseMoveTarget({x:410,y:240});
for(let i=0;i<100;i++)game.updatePlayer(16,next+11000+i*16);
assert(Math.abs(game.player.x-394)<.6&&Math.abs(game.player.y-211)<.6);
game.setMouseMoveTarget({x:600,y:100});game.pressedKeys.add('KeyA');
const priorX=game.player.x;game.updatePlayer(16,next+13000);
assert(game.player.x<priorX);
game.pressedKeys.clear();const stoppedX=game.player.x;game.updatePlayer(16,next+13016);
assert.equal(game.player.x,stoppedX);
// Actual player collision damage sets both the actor and HP feedback.
// Objective-only damage (floor attack/breach) lights HP but never the actor.
assert(game.hurtPlayer(next+14000,1,0,1,10,{x:300,y:300}));
assert.equal(game.effects.length,1);
assert.equal(game.health,24);
assert.equal(GameRendering.actionFeedback(game.player,next+14000),'hurt');
game.updateHUD(next+14000);assert.equal(element('#hud-health').dataset.hurt,'true');
assert.equal(game.hurtPlayer(next+14010,1,0),false);
assert.equal(game.health,24);assert.equal(game.effects.length,1);
game.updateHUD(next+14136);assert.equal(element('#hud-health').dataset.hurt,'false');
assert(game.loseHealth(1,next+14200));
assert.equal(GameRendering.actionFeedback(game.player,next+14200),'none');
game.updateHUD(next+14200);assert.equal(element('#hud-health').dataset.hurt,'true');
// Execute the actual zombie/player collision path, not just hurtPlayer.
game.resetGame(next+14500);
const contactZombie=game.currentEnemies()[0];
for(const z of game.currentEnemies().slice(1))z.escaped=true;
contactZombie.x=game.player.x+10;contactZombie.y=game.player.y;
const playerFoot={x:game.player.x+16,y:game.player.y+29};
game.checkPlayerCollisions(next+14501,playerFoot);
assert.equal(game.health,24);assert.equal(game.effects.length,1);
assert.equal(game.effects[0].asset,impactAsset);
assert.equal(GameRendering.actionFeedback(contactZombie,next+14501),'attack');
game.player.knockback=null;contactZombie.knockback=null;contactZombie.playerHitUntil=0;
game.checkPlayerCollisions(next+14701,playerFoot);
assert.equal(game.health,24);assert.equal(game.effects.length,1);
assert.equal(GameRendering.actionFeedback(contactZombie,next+14701),'none');
game.resetGame(next+14800);
assert(game.hurtPlayer(next+14801,1,0,1,24)); // non-contact explosion/hazard
assert.equal(game.health,24);assert.equal(game.effects.length,0);
assert.equal(GameRendering.actionFeedback(game.player,next+14801),'hurt');
// Both required objectives gate the result. Bonus is optional.
function finishDribbleAt(start){
  const ball=props.items[0],center=props.soccerCenter(ball);
  game.player.x=center.x-16;game.player.y=center.y-29;
  props.updateSoccer(start,.016,game.player);
  assert.equal(ball.carrier,game.player);
  game.pressedKeys.add('KeyD');
  for(let i=1;i<=9;i++){
    game.updatePlayer(16,start+i*16);props.updateSoccer(start+i*16,.016,game.player);
  }
  game.pressedKeys.clear();
  return start+144;
}
game.resetGame(next+15000);
for(let i=0;i<7;i++){game.recordMissionKill({},'soccer');assert.equal(game.finishGame(next+15010+i),false);}
game.recordMissionKill({},'other');assert.equal(game.missionKills,7);
game.recordMissionKill({},'soccer');assert.equal(game.finishGame(next+15020),false);
game.updateHUD(next+15021);assert.equal(element('#mission-kill').dataset.done,'true');
assert.equal(element('#mission-tutorial').dataset.done,'false');assert.equal(game.gameOver,false);
const completedAt=finishDribbleAt(next+15030);
assert(game.finishGame(completedAt));game.updateHUD(completedAt);
assert.equal(element('#mission-tutorial').dataset.done,'true');
assert.equal(game.gameOver,true);assert.equal(game.health,25);assert.equal(game.gameEndTime,completedAt);
assert.equal(element('#game-over-title').textContent,'STAGE CLEAR');
assert.equal(element('#game-over').dataset.result,'clear');
assert.equal(element('#mission-kill').dataset.failed,'false');
assert.equal(element('#mission-tutorial').dataset.failed,'false');
assert.equal(element('#mission-fly').dataset.failed,'true'); // optional bonus not achieved
assert.match(element('#game-over-stats').textContent,/8 \/ 8.*미달성/);
assert.equal(game.loseHealth(1,completedAt+1),false);
game.recordMissionKill({},'soccer');assert.equal(game.missionKills,8);
assert.equal(element('#mission-kill').dataset.celebrating,'true');
assert.equal(element('#game-hud').dataset.finalCelebration,'true');
game.updateHUD(next+15671);assert.equal(element('#mission-kill').dataset.celebrating,'false');
assert.equal(element('#mission-tutorial').dataset.celebrating,'true');
game.updateHUD(completedAt+650);assert.equal(element('#mission-tutorial').dataset.celebrating,'false');
assert.equal(element('#game-hud').dataset.finalCelebration,'true'); // settled check remains readable
game.updateHUD(completedAt+870);assert.equal(element('#game-hud').dataset.finalCelebration,'false');
// Final-kick bonus is recorded before the finish check.
game.resetGame(next+16000);
const dribbleAt=finishDribbleAt(next+16001);assert.equal(game.finishGame(dribbleAt),false);
for(let i=0;i<8;i++)game.recordMissionKill({},'soccer');
game.setBonus();assert(game.finishGame(dribbleAt+1));
assert.match(element('#game-over-stats').textContent,/보너스 미션 달성$/);
game.resetGame(next+17000);assert.equal(game.gameOver,false);assert.equal(element('#game-over').hidden,true);
assert(game.loseHealth(25,next+17020));assert.equal(element('#game-over-title').textContent,'GAME OVER');
assert.equal(element('#game-over').dataset.result,'failed');
game.updateHUD(next+17020);
assert.equal(element('#mission-kill').dataset.failed,'true');
assert.equal(element('#mission-tutorial').dataset.failed,'true');
assert.equal(element('#game-hud').dataset.missionFailed,'true');
// Dribbling requires real voluntary movement while the ball is owned.
game.resetGame(next+17500);
assert.equal(element('#mission-kill').dataset.failed,'false');
assert.equal(element('#mission-tutorial').dataset.failed,'false');
assert.equal(element('#game-hud').dataset.missionFailed,'false');
assert.equal(element('#mission-tutorial').hidden,false);
assert.equal(element('#mission-tutorial-caption').textContent,'축구공 드리블');
assert.equal(element('#mission-tutorial').dataset.done,'false');
const dribbleBall=props.items[0],dribbleCenter=props.soccerCenter(dribbleBall);
game.player.x=dribbleCenter.x-16;game.player.y=dribbleCenter.y-29;
props.updateSoccer(next+17501,.016,game.player);
assert.equal(dribbleBall.carrier,game.player);game.updateHUD(next+17501);
assert.equal(element('#mission-tutorial').dataset.done,'false'); // pickup alone is not movement
game.pressedKeys.add('KeyD');
for(let i=1;i<=8;i++){
  game.updatePlayer(16,next+17501+i*16);props.updateSoccer(next+17501+i*16,.016,game.player);
}
game.updateHUD(next+17629);assert.equal(element('#mission-tutorial').dataset.done,'false'); // 13.824px
game.updatePlayer(16,next+17645);props.updateSoccer(next+17645,.016,game.player);
game.pressedKeys.clear();game.updateHUD(next+17645);
assert.equal(element('#mission-tutorial').dataset.done,'true');
assert.equal(element('#mission-tutorial').dataset.celebrating,'true');
game.updateHUD(next+18295);assert.equal(element('#mission-tutorial').dataset.celebrating,'false');
game.updateHUD(next+18300);assert.equal(element('#mission-tutorial').dataset.celebrating,'false'); // no replay
game.resetGame(next+18400);assert.equal(element('#mission-tutorial').dataset.done,'false');
assert.equal(element('#mission-tutorial').dataset.celebrating,'false');
const original=game.original();assert.equal(element('#mission-tutorial').hidden,true);assert.equal(original.length,64);assert.equal(game.cars.length,2);
assert.equal(game.player.facing,'up');assert.equal(element('#mission-count').textContent,'0/10');
assert.equal(game.selectZombieBloodAsset(original[0],bloodAssets),null);
original[0].hp=2;original[0].firstDamageAt=100;original[0].lastDamageAt=100;
assert.equal(game.selectZombieBloodAsset(original[0],bloodAssets).id,'blood_hit_3');
assert.equal(game.render(0).filter(o=>o.assetType==='zombie-bleed').length,0);
original[0].y=100;const originalBlood=game.selectZombieBloodAsset(original[0],bloodAssets);
assert(game.render(Math.ceil(165+originalBlood.frames*1000/originalBlood.fps)).some(o=>o.assetType==='zombie-bleed'));
assert.equal(game.getZombieBloodOrigin(original[0],original[0].x+16,107).y,122);
assert.equal(game.render(Math.ceil(165+originalBlood.frames*1000/originalBlood.fps)).find(o=>o.assetType==='zombie-bleed').y,122);
// A shard hop now also suspends original-mode walk and defense attacks.
Object.assign(original[0],{x:300,y:329,hp:4,active:true,glassHop:{start:80000,duration:420,leftFoot:true}});
game.updateZombieWalk(80210,210);assert.equal(original[0].y,329);
game.updateDefenseAttacks(80210);assert.equal(original[0].edgeAttack,null);assert.equal(game.health,25);
const originalHop=game.render(80210).find(o=>o.assetType==='zombie'&&o.x===316&&o.y===358);
assert(originalHop&&originalHop.offsetY===-8&&originalHop.rotation===0);
delete original[0].glassHop;

// Original mode now stops at the same defense line and shares one damage cooldown.
for(const z of original){z.hp=0;z.active=false;}
for(const z of original.slice(0,2)){Object.assign(z,{x:300+z.slot*30,y:328.9,hp:4,active:true,angle:0,roadEntered:true,knockback:null,hitFlashUntil:0});}
game.updateZombieWalk(90000,1000);
assert(original.slice(0,2).every(z=>z.y===329&&!z.escaped));
game.updateDefenseAttacks(90000);
const firstStrike=original[0].edgeAttack.start+220;
game.updateDefenseAttacks(firstStrike);assert.equal(game.health,24);
game.updateDefenseAttacks(original[1].edgeAttack.start+220);assert.equal(game.health,24);
assert.equal(game.effects.length,1);
assert.equal(game.shakes.length,0);
for(let i=0;i<10;i++)game.recordMissionKill({},'other');assert(game.finishGame(next+18000));assert.equal(element('#game-over-title').textContent,'STAGE CLEAR');
console.log('Stage game state: slow straight movement, HP-bar reach, whole-body shoves, no shake, native periodic blood drops, rate-limited HP damage, interruption, restart, and original mode restoration passed.');
