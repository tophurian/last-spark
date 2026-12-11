#!/usr/bin/env python3
"""Pass 1 (Dec 10): R2 attack + right-stick aim, D-pad weapon slots, hold-Y drop,
tabbed pause menu (Menu / Stats / Backpack / Loadout), map on Select, power-up percentages."""
import re, sys
p = sys.argv[1] if len(sys.argv) > 1 else 'game.js'
s = open(p, encoding='utf-8').read()

def rep(old, new, n=1):
    global s
    c = s.count(old)
    assert c == n, f'expected {n} match(es), found {c} for: {old[:90]!r}'
    s = s.replace(old, new)

def rep_line(start, new):
    """replace the whole line that begins (after indent) with `start`"""
    global s
    i = s.index(start)
    j = s.index('\n', i)
    s = s[:i] + new + s[j:]

# ---------- input ----------
rep("const BLANK={mx:0,my:0,ax:0,ay:0,A:false,B:false,X:false,Y:false,LB:false,RB:false,LT:false,START:false};",
    "const BLANK={mx:0,my:0,ax:0,ay:0,A:false,B:false,X:false,Y:false,LB:false,RB:false,LT:false,RT:false,SEL:false,DU:false,DD:false,DL:false,DR:false,START:false};")
rep("    if(b(14))mx=-1;if(b(15))mx=1;if(b(12))my=-1;if(b(13))my=1;\n", "")
rep("d.cur={mx,my,ax,ay,A:b(0),B:b(1),X:b(2),Y:b(3),LB:b(4),RB:b(5)||b(7),LT:b(6),START:b(9)};",
    "d.cur={mx,my,ax,ay,A:b(0),B:b(1),X:b(2),Y:b(3),LB:b(4),RB:b(5),LT:b(6),RT:b(7),SEL:b(8)||b(17),START:b(9),DU:b(12),DD:b(13),DL:b(14),DR:b(15)};")
rep("RB:!!keys.KeyL,LT:!!keys.KeyO,START:!!keys.Enter};",
    "RB:!!keys.KeyL,LT:!!keys.KeyO,RT:!!keys.KeyI,SEL:!!keys.KeyM,START:!!keys.Enter,DU:!!keys.KeyR,DD:!!keys.KeyG,DL:!!keys.KeyQ,DR:!!keys.KeyE};")

# ---------- player model ----------
rep_line("function mkPlayer(dev,role,i)",
    "function mkPlayer(dev,role,i){const p={dev,role,i,x:0,y:0,r:13,gh:0,air:0,jumpBase:0,hp:5,maxHp:5,face:0,weapons:[makeWeapon(roleOf(role).wpn,null,0)],abil:0,inv:0,ghost:false,kx:0,ky:0,dash:0,dashA:0,walk:0,eq:null,am:0,ar:0,yHold:0,yDone:false,last:'m'};fixLoadout(p,true);return p}")

