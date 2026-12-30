// Run: node stage-three.test.cjs
// Real game-state functions, prop physics and combat, with a headless renderer.
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const here=__dirname;
const html=fs.readFileSync(path.join(here,'index.html'),'utf8');
assert.match(html,/<option value="3">스테이지 3/);
assert.match(html,/id="mission-kick-limit"[^>]*hidden/);
assert.match(html,/id="mission-kick-count">6회 남음/);
assert.doesNotMatch(html,/6회 실패|축구공 차기 불가/);
global.window=global;
for(const file of ['interactive-prop-assets','prop-drum-fx-assets','prop-ambient-assets','stage-two-glass-assets','blood-game-assets','zombie-impact-assets','rendering','zombie-death','combat','interactive-props'])require('./'+file+'.js');
for(const assets of [InteractivePropAssets,PropAmbientAssets,PropExplosionAssets])for(const a of Object.values(assets))a.image={id:a.id};
const src=fs.readFileSync(path.join(here,'background.js'),'utf8');
const boot=src.indexOf('  Promise.all(Object.entries(sources)');
const propStart=src.indexOf('    props=new InteractiveProps({',boot);
const propEnd=src.indexOf('    assetStyles = new GameRendering.AssetStyleSystem',propStart);
assert(boot>0&&propStart>boot&&propEnd>propStart);
const elements=new Map();
const canvasCtx={fillRect(){},drawImage(){}};
const element=id=>{if(!elements.has(id))elements.set(id,{style:{setProperty(){}},dataset:{},getContext:()=>canvasCtx,setAttribute(){}});return elements.get(id)};
const context={window:{addEventListener(){}},document:{querySelector:id=>id==='#game-stage'?null:element(id),createElement:()=>element('canvas')},
  Math,console,InteractiveProps,CombatEffects,GameRendering,ZombieDeathEffects,InteractivePropAssets,PropExplosionAssets,PropAmbientAssets,requestAnimationFrame(){}};
vm.runInNewContext(src.slice(0,boot)+`
  const propAssets=InteractivePropAssets,explosionAssets=PropExplosionAssets,ambientAssets=PropAmbientAssets;
  ${src.slice(propStart,propEnd)}
  assetStyles={cssColor(type,c){return c;},frame(){return {bounds:{left:5,right:27,top:2,bottom:31}}}};
  zombieWalkAtlas={};deathHeadAtlas={};objectRenderer={beginFrame(){},collect(){},render(){}};
  combat=new CombatEffects({canvas,styles:assetStyles,getZombies:()=>getZombieLayout(activeTopRows),
    getBounds:getZombieBounds,getBloodOrigin:getZombieBloodOrigin,onZombieHitFlash:startZombieHitFlash,
    onZombieKnockback:startZombieKnockback,onZombieKilled:recordMissionKill,getDeathRemains:snapshotZombieDeath,
    selectBloodAsset:selectZombieBloodAsset});
  window.test={props,player,tryKick,animate,setMouseMoveTarget,missionState,finishGame,recordMissionKill,updateHUD,
    get zombies(){return getZombieLayout(activeTopRows)},get cars(){return carLanes},get health(){return health},
    get kicks(){return missionSoccerKicks},get kills(){return missionKills},get gameOver(){return gameOver},
    get endTime(){return gameEndTime},get elapsed(){return invasionElapsed},get combat(){return combat},
    mode(value,rows=5,time=0){selectStageMode(value);activeRoadRows=rows;activeTopRows=ROWS-rows-BOTTOM_ROWS;resetGame(time);}
  };
})();`,context);
const game=context.window.test,props=game.props;
const count=()=>element('#mission-kick-count').textContent;
let t=0;
function reset(mode='3',rows=5){t=0;game.mode(mode,rows,t);if(mode!=='original')game.animate(t);}
function step(n=1){for(let i=0;i<n;i++){t+=16;game.animate(t);}}
function near(p){const c=props.soccerCenter(p);Object.assign(game.player,{x:c.x-16,y:c.y-29+10,facing:'up',knockback:null});}
for(const rows of [5,7])test('stage 3 placement and walking: road '+rows,()=>{
 reset('3',rows);
 assert.equal(game.zombies.length,6);
 assert.equal(new Set(game.zombies.map(z=>z.index)).size,6);
 assert(game.zombies.every(z=>z.hp===4&&z.maxHp===4&&z.active&&!z.blueFire));
 assert.equal(game.zombies.filter(z=>z.speed===5).length,4);
 assert.equal(game.zombies.filter(z=>z.speed===7.5).length,2);
 assert.deepEqual(Array.from(game.zombies.map(z=>z.x+16)),[144,144,320,320,496,496]);
 assert.equal(game.cars.length,0);
 assert.deepEqual(Array.from(props.items.map(p=>p.kind)),['soccerBall','glassBottle','glassBottle','glassBottle']);
 assert(props.items.every(p=>props.positionAllowed(p,p.x,p.y)));
 assert.equal(game.health,25);assert.equal(element('#mission-count').textContent,'0/6');
 assert.equal(count(),'6회 남음');assert.equal(element('#mission-kick-limit').hidden,false);
 assert.equal(element('#mission-kick-limit').dataset.exhausted,'false');
 assert.equal(element('#mission-tutorial').hidden,true);assert.equal(element('#mission-fly').hidden,false);
 assert.equal(game.missionState().cleared,false);
 assert.equal(game.missionState().bonus,false);
 assert.equal(element('#mission-bonus-caption').textContent,'(보너스) 축구공 차기 4회 이하로 모든 좀비 처치');
 assert.equal(element('#mission-fly').dataset.done,'false');
 const positions=game.zombies.map(z=>z.y);step(60);
 assert(game.zombies.every((z,i)=>z.y>positions[i]));
});

