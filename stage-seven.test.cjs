// Run: node stage-seven.test.cjs
// Real game-state functions, prop physics and combat, with a headless renderer.
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const here=__dirname;
const html=fs.readFileSync(path.join(here,'index.html'),'utf8');
assert.match(html,/<option value="7">스테이지 7/);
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
function reset(mode='7',rows=5){t=0;game.mode(mode,rows,t);if(mode!=='original')game.animate(t);}
function step(n=1){for(let i=0;i<n;i++){t+=16;game.animate(t);}}



test('stage 7 exact roster, human sprites are separate and only three native peels',()=>{
  for(const rows of [5,7]){
    reset('7',rows);
    assert.equal(game.zombies.length,10);
    assert(game.zombies.every(z=>z.hp===4&&!z.elite&&!z.jumper&&!z.blueFire&&z.active&&z.y<=-32&&z.walkDirection===1));
    assert.equal(game.survivors.length,2);
    assert(game.survivors.every(h=>h.index>=64&&h.index<=69&&h.hp===25&&h.human));
    assert.notEqual(game.survivors[0].index,game.survivors[1].index);
    assert.equal(game.cars.length,0);
    assert.equal(props.glassPatches.length,0);
    assert.deepEqual(Array.from(props.items,p=>p.kind),['bananaPeel','bananaPeelRight','bananaPeelDown']);
    assert.deepEqual(Array.from(props.items,p=>p.angle),[-Math.PI/2,Math.PI/2,Math.PI]);
    assert(props.items.every(p=>p.spec.slip&&!p.spec.bottle&&!p.spec.soccer));
    assert.equal(element('#mission-count').textContent,'0/2');
    assert.equal(game.missionState().objectives.length,2);
    assert.equal(element('#mission-fly').hidden,false);
    assert.equal(element('#mission-bonus-caption').textContent,'(보너스) 피해 없이 생존자 2명 호위');
    assert.equal(game.missionState().bonus,false);
    assert(game.zombies.every(z=>z.speed===z.type.speed));
    const [upper,lower]=game.survivors;
    const roadTop=(22-rows-3)*16;
    assert.deepEqual(Array.from(game.survivors,h=>h.y+29),[146,170]);
    assert(upper.y+29<lower.y+29&&lower.speed<upper.speed);
    assert(game.survivors.every(h=>h.x>=0&&h.x+32<=640&&h.y+29>=29&&h.y+29<roadTop-16&&h.waitUntil===0));
    const startingX=game.survivors.map(h=>h.x);
    assert(upper.route.every(([x,y])=>y>=138&&y<=154));
    assert(lower.route.every(([x,y])=>y>=164&&y<=176));
    for(const h of game.survivors){
      assert(h.route.every(([x,y],i)=>i===0?x>h.x+16:x>h.route[i-1][0]));
      assert(h.route.some(([x,y])=>y<h.y+29)&&h.route.some(([x,y])=>y>h.y+29));
    }
    assert.equal(game.tryKick(100),false);
    const out=[];props.submit({submit:o=>out.push(o)},100);
    assert.equal(out.filter(o=>o.assetType==='banana-peel'&&o.flatGround).length,3);
    const initial=game.zombies.map(z=>[z.x,z.y]);
    step(1);
    assert(game.survivors.every((h,i)=>h.x>startingX[i]),'both survivors walk in the first frame');
    step(119);
    for(const [i,z] of game.zombies.entries()){
      assert.equal(z.x,initial[i][0]);assert(Math.abs(z.y-initial[i][1]-z.speed*1.92)<1e-6);
      assert(!z.bananaEverSlipped&&z.walkDirection===1);
    }
    reset('6',rows);
    assert.equal(game.survivors.length,0);assert.equal(game.zombies.length,5);
  }
});

test('all three available peel silhouettes move walkers by 80px and resume downward walking',()=>{
  for(const [kind,dx,dy] of [['bananaPeel',-80,0],['bananaPeelRight',80,0],['bananaPeelDown',0,80]]){
    reset();
    const z=game.zombies[0],p=props.items.find(p=>p.kind===kind);
    for(const other of props.items)if(other!==p)other.destroyed=true;
    Object.assign(p,{x:320,y:170+p.height/2});
    Object.assign(z,{x:304,y:141});
    assert(props.triggerBanana(z),kind);
    for(let i=0;i<110;i++)props.updateBananaSlip(z,i*16,16);
    assert(Math.abs(z.x-(304+dx))<1e-6,kind);assert(Math.abs(z.y-(141+dy))<1e-6,kind);
    assert.equal(z.hp,4);assert.equal(z.walkDirection,1);
    assert(!z.bananaSlip);
    const after=z.y;
    p.destroyed=true;
    game.updateZombieWalk(2000,100);
    assert(Math.abs(z.y-after-z.speed*.1)<1e-6);
    assert(!z.escaped&&z.walkDirection===1);
  }
});