LOADOUT = r'''
/* ---------------- weapon slots, backpack, dropping (Dec 10) ---------------- */
const isMelee=w=>w.kind==='arc'||w.kind==='thrust'||w.kind==='ring';
const slotOf=w=>isMelee(w)?'m':'r';
function fixLoadout(p,fill){
  const eq=p.eq=p.eq||{m:[],r:[]};
  for(const k of ['m','r']){
    eq[k]=eq[k].filter((w,i,a)=>p.weapons.includes(w)&&a.indexOf(w)===i&&slotOf(w)===k);
    if(fill)for(const w of p.weapons)if(eq[k].length<3&&slotOf(w)===k&&!eq[k].includes(w))eq[k].push(w);
  }
  if(!eq.m.length&&!eq.r.length&&p.weapons.length){const w=p.weapons[0];eq[slotOf(w)].push(w)}
  p.am=eq.m.length?((p.am%eq.m.length)+eq.m.length)%eq.m.length:0;
  p.ar=eq.r.length?((p.ar%eq.r.length)+eq.r.length)%eq.r.length:0;
  if(!eq[p.last].length)p.last=p.last==='m'?'r':'m';
}
function activeW(p){const o=[],a=p.eq.m[p.am],b=p.eq.r[p.ar];if(a)o.push(a);if(b)o.push(b);return o}
function curW(p){const a=p.eq[p.last];const w=a[p.last==='m'?p.am:p.ar];return w||p.eq.m[p.am]||p.eq.r[p.ar]||null}
function addWeapon(p,w){p.weapons.push(w);const k=slotOf(w);if(p.eq.m.length+p.eq.r.length===0||p.eq[k].length<3){p.eq[k].push(w);fixLoadout(p);return true}return false}
function cycleWeapons(p,P){
  const step=(k,d)=>{const a=p.eq[k];if(a.length<2)return;const f=k==='m'?'am':'ar';p[f]=(p[f]+d+a.length)%a.length;p.last=k;
    const w=a[p[f]];fxText(p.x,p.y-34,w.name,PCOL[p.i]);snd(k==='m'?420:520,.05,'triangle',.04)};
  if(P('DL'))step('m',-1);if(P('DR'))step('m',1);if(P('DU'))step('r',1);if(P('DD'))step('r',-1);
}
function dropWeapon(p,w,toss){
  if(!w)return false;
  if(p.weapons.length<=1){fxText(p.x,p.y-30,'your last weapon!','#ff9db0');return false}
  p.weapons.splice(p.weapons.indexOf(w),1);fixLoadout(p,true);
  const a=p.face,k={kind:'wpn',wp:w,owner:-1,x:p.x+(toss?Math.cos(a)*30:0),y:p.y+(toss?Math.sin(a)*30:18),vx:0,vy:0,thr:0};
  if(toss){k.vx=Math.cos(a)*300;k.vy=Math.sin(a)*300;k.thr=.45}
  G.pickups.push(k);fxText(p.x,p.y-30,'dropped '+w.name,'#e6ebf2');snd(300,.1,'triangle',.05,-100);return true;
}
function updPickups(dt){
  let dead=false;
  for(const k of G.pickups){if(!(k.thr>0))continue;k.thr-=dt;const f=Math.pow(.02,dt);k.vx*=f;k.vy*=f;
    k.x=clamp(k.x+k.vx*dt,24,RW-24);k.y=clamp(k.y+k.vy*dt,24,RH-24);
    if(k.thr<=0&&hazDmg(k.x,k.y)>0){k.dead=true;dead=true;fxBurst(k.x,k.y,'#ff9a2e',14,160);fxText(k.x,k.y-20,'burned up!','#ff9a2e');snd(160,.25,'sawtooth',.05,-60)}}
  if(dead)G.pickups=G.pickups.filter(k=>!k.dead);
}
function tryPickup(p){let best=null,bd=34;for(const k of G.pickups){const dd=Math.hypot(k.x-p.x,k.y-p.y);if(dd<bd&&(k.kind==='pow'||k.owner===p.i||k.owner<0)){bd=dd;best=k}}if(best)takePickup(p,best)}
function yButton(p,I,dt){
  if(I.Y){p.yHold+=dt;if(p.yHold>=.8&&!p.yDone){p.yDone=true;dropWeapon(p,curW(p),true)}}
  else{if(p.yHold>0&&!p.yDone)tryPickup(p);p.yHold=0;p.yDone=false}
}
function drawYRings(){
  for(const p of G.players){if(!(p.yHold>.15)||p.yDone)continue;const x=OX+p.x,y=OY+p.y-entH(p)*LIFT-entArc(p)-40,f=clamp(p.yHold/.8,0,1);
    ctx.lineWidth=5;ctx.strokeStyle='rgba(255,255,255,.18)';ctx.beginPath();ctx.arc(x,y,13,0,TAU);ctx.stroke();
    ctx.strokeStyle=f>.99?'#ff9db0':'#ffd666';ctx.beginPath();ctx.arc(x,y,13,-Math.PI/2,-Math.PI/2+TAU*f);ctx.stroke();
    text('DROP',x,y-20,10,'#ffd666','center','800')}
}
function powLabel(k){const t=G.team,n=t.counts[k]||0,r1=v=>Math.round(v*10)/10;switch(k){
  case'boots':return'Speed +'+pct(t.boots);case'ward':return'Armor '+(Math.round(t.ward*100)/100);case'vital':return'Vital ×'+n;
  case'coil':return'Attack +'+pct(t.coil);case'rune':return'Reach +'+pct(t.rune);case'might':return'Damage +'+pct(t.might);
  case'aegis':return'Safety +'+r1(t.aegis)+'s';case'focus':return'Recharge +'+pct(t.focus);default:return POW[k].n}}
'''
rep("function updPlayer(p,dt){", LOADOUT.lstrip('\n') + "function updPlayer(p,dt){")

