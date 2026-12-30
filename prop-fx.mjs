// Prop FX: chunky square-pixel smoke/bursts with clear area rings, built on
// pixelfx (https://github.com/patch-gg/pixelfx, MIT) core painter/particles.
// Every color is taken from the shared world palette, one art pixel = one
// logical pixel. Regenerate: node prop-fx.mjs
import {createFrame,clearFrame,painterFor,composite} from './docs/pixelfx/src/core/fx.js';
import {burst,cycle,fly} from './docs/pixelfx/src/core/particles.js';
import {hex} from './docs/pixelfx/src/core/color.js';
import {encodePNG} from './docs/pixelfx/tools/lib/png.mjs';
import {writeFileSync} from 'node:fs';

const TAU=Math.PI*2;
const pal=list=>list.map(hex);
const FIRE=pal(['#74181a','#bd4232','#dd6a1c','#f4a033','#ffe08a','#ebe6d4']);
const SMOKE=pal(['#25262d','#33353c','#44474d','#5c5f63','#767570','#99968d','#bdb8aa']);
const WATER=pal(['#2f4a70','#4b6c94','#5b7f99','#9ec3d0','#efede4']);
const GLASS=pal(['#233c2c','#4c7a56','#74a079','#9ec3d0','#efede4']);
const STINK=pal(['#3f452b','#5a6133','#787d3e','#9c9c58']);
const DUST=pal(['#45372d','#62503e','#91714c','#b39265','#cdb589']);

const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const out=k=>1-(1-clamp(k))**3;

// ---- primitives -----------------------------------------------------------
// A solid square particle; from 4px up its corners are knocked off.
function chunk(p,x,y,s,c,a=1){
  s=Math.round(s);
  if(s<1||a<=.02)return;
  const x0=Math.round(x-s/2),y0=Math.round(y-s/2),cut=s>=9?2:s>=4?1:0;
  for(let j=0;j<s;j++)for(let i=0;i<s;i++){
    if(Math.min(i,s-1-i)+Math.min(j,s-1-j)<cut)continue;
    p.blend(x0+i,y0+j,c,a);
  }
}
// Flat two-tone puff: body plus a lit chip toward the upper left.
function puff(p,x,y,s,dark,light,a=1){
  chunk(p,x,y,s,dark,a);
  if(s>=3)chunk(p,x-s*.14,y-s*.16,s*.56,light,a);
}
function disc(p,r,c,a,squash=1){
  if(r<1||a<=.02)return;
  for(let y=-Math.ceil(r*squash);y<=r*squash;y++)for(let x=-Math.ceil(r);x<=r;x++)
    if((x+.5)**2+((y+.5)/squash)**2<=r*r)p.blend(x,y,c,a);
}
// Crisp pixel ring; dashes>0 breaks it into rotating segments as it fades.
function ring(p,r,w,c,a,dashes=0,spin=0,squash=1){
  if(r<1||a<=.02)return;
  const R=Math.ceil(r+1);
  for(let y=-R;y<=R;y++)for(let x=-R;x<=R;x++){
    const d=Math.hypot(x+.5,(y+.5)/squash);
    if(d>r||d<=r-w)continue;
    if(dashes&&Math.floor(((Math.atan2(y,x)+spin+TAU*2)%TAU)/TAU*dashes*2)%2)continue;
    p.blend(x,y,c,a);
  }
}
// Square spark flying outward with a short two-step tail.
function spark(p,a,dist,size,head,tail,alpha=1){
  const c=Math.cos(a),s=Math.sin(a);
  chunk(p,c*(dist-size*2.4),s*(dist-size*2.4),size-1,tail,alpha*.7);
  chunk(p,c*(dist-size*1.2),s*(dist-size*1.2),size,tail,alpha);
  chunk(p,c*dist,s*dist,size,head,alpha);
}
// Blocky flame tongue: a stack of shrinking squares that sways as it rises.
function tongue(p,x,base,height,width,phase,alpha=1,ramp=FIRE){
  const layers=[[ramp[1],1,1],[ramp[2],.72,.82],[ramp[3],.48,.62],[ramp[4],.24,.40]];
  for(const [color,wk,hk] of layers){
    const h=height*hk;
    for(let y=0;y<h;y+=2){
      const k=y/h,w=Math.round(width*wk*(1-k*.82));
      if(w<1)continue;
      const sway=Math.round(Math.sin(phase+k*3.4)*k*2.4);
      for(let j=0;j<2;j++)for(let i=0;i<w;i++)p.blend(Math.round(x+sway-w/2)+i,base-y-j,color,alpha);
    }
  }
}

