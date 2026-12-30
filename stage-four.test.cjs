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

function parkAfterPlacement(peel,direction){
 const fx=game.player.x+16,fy=game.player.y+29;
 if(direction==='down'){
   walk(fx,fy-20);walk(fx+30,fy-20);
 }else walk(fx-direction*20,fy);
 walk(game.player.x+16,Math.min(337,peel.y+30));
 // Stand off the zombie lanes and away from the glass when waiting.
 walk(568,Math.min(337,peel.y+30));
}

for(const rows of [5,7])test('stage 4 layout and reset: road '+rows,()=>{
 reset('4',rows);
 const patchY=(352-rows*16-48)+rows*8;
 assert.equal(game.zombies.length,8);
 assert.equal(new Set(game.zombies.map(z=>z.index)).size,8);
 assert(game.zombies.every(z=>z.active&&z.speed===5&&z.hp===4&&!z.blueFire));
 assert.deepEqual(Array.from(game.zombies.map(z=>z.x+16)),[240,240,400,400,240,240,400,400]);
 assert.deepEqual(Array.from(game.zombies.map(z=>z.y)),[72,40,-8,-40,-88,-120,-168,-200]);
 assert.deepEqual(Array.from(props.items.map(p=>p.kind)),['bananaPeel']);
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
 const y=game.zombies[7].y;step(60);assert(game.zombies[7].y>y&&game.zombies[7].y<0);
 reset('3',rows);assert.equal(props.glassPatches.length,0);assert.equal(props.items.length,4);
});