# ---------- updPlayer ----------
rep("if(P('START')){mode='pause';snd(400,.06);return}",
    "if(P('START')){mode='pause';LS.pz={tab:0,cur:0,pi:p.i,conf:false};snd(400,.06);return}")
rep("  if(P('LB'))G.map=!G.map;\n  if(P('LT'))saveRun(true);\n", "  if(P('SEL'))G.map=!G.map;\n")
rep("const firing=I.A||I.ax||I.ay;for(const w of p.weapons){w.t-=dt;if(firing&&w.t<=0)fireWeapon(p,w)}",
    "cycleWeapons(p,P);const firing=I.RT||I.A||(meta.rsfire&&(I.ax||I.ay));for(const w of p.weapons)w.t-=dt;\n  if(firing)for(const w of activeW(p))if(w.t<=0)fireWeapon(p,w);")
rep("  if(P('Y')){let best=null,bd=34;for(const k of G.pickups){const dd=Math.hypot(k.x-p.x,k.y-p.y);if(dd<bd&&(k.kind==='pow'||k.owner===p.i)){bd=dd;best=k}}if(best)takePickup(p,best)}\n",
    "  yButton(p,I,dt);\n")

# ---------- pickups ----------
rep("else{p.weapons.push(k.wp);if(p.weapons.length>6)p.weapons.splice(1,1);fxText(k.x,k.y-24,k.wp.name,PCOL[p.i]);",
    "else{const eqd=addWeapon(p,k.wp);fxText(k.x,k.y-24,k.wp.name+(eqd?'':' (backpack)'),PCOL[p.i]);")
rep("updEnemies(dt);updShots(dt);updSwings(dt);updPortals(dt);", "updEnemies(dt);updShots(dt);updSwings(dt);updPortals(dt);updPickups(dt);")
rep("col=k.kind==='pow'?POW[k.key].c:PCOL[k.owner];", "col=k.kind==='pow'?POW[k.key].c:(PCOL[k.owner]||'#e6ebf2');")
rep("else{const w=k.wp;title=w.name;col=PCOL[k.owner];", "else{const w=k.wp;title=w.name;col=PCOL[k.owner]||'#e6ebf2';")
rep("(k.owner!==near.i?`  (P${k.owner+1}'s)`:near.weapons.length>=6?`  Replaces ${near.weapons[1].name}`:'  Adds to your arsenal')}",
    "(k.owner>=0&&k.owner!==near.i?`  (P${k.owner+1}'s)`:'  '+(near.eq&&near.eq[slotOf(w)].length<3?'Equips in your '+(isMelee(w)?'melee':'ranged')+' slots':'Goes in your backpack'))}")
rep("const can=k.kind==='pow'||k.owner===near.i;text(can?'△ / Y  to take'", "const can=k.kind==='pow'||k.owner===near.i||k.owner<0;text(can?'tap △ / Y  to take'")

# ---------- save / load / migrate ----------
rep("weapons:p.weapons.map(w=>({type:w.type,mod:w.mod,tier:w.tier}))}))};",
    "weapons:p.weapons.map(w=>({type:w.type,mod:w.mod,tier:w.tier})),eq:{m:p.eq.m.map(w=>p.weapons.indexOf(w)),r:p.eq.r.map(w=>p.weapons.indexOf(w))},am:p.am,ar:p.ar}))};")
rep("p.weapons=q.weapons.map(w=>makeWeapon(w.type,w.mod,w.tier))}",
    "p.weapons=q.weapons.map(w=>makeWeapon(w.type,w.mod,w.tier));p.eq={m:((q.eq&&q.eq.m)||[]).map(i=>p.weapons[i]).filter(Boolean),r:((q.eq&&q.eq.r)||[]).map(i=>p.weapons[i]).filter(Boolean)};p.am=q.am|0;p.ar=q.ar|0;fixLoadout(p,!q.eq)}")
rep("    p.weapons=p.weapons.map(w=>{if(!WPN[w.type])return w;const n=makeWeapon(w.type,w.mod,w.tier);n.t=w.t||0;n.flip=w.flip||1;return n})}",
    "    const old=p.weapons,ei=p.eq?{m:p.eq.m.map(w=>old.indexOf(w)),r:p.eq.r.map(w=>old.indexOf(w))}:null;\n"
    "    p.weapons=old.map(w=>{if(!WPN[w.type])return w;const n=makeWeapon(w.type,w.mod,w.tier);n.t=w.t||0;n.flip=w.flip||1;return n});\n"
    "    p.eq=ei?{m:ei.m.map(i=>p.weapons[i]).filter(Boolean),r:ei.r.map(i=>p.weapons[i]).filter(Boolean)}:null;fixLoadout(p,!ei)}")
