// World-space prop footprints, pushing and impacts. Visuals are submitted only
// through ObjectRenderer, just like the player, cars and zombies.
(() => {
  'use strict';
  // Original prop pixels are world pixels; one shared camera zoom applies to all assets.
  const SPECS = Object.freeze({
    drum:            { halfWidth: 8,  depth: 10, blast: 64, damage: 10, explosion:'drum', smoke:'drumSmoke' },
    barricadeH:      { halfWidth: 22, depth: 13 },
    barricadeV:      { halfWidth: 10, depth: 46 },
    messyDrumFire:   { halfWidth: 8,  depth: 9, smoke:'trashSmoke', fire:'trashFire', blast:52, damage:1.5, explosion:'burnDrum',
                       burn:{duration:3000,interval:500,damage:.6} },
    trashBagWhite:   { halfWidth: 6,  depth: 6, swarm:true },
    glassBottle:     { halfWidth: 5,  depth: 7, bottle: true, damage: 2 },
    waterBottleBig:  { halfWidth: 5,  depth: 6, waterRadius:49, waterDamage:3, waterKnockback:26, waterFx:'waterSplashBig' },
    soccerBall:      { solid:false, soccer:true },
    bananaPeel:      { halfWidth:5, depth:6, solid:false, slip:true, slipDirection:-1, slipAngle:-Math.PI/2 },
    bananaPeelRight: { halfWidth:5, depth:6, solid:false, slip:true, slipDirection:1, slipAngle:Math.PI/2, assetKind:'bananaPeel' },
    bananaPeelUp:    { halfWidth:5, depth:6, solid:false, slip:true, slipDirection:0, slipVertical:-1, slipAngle:0, assetKind:'bananaPeel' },
    bananaPeelDown:  { halfWidth:5, depth:6, solid:false, slip:true, slipDirection:0, slipVertical:1, slipAngle:Math.PI, assetKind:'bananaPeel' },
    medkit:          { halfWidth: 7,  depth: 7 },
    manhole:         { solid: false, flush: true },
  });
  const solid = p => !p.destroyed && p.spec.solid !== false && !p.launched && !p.breaking;
  const glass = p => !p.destroyed && p.spec.bottle && !p.breaking;
  const BOTTLE_SPIN_MS = 320, FLY_REACH = 72, FLY_ZOMBIE_BITE_GAP = 100, FLY_SWARM_BITE_LIMIT = 20, DOUSE_MS = 6000;
  const BOTTLE_KICK_SPEED=350, BOTTLE_BUMP_MS=200, GLASS_RX=22, GLASS_RY=14, GLASS_HIT_MS=650, GLASS_HOP_MS=420;
  const SOCCER_DAMAGE=2, SOCCER_MIN_HIT_SPEED=35, SOCCER_HIT_COOLDOWN=350, SOCCER_SPEED=420, SOCCER_REACH=10;
  const ACTOR_SIZE=32, PLAYER_ACCESS_GAP=3, ROAD_BLOCK_FEEDBACK_MS=180;
  const SOCCER_PICKUP_GRACE=300, SOCCER_CARRY_SLIDE=260;
  const BANANA_WOBBLE_MS=200, BANANA_SLIDE_MS=1500, BANANA_SLIDE_DISTANCE=80;
  const BANANA_CONTACT_HALF_DEPTH=2; // y contact stays in the central 4 native pixels
  const CARRY_DIRECTIONS=['up','right','down','left'];
  const carryDirection=(dx,dy)=>Math.abs(dy)>=Math.abs(dx)?(dy<0?'up':'down'):(dx<0?'left':'right');
  const BRAIN = {17:[16,8],22:[14,8],35:[13,8],55:[19,7],56:[19,8]};
  const overlap = (a,b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const clamp = (n,a,b) => Math.max(a,Math.min(b,n));
  const feet = (actor,x=actor.x,y=actor.y) => ({left:x+10,right:x+22,top:y+25,bottom:y+33});
  // Rotate the source PNG's opaque pixels by the same exact quarter turn
  // as the rendered peel, then collapse each row into contiguous runs.
  function bananaGroundRuns(asset,angle){
    const {w,h,contactRows}=asset,turn=((Math.round(angle/(Math.PI/2))%4)+4)%4;
    const width=turn%2?h:w,height=turn%2?w:h,rows=new Array(height).fill(0);
    for(let sy=0;sy<h;sy++)for(let sx=0;sx<w;sx++){
      if(!(contactRows[sy]&(1<<sx)))continue;
      const [x,y]=turn===0?[sx,sy]:turn===1?[h-1-sy,sx]:turn===2?[w-1-sx,h-1-sy]:[sy,w-1-sx];
      rows[y]|=1<<x;
    }
    const runs=[];
    for(let y=0;y<rows.length;y++)for(let x=0;x<width;){
      if(!(rows[y]&(1<<x))){x++;continue;}
      const left=x++;
      while(x<width&&(rows[y]&(1<<x)))x++;
      runs.push([y,left,x]);
    }
    return runs;
  }
  class InteractiveProps {
    constructor({width,height,assets,explosions,ambient={},getZombies,getSurvivors=()=>[],getVehicles=()=>[],onZombieImpact,onExplosion,onBottleHit=()=>{},onBottleBreak=()=>{},onWaterBurst=()=>{},onFlyHit=()=>{},onSwarm=()=>{},onBurnTick=()=>{},onManholeEnter=()=>{},onManholeSwallow=()=>{},onManholeComplete=()=>{},onMedkit=()=>false,onContact=()=>{},onSoccerHit=()=>{},canControlSoccer=()=>true,onSoccerKick=()=>{},onGlassStep=()=>{},onGlassContact=()=>{},onPlayerImpact=()=>{},onPlayerGlassStep=()=>{},onPlayerFlyHit=()=>{},onSurvivorGlassStep=()=>{},onSurvivorImpact=()=>{},onSurvivorFlyHit=()=>{}}) {
      Object.assign(this,{width,height,assets,explosions,ambient,getZombies,getSurvivors,getVehicles,onZombieImpact,onExplosion,onBottleHit,onBottleBreak,onWaterBurst,onFlyHit,onSwarm,onBurnTick,onManholeEnter,onManholeSwallow,onManholeComplete,onMedkit,onContact,onSoccerHit,canControlSoccer,onSoccerKick,onGlassStep,onGlassContact,onPlayerImpact,onPlayerGlassStep,onPlayerFlyHit,onSurvivorGlassStep,onSurvivorImpact,onSurvivorFlyHit});
      this.items=[];this.flies=[];this.flyZombieNextHit=new WeakMap();this.flyFrames=null;this.burning=new Set();this.puffs=[];
    }
    reset(roadTop,roadRows=5,{stageOne=false,stageTwo=false,placements:customPlacements=null}={}) {
      this.stageOne=stageOne;this.stageTwo=stageTwo;
      this.glassPatches=[];this.glassVariants=[];
      // The final 16px curb tile belongs to the exclusion zone as well.
      this.propBoundary=roadTop-16;
      // Keep the requested props on the upper sidewalk in both road layouts.
      this.flies=[];this.flyZombieNextHit=new WeakMap();this.burning=new Set();this.puffs=[];
      // Separated, jittered lanes, native sprite size and randomized angles.
      const placements=customPlacements??(stageTwo?Array.from({length:10},(_,i)=>[
        'glassBottle',this.width/2+(i-4.5)*39+(Math.random()-.5)*18,
        roadTop+roadRows*8-26+Math.random()*61
      ]):stageOne?[
        ['soccerBall',this.width/2,roadTop+roadRows*8+this.assets.soccerBall.h/2]
      ]:[
        ['drum',196,roadTop-45],
        ['barricadeH',300,roadTop-20],['barricadeV',416,roadTop-21],
        ['messyDrumFire',112,roadTop-78],['trashBagWhite',160,roadTop-25],
        ['waterBottleBig',496,roadTop-31],
        ['medkit',544,roadTop-28],['glassBottle',608,roadTop-29],['bananaPeel',576,roadTop-18],
        ['soccerBall',248,roadTop-35],
        // The only roadway fixture is centered on the middle tile.
        ['manhole',336,roadTop+(Math.floor(roadRows/2)+.5)*16+this.assets.manhole.h/2]
      ]);
      this.items=placements.map(([kind,x,y,angle],i)=>{
        const source=SPECS[kind],asset=this.assets[source.assetKind??kind];
        const spec=source;
        const p={id:'prop-'+i,kind,x,y,vx:0,vy:0,destroyed:false,asset,spec,
          width:asset.w,height:asset.h,angle:source.slipAngle??angle??(stageTwo?Math.random()*Math.PI*2:0),launched:false,activeFall:null,readyAt:0,hitTimes:new WeakMap(),impacts:0};
        if(spec.slip)p.bananaGroundRuns=bananaGroundRuns(asset,spec.slipAngle);
        this.clampProp(p);
        return p;
      });
      // All stationary fixtures exist before resolving initial prop placement;
      // placement order must not let an object cover a later manhole.
      for(const p of this.items)this.settlePropOutsideManholes(p);
    }
    footprint(p,x=p.x,y=p.y) {
      return {left:x-p.spec.halfWidth,right:x+p.spec.halfWidth,top:y-p.spec.depth,bottom:y+1};
    }
    // One shared rendered bounding box for spawn, ball hits and screen edges.
    visualBounds(p,x=p.x,y=p.y) {
      return {left:x-p.width/2,right:x+p.width/2,top:y-p.height,bottom:y};
    }
    // Ordinary props cannot enter the curb or roadway. The manhole is a
    // stationary road fixture; soccer, bottles and banana peels may cross.
    propAllowed(p,y,rotating=false){
      if(p.spec.flush||p.spec.soccer||p.spec.bottle||p.spec.slip)return true;
      const extent=rotating?Math.hypot(p.width,p.height)/2-p.height/2:0;
      return y+1+extent<=this.propBoundary;
    }
    // Keep the entire player movement range. Derive a prop's reachable limits
    // from the actual player foot rectangle, plus a small approach gap.
    playerLimits(){
      return {minX:0,maxX:this.width-ACTOR_SIZE,minY:0,maxY:this.height-ACTOR_SIZE};
    }
    travelBounds(p){
      if(p.spec.flush)return null; // stationary manhole
      const limits=this.playerLimits(),nw=feet({x:limits.minX,y:limits.minY}),se=feet({x:limits.maxX,y:limits.maxY});
      const left=nw.right+PLAYER_ACCESS_GAP,right=se.left-PLAYER_ACCESS_GAP;
      const top=nw.bottom+PLAYER_ACCESS_GAP,bottom=se.top-PLAYER_ACCESS_GAP;
      if(p.spec.soccer){
        const r=this.soccerRadius(p);
        // y is the sprite's bottom anchor, not the ball centre.
        return {minX:left+r,maxX:right-r,minY:top+r+p.height/2,maxY:bottom-r+p.height/2};
      }
      const radius=p.spec.bottle?Math.hypot(p.width,p.height)/2:0;
      const half=Math.max(p.width/2,p.spec.halfWidth||0,radius);
      const overhang=Math.max(0,radius-p.height/2);
      return {
        minX:left+half,maxX:right-half,
        minY:Math.max(p.height+overhang,top+p.spec.depth),
        maxY:Math.min(bottom-Math.max(1,overhang),(p.spec.bottle||p.spec.slip)?Infinity:this.propBoundary-1-overhang)
      };
    }
    // Covers are floor fixtures, not actor/car/projectile colliders. Reserve
    // their entire visual footprint whether closed or open, at any map location.
    manholeReservations(){
      return this.items.filter(p=>p.spec.flush&&!p.destroyed).map(p=>this.visualBounds(p));
    }
    propPlacementBounds(p,x=p.x,y=p.y){
      if(p.spec.bottle){
        const r=Math.hypot(p.width,p.height)/2,cy=y-p.height/2;
        return {left:x-r,right:x+r,top:cy-r,bottom:cy+r};
      }
      return this.visualBounds(p,x,y);
    }
    manholeOverlap(p,x=p.x,y=p.y){
      return !p.spec.flush&&this.manholeReservations().some(box=>overlap(box,this.propPlacementBounds(p,x,y)));
    }
    positionAllowed(p,x,y,{moving=false}={}){
      const b=this.travelBounds(p),epsilon=1e-7;
      if(b&&(x<b.minX-epsilon||x>b.maxX+epsilon||y<b.minY-epsilon||y>b.maxY+epsilon))return false;
      return moving||!this.manholeOverlap(p,x,y);
    }
    // Candidate anchors are the starting point and expanded obstacle edges.
    // Searching their Cartesian product finds the closest legal free position,
    // including between several adjacent covers and near world boundaries.
    closestUncoveredAnchor(x,y,boxAt,bounds,reserved,other=[]){
      const box=boxAt(x,y);
      if(!reserved.some(b=>overlap(b,box)))return {x,y};
      const obstacles=[...reserved,...other],gap=.01;
      const xs=new Set([clamp(x,bounds.minX,bounds.maxX),bounds.minX,bounds.maxX]);
      const ys=new Set([clamp(y,bounds.minY,bounds.maxY),bounds.minY,bounds.maxY]);
      for(const b of obstacles){
        xs.add(clamp(b.left-(box.right-x)-gap,bounds.minX,bounds.maxX));
        xs.add(clamp(b.right-(box.left-x)+gap,bounds.minX,bounds.maxX));
        ys.add(clamp(b.top-(box.bottom-y)-gap,bounds.minY,bounds.maxY));
        ys.add(clamp(b.bottom-(box.top-y)+gap,bounds.minY,bounds.maxY));
      }
      let best=null,distance=Infinity;
      for(const nx of xs)for(const ny of ys){
        const d=(nx-x)**2+(ny-y)**2;
        if(d>=distance)continue;
        if(obstacles.some(b=>overlap(b,boxAt(nx,ny))))continue;
        best={x:nx,y:ny};distance=d;
      }
      return best;
    }
    glassPlacementBounds(x,y){
      const w=this.ambient.glassGround?.w||48,h=this.ambient.glassGround?.h||32;
      return {left:x-w/2,right:x+w/2,top:y-h/2,bottom:y+h/2};
    }
    settlePropOutsideManholes(p,shattering=false){
      if(p.spec.flush||p.destroyed)return false;
      const reserved=this.manholeReservations();
      if(!reserved.length)return false;
      // At the second bottle impact, reserve enough space for the eventual
      // glass patch too, so the shatter and hazard use the same centre.
      const boxAt=shattering?
        (x,y)=>this.glassPlacementBounds(x,y-p.height/2):
        (x,y)=>this.propPlacementBounds(p,x,y);
      if(!reserved.some(b=>overlap(b,boxAt(p.x,p.y))))return false;
      const others=this.items.filter(o=>o!==p&&!o.spec.flush&&!o.destroyed&&!o.launched)
        .map(o=>this.propPlacementBounds(o));
      const place=this.closestUncoveredAnchor(p.x,p.y,boxAt,this.travelBounds(p),reserved,others);
      if(!place)throw new Error('No legal placement outside manholes for '+p.kind);
      p.x=place.x;p.y=place.y;
      return true;
    }
    clampProp(p){
      const b=this.travelBounds(p);
      if(!b)return;
      p.x=clamp(p.x,b.minX,b.maxX);p.y=clamp(p.y,b.minY,b.maxY);
    }
    collectMedkit(box,time){
      for(const p of this.items){
        if(p.kind==='medkit'&&!p.destroyed&&overlap(box,this.footprint(p))&&this.onMedkit(p,time)){
          p.destroyed=true;
        }
      }
    }
    // Substeps may re-resolve the same pair. One event per distinct contact,
    // per target; a moving car gets the existing short separation grace.
    emitContact(p,target,x,y,time,kind,grace=0){
      p.contactFxTimes??=new Map();
      const last=p.contactFxTimes.get(target)??-Infinity;
      if(time===last||time-last<grace)return false;
      if(p.contactFxTimes.size>=64)p.contactFxTimes.delete(p.contactFxTimes.keys().next().value);
      p.contactFxTimes.set(target,time);
      this.onContact(x,y,time,kind);
      return true;
    }
    soccerCenter(p){return {x:p.x,y:p.y-p.height/2};}
    soccerRadius(p){return Math.max(p.width,p.height)/2;}
    squashSoccer(p,dx,dy,time){
      p.squashAt=time;p.squashAngle=Math.atan2(dy,dx)-Math.PI/2;
    }
    kickSoccer(p,dx,dy,time){
      const length=Math.hypot(dx,dy);
      if(!p?.spec.soccer||!this.canControlSoccer(p)||!length||time<(p.nextKick||0))return false;
      const nx=dx/length,ny=dy/length;
      p.vx=nx*SOCCER_SPEED;p.vy=ny*SOCCER_SPEED;p.nextKick=time+280;
      p.playerContactAfter=time+SOCCER_PICKUP_GRACE;
      p.carrier=null;p.pickupAfter=time+SOCCER_PICKUP_GRACE;
      p.kickHits=new Set();
      this.squashSoccer(p,nx,ny,time);
      this.onSoccerKick(p,time,nx,ny);return true;
    }
    soccerBalls(){return this.items.filter(o=>o.spec.soccer&&!o.destroyed);}
    soccerBall(){return this.soccerBalls()[0]||null;}
    carriedSoccer(player){return this.soccerBalls().find(p=>p.carrier===player)||null;}
    kickDistance(p,player){
      const box=feet(player),c=this.soccerCenter(p);
      return Math.hypot(c.x-clamp(c.x,box.left,box.right),c.y-clamp(c.y,box.top,box.bottom));
    }
    nearSoccer(player,time=Infinity){
      const held=this.carriedSoccer(player);
      if(held&&this.canControlSoccer(held))return held;
      const candidates=this.soccerBalls().filter(p=>!p.carrier&&this.canControlSoccer(p))
        .map(p=>({p,d:this.kickDistance(p,player)}))
        .filter(o=>o.d<=this.soccerRadius(o.p)+SOCCER_REACH)
        .sort((a,b)=>a.d-b.d);
      return candidates.find(o=>time>=(o.p.nextKick||0))?.p||candidates[0]?.p||null;
    }
    nearBottle(player,time=Infinity){
      return this.items.filter(p=>glass(p)&&time>=(p.impactAfter??-Infinity)&&time>=(p.nextKick??-Infinity))
        .map(p=>({p,d:this.kickDistance(p,player)}))
        .filter(o=>o.d<=Math.hypot(o.p.width,o.p.height)/2+SOCCER_REACH)
        .sort((a,b)=>a.d-b.d)[0]?.p||null;
    }
    nearKickable(player,time){
      const soccer=this.nearSoccer(player,time);
      // A held ball always owns the kick. Otherwise choose the nearest ready
      // prop; preserve the soccer cooldown attempt if it is the only target.
      if(soccer?.carrier===player)return soccer;
      const bottle=this.nearBottle(player,time);
      if(!bottle)return soccer;
      if(!soccer||time<(soccer.nextKick||0))return bottle;
      return this.kickDistance(soccer,player)<=this.kickDistance(bottle,player)?soccer:bottle;
    }
    canKick(player,time){
      const p=this.nearKickable(player,time);
      return !!p&&time>=(p.nextKick||0);
    }
    kickBottle(p,dx,dy,time){
      const length=Math.hypot(dx,dy);
      if(!glass(p)||!length||time<(p.impactAfter??-Infinity)||time<(p.nextKick??-Infinity))return false;
      const nx=dx/length,ny=dy/length;
      p.launched=true;p.vx=nx*BOTTLE_KICK_SPEED;p.vy=ny*BOTTLE_KICK_SPEED;
      p.nextKick=time+280;p.bump=null;
      p.playerContactAfter=time+SOCCER_PICKUP_GRACE;
      this.onSoccerKick(p,time,nx,ny);
      return true;
    }
    kickToward(p,player,aim,time){
      if(!p)return false;
      const c=this.soccerCenter(p),facing={up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]};
      let [dx,dy]=aim?[aim.x-c.x,aim.y-c.y]:(facing[player.facing]||[0,-1]);
      if(Math.hypot(dx,dy)<1)[dx,dy]=[c.x-player.x-16,c.y-player.y-29];
      return p.spec.soccer?this.kickSoccer(p,dx,dy,time):this.kickBottle(p,dx,dy,time);
    }
    kickNearPlayer(player,aim,time){return this.kickToward(this.nearSoccer(player,time),player,aim,time);}
    kickNearBottle(player,aim,time){return this.kickToward(this.nearBottle(player,time),player,aim,time);}
    // Actual foot contact grants possession until an intentional kick or a physical obstruction.
    soccerFootTouches(p,box,x=this.soccerCenter(p).x,y=this.soccerCenter(p).y){
      const gap=Math.hypot(x-clamp(x,box.left,box.right),y-clamp(y,box.top,box.bottom));
      return gap<=this.soccerRadius(p)+.25;
    }
    captureSoccer(p,player,time,x=this.soccerCenter(p).x,y=this.soccerCenter(p).y){
      // Permission belongs to the current mission; every capture path shares it.
      // Free ball movement, damage, rebounds and the last launch remain unchanged.
      if(!player||this.carriedSoccer(player)||!this.canControlSoccer(p)||p.carrier||time<(p.pickupAfter||0)||Math.hypot(p.vx,p.vy)>=SOCCER_MIN_HIT_SPEED||this.manholeOverlap(p,x,y+p.height/2))return false;
      p.carrier=player;p.vx=p.vy=0;p.kickHits=null;
      const ox=x-player.x-16,oy=y-player.y-29;
      p.carryDirection=CARRY_DIRECTIONS.includes(player.facing)?player.facing:carryDirection(ox,oy);
      p.carryOffsetX=ox;p.carryOffsetY=oy;
      p.x=x;p.y=y+p.height/2;
      return true;
    }
    releaseCarriedSoccer(p,time){
      p.carrier=null;p.pickupAfter=time+SOCCER_PICKUP_GRACE;p.kickHits=null;
      p.vx=p.vy=0;
      this.settlePropOutsideManholes(p);
    }
    followCarriedSoccer(p,dt,time){
      const player=p.carrier,box=feet(player),fx=player.x+16,fy=player.y+29;
      const r=this.soccerRadius(p),b=this.travelBounds(p);
      const minY=b.minY-p.height/2,maxY=b.maxY-p.height/2;
      const clearance=r+.6;
      const reserved=this.manholeReservations();
      const blockers=this.items.filter(o=>o!==p&&(solid(o)||glass(o))).map(o=>this.footprint(o)).concat(reserved);
      // A carried ball may not stop over a cover; the player is still free
      // to cross, with the existing silent drop if a reachable offset fails.
      const blocked=(x,y)=>blockers.some(b=>this.soccerContact(x,y,r,b))||
        reserved.some(b=>overlap(b,this.propPlacementBounds(p,x,y+p.height/2)));
      const old=this.soccerCenter(p);
      p.carryPreviousCenter=old;
      // The front/side ball center overlaps the lower body in this top-down
      // projection, instead of sitting a full ball diameter below the shoes.
      // Up-facing dribble remains slightly ahead and behind the player's sprite.
      const lowerBodyY=-5,frontY=-2; // down is 3px lower; sides unchanged
      const offsets={up:[0,-4-clearance],right:[6+clearance,lowerBodyY],
        down:[0,frontY],left:[-6-clearance,lowerBodyY]};
      const targetFor=dir=>{
        const [dx,dy]=offsets[dir];
        const x=clamp(fx+dx,b.minX,b.maxX),y=clamp(fy+dy,minY,maxY);
        if(blocked(x,y))return null;
        const gap=Math.hypot(x-clamp(x,box.left,box.right),y-clamp(y,box.top,box.bottom));
        // The held front ball deliberately overlaps the projected shoe/body.
        // It is non-colliding only while owned, and stays inside travel bounds.
        if(dir==='down')return gap<=r+SOCCER_REACH&&y>=fy-10?{x:x-fx,y:y-fy}:null;
        const forward=dir==='up'?fy-y:dir==='left'?fx-x:x-fx;
        return gap>=clearance-1e-6&&gap<=r+SOCCER_REACH&&forward>2?{x:x-fx,y:y-fy}:null;
      };
      const index=CARRY_DIRECTIONS.indexOf(p.carryDirection);
      const direction=CARRY_DIRECTIONS[index<0?2:index];
      const sideA=CARRY_DIRECTIONS[(CARRY_DIRECTIONS.indexOf(direction)+1)%4];
      const sideB=CARRY_DIRECTIONS[(CARRY_DIRECTIONS.indexOf(direction)+3)%4];
      const opposite=CARRY_DIRECTIONS[(CARRY_DIRECTIONS.indexOf(direction)+2)%4];
      const oldX=p.carryOffsetX,oldY=p.carryOffsetY;
      // Keep the intended front at normal positions. At the screen edge only,
      // use the nearest legal lateral target instead of sending the ball off-map.
      const sides=[targetFor(sideA),targetFor(sideB)].filter(Boolean)
        .sort((a,b)=>Math.hypot(a.x-oldX,a.y-oldY)-Math.hypot(b.x-oldX,b.y-oldY));
      const target=targetFor(direction)||sides[0]||targetFor(opposite);
      if(!target&&!blockers.length)return;
      // A very short straight foot-to-foot transfer, not an angular sweep.
      // The controlled ball can brush the shoe on reversal; it never collides
      // with the actor or harms enemies while held.
      let x=old.x,y=old.y;
      if(target){
        const vx=target.x-oldX,vy=target.y-oldY,distance=Math.hypot(vx,vy);
        const t=distance>0?Math.min(1,SOCCER_CARRY_SLIDE*dt/distance):1;
        x=clamp(fx+oldX+vx*t,b.minX,b.maxX);
        y=clamp(fy+oldY+vy*t,minY,maxY);
      }
      if(blockers.length){
        // Mixed scenes: a pushed solid prop may move into the old center.
        // Separate silently, then sweep the desired dribble movement so it
        // cannot tunnel through the object. No damage from carrying.
        let sx=old.x,sy=old.y;
        for(let i=0;i<blockers.length*2;i++){
          const hit=blockers.map(o=>this.soccerContact(sx,sy,r,o)).find(Boolean);
          if(!hit)break;
          sx=clamp(sx+hit.nx*(hit.depth+.01),b.minX,b.maxX);
          sy=clamp(sy+hit.ny*(hit.depth+.01),minY,maxY);
        }
        const mx=x-sx,my=y-sy,steps=Math.max(1,Math.ceil(Math.hypot(mx,my)/1.5));
        x=sx;y=sy;
        for(let i=1;i<=steps;i++){
          const nx=sx+mx*i/steps,ny=sy+my*i/steps;
          if(blocked(nx,ny))break;
          x=nx;y=ny;
        }
      }
      const dx=x-old.x,dy=y-old.y;
      p.x=x;p.y=y+p.height/2;
      p.carryOffsetX=x-fx;p.carryOffsetY=y-fy;
      const roll=Math.abs(dx)>=Math.abs(dy)?Math.sign(dx):Math.sign(dy);
      p.angle=(p.angle+Math.hypot(dx,dy)/r*roll)%(Math.PI*2);
      p.vx=p.vy=0;
      const gap=Math.hypot(x-clamp(x,box.left,box.right),y-clamp(y,box.top,box.bottom));
      if(blockers.length&&(blocked(x,y)||gap>r+SOCCER_REACH))this.releaseCarriedSoccer(p,time);
    }
    // Resolve circle vs. rectangle and obtain the outward surface normal.
    soccerContact(x,y,r,box){
      const qx=clamp(x,box.left,box.right),qy=clamp(y,box.top,box.bottom);
      const dx=x-qx,dy=y-qy,d=Math.hypot(dx,dy);
      if(d>=r)return null;
      if(d>1e-7)return {nx:dx/d,ny:dy/d,depth:r-d};
      const sides=[[x-box.left,-1,0],[box.right-x,1,0],[y-box.top,0,-1],[box.bottom-y,0,1]];
      sides.sort((a,b)=>a[0]-b[0]);
      return {nx:sides[0][1],ny:sides[0][2],depth:r+sides[0][0]};
    }
    reflectSoccer(p,hit,vx,vy,restitution,time){
      const relative=(p.vx-vx)*hit.nx+(p.vy-vy)*hit.ny;
      if(relative>=0)return false;
      if(-relative>45)this.squashSoccer(p,hit.nx,hit.ny,time);
      p.vx-=(1+restitution)*relative*hit.nx;p.vy-=(1+restitution)*relative*hit.ny;
      return true;
    }
    // The carried position is updated before mission checks just as in Stage 1.
    // After traffic moves, sweep car and ball together once; a car can knock
    // the ball free without spawning a second soccer/contact event.
    updateCarriedSoccerTraffic(time,dt){
      const p=this.soccerBalls().find(ball=>ball.carrier);
      if(!p?.carrier||dt<=0)return;
      const c=this.soccerCenter(p),prev=p.carryPreviousCenter||c,r=this.soccerRadius(p);
      const vehicles=this.getVehicles(time);
      if(!vehicles.length){p.carryPreviousCenter=c;return;}
      const dx=c.x-prev.x,dy=c.y-prev.y;
      const steps=Math.max(1,Math.ceil(Math.max(Math.hypot(dx,dy),...vehicles.map(v=>Math.abs(v.dx||0)))/1.5));
      for(let i=0;i<=steps;i++){
        const t=i/steps,x=prev.x+dx*t,y=prev.y+dy*t;
        for(const v of vehicles){
          const carDx=v.dx||0,offset=carDx*(t-1);
          const hit=this.soccerContact(x,y,r,{...v,left:v.left+offset,right:v.right+offset});
          if(!hit)continue;
          this.releaseCarriedSoccer(p,time);
          p.vx=dx/dt;p.vy=dy/dt;
          const bounced=this.reflectSoccer(p,hit,carDx/dt,0,.78,time);
          // Do not continue as a walking attack if an overlapping car is
          // already separating; only a physical rebound releases momentum.
          if(!bounced)p.vx=p.vy=0;
          p.x=x+hit.nx*(hit.depth+.01);p.y=y+hit.ny*(hit.depth+.01)+p.height/2;
          // Move out of any remaining overlap at the car's final position.
          if(this.soccerContact(p.x,p.y-p.height/2,r,v)){
            if(hit.nx<0)p.x=v.left-r-.01;
            else if(hit.nx>0)p.x=v.right+r+.01;
            else if(hit.ny<0)p.y=v.top-r-.01+p.height/2;
            else p.y=v.bottom+r+.01+p.height/2;
          }
          this.clampProp(p);
          const len=Math.hypot(p.vx,p.vy);
          if(len>480){p.vx*=480/len;p.vy*=480/len;}
          if(bounced)this.emitContact(p,v.id??v,x-hit.nx*r,y-hit.ny*r,time,'car',140);
          return;
        }
      }
      p.carryPreviousCenter=c;
    }
    // Resolve two equal-mass soccer balls. The normal points from a to b,
    // so only approaching velocities exchange momentum; mere overlaps
    // (including quiet dribbling) are separated without damage or FX.
    resolveSoccerPair(a,b,time){
      const ac=this.soccerCenter(a),bc=this.soccerCenter(b);
      const ra=this.soccerRadius(a),rb=this.soccerRadius(b),reach=ra+rb;
      const dx=bc.x-ac.x,dy=bc.y-ac.y,d=Math.hypot(dx,dy);
      if(d>=reach)return false;
      const rvx=a.vx-b.vx,rvy=a.vy-b.vy,rv=Math.hypot(rvx,rvy);
      const nx=d>1e-7?dx/d:rv>1e-7?rvx/rv:1;
      const ny=d>1e-7?dy/d:rv>1e-7?rvy/rv:0;
      const closing=rvx*nx+rvy*ny;
      if(closing>0){
        // An actual fast impact can knock a dribbled ball loose, just as
        // traffic can. A walking overlap alone never starts an attack.
        if(closing>=SOCCER_MIN_HIT_SPEED){
          for(const p of [a,b])if(p.carrier){
            this.releaseCarriedSoccer(p,time);
            p.playerContactAfter=time+SOCCER_PICKUP_GRACE;
          }
        }
        const invA=a.carrier?0:1,invB=b.carrier?0:1;
        if(invA+invB){
          const impulse=(1+.82)*closing/(invA+invB);
          a.vx-=impulse*nx*invA;a.vy-=impulse*ny*invA;
          b.vx+=impulse*nx*invB;b.vy+=impulse*ny*invB;
          for(const p of [a,b]){
            const speed=Math.hypot(p.vx,p.vy);
            if(speed>480){p.vx*=480/speed;p.vy*=480/speed;}
          }
          if(closing>45){this.squashSoccer(a,-nx,-ny,time);this.squashSoccer(b,nx,ny,time);}
          if(closing>=7)this.emitContact(a,b,ac.x+nx*ra,ac.y+ny*ra,time,'soccer');
        }
      }
      // Prefer preserving possession for slow pushes. Clamp each ball, then
      // assign any remaining overlap to the ball that still has room.
      const shift=(p,sign,amount)=>{
        p.x+=sign*nx*amount;p.y+=sign*ny*amount;this.clampProp(p);
        if(p.carrier){
          p.carryOffsetX=p.x-p.carrier.x-16;
          p.carryOffsetY=p.y-p.height/2-p.carrier.y-29;
        }
      };
      const correction=reach-d+.01;
      const share=a.carrier?0:b.carrier?1:.5;
      shift(a,-1,correction*share);shift(b,1,correction*(1-share));
      const remaining=()=>Math.max(0,reach+.01-((b.x-a.x)*nx+(b.y-b.height/2-a.y+a.height/2)*ny));
      if(a.carrier){shift(b,1,remaining());shift(a,-1,remaining());}
      else{shift(a,-1,remaining());shift(b,1,remaining());}
      return true;
    }
    updateSoccer(time,dt,player=null,{only=null,except=null}={}){
      if(dt<=0)return;
      const balls=this.soccerBalls(),active=balls.filter(p=>(!only||p===only)&&p!==except);
      if(only||balls.length<2){
        for(const p of active)this.updateSoccerBall(p,time,dt,player);
        return;
      }
      // Integrate every free ball on the same small time slice before
      // solving pairs. Sequential full-frame movement would miss crossing
      // balls or make the impact depend on their order in the item array.
      const vehicles=this.getVehicles(time);
      const steps=Math.max(1,Math.ceil(Math.max(480*dt,...balls.map(p=>Math.hypot(p.vx,p.vy)*dt),...vehicles.map(v=>Math.abs(v.dx||0)))/1.5));
      const step=dt/steps;
      for(let i=0;i<steps;i++){
        const frame={vehicles,dt,progress:(i+1)/steps};
        for(const p of balls)if(p!==except||!p.carrier)this.updateSoccerBall(p,time,step,player,frame);
        // A few symmetric passes also settle short three/four-ball chains.
        // Each unordered pair owns one contact event per update.
        for(let pass=0;pass<4;pass++){
          let overlap=false;
          for(let j=0;j<balls.length;j++)for(let k=j+1;k<balls.length;k++)
            if(this.resolveSoccerPair(balls[j],balls[k],time))overlap=true;
          if(!overlap)break;
        }
      }
    }
    updateSoccerBall(p,time,dt,player,frame=null){
      if(p.carrier){this.followCarriedSoccer(p,dt,time);return;}
      if(player&&this.soccerFootTouches(p,feet(player))&&this.captureSoccer(p,player,time)){
        this.followCarriedSoccer(p,dt,time);return;
      }
      const r=this.soccerRadius(p),c=this.soccerCenter(p),b=this.travelBounds(p);
      const minY=b.minY-p.height/2,maxY=b.maxY-p.height/2;
      let x=c.x,y=c.y;
      const vehicles=frame?.vehicles??this.getVehicles(time),speed=Math.hypot(p.vx,p.vy);
      const steps=frame?1:Math.max(1,Math.ceil(Math.max(480*dt,speed*dt,...vehicles.map(v=>Math.abs(v.dx||0)))/1.5));
      const step=dt/steps;
      const fixed=this.items.filter(o=>o!==p&&(solid(o)||glass(o))).map(o=>({o,box:this.footprint(o)}));
      // The ground-level ball hits the lower body; interpolate the zombie's
      // previous/current feet so a crossing or knocked-back target is hittable.
      const enemies=this.getZombies().filter(z=>z.hp>0&&!z.escaped&&!z.manholeFall).map(z=>{
        const previous=z.previousFoot||{x:z.x+16,y:z.y+29};
        return {z,dx:z.x+16-previous.x,dy:z.y+29-previous.y};
      });
      const bounce=(hit,vx=0,vy=0,restitution=.65)=>{
        x+=hit.nx*(hit.depth+.01);y+=hit.ny*(hit.depth+.01);
        return this.reflectSoccer(p,hit,vx,vy,restitution,time);
      };
      for(let i=0;i<steps;i++){
        const oldX=x,oldY=y;
        x+=p.vx*step;y+=p.vy*step;
        if(player&&this.soccerFootTouches(p,feet(player),x,y)&&this.captureSoccer(p,player,time,x,y)){
          this.followCarriedSoccer(p,dt,time);return;
        }
        // A released fast ball is a genuine collision, not an auto-pickup.
        // The brief kick grace prevents the player's own launch from hitting them.
        if(player&&time>=(p.playerContactAfter??-Infinity)){
          const incoming=Math.hypot(p.vx,p.vy);
          const hit=incoming>=SOCCER_MIN_HIT_SPEED&&this.soccerContact(x,y,r,
            {left:player.x+7,right:player.x+25,top:player.y+20,bottom:player.y+33});
          if(hit){
            const vx=p.vx,vy=p.vy;
            if(bounce(hit,0,0,.5)&&time-(p.hitTimes.get(player)??-Infinity)>=SOCCER_HIT_COOLDOWN){
              p.hitTimes.set(player,time);this.onPlayerImpact(vx/incoming,vy/incoming,time,x-hit.nx*r,y-hit.ny*r);
            }
          }
        }
        for(const {o,box} of fixed){
          if(!solid(o)&&!glass(o))continue;
          const hit=this.soccerContact(x,y,r,box),incoming=Math.hypot(p.vx,p.vy);
          if(hit&&bounce(hit)){
            if(incoming>=7)this.emitContact(p,o,x-hit.nx*r,y-hit.ny*r,time,'prop');
            if(incoming>=SOCCER_MIN_HIT_SPEED)this.hit(o,time);
          }
        }
        for(const {z,dx,dy} of enemies){
          if(z.hp<=0||z.escaped||z.manholeFall||(z.jumpHeight||0)>3)continue;
          const incoming=Math.hypot(p.vx,p.vy);
          if(incoming<7)continue; // a resting ball cannot hurt or shove zombies
          const offset=(frame?.progress??(i+1)/steps)-1, zx=z.x+dx*offset,zy=z.y+dy*offset;
          // At the bottom strip the attacker's feet are beyond ball travel;
          // accept the visible lower torso so the final enemy remains hittable.
          const top=Math.min(zy+20,this.height-19);
          const hit=this.soccerContact(x,y,r,{left:zx+7,right:zx+25,top,bottom:zy+33});
          if(!hit)continue;
          const vx=p.vx,vy=p.vy;
          const bounced=bounce(hit,0,0,1);
          if(bounced){p.vx*=.5;p.vy*=.5;}
          if(bounced&&incoming>=SOCCER_MIN_HIT_SPEED&&
             time-(p.hitTimes.get(z)??-Infinity)>=SOCCER_HIT_COOLDOWN){
            p.hitTimes.set(z,time);
            const ricochet=!!(p.kickHits?.size&&!p.kickHits.has(z));
            if(p.kickHits)p.kickHits.add(z);
            this.onSoccerHit(z,p,SOCCER_DAMAGE,vx/incoming,vy/incoming,time,x-hit.nx*r,y-hit.ny*r,ricochet);
          }
        }
        // Interpolate each moving car's prior -> current box, so even a
        // stationary ball is struck by a car and cannot tunnel through it.
        for(const v of vehicles){
          const dx=(v.dx||0),offset=dx*((frame?.progress??(i+1)/steps)-1);
          const hit=this.soccerContact(x,y,r,{...v,left:v.left+offset,right:v.right+offset});
          if(hit&&bounce(hit,dx/(frame?.dt??dt),0,.78))this.emitContact(p,v.id??v,x-hit.nx*r,y-hit.ny*r,time,'car',140);
        }
        // Rebound before the player loses the lane needed to walk behind
        // the ball, including when a vehicle deflects it into a corner.
        let wallImpact=false,wallX=0,wallY=0;
        if(x<b.minX){x=b.minX;if(p.vx<0){if(Math.abs(p.vx)>45)this.squashSoccer(p,1,0,time);wallImpact=true;wallX=-r;p.vx=-p.vx*.66;}}
        if(x>b.maxX){x=b.maxX;if(p.vx>0){if(Math.abs(p.vx)>45)this.squashSoccer(p,1,0,time);wallImpact=true;wallX=r;p.vx=-p.vx*.66;}}
        if(y<minY){y=minY;if(p.vy<0){if(Math.abs(p.vy)>45)this.squashSoccer(p,0,1,time);wallImpact=true;wallY=-r;p.vy=-p.vy*.66;}}
        if(y>maxY){y=maxY;if(p.vy>0){if(Math.abs(p.vy)>45)this.squashSoccer(p,0,1,time);wallImpact=true;wallY=r;p.vy=-p.vy*.66;}}
        if(wallImpact)this.emitContact(p,'wall',x+wallX,y+wallY,time,'wall');
        const maxSpeed=480,len=Math.hypot(p.vx,p.vy);
        if(len>maxSpeed){p.vx*=maxSpeed/len;p.vy*=maxSpeed/len;}
        const travel=Math.hypot(x-oldX,y-oldY);
        p.angle=(p.angle+travel/r*(p.vx<0?-1:1))%(Math.PI*2);
      }
      p.x=x;p.y=y+p.height/2;
      const drag=Math.exp(-1.05*dt);p.vx*=drag;p.vy*=drag;
      if(Math.hypot(p.vx,p.vy)<7){
        p.vx=p.vy=0;p.kickHits=null;
        this.settlePropOutsideManholes(p);
      }
    }
    actorBlocked(x,y) {
      const box=feet({x,y});
      return this.items.some(p=>solid(p)&&overlap(box,this.footprint(p)));
    }
    spawnBlocked(x,y) {
      // Reserve the visible silhouette as well as the ground footprint during spawn.
      const body={left:x+5,right:x+27,top:y+2,bottom:y+31};
      return this.items.some(p=>solid(p)&&(overlap(body,this.visualBounds(p))||overlap(feet({x,y}),this.footprint(p))));
    }
    // Dynamic body motion is divided into <=2px steps. Trash bags remain
    // solid to player pushes and flying props, but never obstruct zombies.
    moveBody(actor,dx,dy,{push=false,time=0,dt=0,minY=-32,maxY=this.height}={}) {
      const passesSwarm=!!actor.type&&!actor.human;
      const oldX=actor.x,oldY=actor.y,steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/2));
      const stepX=dx/steps,stepY=dy/steps;
      let carryBall=push?this.carriedSoccer(actor):null;
      const axis=(sx,sy)=>{
        const nx=clamp(actor.x+sx,0,this.width-ACTOR_SIZE),ny=clamp(actor.y+sy,minY,maxY);
        const ax=nx-actor.x,ay=ny-actor.y;
        if(!ax&&!ay)return;
        const target=feet(actor,nx,ny);
        if(push){
          this.collectMedkit(target,time);
          // The peel stays a non-solid zombie trap, but the player can move it.
          for(const p of this.items)if(p.spec.slip&&!p.destroyed&&overlap(target,this.footprint(p))){
            const cx=(target.left+target.right)/2,cy=(target.top+target.bottom)/2;
            if((p.x-cx)*ax+(p.y-p.spec.depth/2-cy)*ay>=0)this.moveProp(p,ax,ay,time);
          }
        }
        const blockers=this.items.filter(p=>solid(p)&&!(p.spec.bottle&&!push)&&!(p.spec.swarm&&passesSwarm)&&overlap(target,this.footprint(p)));
        if(blockers.length){
          if(!push||blockers.length!==1)return;
          const p=blockers[0];
          if(!this.moveProp(p,ax,ay,time))return;
          if(overlap(target,this.footprint(p)))return;
        }
        // Only a permitted movement step grants foot contact (no pickup
        // through a solid obstruction). Keep the original carry offset math.
        if(push&&!carryBall){
          const candidates=this.soccerBalls().filter(p=>!p.carrier&&this.soccerFootTouches(p,target))
            .sort((a,b)=>this.kickDistance(a,{x:nx,y:ny})-this.kickDistance(b,{x:nx,y:ny}));
          for(const p of candidates)if(this.captureSoccer(p,actor,time)){carryBall=p;break;}
        }
        // During the post-kick grace a player may pass the ball without recapture.
        actor.x=nx;actor.y=ny;
      };
      for(let i=0;i<steps;i++){axis(stepX,0);axis(0,stepY);}
      const moved={dx:actor.x-oldX,dy:actor.y-oldY};
      if(carryBall?.carrier===actor&&Math.hypot(moved.dx,moved.dy)>1e-6){
        carryBall.carryDirection=carryDirection(moved.dx,moved.dy);
      }
      return moved;
    }
    moveProp(p,dx,dy,time) {
      if(!solid(p)&&!(p.spec.slip&&!p.destroyed))return false;
      const x=p.x+dx,y=p.y+dy;
      if(!this.positionAllowed(p,x,y)){
        // Explain only the real sidewalk restriction, not map walls,
        // manhole reservations, zombie contact or other prop collisions.
        if(dy>0&&!this.propAllowed(p,y)&&p.y+1>=this.propBoundary-2.01){
          p.roadBlockedUntil=time+ROAD_BLOCK_FEEDBACK_MS;
        }
        return false;
      }
      // Normal player movement is already <=2px per axis. Direct larger
      // pushes also must not tunnel a resting prop through a reserved cover.
      const steps=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/2);
      for(let i=1;i<steps;i++)if(this.manholeOverlap(p,p.x+dx*i/steps,p.y+dy*i/steps))return false;
      const target=this.footprint(p,x,y);
      if(this.items.some(o=>o!==p&&solid(o)&&overlap(target,this.footprint(o))))return false;
      // A pushed/rolling prop cannot clip through a zombie, and transfers a
      // visible impulse at most once per zombie/prop per contact cooldown.
      const hits=p.spec.slip?[]:this.getZombies().filter(z=>z.hp>0&&!z.escaped&&!z.jumper&&overlap(target,feet(z)));
      if(hits.length){
        const len=Math.hypot(dx,dy)||1;
        for(const z of hits)if(time-(p.hitTimes.get(z)??-Infinity)>450){
          p.hitTimes.set(z,time);this.onZombieImpact(z,dx/len,dy/len,p,time);
        }
        return false;
      }
      p.x=x;p.y=y;
      // Successful movement clears old feedback; a new blocked downward
      // step re-arms it immediately when the player keeps pushing.
      p.roadBlockedUntil=0;
      return true;
    }
    breakBottle(p,time){
      if(!glass(p))return false;
      this.clampProp(p);
      this.settlePropOutsideManholes(p,true);
      p.launched=false;p.vx=p.vy=0;p.breaking={start:time,angle:p.angle};
      return true;
    }
    // The first distinct impact stops and hops; the second shatters.
    impactBottle(p,time){
      if(!glass(p)||time<(p.impactAfter??-Infinity))return false;
      p.impacts++;
      if(p.impacts>=2)return this.breakBottle(p,time);
      p.launched=false;p.vx=p.vy=0;p.bump={start:time,angle:p.angle};
      this.settlePropOutsideManholes(p);
      p.impactAfter=time+BOTTLE_BUMP_MS;
      return true;
    }
    addGlassPatch(p,time){
      return this.addGlassPatchAt(p.x,p.y-p.height/2,time);
    }
    addGlassPatchAt(x,y,time){
      const w=this.ambient.glassGround?.w||48,h=this.ambient.glassGround?.h||32;
      const bounds={minX:w/2,maxX:this.width-w/2,minY:h/2,maxY:this.height-h/2};
      const place=this.closestUncoveredAnchor(x,y,(nx,ny)=>this.glassPlacementBounds(nx,ny),bounds,this.manholeReservations());
      if(!place)throw new Error('No legal glass patch placement outside manholes');
      x=place.x;y=place.y;
      const count=this.ambient.glassGround?.variants||12;
      if(!this.glassVariants.length)this.glassVariants=Array.from({length:count},(_,i)=>i);
      const pick=Math.floor(Math.random()*this.glassVariants.length);
      const variant=this.glassVariants.splice(pick,1)[0];
      this.glassPatches.push({x,y,variant,phase:Math.random()*1800,start:time,hitCounts:new WeakMap()});
    }
    glassPatchAt(x,y,prev){
      return this.glassPatches.find(p=>{
        const ax=(prev.x-p.x)/GLASS_RX,ay=(prev.y-p.y)/GLASS_RY;
        const dx=(x-p.x)/GLASS_RX-ax,dy=(y-p.y)/GLASS_RY-ay;
        const d=dx*dx+dy*dy,t=d?clamp(-(ax*dx+ay*dy)/d,0,1):0;
        return (ax+dx*t)**2+(ay+dy*t)**2<=1;
      });
    }
    liveSurvivors(){return this.getSurvivors().filter(h=>h.hp>0&&!h.escaped);}
    updateGlass(time,player=null,previousPlayer=null){
      if(!this.glassPatches.length)return;
      if(player){
        const x=player.x+16,y=player.y+29;
        const patch=this.glassPatchAt(x,y,previousPlayer||{x,y});
        if(patch)this.onPlayerGlassStep(patch,time);
      }
      for(const h of this.liveSurvivors()){
        const x=h.x+16,y=h.y+29;
        const patch=this.glassPatchAt(x,y,h.previousFoot||{x,y});
        if(patch)this.onSurvivorGlassStep(h,patch,time);
      }
      for(const z of this.getZombies()){
        if(z.hp<=0||z.escaped||z.manholeFall||z.jumper)continue;
        const x=z.x+16,y=Math.min(z.y+29,this.height-19);
        const prev=z.previousFoot||{x,y};
        const patch=this.glassPatchAt(x,y,{x:prev.x,y:Math.min(prev.y,this.height-19)});
        if(!patch)continue;
        this.onGlassContact(z,patch,time);
        // Two cuts per zombie per individual shard patch. A new patch
        // remains dangerous, but an elite can walk through this one.
        const counts=patch.hitCounts??(patch.hitCounts=new WeakMap());
        const hits=counts.get(z)||0;
        if(hits>=2||time<(z.glassNextHit??-Infinity))continue;
        counts.set(z,hits+1);
        z.glassNextHit=time+GLASS_HIT_MS;
        // Choose the raised foot once per hit, never wobble around the pivot.
        const leftFoot=((z.slot??z.index??0)+(z.glassHopCount||0))%2===0;
        z.glassHopCount=(z.glassHopCount||0)+1;
        z.glassHop={start:time,duration:GLASS_HOP_MS,leftFoot};
        z.edgeAttack=null;this.onGlassStep(z,patch,time,hits+1);
      }
    }
    glassHopPose(z,time){
      const hop=z.glassHop;
      if(!hop||z.hp<=0||time<hop.start||time>=hop.start+hop.duration)return null;
      const k=(time-hop.start)/hop.duration;
      // Quick painful take-off, a single ballistic arc, then both feet
      // settle before walking resumes. Keep the 32px body upright; a
      // small lifted-foot walk frame supplies the reaction instead of spin.
      const air=clamp(k/.82,0,1);
      const lift=Math.round(8*4*air*(1-air));
      const walkPose=air>0&&air<.86?(hop.leftFoot?2:6):0;
      return {offsetY:lift?-lift:0,offsetX:0,rotation:0,walkPose};
    }
    updateBottles(time,dt,player=null){
      if(!this.items.some(glass))return;
      const vehicles=this.getVehicles(time);
      for(const p of this.items){
        if(!glass(p))continue;
        if(p.bump&&time>=p.bump.start+BOTTLE_BUMP_MS)p.bump=null;
        if(!p.launched){
          this.settlePropOutsideManholes(p);
          const box=this.visualBounds(p);
          const contacts=vehicles.filter(v=>overlap(box,{...v,left:Math.min(v.left,v.left-(v.dx||0)),right:Math.max(v.right,v.right-(v.dx||0))}));
          const current=new Set(contacts.map(v=>v.id??v));
          if(contacts.some(v=>!p.carContacts?.has(v.id??v))&&this.impactBottle(p,time))
            this.onContact(p.x,p.y-p.height/2,time,'car');
          p.carContacts=current;continue;
        }
        const speed=Math.hypot(p.vx,p.vy);
        const dx=p.vx*dt,dy=p.vy*dt,steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy),...vehicles.map(v=>Math.abs(v.dx||0)))/1.5));
        for(let i=0;i<steps;i++){
          const sx=dx/steps,sy=dy/steps,x=p.x+sx,y=p.y+sy;
          const area=this.footprint(p,x,y),visual=this.visualBounds(p,x,y);
          const enemy=this.getZombies().find(z=>z.hp>0&&!z.escaped&&!z.manholeFall&&!z.jumper&&overlap(visual,
            {left:z.x+7,right:z.x+25,top:Math.min(z.y+20,this.height-19),bottom:z.y+33}));
          const humanHit=!enemy&&speed>=SOCCER_MIN_HIT_SPEED&&[player,...this.liveSurvivors()].find(h=>h&&
            (h!==player||time>=(p.playerContactAfter??-Infinity))&&overlap(visual,
            {left:h.x+7,right:h.x+25,top:h.y+20,bottom:h.y+33}));
          const obstacle=this.items.find(o=>o!==p&&(solid(o)||glass(o))&&overlap(area,this.footprint(o)));
          const cars=vehicles.filter(v=>{const offset=(v.dx||0)*((i+1)/steps-1);return overlap(visual,{...v,left:v.left+offset,right:v.right+offset});});
          const wall=!this.positionAllowed(p,x,y,{moving:true});
          if(wall||obstacle||cars.length||enemy||humanHit){
            const enemyHit=enemy&&speed>=SOCCER_MIN_HIT_SPEED;
            if(enemyHit)this.onBottleHit(enemy,p,p.vx/speed,p.vy/speed,time,x,y-p.height/2);
            else if(humanHit===player)this.onPlayerImpact(p.vx/speed,p.vy/speed,time,x,y-p.height/2);
            else if(humanHit)this.onSurvivorImpact(humanHit,time,x,y-p.height/2);
            // A fast kicked bottle can rupture a garbage bag just like
            // the soccer ball. Slow pushing or resting contact never does.
            const otherHit=obstacle&&(glass(obstacle)?this.impactBottle(obstacle,time):
              obstacle.spec.swarm&&speed>=SOCCER_MIN_HIT_SPEED&&this.hit(obstacle,time));
            if(cars.length)p.carContacts=new Set(cars.map(v=>v.id??v));
            const ownHit=this.impactBottle(p,time);
            // A bottle pair consumes durability on both sides but is one
            // contact. Enemy injury owns its contact FX, not the bottle.
            if(!enemy&&!humanHit&&(ownHit||otherHit))this.onContact(x,y-p.height/2,time,wall?'wall':cars.length?'car':'prop');
            break;
          }
          p.x=x;p.y=y;p.angle=(p.angle+Math.hypot(sx,sy)*.19*(p.vx<0?-1:1))%(Math.PI*2);
        }
        const drag=Math.exp(-1.05*dt);p.vx*=drag;p.vy*=drag;
        if(Math.hypot(p.vx,p.vy)<13){p.vx=p.vy=0;p.launched=false;this.settlePropOutsideManholes(p);}
      }
    }
    updateBreaking(time){
      for(const p of this.items){
        if(p.destroyed||!p.breaking||time-p.breaking.start<BOTTLE_SPIN_MS)continue;
        p.destroyed=true;
        this.addGlassPatch(p,time);
        this.onBottleBreak(p,this.ambient.bottleShatter,time);
      }
    }
    // Burning-drum flames are the active independent environmental hazard.
    ignite(z,spec,time){
      if(!spec||z.hp<=0||z.escaped||this.blueBurning(z,time))return false;
      z.engulfed={start:time,until:time+spec.duration,nextTick:time+spec.interval,...spec};
      this.burning.add(z);
      return true;
    }
    // Blue-fire zombies burn on their own until water puts them out.
    blueBurning(z,time){return !!z.blueFire&&time>=z.blueFire.dousedUntil;}
    douse(z,time){
      if(z.hp<=0||z.escaped)return false;
      const blue=!!z.blueFire,mine=!!z.engulfed;
      if(!blue&&!mine)return false;
      delete z.engulfed;this.burning.delete(z);
      if(blue){z.blueFire.dousedUntil=time+DOUSE_MS;z.blueFire.relit=false;}
      z.sootUntil=time+(blue?DOUSE_MS:3000);
      const head=this.headPoint(z,time);
      this.puffs.push({asset:'douse',x:head.x,y:head.y,start:time});
      return true;
    }
    // Brain position inside the native 32px frame, following the banana wobble.
    headPoint(z,time){
      const [sx,sy]=BRAIN[z.index]||[16,8],f=this.flail(z,time);
      const a=f?f.rotation:0,dx=sx-16,dy=sy+1-29,cos=Math.cos(a),sin=Math.sin(a);
      return {x:z.x+16+dx*cos-dy*sin+(f?f.offsetX:0),y:z.y+29+dx*sin+dy*cos+(f?f.offsetY:0)};
    }
    updateBlue(time){
      for(const z of this.getZombies()){
        const b=z.blueFire;
        if(!b||!b.dousedUntil||b.relit||time<b.dousedUntil||z.hp<=0||z.escaped)continue;
        b.relit=true;const head=this.headPoint(z,time);
        this.puffs.push({asset:'reignite',x:head.x,y:head.y,start:time});
      }
    }
    updateBurning(time){
      const present=new Set(this.getZombies());
      for(const z of this.burning){
        const b=z.engulfed;
        if(!b||!present.has(z)||z.hp<=0||z.escaped){delete z.engulfed;this.burning.delete(z);continue;}
        while(b.nextTick<=Math.min(time,b.until)&&z.hp>0){
          this.onBurnTick(z,b.damage,time);b.nextTick+=b.interval;
        }
        if(time>=b.until||z.hp<=0){
          this.onBurnEnd(z,time);delete z.engulfed;this.burning.delete(z);
        }
      }
    }
    onBurnEnd(z,time){
      this.puffs.push({asset:'engulfEnd',x:z.x+16,y:z.y+30,start:time});
    }
    update(time,dt,player) {
      this.updateFlies(time,dt,player);
      if(player)this.collectMedkit(feet(player),time);
      this.updateBurning(time);
      this.updateBlue(time);
      this.updateBreaking(time);
      this.puffs=this.puffs.filter(f=>time-f.start<700);
      this.updateBottles(time,dt,player);
    }
    updateManhole(time){
      for(const hole of this.items)if(hole.spec.flush&&!hole.destroyed)this.updateOneManhole(hole,time);
    }
    updateOneManhole(hole,time){
      if(hole.activeFall){
        const z=hole.activeFall;
        if(!z.manholeFall.swallowed&&time-z.manholeFall.start>=z.manholeFall.duration*.8){
          z.manholeFall.swallowed=true;this.onManholeSwallow(hole,time);
        }
        if(time-z.manholeFall.start>=z.manholeFall.duration){
          delete z.manholeFall;z.respawnAt=time+1800;hole.activeFall=null;hole.readyAt=time+220;
          this.onManholeComplete(hole,time);
        }
        return;
      }
      if(time<hole.readyAt)return;
      const cx=hole.x,cy=hole.y-hole.height/2,rx=10,ry=8;
      for(const z of this.getZombies()){
        if(z.hp<=0||z.escaped)continue;
        // Swept foot-center test against the opening: fast knockback cannot
        // tunnel over it, and merely brushing the outside rim does not count.
        const end={x:(z.x+16-cx)/rx,y:(z.y+29-cy)/ry};
        const prev=z.previousFoot||{x:z.x+16,y:z.y+29};
        const begin={x:(prev.x-cx)/rx,y:(prev.y-cy)/ry};
        const dx=end.x-begin.x,dy=end.y-begin.y,d2=dx*dx+dy*dy;
        const t=d2?clamp(-(begin.x*dx+begin.y*dy)/d2,0,1):0;
        if((begin.x+dx*t)**2+(begin.y+dy*t)**2>1)continue;
        z.manholeFall={start:time,duration:780,x:cx,y:cy,rx:hole.width/2-1,ry:hole.height/2-1,fromX:z.x,fromY:z.y,lean:Math.sign(end.x-begin.x)||((z.index||0)%2?-1:1)};
        // A falling zombie is already removed from combat and defense attacks,
        // but remains visible in the separate sinking animation until closed.
        z.escaped=true;z.hp=0;z.knockback=null;z.hitFlashUntil=0;
        z.respawnAt=null;delete z.deathBloodAsset;
        delete z.engulfed;
        hole.activeFall=z;this.onManholeEnter(hole,time);break;
      }
    }
    // Projectile hit boxes cover the visible sprite, unlike walking footprints.
    colliders() {
      return this.items.filter(p=>solid(p)||glass(p)).map(p=>({id:p.id,prop:p,dx:0,...this.visualBounds(p)}));
    }
    hit(p,time) {
      if(p.destroyed)return false;
      if(p.spec.bottle)return this.impactBottle(p,time);
      if(p.spec.waterRadius){
        p.destroyed=true;
        this.onWaterBurst(p,this.ambient[p.spec.waterFx],time);
        return true;
      }
      if(p.spec.swarm){
        p.destroyed=true;this.releaseFlies(p,time);this.onSwarm(p,time);return true;
      }
      if(!p.spec.blast)return false;
      p.destroyed=true;
      this.onExplosion(p,this.explosions[p.spec.explosion],time);
      return true;
    }
    // Each insect has its own oscillating heading, speed, flap phase,
    // short dart/rest rhythm and independently selected live target.
    releaseFlies(p,time){
      // One bag may deliver at most twenty actual zombie bites (8.4 HP
      // at .42 each), even if the insects split across multiple targets.
      const budget={remaining:FLY_SWARM_BITE_LIMIT};
      for(let i=0;i<36;i++){
        const phase=i*2.39996323,angle=phase+.36*Math.sin(i*7),speed=42+18*Math.sin(i*5.1);
        this.flies.push({homeX:p.x,homeY:p.y-p.height*.55,x:p.x+Math.cos(angle)*2,y:p.y-p.height*.55+Math.sin(angle)*2,
          vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,phase,born:time,budget,
          expires:time+3800+(i%7)*190,nextHit:time+300+(i%9)*38,hits:0,target:null,nextTarget:time+120+i%5*24});
      }
    }
    updateFlies(time,dt,player=null){
      this.flies=this.flies.filter(f=>time<f.expires);
      // Flies can pursue jumpers even in midair, but not before their entry.
      const targets=this.getZombies().filter(z=>z.hp>0&&!z.escaped&&!z.manholeFall&&(!z.jumper||z.active!==false));
      const targetY=z=>z.y+16-(z.jumpHeight||0);
      if(player)targets.push(player);
      const humans=new Set(this.liveSurvivors());
      targets.push(...humans);
      if(player)humans.add(player);
      for(const f of this.flies){
        const age=(time-f.born)/1000;
        if(time>=f.nextTarget||!targets.includes(f.target)||f.budget.remaining===0&&!humans.has(f.target)){
          let best=null,distance=Infinity;
          for(const z of targets){
            if(!humans.has(z)&&f.budget.remaining===0)continue;
            if(Math.hypot(z.x+16-f.homeX,targetY(z)-f.homeY)>FLY_REACH)continue;
            const d=(z.x+16-f.x)**2+(targetY(z)-f.y)**2;
            if(d<distance){best=z;distance=d;}
          }
          f.target=best;f.nextTarget=time+140+Math.abs(Math.sin(f.phase))*180;
        }
        const z=f.target,attack=z&&f.hits<2&&time>=f.nextHit&&(humans.has(z)||f.budget.remaining>0);
        const strayed=Math.hypot(f.homeX-f.x,f.homeY-f.y)>(z?FLY_REACH:26);
        const theta=attack?Math.atan2(targetY(z)-f.y,z.x+16-f.x):
          strayed?Math.atan2(f.homeY-f.y,f.homeX-f.x):Math.atan2(f.vy,f.vx);
        const zig=Math.sin(age*19+f.phase)*.85+Math.sin(age*33+f.phase*3)*.30;
        const angle=theta+zig+(attack?0:Math.sin(age*6+f.phase)*1.2);
        const speed=64+30*Math.sin(age*11+f.phase)**2+18*Math.sin(age*5-f.phase);
        const steer=Math.min(1,dt*12);
        f.vx+=(Math.cos(angle)*speed-f.vx)*steer;
        f.vy+=(Math.sin(angle)*speed-f.vy)*steer;
        f.x=clamp(f.x+f.vx*dt,3,this.width-3);
        f.y=clamp(f.y+f.vy*dt,3,this.height-3);
        if(attack&&(z===player||z.hp>0&&!z.escaped)&&Math.hypot(z.x+16-f.x,targetY(z)-f.y)<8){
          // A whole swarm cannot apply all its bites on the same frame.
          // Every real bite retains its original damage and per-fly budget;
          // a blocked bite circles back without spending one of its two hits.
          const canBite=humans.has(z)||f.budget.remaining>0&&time>=(this.flyZombieNextHit.get(z)??-Infinity);
          let applied=false;
          if(canBite){
            if(z===player){this.onPlayerFlyHit(f,time);applied=true;}
            else if(humans.has(z)){this.onSurvivorFlyHit(z,f,time);applied=true;}
            else if(this.onFlyHit(z,f,time)!==false){
              this.flyZombieNextHit.set(z,time+FLY_ZOMBIE_BITE_GAP);
              f.budget.remaining--;applied=true;
            }
          }
          if(applied){f.hits++;f.nextHit=time+620;}
          else f.nextHit=time+60+Math.abs(Math.sin(f.phase))*60;
          // Dart away after contact, then reacquire instead of stacking in place.
          f.vx=-f.vx*1.15;f.vy=-f.vy*1.15;f.nextTarget=time+180;
        }
      }
    }
    createFlyFrames(){
      // Redrawn at native 3x3 pixels, two wing poses; no per-object scaling.
      return [0,1].map(phase=>{
        const c=document.createElement('canvas');c.width=3;c.height=3;
        const ctx=c.getContext('2d');
        ctx.fillStyle='#17171d';ctx.fillRect(1,0,1,3);
        ctx.fillStyle='#d4d1c6';ctx.fillRect(0,phase?0:2,1,1);ctx.fillRect(2,phase?0:2,1,1);
        return c;
      });
    }
    // Sweep the full horizontal sole line, but only through the peel's
    // narrow central y band. Touching its upper or lower tip is not a step.
    bananaContact(peel,from,to){
      const bounds=this.visualBounds(peel),left=Math.round(bounds.left),top=Math.round(bounds.top);
      const box={left,top,right:left+peel.width,bottom:top+peel.height};
      const foot=feet({x:-16,y:-29}),epsilon=1e-7,centerY=(box.top+box.bottom)/2;
      const bandTop=centerY-BANANA_CONTACT_HALF_DEPTH,bandBottom=centerY+BANANA_CONTACT_HALF_DEPTH;
      if(Math.max(from.y,to.y)<bandTop||Math.min(from.y,to.y)>bandBottom||
        Math.max(from.x,to.x)+foot.right<=box.left||Math.min(from.x,to.x)+foot.left>=box.right)return null;
      let first=Infinity;
      for(const [y,left,right] of peel.bananaGroundRuns){
        const rowTop=Math.max(bandTop,box.top+y),rowBottom=Math.min(bandBottom,box.top+y+1);
        if(rowTop>rowBottom)continue;
        let enter=0,exit=1;
        for(const [a,b,min,max] of [
          [from.x,to.x,box.left+left-foot.right+epsilon,box.left+right-foot.left-epsilon],
          [from.y,to.y,rowTop,rowBottom]
        ]){
          const d=b-a;
          if(d===0){if(a<min||a>max){enter=Infinity;break;}continue;}
          const t0=(min-a)/d,t1=(max-a)/d;
          enter=Math.max(enter,Math.min(t0,t1));
          exit=Math.min(exit,Math.max(t0,t1));
          if(enter>exit)break;
        }
        if(enter<=exit)first=Math.min(first,enter);
      }
      return first===Infinity?null:first;
    }
    bananaFoot(z){return {x:z.x+16,y:z.y+29};}
    finishBananaSlip(z){
      if(z.bananaSlip)z.bananaRearm=z.bananaSlip.seen;
      delete z.bananaSlip;
    }
    triggerBanana(z,from=this.bananaFoot(z),to=this.bananaFoot(z)){
      if(z.hp<=0||z.escaped||z.manholeFall||z.jumper||z.human){this.finishBananaSlip(z);return false;}
      const peels=this.items.filter(p=>p.spec.slip&&!p.destroyed);
      if(!peels.length){this.finishBananaSlip(z);delete z.bananaRearm;return false;}
      const slip=z.bananaSlip,blocked=slip?.seen||z.bananaRearm;
      let hit=null,first=Infinity;
      for(const p of peels){
        if(blocked?.has(p.id))continue;
        const t=this.bananaContact(p,from,to);
        if(t!==null&&t<first){hit=p;first=t;}
      }
      // After a chain, a peel can rearm only once the feet have left it.
      if(!slip&&z.bananaRearm){
        for(const id of z.bananaRearm){
          const p=peels.find(p=>p.id===id);
          if(!p||this.bananaContact(p,to,to)===null)z.bananaRearm.delete(id);
        }
        if(!z.bananaRearm.size)delete z.bananaRearm;
      }
      if(!hit)return false;
      const seen=slip?.seen||new Set();
      seen.add(hit.id);
      // Each peel always sends zombies in its own direction, including
      // encounters with another peel during a slide.
      z.bananaEverSlipped=true;
      const vertical=hit.spec.slipVertical||0;
      z.bananaSlip={direction:hit.spec.slipDirection,vertical,seen,
        age:0,wobble:slip?0:BANANA_WOBBLE_MS};
      // A vertical peel changes the slide, never the normal downward walk.
      if(z.escortWalker)z.walkDirection=1;
      z.edgeAttack=null;
      return true;
    }
    updateBananaSlip(z,time,delta){
      if(z.jumper||z.human){this.finishBananaSlip(z);return false;}
      if(!z.bananaSlip&&!this.triggerBanana(z))return false;
      const slip=z.bananaSlip;
      if(!slip)return false;
      if(slip.age<slip.wobble)z.walkDistance=(z.walkDistance||0)+(z.type?.speed||5)*3*Math.min(delta,slip.wobble-slip.age)/1000;
      const oldProgress=clamp((slip.age-slip.wobble)/BANANA_SLIDE_MS,0,1);
      slip.age=Math.min(slip.wobble+BANANA_SLIDE_MS,slip.age+delta);
      const progress=clamp((slip.age-slip.wobble)/BANANA_SLIDE_MS,0,1);
      const ease=t=>1-(1-t)**2;
      const travel=BANANA_SLIDE_DISTANCE*(ease(progress)-ease(oldProgress));
      const dx=slip.direction*travel,dy=(slip.vertical||0)*travel;
      if(Math.abs(dx)+Math.abs(dy)>1e-8){
        const from=this.bananaFoot(z);
        const moved=this.moveBody(z,dx,dy,{time,
          minY:dy?Math.min(z.y,z.escortWalker?-32:0):z.y,
          maxY:dy?Math.max(z.y,z.escortWalker?this.height:this.height-32):z.y});
        if(z.escortWalker&&dy>0&&z.y>=this.height){
          z.escaped=true;this.finishBananaSlip(z);return true;
        }
        const to=this.bananaFoot(z);
        if(this.triggerBanana(z,from,to))return true;
        // A wall/solid obstacle stops the slide, rather than clipping/reversing.
        if(Math.abs(moved.dx)<Math.abs(dx)-1e-7||Math.abs(moved.dy)<Math.abs(dy)-1e-7){this.finishBananaSlip(z);return true;}
      }
      if(progress>=1)this.finishBananaSlip(z);
      return true;
    }
    // Keep the familiar wobble only at first contact; lean during the glide.
    flail(z,time){
      const slip=z.bananaSlip;
      if(!slip||z.hp<=0||z.escaped||z.knockback)return null;
      if(slip.age<slip.wobble){
        const t=slip.age+(z.index||0)*97;
        return {rotation:Math.round((Math.sin(t/72)*.34+Math.sin(t/139)*.12)*14)/14,
          offsetX:Math.round(Math.sin(t/91)*2),offsetY:-Math.round(Math.abs(Math.sin(t/108))*3)};
      }
      const progress=clamp((slip.age-slip.wobble)/BANANA_SLIDE_MS,0,1);
      return {rotation:slip.direction*.18*(1-progress),offsetX:0,offsetY:0};
    }
    submitFrame(renderer,id,frame,x,y){
      const asset=this.ambient[id];
      if(!asset?.image)return;
      renderer.submit({assetType:asset.category,source:asset.image,
        sourceRect:{x:(frame%asset.columns)*asset.w,y:Math.floor(frame/asset.columns)*asset.h,width:asset.w,height:asset.h},
        x,y,anchorX:asset.anchor[0],anchorY:asset.anchor[1]});
    }
    submitLoop(renderer,id,x,y,time){
      const asset=this.ambient[id];
      if(asset)this.submitFrame(renderer,id,Math.floor(time*asset.fps/1000)%asset.frames,x,y);
    }
    spinProgress(p,time){return clamp((time-p.breaking.start)/BOTTLE_SPIN_MS,0,1);}
    submit(renderer,time=0) {
      const glassGround=this.ambient.glassGround;
      if(glassGround)for(const patch of this.glassPatches){
        const frame=Math.floor((time-patch.start+patch.phase)*glassGround.fps/1000)%glassGround.loopFrames;
        this.submitFrame(renderer,'glassGround',patch.variant*glassGround.loopFrames+frame,patch.x,patch.y);
      }
      if(this.flies.length){
        if(!this.flyFrames)this.flyFrames=this.createFlyFrames();
        for(const f of this.flies){
          const frame=Math.floor(time/35+f.phase)%2;
          renderer.submit({assetType:'prop-fly',source:this.flyFrames[frame],x:f.x,y:f.y,anchorX:1.5,anchorY:1.5});
        }
      }
      for(const z of this.burning){
        if(z.engulfed&&z.hp>0&&!z.escaped)this.submitLoop(renderer,'engulf',z.x+16,z.y+30,time-z.engulfed.start);
      }
      for(const f of this.puffs){
        const asset=this.ambient[f.asset],frame=asset&&Math.floor((time-f.start)*asset.fps/1000);
        if(asset&&frame>=0&&frame<asset.frames)this.submitFrame(renderer,f.asset,frame,f.x,f.y);
      }
      for(const z of this.getZombies()){
        if(z.hp<=0||z.escaped)continue;
        const loop=time+(z.index||0)*131;
        const head=this.headPoint(z,time);
        if(this.blueBurning(z,time))this.submitLoop(renderer,z.index===17?'brainFireWide':'brainFireSmall',head.x,head.y,loop);
        else if(time<(z.sootUntil||0))this.submitLoop(renderer,'sootSmoke',head.x,head.y,loop);
      }
      for(const z of this.getZombies()){
        if(z.hp>0&&z.bananaSlip&&z.bananaSlip.age<z.bananaSlip.wobble&&this.flail(z,time))this.submitLoop(renderer,'bananaFlail',z.x+16,z.y+29,z.bananaSlip.age);
      }
      for(const p of this.items){
        if(p.destroyed)continue;
        const open=p.spec.flush&&p.activeFall;
        const asset=open?this.assets.manholeOpen:p.asset;
        if(p.spec.soccer){
          const frame=((Math.round(p.angle/(Math.PI*2)*asset.frames)%asset.frames)+asset.frames)%asset.frames;
          const age=time-(p.squashAt??-Infinity),squash=age>=0&&age<125?(age<55?1:2):0;
          renderer.submit({assetType:'soccer-ball',source:asset.image,
            sourceRect:{x:frame*asset.w,y:squash*asset.h,width:asset.w,height:asset.h},rotation:squash?p.squashAngle:0,
            x:p.x,y:p.y-p.height/2,anchorX:asset.w/2,anchorY:asset.h/2,fixedShadow:true,
            // Down/side dribbling overlaps the sprite's lower body in perspective.
            // Draw it in front of that actor while held; a released ball uses normal depth.
            sortGroundY:p.carrier&&p.carryDirection!=='up'?Math.round(p.carrier.y)+32:null,
            sortOrder:p.carrier&&p.carryDirection!=='up'?1:0});
          continue;
        }
        const centered=p.spec.bottle||p.spec.slip;
        const roadBlocked=solid(p)&&time<(p.roadBlockedUntil??0)&&
          !this.propAllowed(p,this.propBoundary)&&p.y+1>=this.propBoundary-2.01;
        if(roadBlocked){
          // A short native-pixel guide follows the actual contact boundary,
          // not the painted road edge or the top of the sprite.
          renderer.submitBoundaryGuide?.({x:p.x,y:this.propBoundary,
            width:Math.max(p.width,p.spec.halfWidth*2)+8});
        }
        renderer.submit({assetType:open?'manhole-open':p.spec.flush?'ground-prop':p.spec.slip?'banana-peel':'interactive-prop',source:asset.image,
          feedback:roadBlocked?'boundary':'none',
          x:p.x,y:centered?p.y-p.height/2:p.y,anchorX:asset.w/2,
          anchorY:centered?asset.h/2:asset.h,
          // A breaking bottle does two quick turns while hopping up.
          rotation:p.breaking?p.breaking.angle+this.spinProgress(p,time)*Math.PI*4:p.bump?p.bump.angle+Math.min(1,(time-p.bump.start)/BOTTLE_BUMP_MS)*Math.PI*2:centered?p.angle:0,
          offsetY:p.breaking?-Math.round(Math.sin(this.spinProgress(p,time)*Math.PI*.75)*12):p.bump?-Math.round(Math.sin(Math.PI*clamp((time-p.bump.start)/BOTTLE_BUMP_MS,0,1))*5):0,
          flatGround:!!centered,sortGroundY:centered?p.y:null,
          groundContact:solid(p)?this.footprint(p):null});
        if(p.breaking){
          const k=this.spinProgress(p,time),lift=Math.round(Math.sin(k*Math.PI*.75)*12);
          this.submitFrame(renderer,'bottleSpin',Math.min(11,Math.floor(k*12)),p.x,p.y-p.height/2-lift);
        }
        const top=p.y-p.height;
        if(p.spec.fire)this.submitLoop(renderer,p.spec.fire,p.x,top+5,time);
        if(p.spec.smoke)this.submitLoop(renderer,p.spec.smoke,p.x,top+(p.spec.fire?-3:2),time+Number(p.id.slice(5))*163);
      }
    }
  }
  window.InteractiveProps=InteractiveProps;
})();
