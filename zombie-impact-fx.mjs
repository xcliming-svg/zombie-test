// Original zombie ball impact, authored with the local pixelfx Painter and seeded math.
// No stock pixelfx effect is imported. See docs/pixelfx/LICENSE for the toolkit license.
import { fit, Rng, TAU, clamp, ease } from "./docs/pixelfx/src/core/index.js";

export const meta = {
  name: "Kinetic square fragments",
  desc: "A compact white flash and a dense spread of square pixel fragments.",
  tags: ["impact", "hit", "one-shot"],
  size: [60, 60], origin: [30, 30], duration: 0.4, fps: 30, loop: false,
  options: {
    palette: ["#301F2B", "#98433F", "#C28A53", "#F8CC33", "#FFE29B", "#FFF4F5"],
    seed: 113
  }
};

const diamond = (p, x, y, r, color) =>
  p.poly([[x, y-r], [x+r, y], [x, y+r], [x-r, y]], color);

export function draw(p, t, o) {
  if (t < 0 || t >= meta.duration) return;
  const C=fit(o.palette,6), rng=new Rng(o.seed);
  if(t<0.10) {
    const u=clamp(t/0.10);
    const r=t<0.034?6:t<0.067?8:4;
    p.poly([[-r,-2],[-3,-r],[2,-r],[r,-3],[r,2],[3,r],[-2,r],[-r,3]], C[2]);
    p.rect(-r+2,-r+2,2*r-4,2*r-4,C[4]);
    diamond(p,0,0,Math.max(1,5-3*u),C[5]);
  }
  for(let i=0;i<36;i++){
    const a=(i+rng.range(-0.35,0.35))*TAU/36, travel=rng.range(13,25);
    const delay=i<16?0:rng.range(0.025,0.075), life=rng.range(0.18,0.31);
    const initial=rng.range(3,7), chunky=i%3===0;
    const u=(t-delay)/life;
    if(u<0||u>=1) continue;
    const d=initial+(travel-initial)*ease.outCubic(u);
    const x=Math.round(Math.cos(a)*d),y=Math.round(Math.sin(a)*d+u*u*2);
    const size=chunky?(u<0.3?3:u<0.7?2:1):(u<0.35&&i%2?2:1);
    const col=u<0.30?C[5]:u<0.65?C[4]:u<0.83?C[3]:C[2];
    p.rect(x,y,size,size,col);
    if(size>=3) {
      p.line(x,y+size-1,x+size-1,y+size-1,C[2]);
      p.px(x,y,C[5]);
    }
    if(!chunky&&u<0.45) p.px(x-Math.round(Math.cos(a)*3),y-Math.round(Math.sin(a)*3),C[3]);
  }
}