// ---- baking ---------------------------------------------------------------
const assets={};
function bake(store,id,category,w,h,anchor,frames,fps,draw,extra={}){
  const columns=6,W=w*columns,H=h*Math.ceil(frames/columns);
  const rgba=new Uint8ClampedArray(w*h*4),sheet=new Uint8Array(W*H*4),frame=createFrame(w,h);
  for(let i=0;i<frames;i++){
    clearFrame(frame);
    draw(painterFor(frame).place(...anchor),i/fps,frames/fps,i/frames);
    composite(frame,rgba,null);
    for(let y=0;y<h;y++)sheet.set(rgba.subarray(y*w*4,(y+1)*w*4),((Math.floor(i/columns)*h+y)*W+(i%columns)*w)*4);
  }
  store[id]={id,category,w,h,anchor,frames,fps,columns,...extra,src:'data:image/png;base64,'+encodePNG(W,H,sheet).toString('base64')};
}

// ---- looping smoke and fire ----------------------------------------------
// Fuel drum: a heavy, billowing grey column.
bake(assets,'drumSmoke','prop-smoke',48,60,[24,54],48,20,(p,t,period)=>{
  cycle(t,period,24,799,r=>1.35+r.next()*.75,(age,life,r,i)=>{
    const k=age/life,x=(r.next()-.5)*7+Math.sin(k*5+i)*2.2+k*k*7;
    const y=-out(k)*(34+r.next()*12);
    const size=(3+r.next()*3+Math.sin(Math.PI*k)*4)*(k>.68?1-(k-.68)/.36:1);
    const tone=1+Math.min(3,Math.floor(k*3.4+r.next()));
    puff(p,x,y,size,SMOKE[tone],SMOKE[tone+1],.95-.35*k);
  });
});
// Burning drum: darker, thinner smoke lifting off the flames.
bake(assets,'trashSmoke','prop-smoke',48,60,[24,54],48,20,(p,t,period)=>{
  cycle(t,period,18,713,r=>1.2+r.next()*.7,(age,life,r,i)=>{
    const k=age/life,x=(r.next()-.5)*8+Math.sin(k*6+i)*2+k*6;
    const y=-k*(30+r.next()*16);
    const size=(2+r.next()*2+Math.sin(Math.PI*k)*4)*(k>.7?1-(k-.7)/.34:1);
    puff(p,x,y,size,SMOKE[k<.35?0:1],SMOKE[k<.35?2:3],.92-.42*k);
    if(k<.16)chunk(p,x,y+1,size*.5,FIRE[1],.8);
  });
});
bake(assets,'trashFire','prop-fire',32,44,[16,34],24,20,(p,t,period)=>{
  const w=TAU*t/period;
  for(const [x,h,wd,ph] of [[-5,11,7,2.1],[5,12,7,4.4],[0,19,11,0]]){
    tongue(p,x,1,h+Math.sin(w*2+ph)*3+Math.sin(w*5+ph)*1.6,wd,w*3+ph);
  }
  chunk(p,0,-1,6,FIRE[4]);chunk(p,0,0,3,FIRE[5]);
  // detached flame squares and embers
  cycle(t,period,9,198,r=>.45+r.next()*.4,(age,life,r)=>{
    const k=age/life,x=(r.next()-.5)*15+Math.sin(k*5+r.next()*6)*2.5,y=-5-k*(18+r.next()*9);
    chunk(p,x,y,(r.next()<.4?4:2.6)*(1-k)+1,FIRE[k<.3?4:k<.6?3:1]);
  });
});
// Flames wrapping a zombie set alight by the burning drum (independent of the
// fire ball's status art). Anchor = zombie foot point; gaps keep it readable.
bake(assets,'engulf','prop-fire',36,48,[18,40],24,18,(p,t,period)=>{
  const w=TAU*t/period;
  disc(p,11,FIRE[2],.20+.06*Math.sin(w*4),.42);
  for(const [x,base,h,wd,ph] of [[-8,0,13,6,0],[8,-1,14,6,2],[-6,-9,9,5,4],[7,-11,10,5,1],[0,1,9,8,3],[0,-18,9,5,5]]){
    tongue(p,x,base,h+Math.sin(w*3+ph*1.7)*3,wd,w*4+ph,.90);
  }
  cycle(t,period,9,551,r=>.4+r.next()*.45,(age,life,r)=>{
    const k=age/life,x=(r.next()-.5)*19,y=-6-r.next()*16-k*17;
    if(k<.55)chunk(p,x,y,3.4*(1-k)+1,FIRE[k<.25?4:2]);
    else puff(p,x,y,4*(1-k)+2,SMOKE[1],SMOKE[3],.75*(1-k)+.2);
  });
});
bake(assets,'engulfEnd','prop-smoke',36,48,[18,40],14,20,(p,t,d,n)=>{
  if(t>.55)return;
  const k=t/.55;
  burst(9,61,(r,i)=>{
    puff(p,(r.next()-.5)*18+(i%2?3:-3)*k,-4-r.next()*18-out(k)*10,(3+r.next()*5)*(1-k),SMOKE[1],SMOKE[3],.9);
  });
});

