# One-off patch: two new heroes, the Rift Walker (portals) and the Cactus (spine burst).
import sys
p = sys.argv[1] if len(sys.argv) > 1 else 'game.js'
s = open(p).read()
def rep(a, b, cnt=1):
    global s
    if a not in s:
        raise SystemExit('MISSING: ' + a[:90])
    s = s.replace(a, b, cnt)

# hero table (defined near the player helpers)
rep("function mkPlayer(dev,role,i){return {dev,role,i,x:0,y:0,r:13,gh:0,air:0,jumpBase:0,hp:5,maxHp:5,face:0,weapons:[makeWeapon(role==='adv'?'sword':'axe',null,0)],",
r'''/* ---- heroes: pick with A / X / Y / RB in the lobby ---- */
const ROLES={
  adv:{n:'Adventurer',abil:'DASH',col:'#7dffb0',wpn:'sword',btn:'✕ / A',kit:'Sword  ·  Dash'},
  grd:{n:'Guardian',abil:'LASER',col:'#49c6ff',wpn:'axe',btn:'□ / X',kit:'Battle Axe  ·  Laser Beam'},
  portal:{n:'Rift Walker',abil:'PORTAL',col:'#c79bff',wpn:'wand',btn:'△ / Y',kit:'Seeker Wand  ·  Portals'},
  cactus:{n:'Cactus',abil:'SPINES',col:'#9be564',wpn:'pike',btn:'R1 / RB',kit:'Pike  ·  Spine Burst'}
};
const ROLEKEYS=Object.keys(ROLES);
const roleOf=r=>ROLES[r]||ROLES.adv;
const ROLE_BTN={A:'adv',X:'grd',Y:'portal',RB:'cactus'};
function mkPlayer(dev,role,i){return {dev,role,i,x:0,y:0,r:13,gh:0,air:0,jumpBase:0,hp:5,maxHp:5,face:0,weapons:[makeWeapon(roleOf(role).wpn,null,0)],''')
rep("toast(`Player ${p.i+1} joined as the ${role==='adv'?'Adventurer':'Guardian'}`);", "toast(`Player ${p.i+1} joined as the ${roleOf(role).n}`);")

# abilities
rep("    else{const L=580,x2=p.x+Math.cos(p.face)*L,y2=p.y+Math.sin(p.face)*L;",
    "    else if(p.role==='portal'){placePortal(p);p.abil=.7*cdm;p.abilMax=p.abil}\n    else if(p.role==='cactus'){spineBurst(p);p.abil=3.2*cdm;p.abilMax=p.abil}\n    else{const L=580,x2=p.x+Math.cos(p.face)*L,y2=p.y+Math.sin(p.face)*L;")
