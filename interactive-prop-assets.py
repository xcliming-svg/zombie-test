"""Crop native, shadow-free user-supplied prop PNGs from the docs archives.
Requires Pillow. Run from the project directory: python interactive-prop-assets.py
The 16/32 names refer to sheet grid size, not resampling.
"""
from pathlib import Path
from zipfile import ZipFile
from PIL import Image
import base64, io, json, math, itertools

ROOT = Path(__file__).resolve().parent
PACKS = {
    'Shelter': 'Post Apoc Shelter - Asset Pack.zip',
    'Messy': 'Messy Asset Pack.zip',
}
# Rectangle coordinates use half-open original source pixels; never the shadow sheet.
SPECS = {
    'drum': ('Shelter', 'Furniture', 32, (224,480,256,512)),
    'barricadeH': ('Shelter', 'Exterior', 32, (0,64,64,96)),
    'barricadeV': ('Shelter', 'Exterior', 32, (0,96,32,160)),
    'messyDrumFire': ('Messy', 'Exterior', 32, (32,32,64,64)),
    'trashBagWhite': ('Messy', 'Exterior', 32, (0,64,32,96)),
    'soccerBall': ('Messy', 'Exterior', 32, (0,96,32,128)),
    'bananaPeel': ('Messy', 'Icons', 32, (160,32,192,64)),
    'glassBottle': ('Messy', 'Icons', 32, (192,160,224,192)),
    'manhole': ('Shelter', 'Exterior', 32, (448,480,480,512)),
    'manholeOpen': ('Shelter', 'Exterior', 32, (448,512,480,544)),
    'waterBottleBig': ('Shelter', 'Furniture', 32, (288,160,320,192)),
    'medkit': ('Shelter', 'Furniture', 32, (256,224,288,256)),
}
def load_sheet(pack, atlas):
    with ZipFile(ROOT / 'docs' / PACKS[pack]) as z:
        matches = [n for n in z.namelist() if Path(n).name == atlas]
        assert len(matches) == 1, (atlas, matches)
        return Image.open(io.BytesIO(z.read(matches[0]))).convert('RGBA')