// ---- blue fire zombies ----------------------------------------------------
const BLUE=pal(['#1f2f4c','#2f4a70','#4b6c94','#7b9cbc','#9ec3d0','#efede4']);
// Only the exposed brain burns, about as modest as the burning-drum fire.
// Anchor = bottom center of the brain.
function brainFire(id,tongues,spread){
  bake(assets,id,'prop-fire',24,28,[12,22],24,18,(p,t,period)=>{
    const w=TAU*t/period;
    for(const [x,h,wd,ph] of tongues)tongue(p,x,0,h+Math.sin(w*3+ph)*1.6+Math.sin(w*5+ph),wd,w*4+ph,.82,BLUE);
    cycle(t,period,3,907,r=>.35+r.next()*.3,(age,life,r)=>{
      const k=age/life,x=(r.next()-.5)*spread,y=-6-k*11;
      chunk(p,x,y,k<.5?2:1,BLUE[k<.4?4:3]);
    });
  });
}
brainFire('brainFireWide',[[-4,7,5,1],[4,7,5,3],[0,11,8,0]],11);
brainFire('brainFireSmall',[[-2,5,4,1],[1,9,6,0]],6);
// Water on the flame: a small hiss of steam and a few drops.
bake(assets,'douse','prop-smoke',32,32,[16,24],12,22,(p,t)=>{
  if(t>=.45)return;
  const k=t/.45;
  burst(4,313,(r,i)=>{
    puff(p,(r.next()-.5)*10,-2-r.next()*3-out(k)*9,(3+r.next()*3)*(1-k*k),SMOKE[5],WATER[4],.95-.4*k);
  });
  burst(6,419,(r,i)=>{
    const a=r.next()*TAU,d=3+out(k)*8;
    if(k<.6)chunk(p,Math.cos(a)*d,Math.sin(a)*d*.6,k<.3?2:1,WATER[3]);
  });
});
// Barely-there wisp off the scorched head.
bake(assets,'sootSmoke','prop-smoke',24,32,[12,26],24,16,(p,t,period)=>{
  cycle(t,period,2,631,.7,(age,life,r,i)=>{
    const k=age/life;
    chunk(p,(r.next()-.5)*6+Math.sin(k*5+i)*1.5,-2-k*11,k<.6?2:1,SMOKE[4],.8*(1-k));
  });
});
bake(assets,'reignite','prop-fire',24,28,[12,22],8,22,(p,t)=>{
  if(t>=.28)return;
  tongue(p,0,0,13*Math.sin(Math.PI*t/.28)+3,8,t*30,1,BLUE);
});