// Only successful soccer kicks consume the budget; reset per independent case.
function kickSoccerAt(ball,i,x=320,y=280){
 t=1000+i*400;Object.assign(ball,{x,y,vx:0,vy:0,carrier:null});
 near(ball);
 assert(game.tryKick(t,null));assert.equal(game.kicks,i);assert.equal(count(),(6-i)+'회 남음');
 assert(!game.gameOver);
}
function exhaustBudget(){
 const ball=props.soccerBall();
 for(let i=1;i<=6;i++)kickSoccerAt(ball,i);
 return ball;
}
test('successful kick budget; last shot keeps moving and can damage a zombie',()=>{
 reset();
 const ball=props.soccerBall(),bottle=props.items[1];
 assert.equal(game.tryKick(t,null),false);
 near(bottle);assert.equal(game.tryKick(t,null),true);assert(bottle.launched);assert.equal(game.kicks,0);
 near(ball);props.updateSoccer(t,.016,game.player);assert.equal(ball.carrier,game.player);
 assert.equal(game.kicks,0);
 for(let i=1;i<=5;i++){
   kickSoccerAt(ball,i);
   assert(game.tryKick(t+1,null));assert.equal(game.kicks,i);
 }
 const target=game.zombies[2];
 kickSoccerAt(ball,6,target.x+16,target.y+26+46+ball.height/2);
 assert.equal(game.health,25);
 assert.equal(element('#game-over').hidden,true);
 assert.equal(element('#mission-kick-limit').dataset.exhausted,'true');
 assert.equal(element('#mission-kill').dataset.failed,'false');
 assert.equal(game.finishGame(t),false);
 const y=ball.y;
 step();
 assert.notEqual(ball.y,y,'sixth kick must advance ball physics');
 for(let i=0;i<30&&target.hp===4;i++)step();
 assert.equal(target.hp,2,'sixth kick must still deal normal damage');
 assert(!game.gameOver);
});

test('exhausted ball cannot be kicked or dribbled; bottles next to it remain usable',()=>{
 reset();
 const ball=exhaustBudget();
 t+=400;
 Object.assign(ball,{x:320,y:280,vx:0,vy:0,carrier:null});
 near(ball);
 // Both direct foot contact and movement across the ball must leave it unowned.
 props.updateSoccer(t,.016,game.player);assert.equal(ball.carrier,null);
 const snapshot=[ball.x,ball.y,ball.vx,ball.vy,ball.nextKick];
 game.updateHUD(t);assert.equal(element('#hud-kick').hidden,true);
 assert(!game.tryKick(t,null));
 assert(!props.kickSoccer(ball,0,-1,t));
 assert.deepEqual([ball.x,ball.y,ball.vx,ball.vy,ball.nextKick],snapshot);
 assert.equal(game.kicks,6);assert(!game.gameOver);
 walk(game.player.x+16,game.player.y+29-35);
 assert.equal(ball.carrier,null);
 assert.deepEqual([ball.x,ball.y,ball.vx,ball.vy,ball.nextKick],snapshot);
 near(ball);
 const bottle=props.items[1];
 Object.assign(bottle,{x:ball.x+7,y:ball.y,vx:0,vy:0});
 assert.equal(props.nearKickable(game.player,t),bottle);
 game.updateHUD(t);assert.equal(element('#hud-kick').hidden,false);
 assert(game.tryKick(t,null));assert(bottle.launched);
 assert.equal(game.kicks,6);assert.equal(ball.carrier,null);
});