test('shared random peel direction, actual foot contact, road access, reversal, and rearm',ctx=>{
 reset();
 const asset=props.assets.bananaPeel;
 props.reset(224,5,{placements:[['bananaPeel',200,250],['bananaPeel',240,250]]});
 const [a,b]=props.items;
 assert(props.positionAllowed(a,a.x,260));assert(props.moveProp(a,0,3,1));
 assert(props.moveProp(a,-2,0,2));assert(props.moveProp(a,2,0,3));
 assert(props.moveProp(a,0,-3,4));
 const centerY=a.y-asset.h/2;
 const z={x:a.x-16,y:centerY-29-7,hp:4,walkDistance:0};
 const oldRandom=Math.random;
 let random=.75;
 Math.random=()=>random;ctx.after(()=>{Math.random=oldRandom;});
 assert(!props.triggerBanana(z));assert(!z.bananaSlip);
 z.y=centerY-29-4;assert(!props.triggerBanana(z));assert(!z.bananaSlip);
 z.y=centerY-29;assert(props.triggerBanana(z));
 assert.equal(z.bananaSlip.direction,1);
 let reversed=false,seen=0;
 for(let i=0;i<240&&z.bananaSlip;i++){
   props.updateBananaSlip(z,i*16,16);
   if(z.bananaSlip?.direction===-1){reversed=true;seen=z.bananaSlip.seen.size;}
 }
 assert(reversed);assert.equal(seen,2);assert(!z.bananaSlip);
 assert(z.x+16<180,'second peel should move zombie left past the first, not ping-pong');
 assert.equal(z.hp,4);assert(!props.triggerBanana(z));
 // A genuinely new encounter can use the same peel again after leaving it.
 z.x=a.x-16;z.y=a.y-asset.h/2-29;
 random=.25;assert(props.triggerBanana(z));assert.equal(z.bananaSlip.direction,-1);
 // Native peel uses its dedicated low layer rather than normal prop depth.
 const submitted=[];props.submit({submit:r=>submitted.push(r)},0);
 assert(submitted.some(r=>r.assetType==='banana-peel'));
 assert.match(src,/registerType\('banana-peel',\{[^}]*renderLayer:-\.5/);
});

for(const rows of [5,7])test('stage 4 clears four alternating pairs with one peel and real player movement: road '+rows,ctx=>{
 reset('4',rows);
 const slipKills=[],glassStep=props.onGlassStep;
 ctx.after(()=>{props.onGlassStep=glassStep;});
 props.onGlassStep=(z,patch,time)=>{
   const sliding=!!z.bananaSlip;
   glassStep(z,patch,time);
   if(z.hp<=0)slipKills.push({slot:z.slot,sliding});
 };
 const peel=props.items[0],patchY=props.glassPatches[0].y;
 pushHorizontal(peel,240);
 pushDown(peel,patchY);parkAfterPlacement(peel,'down');
 for(let wave=0;wave<4;wave++){
   waitUntil(()=>game.kills===(wave+1)*2);
   assert(game.zombies.slice(0,(wave+1)*2).every(z=>z.hp===0));
   assert(game.zombies.slice((wave+1)*2).every(z=>z.hp===4));
   if(wave<3){const x=wave%2?240:400,direction=Math.sign(x-peel.x);pushHorizontal(peel,x);parkAfterPlacement(peel,direction);}
 }
 waitUntil(()=>game.gameOver);
 assert.equal(game.kills,8);assert(game.health>0);
 assert.equal(slipKills.length,8);assert(slipKills.every(k=>k.sliding),'all eight must die from glass during the redirected slide');
 assert.equal(element('#game-over-title').textContent,'STAGE CLEAR');
 for(const z of game.zombies){
   const targets=Math.floor(z.slot/2)%2?[320,480]:[160,320];
   assert(targets.some(x=>Math.abs(z.x+16-x)<23));
 }
 console.log('stage 4 real input clear '+rows+' road rows, '+(t/1000).toFixed(1)+'s, '+game.health+' HP');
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

// Move the peel below the shard row before crossing, then back into position.
// All controls here are ordinary mouse-movement inputs, not state edits.
function pushUp(peel,centerY){
 const x=peel.x,side=x+(game.player.x+16<x?-30:30);
 walk(side,game.player.y+29);
 walk(side,peel.y+22);walk(x,peel.y+22);
 walk(x,centerY+peel.height/2+5);
 assert(Math.abs(peel.y-peel.height/2-centerY)<2,'up peel center '+(peel.y-peel.height/2)+' target '+centerY);
}
function pushHorizontalBelow(peel,x){
 const sign=Math.sign(x-peel.x),y=peel.y-3,approach=peel.x-sign*30;
 walk(game.player.x+16,game.player.y+29-12);walk(approach,game.player.y+29);walk(approach,y);
 walk(x-sign*11,y);
 assert(Math.abs(peel.x-x)<2,'below peel x '+peel.x+' target '+x);
}
function parkSafe(peel,direction=-1){
 const fx=game.player.x+16,fy=game.player.y+29;
 walk(fx,fy+direction*20);walk(peel.x+30,fy+direction*20);
}
for(const rows of [5,7])test('stage 4 real input no damage clear: road '+rows,()=>{
 reset('4',rows);
 const peel=props.items[0],patchY=props.glassPatches[0].y;
 walk(370,game.player.y+29); // Avoid the central shard on the initial approach.
 pushHorizontal(peel,240);pushDown(peel,patchY);parkSafe(peel);
 for(let wave=0;wave<4;wave++){
   waitUntil(()=>game.kills===(wave+1)*2);
   assert.equal(game.health,25,'damage on wave '+wave+' t='+t);
   if(wave<3){
     pushDown(peel,patchY+32);
     pushHorizontalBelow(peel,wave%2?240:400);
     pushUp(peel,patchY);parkSafe(peel,1);
     assert.equal(game.health,25,'damage during transfer '+wave+' t='+t);
   }
 }
 waitUntil(()=>game.gameOver);
 assert.equal(game.kills,8);assert.equal(game.health,25);
 assert.equal(game.missionState().bonus,true);
 assert.equal(element('#mission-fly').dataset.done,'true');
 console.log('stage 4 no damage clear '+rows+' road rows, '+(t/1000).toFixed(1)+'s, '+game.health+' HP');
});
