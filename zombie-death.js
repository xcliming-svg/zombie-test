// Native-pixel zombie collapse and restrained wind erosion. A corpse is a
// detached snapshot; respawning, movement and collisions cannot move it.
(() => {
  'use strict';
  const {pixelDissolveRank,DISSOLVE_STEPS}=GameRendering;
  const COLLAPSE_MS=560, HOLD_MS=3200, STEP_MS=90, MAX_DUST_MS=480;
  const LIFETIME=HOLD_MS+STEP_MS*DISSOLVE_STEPS+MAX_DUST_MS;
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const ease=t=>1-(1-t)**2;
  const lerp=(a,b,t)=>a+(b-a)*t;
  function noise(x,y,salt){
    let h=Math.imul(x+1,0x9e3779b1)^Math.imul(y+1,0x85ebca6b)^Math.imul(salt+1,0xc2b2ae35);
    h=Math.imul(h^(h>>>16),0x45d9f3b);
    return ((h^(h>>>16))>>>0)/4294967296;
  }

  // A few actual opaque pixels are selected from each erosion step. The
  // renderer crops them directly from the original atlas at 1x1, so no new
  // colors, smoke blobs, excessive particles or scaled sprites are invented.
  function planDust(source,headSource,pieces,head,headRect,index){
    const buckets=Array.from({length:DISSOLVE_STEPS},()=>[]);
    const parts=pieces.map((p,i)=>({source,rect:p.rect,x:p.toX,y:p.toY,
      ax:p.anchorX,ay:p.anchorY,rotation:p.rotation,salt:index*11+i}));
    parts.push({source:headSource,rect:headRect,x:head.toX,y:head.toY,
      ax:16,ay:18,rotation:head.sign*.10,salt:index*11+6});
    for(const p of parts){
      const ctx=p.source.getContext?.('2d');
      if(!ctx)continue;
      const {x,y,width,height}=p.rect;
      const {data}=ctx.getImageData(x,y,width,height);
      const cos=Math.cos(p.rotation),sin=Math.sin(p.rotation);
      for(let py=0;py<height;py++)for(let px=0;px<width;px++){
        if(data[(py*width+px)*4+3]<200)continue;
        const rank=pixelDissolveRank(px,py,width,height);
        const dx=px+.5-p.ax,dy=py+.5-p.ay;
        const score=noise(px,py,p.salt),pace=noise(px,py,p.salt+79);
        const candidate={
          source:p.source,rect:{x:x+px,y:y+py,width:1,height:1},
          x:p.x+dx*cos-dy*sin,y:p.y+dx*sin+dy*cos,
          start:HOLD_MS+rank*STEP_MS,duration:Math.round(260+pace*220),
          driftX:5+pace*7,driftY:-2-pace*4,score
        };
        const bucket=buckets[rank-1];
        bucket.push(candidate);bucket.sort((a,b)=>a.score-b.score);
        if(bucket.length>2)bucket.pop();
      }
    }
    return buckets.flat();
  }

  function snapshot({x,y,index=0,source,sx,sy,headSource,headRect,dx=0,dy=0},time){
    const sign=Math.abs(dx)>.08?Math.sign(dx):index%2===0?1:-1;
    const sway=clamp(dy,-1,1)*2;
    // All six disjoint regions cover original body pixels below y17.
    const regions=[
      [0,17,11,8,-10,-1,-.95,0,255],
      [11,17,5,8,-4,-3,-1.35,15,270],
      [16,17,5,8, 1,-2,1.10,30,240],
      [21,17,11,8, 9,0,1.05,0,285],
      [0,25,16,7,-6,3,-.72,35,240],
      [16,25,16,7,5,2,.85,20,250],
    ];
    const pieces=regions.map(([px,py,w,h,toX,toY,angle,delay,duration])=>({
      rect:{x:sx+px,y:sy+py,width:w,height:h},
      anchorX:w/2,anchorY:h/2,
      fromX:x+px+w/2,fromY:y+py+h/2,
      toX:x+16+toX*sign,toY:y+29+toY+sway,
      rotation:angle*sign,delay,duration
    }));
    const head={fromX:x+16,fromY:y+18,toX:x+16+sign*8,toY:y+29+sway,sign};
    // Shared ground depth keeps the head IN FRONT of this body's pieces,
    // without globally drawing a corpse above living actors in front of it.
    const groundY=y+29+sway+3;
    return {start:time,source,headSource,headRect,pieces,head,groundY,
      dust:planDust(source,headSource,pieces,head,headRect,index)};
  }

  function submit(renderer,death,time){
    const age=time-death.start;
    if(age<0||age>=LIFETIME)return;
    const dissolveStep=clamp(Math.floor((age-HOLD_MS)/STEP_MS),0,DISSOLVE_STEPS);
    // Retained pixels have full original opacity. They progressively detach
    // instead of the entire body/head becoming transparent.
    if(dissolveStep<DISSOLVE_STEPS){
      for(const p of death.pieces){
        const t=clamp((age-p.delay)/p.duration,0,1),travel=ease(t);
        const px=lerp(p.fromX,p.toX,travel),py=lerp(p.fromY,p.toY,t*t);
        const arc=2.5*Math.sin(Math.PI*t);
        renderer.submit({assetType:'zombie-remains',source:death.source,sourceRect:p.rect,
          x:px,y:p.toY,anchorX:p.anchorX,anchorY:p.anchorY,
          offsetY:Math.round(py-p.toY-arc),rotation:p.rotation*travel,
          sortGroundY:death.groundY,sortOrder:0,fixedShadow:true,dissolveStep});
      }
      const h=death.head;
      const fall=clamp((age-90)/315,0,1),bounce=clamp((age-405)/(COLLAPSE_MS-405),0,1);
      const bounceHeight=age>=405&&age<COLLAPSE_MS?3*Math.sin(Math.PI*bounce):0;
      const x=lerp(h.fromX,h.toX,ease(fall)),y=lerp(h.fromY,h.toY,fall*fall)-bounceHeight;
      const turn=h.sign*(.22*Math.sin(Math.PI*fall)+.10*fall);
      renderer.submit({assetType:'zombie-remains',source:death.headSource,sourceRect:death.headRect,
        x,y:h.toY,anchorX:16,anchorY:18,offsetY:Math.round(y-h.toY),rotation:turn,
        sortGroundY:death.groundY,sortOrder:1,fixedShadow:true,dissolveStep});
    }
    // Light, consistent right/up breeze, not an explosion. No corpse-wide
    // fade: individual one-pixel specks drift a few native pixels and vanish.
    if(age>=HOLD_MS)for(const p of death.dust){
      const t=(age-p.start)/p.duration;
      if(t<0||t>=1)continue;
      renderer.submit({assetType:'zombie-dust',source:p.source,sourceRect:p.rect,
        x:p.x+p.driftX*t,y:p.y+p.driftY*t+.65*Math.sin(Math.PI*t),
        anchorX:.5,anchorY:.5,sortGroundY:death.groundY,sortOrder:2});
    }
  }

  window.ZombieDeathEffects={snapshot,submit,COLLAPSE_MS,LIFETIME,HOLD_MS,STEP_MS,MAX_DUST_MS};
})();