rep("function drawSpider(x,y,p,s=1){", r'''/* ---- Rift Walker portals: two per player; a third replaces the oldest; a linked pair works like neighbouring squares ---- */
function placePortal(p){
  const c=p.x/T|0,r=p.y/T|0;
  if(G.room.h[idx(c,r)]>=9)return;
  const mine=G.portals.filter(q=>q.owner===p.i);
  if(mine.some(q=>q.c===c&&q.r===r)){fxText(p.x,p.y-34,'already a portal here','#c79bff');return}
  if(mine.length>=2){const old=mine[0];G.portals.splice(G.portals.indexOf(old),1);fxBurst(old.c*T+T/2,old.r*T+T/2,PCOL[p.i],10,120)}
  G.portals.push({c,r,owner:p.i,t:0});p.portalLock=c+','+r;
  fxBurst(c*T+T/2,r*T+T/2,'#c79bff',14,160);snd(330,.25,'sine',.06,500);
  if(G.portals.filter(q=>q.owner===p.i).length===2)fxText(p.x,p.y-34,'portals linked','#c79bff');
}
function portalPartner(q){const pair=G.portals.filter(o=>o.owner===q.owner);return pair.length===2?pair.find(o=>o!==q):null}
function updPortals(dt){
  for(const q of G.portals)q.t+=dt;
  const ents=G.players.concat(G.enemies.filter(e=>!e.boss&&!e.float));
  for(const o of ents){
    if(o.air>0||o.state==='act')continue;
    const c=o.x/T|0,r=o.y/T|0,key=c+','+r,q=G.portals.find(q=>q.c===c&&q.r===r);
    if(!q){o.portalLock=null;continue}
    if(o.portalLock===key)continue;
    const to=portalPartner(q);if(!to)continue;
    fxBurst(o.x,o.y,'#c79bff',8,120);
    o.x=to.c*T+T/2;o.y=to.r*T+T/2;o.gh=hAt(o.x,o.y);o.kx=o.ky=0;o.portalLock=to.c+','+to.r;
    if(o.dash)o.dash=0;
    fxBurst(o.x,o.y,'#c79bff',12,160);snd(700,.12,'sine',.05,-300);
  }
}
function drawPortals(){
  for(const q of G.portals){
    const x=OX+q.c*T+T/2,y=OY+q.r*T+T/2-(G.room.h[idx(q.c,q.r)]%9)*LIFT,linked=!!portalPartner(q),col=PCOL[q.owner]||'#c79bff',im=S('fx_portal');
    ctx.save();ctx.globalAlpha=linked?1:.55;
    if(im){ctx.save();ctx.translate(x,y);ctx.scale(1,.62);ctx.rotate(q.t*2.5*(q.owner%2?-1:1));ctx.drawImage(im,-24,-24,48,48);ctx.restore()}
    ctx.strokeStyle=col;ctx.shadowColor=col;ctx.shadowBlur=14;ctx.lineWidth=3;ctx.beginPath();ctx.ellipse(x,y,19,12,0,0,TAU);ctx.stroke();
    if(!im){ctx.lineWidth=2;for(let k=0;k<3;k++){ctx.beginPath();ctx.ellipse(x,y,6+k*4,(6+k*4)*.62,0,q.t*3+k,q.t*3+k+3.6);ctx.stroke()}}
    ctx.restore();
  }
}
/* ---- Cactus spine burst: hits the eight squares around you and knocks enemies back one square ---- */
function spineBurst(p){
  const mg=1+G.team.might;
  for(const e of G.enemies){
    const dx=e.x-p.x,dy=e.y-p.y;
    if(Math.max(Math.abs(dx),Math.abs(dy))>T*1.5+e.r*.5)continue;
    hitEnemy(e,1*mg,p.x,p.y,0,null);
    if(e.boss||e.hp<=0)continue;
    let sx=Math.abs(dx)>T*.35?Math.sign(dx):0,sy=Math.abs(dy)>T*.35?Math.sign(dy):0;
    if(!sx&&!sy){const a=Math.atan2(dy,dx)||rand(0,TAU);sx=Math.round(Math.cos(a));sy=Math.round(Math.sin(a))}
    for(let k=0;k<6;k++)moveEnt(e,sx*8,sy*8);
    e.state='rest';e.t=Math.max(e.t||0,.35);e.blink=null;e.marks=null;e.lobs=null;
  }
  for(let k=0;k<16;k++){const a=k*TAU/16;G.shots.push({custom:true,friendly:true,x:p.x,y:p.y,vx:Math.cos(a)*420,vy:Math.sin(a)*420,life:.17,r:0,hit:new Set(),col:'#e8ffd0',
    upd(s,dt){s.x+=s.vx*dt;s.y+=s.vy*dt;s.life-=dt},
    draw(s){const a=Math.atan2(s.vy,s.vx);ctx.save();ctx.translate(OX+s.x,OY+s.y-10);ctx.rotate(a);ctx.strokeStyle='#e8ffd0';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-7,0);ctx.lineTo(5,0);ctx.stroke();ctx.restore()}})}
  G.fx.push({k:'ring',x:p.x,y:p.y,r:T*1.5,t:.3,col:'#9be564'});G.shake=Math.max(G.shake,.25);snd(260,.15,'square',.05,-120);
}
/* ---- hero drawings (sprite sheets first, then simple vector stand-ins) ---- */
function drawRiftWalker(x,y,p,s=1){
  if(heroSheet('portal',p,x,y-9*s,48*s))return;
  if(S('portal')){spr('portal',x,y-9*s,48*s,{flip:Math.cos(p.face)<-.2});return}
  const wk=Math.sin(p.walk||0)*3;ctx.save();ctx.translate(x,y);ctx.scale(s,s);
  ctx.fillStyle='#3a2a20';ctx.beginPath();ctx.ellipse(-5,8+wk,4,5,0,0,TAU);ctx.ellipse(5,8-wk,4,5,0,0,TAU);ctx.fill();
  ctx.fillStyle='#5b3a8c';ctx.beginPath();ctx.moveTo(-8,-14);ctx.lineTo(8,-14);ctx.lineTo(11,6);ctx.lineTo(-11,6);ctx.closePath();ctx.fill();
  ctx.fillStyle='#e8c15a';for(let k=0;k<3;k++)ctx.fillRect(-1,-11+k*5,2,2);
  ctx.fillStyle='#e7b48c';ctx.beginPath();ctx.arc(0,-22,7,0,TAU);ctx.fill();ctx.fillStyle='#4a2f1d';ctx.beginPath();ctx.arc(0,-24,7.2,Math.PI+.2,TAU-.2);ctx.fill();
  ctx.fillStyle='#d9a441';ctx.fillRect(-6,-27,12,3);
  const f=p.face||0;ctx.fillStyle='#b08a3a';ctx.save();ctx.rotate(f);ctx.fillRect(4,-3,14,6);ctx.fillStyle='#c79bff';ctx.shadowColor='#c79bff';ctx.shadowBlur=8;ctx.fillRect(16,-2,4,4);ctx.restore();
  ctx.restore();
}
function drawCactus(x,y,p,s=1){
  if(heroSheet('cactus',p,x,y-9*s,48*s))return;
  if(S('cactus')){spr('cactus',x,y-9*s,48*s,{flip:Math.cos(p.face)<-.2});return}
  const wk=Math.sin(p.walk||0)*2;ctx.save();ctx.translate(x,y);ctx.scale(s,s);
  ctx.fillStyle='#8a5a2b';ctx.fillRect(-6,6,4,4+wk*.3);ctx.fillRect(2,6,4,4-wk*.3);
  ctx.fillStyle='#3f9d4f';rr(-8,-26,16,34,8);ctx.fill();
  ctx.beginPath();rr(-15,-12+wk*.5,6,12,3);ctx.fill();rr(9,-16-wk*.5,6,12,3);ctx.fill();
  ctx.strokeStyle='#e8ffd0';ctx.lineWidth=1;for(let k=0;k<5;k++){ctx.beginPath();ctx.moveTo(-8,-22+k*6);ctx.lineTo(-10,-23+k*6);ctx.moveTo(8,-22+k*6);ctx.lineTo(10,-23+k*6);ctx.stroke()}
  ctx.fillStyle='#ff8ad1';ctx.beginPath();ctx.arc(0,-27,3,0,TAU);ctx.fill();
  ctx.fillStyle='#1c2330';ctx.fillRect(-4,-17,2,3);ctx.fillRect(2,-17,2,3);ctx.fillRect(-2,-12,4,1);
  ctx.restore();
}
function drawHero(x,y,p,s=1){
  if(p.role==='adv')drawAdventurer(x,y+2*s,p,s);else if(p.role==='portal')drawRiftWalker(x,y+2*s,p,s);
  else if(p.role==='cactus')drawCactus(x,y+2*s,p,s);else drawSpider(x,y+4*s,p,s);
}
function drawSpider(x,y,p,s=1){''')