test('only the three remaining peels are restored on restart, even after repositioning',()=>{
  reset();
  props.items[0].x=320;
  props.items[1].destroyed=true;
  reset();
  assert.deepEqual(Array.from(props.items,p=>p.kind),['bananaPeel','bananaPeelRight','bananaPeelDown']);
  assert(props.items.every(p=>!p.destroyed&&p.spec.slipVertical!==-1));
});

test('leftmost walker automatically steps on the existing right peel and reaches the lower route',()=>{
  reset();
  const z=game.zombies[4],right=props.items.find(p=>p.kind==='bananaPeelRight');
  const x=z.x+16,initialY=z.y;
  assert(x<640/2&&right.x===x&&initialY<=-32);
  assert.equal(props.items.length,3);
  for(let i=0;i<2000&&!z.bananaEverSlipped;i++)step();
  assert(z.bananaEverSlipped&&z.bananaSlip?.direction===1);
  for(let i=0;i<150&&z.bananaSlip;i++)step();
  assert(Math.abs(z.x+16-x-80)<1e-6);
  assert.equal(z.walkDirection,1);
  for(let i=0;i<4500&&!z.attackedSurvivors?.has(game.survivors[1])&&!game.gameOver;i++)step();
  assert(z.attackedSurvivors?.has(game.survivors[1]));
  assert(game.survivors[1].lastDamageAt>0);
  assert.equal(props.items.length,3);
});

test('zombie attack reuses outline/impact/blood and shared HP; a banana interrupts it',()=>{
  reset();
  const z=game.zombies[0],h=game.survivors[0];
  for(const other of game.zombies)if(other!==z)other.escaped=true;
  const peel=props.items[0];
  Object.assign(h,{x:284,y:130,waitUntil:1e6});
  Object.assign(z,{x:284,y:124});
  for(const p of props.items)p.destroyed=true;
  game.updateDefenseAttacks(1000);
  assert(z.edgeAttack&&z.edgeAttack.target===h);
  const strike=z.edgeAttack.start+220;
  game.updateDefenseAttacks(strike);
  assert.equal(game.health,22);assert.equal(h.hp,22);
  assert.equal(game.zombieBleedTier(h).assetId,'blood_hit_4');
  const visuals=game.renderZombies(strike);
  assert(visuals.some(o=>o.feedback==='hurt'&&o.assetType==='zombie'));
  assert(game.combat.hitReactions.some(r=>r.zombie===h&&r.blood));
  // An attacker that is still overlapping may not start a new swing.
  game.updateDefenseAttacks(strike+2500);game.updateDefenseAttacks(strike+5000);
  assert.equal(game.health,22);assert(!z.edgeAttack);
  game.combat.applyPendingHitReactions(strike+80);
  assert(game.combat.effects.some(fx=>fx.bloodOwner===h));
  Object.assign(peel,{destroyed:false,x:z.x+16,y:z.y+29+peel.height/2});
  assert(props.triggerBanana(z));assert.equal(z.edgeAttack,null);
  game.updateDefenseAttacks(strike+430);assert.equal(game.health,22);
});

test('hit survivor keeps walking; attacker resumes walking and only re-arms after separation',()=>{
  reset();
  const z=game.zombies[0],h=game.survivors[0];
  for(const other of game.zombies)if(other!==z)other.escaped=true;
  for(const p of props.items)p.destroyed=true;
  Object.assign(h,{x:284,y:130,routeStep:4,waitUntil:0});
  Object.assign(z,{x:284,y:124});
  game.updateDefenseAttacks(1000);
  const strike=z.edgeAttack.start+220;
  const before=h.x;
  // Contact before the hit cannot pause the survivor.
  game.updateStageSevenSurvivors(strike-16,16);
  assert(h.x>before);
  game.updateDefenseAttacks(strike);
  assert.equal(game.health,22);
  const hitX=h.x,walkY=z.y;
  game.updateStageSevenSurvivors(strike+16,16);
  game.updateZombieWalk(strike+16,16);
  assert(h.x>hitX&&!h.knockback);
  assert(z.y>walkY);
  // Still overlapping, even long after the damage cooldown.
  game.updateDefenseAttacks(strike+4000);
  game.updateDefenseAttacks(strike+5000);
  assert.equal(game.health,22);
  // A genuinely separate encounter is eligible for a new attack.
  const x=h.x;h.x+=40;
  game.updateDefenseAttacks(strike+6000);
  h.x=x;
  game.updateDefenseAttacks(strike+7000);
  assert(z.edgeAttack?.target===h);
  game.updateDefenseAttacks(z.edgeAttack.start+220);
  assert.equal(game.health,19);
});