rep("const PLAYER_DEFAULTS={portalLock:null,", "const PLAYER_DEFAULTS={am:0,ar:0,yHold:0,yDone:false,last:'m',portalLock:null,")
rep("const w=makeWeapon(type,mod||null,tier|0);p.weapons.push(w);push();return w.name}", "const w=makeWeapon(type,mod||null,tier|0);addWeapon(p,w);push();return w.name}")

# ---------- pause menu ----------
PAUSE = r'''
/* ---------------- pause menu with tabs (Dec 10) ---------------- */
const PZ=()=>LS.pz||(LS.pz={tab:0,cur:0,pi:0,conf:false});
const PTABS=['Menu','Stats','Backpack','Loadout'];
function navEdge(d){const c=d.cur,q=d.prev;let x=0,y=0;
  if((c.DL&&!q.DL)||(c.ax<-.5&&q.ax>=-.5)||(c.mx<-.6&&q.mx>=-.6))x=-1;
  if((c.DR&&!q.DR)||(c.ax>.5&&q.ax<=.5)||(c.mx>.6&&q.mx<=.6))x=1;
  if((c.DU&&!q.DU)||(c.ay<-.5&&q.ay>=-.5)||(c.my<-.6&&q.my>=-.6))y=-1;
  if((c.DD&&!q.DD)||(c.ay>.5&&q.ay<=.5)||(c.my>.6&&q.my<=.6))y=1;
  return {x,y}}
function menuRows(z){return [
  {t:'Resume',f:()=>{mode='play'}},
  {t:'Save run',f:()=>saveRun(true)},
  {t:'Right stick also attacks:  '+(meta.rsfire?'ON  (old style)':'OFF  (R2 attacks)'),f:()=>{meta.rsfire=!meta.rsfire;storeJ('lastspark_meta',meta)}},
  {t:z.conf?'Press ✕ / A again to end the run':'End run and pick heroes again',f:()=>{if(z.conf){z.conf=false;toLobby()}else z.conf=true}}]}
function equipToggle(p,w){
  const k=slotOf(w),a=p.eq[k],i=a.indexOf(w);
  if(i>=0){if(p.eq.m.length+p.eq.r.length<=1)return;a.splice(i,1)}
  else if(a.length<3)a.push(w);else a[k==='m'?p.am:p.ar]=w;
  fixLoadout(p)}
function cycleSlot(p,ci,dir){
  const k=ci<3?'m':'r',si=ci%3,a=p.eq[k],cur=a[si]||null;
  const opts=[null].concat(p.weapons.filter(w=>slotOf(w)===k&&(!a.includes(w)||w===cur)));
  const nx=opts[(opts.indexOf(cur)+dir+opts.length)%opts.length];
  if(nx===null){if(!cur)return;if(p.eq.m.length+p.eq.r.length<=1)return;a.splice(si,1)}
  else if(si<a.length)a[si]=nx;else a.push(nx);
  fixLoadout(p)}
function updPause(dt){
  const z=PZ(),n=G.players.length;if(z.pi>=n)z.pi=0;const p=G.players[z.pi];
  if(G.toast){G.toast.t-=dt;if(G.toast.t<=0)G.toast=null}
  for(const id in devs){const d=devs[id],P=k=>pressed(d,k);
    if(P('START')){mode='play';snd(400,.06);return}
    if(P('B')){if(z.conf)z.conf=false;else{mode='play';return}}
    if(P('LB')){z.tab=(z.tab+3)%4;z.cur=0;z.conf=false}
    if(P('RB')){z.tab=(z.tab+1)%4;z.cur=0;z.conf=false}
    if(n>1&&P('LT')){z.pi=(z.pi+n-1)%n;z.cur=0}
    if(n>1&&P('RT')){z.pi=(z.pi+1)%n;z.cur=0}
    const q=G.players[z.pi],nv=navEdge(d);
    const rows=z.tab===0?4:z.tab===2?q.weapons.length:z.tab===3?6:0;
    if(nv.y&&rows){z.cur=(z.cur+nv.y+rows)%rows;snd(500,.03,'triangle',.03)}
    if(z.tab===3){if(nv.x)cycleSlot(q,z.cur,nv.x);if(P('A'))cycleSlot(q,z.cur,1)}
    else if(z.tab===0&&P('A')){const r=menuRows(z)[z.cur];if(r){r.f();if(mode!=='pause')return}}
    else if(z.tab===2&&q.weapons.length){z.cur=Math.min(z.cur,q.weapons.length-1);
      if(P('A'))equipToggle(q,q.weapons[z.cur]);
      if(P('Y')){dropWeapon(q,q.weapons[z.cur],false);z.cur=Math.min(z.cur,q.weapons.length-1)}}
  }
}
function wStat(w){return `${Math.round(w.dmg*(1+G.team.might)*10)/10} dmg  ·  ${((1+G.team.coil)/w.cd).toFixed(1)} / s`}
function slotTag(p,w){const k=slotOf(w),i=p.eq[k].indexOf(w);return i<0?'':(k==='m'?'M':'R')+(i+1)}
function drawPause(){
  const z=PZ(),p=G.players[z.pi]||G.players[0];
  ctx.fillStyle='rgba(6,8,12,.9)';ctx.fillRect(0,0,W,H);
  text('PAUSED',W/2,62,38,'#fff','center','800');
  text(`Dungeon ${G.dungeon}  ·  ${G.room.name}`,W/2,88,15,'#ffd666','center','700');
  const tw=170,x0=W/2-tw*2;
  PTABS.forEach((t,i)=>{const on=i===z.tab;ctx.fillStyle=on?'#243049':'#131822';rr(x0+i*tw+4,106,tw-8,36,10);ctx.fill();if(on){ctx.strokeStyle='#7aa7ff';ctx.lineWidth=2;ctx.stroke()}
    text(t,x0+i*tw+tw/2,130,16,on?'#fff':'#8f9bb0','center','800')});
  text('◀ L1 / LB',x0-14,130,13,'#5d6a82','right','700');text('R1 / RB ▶',x0+tw*4+14,130,13,'#5d6a82','left','700');
  if(z.tab>0&&G.players.length){const col=PCOL[p.i];ctx.fillStyle='#131822';rr(W/2-190,152,380,32,16);ctx.fill();
    text(`P${p.i+1}  ·  ${p.ghost?'Ghost':roleOf(p.role).n}`,W/2,174,16,col,'center','800');
    if(G.players.length>1){text('◀ L2',W/2-168,174,12,'#5d6a82','left','700');text('R2 ▶',W/2+168,174,12,'#5d6a82','right','700')}}
  let foot='';
  if(z.tab===0){
    menuRows(z).forEach((r,i)=>{const on=i===z.cur,y=190+i*62;ctx.fillStyle=on?'#243049':'#131822';rr(W/2-300,y,600,50,12);ctx.fill();if(on){ctx.strokeStyle='#7aa7ff';ctx.lineWidth=2;ctx.stroke()}
      text(r.t,W/2,y+32,19,on?'#fff':'#c8cfdb','center',on?'800':'600')});
    foot='▲▼ choose     ✕ / A select     ○ / B or Options: keep playing';
  }else if(z.tab===1){
    const t=G.team;ctx.fillStyle='#10141c';rr(90,198,520,420,14);ctx.fill();rr(650,198,540,420,14);ctx.fill();
    text('TEAM BONUSES',112,226,13,'#5d6a82','left','800');let y=256,any=false;
    for(const k of POWKEYS){const c=t.counts[k];if(!c)continue;any=true;spr('pow_'+k,126,y-5,22);text(powLabel(k),150,y,16,POW[k].c,'left','800');text(`${POW[k].n} ×${c}`,590,y,13,'#8f9bb0','right','600');y+=34}
    if(!any)text('No power-ups yet. Step on a reward after a room is cleared.',112,y,14,'#4d586b');
    text(`${p.ghost?'GHOST':roleOf(p.role).n}`.toUpperCase(),672,226,13,PCOL[p.i],'left','800');
    text(`Health  ${p.hp} / ${p.maxHp}`,672,262,16,'#ff9aa8','left','700');
    const base={adv:2.2,grd:4.2,portal:.7,cactus:3.2}[p.role]||3,cd=base/(1+t.focus);
    text(`${roleOf(p.role).abil}:  recharges every ${Math.round(cd*10)/10}s`,672,292,16,roleOf(p.role).col,'left','700');
    text('EQUIPPED',672,334,13,'#5d6a82','left','800');y=364;
    for(const w of p.eq.m.concat(p.eq.r)){spr('wpn_'+w.type,690,y-5,28);text(w.name,716,y,15,'#e6ebf2','left','700');text(wStat(w),1170,y,13,'#aeb8c8','right','600');y+=34}
    text(`${p.weapons.length} weapon${p.weapons.length===1?'':'s'} in total`,672,y+16,13,'#8f9bb0','left','600');
    foot='L2 / R2: other player     ○ / B: keep playing';
  }else if(z.tab===2){
    const ws=p.weapons,vis=8,top=clamp(z.cur-3,0,Math.max(0,ws.length-vis));
    for(let i=top;i<Math.min(ws.length,top+vis);i++){const w=ws[i],on=i===z.cur,y=198+(i-top)*52;
      ctx.fillStyle=on?'#243049':'#131822';rr(140,y,640,46,10);ctx.fill();if(on){ctx.strokeStyle='#7aa7ff';ctx.lineWidth=2;ctx.stroke()}
      spr('wpn_'+w.type,172,y+23,30);text(w.name,200,y+29,16,on?'#fff':'#c8cfdb','left','700');
      const tg=slotTag(p,w);if(tg){ctx.fillStyle='#2c4a36';rr(560,y+10,44,26,8);ctx.fill();text(tg,582,y+29,14,'#7dffb0','center','800')}
      text(wStat(w),764,y+29,12,'#8f9bb0','right','600')}
    if(ws.length>vis)text(`${z.cur+1} / ${ws.length}`,460,198+vis*52+16,12,'#5d6a82','center','700');
    const w=ws[Math.min(z.cur,ws.length-1)];
    ctx.fillStyle='#10141c';rr(810,198,380,300,14);ctx.fill();
    if(w){spr('wpn_'+w.type,1000,262,64);text(w.name,1000,324,18,'#fff','center','800');text(isMelee(w)?'Melee weapon':'Ranged weapon',1000,348,13,'#8f9bb0','center','700');
      text(wStat(w),1000,374,15,'#ffd666','center','700');
      const words=(w.d+(w.mod?', '+MODDESC[w.mod]:'')).split(' ');let line='',yy=406;
      for(const wd of words){if((line+wd).length>34){text(line,1000,yy,13,'#c8cfdb','center');line='';yy+=20}line+=wd+' '}text(line,1000,yy,13,'#c8cfdb','center')}
    foot='▲▼ choose     ✕ / A equip or unequip     △ / Y drop it on the floor     L2 / R2: other player';
  }else{
    const rowsK=[['m','MELEE  ·  D-pad ◀ ▶'],['r','RANGED  ·  D-pad ▲ ▼']];
    rowsK.forEach(([k,label],ri)=>{const y0=206+ri*190;text(label,140,y0,14,'#8f9bb0','left','800');
      for(let s=0;s<3;s++){const ci=ri*3+s,on=ci===z.cur,x=140+s*350,w=p.eq[k][s],y=y0+14;
        ctx.fillStyle=on?'#243049':'#131822';rr(x,y,330,130,14);ctx.fill();if(on){ctx.strokeStyle='#7aa7ff';ctx.lineWidth=2;ctx.stroke()}
        text(`${k==='m'?'M':'R'}${s+1}`,x+16,y+26,14,'#5d6a82','left','800');
        if(w){spr('wpn_'+w.type,x+54,y+78,50);text(w.name,x+92,y+70,15,'#e6ebf2','left','700');text(wStat(w),x+92,y+96,12,'#aeb8c8','left','600')}
        else text('empty',x+165,y+78,15,'#4d586b','center','700')}});
    foot='▲▼ ◀▶ choose a slot and change its weapon     ✕ / A next weapon     L2 / R2: other player';
  }
  text(foot,W/2,664,14,'#8f9bb0','center','600');
  if(G.toast){ctx.font='700 16px system-ui';const tw2=ctx.measureText(G.toast.txt).width+40;ctx.fillStyle='rgba(30,50,36,.95)';rr(W/2-tw2/2,676,tw2,32,16);ctx.fill();text(G.toast.txt,W/2,698,16,'#7dffb0','center','700')}
}
'''
rep("function drawOverlay(title,lines){", PAUSE.lstrip('\n') + "function drawOverlay(title,lines){")
rep("  if(mode==='pause')drawOverlay('PAUSED',[`Dungeon ${G.dungeon}  ·  ${G.room.name}`,'Options / Menu or ○ / B:  keep playing','L2 / LT:  save this run','△ / Y:  end run and pick heroes again']);",
    "  if(mode==='pause')drawPause();")
