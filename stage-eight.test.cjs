// Run: node stage-eight.test.cjs
// Real game-state functions, prop physics and combat, with a headless renderer.
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const here=__dirname;
const html=fs.readFileSync(path.join(here,'index.html'),'utf8');
assert.match(html,/<option value="8">스테이지 8/);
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
let seed=1;const seededMath=Object.create(Math);seededMath.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const context={window:{addEventListener(){},StageSixJumpAssets},document:{querySelector:id=>id==='#game-stage'?null:element(id),createElement:()=>element('canvas')},
  Math:seededMath,console,InteractiveProps,CombatEffects,GameRendering,ZombieDeathEffects,InteractivePropAssets,PropExplosionAssets,PropAmbientAssets,requestAnimationFrame(){}};
vm.runInNewContext(src.slice(0,boot)+`
  const propAssets=InteractivePropAssets,explosionAssets=PropExplosionAssets,ambientAssets=PropAmbientAssets;
  ${src.slice(propStart,propEnd)}
  assetStyles={cssColor(type,c){return c;},frame(){return {bounds:{left:5,right:27,top:2,bottom:31}}}};
  zombieWalkAtlas={};deathHeadAtlas={};objectRenderer={beginFrame(){},collect(){},render(){}};
  const killEvents=[],flyEvents=[];
  const realFlyHit=props.onFlyHit;
  props.onFlyHit=(z,f,time)=>{
    const before=z.hp,accepted=realFlyHit(z,f,time);
    if(accepted)flyEvents.push({slot:z.slot,damage:before-z.hp,time,height:z.jumpHeight||0,distance:Math.hypot(z.x+16-f.x,z.y+16-(z.jumpHeight||0)-f.y)});
    return accepted;
  };
  combat=new CombatEffects({canvas,styles:assetStyles,getZombies:()=>getZombieLayout(activeTopRows),
    getBounds:getZombieBounds,getBloodOrigin:getZombieBloodOrigin,onZombieHitFlash:startZombieHitFlash,
    onZombieKnockback:startZombieKnockback,onZombieKilled:(z,cause,time)=>{killEvents.push({slot:z.slot,cause,time});recordMissionKill(z,cause,time);},getDeathRemains:snapshotZombieDeath,
    selectBloodAsset:selectZombieBloodAsset});
  window.test={props,player,tryKick,killEvents,flyEvents,animate,setMouseMoveTarget,missionState,finishGame,recordMissionKill,updateHUD,loseHealth,healPlayer,
    get zombies(){return getZombieLayout(activeTopRows)},get cars(){return carLanes},get health(){return health},
    get kicks(){return missionSoccerKicks},get kills(){return missionKills},get gameOver(){return gameOver},
    get endTime(){return gameEndTime},get elapsed(){return invasionElapsed},get combat(){return combat}, zombieBleedTier, updateZombieWalk, renderZombies(time){const out=[];submitZombies({submit:r=>out.push(r)},time);return out;}, updateDefenseAttacks, submitAwakening, markEliteDefenseArrival,
    mode(value,rows=5,time=0){selectStageMode(value);activeRoadRows=rows;activeTopRows=ROWS-rows-BOTTOM_ROWS;killEvents.length=0;flyEvents.length=0;resetGame(time);}
  };
})();`,context);
const game=context.window.test,props=game.props;
let t=0;
function reset(mode='8',rows=5){t=0;game.mode(mode,rows,t);if(mode!=='original')game.animate(t);}
function step(n=1){for(let i=0;i<n;i++){t+=16;game.animate(t);}}



