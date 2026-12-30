// Shared floor-fixture reservation: no external packages.
const assert=require('node:assert/strict');
const {test}=require('node:test');
global.window=global;
require('./interactive-prop-assets.js');
require('./prop-ambient-assets.js');
require('./stage-two-glass-assets.js');
require('./interactive-props.js');
for(const asset of Object.values(PropAmbientAssets))asset.image={};
const assets=InteractivePropAssets;
const overlap=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
const place=(kind,x,cy)=>[kind,x,cy+assets[kind].h/2];
function setup(placements){
 let contacts=0,falls=0,kills=0;const zombies=[];
 const props=new InteractiveProps({width:640,height:352,assets,ambient:PropAmbientAssets,explosions:{},
   getZombies:()=>zombies,getVehicles:()=>[],onZombieImpact(){},onExplosion(){},
   onContact(){contacts++},onManholeEnter(){falls++},onManholeComplete(){kills++}});
 props.reset(224,5,{placements});
 return {props,zombies,find:kind=>props.items.find(p=>p.kind===kind),
   get contacts(){return contacts},get falls(){return falls},get kills(){return kills}};
}

test('spawn order cannot cover upper or road manholes; open and closed reservations match',()=>{
 const {props}=setup([
   place('bananaPeel',180,120),place('manhole',180,120),
   place('soccerBall',336,264),place('glassBottle',336,264),place('manhole',336,264),
   place('medkit',180,120)
 ]);
 assert.equal(props.manholeReservations().length,2);
 for(const p of props.items.filter(p=>!p.spec.flush)){
   assert(props.positionAllowed(p,p.x,p.y));assert(!props.manholeOverlap(p));
   const hole=p.spec.soccer||p.spec.bottle?props.items[4]:props.items[1];
   const y=hole.y-hole.height/2+p.height/2;
   assert(!props.positionAllowed(p,hole.x,y));
 }
 const reservations=props.manholeReservations();
 props.items[1].activeFall={};props.items[4].activeFall={};
 assert.deepEqual(props.manholeReservations(),reservations);
 assert(props.colliders().every(p=>!p.prop.spec.flush));
});

test('pushing peel stops at reserved edge while player walks across; direct prop movement cannot tunnel',()=>{
 const s=setup([place('manhole',180,120),place('bananaPeel',120,120),place('glassBottle',240,120)]);
 const {props}=s,peel=s.find('bananaPeel'),hole=s.find('manhole'),bottle=s.find('glassBottle');
 const foot=peel.y-3,actor={x:peel.x-30-16,y:foot-29};
 props.moveBody(actor,120,0,{push:true,time:1000,minY:0,maxY:320});
 assert(peel.x>120&&peel.x<180);
 assert(props.propPlacementBounds(peel).right<=props.visualBounds(hole).left+1e-6);
 assert(!props.manholeOverlap(peel));
 assert.equal(actor.x+16,210,'manhole must not block player');
 assert(!props.moveProp(bottle,-120,0,1001),'large direct push must not tunnel through cover');
 assert.equal(s.contacts,0);
 const walker={x:140-16,y:120-29};
 props.moveBody(walker,80,0,{time:1002,minY:0,maxY:320});
 assert.equal(walker.x+16,220);
});

test('free soccer ball rolls across a cover; it settles outside without extra impact',()=>{
 const s=setup([place('manhole',320,264),place('soccerBall',260,264)]);
 const {props}=s,p=s.find('soccerBall');
 p.vx=150;p.vy=0;
 let crossed=false;
 for(let i=0;i<26;i++){props.updateSoccer(i*50,.05);crossed||=props.manholeOverlap(p);}
 assert(crossed);assert(p.x>346);assert.equal(s.contacts,0);
 Object.assign(p,{x:320,y:264+p.height/2,vx:7.1,vy:0});
 props.updateSoccer(2000,.05);
 assert.equal(p.vx,0);assert.equal(p.vy,0);
 assert(props.positionAllowed(p,p.x,p.y));assert.equal(s.contacts,0);
});

test('launched bottle crosses without durability loss; slow stops and shatters outside the cover',()=>{
 const s=setup([place('manhole',320,264),place('glassBottle',260,264)]);
 const {props}=s,p=s.find('glassBottle');
 Object.assign(p,{vx:150,vy:0,launched:true});
 let crossed=false;
 for(let i=0;i<26;i++){props.updateBottles(i*50,.05);crossed||=props.manholeOverlap(p);}
 assert(crossed);assert(p.x>346);assert.equal(p.impacts,0);assert.equal(s.contacts,0);
 Object.assign(p,{x:320,y:264+p.height/2,vx:13.2,vy:0,launched:true});
 props.updateBottles(2000,.05);
 assert(!p.launched&&p.vx===0);assert(props.positionAllowed(p,p.x,p.y));assert.equal(p.impacts,0);
 // Actual impact while crossing may stop it, but the object and resulting
 // full-size glass patch must be clear of the reserved footprint.
 Object.assign(p,{x:320,y:264+p.height/2,launched:true,impacts:0});
 assert(props.impactBottle(p,3000));assert(!props.manholeOverlap(p));assert.equal(p.impacts,1);
 Object.assign(p,{x:320,y:264+p.height/2,launched:true});
 assert(props.impactBottle(p,3400));assert(p.breaking);assert(!props.manholeOverlap(p));
 props.updateBreaking(3720);const patch=props.glassPatches[0];
 assert.deepEqual([patch.x,patch.y],[p.x,p.y-p.height/2]);
 assert(!props.manholeReservations().some(b=>overlap(b,props.glassPlacementBounds(patch.x,patch.y))));
 props.addGlassPatchAt(320,264,4000);
 const seeded=props.glassPatches.at(-1);
 assert(!props.manholeReservations().some(b=>overlap(b,props.glassPlacementBounds(seeded.x,seeded.y))));
 assert.equal(s.contacts,0);
});

test('carried soccer avoids cover without preventing player movement or generating contact effects',()=>{
 const s=setup([place('manhole',320,264),place('soccerBall',270,264)]);
 const {props}=s,p=s.find('soccerBall');
 const player={x:260-16,y:264-29,facing:'right'};
 props.updateSoccer(1,.016,player);assert.equal(p.carrier,player);
 for(let i=1;i<=55;i++){
   props.moveBody(player,2,0,{push:true,time:i*16+1,minY:0,maxY:320});
   props.updateSoccer(i*16+1,.016,player);
   assert(!props.manholeOverlap(p),'carried or stopped ball must not rest on cover');
 }
 assert(player.x+16>=370);
 assert.equal(s.contacts,0);
});

test('multiple manholes independently swallow zombies; reservation remains on both',()=>{
 const s=setup([place('manhole',180,120),place('manhole',336,264)]);
 const {props,zombies}=s,holes=props.items;
 for(const hole of holes)zombies.push({x:hole.x-16,y:hole.y-hole.height/2-29,hp:4,escaped:false});
 const before=props.manholeReservations();
 props.updateManhole(1000);
 assert.equal(s.falls,2);assert(holes.every(h=>h.activeFall));
 assert(zombies.every(z=>z.manholeFall&&z.escaped));
 assert.deepEqual(props.manholeReservations(),before);
 props.updateManhole(1780);
 assert.equal(s.kills,2);assert(holes.every(h=>!h.activeFall));
 assert.deepEqual(props.manholeReservations(),before);
});
