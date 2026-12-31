// Run: node human-variants.test.cjs
// Real game-state functions, prop physics and combat, with a headless renderer.
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const here=__dirname;
const html=fs.readFileSync(path.join(here,'index.html'),'utf8');
assert.match(html,/<option value="original">기존 모드/);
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
  window.test={recolorHumanVariantPixels,HUMAN_VARIANTS,createZombie,snapshotZombieDeath,props,player,tryKick,animate,setMouseMoveTarget,missionState,finishGame,recordMissionKill,updateHUD,loseHealth,healPlayer,
    get zombies(){return getZombieLayout(activeTopRows)},get cars(){return carLanes},get health(){return health},
    get kicks(){return missionSoccerKicks},get kills(){return missionKills},get gameOver(){return gameOver},
    get endTime(){return gameEndTime},get elapsed(){return invasionElapsed},get combat(){return combat}, zombieBleedTier, updateZombieWalk, renderZombies(time){const out=[];submitZombies({submit:r=>out.push(r)},time);return out;}, updateDefenseAttacks, submitAwakening, markEliteDefenseArrival,
    mode(value,rows=5,time=0){selectStageMode(value);activeRoadRows=rows;activeTopRows=ROWS-rows-BOTTOM_ROWS;resetGame(time);}
  };
})();`,context);
const game=context.window.test,props=game.props;
let t=0;
function reset(mode='original',rows=5){t=0;game.mode(mode,rows,t);if(mode!=='original')game.animate(t);}
function step(n=1){for(let i=0;i<n;i++){t+=16;game.animate(t);}}


test('human variants alter only native face and hand colors and preserve alpha, hair, clothes and outline',()=>{
  const specs=game.HUMAN_VARIANTS;
  assert.deepEqual(Array.from(specs,v=>v.sourceIndex),[28,29,28,28,29,29]);
  const rgb=c=>[c>>16,(c>>8)&255,c&255];
  for(const variant of specs.slice(0,2)){
    const raw=new Uint8ClampedArray(32*32*4);
    const face=Number(Object.keys(variant.face)[0]),hand=Number(Object.keys(variant.hands)[0]);
    const at=(x,y)=>(y*32+x)*4;
    const set=(x,y,color,a=255)=>raw.set([...rgb(color),a],at(x,y));
    const get=(x,y)=>Array.from(raw.slice(at(x,y),at(x,y)+4));
    // Actual skin colors are edited only within the native anatomically
    // designated region, never in a similar-color shirt or trouser pixel.
    set(15,9,face);set(10,variant.handTop,hand);
    set(16,20,face);set(16,4,face);set(1,10,0x301f2b);set(14,12,face,0);
    set(15,14,0xa4644c);set(9,29,hand);
    const before=new Uint8ClampedArray(raw);
    game.recolorHumanVariantPixels(raw,variant);
    assert.deepEqual(get(15,9),[...rgb(variant.face[face]),255]);
    assert.deepEqual(get(10,variant.handTop),[...rgb(variant.hands[hand]),255]);
    for(let y=0;y<32;y++)for(let x=0;x<32;x++){
      const j=at(x,y);assert.equal(raw[j+3],before[j+3]);
      if(!(x===15&&y===9)&&!(x===10&&y===variant.handTop))
        assert.deepEqual(get(x,y),Array.from(before.slice(j,j+4)));
    }
  }
});

test('four outfit variants retain exactly the base skin, while hair, shirt and trousers use separate bounded mappings',()=>{
  const specs=game.HUMAN_VARIANTS,rgb=c=>[c>>16,(c>>8)&255,c&255];
  for(const variant of specs.slice(2)){
    const base=specs.find(v=>v.sourceIndex===variant.sourceIndex&&!v.hair);
    assert.equal(variant.face,base.face);assert.equal(variant.hands,base.hands);
    const raw=new Uint8ClampedArray(32*32*4),at=(x,y)=>(y*32+x)*4;
    const sample=(map)=>Number(Object.keys(map)[0]);
    const face=sample(variant.face),hands=sample(variant.hands);
    const hair=sample(variant.hair),shirt=sample(variant.shirt),pants=sample(variant.trousers);
    const set=(x,y,color,a=255)=>raw.set([...rgb(color),a],at(x,y));
    set(16,9,face);set(10,variant.handTop,hands);
    set(15,5,hair);set(16,20,shirt);set(16,25,pants);
    set(15,14,hair);set(16,28,shirt);set(1,10,0x301f2b);set(15,6,hair,0);
    const old=new Uint8ClampedArray(raw),colored=new Uint8ClampedArray(raw);
    game.recolorHumanVariantPixels(old,base);game.recolorHumanVariantPixels(colored,variant);
    const get=(a,x,y)=>Array.from(a.slice(at(x,y),at(x,y)+4));
    for(const [x,y] of [[16,9],[10,variant.handTop],[15,14],[16,28],[1,10],[15,6]])
      assert.deepEqual(get(old,x,y),get(colored,x,y));
    for(const [x,y,map,key] of [[15,5,variant.hair,hair],[16,20,variant.shirt,shirt],[16,25,variant.trousers,pants]])
      assert.deepEqual(get(colored,x,y),[...rgb(map[key]),255]);
    for(let j=3;j<raw.length;j+=4)assert.equal(raw[j],colored[j]);
  }
});

for(const rows of [5,7])test('the original mode contains 64 intact original IDs plus six variants on '+rows+' road rows',()=>{
  reset('original',rows);
  const zs=game.zombies;
  assert.equal(zs.length,70);
  assert.deepEqual(Array.from(zs,z=>z.index),Array.from({length:70},(_,i)=>i));
  assert.equal(new Set(zs.map(z=>z.x+','+z.y)).size,70);
  const variants=zs.slice(64);
  for(const [i,z] of variants.entries())assert.equal(z.type,zs[game.HUMAN_VARIANTS[i].sourceIndex].type);
  assert(variants.every(z=>z.hp===5&&!z.blueFire));
  const rendered=game.renderZombies(0).filter(r=>r.assetType==='zombie');
  for(const z of variants){
    const r=rendered.find(p=>p.x===z.x&&p.y===z.y);
    assert(r&&r.sourceRect.width===32&&r.sourceRect.height===32);
    assert.equal(r.sourceRect.x,(z.index%8)*32);
    assert.equal(r.sourceRect.y%288,256,'extra row in native walk atlas');
    const corpse=game.snapshotZombieDeath(z,0);
    assert.equal(corpse.headRect.x,(z.index%8)*32);
    assert.equal(corpse.headRect.y,256);
    assert.equal(corpse.pieces[0].rect.y%288,273);
  }
  assert.equal(props.items.length,11);
  assert.equal(element('#mission-count').textContent,'0/10');
});

test('human variant IDs and behavior survive normal respawn; fixed stages never spawn them',()=>{
  reset();
  const original=game.zombies[64];
  original.hp=0;original.respawnAt=0;original.active=false;
  game.updateZombieWalk(16,16);
  const replacement=game.zombies[64];
  assert.notEqual(replacement,original);
  assert.equal(replacement.index,64);assert.equal(replacement.slot,64);assert.equal(replacement.type,original.type);
  assert.equal(replacement.hp,5);
  for(const [mode,count] of [['1',8],['2',10],['3',6],['4',8],['5',8],['6',5]]){
    reset(mode);
    assert.equal(game.zombies.length,count);assert(game.zombies.every(z=>z.index<64));
  }
  reset();assert.equal(game.zombies.length,70);
});