// ---- bottle ---------------------------------------------------------------
// White motion arcs circling the bottle while it spins up (indexed by progress).
bake(assets,'bottleSpin','prop-shatter',40,40,[20,20],12,30,(p,t,d,n)=>{
  for(let j=0;j<2;j++)for(let i=0;i<9;i++){
    const a=n*TAU*2+j*Math.PI-i*.17;
    chunk(p,Math.cos(a)*13,Math.sin(a)*11,i<3?2.4:1.2,WATER[i<4?4:3],1-i*.085);
  }
});
bake(assets,'bottleShatter','prop-shatter',80,80,[40,40],20,24,(p,t)=>{
  if(t>=.70)return;
  if(t<.09){disc(p,11,GLASS[4],.95);ring(p,15,2,GLASS[3],1);}
  if(t<.32)ring(p,8+22*out(t/.32),2,GLASS[3],1-t/.34,t>.14?8:0,t*5);
  // tumbling shards: little rotating slivers with a bright edge
  burst(16,421,(r,i)=>{
    const a=(i+r.next()*.7)*TAU/16,v=55+r.next()*75,life=.38+r.next()*.30;
    if(t>=life)return;
    const [x,y]=fly(0,0,Math.cos(a)*v,Math.sin(a)*v-25,t,130,4);
    const spin=r.next()*TAU+t*(16+r.next()*14)*(i%2?1:-1),len=(2+r.next()*3)*(1-.45*t/life);
    const dx=Math.cos(spin)*len,dy=Math.sin(spin)*len;
    p.line(x-dx,y-dy,x+dx,y+dy,GLASS[1+i%2],1);
    p.line(x-dx,y-dy-1,x,y-1,GLASS[3+i%2],1);
  });
  burst(20,889,(r,i)=>{
    const a=r.next()*TAU,life=.25+r.next()*.4;
    if(t>=life)return;
    const d=(10+r.next()*24)*out(t/life);
    chunk(p,Math.cos(a)*d,Math.sin(a)*d,3*(1-t/life)+1,GLASS[2+i%3]);
  });
});