for(const damaged of [false,true])test('both survivors must leave right edge; zombies escaping or dying does not clear, damage='+damaged,()=>{
  reset();
  for(const z of game.zombies)z.escaped=true;
  for(const z of game.zombies)game.recordMissionKill(z,'glass');
  assert(!game.finishGame(10));
  if(damaged){assert(game.loseHealth(1,10));assert(game.healPlayer());assert.equal(game.health,25);}
  const [h1,h2]=game.survivors;
  Object.assign(h1,{x:639,y:h1.route.at(-1)[1]-29,routeStep:h1.route.length-1,waitUntil:0});
  Object.assign(h2,{waitUntil:1e6});
  step(10);
  assert.equal(game.saved,1);assert(!game.gameOver);assert(h1.escaped&&h1.x>=640);
  Object.assign(h2,{x:639,y:h2.route.at(-1)[1]-29,routeStep:h2.route.length-1,waitUntil:0});
  step(10);
  assert.equal(game.saved,2);assert(game.gameOver&&game.missionState().cleared);
  assert.equal(element('#game-over-title').textContent,'STAGE CLEAR');
  assert.equal(element('#mission-count').textContent,'2/2');
  assert.equal(element('#game-over-stats').textContent,'생존자 탈출 2 / 2 · 받은 피해 '+(damaged?'1 · 보너스 미션 미달성':'0 · 보너스 미션 달성'));
  assert.equal(game.missionState().bonus,!damaged);
  assert.equal(element('#mission-fly').dataset.done,String(!damaged));
  assert.equal(element('#mission-fly').dataset.failed,String(damaged));
  reset();assert.equal(game.saved,0);assert(!game.gameOver);assert.equal(game.health,25);
});

for(const rows of [5,7])test('unassisted escort fails well before either survivor can escape, road '+rows,()=>{
  reset('7',rows);
  let firstHit=null,previous=game.health;
  for(let i=0;i<10000&&!game.gameOver;i++){
    const moving=game.survivors.filter(h=>!h.escaped).map(h=>[h,h.x]);
    step();
    if(!game.gameOver)for(const [h,x] of moving)assert(h.x>x,'survivors never stop during contact');
    if(game.health<previous){firstHit??=t;previous=game.health;}
  }
  assert(game.gameOver&&!game.missionState().cleared&&game.saved===0);
  assert.equal(game.health,0);
  assert(firstHit>=20000&&firstHit<25000,'earliest reachable crossing at the requested walking height');
  assert(t<54000,'doing nothing cannot pass the stage');
  assert.equal(element('#game-over-title').textContent,'GAME OVER');
  assert.equal(element('#mission-fly').dataset.failed,'true');
  assert.deepEqual(Array.from(game.zombies.filter(z=>z.bananaEverSlipped),z=>z.slot),[4]);
});

// Test-only HP restoration allows the rest of an unattended route to run
// past its normal failure point, to verify every walker remains relevant.
for(const rows of [5,7])test('all ten walkers threaten survivors on full crossing route, road '+rows,()=>{
  reset('7',rows);
  let attacks=0;
  const attackers=new Set();
  for(let i=0;i<10000&&!game.gameOver;i++){
    const moving=game.survivors.filter(h=>!h.escaped).map(h=>[h,h.x]);
    step();
    for(const [h,x] of moving){
      assert(h.x>x);
      assert(Math.abs(h.y+29-(h.slot===0?146:170))<=8+1e-7,'stay near starting height throughout crossing');
    }
    for(const z of game.zombies)if(z.attackedSurvivors?.size)attackers.add(z.slot);
    if(game.health<25){attacks++;assert.equal(game.health,22);while(game.healPlayer()){}}
  }
  assert(game.gameOver&&game.missionState().cleared&&game.saved===2);
  assert.equal(attackers.size,10);
  assert.equal(attacks,10);
  assert.deepEqual(Array.from(game.zombies.filter(z=>z.bananaEverSlipped),z=>z.slot),[4]);
  assert(game.zombies.every(z=>z.walkDirection===1));
  assert(!game.missionState().bonus);
});

test('stationary fractional foot on a pixel boundary can still step on a peel',()=>{
  reset();const p=props.items[0],z=game.zombies[0];
  Object.assign(p,{x:150,y:213.9+p.height/2});
  Object.assign(z,{x:134,y:213.00000000000077-29});
  assert(props.triggerBanana(z));
});

