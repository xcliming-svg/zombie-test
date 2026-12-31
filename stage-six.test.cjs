// Run: node stage-six.test.cjs
// Real game-state functions, prop physics and combat, with a headless renderer.
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const here=__dirname;
const html=fs.readFileSync(path.join(here,'index.html'),'utf8');
assert.match(html,/<option value="6">스테이지 6/);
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
    get zombies(){return getZombieLayout(activeTopRows)},get cars(){return carLanes},get health(){return health},
    get kicks(){return missionSoccerKicks},get kills(){return missionKills},get gameOver(){return gameOver},
    get endTime(){return gameEndTime},get elapsed(){return invasionElapsed},get combat(){return combat}, zombieBleedTier, updateZombieWalk, renderZombies(time){const out=[];submitZombies({submit:r=>out.push(r)},time);return out;}, updateDefenseAttacks, submitAwakening, markEliteDefenseArrival,
    mode(value,rows=5,time=0){selectStageMode(value);activeRoadRows=rows;activeTopRows=ROWS-rows-BOTTOM_ROWS;resetGame(time);}
  };
})();`,context);
const game=context.window.test,props=game.props;
let t=0;
function reset(mode='6',rows=5){t=0;game.mode(mode,rows,t);if(mode!=='original')game.animate(t);}
function step(n=1){for(let i=0;i<n;i++){t+=16;game.animate(t);}}


for(const rows of [5,7])test('stage 6 roster, native props and mission UI on '+rows+' road rows',()=>{
  reset('6',rows);
  const jumpers=game.zombies.filter(z=>z.jumper),elites=game.zombies.filter(z=>z.elite);
  assert.equal(game.zombies.length,5);
  assert.deepEqual(Array.from(jumpers,z=>z.index),[53,61]);
  assert(jumpers.every(z=>z.hp===4&&z.maxHp===4&&!z.blueFire));
  assert.equal(elites.length,3);assert(elites.every(z=>z.index===47&&z.hp===8&&z.maxHp===8&&!z.awakened&&z.speed===5&&!z.blueFire));
  assert.equal(game.cars.length,0);assert.equal(props.items.length,4);
  const top=(22-rows-3)*16,ball=props.soccerBalls()[0];
  assert.equal(props.soccerBalls().length,1);assert(ball.y-ball.height/2>top&&ball.y<top+rows*16);
  const bottles=props.items.filter(p=>p.kind==='glassBottle');assert.equal(bottles.length,3);
  assert(bottles.every(p=>p.y<top));
  assert(!props.items.some(p=>p.spec.slip));
  assert.equal(props.glassPatches.length,0);assert.equal(element('#mission-count').textContent,'0/5');
  assert.equal(element('#mission-kill-caption').textContent,'모든 좀비 처치');
  assert.equal(element('#mission-bonus-caption').textContent,'(보너스) 유리병·유리 조각으로만 강화 좀비 3마리 처치');
  assert.doesNotMatch(html,/id="mission-bonus2"/);
  assert.equal(game.missionState().objectives.length,2);
  assert.equal(game.missionState().objectives.filter(o=>o.required).length,1);
  reset('5',rows);assert.equal(game.missionState().objectives.length,2);assert.equal(game.zombies.length,8);
});

test('ordinary sprite slots are fixed across stage restarts',()=>{
  for(const mode of ['1','2','3','4','5']){
    reset(mode);const ids=Array.from(game.zombies,z=>z.index);
    for(let i=0;i<6;i++){reset(mode);assert.deepEqual(Array.from(game.zombies,z=>z.index),ids);}
  }
});

test('jumpers follow bounded ballistic leaps, with ground pauses, separate native shadow and Pixelfx dust',()=>{
  reset();const z=game.zombies.find(z=>z.jumper);
  const startY=z.y;let maxHeight=0,landings=0,takeoffs=0,lastJump=null,airFrames=0,groundFrames=0;
  const targets=[],dustSeen=new Set();
  for(let i=0;i<500;i++){
    const previousY=z.y;step();
    for(const f of game.combat.effects)if(f.asset.category==='jump-dust')dustSeen.add(f.asset.id);
    assert(z.y>=previousY-1e-7);assert(z.x>=0&&z.x<=608);
    assert(z.jumpHeight>=0&&z.jumpHeight<=22);
    if(z.jump&&z.jump!==lastJump){
      takeoffs++;lastJump=z.jump;targets.push([z.jump.tx-z.jump.fromX,z.jump.ty-z.jump.fromY]);
    }else if(!z.jump&&lastJump){landings++;lastJump=null;assert.equal(z.jumpHeight,0);}
    if(z.jumpHeight>3)airFrames++;else groundFrames++;
    maxHeight=Math.max(maxHeight,z.jumpHeight);
    if(z.jumpHeight>10&&z.y+32>0){
      const r=game.renderZombies(t).find(r=>r.assetType==='zombie'&&Math.abs(r.x-z.x)<1e-7&&Math.abs(r.y-z.y)<1e-7);
      assert(r&&r.offsetY<0&&r.shadowLift===z.jumpHeight&&r.sourceRect.width===32&&r.sortGroundY===z.y+30);
    }
  }
  assert(takeoffs>=4&&landings>=4&&maxHeight>=15&&airFrames>0&&groundFrames>0);
  assert(z.y-startY>8*8,'jumping advances faster than ordinary walkers');
  assert(new Set(targets.map(a=>a.join(','))).size>2,'fresh random endpoint on each jump');
  assert.deepEqual([...dustSeen].sort(),['landing','takeoff']);
  for(const a of Object.values(StageSixJumpAssets))assert(a.src.startsWith('data:image/png;base64,')&&a.w===36&&a.h===22&&a.category==='jump-dust');
});

test('airborne soccer passes through; jumper ignores banana, glass and bottle damage',()=>{
  reset();const z=game.zombies.find(z=>z.jumper);
  // Stage 6 no longer spawns peels, but the reusable jumper still ignores one.
  props.reset(224,5,{placements:[['soccerBall',320,260],['bananaPeel',390,180]]});
  const ball=props.soccerBalls()[0],peel=props.items.find(p=>p.spec.slip);
  Object.assign(z,{x:peel.x-16,y:peel.y-peel.height/2-29,jumpHeight:0,jumpWait:1000});
  assert(!props.triggerBanana(z));assert(!props.updateBananaSlip(z,0,100));assert(!z.bananaEverSlipped);
  props.addGlassPatchAt(z.x+16,z.y+29,0);
  props.updateGlass(0);assert.equal(z.hp,4);assert(!z.glassHop);
  for(const cause of ['glass','bottle','fire','other']){
    assert.equal(game.combat.damageZombie(z,2,z.x+16,z.y+22,0,{cause}),false);
    assert.equal(z.hp,4);
  }
  Object.assign(z,{x:304,y:150,jumpHeight:18,previousFoot:{x:320,y:179}});
  for(const o of game.zombies)if(o!==z)Object.assign(o,{x:0,y:-100});
  for(const p of props.items)if(p!==ball)p.destroyed=true;
  Object.assign(ball,{x:320,y:210+ball.height/2,vx:0,vy:0,carrier:null});
  assert(props.kickSoccer(ball,0,-1,0));
  for(let i=1;i<=10;i++)props.updateSoccer(i*16,.016,null);
  assert.equal(z.hp,4);assert(ball.vy<0,'ball crosses airborne zombie with no rebound');
});

test('same ball hits each jumper twice; the stage continues until all three elites are killed',()=>{
  reset();const jumpers=game.zombies.filter(z=>z.jumper),ball=props.soccerBalls()[0];
  for(const p of props.items)if(p!==ball)p.destroyed=true;
  for(const z of game.zombies)Object.assign(z,{x:0,y:-100});
  for(const [k,z] of jumpers.entries()){
    Object.assign(z,{x:304,y:150,jump:null,jumpHeight:0,jumpWait:1000});
    for(let hit=1;hit<=2;hit++){
      z.jumpWait=1000;
      Object.assign(ball,{x:z.x+16,y:z.y+54+ball.height/2,vx:0,vy:0,carrier:null});
      assert(props.kickSoccer(ball,0,-1,t));
      for(let f=0;f<60&&z.hp!==4-hit*2;f++)step();
      assert.equal(z.hp,4-hit*2,'jumper '+k+', hit '+hit);
      Object.assign(ball,{x:60,y:120,vx:0,vy:0});
      step(30);
      assert.equal(game.missionState().killCount,hit===2?k+1:k);
    }
    assert(z.deathFinished);
    assert.equal(game.gameOver,false);
  }
  assert.equal(game.health,25);assert.equal(game.kills,2);
  assert(game.zombies.filter(z=>z.elite).every(z=>z.hp===8&&!z.awakened));
  assert.equal(element('#mission-count').textContent,'2/5');
  assert.equal(game.missionState().cleared,false);
  step(60);assert(!game.gameOver);
  const elites=game.zombies.filter(z=>z.elite);
  for(const [i,z] of elites.entries()){
    game.recordMissionKill(z,'soccer',++t);
    assert.equal(game.kills,i+3);
    assert.equal(game.gameOver,i===2);
  }
  game.updateHUD(t);
  assert.equal(element('#game-over-title').textContent,'STAGE CLEAR');
  assert.equal(element('#mission-count').textContent,'5/5');
  assert.equal(element('#mission-fly').dataset.failed,'true');
  const ended=game.endTime;step(60);assert.equal(game.endTime,ended);
  game.recordMissionKill(elites[0],'glass',t);assert.equal(game.kills,5);
});

for(const mixed of [false,true])test('bottle-family only bonus: '+(mixed?'soccer injury invalidates an elite even with a glass finishing blow':'three eligible elite kills and two jumpers clear'),()=>{
  reset();
  const elites=game.zombies.filter(z=>z.elite),jumpers=game.zombies.filter(z=>z.jumper);
  const bottles=props.items.filter(p=>p.spec.bottle);
  for(const z of game.zombies)Object.assign(z,{x:0,y:-100});
  // Test both kill orders: the main objective never becomes a bonus gate.
  if(mixed)for(const z of jumpers)game.recordMissionKill(z,'soccer',++t);
  assert(!game.gameOver);
  for(const [i,z] of elites.entries()){
    const bottle=bottles[i];
    const bx=bottle.x,by=bottle.y-bottle.height/2;
    Object.assign(z,{x:bx-16,y:by-29,previousFoot:{x:bx,y:by}});
    // Real HP loss history; a rejected zero-damage ball contact is harmless.
    assert(!game.combat.damageZombie(z,0,bx,by,t,{cause:'soccer'}));
    assert(!z.nonBottleDamage);
    if(i===0){
      const cause=mixed?'soccer':'bottle';
      assert(game.combat.damageZombie(z,2,bx,by,++t,{cause}));
      game.combat.applyPendingHitReactions(t+100);
      assert.equal(z.hp,6);
      assert.equal(!!z.nonBottleDamage,mixed);
    }
    t+=1000;
    assert(props.impactBottle(bottle,t));t+=1000;
    assert(props.impactBottle(bottle,t));t+=1000;
    props.updateBreaking(t);
    assert(bottle.destroyed);
    const patch=props.glassPatches.at(-1);
    Object.assign(z,{x:patch.x-16,y:patch.y-29,previousFoot:{x:patch.x,y:patch.y}});
    for(let hits=0;z.hp>0&&hits<4;hits++){
      // Each patch can wound a walker just twice. A second distinct
      // patch is needed to finish an elite using shards alone.
      if(hits===2){
        const hpAfterTwo=z.hp;props.updateGlass(t);
        assert.equal(z.hp,hpAfterTwo);
        props.addGlassPatchAt(patch.x,patch.y+60,t);
        const next=props.glassPatches.at(-1);
        Object.assign(z,{x:next.x-16,y:next.y-29,previousFoot:{x:next.x,y:next.y}});
      }
      const previous=z.hp;
      props.updateGlass(t);
      assert.equal(z.hp,previous-2);
      game.combat.applyPendingHitReactions(t+100);
      t+=700;
    }
    assert(z.deathFinished&&z.hp===0);
    assert.equal(game.kills,(mixed?2:0)+i+1);
    assert.equal(game.missionState().bonus,!mixed&&i===2);
    assert.equal(game.gameOver,mixed&&i===2);
  }
  game.updateHUD(t);
  if(!mixed){
    assert.equal(element('#mission-count').textContent,'3/5');
    assert.equal(element('#mission-fly').dataset.done,'true');
    for(const [i,z] of jumpers.entries()){
      game.recordMissionKill(z,'soccer',++t);
      assert.equal(game.gameOver,i===1);
    }
  }
  game.updateHUD(t);
  assert(game.gameOver&&game.missionState().cleared);
  assert.equal(game.kills,5);assert.equal(element('#mission-count').textContent,'5/5');
  assert.equal(element('#game-over-title').textContent,'STAGE CLEAR');
  assert.equal(element('#mission-fly').dataset.done,String(!mixed));
  assert.equal(element('#mission-fly').dataset.failed,String(mixed));
  assert.match(element('#game-over-stats').textContent,mixed?/보너스 미션 미달성/:/보너스 미션 달성/);
  reset();assert(!game.missionState().bonus);assert.equal(game.kills,0);
});

test('a natural landing stops movement for exactly one basic ground strike before the next leap',()=>{
  reset();
  const jumpers=game.zombies.filter(z=>z.jumper);
  for(const z of game.zombies)if(z.elite)z.escaped=true;
  // Synchronized landings exercise the shared defense damage cooldown.
  for(const [i,z] of jumpers.entries()){
    Object.assign(z,{x:180+i*200,y:80,jumpHeight:6,jumpWait:0,jumpDirection:1,
      jump:{age:.82,duration:1,peak:18,fromX:180+i*200,fromY:64,tx:180+i*200,ty:84}});
  }
  game.updateZombieWalk(100,100);game.updateDefenseAttacks(100);
  assert(jumpers.every(z=>z.jump&&z.jumpHeight>0&&!z.edgeAttack));
  assert.equal(game.health,25);
  game.updateZombieWalk(200,100);game.updateDefenseAttacks(200);
  assert(jumpers.every(z=>!z.jump&&z.jumpHeight===0&&z.edgeAttack?.landing&&z.edgeAttack.lastImpact===-1));
  const positions=jumpers.map(z=>[z.x,z.y]);
  for(let time=216;time<420;time+=16){game.updateZombieWalk(time,16);game.updateDefenseAttacks(time);}
  assert.equal(game.health,25);
  game.updateZombieWalk(420,16);game.updateDefenseAttacks(420);
  assert.equal(game.health,24,'one shared HP loss for simultaneous strikes');
  assert(jumpers.every(z=>z.edgeAttack.lastImpact===0&&z.actionFeedback.attack===535));
  for(const z of jumpers){
    const r=game.renderZombies(420).find(r=>r.assetType==='zombie'&&r.x===z.x+16&&r.y===z.y+29);
    assert(r&&r.fixedShadow&&r.offsetY===2&&r.feedback==='attack','original single-beat attack pose');
    assert(game.combat.effects.some(f=>f.asset===game.combat.impactAsset&&f.x===z.x+16&&f.y===z.y+29),'impact at landing point');
  }
  for(let time=436;time<630;time+=16){game.updateZombieWalk(time,16);game.updateDefenseAttacks(time);}
  assert.deepEqual(jumpers.map(z=>[z.x,z.y]),positions);
  assert(jumpers.every(z=>!z.jump));
  assert.equal(game.health,24);
  for(let time=630;time<=1000;time+=16){game.updateZombieWalk(time,16);game.updateDefenseAttacks(time);}
  assert(jumpers.every(z=>z.jump&&!z.edgeAttack),'jumps again instead of repeating a grounded strike');
  assert.equal(game.health,24);
});

test('a soccer hit cancels a pending landing strike without an extra attack on forced landing',()=>{
  reset();const z=game.zombies.find(z=>z.jumper);
  for(const o of game.zombies)if(o!==z)o.escaped=true;
  Object.assign(z,{x:250,y:80,jumpHeight:0,jump:null,jumpWait:.55,
    edgeAttack:{start:100,lastImpact:-1,landing:true}});
  assert(game.combat.damageZombie(z,2,z.x+16,z.y+22,200,{cause:'soccer',contact:true,impulse:{dx:0,dy:1}}));
  assert.equal(z.hp,2);assert.equal(z.edgeAttack,null);
  game.combat.applyPendingHitReactions(300);
  for(let time=320;time<=800;time+=16)game.updateDefenseAttacks(time);
  assert.equal(game.health,25);assert(!z.edgeAttack);
});

test('a bottom landing strikes the ground, then the HP strip once, then jumps upward',()=>{
  reset();const [z,prior]=game.zombies.filter(z=>z.jumper);
  for(const o of game.zombies)if(o.elite)o.escaped=true;
  // A previous attacker starts the common cooldown. The landing slam will
  // occur during it, but the distinct defense-line strike can damage HP.
  Object.assign(prior,{y:80,jump:null,edgeAttack:{start:-120,lastImpact:-1,landing:true}});
  game.updateDefenseAttacks(100);assert.equal(game.health,24);
  prior.escaped=true;
  Object.assign(z,{x:200,y:318,jumpHeight:6,jumpWait:0,jumpDirection:1,
    jump:{age:.91,duration:1,peak:18,fromX:200,fromY:312,tx:200,ty:329}});
  game.updateZombieWalk(1100,100);game.updateDefenseAttacks(1100);
  assert(Math.abs(z.y-329)<1e-6);assert(!z.jump&&z.edgeAttack?.landing&&!z.edgeAttack.jumperDefense);
  for(let time=1116;time<1320;time+=16){game.updateZombieWalk(time,16);game.updateDefenseAttacks(time);}
  game.updateZombieWalk(1320,16);game.updateDefenseAttacks(1320);
  assert.equal(z.edgeAttack.lastImpact,0);assert.equal(game.health,24);
  assert(game.combat.effects.some(f=>f.asset===game.combat.impactAsset&&f.x===216&&Math.abs(f.y-358)<1e-6&&f.start===1320));
  for(let time=1336;time<1530;time+=16){game.updateZombieWalk(time,16);game.updateDefenseAttacks(time);}
  game.updateZombieWalk(1530,16);game.updateDefenseAttacks(1530);
  assert(z.edgeAttack?.jumperDefense&&!z.edgeAttack.landing&&z.edgeAttack.lastImpact===-1&&!z.jump);
  for(let time=1546;time<1750;time+=16){game.updateZombieWalk(time,16);game.updateDefenseAttacks(time);}
  game.updateZombieWalk(1750,16);game.updateDefenseAttacks(1750);
  assert.equal(z.edgeAttack.lastImpact,0);assert.equal(game.health,23);
  assert.equal(z.actionFeedback.attack,1865);
  assert(game.combat.effects.some(f=>f.asset===game.combat.impactAsset&&f.x===216&&f.y===351&&f.start===1750));
  const pose=game.renderZombies(1750).find(r=>r.assetType==='zombie'&&r.x===216&&Math.abs(r.y-358)<1e-6);
  assert(pose?.fixedShadow&&pose.feedback==='attack'&&pose.offsetY===2);
  for(let time=1766;time<1960;time+=16){game.updateZombieWalk(time,16);game.updateDefenseAttacks(time);}
  assert(Math.abs(z.y-329)<1e-6);assert(!z.jump);
  game.updateZombieWalk(1960,16);game.updateDefenseAttacks(1960);
  assert(z.jump&&z.jumpDirection===-1&&z.jump.ty<329&&!z.edgeAttack);
  assert.equal(game.health,23,'neither strike repeats while grounded');
});

test('both jumpers repeat one landing strike and one additional strike per bottom visit',()=>{
  reset();
  const jumpers=game.zombies.filter(z=>z.jumper);
  for(const z of game.zombies)if(z.elite)z.escaped=true;
  Object.assign(jumpers[0],{x:0,y:317,jump:null,jumpHeight:0,jumpWait:0,jumpDirection:1});
  Object.assign(jumpers[1],{x:608,y:0,jump:null,jumpHeight:0,jumpWait:0,jumpDirection:-1});
  const state=jumpers.map(z=>({min:z.y,max:z.y,up:0,down:0,lastDirection:0,turns:0,landings:0,strikes:0,bottomLandings:0,bottomStrikes:0}));
  // Simulate over two complete traversals, restoring HP solely so the
  // geometry/attack-cycle test can run longer than a real defense game.
  for(let frame=1;frame<=9000;frame++){
    const time=5000+frame*16,prior=jumpers.map(z=>({y:z.y,jump:z.jump,attack:z.edgeAttack,hit:z.edgeAttack?.lastImpact}));
    game.updateZombieWalk(time,16);game.updateDefenseAttacks(time);
    if(game.health<25)game.healPlayer();
    for(const [i,z] of jumpers.entries()){
      const s=state[i],p=prior[i],dy=z.y-p.y;
      assert(z.x>=0&&z.x<=608&&z.y>=-1e-7&&z.y<=329+1e-7);
      if(p.jump&&!z.jump){s.landings++;assert(z.edgeAttack?.landing);if(z.y>=328.99)s.bottomLandings++;}
      if(z.edgeAttack){
        assert(!z.jump&&z.jumpHeight===0);
        if(p.attack===z.edgeAttack)assert.equal(dy,0);
        if(z.edgeAttack.lastImpact===0&&(p.attack!==z.edgeAttack||p.hit!==0)){
          if(z.edgeAttack.jumperDefense){s.bottomStrikes++;assert(z.y>=328.99);}
          else s.strikes++;
        }
      }
      if(z.jump&&!p.jump&&p.attack)assert.equal(p.hit,0);
      assert(Math.abs(dy)<=1);
      s.min=Math.min(s.min,z.y);s.max=Math.max(s.max,z.y);
      if(Math.abs(dy)>1e-7){
        const direction=Math.sign(dy);
        if(direction>0)s.down++;else s.up++;
        if(s.lastDirection&&s.lastDirection!==direction)s.turns++;
        s.lastDirection=direction;
      }
    }
  }
  for(const s of state){
    assert(s.min<=.01&&s.max>=328.99,'traverses from top to bottom');
    assert(s.up>1000&&s.down>1000&&s.turns>=3,'keeps hopping in both directions after reaching the edges');
    assert(s.strikes>50&&s.landings-s.strikes>=0&&s.landings-s.strikes<=1);
    assert(s.bottomStrikes>=1&&s.bottomLandings-s.bottomStrikes>=0&&s.bottomLandings-s.bottomStrikes<=1);
  }
  assert(!game.gameOver);
});

test('three elites start unawakened, then soccer, bottle and glass first hits each trigger one awakening',()=>{
  for(const cause of ['soccer','bottle','glass']){
    reset();
    const z=game.zombies.find(z=>z.elite),ball=props.soccerBalls()[0],bottle=props.items.find(p=>p.spec.bottle);
    for(const o of game.zombies)if(o!==z)o.escaped=true;
    Object.assign(z,{x:304,y:150});
    assert(!z.awakened&&z.hp===8&&z.speed===5);
    for(const p of props.items)if(p!==(cause==='soccer'?ball:cause==='bottle'?bottle:null))p.destroyed=true;
    if(cause==='soccer'){
      Object.assign(ball,{x:320,y:210+ball.height/2,vx:0,vy:0,carrier:null});
      assert(props.kickSoccer(ball,0,-1,100));
      for(let f=1;f<=30&&z.hp===8;f++)props.updateSoccer(100+f*16,.016,null);
    }else if(cause==='bottle'){
      Object.assign(bottle,{x:320,y:210+bottle.height/2,vx:0,vy:0});
      assert(props.kickBottle(bottle,0,-1,100));
      for(let f=1;f<=30&&z.hp===8;f++)props.updateBottles(100+f*16,.016,null);
    }else{
      props.addGlassPatchAt(z.x+16,z.y+29,100);
      props.updateGlass(100);
    }
    assert.equal(z.hp,6,cause);assert(z.awakened,cause);
    assert.equal(z.speed,Math.hypot(14,5.8));assert(Number.isFinite(z.awakenedAt));assert.equal(game.zombieBleedTier(z),null);
    const awakenedAt=z.awakenedAt;
    props.addGlassPatchAt(z.x+16,z.y+29,2000);
    props.updateGlass(2000);
    assert.equal(z.hp,4);assert.equal(z.awakenedAt,awakenedAt);assert(game.zombieBleedTier(z));
  }
});