i = s.index("  if(mode==='pause'){\n    if(anyPressed('START')||anyPressed('B'))mode='play';")
j = s.index("    return;\n  }", i) + len("    return;\n  }")
s = s[:i] + "  if(mode==='pause'){updPause(dt);return}" + s[j:]

# ---------- HUD ----------
rep_line("const w0=p.weapons[p.weapons.length-1];",
 "    {const wm=p.eq.m[p.am],wr=p.eq.r[p.ar];ctx.font='600 11px system-ui,sans-serif';const fit=t=>{let q=t;while(ctx.measureText(q).width>100&&q.length>4)q=q.slice(0,-1);return q===t?q:q.trim()+'…'};\n"
 "      text('M  '+(wm?fit(wm.name):'-'),x+w-10,y+20,11,p.last==='m'?'#fff':'#9aa6ba','right','700');text('R  '+(wr?fit(wr.name):'-'),x+w-10,y+36,11,p.last==='r'?'#fff':'#9aa6ba','right','700');\n"
 "      const pp=(a,c)=>[0,1,2].map(i=>i<a.length?(i===c?'●':'○'):'·').join(' ');text(pp(p.eq.m,p.am)+'     '+pp(p.eq.r,p.ar),x+w-10,y+54,11,'#8f9bb0','right','600')}")
