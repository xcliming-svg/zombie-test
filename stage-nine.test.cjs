// Run: node stage-nine.test.cjs
// Real game-state functions, prop physics and combat, with a headless renderer.
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const here=__dirname;
const html=fs.readFileSync(path.join(here,'index.html'),'utf8');
assert.match(html,/<option value="9">스테이지 9/);
assert.doesNotMatch(html,/awaken-aura-select/);
global.window=global;
for(const file of ['interactive-prop-assets','prop-drum-fx-assets','prop-ambient-assets','stage-two-glass-assets','stage-six-jump-assets','blood-game-assets','zombie-impact-assets','rendering','zombie-death','combat','interactive-props'])require('./'+file+'.js');
for(const assets of [InteractivePropAssets,PropAmbientAssets,PropExplosionAssets])for(const a of Object.values(assets))a.image={id:a.id};
const src=fs.readFileSync(path.join(here,'background.js'),'utf8');
const boot=src.indexOf('  Promise.all(Object.entries(sources)');
const propStart=src.indexOf('    props=new InteractiveProps({',boot);
const propEnd=src.indexOf('    assetStyles = new GameRendering.AssetStyleSystem',propStart);
assert(boot>0&&propStart>boot&&propEnd>propStart);
const elements=new Map();
const canvasCtx={fillRect(){},drawImage(){}};
const element=id=>{if(!elements.has(id))elements.set(id,{style:{setProperty(){}},dataset:{},getContext:()=>canvasCtx,setAttribute(){}});return elements.get(id)};
const context={window:{addEventListener(){},StageSixJumpAssets},document:{querySelector:id=>id==='#game-stage'?null:element(id),createElement:()=>element('canvas')},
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
  window.test={props,player,tryKick,animate,setMouseMoveTarget,missionState,finishGame,recordMissionKill,updateHUD,loseHealth,healPlayer,
    get survivors(){return survivors},get saved(){return missionSurvivors},get zombies(){return getZombieLayout(activeTopRows)},get cars(){return carLanes},get health(){return health},
    get kicks(){return missionSoccerKicks},get kills(){return missionKills},get gameOver(){return gameOver},
    get endTime(){return gameEndTime},get elapsed(){return invasionElapsed},get combat(){return combat}, zombieBleedTier, updateZombieWalk, renderZombies(time){const out=[];submitZombies({submit:r=>out.push(r)},time);return out;}, updateDefenseAttacks, updateStageSevenSurvivors, checkPlayerCollisions, submitAwakening, markEliteDefenseArrival,
    mode(value,rows=5,time=0){selectStageMode(value);activeRoadRows=rows;activeTopRows=ROWS-rows-BOTTOM_ROWS;resetGame(time);}
  };
})();`,context);
const game=context.window.test,props=game.props;
let t=0;
function reset(mode='9',rows=5){t=0;game.mode(mode,rows,t);if(mode!=='original')game.animate(t);}
function step(n=1){for(let i=0;i<n;i++){t+=16;game.animate(t);}}



for(const rows of [5,7])test('stage 9 roster, shared speeds, 6 props and three opposite exits, road '+rows,()=>{
  reset('7',rows);
  const shared=game.survivors.map(h=>[h.index,h.speed,h.maxHp]);
  reset('9',rows);
  const [a,b,c]=game.survivors,roadTop=(22-rows-3)*16;
  assert.deepEqual(game.survivors.slice(0,2).map(h=>[h.index,h.speed,h.maxHp]),shared);
  assert.equal(game.survivors.length,3);assert.equal(c.index,66);assert.equal(c.speed,a.speed);
  assert.equal(game.zombies.length,12);
  assert(game.zombies.every(z=>z.hp===4&&z.maxHp===4&&z.speed===z.type.speed&&z.type.name==='일반'&&!z.elite&&!z.jumper&&!z.blueFire&&z.y+32<=0&&z.active));
  assert.equal(a.x,-32);assert.equal(b.x,640);assert.equal(c.x,640);
  assert.equal(game.renderZombies(t).length,0);assert.equal(props.liveSurvivors().length,0);
  assert.deepEqual(Array.from(game.survivors,h=>h.y+29),[170,194,140]);
  assert.equal(a.route.at(-1)[0],656);assert.equal(b.route.at(-1)[0],-16);assert.equal(c.route.at(-1)[0],-16);
  assert.equal(game.cars.length,0);
  assert.equal(props.items.length,6);assert.equal(props.items.filter(p=>p.spec.swarm).length,4);
  assert.equal(props.items.filter(p=>p.spec.bottle).length,2);
  assert(!props.items.some(p=>p.spec.slip));
  assert(props.items.filter(p=>p.spec.swarm).every(p=>p.y+1<=roadTop-16));
  assert.equal(props.soccerBalls().length,0);
  assert.equal(game.missionState().target,3);assert.equal(game.missionState().objectives.length,2);
  assert.equal(game.kills,0);
  assert.equal(element('#mission-tutorial').hidden,true);
  assert.equal(game.missionState().objectives.filter(o=>o.required).length,1);
  assert(Math.max(...game.zombies.slice(0,6).map(z=>z.y))-Math.min(...game.zombies.slice(0,6).map(z=>z.y))<=50);
  const lanes=Array.from(game.zombies,z=>z.x+16);
  for(const [lo,hi] of [[0,140],[150,300],[300,420],[480,640]])assert(lanes.filter(x=>x>=lo&&x<=hi).length>=2);
  assert(Math.min(...game.zombies.slice(6).map(z=>z.y))<=-170);
  assert(new Set(game.zombies.map(z=>z.y)).size>=12,'staggered entry depths');
  assert(new Set(lanes).size>=12,'varied top entry lanes');
  assert.equal(game.zombies.filter(z=>z.approachX!=null).length,2);
  assert(game.zombies.filter(z=>z.approachX!=null).every(z=>Math.abs(z.approachX-(z.x+16))>=40));
  assert.equal(element('#mission-kill-caption').textContent,'피해 없이 생존자 3명 호위');
  assert.equal(element('#mission-bonus-caption').textContent,'(보너스) 모든 좀비 처치 (0/12)');
  const start=game.zombies.map(z=>[z.x,z.y]);step(1);
  assert(a.x>-32&&a.x<0&&b.x===640&&c.x===640);
  assert.equal(props.liveSurvivors().length,1);
  step(119);
  for(const [i,z] of game.zombies.entries())assert(Math.abs(z.y-start[i][1]-z.speed*1.92)<1e-6&&z.x===start[i][0]);
  assert.deepEqual(Array.from(game.survivors,h=>h.waitUntil),[0,18000,5000]);
  while(t<4992)step();assert(b.x===640&&c.x===640);assert.equal(props.liveSurvivors().length,1);
  step(2);assert(c.x<640&&c.x>608&&b.x===640);assert.equal(props.liveSurvivors().length,2);
  while(t<17984)step();assert.equal(b.x,640);
  step(2);assert(b.x<640&&b.x>608);assert.equal(props.liveSurvivors().length,3);
  reset('8',rows);assert.equal(game.survivors.length,0);assert.equal(game.zombies.length,14);
  reset('9',rows);assert.equal(game.saved,0);assert.equal(game.health,25);assert.equal(props.items.length,6);
});

for(const rows of [5,7])test('the reduced late wave enters around 35s left of center, road '+rows,()=>{
  reset('9',rows);
  for(const h of game.survivors)h.escaped=true;
  const late=game.zombies.filter(z=>z.y<=-165&&z.x+16<320);
  assert.equal(late.length,2);
  while(t<34000)step();
  assert(late.every(z=>z.y+32<=0));
  while(t<35016)step();
  assert(late.some(z=>z.y+32>0));
  while(t<37000)step();
  assert(late.every(z=>z.y+32>0&&z.x+16>=180&&z.x+16<=290));
});

function assertFrozenFailure(){
  assert(game.gameOver&&!game.missionState().cleared);
  assert(game.health>0&&game.health<25);
  const end=game.endTime;
  const snapshot=()=>JSON.stringify({elapsed:game.elapsed,hp:game.health,kills:game.kills,saved:game.saved,
    player:[game.player.x,game.player.y],survivors:game.survivors.map(h=>[h.x,h.y,h.hp,h.escaped]),
    zombies:game.zombies.map(z=>[z.x,z.y,z.hp,z.escaped]),items:props.items.map(p=>[p.x,p.y,p.destroyed])});
  const before=snapshot();
  game.setMouseMoveTarget({x:600,y:50});assert(!game.tryKick(t,{x:10,y:10}));
  assert(!game.loseHealth(1,t));assert(!game.healPlayer());
  step(20);
  assert.equal(game.endTime,end);assert.equal(snapshot(),before);
  assert.equal(element('#game-over-title').textContent,'GAME OVER');
  assert.equal(element('#mission-kill').dataset.failed,'true');
}
for(const rows of [5,7])test('unattended crossing ends immediately at the first survivor hit, road '+rows,()=>{
  reset('9',rows);
  while(!game.gameOver&&t<110000){
    step();if(!game.gameOver)assert.equal(game.health,25);
  }
  assert.equal(game.endTime,t);
  assert.equal(game.health,22);assert.equal(game.saved,0);assert.equal(game.kills,0);
  assert(t>=44000&&t<45000);
  assert(game.survivors.some(h=>h.lastDamageAt===t));
  assertFrozenFailure();
});

for(const mode of ['7','9'])test('shared survivor hazard rules: immune to banana and soccer, vulnerable to flies, glass, and bottles, stage '+mode,()=>{
  const isolate=()=>{
    reset(mode);for(const z of game.zombies)z.escaped=true;
    const [h,...others]=game.survivors;for(const other of others)other.escaped=true;
    Object.assign(h,{x:304,y:100,route:[[600,129]],routeStep:0,waitUntil:1e6});
    return h;
  };
  let h=isolate();
  props.reset(224,5,{placements:[['bananaPeelRight',320,129+InteractivePropAssets.bananaPeel.h/2],['soccerBall',240,126]]});
  assert(!props.triggerBanana(h));assert(!props.updateBananaSlip(h,0,16));assert(!h.bananaSlip);
  const ball=props.soccerBalls()[0];
  assert(props.kickSoccer(ball,1,0,0));for(let i=1;i<=22;i++)props.updateSoccer(i*16,.016);
  assert(ball.x>h.x+32);assert.equal(game.health,25);assert.equal(h.hp,25);
  h=isolate();props.reset(224,5,{placements:[['trashBagWhite',320,127]]});
  assert(props.hit(props.items[0],0));
  const budget=props.flies[0].budget;
  while(game.health===25&&t<2000)step();
  assert.equal(game.health,24);assert(game.survivors.every(h=>h.hp===24));assert(h.firstDamageAt>=300);
  assert.equal(budget.remaining,20,'human bites use the player rule, not the zombie budget');
  assert(game.combat.hitReactions.some(r=>r.zombie===h&&r.blood));
  if(mode==='9'){assert.equal(game.endTime,t);assertFrozenFailure();}
  else{
    assert(!game.gameOver);
    for(const f of props.flies)f.expires=t;h.waitUntil=0;const x=h.x;step(5);assert(h.x>x&&!h.knockback);
    assert(game.combat.effects.some(fx=>fx.bloodOwner===h));
  }
  h=isolate();props.reset(224,5,{placements:[]});props.addGlassPatchAt(320,129,0);
  props.updateGlass(100);assert.equal(game.health,24);assert.equal(h.hp,24);
  if(mode==='9'){assert.equal(game.endTime,100);assertFrozenFailure();}
  else{
    assert(!game.gameOver);
    props.updateGlass(200);assert.equal(game.health,24,'same 900ms player damage cooldown');
    props.updateGlass(1000);assert.equal(game.health,23);assert(!h.glassHop);
  }
  h=isolate();props.reset(224,5,{placements:[['glassBottle',240,133]]});
  const bottle=props.items[0];assert(props.kickBottle(bottle,1,0,0));
  for(let i=1;i<=30&&!bottle.impacts;i++)props.updateBottles(i*16,.016,game.player);
  assert.equal(bottle.impacts,1);assert.equal(game.health,24);assert.equal(h.hp,24);assert(!h.knockback);
  assert(game.combat.hitReactions.some(r=>r.zombie===h&&r.blood));
  if(mode==='9')assertFrozenFailure();else assert(!game.gameOver);
});

function playStageNine(rows,offsets,skipLast=false,expectClear=!skipLast){
  reset('9',rows);
  const [bag1,bag2,bag3,bag4,a,b]=props.items;
  const until=ms=>{while(t<ms&&!game.gameOver)step();};
  const walk=(x,y)=>{
    if(game.gameOver)return;
    game.setMouseMoveTarget({x,y});const deadline=t+6000;
    while(!game.gameOver&&Math.hypot(game.player.x+16-x,game.player.y+29-y)>1.1&&t<deadline)step();
    if(game.gameOver)return;
    assert(Math.hypot(game.player.x+16-x,game.player.y+29-y)<=2,'reached '+[x,y]+' at '+t);
  };
  const shoot=(bottle,bag,at,impact,behind=0)=>{
    walk(bottle.x+behind,bottle.y+(behind?12:15));until(at);
    if(game.gameOver)return;
    assert.equal(props.nearKickable(game.player,t),bottle);
    const c=props.soccerCenter(bottle);
    assert(game.tryKick(t,{x:bag.x,y:c.y+(bag.y-bottle.y)}));
    const deadline=t+1800;
    while(!bag.destroyed&&t<deadline&&!game.gameOver)step();
    if(game.gameOver)return;
    assert(bag.destroyed,'bag '+bag.id+' bursts with real input at '+t);
    assert.equal(bottle.impacts,impact);
  };
  // All moves and shots go through the actual input entry points.
  // The four groups can be neutralized without a peel: each bottle
  // consumes its two normal impacts on two individual bags.
  walk(270,150);
  shoot(a,bag1,27500+offsets[0],1);
  walk(270,225);walk(b.x,225);
  shoot(b,bag2,31000+offsets[1],1);
  walk(b.x+80,225);until(36000+offsets[1]);walk(b.x+15,225);
  shoot(b,bag3,38200+offsets[2],2,12);
  walk(b.x,225);walk(a.x-12,225);
  if(!skipLast)shoot(a,bag4,50500+offsets[3],2,-12);
  walk(320,305);until(92000);
  if(!expectClear){
    until(110000);assert(game.gameOver&&game.saved<3);
    assertFrozenFailure();return {health:game.health,bonus:game.missionState().bonus,kills:game.kills};
  }
  assert.equal(game.kills,12);
  assert(game.missionState().bonus);
  {
    assert(game.zombies.every(z=>z.hp===0&&z.deathFinished));
    // Eight initial walkers are handled by the four finite swarms.
    // Four followers are killed by the two persistent shard patches.
    assert.equal(props.glassPatches.length,2);
    for(const z of game.zombies.slice(8))assert(props.glassPatches.some(p=>p.hitCounts.get(z)===2));
  }
  assert(!game.gameOver,'all zombie kills alone do not end the mission');assert.equal(game.saved,2);
  until(110000);
  assert(game.gameOver&&game.saved===3);
  assert.equal(game.missionState().cleared,expectClear);
  assert(game.survivors[0].x>=640&&game.survivors[1].x<=-32&&game.survivors[2].x<=-32);
  assert(game.missionState().bonus);
  assert(props.items.filter(p=>p.spec.swarm||p.spec.bottle).every(p=>p.destroyed));
  return {health:game.health,bonus:game.missionState().bonus};
}
for(const rows of [5,7])test('real move/kick clear, four bags with two bottles and timing tolerance, road '+rows,()=>{
  const variants=[[0,0,0,0],[-300,-300,-300,-300],[300,300,300,300],[-300,300,-300,300],[300,-300,300,-300]];
  const results=variants.map(offset=>playStageNine(rows,offset));
  assert(results.every(r=>r.health===25&&r.bonus));
  console.log('stage 9 '+rows+' road rows: '+results.length+'/5 clears, '+results.filter(r=>r.bonus).length+'/5 perfect, HP '+results.map(r=>r.health));
});
for(const rows of [5,7])test('skipping last bag fails immediately on the surviving threat, road '+rows,()=>{
  const result=playStageNine(rows,[0,0,0,0],true);
  assert(result.health>0&&!result.bonus);
});
for(const rows of [5,7])test('last bag 2.5 seconds early: ends on first damage, road '+rows,()=>{
  const result=playStageNine(rows,[0,0,0,-2500],false,false);
  assert(result.health<25&&result.kills<12&&!result.bonus);
});
for(const rows of [5,7])test('central bag 1.3 seconds late: ends on first damage, road '+rows,()=>{
  const result=playStageNine(rows,[0,0,1300,0],false,false);
  assert(result.health<25&&result.kills<12&&!result.bonus);
});
// Isolate the mission predicates with survivors at the exit and zombies
// safely offscreen, independently of the real-input playthroughs above.
function moveSurvivorsToExits(){
  for(const h of game.survivors){
    const [x,y]=h.route.at(-1);
    Object.assign(h,{x:x-16+(h.slot===0?-1:1),y:y-29,routeStep:h.route.length-1,waitUntil:0});
  }
  step(20);
  assert.equal(game.saved,3);
}
test('perfect escort clears without a completed optional zombie kill or any bag use',()=>{
  reset('9');
  for(const z of game.zombies)z.escaped=true;
  moveSurvivorsToExits();
  assert.equal(game.health,25);
  assert.equal(game.kills,0);
  assert(game.gameOver&&game.missionState().cleared&&!game.missionState().bonus);
  assert(props.items.every(p=>!p.destroyed));
  assert.equal(element('#mission-kill').dataset.done,'true');
  assert.equal(element('#mission-bonus-caption').textContent,'(보너스) 모든 좀비 처치 (0/12)');
});
test('actual player glass damage ends the stage without waiting for the escort',()=>{
  reset('9');
  props.addGlassPatchAt(game.player.x+16,game.player.y+29,t);
  step();
  assert.equal(game.health,24);assert.equal(game.endTime,t);
  assert.equal(game.saved,0);assertFrozenFailure();
});
test('only actual positive HP loss fails stage 9, and reset permits a new attempt',()=>{
  reset('9');assert(!game.loseHealth(0,t));assert(!game.loseHealth(-1,t));assert(!game.loseHealth(NaN,t));
  assert(!game.gameOver);assert.equal(game.health,25);
  assert(game.loseHealth(1,t));assertFrozenFailure();
  reset('9');assert(!game.gameOver);assert.equal(game.health,25);
  reset('7');assert(game.loseHealth(1,t));assert(!game.gameOver);assert(game.healPlayer());
});
test('optional kills count actual completed zombies once, not escapes or living survivors',()=>{
  reset('9');
  const [z,...remaining]=game.zombies;
  for(const other of remaining)other.escaped=true;
  game.recordMissionKill(z,'fly',t);game.recordMissionKill(game.survivors[0],'fly',t);
  assert.equal(game.kills,0);
  Object.assign(z,{x:280,y:70});
  assert(game.combat.damageZombie(z,4,z.x+16,z.y+20,t,{cause:'glass'}));
  assert.equal(game.kills,0,'a lethal hit alone is not yet a completed death');
  step(30);
  assert(z.deathFinished);assert.equal(game.kills,1);
  game.recordMissionKill(z,'glass',t);assert.equal(game.kills,1);
  assert.equal(element('#mission-bonus-caption').textContent,'(보너스) 모든 좀비 처치 (1/12)');
  assert(!game.missionState().bonus);
  reset('9');assert.equal(game.kills,0);assert(!game.missionState().bonus);
});
