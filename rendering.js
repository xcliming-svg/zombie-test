(() => {
  'use strict';

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const byte = value => Math.round(clamp(value, 0, 255));
  const colorKey = (r, g, b) => (r << 16) | (g << 8) | b;
  const neighbors = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  // One scene light for all solid world objects. Colors remain in the existing
  // world palette. Coordinates describe the light in screen/world space.
  const WORLD_LIGHT = Object.freeze({lightX:.35,lightY:1,bright:13,dark:-16,castX:-.47,castY:-.37,shadow:27,fringe:13,contactOuter:30,contactInner:52});

  function makeCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  function sourceSize(source) {
    return {
      width: source.naturalWidth || source.width,
      height: source.naturalHeight || source.height
    };
  }

  function readRaster(source, rect) {
    const canvas = makeCanvas(rect.width, rect.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(source, rect.x, rect.y, rect.width, rect.height,
      0, 0, rect.width, rect.height);
    return { canvas, pixels: ctx.getImageData(0, 0, rect.width, rect.height) };
  }

  function opaqueBounds(imageData) {
    const { data, width, height } = imageData;
    let left = width, right = 0, top = height, bottom = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4 + 3] === 0) continue;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x + 1);
        bottom = Math.max(bottom, y + 1);
      }
    }
    const empty = right <= left || bottom <= top;
    return empty
      ? { left: 0, top: 0, right: width, bottom: height, empty: true }
      : { left, top, right, bottom, empty: false };
  }

  // Shadow-free source art provides the actual lower silhouette. The supplied
  // shadowed atlas references use a tight, ~40% alpha contact silhouette.
  // Build the same kind of pixel mask for *every* casting frame; no per-type
  // oval or differently coloured shadow. Each pixel is drawn just once.
  function groundShadowRuns(imageData, pad=0) {
    const {data,width,height}=imageData, bottoms=new Array(width).fill(-1);
    let bottom=0,left=width,right=0;
    for(let x=0;x<width;x++)for(let y=height-1;y>=0;y--){
      if(data[(y*width+x)*4+3]<128)continue;
      bottoms[x]=y+1;bottom=Math.max(bottom,y+1);
      left=Math.min(left,x);right=Math.max(right,x+1);break;
    }
    if(right<=left)return [];
    const depth=clamp(Math.round((right-left)*.16),3,7);
    const rows=new Map();
    const put=(x,y,level)=>{
      let row=rows.get(y);if(!row)rows.set(y,row=new Map());
      row.set(x,Math.max(level,row.get(x)||0));
    };
    let contactLeft=width,contactRight=-1;
    for(let x=left;x<right;x++){
      const y=bottoms[x];
      if(y<0||y<bottom-depth)continue;
      // Contour-hugging shadow, one native pixel thick at the base,
      // with a single surrounding row for soft ambient occlusion.
      for(let dx=-1;dx<=1;dx++){put(x+dx,y,1);put(x+dx,y+1,1);}
      put(x,y,2);
      if(y>=bottom-1){contactLeft=Math.min(contactLeft,x);contactRight=Math.max(contactRight,x);}
    }
    // Fill only the space between actual low contacts (feet, wheels, legs).
    // The underlying ground never detaches from the visible base.
    for(let x=contactLeft;x<=contactRight;x++){
      put(x,bottom-1,2);put(x,bottom,2);put(x,bottom+1,1);
    }
    const runs=[];
    for(const [y,row] of rows){
      const xs=[...row.keys()].sort((a,b)=>a-b);
      let start=xs[0],end=start+1,level=row.get(start);
      for(let i=1;i<xs.length;i++){
        const x=xs[i],l=row.get(x);
        if(x!==end||l!==level){runs.push([start-pad,y-pad,end-start,level]);start=x;level=l;}
        end=x+1;
      }
      runs.push([start-pad,y-pad,end-start,level]);
    }
    return runs;
  }

  // Ground-plane objects (e.g. a prone rotating prop) occupy their full
  // actual opaque silhouette, not just the bottom row of an upright sprite.
  function flatGroundShadowRuns(imageData){
    const {data,width,height}=imageData, stride=width+2;
    const mask=new Uint8Array(stride*(height+2));
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      if(data[(y*width+x)*4+3]<128)continue;
      const i=(y+1)*stride+x+1;
      mask[i]=2;
      for(const j of [i-1,i+1,i-stride,i+stride])mask[j]=Math.max(mask[j],1);
    }
    const runs=[];
    for(let y=0;y<height+2;y++)for(let x=0;x<stride;){
      const level=mask[y*stride+x];if(!level){x++;continue;}
      const start=x++;
      while(x<stride&&mask[y*stride+x]===level)x++;
      runs.push([start-1,y-1,x-start,level]);
    }
    return runs;
  }

  // Cache alpha rows once per native styled frame. The projection uses the
  // original lower contact and compresses height into the ground plane.
  function shadowGeometry(imageData,pad=0){
    const bounds=opaqueBounds(imageData),rows=[];
    if(bounds.empty)return {rows,bounds};
    for(let y=bounds.top;y<bounds.bottom;y++){
      for(let x=bounds.left;x<bounds.right;){
        if(imageData.data[(y*imageData.width+x)*4+3]<128){x++;continue;}
        const start=x++;
        while(x<bounds.right&&imageData.data[(y*imageData.width+x)*4+3]>=128)x++;
        rows.push([start-pad,y-pad,x-start]);
      }
    }
    return {rows,bounds:{left:bounds.left-pad,right:bounds.right-pad,top:bounds.top-pad,bottom:bounds.bottom-pad}};
  }
  function projectedShadowRuns(geometry,frameWidth,depth,flipX,mode){
    if(!geometry||!geometry.rows.length||!mode.shadow)return [];
    const bounds=geometry.bounds,span=bounds.bottom-bounds.top;
    depth=clamp(Math.round(depth),1,Math.max(1,span-1));
    const cells=new Map();
    const put=(x,y,level)=>{
      let row=cells.get(y);if(!row)cells.set(y,row=new Map());
      row.set(x,Math.max(row.get(x)||0,level));
    };
    for(const [left,y,width] of geometry.rows){
      const t=bounds.bottom-1-y,ground=Math.min(t,depth),height=Math.max(0,t-depth);
      const sx=Math.round(height*mode.castX);
      const sy=Math.round(-ground*.45+height*mode.castY);
      const baseX=flipX?frameWidth-left-width:left;
      const baseY=bounds.bottom-1+sy;
      for(let x=baseX+sx;x<baseX+sx+width;x++){
        put(x,baseY,mode.shadow);
        // A single native-pixel penumbra, never a blurred or detached oval.
        if(mode.fringe)for(const [dx,dy] of neighbors)put(x+dx,baseY+dy,mode.fringe);
      }
    }
    const runs=[];
    for(const [y,row] of cells){
      const xs=[...row.keys()].sort((a,b)=>a-b);
      let start=xs[0],end=start+1,level=row.get(start);
      for(let i=1;i<xs.length;i++){
        const x=xs[i],l=row.get(x);
        if(x!==end||l!==level){runs.push([start,y,end-start,level]);start=x;level=l;}
        end=x+1;
      }
      runs.push([start,y,end-start,level]);
    }
    return runs;
  }

  function analyzeReference(image) {
    const size = sourceSize(image);
    const { pixels } = readRaster(image, { x: 0, y: 0, ...size });
    const { data, width, height } = pixels;
    const palette = new Map();
    const edges = new Map();
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (data[i + 3] < 240) continue;
        const rgb = [data[i], data[i + 1], data[i + 2]];
        const key = colorKey(...rgb);
        palette.set(key, rgb);
        if (neighbors.some(([dx, dy]) => {
          const nx = x + dx, ny = y + dy;
          return nx < 0 || nx >= width || ny < 0 || ny >= height
            || data[(ny * width + nx) * 4 + 3] === 0;
        })) edges.set(key, (edges.get(key) || 0) + 1);
      }
    }
    let outline = [48, 31, 43];
    let count = 0;
    for (const [key, occurrences] of edges) {
      if (occurrences > count) {
        count = occurrences;
        outline = palette.get(key);
      }
    }
    return { palette: Array.from(palette.values()), outline };
  }

  // One world-wide tone transform, applied to both entire source palettes.
  // Very small chroma/temperature correction preserves the original town
  // neutral stone, asphalt and earth colors rather than matching to zombie green.
  function worldTone(rgb) {
    const [r,g,b]=rgb,y=.2126*r+.7152*g+.0722*b;
    const warmth=4*(y/255)*(1-y/255);
    return rgb.map((v,i)=>byte(y+(v-y)*.97+[1.5,0,-1.5][i]*warmth));
  }
  function rgbFromHex(hex) {
    if(!/^#?[0-9a-f]{6}$/i.test(hex))throw new Error('Invalid palette color '+hex);
    const n=parseInt(hex.replace('#',''),16);
    return [(n>>16)&255,(n>>8)&255,n&255];
  }
  function buildWorldPalette(zombiePalette,townPalette,playerPalette=[]) {
    if(!Array.isArray(townPalette)||!townPalette.length)throw new Error('Ruined Town palette source is required');
    const town=townPalette.map(v=>typeof v==='string'?rgbFromHex(v):v.slice());
    const zombies=zombiePalette.map(v=>v.slice());
    const players=Array.from(new Map(playerPalette.map(v=>[colorKey(...v),v.slice()])).values());
    const sourceMap=new Map(),colors=new Map();
    for(const raw of [...zombies,...town,...players]){
      const adjusted=worldTone(raw);
      sourceMap.set(colorKey(...raw),adjusted);
      colors.set(colorKey(...adjusted),adjusted);
    }
    return {colors:[...colors.values()],sourceMap,adjustedKeys:colors,zombieSource:zombies,townSource:town,playerSource:players};
  }
  // OKLab perceptual color distance: neutral stone stays neutral, blue remains
  // blue, and luminance/contrast is less distorted than a zombie-only RGB search.
  function colorLab(rgb) {
    const [r,g,b]=rgb.map(v=>{const s=v/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;});
    const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b);
    const m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b);
    const q=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
    return [.2104542553*l+.793617785*m-.0040720468*q,
      1.9779984951*l-2.428592205*m+.4505937099*q,
      .0259040371*l+.7827717662*m-.808675766*q];
  }

  // Every current/future asset uses the identical color pipeline. Type
  // profiles control only silhouette, layering, shadow and purposeful FX
  // ramps/darkening, never a separate target palette or quantization strength.
  const DEFAULT_PROFILE = Object.freeze({
    brightness: 0,
    paletteMix: 1,
    outline: 'add',
    outlineFrom: [],
    castsShadow: true,
    receivesLight: true
  });
  // Native blood colors are fixed; attack white keeps the existing world-palette mapping.
  const COMBAT_COLORS=Object.freeze({attack:'#efede4',hurt:'#d00001',bloodMid:'#b60004',hpTrack:'#550208'});
  // A world-palette gold, deliberately distinct from white attack/red hurt.
  const PROP_BOUNDARY_COLOR='#d6b23c';
  const TYPE_PROFILES = {
    zombie: { outline: 'none' },
    'zombie-remains': { outline:'none', pixelDissolve:true },
    'zombie-dust': { outline:'none', castsShadow:false, transientFrame:true },
    background: { outline: 'none', castsShadow:false },
    vehicle: { outline: 'add' },
    'vehicle-smoke': { outline: 'none', castsShadow: false },
    // Keep the original actor palette and ground shadow, without directional shading.
    player: { outline: 'replace', outlineFrom: [[12, 10, 7]], receivesLight:false },
    'interactive-prop': { outline: 'replace', outlineFrom: [[0,0,0]], replaceBoundary: true },
    'blood-hit': { outline: 'none', renderLayer: 3, castsShadow: false, bloodColor:true },
    'blood-stain': { outline: 'none', renderLayer: -1, castsShadow: false, bloodColor:true },
    'kinetic-impact': { outline: 'none', renderLayer: 2, castsShadow: false },
    ui: {outline:'none', castsShadow:false}
  };

  const DISSOLVE_STEPS=10;
  function pixelDissolveRank(x,y,width,height){
    // Wind-biased, deterministic native-pixel erosion. The dust emitter
    // uses this same rank so fragments are released when their pixel breaks.
    let h=Math.imul(x+17,0x45d9f3b)^Math.imul(y+31,0x27d4eb2d)^Math.imul(width+height,0x9e3779b1);
    h=Math.imul(h^(h>>>16),0x85ebca6b);h=(h^(h>>>13))>>>0;
    const noise=h/4294967296;
    return 1+Math.min(DISSOLVE_STEPS-1,Math.floor((noise*.65+(x+.5)/width*.35)*DISSOLVE_STEPS));
  }

  class AssetStyleSystem {
    constructor(referenceZombieImage,townPalette=window.RuinedTownPaletteSource,playerImages=[]) {
      const reference = analyzeReference(referenceZombieImage);
      this.worldPalette=buildWorldPalette(reference.palette,townPalette,playerImages.flatMap(img=>analyzeReference(img).palette));
      this.referencePalette=this.worldPalette.colors;
      this.paletteLabs=this.referencePalette.map(colorLab);
      this.outlineColor=this.mapWorldColor(reference.outline);
      this.profiles = new Map();
      this.colorCache = new Map();
      this.frameCache = new WeakMap();
      this.transientFrameCache = new WeakMap();
      this.litColorCache=new Map();
      for (const [type, profile] of Object.entries(TYPE_PROFILES)) this.registerType(type, profile);
    }

    // 종류가 추가되면 프로필 하나만 등록한다. 미등록 종류에도 DEFAULT_PROFILE이 자동 적용된다.
    registerType(type, profile = {}) {
      // Legacy preserve/paletteMix/saturation/contrast flags cannot bypass
      // or independently alter world-wide color grading.
      const {preserve,paletteMix,saturation,contrast,...settings}=profile;
      this.profiles.set(type, { ...DEFAULT_PROFILE, ...settings, paletteMix:1 });
      this.colorCache.clear();
      this.frameCache = new WeakMap();
      this.transientFrameCache = new WeakMap();
    }

    profile(type) {
      return this.profiles.get(type) || DEFAULT_PROFILE;
    }

    combatColor(key){
      const rgb=rgbFromHex(COMBAT_COLORS[key]);
      return key==='attack'?this.mapWorldColor(rgb):rgb;
    }
    cssCombatColor(key){return '#'+this.combatColor(key).map(c=>c.toString(16).padStart(2,'0')).join('');}

    lightColor(rgb,delta){
      if(!delta||colorKey(...rgb)===colorKey(...this.outlineColor))return rgb;
      const key=colorKey(...rgb)+':'+delta;
      let result=this.litColorCache.get(key);
      if(!result){
        // The result is an existing toned world-palette slot, not a new color.
        result=this.nearestPaletteColor(...rgb.map(c=>byte(c+delta)));
        this.litColorCache.set(key,result);
      }
      return result;
    }

    nearestPaletteColor(r,g,b) {
      const target=colorLab([r,g,b]);
      let best=this.referencePalette[0],bestDistance=Infinity;
      for(let i=0;i<this.referencePalette.length;i++){
        const lab=this.paletteLabs[i],dl=(target[0]-lab[0])*1.15,da=target[1]-lab[1],db=target[2]-lab[2];
        const distance=dl*dl+da*da+db*db;
        if(distance<bestDistance){bestDistance=distance;best=this.referencePalette[i];}
      }
      return best;
    }
    mapWorldColor(rgb) {
      const key=colorKey(...rgb);
      // Exact source colors keep their own color slot through the single
      // world transform. Already graded palette pixels remain idempotent.
      return this.worldPalette.sourceMap.get(key)
        ||this.worldPalette.adjustedKeys.get(key)
        ||this.nearestPaletteColor(...worldTone(rgb));
    }
    gradeColor(type,r,g,b) {
      let lut=this.colorCache.get(type);
      if(!lut)this.colorCache.set(type,lut=new Map());
      const key=colorKey(r,g,b);
      if(lut.has(key))return lut.get(key);
      const p=this.profile(type);
      let result;
      if(p.bloodColor){
        // Preserve the loaded, native blood raster's RGB and alpha as-is.
        result=[r,g,b];
      }else if(p.outline==='replace'&&p.outlineFrom.some(c=>c[0]===r&&c[1]===g&&c[2]===b)){
        result=this.outlineColor;
      }else{
        const rgb=[r,g,b].map(c=>byte(c+(p.brightness||0)));
        result=this.mapWorldColor(rgb);
      }
      lut.set(key,result);
      return result;
    }
    cssColor(type,hex){
      return '#'+this.gradeColor(type,...rgbFromHex(hex)).map(c=>c.toString(16).padStart(2,'0')).join('');
    }

    styleRaster(type, imageData, flipX=false, rotation=0, dissolveStep=0, feedback='none') {
      const p = this.profile(type);
      const { width, height, data } = imageData;
      const pad = p.outline === 'add' ? 1 : 0;
      const output = makeCanvas(width + pad * 2, height + pad * 2);
      const ctx = output.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      const dst = ctx.createImageData(output.width, output.height);
      const out = dst.data;
      const stride = output.width;
      const feedbackColor=feedback==='boundary'?this.mapWorldColor(rgbFromHex(PROP_BOUNDARY_COLOR)):
        feedback==='attack'||feedback==='hurt'?this.combatColor(feedback):null;
      const outline=feedbackColor||this.outlineColor;
      const lighting=WORLD_LIGHT;
      const lit=p.castsShadow&&p.receivesLight!==false&&(lighting.bright||lighting.dark);
      const lightBounds=lit?opaqueBounds(imageData):null;
      const cos=Math.cos(rotation),sin=Math.sin(rotation);
      // Inverse transform the global light into source coordinates; vehicles
      // facing the other way and rotating props keep the same world light.
      const lx=(lighting.lightX*cos+lighting.lightY*sin)*(flipX?-1:1);
      const ly=-lighting.lightX*sin+lighting.lightY*cos;
      const lightBand=(x,y)=>{
        if(!lit||lightBounds.empty)return 0;
        const nx=2*(x+.5-(lightBounds.left+lightBounds.right)/2)/Math.max(1,lightBounds.right-lightBounds.left);
        const ny=2*(y+.5-(lightBounds.top+lightBounds.bottom)/2)/Math.max(1,lightBounds.bottom-lightBounds.top);
        const direction=(nx*lx+ny*ly)/Math.max(.01,Math.abs(lx)+Math.abs(ly));
        // Three restrained, flat pixel-art light bands: highlight, base, shade.
        return direction>.30?lighting.bright:direction<-.30?lighting.dark:0;
      };

      if (pad) {
        // 원본 프레임을 확대하지 않고 투명 바깥 영역에 1 논리 픽셀 외곽선을 생성.
        // 패딩은 프레임 모서리에 닿는 신규 에셋의 외곽선도 잘리지 않게 한다.
        const mask = new Uint8Array(output.width * output.height);
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            if (data[(y * width + x) * 4 + 3] > 127) mask[(y + pad) * stride + x + pad] = 1;
          }
        }
        // 투명한 외부 영역만 flood fill. 내부 구멍의 픽셀은 임의로 덮지 않는다.
        const exterior = new Uint8Array(mask.length);
        const queue = [0];
        exterior[0] = 1;
        for (let head = 0; head < queue.length; head++) {
          const index = queue[head], x = index % stride, y = Math.floor(index / stride);
          for (const [dx, dy] of neighbors) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || nx >= stride || ny < 0 || ny >= output.height) continue;
            const ni = ny * stride + nx;
            if (mask[ni] || exterior[ni]) continue;
            exterior[ni] = 1;
            queue.push(ni);
          }
        }

        for (let y = 0; y < output.height; y++) {
          for (let x = 0; x < stride; x++) {
            const index = y * stride + x;
            if (!exterior[index]) continue;
            let touches = false;
            for (const [dx, dy] of neighbors) {
              const nx = x + dx, ny = y + dy;
              if (nx < 0 || nx >= stride || ny < 0 || ny >= output.height) continue;
              const neighbor = ny * stride + nx;
              if (mask[neighbor]) touches = true;
            }
            if (!touches) continue;
            const i = index * 4;
            out[i] = outline[0]; out[i + 1] = outline[1];
            out[i + 2] = outline[2]; out[i + 3] = 255;
          }
        }
      }

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          if (!data[i + 3] || (dissolveStep&&pixelDissolveRank(x,y,width,height)<=dissolveStep)) continue;
          const index = (y + pad) * stride + x + pad;
          const o = index * 4;
          const isBoundary=(p.replaceBoundary||feedbackColor&&!pad)&&data[i+3]>=240&&neighbors.some(([dx,dy])=>{
            const nx=x+dx,ny=y+dy;
            return nx<0||nx>=width||ny<0||ny>=height||data[(ny*width+nx)*4+3]<128;
          });
          const base = isBoundary?outline:this.gradeColor(type, data[i], data[i + 1], data[i + 2]);
          // Feedback never tints the sprite interior; only its native one-pixel contour.
          const rgb = isBoundary?base:this.lightColor(base,lightBand(x,y));
          out[o] = rgb[0]; out[o + 1] = rgb[1]; out[o + 2] = rgb[2]; out[o + 3] = data[i + 3];
        }
      }
      ctx.putImageData(dst, 0, 0);
      return { canvas: output, pad, contourColor:pad||p.replaceBoundary||feedbackColor?outline:null };
    }

    // 색보정은 에셋 종류별로 항상 적용하며 결과 프레임을 공유한다.
    frame(type, source, sourceRect, flipX=false, rotation=0, dissolveStep=0, feedback='none') {
      const size = sourceSize(source);
      const rect = sourceRect || { x: 0, y: 0, ...size };
      // Prone pixel props have 64 native poses; align their lighting cache
      // to the same angle. Other animated silhouettes keep the compact 16-bin cache.
      const profile=this.profile(type),angleSteps=profile.replaceBoundary?64:16;
      const lit=profile.castsShadow&&profile.receivesLight!==false&&Boolean(WORLD_LIGHT.bright);
      const angle=lit?((Math.round(rotation/(Math.PI*2)*angleSteps)%angleSteps)+angleSteps)%angleSteps:0;
      dissolveStep=profile.pixelDissolve?Math.max(0,Math.min(DISSOLVE_STEPS,Math.trunc(dissolveStep)||0)):0;
      const key = [type, rect.x, rect.y, rect.width, rect.height,lit&&flipX?1:0,angle,dissolveStep,feedback].join(':');
      // Short-lived corpse-erosion and powder frames recycle a bounded
      // cache instead of accumulating every death pose in a long session.
      const transient=Boolean(dissolveStep||profile.transientFrame);
      const cache=transient?this.transientFrameCache:this.frameCache;
      let sourceCache = cache.get(source);
      if (!sourceCache) cache.set(source, sourceCache = new Map());
      let entry = sourceCache.get(key);
      if (!entry) {
        const raster = readRaster(source, rect);
        const render = this.styleRaster(type,raster.pixels,flipX,angle*Math.PI*2/angleSteps,dissolveStep,feedback);
        const cast=this.profile(type).castsShadow;
        const pixels=(cast||dissolveStep)?render.canvas.getContext('2d').getImageData(0,0,render.canvas.width,render.canvas.height):null;
        entry = { ...render, bounds: opaqueBounds(dissolveStep?pixels:raster.pixels), width: rect.width, height: rect.height,
          shadowRuns:cast?groundShadowRuns(pixels,render.pad):[],
          shadowGeometry:cast?shadowGeometry(pixels,render.pad):null,projectedCache:new Map() };
        sourceCache.set(key, entry);
        if(transient&&sourceCache.size>1024)sourceCache.delete(sourceCache.keys().next().value);
      }
      return entry;
    }

    // 타일 시트 전체에 동일한 색보정을 적용한다.
    terrainSheet(source) {
      return this.frame('background', source).canvas;
    }
  }

  // The sprite and its ground-plane shadow share the SAME rotated native
  // pixels and pivot. Never rotate an already projected ground shadow.
  function rotatedRaster(frame,anchorX,anchorY,flipX,rotation,raster=null){
    const pad=frame.pad;
    if(rotation===0){
      const left=-Math.round(anchorX)-pad,top=-Math.round(anchorY)-pad;
      if(!flipX)return {canvas:frame.canvas,left,top};
      raster=raster||makeCanvas(frame.canvas.width,frame.canvas.height);
      raster.width=frame.canvas.width;raster.height=frame.canvas.height;
      const c=raster.getContext('2d');c.imageSmoothingEnabled=false;
      c.save();c.translate(raster.width,0);c.scale(-1,1);c.drawImage(frame.canvas,0,0);c.restore();
      return {canvas:raster,left,top};
    }
    const cos=Math.cos(rotation),sin=Math.sin(rotation);
    const corners=[
      [-pad-anchorX,-pad-anchorY],
      [frame.width+pad-anchorX,-pad-anchorY],
      [frame.width+pad-anchorX,frame.height+pad-anchorY],
      [-pad-anchorX,frame.height+pad-anchorY]
    ].map(([px,py])=>[px*cos-py*sin,px*sin+py*cos]);
    const left=Math.floor(Math.min(...corners.map(p=>p[0])));
    const top=Math.floor(Math.min(...corners.map(p=>p[1])));
    const right=Math.ceil(Math.max(...corners.map(p=>p[0])));
    const bottom=Math.ceil(Math.max(...corners.map(p=>p[1])));
    const w=right-left,h=bottom-top;
    raster=raster||makeCanvas(w,h);
    if(raster.width!==w)raster.width=w;
    if(raster.height!==h)raster.height=h;
    const c=raster.getContext('2d');
    c.clearRect(0,0,w,h);c.imageSmoothingEnabled=false;
    c.save();c.translate(-left,-top);c.rotate(rotation);c.translate(-anchorX,-anchorY);
    if(flipX){c.translate(frame.width,0);c.scale(-1,1);}
    c.drawImage(frame.canvas,-pad,-pad);c.restore();
    return {canvas:raster,left,top};
  }

  // A prone, tiny pixel prop is especially sensitive to centre-only sampling:
  // its one-pixel rim can lose whole texels at oblique angles. Sample pixel
  // coverage on the SAME native grid and select original palette texels only.
  // This is a rasterization rule, not smoothing, scaling or a new outline.
  function flatCoverageRaster(pixels,anchorX,anchorY,flipX,rotation,pad=0){
    const {width:sw,height:sh,data:src}=pixels;
    const ax=anchorX+pad,ay=anchorY+pad,cos=Math.cos(rotation),sin=Math.sin(rotation);
    // Keep the odd-sized sprite's half-pixel centre aligned with the exact
    // unrotated native raster, avoiding a 1px wobble at the cardinal angles.
    const shiftX=anchorX-Math.round(anchorX),shiftY=anchorY-Math.round(anchorY);
    const corners=[[0,0],[sw,0],[sw,sh],[0,sh]].map(([sx,sy])=>{
      const x=(flipX?sw-sx:sx)-ax,y=sy-ay;
      return [x*cos-y*sin+shiftX,x*sin+y*cos+shiftY];
    });
    const left=Math.floor(Math.min(...corners.map(p=>p[0]))+1e-8);
    const right=Math.ceil(Math.max(...corners.map(p=>p[0]))-1e-8);
    const top=Math.floor(Math.min(...corners.map(p=>p[1]))+1e-8);
    const bottom=Math.ceil(Math.max(...corners.map(p=>p[1]))-1e-8);
    const width=right-left,height=bottom-top,N=5;
    const cells=[],sourceSolid=new Set();
    for(let i=0;i<sw*sh;i++)if(src[i*4+3]>=128)sourceSolid.add(i);
    const sourcePoint=(x,y)=>{
      const px=x-shiftX,py=y-shiftY;
      const sx=px*cos+py*sin+ax,sy=-px*sin+py*cos+ay;
      return [flipX?sw-sx:sx,sy];
    };
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const votes=new Map();
      let coverage=0;
      for(let j=0;j<N;j++)for(let i=0;i<N;i++){
        const [sx,sy]=sourcePoint(left+x+(i+.5)/N,top+y+(j+.5)/N);
        const ix=Math.floor(sx),iy=Math.floor(sy);
        if(ix<0||ix>=sw||iy<0||iy>=sh)continue;
        const index=iy*sw+ix;
        if(!sourceSolid.has(index))continue;
        coverage++;votes.set(index,(votes.get(index)||0)+1);
      }
      if(!coverage)continue;
      const [cx,cy]=sourcePoint(left+x+.5,top+y+.5);
      let winner=-1,best=-1,distance=Infinity;
      for(const [index,count] of votes){
        const d=(index%sw+.5-cx)**2+(Math.floor(index/sw)+.5-cy)**2;
        if(count>best||count===best&&d<distance){winner=index;best=count;distance=d;}
      }
      cells.push({index:y*width+x,winner,coverage,distance});
    }
    cells.sort((a,b)=>b.coverage-a.coverage||a.distance-b.distance||a.index-b.index);
    // Preserve the native amount of visible artwork as the sprite rotates,
    // rather than flickering between thicker and thinner silhouettes.
    const target=Math.min(sourceSolid.size,cells.length);
    let selected=new Set(cells.slice(0,target).map(c=>c.index));
    const adjacent=(i,w,h)=>{
      const result=[],x=i%w,y=Math.floor(i/w);
      if(x>0)result.push(i-1);if(x<w-1)result.push(i+1);
      if(y>0)result.push(i-w);if(y<h-1)result.push(i+w);
      return result;
    };
    const components=(set,w,h)=>{
      const unseen=new Set(set),groups=[];
      while(unseen.size){
        const start=unseen.values().next().value,group=[start];unseen.delete(start);
        for(let i=0;i<group.length;i++)for(const n of adjacent(group[i],w,h))
          if(unseen.delete(n))group.push(n);
        groups.push(group);
      }
      return groups.sort((a,b)=>b.length-a.length);
    };
    // A connected source should not become separate floating fragments.
    // Never join intentionally disconnected source shapes.
    if(sourceSolid.size&&components(sourceSolid,sw,sh).length===1&&selected.size){
      const groups=components(selected,width,height);
      if(groups.length>1){
        selected=new Set(groups[0]);
        while(selected.size<target){
          const next=cells.find(c=>!selected.has(c.index)&&adjacent(c.index,width,height).some(n=>selected.has(n)));
          if(!next)break;
          selected.add(next.index);
        }
      }
    }
    const data=new Uint8ClampedArray(width*height*4);
    for(const c of cells)if(selected.has(c.index))data.set(src.subarray(c.winner*4,c.winner*4+4),c.index*4);
    return {width,height,data,left,top};
  }

  // Reapply only an existing contour role to the final rotated silhouette.
  // No added area, alpha change, new color or per-asset outline.
  function restoreRotatedContour(pixels,color){
    if(!color)return;
    const {width,height,data}=pixels;
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const i=(y*width+x)*4;
      if(data[i+3]<240)continue;
      if(neighbors.some(([dx,dy])=>{
        const nx=x+dx,ny=y+dy;
        return nx<0||nx>=width||ny<0||ny>=height||data[(ny*width+nx)*4+3]<128;
      })){
        data[i]=color[0];data[i+1]=color[1];data[i+2]=color[2];
      }
    }
  }

  // Shared native rotation for prone or contoured sprites, with exact
  // quarter-turn texels and coverage-based opaque rasterization at other angles.
  function rotatedNativeRaster(frame,anchorX,anchorY,flipX,rotation,raster=null){
    if(rotation===0)return rotatedRaster(frame,anchorX,anchorY,flipX,rotation,raster);
    const src=frame.canvas.getContext('2d').getImageData(0,0,frame.canvas.width,frame.canvas.height);
    // Keep translucent source sprites on the original rendering path, while
    // repairing any requested contour using the resulting silhouette.
    for(let i=3;i<src.data.length;i+=4)if(src.data[i]!==0&&src.data[i]!==255){
      const pose=rotatedRaster(frame,anchorX,anchorY,flipX,rotation,raster);
      if(frame.contourColor){
        const ctx=pose.canvas.getContext('2d'),pixels=ctx.getImageData(0,0,pose.canvas.width,pose.canvas.height);
        restoreRotatedContour(pixels,frame.contourColor);ctx.putImageData(pixels,0,0);
      }
      return pose;
    }
    const p=flatCoverageRaster(src,anchorX,anchorY,flipX,rotation,frame.pad);
    const canvas=raster||makeCanvas(p.width,p.height);
    if(canvas.width!==p.width)canvas.width=p.width;
    if(canvas.height!==p.height)canvas.height=p.height;
    const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(p.width,p.height);
    pixels.data.set(p.data);restoreRotatedContour(pixels,frame.contourColor);
    ctx.putImageData(pixels,0,0);
    return {canvas,left:p.left,top:p.top};
  }

  class ObjectRenderer {
    constructor({ canvas, styles, width, height, scale = 3, groundHeight = height }) {
      if (scale !== 3) throw new Error('The game camera is fixed at 3x; never change it per viewport or asset.');
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.styles = styles;
      this.width = width;
      this.height = height;
      this.scale = scale;
      this.groundHeight = groundHeight;
      this.items = [];
      this.boundaryGuides = [];
      this.providers = new Set();
      this.rotationCanvas = null;
      this.shadowBuffer=new Uint8Array(width*groundHeight);
      this.flatPoseCache=new WeakMap();
    }
    // 신규 게임 오브젝트 그룹도 렌더 루프 수정 없이 등록 가능하다.
    addProvider(provider) {
      this.providers.add(provider);
      return () => this.providers.delete(provider);
    }

    collect(time) {
      for (const provider of this.providers) provider(this, time);
    }

    beginFrame() {
      this.items.length = 0;
      this.boundaryGuides.length = 0;
    }

    submitBoundaryGuide({x,y,width}){
      if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(width)||width<=0)return;
      const center=Math.round(x),lineY=Math.round(y),half=Math.ceil(width/2);
      const left=clamp(center-half,0,this.width),right=clamp(center+half,0,this.width);
      if(right>left&&lineY>=0&&lineY<this.groundHeight)this.boundaryGuides.push({left,right,y:lineY});
    }

    drawBoundaryGuides(){
      if(!this.boundaryGuides.length)return;
      const ctx=this.ctx,s=this.scale,gold=this.styles.cssColor('ui',PROP_BOUNDARY_COLOR);
      const [r,g,b]=this.styles.outlineColor,back='rgb('+r+','+g+','+b+')';
      // Four native pixels, then two empty pixels. The one-pixel backing
      // keeps the restrained guide readable over both sidewalk palettes.
      for(const line of this.boundaryGuides){
        for(let x=line.left;x<line.right;x+=6){
          const w=Math.min(4,line.right-x)*s;
          if(line.y+1<this.groundHeight){
            ctx.fillStyle=back;ctx.fillRect(x*s,(line.y+1)*s,w,s);
          }
          ctx.fillStyle=gold;ctx.fillRect(x*s,line.y*s,w,s);
        }
      }
    }

    flatGroundPose(frame,anchorX,anchorY,flipX,rotation){
      let cache=this.flatPoseCache.get(frame);
      if(!cache)this.flatPoseCache.set(frame,cache=new Map());
      const key=[anchorX,anchorY,flipX?1:0,rotation].join(':');
      let pose=cache.get(key);
      if(!pose){
        pose=rotatedNativeRaster(frame,anchorX,anchorY,flipX,rotation);
        const {canvas}=pose,pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
        pose.shadowRuns=flatGroundShadowRuns(pixels);
        cache.set(key,pose);
        if(cache.size>128)cache.delete(cache.keys().next().value);
      }
      return pose;
    }

    // 모든 오브젝트(현재 및 신규)는 이 공통 입력으로 들어온다.
    // 외곽선·색보정·그림자에 대한 오브젝트별 분기나 속성은 필요하지 않다.
    submit({ assetType = 'default', source, sourceRect, x, y, width, height,
      flipX = false, offsetX = 0, offsetY = 0, rotation = 0, anchorX = 0, anchorY = 0,
      groundContact = null, groundOpening = null, fixedShadow = false, shadowLift = 0, flatGround = false, dissolveStep = 0, feedback = 'none', sortGroundY = null, sortOrder = 0, opacity = 1, outputPixelScale = this.scale }) {
      opacity=Number.isFinite(opacity)?Math.max(0,Math.min(1,opacity)):1;
      if(opacity===0)return;
      // A prone prop uses a finite set of exact shared rotation rasters.
      // 64 angles are finer than its native pixel grid and deterministic.
      if(flatGround)rotation=((Math.round(rotation/(Math.PI*2)*64)%64+64)%64)*Math.PI*2/64;
      const frame = this.styles.frame(assetType,source,sourceRect,flipX,rotation,dissolveStep,feedback);
      // Native frame dimensions are a hard invariant. The renderer owns the one
      // camera zoom; individual assets cannot acquire a different pixel scale.
      if ((width !== undefined && width !== frame.width) ||
          (height !== undefined && height !== frame.height) || outputPixelScale !== this.scale) {
        throw new Error('All assets must use their native pixel dimensions and the shared camera zoom: '+assetType);
      }
      const originX=Math.round(x-anchorX),originY=Math.round(y-anchorY);
      const item = {
        frame, x:originX, y:originY, width:frame.width, height:frame.height,
        flipX, offsetX, offsetY, rotation, anchorX, anchorY, groundOpening, fixedShadow,shadowLift,opacity,
        // Optional actual ground footprint, moved by the same render snap as
        // the sprite. The common shadow consumes geometry, not asset identity.
        groundContact:groundContact?{
          left:groundContact.left+originX-(x-anchorX),right:groundContact.right+originX-(x-anchorX),
          top:groundContact.top+originY-(y-anchorY),bottom:groundContact.bottom+originY-(y-anchorY)
        }:null,
        sortOrder,
        renderLayer: this.styles.profile(assetType).renderLayer ?? 0,
        castsShadow: this.styles.profile(assetType).castsShadow
      };
      if (frame.bounds.empty) return;
      if(flatGround)item.flatPose=this.flatGroundPose(frame,anchorX,anchorY,flipX,rotation);
      const b = frame.bounds;
      const left = flipX ? frame.width - b.right : b.left;
      const right = flipX ? frame.width - b.left : b.right;
      const cos = Math.cos(rotation), sin = Math.sin(rotation);
      const corners = [[left,b.top],[right,b.top],[left,b.bottom],[right,b.bottom]].map(([px,py])=>{
        const dx=px-anchorX,dy=py-anchorY;
        return [originX+anchorX+dx*cos-dy*sin,originY+anchorY+dx*sin+dy*cos];
      });
      item.silhouette = {
        left: Math.min(...corners.map(p => p[0])),
        right: Math.max(...corners.map(p => p[0])),
        top: Math.min(...corners.map(p => p[1])),
        bottom: Math.max(...corners.map(p => p[1]))
      };
      item.groundY = Number.isFinite(sortGroundY)?sortGroundY:item.silhouette.bottom;
      this.items.push(item);
    }

    visitShadowRuns(item,visit){
      const mode=WORLD_LIGHT;
      if(!item.castsShadow||!mode.contactInner)return;
      const {frame,x,y,flipX,anchorX,anchorY}=item;
      // Generic fading also attenuates the corresponding native ground shadow.
      const plot=visit;visit=(x,y,w,level)=>{
        const strength=Math.round(level*item.opacity);
        if(strength>0)plot(x,y,w,strength);
      };
      // A prone object casts a short shadow from its actual rotated native
      // silhouette. The lift changes the WORLD light displacement and
      // opacity, while the object and ground pivots stay independent.
      if(item.flatPose){
        const pose=item.flatPose,lift=Math.max(0,-item.offsetY),t=clamp(lift/12,0,1);
        const height=2+lift;
        const sx=Math.round(x+anchorX)+pose.left+Math.round(height*mode.castX);
        const sy=Math.round(y+anchorY)+pose.top+Math.round(height*mode.castY);
        const farInner=mode.shadow||mode.contactInner*.45,farOuter=mode.fringe||mode.contactOuter*.45;
        const inner=mode.contactInner*(1-t)+farInner*t,outer=mode.contactOuter*(1-t)+farOuter*t;
        for(const [left,top,width,level] of pose.shadowRuns)visit(sx+left,sy+top,width,level===2?inner:outer);
        return;
      }
      // A raised actor separates its sprite from its ground projection.
      // Only explicit elevation changes the WORLD shadow, never its scale.
      if(item.shadowLift>0){
        const lift=item.shadowLift,shiftX=Math.round(lift*mode.castX),shiftY=Math.round(lift*mode.castY);
        const fade=1-.55*clamp(lift/22,0,1),groundPlot=visit;
        visit=(x,y,w,level)=>groundPlot(x+shiftX,y+shiftY,w,level*fade);
      }
      // For projected light, use the actual fixed ground-facing silhouette.
      // A rolling or wobbling animation must not rotate the world light.
      const rotation=item.fixedShadow||mode.shadow?0:item.rotation;
      if(mode.shadow&&frame.shadowGeometry){
        const bounds=frame.shadowGeometry.bounds,span=bounds.bottom-bounds.top;
        // A supplied footprint describes planar depth (e.g. a long barrier).
        // Others infer a shallow ground depth from silhouette proportions.
        const depth=item.groundContact?item.groundContact.bottom-item.groundContact.top:
          Math.min(Math.max(3,(bounds.right-bounds.left)*.20),Math.max(1,span*.55));
        const key=[flipX?1:0,Math.round(depth)].join(':');
        let runs=frame.projectedCache.get(key);
        if(!runs){
          runs=projectedShadowRuns(frame.shadowGeometry,frame.width,depth,flipX,mode);
          frame.projectedCache.set(key,runs);
        }
        for(const [left,top,width,level] of runs)visit(x+left,y+top,width,level);
      }
      for(const [left,top,width,level] of frame.shadowRuns||[]){
        const strength=level===2?mode.contactInner:mode.contactOuter;
        if(!strength)continue;
        const px=flipX?frame.width-left-width:left;
        if(!rotation){
          visit(x+px,y+top,width,strength);
        }else{
          const cos=Math.cos(rotation),sin=Math.sin(rotation);
          for(let i=0;i<width;i++){
            const dx=px+i+.5-anchorX,dy=top+.5-anchorY;
            const tx=Math.floor(x+anchorX+dx*cos-dy*sin),ty=Math.floor(y+anchorY+dx*sin+dy*cos);
            visit(tx,ty,1,strength);
          }
        }
      }
    }
    drawShadow(item) {
      const ctx=this.ctx,s=this.scale,[r,g,b]=this.styles.outlineColor;
      this.visitShadowRuns(item,(x,y,width,level)=>{
        ctx.fillStyle=`rgba(${r},${g},${b},${level/100})`;
        ctx.fillRect(x*s,y*s,width*s,s);
      });
    }
    drawShadows(){
      const map=this.shadowBuffer,w=this.width,h=this.groundHeight;
      map.fill(0);
      for(const item of this.items)if(item.castsShadow)this.visitShadowRuns(item,(x,y,width,level)=>{
        if(y<0||y>=h)return;
        const start=Math.max(0,x),end=Math.min(w,x+width),offset=y*w;
        // One opacity per ground pixel: overlapping zombie/prop shadows
        // do not multiply into black puddles.
        for(let col=start;col<end;col++)map[offset+col]=Math.max(map[offset+col],level);
      });
      const ctx=this.ctx,s=this.scale,[r,g,b]=this.styles.outlineColor;
      for(let y=0;y<h;y++)for(let x=0;x<w;){
        const level=map[y*w+x];if(!level){x++;continue;}
        const start=x++;
        while(x<w&&map[y*w+x]===level)x++;
        ctx.fillStyle=`rgba(${r},${g},${b},${level/100})`;
        ctx.fillRect(start*s,y*s,(x-start)*s,s);
      }
    }

    // 원본 해상도로 회전한 뒤 출력 캔버스에 정수 배율로만 복사한다.
    // 원본 프레임을 1/3 크기로 리사이징하는 중간 단계는 없다.
    drawIntegerSprite(item) {
      const { frame, x, y, offsetX, offsetY, anchorX, anchorY, rotation, flipX } = item;
      const ctx = this.ctx,k=this.scale;
      const cx = Math.round(x + offsetX + anchorX)*k;
      const cy = Math.round(y + offsetY + anchorY)*k;
      const pad = frame.pad;
      ctx.imageSmoothingEnabled = false;
      if(item.flatPose){
        const {canvas,left,top}=item.flatPose;
        ctx.drawImage(canvas,cx+left*k,cy+top*k,canvas.width*k,canvas.height*k);
        return;
      }
      if (rotation === 0) {
        const left = (Math.round(x+offsetX)-pad)*k;
        const top = (Math.round(y+offsetY)-pad)*k;
        const w = frame.canvas.width * k, h = frame.canvas.height * k;
        if (flipX) {
          ctx.save();
          ctx.translate(left + w, top);
          ctx.scale(-1, 1);
          ctx.drawImage(frame.canvas, 0, 0, w, h);
          ctx.restore();
        } else {
          ctx.drawImage(frame.canvas, left, top, w, h);
        }
        return;
      }

      const rotate=frame.contourColor?rotatedNativeRaster:rotatedRaster;
      const pose=rotate(frame,anchorX,anchorY,flipX,rotation,this.rotationCanvas);
      this.rotationCanvas=pose.canvas;
      ctx.drawImage(pose.canvas,cx+pose.left*k,cy+pose.top*k,pose.canvas.width*k,pose.canvas.height*k);
    }

    drawSprite(item) {
      // Shared per-item compositing, never a new palette/frame per fade step.
      if(item.opacity>=1){this.drawClippedSprite(item);return;}
      const ctx=this.ctx;
      ctx.save();ctx.globalAlpha*=item.opacity;
      this.drawClippedSprite(item);ctx.restore();
    }

    drawClippedSprite(item) {
      // Optional round ground opening: the front lip occludes a sinking
      // object along the actual curved pixel silhouette, never a straight
      // crop or sprite rescale. The same world pixel grid defines the clip.
      const opening=item.groundOpening;
      if(!opening){this.drawIntegerSprite(item);return;}
      const {x,y,rx,ry}=opening,ctx=this.ctx,s=this.scale,
        left=Math.floor(x-rx),right=Math.ceil(x+rx),back=Math.floor(y-ry);
      ctx.save();ctx.beginPath();
      ctx.rect(0,0,this.width*s,Math.max(0,back)*s);
      for(let col=left;col<right;col++){
        const u=(col+.5-x)/rx;
        if(Math.abs(u)>=1)continue;
        const front=Math.floor(y+ry*Math.sqrt(1-u*u));
        if(front>back)ctx.rect(col*s,back*s,s,(front-back)*s);
      }
      ctx.clip();this.drawIntegerSprite(item);ctx.restore();
    }

    render() {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.items.sort((a, b) => a.renderLayer - b.renderLayer || a.groundY - b.groundY || a.sortOrder - b.sortOrder);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, this.width * this.scale, this.groundHeight * this.scale);
      ctx.clip();
      // Ground decals do not cast shadows and belong below the shared shadow
      // pass. Casting floor-level props must be drawn AFTER it, still sorted
      // below actors, or their own shadow incorrectly darkens their artwork.
      for (const item of this.items) if (item.renderLayer < 0 && !item.castsShadow) this.drawSprite(item);
      this.drawShadows();
      this.drawBoundaryGuides();
      for (const item of this.items) if (item.renderLayer >= 0 || item.castsShadow) this.drawSprite(item);
      ctx.restore();
    }
  }

  // Presentation only: the 640x360 world and 3x render backing never change.
  // Show the entire same frame, at the largest whole device-pixel size that
  // fits the display. Larger screens may present it above 1920x1080.
  function presentationLayout(viewWidth,viewHeight,dpr=1,width=640,height=360){
    const fit=Math.min(viewWidth*dpr/width,viewHeight*dpr/height);
    const displayScale=fit>=1?Math.floor(fit):fit;
    const cssWidth=width*displayScale/dpr,cssHeight=height*displayScale/dpr;
    return {displayScale,width:cssWidth,height:cssHeight,
      left:Math.floor((viewWidth-cssWidth)*dpr/2)/dpr,
      top:Math.floor((viewHeight-cssHeight)*dpr/2)/dpr};
  }

  // A non-additive, short, whole-logical-cell presentation displacement.
  // Even simultaneous bursts cannot exceed two logical pixels per axis.
  class ScreenShake {
    constructor(){this.reset();}
    reset(){this.start=-Infinity;this.duration=0;this.amplitude=0;}
    envelope(time){
      const t=(time-this.start)/this.duration;
      return t>=0&&t<1?this.amplitude*(1-t)**1.15:0;
    }
    trigger(time,{amplitude=1,duration=140}={}){
      if(!Number.isFinite(time)||!Number.isFinite(amplitude)||!Number.isFinite(duration))return;
      amplitude=Math.max(0,Math.min(2,amplitude));duration=Math.max(0,Math.min(200,duration));
      if(amplitude<=0||duration<=0||amplitude<this.envelope(time))return;
      this.start=time;this.amplitude=amplitude;this.duration=duration;
    }
    sample(time){
      const strength=this.envelope(time);
      if(!strength)return {x:0,y:0};
      const directions=[[1,-.5],[-1,.5],[.5,1],[-.5,-1],[1,0],[-1,0],[0,1],[0,-1]];
      const [x,y]=directions[Math.floor((time-this.start)/24)%directions.length];
      return {x:Math.round(strength*x),y:Math.round(strength*y)};
    }
  }
  // Shared rule for any actor: attack is white, actual damage is red; damage wins on overlap.
  function markActionFeedback(actor,kind,time){
    if(kind!=='attack'&&kind!=='hurt')return;
    const state=actor.actionFeedback||(actor.actionFeedback={});
    state[kind]=time+(kind==='attack'?115:135);
  }
  function actionFeedback(actor,time){
    const state=actor.actionFeedback;
    return state?.hurt>time?'hurt':state?.attack>time?'attack':'none';
  }
  window.GameRendering = { COMBAT_COLORS, PROP_BOUNDARY_COLOR, markActionFeedback, actionFeedback, ScreenShake, AssetStyleSystem, ObjectRenderer, presentationLayout, groundShadowRuns, flatGroundShadowRuns, flatCoverageRaster, shadowGeometry, projectedShadowRuns, WORLD_LIGHT, buildWorldPalette, worldTone, pixelDissolveRank, DISSOLVE_STEPS };
})();
