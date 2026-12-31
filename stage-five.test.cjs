// Run: node stage-five.test.cjs
// Real game-state functions, prop physics and combat, with a headless renderer.
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const here=__dirname;
const html=fs.readFileSync(path.join(here,'index.html'),'utf8');
assert.match(html,/<option value="5">스테이지 5/);
assert.doesNotMatch(html,/awaken-aura-select/);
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
  window.test={props,player,tryKick,animate,setMouseMoveTarget,missionState,finishGame,recordMissionKill,updateHUD,loseHealth,healPlayer,
    get zombies(){return getZombieLayout(activeTopRows)},get cars(){return carLanes},get health(){return health},
    get kicks(){return missionSoccerKicks},get kills(){return missionKills},get gameOver(){return gameOver},
    get endTime(){return gameEndTime},get elapsed(){return invasionElapsed},get combat(){return combat}, zombieBleedTier, updateZombieWalk, updateDefenseAttacks, submitAwakening, markEliteDefenseArrival,
    mode(value,rows=5,time=0){selectStageMode(value);activeRoadRows=rows;activeTopRows=ROWS-rows-BOTTOM_ROWS;resetGame(time);}
  };
})();`,context);
const game=context.window.test,props=game.props;
let t=0;
function reset(mode='5',rows=5){t=0;game.mode(mode,rows,t);if(mode!=='original')game.animate(t);}
function step(n=1){for(let i=0;i<n;i++){t+=16;game.animate(t);}}


for(const rows of [5,7])test('stage 5 layout and reset on '+rows+' row road',()=>{
  reset('5',rows);
  const elite=game.zombies.filter(z=>z.elite),normal=game.zombies.filter(z=>!z.elite);
  assert.equal(game.zombies.length,8);assert.equal(elite.length,2);assert.equal(normal.length,6);
  assert(elite.every(z=>z.index===47&&z.hp===8&&z.maxHp===8&&z.speed===5&&!z.awakened&&!z.blueFire));
  assert(normal.every(z=>z.hp===4&&z.speed===z.type.speed&&!z.blueFire));
  assert.equal(new Set(normal.map(z=>z.index)).size,6);
  const balls=props.soccerBalls();assert.equal(balls.length,4);assert.equal(props.items.length,4);
  assert.equal(game.cars.length,0);assert.equal(props.glassPatches.length,0);
  assert.equal(game.health,25);assert.equal(element('#mission-count').textContent,'0/8');
  assert.equal(element('#mission-tutorial').hidden,true);
  assert.equal(element('#mission-kick-limit').hidden,true);
  assert.equal(element('#mission-bonus-caption').textContent,'(보너스) 강화 좀비 2마리 방어선 도착 전 처치');
  assert.equal(game.missionState().bonus,false);
  for(let i=0;i<4;i++)assert(Math.abs(balls[i].x-(80+i*160))<=44);
  const positions=balls.map(b=>[b.x,b.y,b.angle]);
  reset('5',rows);assert.notDeepEqual(props.soccerBalls().map(b=>[b.x,b.y,b.angle]),positions);
  reset('1',rows);assert.equal(props.soccerBalls().length,1);assert(game.zombies.every(z=>!z.elite));
});

test('four balls move independently when separated; foot contact captures one; nearest ready ball gets the kick',()=>{
  reset();
  const [a,b,c,d]=props.soccerBalls();
  Object.assign(game.player,{x:304,y:270,facing:'up'});
  Object.assign(a,{x:110,y:250,vx:80,vy:0});
  Object.assign(b,{x:312,y:299+b.height/2,vx:0,vy:0});
  Object.assign(c,{x:328,y:299+c.height/2,vx:0,vy:0});
  Object.assign(d,{x:500,y:250,vx:-80,vy:0});
  step();
  assert.equal(props.carriedSoccer(game.player),b);
  assert.equal(c.carrier,undefined);
  assert(a.x>110&&d.x<500,'both unheld balls must move even if another ball is captured');
  assert.equal(props.nearKickable(game.player,t),b);
  assert(game.tryKick(t,{x:320,y:0}));assert(b.vy<0);
  assert(!b.carrier);assert.equal(c.vy,0);
  step();
  assert.equal(props.carriedSoccer(game.player),c);
  assert.equal(props.nearKickable(game.player,t),c);
  assert(game.tryKick(t,{x:600,y:220}));
  assert(c.vx>0&&b.vy<0);
  assert(!props.carriedSoccer(game.player));
});

test('four physical ball contacts: first awakens without spray or bleeding, others bleed and death is counted once',()=>{
  reset();
  const z=game.zombies.find(z=>z.elite),balls=props.soccerBalls();
  // Isolated real physics: align each ball in front of this elite and launch
  // it upward. No direct HP writes or calls to damageZombie.
  for(let i=0;i<4;i++){
    const ball=balls[i];
    Object.assign(ball,{x:z.x+16,y:z.y+54+ball.height/2,vx:0,vy:0,carrier:null});
    assert(props.kickSoccer(ball,0,-1,t));
    const expected=8-(i+1)*2;
    for(let frame=0;frame<60&&z.hp!==expected;frame++)step();
    assert.equal(z.hp,expected,'contact '+i);
    assert(z.awakened);assert.equal(z.speed,Math.hypot(14,5.8));
    if(i===0)assert.equal(game.zombieBleedTier(z),null);
    else if(i<3)assert.equal(game.zombieBleedTier(z).assetId,i===1?'blood_hit_2':'blood_hit_3');
    // Stop the same ball from accidentally ricocheting back and interfering.
    ball.x=40+i*30;ball.y=120;ball.vx=ball.vy=0;
    step(18);
    if(i===0)assert(!game.combat.effects.some(f=>f.bloodOwner===z),'first impact emits no blood');
    else assert(game.combat.effects.some(f=>f.bloodOwner===z),'normal injury emits blood');
  }
  assert(z.deathFinished);assert.equal(game.kills,1);
  assert(game.combat.bloodStains.length===1);
  step(40);assert.equal(game.kills,1);
});

test('awakened elites zigzag in a bounded lane while forward speed remains close to a normal zombie',()=>{
  reset();
  const [a,b]=game.zombies.filter(z=>z.elite),plain=game.zombies.find(z=>!z.elite);
  Object.assign(a,{x:200,y:70,awakened:true,awakenedAt:0,speed:Math.hypot(14,5.8)});
  Object.assign(b,{x:420,y:70,awakened:true,awakenedAt:0,speed:Math.hypot(14,5.8)});
  Object.assign(plain,{x:300,y:70});
  let min=a.x,max=a.x,distance=0,turns=0,lastDirection=0,firstA,firstB;
  for(let i=0;i<625;i++){
    const ax=a.x,bx=b.x;
    game.updateZombieWalk((i+1)*16,16);
    const dx=a.x-ax,dir=Math.sign(dx);
    if(i===0){firstA=dx;firstB=b.x-bx;}
    if(dir&&lastDirection&&dir!==lastDirection)turns++;
    if(dir)lastDirection=dir;
    distance+=Math.abs(dx);min=Math.min(min,a.x);max=Math.max(max,a.x);
  }
  assert(firstA*firstB<0,'two elites start with opposite lateral direction');
  assert(min<=183&&max>=217&&min>=181.99&&max<=218.01);
  assert(turns>=3,'visibly reverses direction repeatedly');
  assert(distance>125,'fast lateral travel');
  assert(Math.abs(a.y-128)<.01,'5.8px/s forward, not resultant diagonal speed');
  assert(Math.abs(plain.y-(70+plain.type.speed*10))<.01&&plain.x===300,'ordinary zombies keep walking straight');
  a.y=328.99;game.updateZombieWalk(11000,16);
  const atDefenseX=a.x;
  game.updateZombieWalk(11016,16);
  assert(a.reachedDefense);assert.equal(a.x,atDefenseX,'no lateral walk along defense');
});

test('bonus only if both elites die before either reaches defense, without gating clear',()=>{
  for(const late of [false,true]){
    reset();
    const elites=game.zombies.filter(z=>z.elite);
    if(late){
      elites[0].y=329-.1;game.updateZombieWalk(1000,1000);
      assert(elites[0].reachedDefense);
      elites[0].y=300; // a later knockback must not restore bonus eligibility
    }
    game.recordMissionKill(elites[0],'soccer');
    assert.equal(game.missionState().bonus,false);
    game.recordMissionKill(elites[1],'soccer');
    assert.equal(game.missionState().bonus,!late);
    assert(!game.finishGame(t));
    for(const z of game.zombies.filter(z=>!z.elite))game.recordMissionKill(z,'soccer');
    assert(game.finishGame(t+1));game.updateHUD(t+1);
    assert.equal(element('#game-over-title').textContent,'STAGE CLEAR');
    assert.equal(element('#mission-fly').dataset.done,String(!late));
    assert.equal(element('#mission-fly').dataset.failed,String(late));
  }
  reset();assert(!game.missionState().bonus);
  assert(game.zombies.filter(z=>z.elite).every(z=>!z.reachedDefense&&!z.awakened));
});

test('awakening FX uses native source rects, loops and ends on death',()=>{
  reset();
  const z=game.zombies.find(z=>z.elite),submitted=[];
  const asset={image:{},w:46,h:48,anchor:[23,40],frames:24,fps:20,columns:6};
  context.window.StageFiveAwakenAssets={aura:asset,burst:{...asset,w:48,anchor:[24,38],frames:12,fps:24}};
  z.awakened=true;z.awakenedAt=100;
  game.submitAwakening({submit:r=>submitted.push(r)},z,100);
  assert.equal(submitted.length,2);
  assert.equal(submitted[0].assetType,'zombie-awaken-aura');
  assert.equal(submitted[0].sortOrder,-1);
  assert.equal(submitted[0].sourceRect.width,46);
  assert.equal(submitted[1].assetType,'zombie-awaken-fx');
  assert.equal(submitted[1].sortOrder,2);
  assert.equal(submitted[1].sourceRect.width,48);
  assert(submitted.every(r=>r.x===z.x+16&&r.sortGroundY===z.y+30));
  submitted.length=0;game.submitAwakening({submit:r=>submitted.push(r)},z,1500);
  assert.equal(submitted.length,1);assert.equal(submitted[0].assetType,'zombie-awaken-aura');
  z.hp=0;submitted.length=0;game.submitAwakening({submit:r=>submitted.push(r)},z,1600);
  assert.equal(submitted.length,0);
});

test('only the fixed rising aura and one-shot burst are shipped',()=>{
  require('./stage-five-awaken-assets.js');
  const assets=global.StageFiveAwakenAssets;
  assert.deepEqual(Object.keys(assets),['aura','burst']);
  assert.deepEqual([assets.aura.w,assets.aura.h,assets.aura.frames,assets.aura.fps],[46,48,24,20]);
  assert.doesNotMatch(html,/awaken-aura-select/);
});

for(const rows of [5,7])test('stage 5 input-only clear using ordinary movement and kick: road '+rows,ctx=>{
  const random=Math.random;let seed=471+rows;
  Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  ctx.after(()=>Math.random=random);
  reset('5',rows);
  for(let i=0;i<9000&&!game.gameOver;i++){
    const foot={x:game.player.x+16,y:game.player.y+29};
    const target=game.zombies.filter(z=>z.hp>0&&z.y>=0)
      .sort((a,b)=>(b.y+(b.elite?25:0))-(a.y+(a.elite?25:0)))[0];
    if(!target){step();continue;}
    const near=props.nearKickable(game.player,t);
    if(near&&props.canKick(game.player,t)&&!game.player.knockback){
      game.tryKick(t,{x:target.x+16,y:target.y+26});
    }else{
      const ball=props.soccerBalls().sort((a,b)=>{
        const score=p=>{const c=props.soccerCenter(p);return Math.hypot(c.x-foot.x,c.y-foot.y)+Math.hypot(p.vx,p.vy)*.35;};
        return score(a)-score(b);
      })[0];
      const center=props.soccerCenter(ball);
      game.setMouseMoveTarget(center);
    }
    step();
  }
  assert.equal(game.kills,8,'kills='+game.kills+' HP='+game.health+' t='+t);
  assert.equal(element('#game-over-title').textContent,'STAGE CLEAR');
  assert(game.health>0);
});