for(const rows of [5,7])test('stage 8 loose offscreen entrances, artwork placements and shared types on '+rows+' road rows',()=>{
  seed=1;reset('8',rows);
  const roadTop=(22-rows-3)*16;
  const all=game.zombies,plain=all.filter(z=>!z.elite&&!z.jumper),elites=all.filter(z=>z.elite),jumpers=all.filter(z=>z.jumper);
  assert.equal(all.length,14);assert.equal(plain.length,10);assert.equal(elites.length,2);assert.equal(jumpers.length,2);
  assert(all.every(z=>z.y+32<=0),'every actor starts beyond the top border');
  assert(plain.every(z=>z.hp===4&&z.maxHp===4&&z.active&&!z.blueFire&&z.speed===z.type.speed));
  assert.equal(new Set(plain.map(z=>z.x)).size,10);assert(new Set(plain.map(z=>z.y)).size>=8);
  assert.equal(new Set(plain.map(z=>z.approachX)).size,10);
  assert(elites.every(z=>z.hp===8&&z.maxHp===8&&z.index===47&&!z.awakened&&z.speed===5&&z.active));
  assert(jumpers.every(z=>z.hp===4&&z.maxHp===4&&!z.active&&!z.blueFire&&z.speed===12));
  assert.deepEqual(Array.from(jumpers,z=>z.enterAt),[38000,52000]);
  const start=all.map(z=>({x:z.x,y:z.y}));step(60);
  for(let i=0;i<12;i++){
    const z=all[i],p=start[i];assert(z.y>p.y,'continuous downward motion from the first frame');
    const expected=z.type.speed*.96;
    assert(Math.hypot(z.x-p.x,z.y-p.y)<=expected+1e-6,'shared base speed is not increased by diagonal movement');
  }
  assert(plain.some((z,i)=>Math.abs(z.x-start[i].x)>.5),'approaches in staggered diagonal paths');
  assert(jumpers.every((z,i)=>z.x===start[12+i].x&&z.y===start[12+i].y));
  const balls=props.soccerBalls(),bags=props.items.filter(p=>p.spec.swarm),bottles=props.items.filter(p=>p.spec.bottle);
  assert.equal(props.items.length,6);assert.equal(balls.length,1);assert.equal(bags.length,3);assert.equal(bottles.length,2);
  assert.equal(balls[0].x,320);assert.equal(props.soccerCenter(balls[0]).y,roadTop+rows*8);
  assert(bags.every(p=>p.y<roadTop-16&&!p.destroyed));assert.deepEqual(Array.from(bags,p=>p.x),[144,320,496]);
  assert(bottles.every(p=>p.y-p.height>=roadTop&&p.y<roadTop+rows*16&&p.impacts===0));
  assert.equal(game.cars.length,0);assert.equal(props.glassPatches.length,0);assert.equal(props.flies.length,0);
  assert.equal(game.missionState().target,14);assert.equal(game.missionState().objectives.length,2);
  assert.equal(game.missionState().objectives.filter(o=>o.required).length,1);
  assert.equal(element('#mission-count').textContent,'0/14');
  assert.equal(element('#mission-kill-caption').textContent,'모든 좀비 처치');
  assert.equal(element('#mission-bonus-caption').textContent,'(보너스) 쓰레기 봉지 사용하지 않고 클리어');
  assert(element('#mission-tutorial').hidden&&element('#mission-kick-limit').hidden);
  reset('6',rows);assert.equal(game.missionState().target,5);
  reset('8',rows);assert.equal(game.missionState().target,14);assert.equal(game.kills,0);assert.equal(game.health,25);
  assert(game.zombies.every(z=>z.y+32<=0));assert(props.items.every(p=>!p.destroyed));
  assert.equal(props.glassPatches.length,0);assert.equal(props.flies.length,0);
});

test('late jumpers cannot move or cause ground damage before entering; idle game still fails',()=>{
  seed=1;reset();
  const [a,b]=game.zombies.filter(z=>z.jumper);
  while(t<37984)step();
  assert(!a.active&&!b.active&&!a.jump&&!b.jump);assert.equal(game.health,25);
  while(t<38500)step();assert(a.active&&a.jump&&!b.active&&!b.jump);
  while(t<52000&&!game.gameOver)step();assert(a.active&&b.active);
  while(t<100000&&!game.gameOver)step();
  assert(game.gameOver&&game.health===0&&!game.missionState().cleared);assert.equal(game.kills,0);
});