// ---- water ----------------------------------------------------------------
function splash(id,radius,count,seed){
  const side=2*(radius+26),c=side/2;
  bake(assets,id,'prop-water',side,side,[c,c],24,24,(p,t)=>{
    if(t>=.88)return;
    // wet area: flat disc + hard outer ring = the knockback reach
    const reach=radius*out((t+.03)/.24);
    disc(p,reach,WATER[1],.42*clamp((.62-t)/.34));
    ring(p,reach,3,WATER[3],clamp((.70-t)/.34),t>.34?12:0,t*3);
    ring(p,reach*.66,2,WATER[2],clamp((.46-t)/.25),t>.22?8:0,-t*4);
    // crown of water slabs thrown up from the burst
    if(t<.40){
      const n=Math.round(radius/4);
      for(let i=0;i<n;i++){
        const a=i*TAU/n+.13,d=reach*.82,lift=Math.sin(Math.PI*t/.40)*(i%2?11:7);
        const x=Math.cos(a)*d,y=Math.sin(a)*d;
        for(let k=0;k<3;k++)chunk(p,x-Math.cos(a)*k*3,y-Math.sin(a)*k*3-lift*(1-k*.3),(6-k*1.4)*(1-t/.55),WATER[k?2:3]);
        chunk(p,x,y-lift-2,2,WATER[4]);
      }
    }
    // droplets in every direction, arcing and landing
    burst(count,seed,(r,i)=>{
      const a=r.next()*TAU,far=radius*(.40+.68*r.next()),life=.34+r.next()*.48,k=t/life;
      if(k>=1)return;
      const d=far*out(k),h=Math.sin(Math.PI*k)*(5+r.next()*15),x=Math.cos(a)*d,y=Math.sin(a)*d-h;
      const s=(r.next()<.3?7:4.6)*(1-k*.55);
      chunk(p,x-Math.cos(a)*s,y-Math.sin(a)*s,s-1,WATER[1],.85);
      chunk(p,x,y,s,WATER[2+i%2]);
      if(s>=3)chunk(p,x-1,y-1,1,WATER[4]);
    });
    if(t<.12){disc(p,radius*.34,WATER[4],1-t/.2);chunk(p,0,0,radius*.30,WATER[4]);}
  });
}
splash('waterSplashBig',49,78,1221);
bake(assets,'waterHit','prop-water',48,48,[24,24],12,24,(p,t)=>{
  if(t>=.40)return;
  const k=t/.40;
  ring(p,4+11*out(k),2,WATER[3],1-k);
  burst(10,971,(r,i)=>{
    const a=r.next()*TAU,d=(8+r.next()*10)*out(k);
    chunk(p,Math.cos(a)*d,Math.sin(a)*d-Math.sin(Math.PI*k)*6,4*(1-k)+1,WATER[2+i%3]);
  });
});

// ---- trash bag, flies -----------------------------------------------------
bake(assets,'bagBurst','prop-shatter',96,96,[48,48],22,22,(p,t)=>{
  if(t>=.88)return;
  if(t<.09)disc(p,13,SMOKE[6],.9);
  ring(p,8+28*out(t/.34),2,STINK[3],clamp((.46-t)/.24),t>.18?10:0,t*4);
  burst(14,307,(r,i)=>{ // stink cloud
    const a=(i+r.next())*TAU/14,d=(7+r.next()*22)*out(t/.55),life=.55+r.next()*.3;
    if(t>=life)return;
    const k=t/life;
    puff(p,Math.cos(a)*d,Math.sin(a)*d*.8-k*7,(10+r.next()*9)*(1-k*k),STINK[i%2],STINK[1+i%2+1],.85-.3*k);
  });
  burst(20,733,(r,i)=>{ // torn bag scraps and litter
    const a=r.next()*TAU,v=45+r.next()*80,life=.42+r.next()*.4;
    if(t>=life)return;
    const [x,y]=fly(0,0,Math.cos(a)*v,Math.sin(a)*v-55,t,190,3.4);
    const flat=Math.abs(Math.sin(t*19+i));
    const c=i%5===0?DUST[2]:i%3===0?SMOKE[5]:SMOKE[6];
    chunk(p,x,y,3+flat*4*(1-t/life),c);
  });
});
bake(assets,'flySting','prop-shatter',24,24,[12,12],7,28,(p,t)=>{
  if(t>=.20)return;
  const k=t/.20;
  for(let i=0;i<4;i++){const a=i*TAU/4+TAU/8;chunk(p,Math.cos(a)*(2+6*k),Math.sin(a)*(2+6*k),3*(1-k)+1,STINK[3]);}
  if(k<.4)chunk(p,0,0,3,SMOKE[6]);
});