test('exhaustion does not end the game; normal defense damage eventually uses all HP',()=>{
 reset();
 exhaustBudget();
 assert.equal(game.health,25);assert(!game.gameOver);
 for(let i=0;i<12000&&!game.gameOver;i++)step();
 assert(game.gameOver,'normal defense attacks must eventually end the game');
 assert.equal(game.health,0);
 assert.equal(element('#game-over-title').textContent,'GAME OVER');
 assert.equal(element('#game-over').dataset.result,'failed');
 assert.equal(element('#mission-kill').dataset.failed,'true');
 assert.equal(element('#mission-fly').dataset.failed,'true');
 assert.equal(element('#game-hud').dataset.missionFailed,'true');
 assert.equal(count(),'0회 남음');
 assert.doesNotMatch(element('#game-over-stats').textContent,/즉시 실패/);
 const snapshot=[game.endTime,game.elapsed,game.kills,...game.zombies.map(z=>z.hp)];
 step(100);assert.deepEqual([game.endTime,game.elapsed,game.kills,...game.zombies.map(z=>z.hp)],snapshot);
});

test('budget and failure state reset, other modes remain unrestricted',()=>{
 reset();exhaustBudget();
 reset('3',7);assert(!game.gameOver&&game.kicks===0&&game.kills===0);
 assert.equal(count(),'6회 남음');
 assert.equal(element('#mission-kick-limit').dataset.exhausted,'false');
 assert.equal(element('#mission-kill').dataset.failed,'false');
 assert.equal(element('#game-hud').dataset.missionFailed,'false');
 const resetBall=props.soccerBall();near(resetBall);
 props.updateSoccer(t,.016,game.player);assert.equal(resetBall.carrier,game.player);
 for(const [mode,n,objects] of [['1',8,1],['2',10,10],['original',64,11]]){
   reset(mode);assert.equal(game.zombies.length,n);assert.equal(props.items.length,objects);
   assert.equal(element('#mission-kick-limit').hidden,true);assert.equal(element('#mission-fly').hidden,false);
   assert.equal(game.kicks,0);
 }
 reset('1');
 const unrestricted=props.soccerBall();
 for(let i=1;i<=8;i++){
   t=1000+i*400;Object.assign(unrestricted,{x:320,y:280,vx:0,vy:0,carrier:null});
   near(unrestricted);assert(game.tryKick(t,null));assert(!game.gameOver);
 }
 assert.equal(game.kicks,0);
});

test('all six zombies killed after sixth kick still clears stage',()=>{
 reset();exhaustBudget();
 for(let i=0;i<6;i++)game.recordMissionKill(game.zombies[i],i%2?'soccer':'glass');
 assert(game.finishGame(t+1));game.updateHUD(t+1);
 assert.equal(element('#game-over-title').textContent,'STAGE CLEAR');
 assert.match(element('#game-over-stats').textContent,/6 \/ 6 · 축구공 차기 6 \/ 6회/);
 assert.equal(element('#mission-kill').dataset.done,'true');
 assert.equal(element('#mission-kill').dataset.failed,'false');
 assert.equal(element('#game-hud').dataset.missionFailed,'false');
 assert.equal(element('#mission-kick-limit').dataset.exhausted,'true');
 assert.equal(element('#mission-fly').dataset.failed,'true');
 assert.match(element('#game-over-stats').textContent,/보너스 미션 미달성/);
});

for(const kicks of [0,4,5])test('stage 3 bonus boundary: '+kicks+' kicks',()=>{
 reset();const ball=props.soccerBall();
 for(let i=1;i<=kicks;i++)kickSoccerAt(ball,i);
 assert.equal(game.missionState().bonus,false);
 for(let i=0;i<5;i++)game.recordMissionKill(game.zombies[i],'glass');
 game.updateHUD(t);
 assert.equal(element('#mission-fly').dataset.done,'false');
 assert.equal(game.finishGame(t),false);
 game.recordMissionKill(game.zombies[5],'glass');
 assert(game.finishGame(t+1));game.updateHUD(t+1);
 const earned=kicks<=4;
 assert.equal(game.missionState().bonus,earned);
 assert.equal(element('#mission-fly').dataset.done,String(earned));
 assert.equal(element('#mission-fly').dataset.failed,String(!earned));
 assert.equal(element('#game-over').dataset.result,'clear');
 assert.match(element('#game-over-stats').textContent,earned?/보너스 미션 달성/:/보너스 미션 미달성/);
 reset();
 assert.equal(game.missionState().bonus,false);
 assert.equal(element('#mission-fly').dataset.done,'false');
 assert.equal(element('#mission-fly').dataset.failed,'false');
});