# room state, update and drawing
rep("  const R=G.room=G.rooms[i];G.roomIdx=i;G.enemies=[];G.shots=[];", "  const R=G.room=G.rooms[i];G.roomIdx=i;G.portals=[];G.enemies=[];G.shots=[];")
rep("  updEnemies(dt);updShots(dt);updSwings(dt);", "  updEnemies(dt);updShots(dt);updSwings(dt);updPortals(dt);")
rep("  // exit zone", "  drawPortals();\n  // exit zone")
rep("if(p.role==='adv')drawAdventurer(sx,gy-arc+2,p);else drawSpider(sx,gy-arc+4,p);", "drawHero(sx,gy-arc,p);")
rep("text((p.ghost?'ghost ':'')+'P'+(p.i+1),sx,gy-arc-(p.role==='adv'?36:24),11,PCOL[p.i],'center','800')",
    "text((p.ghost?'ghost ':'')+'P'+(p.i+1),sx,gy-arc-(p.role==='grd'?24:36),11,PCOL[p.i],'center','800')")

# lobby and joining
rep("    const want=pressed(d,'A')?'adv':pressed(d,'X')?'grd':null;", "    let want=null;for(const b in ROLE_BTN)if(pressed(d,b)){want=ROLE_BTN[b];break}")
rep("snd(want==='adv'?520:390,.1,'triangle',.06)}", "snd(300+ROLEKEYS.indexOf(want)*110,.1,'triangle',.06)}")
rep("if(pressed(d,'A'))addPlayer(id,'adv');else if(pressed(d,'X'))addPlayer(id,'grd')}}",
    "for(const b in ROLE_BTN)if(pressed(d,b)){addPlayer(id,ROLE_BTN[b]);break}}}")