// ---- manhole --------------------------------------------------------------
// Dust kicked off the rim as the foot slips in.
bake(assets,'manholeDust','prop-shatter',64,48,[32,24],14,24,(p,t)=>{
  if(t>=.46)return;
  const k=t/.46;
  ring(p,11+11*out(k),2,DUST[3],1-k,10,0,.6);
  burst(14,149,(r,i)=>{
    const a=(i+r.next()*.6)*TAU/14,d=11+out(k)*(6+r.next()*10);
    puff(p,Math.cos(a)*d,Math.sin(a)*d*.62-k*5,(3+r.next()*4)*(1-k),DUST[2],DUST[3+i%2],.95);
  });
});
// The sewer gulps: a column of murky water jumps out of the hole.
bake(assets,'manholeGulp','prop-water',64,80,[32,56],18,24,(p,t)=>{
  if(t>=.66)return;
  ring(p,8+17*out(t/.3),2,STINK[2],clamp((.42-t)/.22),0,0,.62);
  if(t<.24){
    const h=Math.sin(Math.PI*t/.24)*24;
    for(let y=0;y<h;y+=3)chunk(p,Math.round(Math.sin(y*.7)),-y,9*(1-y/(h*1.5)),STINK[y>h*.65?3:y>h*.3?2:1]);
  }
  burst(22,577,(r,i)=>{
    const a=r.next()*TAU,life=.30+r.next()*.34,k=t/life;
    if(k>=1)return;
    const x=Math.cos(a)*(8+r.next()*19)*out(k),y=Math.sin(a)*9*out(k)-Math.sin(Math.PI*k)*(10+r.next()*26);
    chunk(p,x,y,(r.next()<.3?5:3)*(1-k)+1,STINK[1+i%3]);
  });
});

// ---- banana ---------------------------------------------------------------
// Sweat drops and skid dashes around a flailing zombie (anchor = foot point).
bake(assets,'bananaFlail','prop-water',48,48,[24,40],16,20,(p,t,period)=>{
  cycle(t,period,6,83,.42,(age,life,r,i)=>{
    const k=age/life,side=i%2?1:-1,x=side*(8+k*9),y=-24-Math.sin(Math.PI*k)*7+k*7;
    chunk(p,x,y,k<.7?3:2,WATER[3]);chunk(p,x-side,y-2,1,WATER[4]);
  });
  cycle(t,period,6,211,.34,(age,life,r,i)=>{
    const k=age/life,side=i%2?1:-1,x=side*(7+k*9),y=r.next()*3-1;
    for(let j=0;j<7*(1-k);j++)p.blend(Math.round(x+side*j),Math.round(y),DUST[4],1-k*.6);
  });
});

writeFileSync(new URL('./prop-ambient-assets.js',import.meta.url),
  '// Generated by prop-fx.mjs (pixelfx core).\nwindow.PropAmbientAssets = '+JSON.stringify(assets)+';\n');