test('a single glass patch wounds each ordinary or elite zombie at most twice',()=>{
  reset('6');const elite=game.zombies.find(z=>z.elite);
  for(const z of game.zombies)if(z!==elite)z.escaped=true;
  props.addGlassPatchAt(320,180,0);
  const patch=props.glassPatches[0];
  Object.assign(elite,{x:patch.x-16,y:patch.y-29,previousFoot:{x:patch.x,y:patch.y}});
  for(const now of [100,800,1500,2200,2900])props.updateGlass(now);
  assert.equal(elite.hp,4);assert.equal(elite.glassHopCount,2);assert.equal(props.glassHopPose(elite,2900),null);
  props.addGlassPatchAt(400,180,3000);
  Object.assign(elite,{x:384,y:151,previousFoot:{x:400,y:180}});
  props.updateGlass(3000);assert.equal(elite.hp,2);
  reset('1');const normal=game.zombies[0];
  // Existing mode normals have five HP; two hits also finish those.
  normal.hp=normal.maxHp=5;
  for(const z of game.zombies)if(z!==normal)z.escaped=true;
  props.addGlassPatchAt(320,180,0);
  Object.assign(normal,{x:304,y:151,previousFoot:{x:320,y:180}});
  props.updateGlass(100);assert.equal(normal.hp,3);
  props.updateGlass(800);assert.equal(normal.hp,0);assert.equal(normal.glassHopCount,2);
});

// Verify speed is selected by the same sprite/type in the original mode
// and in every fixed stage; elite and jumper are distinct movement types.
test('all modes share type base speeds without per-stage multipliers',()=>{
  reset('original',7);
  const base=new Map(Array.from(game.zombies,z=>[z.index,z.type.speed]));
  assert(base.size>=64);
  for(const mode of ['1','2','3','4','5','6','7']){
    reset(mode);
    assert(game.zombies.every(z=>z.speed===z.type.speed));
    for(const z of game.zombies){
      if(z.elite)assert.equal(z.type.speed,5);
      else if(z.jumper)assert.equal(z.type.speed,12);
      else assert.equal(z.type.speed,base.get(z.index),'same sprite '+z.index+' in stage '+mode);
    }
  }
});

// Real mouse-only route: move the right peel before the automatic left
// walker reaches it, then reuse all three remaining peels to cover pairs
// of lanes. The leftmost walker stays on its original harmless line.
// Waypoints came from an actual input simulation, not teleporting props.
for(const rows of [5,7])test('stage 7 no-damage bonus is achievable with actual mouse input: road '+rows,()=>{
  reset('7',rows);
  const actions=[
    [320,261],[180,46],[180,141.5],[180,123],[157,148.032],[394,148.032],[379,148.032],
    [242,81],[242,121.5],[242,103],[219,127.735],[289,127.735],[274,127.735],
    [284,117],[380,93],[391,82],[361,82],[376,82],['hit',2],['hit',6],['wait',50],
    [348.993,56],[348.993,108.5],[348.993,90],[325.993,114.832],
    [454,114.832],[439,114.832],['hit',7],['hit',8],['wait',65],
    [466.497,88.832],[466.497,121.5],[466.497,103],[443.497,128.492],
    [579,128.492],[564,128.492],[560,332]
  ];
  for(const [x,y] of actions){
    if(x==='hit'){
      for(let i=0;i<5000&&!game.gameOver&&!game.zombies[y].bananaEverSlipped;i++)step();
      assert(game.zombies[y].bananaEverSlipped);
    }else if(x==='wait')step(y);
    else{
      game.setMouseMoveTarget({x,y});
      for(let i=0;i<600&&!game.gameOver&&Math.hypot(game.player.x+16-x,game.player.y+29-y)>.6;i++)step();
      assert(Math.hypot(game.player.x+16-x,game.player.y+29-y)<.6);
    }
    assert.equal(game.health,25,'no damage while moving peels at '+t);
  }
  for(let i=0;i<12000&&!game.gameOver;i++)step();
  assert(game.gameOver&&game.saved===2);
  assert.equal(game.health,25);
  assert(game.missionState().bonus);
  assert.equal(element('#mission-fly').dataset.done,'true');
  assert.equal(element('#game-over').dataset.result,'clear');
  assert(game.zombies.every(z=>z.slot===4?!z.bananaEverSlipped&&z.x+16===180:z.bananaEverSlipped),
    'nine walkers redirected and the leftmost one prevented from entering the dangerous right-slide line');
  assert.equal(props.items.length,3);
});