SOCCER_FRAMES = 16
SOCCER_SQUASH_FRAMES = 2
def complete_soccer_ball(sprite):
    # Reconstruct a true truncated-icosahedron football: 12 pentagons and
    # 20 hexagons, viewed orthographically on a round ball. Use the original
    # atlas silhouette mirrored vertically to repair the incomplete bottom.
    assert sprite.size == (14, 13), sprite.size
    size,center,radius=14,6.5,6.55
    opaque={(x,y) for y in range(size) for x in range(size)
            if sprite.getpixel((x,min(y,size-1-y)))[3]}
    def is_outline(x,y,cells):
        return any((x+dx,y+dy) not in cells for dx,dy in ((1,0),(-1,0),(0,1),(0,-1)))
    outline={(x,y) for x,y in opaque if is_outline(x,y,opaque)}
    dark=(51,53,60,255); light=(242,234,228,255)
    seam=(204,200,194,255); border=(0,0,0,255)
    def dot(a,b):return sum(x*y for x,y in zip(a,b))
    def scale(a,k):return tuple(x*k for x in a)
    def add(a,b):return tuple(x+y for x,y in zip(a,b))
    def sub(a,b):return add(a,scale(b,-1))
    def norm(a):return math.sqrt(dot(a,a))
    def unit(a):return scale(a,1/norm(a))
    def cross(a,b):return (a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])
    phi=(1+math.sqrt(5))/2
    verts=[]
    for a,b in itertools.product((-1,1),repeat=2):
        verts.extend([(0,a,b*phi),(a,b*phi,0),(b*phi,0,a)])
    edge=min(norm(sub(a,b)) for a,b in itertools.combinations(verts,2))
    def adjacent(a,b):return abs(norm(sub(a,b))-edge)<1e-6
    faces=[]
    for v in verts:
        n=unit(v);w=next(w for w in verts if adjacent(v,w))
        faces.append((n,dot(n,scale(add(scale(v,2),w),1/3)),True))
    for a,b,c in itertools.combinations(verts,3):
        if adjacent(a,b) and adjacent(b,c) and adjacent(c,a):
            n=unit(add(add(a,b),c));faces.append((n,dot(n,a),False))
    assert len(faces)==32 and sum(black for _,_,black in faces)==12
    front=unit(verts[0]);adj=next(v for v in verts if adjacent(verts[0],v))
    up=unit(sub(adj,scale(front,dot(adj,front))))
    down=scale(up,-1);right=unit(cross(down,front))
    def local(v):return (dot(v,right),dot(v,down),dot(v,front))
    faces=[(local(n),h,black) for n,h,black in faces]
    # 30 hexagon-to-hexagon seams are the remaining central parts of the
    # original icosahedron edges. Draw them as flat light-gray native pixels.
    edges=[(unit(local(scale(add(scale(v,2),w),1/3))),
            unit(local(scale(add(scale(w,2),v),1/3))))
           for v,w in itertools.combinations(verts,2) if adjacent(v,w)]
    def rotate_y(d,angle):
        x,y,z=d;cos,sin=math.cos(angle),math.sin(angle)
        return (x*cos+z*sin,y,-x*sin+z*cos)
    def pattern(frame):
        angle=2*math.pi*frame/SOCCER_FRAMES
        art=Image.new('RGBA',(size,size))
        for x,y in opaque:
            if (x,y) in outline:color=border
            else:
                a,b=(x-center)/radius,(y-center)/radius
                ray=rotate_y(unit((a,b,math.sqrt(max(0,1-a*a-b*b)))),angle)
                # Ray-plane intersection of the actual truncated solid.
                _,_,black=max(faces,key=lambda f:dot(f[0],ray)/f[1])
                color=dark if black else light
            art.putpixel((x,y),color)
        for v,w in edges:
            for j in range(33):
                d=rotate_y(unit(add(scale(v,1-j/32),scale(w,j/32))),-angle)
                if d[2]<=0:continue
                x,y=round(center+radius*d[0]),round(center+radius*d[1])
                if (x,y) in opaque and art.getpixel((x,y))==light:
                    art.putpixel((x,y),seam)
        if frame==0:
            # Resolve half-pixel seam ties symmetrically in the rest frame.
            priority={light:0,seam:1,dark:2,border:3}
            for x,y in opaque:
                if x>=size/2:continue
                mx=size-1-x
                col=max((art.getpixel((x,y)),art.getpixel((mx,y))),key=priority.__getitem__)
                art.putpixel((x,y),col);art.putpixel((mx,y),col)
        return art
    sheet=Image.new('RGBA',(size*SOCCER_FRAMES,size*(1+SOCCER_SQUASH_FRAMES)))
    for frame in range(SOCCER_FRAMES):
        art=pattern(frame)
        sheet.paste(art,(frame*size,0))
        # Two intentionally drawn native-pixel squash/recovery frames.
        for phase,target in ((1,10),(2,12)):
            compact=Image.new('RGBA',(size,size))
            cells={}
            for y in range(size):
                sy=round(center+(y-center)*size/target)
                if not 0<=sy<size:continue
                for x in range(size):
                    color=art.getpixel((x,sy))
                    if color[3]:cells[x,y]=color
            for (x,y),color in cells.items():
                compact.putpixel((x,y),border if is_outline(x,y,cells) else color)
            sheet.paste(compact,(frame*size,phase*size))
    # Thin version: preserve the original black/white panel shapes, reduce
    # two-pixel seam clusters using topology-preserving thinning, then use
    # a paler gray that still maps to a distinct native game palette slot.
    fine=sheet.copy()
    fine_seam=(220,215,209,255)
    around=((0,-1),(1,-1),(1,0),(1,1),(0,1),(-1,1),(-1,0),(-1,-1))
    def thin_mask(cells):
        cells=set(cells)
        while True:
            changed=False
            for pass_index in (0,1):
                remove=set()
                for x,y in cells:
                    p=[(x+dx,y+dy) in cells for dx,dy in around]
                    if not 2<=sum(p)<=6:continue
                    if sum(not p[i] and p[(i+1)%8] for i in range(8))!=1:continue
                    if pass_index==0:
                        if (p[0] and p[2] and p[4]) or (p[2] and p[4] and p[6]):continue
                    elif (p[0] and p[2] and p[6]) or (p[0] and p[4] and p[6]):continue
                    remove.add((x,y))
                if remove:
                    cells-=remove
                    changed=True
            if not changed:return cells
    for phase in range(1+SOCCER_SQUASH_FRAMES):
        for frame in range(SOCCER_FRAMES):
            ox,oy=frame*size,phase*size
            mask={(x,y) for y in range(size) for x in range(size)
                  if sheet.getpixel((ox+x,oy+y))==seam}
            reduced=thin_mask(mask)
            # The first frame's left/right symmetry is an explicit invariant.
            if frame==0:reduced|={(size-1-x,y) for x,y in reduced}
            for x,y in mask:
                fine.putpixel((ox+x,oy+y),fine_seam if (x,y) in reduced else light)
    return fine
assets = {}
for name, (pack, group, grid, rect) in SPECS.items():
    atlas = f'{pack}_{group}_{grid}x{grid}.png'
    cropped = load_sheet(pack, atlas).crop(rect)
    box = cropped.getchannel('A').getbbox()
    assert box, name
    sprite = cropped.crop(box)
    if name == 'soccerBall':
        sprite = complete_soccer_ball(sprite)
    out = io.BytesIO()
    sprite.save(out, 'PNG')
    assets[name] = {'w':14 if name == 'soccerBall' else sprite.width, 'h':14 if name == 'soccerBall' else sprite.height, 'grid':grid,
                    'atlas':atlas, 'sourceRect':rect,
                    'src':'data:image/png;base64,'+base64.b64encode(out.getvalue()).decode()}
    if name == 'bananaPeel':
        # Native opaque rows for ground contact; transparent corners never trigger.
        assets[name]['contactRows'] = [sum(1 << x for x in range(sprite.width)
            if sprite.getpixel((x, y))[3] >= 128) for y in range(sprite.height)]
    if name == 'soccerBall':
        assets[name].update(frames=SOCCER_FRAMES, columns=SOCCER_FRAMES, squashFrames=SOCCER_SQUASH_FRAMES)
(ROOT/'interactive-prop-assets.js').write_text(
    '// Native pixels from shadow-free Shelter / Messy archives. No resampling.\n'
    'window.InteractivePropAssets = '+json.dumps(assets,separators=(',',':'))+';\n',
    encoding='utf-8')
for name,a in assets.items():
    print(f"{name}: {a['grid']} grid, {a['w']}x{a['h']} native pixels")
