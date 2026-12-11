#!/usr/bin/env python3
"""Dec 10 (late): walk cycles paced by each character's measured step length, and the floor no longer
draws over characters who are jumping, on a ramp, or floating."""
import sys
p = sys.argv[1] if len(sys.argv) > 1 else 'game.js'
s = open(p, encoding='utf-8').read()

def rep(old, new, n=1):
    global s
    c = s.count(old)
    assert c == n, f'expected {n} match(es), found {c} for: {old[:100]!r}'
    s = s.replace(old, new)

# ---- step length, measured from the walk sheet itself ----
rep("const CASTW=new Set(", r'''// Walk pacing: the animation advances by distance travelled, one 4-frame cycle per two steps.
// Each sheet's step is measured from its side-view walk row (how far the feet spread apart).
// WALK_FEEL 1 = feet never slide (very fast with only 4 frames); lower is calmer. Same for everyone,
// so a short-legged character always cycles faster than a long-legged one at the same speed.
const WALK_FEEL=.45;
function stepPx(im){
  if(!im)return 14;if(im.__step!=null)return im.__step;im.__step=14;
  try{const c=im.width/4,row=im.height>=im.width*1.9?2:1,cv=document.createElement('canvas');cv.width=im.width;cv.height=c;
    const g=cv.getContext('2d');g.drawImage(im,0,row*c,im.width,c,0,0,im.width,c);const d=g.getImageData(0,0,im.width,c).data,sp=[];
    for(let f=0;f<4;f++){let bot=-1;for(let y=c-1;y>=0&&bot<0;y--)for(let x=0;x<c;x++)if(d[(y*im.width+f*c+x)*4+3]>128){bot=y;break}
      if(bot<0)continue;let lo=1e9,hi=-1;for(let y=Math.max(0,bot-5);y<=bot;y++)for(let x=0;x<c;x++)if(d[(y*im.width+f*c+x)*4+3]>128){lo=Math.min(lo,x);hi=Math.max(hi,x)}
      sp.push(hi-lo+1)}
    if(sp.length>1)im.__step=Math.max(4,Math.max(...sp)-Math.min(...sp))*64/c}catch(e){}
  return im.__step}
const HERO_ART={adv:['adventurer',48],grd:['guardian',54],portal:['portal',48],cactus:['cactus',48],dillo:['armadillo',52]};
function walkGain(im,drawSize,dist){return dist/(2*stepPx(im)*drawSize/64)*9.6*WALK_FEEL}
const CASTW=new Set(''')
rep("  moveEnt(p,vx*dt,vy*dt);\n", "  const ox=p.x,oy=p.y;moveEnt(p,vx*dt,vy*dt);\n")
rep("  if(I.mx||I.my)p.walk+=dt*11;",
    "  {const ha=HERO_ART[p.role]||HERO_ART.adv,dd=Math.hypot(p.x-ox,p.y-oy);if(I.mx||I.my||p.ball>0)p.walk+=walkGain(S('sheet_'+ha[0]),ha[1],Math.max(dd,(I.mx||I.my)?sp*dt*.25:0))}")
# enemies: same idea
rep("    const ledge=moveEnt(e,vx*dt,vy*dt);", "    const ex=e.x,ey=e.y,ledge=moveEnt(e,vx*dt,vy*dt);e.walk=(e.walk||0)+Math.hypot(e.x-ex,e.y-ey);")
rep("sprF(sh,(G.time*(e.state==='move'||e.state==='act'?7:2.5)+L.rot|0)%4,dirRow(f),0,0,sz,flt)",
    "sprF(sh,(e.float||!(e.state==='move'||e.state==='act')?(G.time*(e.float?7:2.5)+L.rot|0):((e.walk||0)/(2*stepPx(sh)*sz/64)*4*WALK_FEEL+L.rot|0))%4,dirRow(f),0,0,sz,flt)")
rep("const ENEMY_DEFAULTS={", "const ENEMY_DEFAULTS={walk:0,")

# ---- the floor only covers characters who are really behind and below it ----
rep("if(row.some(n=>!n.k&&Math.abs(n.x-cx)<T&&entH(n.p||n.e)<hh))",
    "if(row.some(n=>{if(n.k)return false;const o=n.p||n.e;if(o.float||rampAt(o.x,o.y)||Math.abs(n.x-cx)>=T)return false;return entH(o)+entArc(o)/LIFT<hh-.05}))")

open(p, 'w', encoding='utf-8').write(s)
print('patched', p)