// Demonstrate playability with the actual movement, kick, collision, shard,
// reaction and death-count systems, without moving objects or injuring zombies
// by assignment. Use mouse move targets and ordinary kick attempts only.
function walk(x,y,limit=500){
 game.setMouseMoveTarget({x,y});
 for(let i=0;i<limit&&!game.gameOver;i++){
   const fx=game.player.x+16,fy=game.player.y+29;
   if(Math.hypot(fx-x,fy-y)<.6)return;
   step();
 }
 assert.fail('Could not reach '+[x,y]+' at '+[game.player.x+16,game.player.y+29]+' time '+t);
}
function waitUntil(predicate,limit=400){
 for(let i=0;i<limit&&!game.gameOver;i++){if(predicate())return;step();}
 assert(predicate(),'condition timed out at '+t);
}
function kick(p,x,y){
 // If a returning ball was picked up en route, release it away from the
 // bottle lanes with another legitimate soccer kick before kicking the bottle.
 const selected=props.nearKickable(game.player,t);
 if(p.spec.bottle&&selected?.spec.soccer){
   assert(game.kicks<6,'not enough kicks left to release the held ball');
   waitUntil(()=>t>=(selected.nextKick||0));
   assert(game.tryKick(t,{x:612,y:20}));step();
 }
 assert.equal(props.nearKickable(game.player,t)?.id,p.id,'wrong prop selected at '+t);
 assert(game.tryKick(t,{x,y}));
}
function prepareShard(b,lane){
 // Move along the bottom approach first, then push the bottle sideways.
 const sign=Math.sign(b.x-lane),approach=b.x+sign*23,footY=b.y-3;
 walk(approach,Math.min(318,footY+35));walk(approach,footY);
 walk(lane+sign*11,footY);
 assert(Math.abs(b.x-lane)<2,'bottle not aligned: '+b.x+' vs '+lane);
 // Stand above the bottle and kick it toward the lower reachable boundary.
 let c=props.soccerCenter(b);
 walk(c.x+sign*24,c.y-21);walk(c.x,c.y-17);
 kick(b,c.x,352);
 waitUntil(()=>b.impacts===1&&!b.launched);
 c=props.soccerCenter(b);
 walk(c.x,c.y-17);waitUntil(()=>t>=(b.nextKick||0)&&t>=(b.impactAfter||0));
 kick(b,c.x,352);
 waitUntil(()=>b.breaking);
 // Leave the eventual shatter/patch area as the animation completes.
 walk(c.x+sign*30,c.y-30);
 waitUntil(()=>b.destroyed);
 const patch=props.glassPatches.at(-1);
 assert(Math.abs(patch.x-lane)<2);
}
for(const rows of [5,7])test('real input-only clear: road '+rows,()=>{
 reset('3',rows);
 const soccer=props.soccerBall(),glass=props.items.filter(p=>p.spec.bottle);
 const c=props.soccerCenter(soccer);
 walk(c.x,c.y+8);assert.equal(soccer.carrier,game.player);
 kick(soccer,c.x,0);assert.equal(game.kicks,1);
 // Clear the ball's lane immediately so a returning shot does not interfere.
 walk(370,300);
 prepareShard(glass[2],496);
 prepareShard(glass[0],144);
 prepareShard(glass[1],320);
 // All six walk through the aligned persistent shards. Advance real game frames.
 waitUntil(()=>game.gameOver,6000);
 assert.equal(game.kills,6);assert.equal(element('#game-over-title').textContent,'STAGE CLEAR');
 assert(game.kicks>=1&&game.kicks<=4);assert(game.health>0);
 assert.equal(game.missionState().bonus,true);
 assert.equal(element('#mission-fly').dataset.done,'true');
 console.log('Stage 3 '+rows+'-tile road: real input-only clear, '+game.kicks+' soccer kick, '+game.health+' HP, '+(t/1000).toFixed(1)+'s.');
});

test('mission captions consistently describe the objective in every mode',()=>{
 const cases=[
   ['original','', '모든 좀비 처치','파리떼로 좀비 처치'],
   ['1','축구공 드리블','축구공으로 좀비 처치','축구공 반사로 다른 좀비 공격'],
   ['2','유리병 파괴','유리병으로 좀비 처치','유리 조각 장판으로만 좀비 10마리 처치'],
   ['3','','모든 좀비 처치','축구공 차기 4회 이하로 모든 좀비 처치'],
   ['4','','바나나로 경로를 바꿔 좀비 처치','피해 없이 모든 좀비 처치']
 ];
 for(const [mode,tutorial,kill,bonus] of cases){
   reset(mode);
   assert.equal(element('#mission-tutorial-caption').textContent,tutorial);
   assert.equal(element('#mission-tutorial').hidden,!tutorial);
   assert.equal(element('#mission-kill-caption').textContent,kill);
   assert.equal(element('#mission-bonus-caption').textContent,'(보너스) '+bonus);
   assert.equal(element('#mission-fly').hidden,false);
   assert.equal(element('#mission-fly').dataset.done,'false');
   assert.equal(element('#mission-fly').dataset.failed,'false');
 }
});