test('one bag gradually kills a full-health elite via individual .42 HP bites',()=>{
  seed=1;reset();
  const elite=game.zombies.find(z=>z.elite),bag=props.items.find(p=>p.spec.swarm&&p.x===320);
  for(const z of game.zombies)if(z!==elite)z.escaped=true;
  const homeY=bag.y-bag.height*.55;
  while(Math.hypot(elite.x+16-bag.x,elite.y+16-homeY)>52&&t<40000)step();
  const burst=t;assert(props.hit(bag,t));assert.equal(props.flies.length,36);assert.equal(elite.hp,8);
  let previous=elite.hp;const hits=[];
  while(t<burst+5500&&!elite.deathFinished){
    step();
    if(elite.hp<previous){
      assert(previous-elite.hp<=.42+1e-6,'only one real bite per target per interval');
      hits.push(t);previous=elite.hp;
    }
  }
  assert(elite.awakened&&elite.deathFinished&&elite.hp===0);
  assert.equal(hits.length,20);assert(hits[0]-burst>=300);
  for(let i=1;i<hits.length;i++)assert(hits[i]-hits[i-1]>=100);
  assert(hits.at(-1)-hits[0]>=1900,'elite HP decreases over multiple seconds, not a burst kill');
  assert.equal(game.kills,1);assert.equal(game.killEvents[0].cause,'fly');
  assert(!game.missionState().bonus);
});

for(const rows of [5,7])test('one bag has only 20 shared bites even when two full-health elites enter its swarm, '+rows+' road rows',()=>{
  seed=1;reset('8',rows);
  const elites=game.zombies.filter(z=>z.elite),bag=props.items.find(p=>p.spec.swarm&&p.x===320);
  for(const z of game.zombies)if(!z.elite)z.escaped=true;
  const homeY=bag.y-bag.height*.55;
  while(!elites.every(z=>Math.hypot(z.x+16-bag.x,z.y+16-homeY)<59)&&t<40000)step();
  assert(elites.every(z=>z.hp===8));
  const burst=t;assert(props.hit(bag,t));assert.equal(props.flies.length,36);
  const budget=props.flies[0].budget;assert(props.flies.every(f=>f.budget===budget));assert.equal(budget.remaining,20);
  while(t<burst+5500)step();
  assert.equal(game.flyEvents.length,20);assert.equal(budget.remaining,0);
  const damage=16-elites.reduce((sum,z)=>sum+z.hp,0);
  assert(damage>=7.99&&damage<=8.4+1e-6);
  assert(elites.some(z=>z.hp>0),'one bag cannot kill two full HP elites');
  assert(game.flyEvents.some(e=>e.slot===10)&&game.flyEvents.some(e=>e.slot===11),'the budget can be split across both targets');
  const other=props.items.find(p=>p.spec.swarm&&!p.destroyed);
  assert(props.hit(other,t));assert.equal(props.flies[0].budget.remaining,20,'a different bag has its own fresh budget');
});

for(const mode of ['6','8'])test('flies pursue airborne and grounded jumpers and count their deaths in stage '+mode,()=>{
  seed=1;reset(mode);
  const z=game.zombies.find(z=>z.jumper);
  for(const o of game.zombies)if(o!==z)o.escaped=true;
  Object.assign(z,{x:304,y:100,jump:null,jumpHeight:0,jumpWait:0,jumpDirection:1,edgeAttack:null});
  props.reset(224,5,{placements:[['trashBagWhite',320,110]]});
  const bag=props.items[0];
  // The stage-8 waiting jumper cannot be bitten until it has entered.
  if(mode==='8'){
    assert(!z.active);props.releaseFlies(bag,t);
    for(let i=1;i<=60;i++)props.updateFlies(t+i*16,.016);
    assert.equal(z.hp,4);assert(props.flies.every(f=>f.target!==z));
    props.flies=[];
  }
  Object.assign(z,{active:true,enterAt:0});
  while(z.jumpHeight<=10&&t<1000)step();
  assert(z.jumpHeight>10);const burst=t;
  assert(props.hit(bag,t));assert.equal(z.hp,4);
  const budget=props.flies[0].budget;
  while(!z.deathFinished&&t<burst+5500)step();
  const hits=game.flyEvents.filter(e=>e.slot===z.slot);
  assert(hits.some(e=>e.height>3),'fly must hit an airborne jumper');
  assert(hits.some(e=>e.height<=3),'fly must also hit a grounded jumper');
  assert(hits.every(e=>e.distance<8),'contact follows the visible airborne body');
  assert.equal(hits.length,10);assert.equal(budget.remaining,10);
  assert(hits[0].time-burst>=300);
  for(let i=1;i<hits.length;i++)assert(hits[i].time-hits[i-1].time>=100);
  assert(z.deathFinished&&z.hp===0);assert.equal(game.kills,1);
  assert.equal(game.killEvents[0].cause,'fly');assert(!game.gameOver);
});