rep("if(sl.role==='adv')drawAdventurer(x+w/2,y+122,fake,2.6);else drawSpider(x+w/2,y+118,fake,2.6);",
    "{fake.role=sl.role;drawHero(x+w/2,y+(sl.role==='grd'?114:120),fake,2.6)}")
rep("text(sl.role==='adv'?'Adventurer':'Guardian',x+w/2,y+166,19,'#fff','center','800');text(sl.role==='adv'?'Sword  ·  Dash':'Battle Axe  ·  Laser Beam',x+w/2,y+188,13,'#aeb8c8','center')}",
    "text(roleOf(sl.role).n,x+w/2,y+166,19,'#fff','center','800');text(roleOf(sl.role).kit,x+w/2,y+188,13,'#aeb8c8','center')}")
rep("else{text('press',x+w/2,y+94,14,'#5d6a82','center');text('✕ / A   Adventurer',x+w/2,y+122,16,'#8f9bb0','center','700');text('□ / X   Guardian',x+w/2,y+148,16,'#8f9bb0','center','700')}",
    "else{text('press to pick a hero',x+w/2,y+66,13,'#5d6a82','center');ROLEKEYS.forEach((k,j)=>text(ROLES[k].btn+'   '+ROLES[k].n,x+w/2,y+98+j*26,15,'#8f9bb0','center','700'))}")

# HUD
rep("text(p.ghost?'GHOST':p.role==='adv'?'Adventurer':'Guardian',", "text(p.ghost?'GHOST':roleOf(p.role).n,")
rep("ctx.fillStyle=cd>=1?(p.role==='adv'?'#7dffb0':'#49c6ff'):'#5d6a82';", "ctx.fillStyle=cd>=1?roleOf(p.role).col:'#5d6a82';")
rep("text(p.role==='adv'?'DASH':'LASER',x+112,y+54,10,'#8f9bb0','left','800');", "text(roleOf(p.role).abil,x+112,y+54,10,'#8f9bb0','left','800');")
rep("text('P'+(i+1)+'  press ✕/A or □/X to join',x+w/2,y+36,12,'#4d586b','center')", "text('P'+(i+1)+'  press ✕ □ △ or R1 to join',x+w/2,y+36,12,'#4d586b','center')")
s = s.replace("R1 / RB: Dash or Laser", "R1 / RB: hero ability").replace("J / H pick hero", "J / H / U / L pick hero")

# a run already going needs the portal list
rep("const RUN_DEFAULTS={", "const RUN_DEFAULTS={portals:[],")
rep("const PLAYER_DEFAULTS={", "const PLAYER_DEFAULTS={portalLock:null,")
open(p, 'w').write(s)
print('patched', p, len(s))
