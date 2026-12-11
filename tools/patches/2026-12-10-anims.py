#!/usr/bin/env python3
"""Dec 10: full hero animation set (LPC-style list, 8 directions), the last-used weapon held in hand,
and text that matches the updated game."""
import sys
p = sys.argv[1] if len(sys.argv) > 1 else 'game.js'
s = open(p, encoding='utf-8').read()

def rep(old, new, n=1):
    global s
    c = s.count(old)
    assert c == n, f'expected {n} match(es), found {c} for: {old[:100]!r}'
    s = s.replace(old, new)

# ---- animation picker: idle, walk, jump, slash, thrust, shoot, cast, hurt, defeat ----
i = s.index("function heroSheet(name,p,x,y,size){")
j = s.index("\n", s.index("return true}", i)) + 1
s = s[:i] + r'''// Hero animations (the Universal LPC list, adapted): sheet_<hero>.png is the walk; the others are
// sheet_<hero>_idle / _jump / _slash / _thrust / _shoot / _cast / _hurt / _defeat. Missing ones fall back.
const CASTW=new Set(['wand','prism','gust','ember','froststaff','storm','meteor','arc']);
function animOf(w){if(!w)return'cast';if(w.kind==='thrust')return'thrust';if(w.kind==='arc'||w.kind==='ring')return'slash';return CASTW.has(w.type)||w.kind==='chain'?'cast':'shoot'}
function heroAnim(p){
  const now=G?G.time:performance.now()/1000;
  if(p.deadT>0)return['defeat',Math.min(3,(1-p.deadT/.8)*4|0)];
  if(p.hurtT>0&&!p.ghost)return['hurt',Math.min(3,(1-p.hurtT/.3)*4|0)];
  if(p.atkT>0)return[p.atkAnim||'slash',Math.min(3,(1-p.atkT/.28)*4|0)];
  if(p.air>0)return['jump',Math.min(3,(1-p.air/JUMP)*4|0)];
  if(p.moving)return['walk',(p.walk/2.4|0)%4];
  return['idle',(now*4+p.i)%4|0];
}
function heroSheet(name,p,x,y,size){
  const [a,f]=heroAnim(p),walk=S('sheet_'+name);
  let sh=a==='walk'?walk:S('sheet_'+name+'_'+a),fr=f;
  if(!sh&&(a==='slash'||a==='thrust'||a==='shoot'||a==='cast'))sh=S('sheet_'+name+'_attack');
  if(!sh){sh=walk;fr=a==='walk'?f:0}
  if(!sh)return false;const k=roleRank(p);
  sprF(sh,fr,sh.height>=sh.width*1.9?dir8(p.face):dirRow(p.face),x,y,size,k?`hue-rotate(${HUES[k]}deg)`:null);return true}
''' + s[j:]

# timers that drive the animations
rep("w.t=w.cd/(1+G.team.coil);p.atkT=.28;", "w.t=w.cd/(1+G.team.coil);p.atkT=.28;p.atkAnim=animOf(w);")
rep("p.inv-=dt;p.abil-=dt;p.atkT=(p.atkT||0)-dt;", "p.inv-=dt;p.abil-=dt;p.atkT=(p.atkT||0)-dt;if(p.hurtT>0)p.hurtT-=dt;if(p.deadT>0)p.deadT-=dt;")
rep("p.hp-=d;p.st.taken+=d;p.inv=.9+G.team.aegis;", "p.hp-=d;p.st.taken+=d;p.hurtT=.3;p.inv=.9+G.team.aegis;")
rep("p.hp=0;p.ghost=true;p.killedBy=HSRC||'something unseen';", "p.hp=0;p.ghost=true;p.deadT=.8;p.killedBy=HSRC||'something unseen';")
rep("    const cdm=1/(1+G.team.focus);\n    if(p.role==='dillo')", "    const cdm=1/(1+G.team.focus);if(p.role!=='adv'&&p.role!=='dillo'){p.atkT=.28;p.atkAnim='cast'}\n    if(p.role==='dillo')")
rep("const PLAYER_DEFAULTS={", "const PLAYER_DEFAULTS={hurtT:0,deadT:0,atkAnim:'slash',")

# ---- the last-used weapon is held in front, pointing where you aim ----
rep("function drawHero(x,y,p,s=1){", r'''function heldWeapon(p){if(!p.eq||p.ghost||p.ball>0||(p.deadT>0))return null;if(G&&G.swings.some(q=>q.p===p))return null;
  const m=p.eq.m[p.am],r=p.eq.r[p.ar];return p.last==='r'?(r||m):(m||r)}
function drawHeld(x,y,p,s){const w=heldWeapon(p);if(!w)return;const a=p.face,left=Math.cos(a)<0,kick=p.atkT>0&&p.atkAnim!=='slash'&&p.atkAnim!=='thrust'?Math.sin((p.atkT/.28)*Math.PI)*3:0;
  const hx=x+Math.cos(a)*(13-kick)*s,hy=y-15*s+Math.sin(a)*7*s;
  if(!spr('wpn_'+w.type,hx,hy,30*s,{rot:a,sy:left?-1:1})){ctx.save();ctx.translate(hx,hy);ctx.rotate(a);ctx.fillStyle='#c8cfdb';ctx.fillRect(-4*s,-2*s,20*s,4*s);ctx.restore()}}
function drawHeroHeld(x,y,p,s=1){const behind=Math.sin(p.face)<-.35;if(behind)drawHeld(x,y,p,s);drawHero(x,y,p,s);if(!behind)drawHeld(x,y,p,s)}
function drawHero(x,y,p,s=1){''')
rep("drawHero(sx,gy-arc,p);if(p.ball>0)", "drawHeroHeld(sx,gy-arc,p);if(p.ball>0)")

# ---- text that matches the game now ----
rep("d:v=>`Dash and Laser recharge ${pct(v)} faster`", "d:v=>`Hero abilities recharge ${pct(v)} faster`")
rep("text('Brighter is higher. Gold is the route. L1 / LB closes the map.'", "text('Brighter is higher. Gold is the route. Select closes the map.'")
rep("text('Brighter floor is higher. Walk down any ledge, but jump to climb up. Try it here.',x,OY+RH-58,14,'#ffd666','center');",
    "text('Brighter floor is higher. Walk down any ledge, jump to climb one, or walk up a ramp (its arrows point uphill).',x,OY+RH-58,14,'#ffd666','center');")
rep("text(can?'tap △ / Y  to take'", "text(can?'tap '+BL[mapOf(near).take]+'  to take'")
rep("toast(`P${p.i+1} (${roleOf(p.role).n}) was defeated by ${p.killedBy}`)",
    "toast(`P${p.i+1} (${roleOf(p.role).n}) was defeated by ${p.killedBy}. A Vital Core or clearing the dungeon brings them back.`)")
rep("toast('Room clear! Step on a reward to read it.')", "toast('Room clear! Step on a reward to read it. Options opens your equipment.')")
rep("toast(`Player ${p.i+1} joined as the ${roleOf(role).n}`)", "toast(`Player ${p.i+1} joined as the ${roleOf(role).n}. Press Options to see their equipment.`)")

open(p, 'w', encoding='utf-8').write(s)
print('patched', p)