for(const burst of [false,true])test('stage 8 optional no-garbage-bag bonus, '+(burst?'one burst disqualifies':'intact bags qualify'),()=>{
  reset();
  const all=game.zombies,last=all.at(-1);
  if(burst)assert(props.hit(props.items.find(p=>p.spec.swarm),0));
  game.recordMissionKill(last,'glass',1);assert.equal(game.kills,0);
  for(const [i,z] of all.entries()){
    const cause=burst&&z.jumper?'fly':'soccer';
    game.recordMissionKill(z,cause,i+2);
    game.recordMissionKill(z,cause,i+2);
    assert.equal(game.kills,i+1);assert.equal(game.gameOver,i===13);
    if(i<13)assert(!game.missionState().bonus);
  }
  assert(game.missionState().cleared);assert.equal(game.missionState().bonus,!burst);
  game.updateHUD(16);assert.equal(element('#mission-count').textContent,'14/14');
  assert.equal(element('#game-over-title').textContent,'STAGE CLEAR');
  reset();assert(props.items.every(p=>!p.destroyed));
});

// Full gameplay: only input moves and kicks, with decisions 192 ms apart.
function playStageEight(rows,trial,noBag){
  seed=trial;reset('8',rows);
  const ball=props.soccerBalls()[0],bags=props.items.filter(p=>p.spec.swarm),bottles=props.items.filter(p=>p.spec.bottle);
  const center=p=>props.soccerCenter(p),feet=()=>[game.player.x+16,game.player.y+29];
  const move=(x,y)=>game.setMouseMoveTarget({x,y});
  const run=(seconds,action,check)=>{const until=t+seconds*1000;let i=0;while(t<until&&!game.gameOver){if(check())return true;if(i++%12===0)action();step();}return check();};
  let shots=0,lastShot=-Infinity;
  function kick(p,aim){if(props.nearKickable(game.player,t)!==p||t<(p.nextKick||0)||game.player.knockback)return false;game.tryKick(t,aim);shots++;return true;}
  function chase(p){const c=center(p),d=Math.hypot(c.x-feet()[0],c.y-feet()[1]);const lead=p.carrier===game.player?0:Math.min(.40,d/300);move(c.x+(p.vx||0)*lead,c.y+(p.vy||0)*lead);}
  function fight(list){
   const c=center(ball),held=ball.carrier===game.player;
   const cand=list.filter(z=>z.hp>0&&z.active&&z.y>=5&&!z.escaped).map(z=>({z,d:Math.hypot(z.x+16-c.x,z.y+26-c.y)})).sort((a,b)=>(a.d-(a.z.jumper?220:0))-(b.d-(b.z.jumper?220:0)));
   const z=cand[0]?.z;
   if(z){
    const zx=z.x+16,zy=Math.min(z.y+26,330),d=Math.hypot(zx-c.x,zy-c.y);
    if(d<65&&(!z.jumper||!z.jump)&&(!noBag||!z.elite||((zx<320?c.x<zx-10:c.x>zx+10)&&Math.abs(c.y-zy)<18))&&t-lastShot>470&&kick(ball,{x:zx,y:zy})){lastShot=t;return;}
    if(held){
     const [px,py]=feet(),dx=px-zx,dy=py-(zy+3),len=Math.hypot(dx,dy)||1;
     if(noBag&&z.elite){move(zx+(zx<320?-36:36),Math.max(36,zy+3));return;}
     move(zx+dx/len*36,zy+3+dy/len*36);return;
    }
   }else if(held){move(noBag?260:320,70);return;}
   chase(ball);
  }
  if(noBag){
   const elites=game.zombies.filter(z=>z.elite);
   run(30,()=>fight(elites),()=>elites.every(z=>z.hp===0));
  }else{
   const p=bags[1],elites=game.zombies.filter(z=>z.elite);
   let last=-Infinity;
   assert(run(36,()=>{
    // Dribble to the lower side of the bag, and wait for both elites to reach its swarm radius.
    const ready=elites.every(z=>Math.hypot(z.x+16-p.x,z.y+16-(p.y-p.height*.55))<60);
    if(ready&&t-last>700&&kick(ball,{x:p.x,y:p.y-3})){last=t;return;}
    if(ball.carrier===game.player){move(p.x,p.y+55);return;}
    chase(ball);
   },()=>p.destroyed),'burst central garbage bag');
  }
  for(const p of bottles){
   const lane=p.x;let last=-Infinity;
   assert(run(26,()=>{
    const zs=game.zombies.filter(z=>z.hp>0&&!z.jumper&&!z.elite&&Math.abs((z.approachX??z.x+16)-lane)<25);
    // Shoot up the lane, without continuously aligning to each individual walker.
    const z=zs.filter(z=>z.y+29<p.y+14).sort((a,b)=>b.y-a.y)[0];
    const ready=p.impacts>0||z&&z.y+29>Math.min((22-rows-3)*16-65,105);
    if(ready&&t-last>650&&kick(p,{x:p.x,y:35})){last=t;return;}
    if(ball.carrier===game.player){if(kick(ball,{x:ball.x,y:ball.y+150}))last=t;return;}
    move(p.x,p.y+15);
   },()=>p.destroyed),'break bottle in walker lane');
  }
  run(110,()=>{
   const live=game.zombies.filter(z=>!z.escaped&&z.hp>0);
   const waitingForGlass=z=>!z.jumper&&!z.elite&&props.glassPatches.some(p=>Math.abs((z.approachX??z.x+16)-p.x)<20&&z.y+29<=p.y+5);
   fight(live.filter(z=>!waitingForGlass(z)));
  },()=>game.gameOver);

  return {cleared:game.missionState().cleared,hp:game.health,seconds:t/1000,shots,kills:game.kills,
    events:game.killEvents.slice(),flyHits:game.flyEvents.length,flyDamage:game.flyEvents.reduce((sum,e)=>sum+e.damage,0),patches:props.glassPatches.length,bonus:game.missionState().bonus,
    bagsUsed:bags.filter(p=>p.destroyed).length,finished:game.zombies.every(z=>z.deathFinished&&z.hp===0)};
}
for(const rows of [5,7])test('real-input normal clear on four random jump paths, '+rows+' road rows',()=>{
  const results=[];
  for(let trial=1;trial<=4;trial++){
    const r=playStageEight(rows,trial,false);
    assert(r.cleared&&r.finished&&r.kills===14&&!r.bonus&&r.hp>=5,JSON.stringify(r));
    assert.equal(r.patches,2);assert.equal(r.events.length,14);
    assert(r.flyHits>0&&r.flyDamage<=r.bagsUsed*8.4+1e-6,'swarm contributes capped actual damage, soccer can finish survivors');
    assert(r.events.filter(e=>e.slot===12||e.slot===13).every(e=>e.cause==='soccer'));
    results.push(r);
  }
  console.log('stage 8 normal '+rows+' rows: 4/4 clears; HP '+Math.min(...results.map(r=>r.hp))+'–'+Math.max(...results.map(r=>r.hp)));
});
for(const rows of [5,7])test('real-input no-bag bonus is attainable, '+rows+' road rows',()=>{
  const results=[];
  for(let trial=1;trial<=4;trial++){
    const r=playStageEight(rows,trial,true);
    assert(r.cleared&&r.finished&&r.kills===14&&r.hp>=1,JSON.stringify(r));
    assert.equal(r.bonus,r.bagsUsed===0);
    results.push(r);
  }
  const earned=results.filter(r=>r.bonus);
  assert(earned.length>=3,'no-bag clears on at least three independent jump paths: '+JSON.stringify(results));
  console.log('stage 8 no-bag '+rows+' rows: '+earned.length+'/4 bonus clears; remaining HP '+Math.min(...earned.map(r=>r.hp))+'–'+Math.max(...earned.map(r=>r.hp)));
});
