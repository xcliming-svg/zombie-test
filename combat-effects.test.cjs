// Run: node combat-effects.test.cjs (no external packages).
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
global.window=global;
global.location={protocol:'file:'};
global.Image=class {set src(s){this.data=s;queueMicrotask(()=>this.onload());}};
global.document={activeElement:null};
require('./blood-game-assets.js');
require('./zombie-impact-assets.js');
require('./rendering.js');
require('./zombie-death.js');
require('./combat.js');
const html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const game=fs.readFileSync(path.join(__dirname,'background.js'),'utf8');
assert.deepEqual([...html.matchAll(/<select id="([^"]+)"/g)].map(m=>m[1]),['stage-select','road-size']);
assert.doesNotMatch(html,/ball-arsenal\.js/);
assert.doesNotMatch(game,/ballType|ballLevel|selectWeapon|combat\.shots|combat\.holding|combat\.ball\b/);
assert.equal(global.ProjectileCombat,undefined);
const handlers={},kicks=[],moves=[],flashes=[],knocks=[],kills=[],shakes=[];
const canvas={width:640,height:360,
  addEventListener:(name,fn)=>{handlers[name]=fn;},
  getBoundingClientRect:()=>({left:10,top:20,width:1280,height:720})};
const zombie=(x,y,hp)=>({x,y,hp});
const near=zombie(100,100,9),far=zombie(240,240,9),fly=zombie(140,105,.4);
let zombies=[near,far];
const styles={};
const combat=new CombatEffects({canvas,styles,getZombies:()=>zombies,
  getBounds:z=>({left:z.x,right:z.x+20,top:z.y,bottom:z.y+20}),
  getBloodOrigin:(z,x,y)=>({x,y}),onZombieHitFlash:z=>flashes.push(z),
  onZombieKnockback:(...args)=>{knocks.push(args);args[0].knockback={}},onPrimaryAttack:(t,aim)=>kicks.push(aim),onMoveTarget:aim=>moves.push(aim),
  onZombieKilled:(z,cause)=>kills.push([z,cause]),onShake:(...args)=>shakes.push(args),
  getDeathRemains:(z,t)=>({start:t})});
(async()=>{
  await combat.load();
  assert(combat.impactAsset.image&&combat.bloodAssets.every(a=>a.image));
  assert(!('neutralImpactAsset' in combat)&&!('effectLibrary' in combat));
  assert.doesNotMatch(html,/bouncy-ball-assets|ball-weapon-assets|ball-explosion-fx-assets|prop-gas-fx-assets/);
  const countImpact=()=>combat.effects.filter(f=>f.asset===combat.impactAsset).length;
  assert.equal(combat.selectWeapon,undefined);assert.equal(combat.fire,undefined);
  assert.equal(combat.shots,undefined);
  combat.setupControls();
  const click={clientX:210,clientY:220,pointerType:'mouse',preventDefault(){}};
  handlers.mousedown({...click,button:0});assert.deepEqual(moves,[{x:100,y:100}]);assert.equal(kicks.length,0);
  handlers.mousemove({...click,clientX:230,buttons:1});assert.deepEqual(moves.at(-1),{x:110,y:100});
  handlers.mousedown({...click,button:2,buttons:3});assert.deepEqual(kicks,[{x:100,y:100}]);
  handlers.mousedown({...click,button:1});handlers.mousemove({...click,buttons:0});
  assert.equal(kicks.length,1);assert.equal(moves.length,2);
  // Direct collision: one contact, red immediately, blood and impulse after 65ms.
  assert(combat.damageZombie(near,2,110,110,1000,{contact:true,impulse:{dx:1,dy:0}}));
  assert.equal(near.hp,7);assert.equal(countImpact(),1);
  assert.equal(GameRendering.actionFeedback(near,1000),'hurt');
  assert.deepEqual(flashes,[near]);combat.applyPendingHitReactions(1064);assert.equal(knocks.length,0);
  combat.applyPendingHitReactions(1065);assert.equal(knocks.length,1);
  assert(combat.effects.some(f=>combat.bloodAssets.includes(f.asset)));
  assert.equal(near.bleedReadyAt,1065+combat.effects.at(-1).asset.frames*1000/combat.effects.at(-1).asset.fps);
  assert.equal(combat.damageZombie(near,0,110,110,1070,{contact:true}),false);
  assert.equal(countImpact(),1);
  // Blast has only its own effect and one injury/impulse per target.
  combat.areaDamage(null,110,110,{areaRadius:30,areaDamage:2},1200,
    {impulse:(z,x,y,dx,dy)=>({dx,dy,distance:16,duration:250})});
  assert.equal(near.hp,5);assert.equal(far.hp,9);assert.equal(countImpact(),1);
  combat.applyPendingHitReactions(1265);assert.equal(knocks.length,2);
  assert.equal(combat.effects.filter(f=>f.bloodOwner===near).length,1);
  // Water has a water-specific effect. Area injury never adds contact scatter.
  const water={...combat.impactAsset,id:'water'},waterHits=[];
  combat.areaDamage(null,110,110,{areaRadius:12,areaDamage:1},1400,
    {impactAsset:water,impulse:(z,x,y,dx,dy)=>({dx,dy,distance:26,duration:220}),onHit:z=>waterHits.push(z)});
  assert.equal(near.hp,4);assert.deepEqual(waterHits,[near]);assert.equal(countImpact(),1);
  assert(combat.effects.some(f=>f.asset===water));combat.applyPendingHitReactions(1465);assert.equal(knocks.length,3);
  // Fire and shard hazards share injury/blood with no fake collision or impulse.
  for(const [time,cause] of [[1600,'fire'],[2000,'glass']]){
    assert(combat.damageZombie(near,.5,110,110,time,{cause}));
    assert.equal(GameRendering.actionFeedback(near,time),'hurt');assert.equal(countImpact(),1);
    combat.applyPendingHitReactions(time+65);
    assert.equal(combat.effects.filter(f=>f.bloodOwner===near).length,1);
  }
  assert.equal(near.hp,3);assert.equal(knocks.length,3);
  // Fly mission cause, delayed spray, corpse snapshot and independent blood lifetime.
  zombies.push(zombie(300,300,.4));const victim=zombies.at(-1);
  assert(combat.damageZombie(victim,.42,310,310,2600,{cause:'fly'}));
  assert.equal(kills.length,0);assert(!victim.deathFinished);
  combat.applyPendingHitReactions(2665);assert(victim.deathFinished);assert.deepEqual(kills.at(-1),[victim,'fly']);
  assert.equal(combat.deathRemains.length,1);assert.equal(combat.bloodStains.length,1);
  assert.equal(countImpact(),1);
  combat.update(7600);assert.equal(combat.deathRemains.length,0);assert.equal(combat.bloodStains.length,1);
  combat.update(15000);assert.equal(combat.bloodStains.length,0);
  // Optional blood selector can use the actual post-hit HP without altering damage.
  const wounded=zombie(400,250,4);zombies.push(wounded);
  combat.selectBloodAsset=(z,assets)=>assets.find(a=>a.id===(z.hp>0?'blood_hit_4':'blood_hit_2'));
  assert(combat.damageZombie(wounded,2,410,265,16000,{contact:true,impulse:{dx:1,dy:0}}));assert.equal(wounded.hp,2);
  assert.equal(wounded.firstDamageAt,16000);assert.equal(wounded.lastDamageAt,16000);
  assert.equal(combat.hitReactions.at(-1).blood.id,'blood_hit_4');
  assert(combat.damageZombie(wounded,2,410,265,16500,{contact:true,impulse:{dx:1,dy:0}}));assert.equal(wounded.hp,0);
  assert.equal(wounded.firstDamageAt,16000);assert.equal(wounded.lastDamageAt,16500);
  assert.equal(wounded.deathBloodAsset.id,'blood_hit_2');
  assert.equal(combat.hitReactions.at(-1).blood.id,'blood_hit_2');
  // Lethal hit counts only when the corpse snapshot is actually created, once.
  assert.equal(kills.length,1);
  combat.applyPendingHitReactions(16565);assert(wounded.knockback);
  assert.equal(kills.length,1);
  wounded.knockback=null;combat.finishZombieDeath(wounded,16800);combat.finishZombieDeath(wounded,16801);
  assert.deepEqual(kills.at(-1),[wounded,'other']);assert.equal(kills.length,2);
  const burst={shake:{amplitude:2,duration:190},frames:1,fps:1};
  combat.addEffect(burst,0,0,17000);assert.equal(shakes.length,0);
  combat.addDrumExplosion('waterBottleBig',burst,0,0,17000);assert.equal(shakes.length,0);
  combat.addDrumExplosion('drum',burst,0,0,17000);
  combat.addDrumExplosion('messyDrumFire',burst,0,0,17001);assert.equal(shakes.length,2);
  // End-frame presentation: only unfinished corpses advance, at most through
  // the last head bounce. Other effects and already-settled corpses stay frozen.
  const Z=ZombieDeathEffects,clearAt=20000;
  const makeRemains=(start,x)=>Z.snapshot({x,y:60,index:0,source:{},sx:0,sy:0,
    headSource:{},headRect:{x:0,y:0,width:32,height:18}},start);
  const old=makeRemains(clearAt-4000,20),recent=makeRemains(clearAt-200,70),last=makeRemains(clearAt,120);
  combat.deathRemains=[old,recent,last];
  combat.bloodStains=[{start:clearAt-30}];combat.effects=[{start:clearAt-10}];
  let times=[],submitted=[];
  const originalSubmit=Z.submit;
  Z.submit=(renderer,remains,time)=>{times.push(['corpse',remains.start,time]);originalSubmit(renderer,remains,time)};
  combat.submitBloodStain=(_renderer,_stain,time)=>times.push(['stain',time]);
  combat.submitEffect=(_renderer,_fx,time)=>times.push(['effect',time]);
  const draw=(presentationTime=clearAt)=>{
    times=[];submitted=[];
    combat.submit({submit:item=>submitted.push(item)},clearAt,presentationTime);
    return {times:times.slice(),items:submitted.slice()};
  };
  const initial=draw(),moving=draw(clearAt+300),settled=draw(clearAt+Z.COLLAPSE_MS),late=draw(clearAt+12000);
  assert.deepEqual(initial.times,[['stain',clearAt],['corpse',old.start,clearAt],['corpse',recent.start,clearAt],['corpse',last.start,clearAt],['effect',clearAt]]);
  assert.deepEqual(moving.times,[['stain',clearAt],['corpse',old.start,clearAt],['corpse',recent.start,clearAt+300],['corpse',last.start,clearAt+300],['effect',clearAt]]);
  assert.deepEqual(settled.times,[['stain',clearAt],['corpse',old.start,clearAt],['corpse',recent.start,recent.start+Z.COLLAPSE_MS],['corpse',last.start,last.start+Z.COLLAPSE_MS],['effect',clearAt]]);
  assert.notDeepEqual(moving.items,initial.items);
  assert.deepEqual(late,settled);
  assert.equal(combat.deathRemains.length,3);assert.equal(kills.length,2);
  Z.submit=originalSubmit;
  console.log('Stage and road menus; no test projectiles; common contact FX, aim, direct/area/environmental damage, fly kills, HP-based blood selection and clear-only corpse collapse passed.');
})().catch(e=>{console.error(e);process.exit(1);});