rep_line("for(const k of POWKEYS){const n=G.team.counts[k];if(!n)continue;",
 "  for(const k of POWKEYS){const n=G.team.counts[k];if(!n)continue;if(!spr('pow_'+k,x+5,83,17)){ctx.fillStyle=POW[k].c;ctx.beginPath();ctx.arc(x+5,84,5,0,TAU);ctx.fill()}const lb=powLabel(k);text(lb,x+16,88,11,POW[k].c);ctx.font='700 11px system-ui';x+=28+ctx.measureText(lb).width}")
rep("  drawHUD();text('build '", "  drawYRings();drawHUD();text('build '")

# ---------- help text ----------
rep("text('Left stick: move      Right stick: aim and attack      ○ / B: jump      R1 / RB: hero ability',x,OY+RH-110,15,'#e6ebf2','center');",
    "text('Left stick: move   Right stick: aim   R2 / RT: attack   ○ / B: jump   R1 / RB: hero ability',x,OY+RH-110,15,'#e6ebf2','center');")
rep("text('△ / Y: take loot      L1 / LB: 3D map      L2 / LT: save      Options / Menu: pause',x,OY+RH-86,15,'#e6ebf2','center');",
    "text('D-pad: switch weapons   tap △ / Y: take loot, hold: drop   Select: 3D map   Options: pause menu',x,OY+RH-86,15,'#e6ebf2','center');")
rep("text('Left stick: move     Right stick: aim and attack     ○ / B: jump     R1 / RB: hero ability     △ / Y: take loot',130,614,15,'#d5dbe6');",
    "text('Left stick: move     Right stick: aim     R2 / RT: attack     ○ / B: jump     R1 / RB: hero ability',130,614,15,'#d5dbe6');")
rep("text('✕ / A also attacks the way you face     L1 / LB: 3D map     L2 / LT: save     Options / Menu: pause',130,638,15,'#d5dbe6');",
    "text('D-pad: switch weapons     tap △ / Y: take loot, hold: drop     Select: 3D map     Options: pause, save, backpack',130,638,15,'#d5dbe6');")
rep("text('Keyboard: WASD move, arrow keys aim and attack, K jump, L ability, U take, J / H / U / L pick hero, M map, O save, Enter start/pause.  F or click: full screen',130,660,12,'#8f9bb0');",
    "text('Keyboard: WASD move, arrows aim, J or I attack, K jump, L ability, U take / hold to drop, Q E R G switch weapons, M map, Enter pause.  F or click: full screen',130,660,12,'#8f9bb0');")

open(p, 'w', encoding='utf-8').write(s)
print('patched', p)
