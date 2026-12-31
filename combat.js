(() => {
  'use strict';

  const BLOOD_STAIN_LIFETIME_MS = 12000;
  const BLOOD_STAIN_FADE_FROM_MS = 8500;
  const HIT_REACTION_DELAY_MS = 65;
  const MAX_ACTIVE_EFFECTS = 320;

  // One physical-contact FX; damage, blood, knockback and corpse rendering are independent.
  // No test projectile creation, weapon selection, or auto-fire state.
  class CombatEffects {
    constructor({ canvas, styles, getZombies, getBounds, getBloodOrigin,
      onZombieHitFlash, onZombieKnockback, onShake = () => {},
      onPrimaryAttack = () => false, onMoveTarget = () => {}, onZombieKilled = () => {},
      getDeathRemains = () => null, selectBloodAsset = () => null }) {
      this.bloodAssets = window.BloodGameAssets;
      this.impactAsset = window.KineticImpactAsset;
      this.styles = styles;
      this.canvas = canvas;
      Object.assign(this,{getZombies,getBounds,getBloodOrigin,onZombieHitFlash,
        onZombieKnockback,onShake,onPrimaryAttack,onMoveTarget,onZombieKilled,getDeathRemains,selectBloodAsset});
      this.effects = [];
      this.bloodStains = [];
      this.deathRemains = [];
      this.hitReactions = [];
    }

    async load() {
      const assets=[...this.bloodAssets,this.impactAsset];
      await Promise.all(assets.filter(asset=>!asset.image).map(asset=>new Promise((resolve,reject)=>{
        const image=new Image();
        image.onload=()=>{asset.image=image;resolve();};
        image.onerror=()=>reject(new Error('이미지 로드 실패: '+asset.id));
        image.src=asset.file&&location.protocol!=='file:'?asset.file:asset.src;
      })));
    }

    setupControls() {
      // Native mouse buttons are independent: right-click kicks even while left is held.
      this.canvas.addEventListener('contextmenu',event=>event.preventDefault());
      const aim=event=>{
        const rect=this.canvas.getBoundingClientRect();
        return {x:(event.clientX-rect.left)*this.canvas.width/rect.width,
          y:(event.clientY-rect.top)*this.canvas.height/rect.height};
      };
      this.canvas.addEventListener('mousedown',event=>{
        if(event.button!==0&&event.button!==2)return;
        event.preventDefault();
        if(document.activeElement?.tagName==='SELECT')document.activeElement.blur();
        if(event.button===0)this.onMoveTarget(aim(event));
        else this.onPrimaryAttack(performance.now(),aim(event));
      });
      this.canvas.addEventListener('mousemove',event=>{
        if(event.buttons&1)this.onMoveTarget(aim(event));
      });
    }

    addEffect(asset, x, y, time, rotation = 0) {
      if (!asset) return;
      if (this.effects.length >= MAX_ACTIVE_EFFECTS) this.effects.shift();
      this.effects.push({ asset, x, y, start: time, rotation });
    }

    // Only the two drum explosions may displace the camera.
    addDrumExplosion(kind,asset,x,y,time){
      this.addEffect(asset,x,y,time);
      if((kind==='drum'||kind==='messyDrumFire')&&asset?.shake)this.onShake(time,asset.shake);
    }

    // Physical contact only. Call once from the event owner, never from an
    // explosion, environmental damage, or a second participant's reaction.
    contactImpact(x,y,time) {
      this.addEffect(this.impactAsset,x,y,time);
    }

    boundsFor(zombie) {
      return this.getBounds(zombie);
    }

    zombieCenter(zombie) {
      const b = this.boundsFor(zombie);
      return { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 };
    }

    // HP loss is the sole entry point for zombie injury. A real damaging
    // physical contact emits one square impact; all other causes omit it.
    // At impact: red contour (and a short hit stop for impulse hits).
    // At +65ms: blood spray and optional directional knockback; then bleeding.
    damageZombie(zombie, damage, hitX, hitY, time, {
      cause='other', contact=false, impulse=null, suppressBlood=false
    }={}) {
      if ((zombie.jumper&&cause!=='soccer'&&cause!=='fly') || zombie.hp <= 0 || zombie.escaped || !(damage > 0) || !Number.isFinite(damage)) return false;
      if (zombie.blueFire && time >= zombie.blueFire.dousedUntil) damage *= .5;
      const previousHp=zombie.hp;
      zombie.hp = Math.max(0, zombie.hp - damage);
      if(zombie.hp===previousHp)return false;
      // Permanent per-life history, recorded only on real HP loss.
      if(zombie.elite&&cause!=='bottle'&&cause!=='glass')zombie.nonBottleDamage=true;
      if (zombie.hp < 1e-7) zombie.hp = 0;
      zombie.firstDamageAt??=time;
      zombie.lastDamageAt=time;
      if(contact)this.contactImpact(hitX,hitY,time);
      window.GameRendering.markActionFeedback(zombie,'hurt',time);
      if(impulse||zombie.hp===0)this.onZombieHitFlash(zombie,time);
      const blood = suppressBlood&&zombie.hp>0?null:(this.selectBloodAsset(zombie,this.bloodAssets) ||
        this.bloodAssets[Math.floor(Math.random() * this.bloodAssets.length)]);
      zombie.suppressBleeding=!blood;
      if (zombie.hp === 0) {
        zombie.deathCause=cause;
        zombie.deathBloodAsset = blood;
        zombie.deathDirection={dx:impulse?.dx||0,dy:impulse?.dy||0};
      }
      const origin = this.getBloodOrigin(zombie, hitX, hitY);
      const startAt=time+HIT_REACTION_DELAY_MS;
      zombie.bleedReadyAt=blood?startAt+blood.frames*1000/blood.fps:startAt;
      this.hitReactions.push({
        zombie, impulse, blood, offsetX: origin.x-zombie.x, offsetY: origin.y-zombie.y, startAt
      });
      return true;
    }

    areaDamage(primary, x, y, spec, time, options={}) {
      if (!spec.areaRadius) return;
      for (const other of this.getZombies()) {
        if (other === primary || other.hp <= 0 || other.escaped) continue;
        const box = this.boundsFor(other);
        const hitX = Math.max(box.left, Math.min(box.right, x));
        const hitY = Math.max(box.top, Math.min(box.bottom, y));
        const distance = Math.hypot(hitX - x, hitY - y);
        if (distance > spec.areaRadius) continue;
        const center = this.zombieCenter(other);
        const dx = center.x - x, dy = center.y - y, length = Math.hypot(dx,dy) || 1;
        const damage = spec.areaDamage * (1 - .45 * distance / spec.areaRadius);
        const impulse=options.impulse?.(other,hitX,hitY,dx/length,dy/length)??null;
        // Area effects are never physical-contact impacts; their own visual
        // may be submitted once at the origin or once per actually hit target.
        if(this.damageZombie(other,damage,hitX,hitY,time,{cause:options.cause,impulse})){
          if(options.impactAsset)this.addEffect(options.impactAsset,hitX,hitY,time);
          if(options.onHit&&other.hp>0)options.onHit(other,hitX,hitY,dx/length,dy/length);
        }
      }
    }

    applyPendingHitReactions(time) {
      const due=this.hitReactions.filter(r=>time>=r.startAt);
      this.hitReactions=this.hitReactions.filter(r=>time<r.startAt);
      const touched=new Set();
      for(const {zombie,impulse,blood,offsetX,offsetY,startAt} of due){
        if(zombie.escaped||zombie.deathFinished)continue;
        // Rapid repeated damage restarts a single spray for this target;
        // never stack a spray on top of its ongoing bleeding animation.
        this.effects=this.effects.filter(fx=>fx.bloodOwner!==zombie);
        if(blood){
          this.addEffect(blood,zombie.x+offsetX,zombie.y+offsetY,time);
          this.effects.at(-1).bloodOwner=zombie;
          zombie.bleedReadyAt=Math.max(zombie.bleedReadyAt||0,time+blood.frames*1000/blood.fps);
        }
        if(impulse)this.onZombieKnockback(zombie,impulse.dx,impulse.dy,startAt,impulse.distance,impulse.duration);
        touched.add(zombie);
      }
      for(const z of touched)if(z.hp===0&&!z.knockback)this.finishZombieDeath(z,time);
    }

    finishZombieDeath(zombie, time) {
      if (zombie.hp !== 0 || zombie.knockback || !zombie.deathBloodAsset || this.hitReactions.some(r=>r.zombie===zombie)) return;
      // Snapshot the post-knockback location exactly once, independent of
      // the reused zombie slot. Blood persists well after the corpse crumbles.
      const asset = zombie.deathBloodAsset;
      delete zombie.deathBloodAsset;
      zombie.deathFinished=true;
      const box = this.getBounds(zombie);
      this.bloodStains.push({ asset, x: (box.left + box.right) / 2,
        y: box.bottom - 2, start: time });
      const remains=this.getDeathRemains(zombie,time);
      if(remains)this.deathRemains.push(remains);
      const cause=zombie.deathCause;
      delete zombie.deathCause;
      this.onZombieKilled(zombie,cause,time);
    }

    update(time) {
      this.effects=this.effects.filter(fx=>time-fx.start<fx.asset.frames*1000/fx.asset.fps);
      this.bloodStains=this.bloodStains.filter(stain=>time-stain.start<BLOOD_STAIN_LIFETIME_MS);
      this.deathRemains=this.deathRemains.filter(d=>time-d.start<ZombieDeathEffects.LIFETIME);
    }

    submitAsset(renderer,asset,frame,x,y,rotation=0) {
      if(!asset?.image)return;
      renderer.submit({
        assetType:asset.category,source:asset.image,
        sourceRect:{x:(frame%asset.columns)*asset.w,y:Math.floor(frame/asset.columns)*asset.h,width:asset.w,height:asset.h},
        x,y,anchorX:asset.anchor[0],anchorY:asset.anchor[1],rotation
      });
    }

    submitEffect(renderer, fx, time) {
      const asset=fx.asset,elapsed=Math.max(0,time-fx.start);
      if(elapsed>=asset.frames*1000/asset.fps)return;
      const frame=Math.min(Math.floor(elapsed*asset.fps/1000),asset.frames-1);
      this.submitAsset(renderer,asset,frame,fx.x,fx.y,fx.rotation||0);
    }

    submitBloodStain(renderer, stain, time) {
      const asset = stain.asset, frame = asset.stainFrame;
      const opacity=Math.max(0,Math.min(1,(BLOOD_STAIN_LIFETIME_MS-(time-stain.start))/(BLOOD_STAIN_LIFETIME_MS-BLOOD_STAIN_FADE_FROM_MS)));
      if(opacity<=0)return;
      renderer.submit({
        assetType: 'blood-stain', source: asset.image,
        sourceRect: { x: (frame % asset.columns) * asset.w, y: Math.floor(frame / asset.columns) * asset.h,
          width: asset.w, height: asset.h },
        x: stain.x, y: stain.y, anchorX: asset.anchor[0], anchorY: asset.anchor[1],opacity
      });
    }

    submit(renderer, time, collapseTime=time) {
      for (const stain of this.bloodStains) this.submitBloodStain(renderer, stain,time);
      for (const remains of this.deathRemains) {
        // On a clear, finish only the already-started visual collapse. Keep
        // the scene clock, settled corpses, blood, and dust frozen at clear.
        const end=remains.start+ZombieDeathEffects.COLLAPSE_MS;
        const poseTime=remains.start<=time&&time<end?Math.max(time,Math.min(collapseTime,end)):time;
        ZombieDeathEffects.submit(renderer,remains,poseTime);
      }
      for (const fx of this.effects) this.submitEffect(renderer, fx, time);
    }
  }

  window.CombatEffects = CombatEffects;
})();