// ---- explosions -----------------------------------------------------------
const blasts={};
function explosion(id,radius,frames,seed,{fireBias=false,shake}){
  const side=2*(radius+24),c=side/2;
  bake(blasts,id,'prop-explosion',side,side,[c,c],frames,24,(p,t,duration)=>{
    const end=(frames-3)/24;
    if(t>=end)return;
    const reach=radius*out((t+.025)/.22),T=t/end;
    // 1) area: tinted disc and hard ring that stops exactly at the blast radius
    disc(p,reach,FIRE[fireBias?2:3],.34*clamp((.50-t)/.32));
    ring(p,reach,4,FIRE[fireBias?2:4],clamp((.55-t)/.24),t>.30?14:0,t*2.6);
    ring(p,reach+2,1,FIRE[5],clamp((.26-t)/.12));
    ring(p,reach*.68,2,FIRE[2],clamp((.34-t)/.18),t>.16?9:0,-t*3);
    // 2) square smoke left drifting after the fire
    burst(Math.round(radius*.46),seed+5,(r,i)=>{
      const born=.10+r.next()*.20,age=t-born,life=end-born-r.next()*.22;
      if(age<0||age>=life)return;
      const k=age/life,a=r.next()*TAU,d=radius*(.14+.62*r.next())*(.6+.4*out(k));
      const size=(radius*.14+radius*.16*r.next())*(k<.2?.7+k*1.5:1-(k-.2)/.82);
      const tone=Math.min(3,Math.floor(r.next()*2+k*2));
      puff(p,Math.cos(a)*d,Math.sin(a)*d*.86-k*radius*.24,size,SMOKE[tone],SMOKE[tone+2],.96-.30*k);
    });
    // 3) fireball: stepped squares, cream -> yellow -> orange -> red
    burst(Math.round(radius*.52),seed+11,(r,i)=>{
      const born=r.next()*.09,age=t-born,life=.22+r.next()*.30;
      if(age<0||age>=life)return;
      const k=age/life,a=r.next()*TAU,d=radius*(.05+.55*Math.sqrt(r.next()))*out(age/.22);
      const size=(radius*.19+radius*.20*r.next())*(1-.72*k);
      const step=k<.14?5:k<.32?4:k<.55?3:k<.78?2:1;
      puff(p,Math.cos(a)*d,Math.sin(a)*d-k*radius*.12,size,FIRE[Math.max(0,step-1)],FIRE[step]);
    });
    // 4) sparks to the rim
    burst(Math.round(radius*.40),seed+29,(r,i)=>{
      const a=(i+r.next()*.8)*TAU/Math.round(radius*.40),life=.24+r.next()*.34;
      if(t>=life)return;
      const k=t/life,d=radius*(.72+.42*r.next())*out(k);
      spark(p,a,d,(r.next()<.3?4:3)*(1-k*.65),FIRE[k<.4?5:4],FIRE[k<.5?3:1]);
    });
    // 5) burning drum only: blobs of fire land around the area and flicker
    if(fireBias&&t>.12)burst(18,seed+47,(r,i)=>{
      const a=(i+r.next()*.7)*TAU/18,d=radius*(.30+.66*r.next()),life=.50+r.next()*.45;
      const k=(t-.12)/life,land=.34;
      if(k>=1)return;
      const travel=clamp(k/land),x=Math.cos(a)*d*travel,y=Math.sin(a)*d*travel-Math.sin(Math.PI*travel)*18;
      if(k<land){spark(p,a,d*travel,3.4,FIRE[4],FIRE[2]);return;}
      const left=1-(k-land)/(1-land);
      tongue(p,Math.round(x),Math.round(y)+3,4+9*left+Math.sin(t*26+i)*2,3+4*left,t*20+i);
    });
    // 6) barrel pieces (lids, staves) spinning out
    burst(8,seed+61,(r,i)=>{
      const a=r.next()*TAU,v=radius*(2+r.next()*1.6),life=.45+r.next()*.3;
      if(t>=life)return;
      const [x,y]=fly(0,0,Math.cos(a)*v,Math.sin(a)*v*.7-radius*1.7,t,radius*5.5,3);
      const s=t*(18+i*2),len=2.5+r.next()*2;
      for(let k=-1;k<=1;k++)chunk(p,x+Math.cos(s)*len*k,y+Math.sin(s)*len*k,2.6,SMOKE[i%2?0:2]);
    });
    // opening flash sits over everything for the first frames
    if(t<.045){disc(p,radius*.50,FIRE[5],1);ring(p,radius*.62,3,FIRE[4],1);}
    else if(t<.085){disc(p,radius*.34,FIRE[4],.95);chunk(p,0,0,radius*.34,FIRE[5]);}
  },{shake});
}
explosion('drum-explosion',64,36,1430,{shake:{amplitude:2,duration:190}});
explosion('burnDrum-explosion',52,38,2210,{fireBias:true,shake:{amplitude:2,duration:160}});
writeFileSync(new URL('./prop-drum-fx-assets.js',import.meta.url),
  '// Generated by prop-fx.mjs (pixelfx core).\nwindow.PropExplosionAssets = Object.assign(window.PropExplosionAssets || {}, '+
  JSON.stringify({drum:blasts['drum-explosion'],burnDrum:blasts['burnDrum-explosion']})+');\n');
