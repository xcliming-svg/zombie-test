// Run: node stage-four.test.cjs
// Real game-state functions, prop physics and combat, with a headless renderer.
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const here=__dirname;
const html=fs.readFileSync(path.join(here,'index.html'),'utf8');
assert.match(html,/<option value="4">스테이지 4/);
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
    get endTime(){return gameEndTime},get elapsed(){return invasionElapsed},get combat(){return combat},
    mode(value,rows=5,time=0){selectStageMode(value);activeRoadRows=rows;activeTopRows=ROWS-rows-BOTTOM_ROWS;resetGame(time);}
  };
})();`,context);
const game=context.window.test,props=game.props;
let t=0;
function reset(mode='4',rows=5){t=0;game.mode(mode,rows,t);if(mode!=='original')game.animate(t);}
function step(n=1){for(let i=0;i<n;i++){t+=16;game.animate(t);}}

function walk(x,y,limit=1000){
 game.setMouseMoveTarget({x,y});
 for(let i=0;i<limit&&!game.gameOver;i++){
   const fx=game.player.x+16,fy=game.player.y+29;
   if(Math.hypot(fx-x,fy-y)<.6)return;
   step();
 }
 assert.fail('Could not walk to '+[x,y]+' from '+[game.player.x+16,game.player.y+29]+' t='+t);
}
function waitUntil(predicate,limit=12000){
 for(let i=0;i<limit&&!game.gameOver;i++){if(predicate())return;step();}
 assert(predicate(),'condition timed out at '+t+' kills='+game.kills+' health='+game.health);
}
function pushHorizontal(peel,x){
 const sign=Math.sign(x-peel.x);
 const y=peel.y-3;
 // Walk around the peel rather than accidentally nudging it on approach.
 const approach=peel.x-sign*30;
 walk(game.player.x+16,Math.min(337,y+22));
 walk(approach,Math.min(337,y+22));walk(approach,y);
 walk(x-sign*11,y);
 assert(Math.abs(peel.x-x)<2,'peel x '+peel.x+' target '+x);
}
function pushDown(peel,centerY){
 const x=peel.x,side=x+(game.player.x+16<x?-30:30);
 walk(side,game.player.y+29);
 walk(side,peel.y-24);walk(x,peel.y-24);
 walk(x,centerY+peel.height/2-10);
 assert(Math.abs(peel.y-peel.height/2-centerY)<2,'peel center '+(peel.y-peel.height/2)+' target '+centerY);
}

for(const rows of [5,7])test('stage 4 layout and reset: road '+rows,()=>{
 reset('4',rows);
 const patchY=(352-rows*16-48)+rows*8;
 assert.equal(game.zombies.length,8);
 assert.equal(new Set(game.zombies.map(z=>z.index)).size,8);
 assert(game.zombies.every(z=>z.active&&z.speed===z.type.speed&&z.hp===4&&!z.blueFire));
 assert.deepEqual(Array.from(game.zombies.map(z=>z.x+16)),[240,240,400,400,74,86,560,100]);
 const contactY=patchY-29-2;
 const plannedY=[72,40,-8,-40,-88,-120,-168,-184];
 assert(game.zombies.every((z,i)=>Math.abs((contactY-z.y)/z.speed-((contactY-plannedY[i])/5+20))<1e-8));
 assert.deepEqual(Array.from(props.items.map(p=>p.kind)),['bananaPeel','bananaPeelRight']);
  assert.deepEqual(Array.from(props.items.map(p=>p.spec.slipDirection)),[-1,1]);
  assert.deepEqual(Array.from(props.items.map(p=>p.angle)),[-Math.PI/2,Math.PI/2]);
  assert.deepEqual(Array.from(props.items.map(p=>p.x)),[280,360]);
  assert(props.items.every(p=>p.y-p.height/2===352-rows*16-48-35));
 assert.deepEqual(Array.from(props.glassPatches.map(p=>[p.x,p.y])),[[160,patchY],[320,patchY],[480,patchY]]);
 assert.equal(new Set(props.glassPatches.map(p=>p.variant)).size,3);
 assert.equal(game.cars.length,0);assert.equal(game.health,25);
 assert.equal(element('#mission-count').textContent,'0/8');
 assert.equal(element('#mission-tutorial').hidden,true);
 assert.equal(element('#mission-fly').hidden,false);
 assert.equal(element('#mission-kill-caption').textContent,'바나나로 경로를 바꿔 좀비 처치');
 assert.equal(element('#mission-bonus-caption').textContent,'(보너스) 피해 없이 모든 좀비 처치');
 assert.equal(game.missionState().bonus,false);
 assert.equal(element('#mission-kick-limit').hidden,true);
 const offscreen=game.zombies.find(z=>z.y<-10);assert(offscreen);
 const y=offscreen.y;step(60);assert(offscreen.y>y&&offscreen.y<0);
 reset('3',rows);assert.equal(props.glassPatches.length,0);assert.equal(props.items.length,4);
});

test('both peel types widen the sole contact only horizontally and require the central y band',()=>{
  reset();
  props.reset(224,5,{placements:[['bananaPeel',200,250],['bananaPeelRight',400,250]]});
  for(const p of props.items){
    const bounds=props.visualBounds(p),left=Math.round(bounds.left),top=Math.round(bounds.top);
    const centerY=top+p.height/2,bandTop=centerY-2,bandBottom=centerY+2;
    const zombie=(fx,fy)=>({x:fx-16,y:fy-29,hp:4,walkDistance:0});
    const expected=new Set(),actual=new Set();
    const {w,h,contactRows}=p.asset;
    for(let sy=0;sy<h;sy++)for(let sx=0;sx<w;sx++)if(contactRows[sy]&(1<<sx)){
      const x=p.spec.slipDirection>0?h-1-sy:sy,y=p.spec.slipDirection>0?sx:w-1-sx;
      expected.add(y*h+x);
      const fy=top+y+.5,z=zombie(left+x+.5,fy);
      const inBand=fy>=bandTop&&fy<=bandBottom;
      assert.equal(props.triggerBanana(z),inBand,'central-band pixel '+[p.kind,x,y]);
      if(inBand)assert.equal(z.bananaSlip.direction,p.spec.slipDirection);
      assert.equal(z.hp,4);
    }
    for(const [y,a,b] of p.bananaGroundRuns)for(let x=a;x<b;x++)actual.add(y*h+x);
    assert.equal(expected.size,98);assert.deepEqual([...actual].sort(),[...expected].sort());
    // Even an opaque pixel in the upper or lower part cannot trigger.
    for(const y of [top-3.99,top-1,top,top+.5,bandTop-.01,bandBottom+.01,top+p.height-.5,top+p.height+.01]){
      assert(!props.triggerBanana(zombie(p.x,y)),'trigger outside the central y band');
    }
    // Both horizontal edges are reachable using the sole width, but only
    // within the central band and when an actual opaque row is touched.
    for(let row=0;row<w;row++){
      const columns=Array.from({length:h},(_,x)=>x).filter(x=>expected.has(row*h+x));
      if(!columns.length)continue;
      const a=left+columns[0],b=left+columns.at(-1)+1,y=top+row+.5;
      if(y<bandTop||y>bandBottom)continue;
      for(const x of [a-5.9,b+5.9])assert(props.triggerBanana(zombie(x,y)),'missed partial sole contact');
      for(const x of [a-6.01,b+6.01])assert(!props.triggerBanana(zombie(x,y)),'transparent or outside pixels triggered');
    }
    const from={x:p.x,y:top-24},to={x:p.x,y:top+p.height+24};
    assert.equal(props.bananaContact(p,from,{x:p.x,y:bandTop-.01}),null,'walking over the upper tip does not trigger');
    const t=props.bananaContact(p,from,to);
    assert(t!==null&&Math.abs(from.y+(to.y-from.y)*t-bandTop)<1e-6,'sweep enters only at central band');
    assert(props.triggerBanana(zombie(to.x,to.y),from,to),'fast sweep must hit');
    const centred=zombie(p.x,centerY),startX=centred.x;
    assert(props.triggerBanana(centred));
    for(let i=0;i<240&&centred.bananaSlip;i++)props.updateBananaSlip(centred,i*16,16);
    assert(!centred.bananaSlip);
    assert(Math.abs(centred.x-startX-p.spec.slipDirection*80)<1e-6);
    assert.equal(centred.hp,4);
    assert(props.positionAllowed(p,p.x,260));assert(props.moveProp(p,0,3,1));
    assert(props.moveProp(p,0,-3,2));
  }
  const submitted=[];props.submit({submit:r=>submitted.push(r)},0);
  const peels=submitted.filter(r=>r.assetType==='banana-peel');
  assert.equal(peels.length,2);assert.equal(peels[0].source,peels[1].source);
  assert.deepEqual(peels.map(r=>r.rotation),[-Math.PI/2,Math.PI/2]);
  for(const [i,p] of props.items.entries()){
    assert.equal(peels[i].anchorX,p.width/2);assert.equal(peels[i].anchorY,p.height/2);
    assert.equal(peels[i].y,p.y-p.height/2);
    assert.equal(peels[i].flatGround,true);assert.equal(peels[i].sortGroundY,p.y);
  }
  assert.match(src,/registerType\('banana-peel',\{[^}]*renderLayer:-\.5/);
});

test('a peel stays blocked until the zombie sole leaves its opaque contact area',()=>{
  reset();
  props.reset(224,5,{placements:[['bananaPeel',200,250]]});
  const [p]=props.items,z={x:p.x-16,y:p.y-p.height/2-29,hp:4};
  assert(props.triggerBanana(z));
  props.finishBananaSlip(z);
  assert(!props.triggerBanana(z));assert(z.bananaRearm.has(p.id));
  z.x+=p.width/2+7;
  assert(!props.triggerBanana(z));assert(!z.bananaRearm);
  z.x=p.x-16;
  assert(props.triggerBanana(z));assert.equal(z.bananaSlip.direction,-1);
});

for(const secondKind of ['bananaPeel','bananaPeelRight'])test('peel chain uses the next peel direction and rearms only after leaving: '+secondKind,()=>{
  reset();
  props.reset(224,5,{placements:[['bananaPeelRight',200,250],[secondKind,240,250]]});
  const [a,b]=props.items,centerY=a.y-a.height/2;
  const z={x:a.x-16,y:centerY-29,hp:4,walkDistance:0};
  assert(props.triggerBanana(z));assert.equal(z.bananaSlip.direction,1);
  let next=false;
  for(let i=0;i<240&&z.bananaSlip;i++){
    props.updateBananaSlip(z,i*16,16);
    if(z.bananaSlip?.seen.has(b.id)){
      next=true;assert.equal(z.bananaSlip.direction,b.spec.slipDirection);
      assert.equal(z.bananaSlip.seen.size,2);
    }
  }
  assert(next);assert(!z.bananaSlip);
  assert(b.spec.slipDirection===-1?z.x+16<180:z.x+16>300);
  assert.equal(z.hp,4);assert(!props.triggerBanana(z));
  z.x=a.x-16;z.y=centerY-29;
  assert(props.triggerBanana(z));assert.equal(z.bananaSlip.direction,1);
});

for(const rows of [5,7])test('stage 4 clears all groups only after directional peel relocation: road '+rows,ctx=>{
  reset('4',rows);
  const slipKills=[],slipStarts=[],glassStep=props.onGlassStep,triggerBanana=props.triggerBanana;
  ctx.after(()=>{props.onGlassStep=glassStep;props.triggerBanana=triggerBanana;});
  props.triggerBanana=function(z,...args){
    const triggered=triggerBanana.call(this,z,...args);
    if(triggered)slipStarts.push({slot:z.slot,direction:z.bananaSlip.direction,time:t});
    return triggered;
  };
  props.onGlassStep=(z,patch,time)=>{
    const sliding=!!z.bananaSlip;
    glassStep(z,patch,time);
    if(z.hp<=0)slipKills.push({slot:z.slot,sliding,direction:z.bananaSlip?.direction,patchX:patch.x});
  };
  const [left,right]=props.items,patchY=props.glassPatches[0].y;
  assert(props.moveProp(left,240-left.x,patchY+left.height/2-left.y,t));
  assert(props.moveProp(right,400-right.x,patchY+right.height/2-right.y,t));
  for(let wave=0;wave<4;wave++){
    waitUntil(()=>game.kills===(wave+1)*2);
    assert(game.zombies.slice(0,(wave+1)*2).every(z=>z.hp===0));
    assert(game.zombies.slice((wave+1)*2).every(z=>z.hp===4));
    if(wave===0)assert(props.moveProp(left,560-left.x,0,t));
    if(wave===1)assert(props.moveProp(right,80-right.x,0,t));
    if(wave===2)assert(props.moveProp(right,100-right.x,0,t));
  }
  waitUntil(()=>game.gameOver);
  assert.equal(game.kills,8);assert(game.health>0);
  assert.equal(slipKills.length,8);assert(slipKills.every(k=>k.sliding),'all eight must die from glass during the redirected slide');
  assert.equal(element('#game-over-title').textContent,'STAGE CLEAR');
  assert.deepEqual(slipKills.map(k=>[k.slot,k.direction,k.patchX]),[
    [0,-1,160],[1,-1,160],[2,1,480],[3,1,480],
    [4,1,160],[5,1,160],[6,-1,480],[7,1,160]
  ]);
  assert.deepEqual(slipStarts.map(k=>[k.slot,k.direction]),[
    [0,-1],[1,-1],[2,1],[3,1],[4,1],[5,1],[6,-1],[7,1]
  ]);
  assert(Math.abs(slipStarts[7].time-slipStarts[6].time-3200)<=100,'last group must trigger the opposite peel 3.2s later');
  for(const z of game.zombies){
    const target=[160,160,480,480,160,160,480,160][z.slot];
    assert(Math.abs(z.x+16-target)<23);
  }
});
 
test('leaving both peels on the first two lanes cannot clear the later groups',()=>{
  reset();
  const [left,right]=props.items,patchY=props.glassPatches[0].y;
  assert(props.moveProp(left,240-left.x,patchY+left.height/2-left.y,t));
  assert(props.moveProp(right,400-right.x,patchY+right.height/2-right.y,t));
  waitUntil(()=>game.gameOver);
  assert.equal(game.kills,4);assert.equal(game.health,0);
  assert(game.zombies.slice(4).every(z=>z.hp===4));
  assert.equal(element('#game-over-title').textContent,'GAME OVER');
});

test('the final left-side zombie needs the rightward peel moved again after group 3',()=>{
  reset();
  const [left,right]=props.items,patchY=props.glassPatches[0].y;
  assert(props.moveProp(left,240-left.x,patchY+left.height/2-left.y,t));
  assert(props.moveProp(right,400-right.x,patchY+right.height/2-right.y,t));
  waitUntil(()=>game.kills===2);assert(props.moveProp(left,560-left.x,0,t));
  waitUntil(()=>game.kills===4);assert(props.moveProp(right,80-right.x,0,t));
  waitUntil(()=>game.kills===6);
  waitUntil(()=>game.gameOver);
  assert.equal(game.kills,7);assert.equal(game.zombies[6].hp,0);
  assert.equal(game.zombies[7].hp,4);assert.equal(game.health,0);
  assert.equal(element('#game-over-title').textContent,'GAME OVER');
});

test('untouched banana cannot automatically clear either column',()=>{
 reset();
 waitUntil(()=>game.gameOver);
 assert.equal(game.kills,0);assert.equal(game.health,0);
 assert.equal(element('#game-over-title').textContent,'GAME OVER');
 assert.equal(element('#mission-fly').dataset.failed,'true');
 assert.equal(game.missionState().bonus,false);
});

test('high HP zombie receives normal glass damage and walks out alive',()=>{
 reset();
 const patch=props.glassPatches[0],z=game.zombies[0];
 Object.assign(z,{x:patch.x-16,y:patch.y-29-20,hp:150,maxHp:150});
 waitUntil(()=>z.y+29>patch.y+16);
 assert(z.hp>0&&z.hp<150);assert(!z.bananaSlip);
 const hp=z.hp,y=z.y;step(100);
 assert.equal(z.hp,hp);assert(z.y>y);
});

// Total lost HP is permanent for the bonus, even when HP is recovered.
for(const damaged of [false,true])test('stage 4 zero damage bonus, damage='+damaged,()=>{
 reset();
 if(damaged){assert(game.loseHealth(1,t));assert(game.healPlayer());}
 assert.equal(game.health,25);
 for(let i=0;i<7;i++)game.recordMissionKill(game.zombies[i],'glass');
 game.updateHUD(t);
 assert.equal(game.missionState().bonus,false);
 assert.equal(element('#mission-fly').dataset.done,'false');
 game.recordMissionKill(game.zombies[7],'glass');
 assert(game.finishGame(t+1));game.updateHUD(t+1);
 assert.equal(game.missionState().bonus,!damaged);
 assert.equal(element('#mission-fly').dataset.done,String(!damaged));
 assert.equal(element('#mission-fly').dataset.failed,String(damaged));
 assert.equal(element('#game-over').dataset.result,'clear');
 assert.match(element('#game-over-stats').textContent,damaged?/받은 피해 1 · 보너스 미션 미달성/:/받은 피해 0 · 보너스 미션 달성/);
 reset();
 assert.equal(game.missionState().bonus,false);
 assert.equal(element('#mission-fly').dataset.failed,'false');
});

// All controls here are ordinary mouse-movement inputs, not state edits.
function parkSafe(peel,direction=-1){
  // Step off the peel's column before moving below it. This avoids both
  // nudging the aligned peel and crossing the next approaching walker.
  const fy=game.player.y+29,side=peel.x+30;
  walk(side,fy);walk(side,peel.y-peel.height/2+direction*30);
}
function pushUp(peel,centerY){
  const x=peel.x,side=x+(game.player.x+16<x?-30:30);
  walk(side,game.player.y+29);
  walk(side,peel.y+22);walk(x,peel.y+22);
  walk(x,centerY+peel.height/2+5);
  assert(Math.abs(peel.y-peel.height/2-centerY)<2,'up peel center '+(peel.y-peel.height/2)+' target '+centerY);
}
function pushHorizontalBelow(peel,x){
  const sign=Math.sign(x-peel.x),y=peel.y-3,approach=peel.x-sign*30;
  walk(game.player.x+16,game.player.y+29-12);
  walk(approach,game.player.y+29);walk(approach,y);
  walk(x-sign*11,y);
  assert(Math.abs(peel.x-x)<2,'below peel x '+peel.x+' target '+x);
}
function transferBelow(peel,x,patchY){
  pushDown(peel,patchY+32);pushHorizontalBelow(peel,x);pushUp(peel,patchY);
  parkSafe(peel,1);
}
for(const rows of [5,7])test('stage 4 real input no damage clear after all required peel transfers: road '+rows,()=>{
  reset('4',rows);
  const [left,right]=props.items,patchY=props.glassPatches[0].y;
  walk(370,game.player.y+29); // Avoid the central shard on the initial approach.
  pushHorizontal(left,240);pushDown(left,patchY);parkSafe(left,1);
  pushHorizontal(right,400);pushDown(right,patchY);parkSafe(right,1);
  waitUntil(()=>game.kills===2);
  transferBelow(left,560,patchY);
  assert.equal(game.health,25);
  waitUntil(()=>game.kills===4);
  transferBelow(right,80,patchY);
  assert.equal(game.health,25);
  waitUntil(()=>game.kills===6);
  pushHorizontalBelow(right,100);
  walk(right.x-30,game.player.y+29);walk(right.x-30,patchY+30);
  assert.equal(game.health,25);
  waitUntil(()=>game.kills===8);
  waitUntil(()=>game.gameOver);
  assert.equal(game.kills,8);assert.equal(game.health,25);
  assert.equal(game.missionState().bonus,true);
  assert.equal(element('#mission-fly').dataset.done,'true');
  console.log('stage 4 real input with all transfers '+rows+' road rows: '+(t/1000).toFixed(1)+'s, '+game.health+' HP');
});
