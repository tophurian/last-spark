#!/usr/bin/env python3
"""Pass 2 (Dec 10): 8-direction hero sheets, L2 melee / R2 ranged, button remapping, hero picker,
Equipment screen (backpack + loadout + workbench), augmentation parts, ramps, enemy pathfinding,
damage numbers, death causes and run recap, the Armadillo hero."""
import sys
p = sys.argv[1] if len(sys.argv) > 1 else 'game.js'
s = open(p, encoding='utf-8').read()

def rep(old, new, n=1):
    global s
    c = s.count(old)
    assert c == n, f'expected {n} match(es), found {c} for: {old[:100]!r}'
    s = s.replace(old, new)

def between(a, b, new, keep_b=True):
    global s
    i = s.index(a); j = s.index(b, i)
    s = s[:i] + new + (s[j:] if keep_b else s[j + len(b):])

# ---------------- 8-direction sheets ----------------
rep("function heroSheet(name,p,x,y,size){const at=p.atkT>0&&S('sheet_'+name+'_attack'),sh=at||S('sheet_'+name);if(!sh)return false;const k=roleRank(p);\n  sprF(sh,at?Math.min(3,(1-p.atkT/.28)*4|0):p.moving?(p.walk/2.4|0)%4:0,dirRow(p.face),x,y,size,k?`hue-rotate(${HUES[k]}deg)`:null);return true}",
    "// 8-direction sheets are 4 wide x 8 tall: down, down-left, left, up-left, up, up-right, right, down-right\n"
    "const dir8=a=>((Math.round((a-Math.PI/2)/(Math.PI/4))%8)+8)%8;\n"
    "function heroSheet(name,p,x,y,size){const at=p.atkT>0&&S('sheet_'+name+'_attack'),sh=at||S('sheet_'+name);if(!sh)return false;const k=roleRank(p);\n"
    "  sprF(sh,at?Math.min(3,(1-p.atkT/.28)*4|0):p.moving?(p.walk/2.4|0)%4:0,sh.height>=sh.width*1.9?dir8(p.face):dirRow(p.face),x,y,size,k?`hue-rotate(${HUES[k]}deg)`:null);return true}")

# ---------------- roles: Armadillo, no fixed pick buttons ----------------
rep("  cactus:{n:'Cactus',abil:'SPINES',col:'#9be564',wpn:'pike',btn:'R1 / RB',kit:'Pike  ·  Spine Burst'}\n};",
    "  cactus:{n:'Cactus',abil:'SPINES',col:'#9be564',wpn:'pike',btn:'R1 / RB',kit:'Pike  ·  Spine Burst'},\n"
    "  dillo:{n:'Armadillo',abil:'ROLL',col:'#ffb35c',wpn:'maul',btn:'',kit:'Maul  ·  Armored Roll'}\n};")
rep("const ROLE_BTN={A:'adv',X:'grd',Y:'portal',RB:'cactus'};", "")
rep("eq:null,am:0,ar:0,yHold:0,yDone:false,last:'m'};fixLoadout(p,true);return p}",
    "eq:null,am:0,ar:0,yHold:0,yDone:false,last:'m',ball:0,parts:[],peq:[],st:{dealt:0,taken:0,kills:0},killedBy:null};fixLoadout(p,true);return p}")

# ---------------- parts, remapping, recap, ramps, pathing (shared helpers) ----------------
HELPERS = r'''
/* ---------------- workbench parts (Dec 10) ---------------- */
const PARTS={
  split:{n:'Split Barrel',c:'#5ff0ff',spr:'aug_split',d:'Ranged attacks fire 2 more side by side (each a bit weaker)'},
  rail:{n:'Rail Barrel',c:'#cfe3ff',spr:'aug_rail',d:'Ranged shots fly faster and go through enemies'},
  coil:{n:'Ricochet Coil',c:'#7dffb0',spr:'aug_coil',d:'Ranged shots bounce off walls twice'},
  fire:{n:'Fire Core',c:'#ff7a1a',spr:'aug_core_fire',el:'fire',d:'Ranged hits set enemies burning'},
  frost:{n:'Frost Core',c:'#9fe6ff',spr:'aug_core_frost',el:'frost',d:'Ranged hits slow enemies'},
  acid:{n:'Acid Core',c:'#9dff3b',spr:'aug_core_acid',el:'acid',d:'Ranged hits poison and corrode (25% more damage taken)'},
  storm:{n:'Storm Core',c:'#ffe14a',spr:'aug_core_storm',el:'storm',d:'Ranged hits arc to one more enemy nearby'}
};
const PARTKEYS=Object.keys(PARTS);
function partCount(p,t){let n=0;for(const a of p.peq||[])if(a.type===t)n++;return n}
function drawPart(type,x,y,size){const P=PARTS[type]||PARTS.split;if(spr(P.spr,x,y,size))return;ctx.fillStyle=P.c;ctx.beginPath();for(let i=0;i<6;i++){const a=i*TAU/6;ctx.lineTo(x+Math.cos(a)*size*.32,y+Math.sin(a)*size*.32)}ctx.closePath();ctx.fill();ctx.fillStyle='rgba(255,255,255,.6)';ctx.beginPath();ctx.arc(x-size*.08,y-size*.08,size*.08,0,TAU);ctx.fill()}
function addPart(p,a){p.parts.push(a);if(p.peq.length<3){p.peq.push(a);return true}return false}
function dropPart(p,a,toss){const i=p.parts.indexOf(a);if(i<0)return;p.parts.splice(i,1);p.peq=p.peq.filter(q=>q!==a);
  const k={kind:'part',type:a.type,owner:-1,x:p.x+(toss?Math.cos(p.face)*30:0),y:p.y+(toss?Math.sin(p.face)*30:18),vx:0,vy:0,thr:0};if(toss){k.vx=Math.cos(p.face)*300;k.vy=Math.sin(p.face)*300;k.thr=.45}
  G.pickups.push(k);fxText(p.x,p.y-30,'dropped '+PARTS[a.type].n,'#e6ebf2')}
function fireRanged(p,w){
  if(!p.peq||!p.peq.length){fireWeapon(p,w);return}
  const sp=partCount(p,'split'),ra=partCount(p,'rail'),co=partCount(p,'coil');
  const ww=Object.assign({},w,{owner:p,els:p.peq.map(a=>PARTS[a.type].el).filter(Boolean)});
  if(ra){ww.pierce=true;ww.speed=(w.speed||640)*(1+.4*ra);ww.life=(w.life||1.1)*(1+.25*ra);if(w.kind!=='shot'&&w.kind!=='boom')ww.dmg*=1+.15*ra}
  if(co)ww.bounce=2*co;
  const k=1+2*sp,f0=p.face;if(sp)ww.dmg*=(1+.8*sp)/k;
  for(let i=0;i<k;i++){p.face=f0+(i-(k-1)/2)*.2;fireWeapon(p,ww)}
  p.face=f0;w.t=ww.t;
}
function partHits(e,d,w){
  for(const el of w.els){
    if(el==='fire')e.burn=3;else if(el==='frost')e.slow=2.4;else if(el==='acid'){e.poison=Math.max(e.poison||0,3);e.corrode=3}
    else if(el==='storm'&&!w.chained){let o=null,bd=160;for(const q of G.enemies){if(q===e||q.hp<=0)continue;const dd=Math.hypot(q.x-e.x,q.y-e.y);if(dd<bd){bd=dd;o=q}}
      if(o){G.beams.push({x1:e.x,y1:e.y,x2:o.x,y2:o.y,t:.15,T:.15,h:0,rgb:'255,236,120',zig:1});hitEnemy(o,d*.5,e.x,e.y,40,Object.assign({},w,{chained:true,els:w.els.filter(x=>x!=='storm')}))}}
  }
}
/* ---------------- button mapping (per controller, kept between runs) ---------------- */
const ACTS=[['melee','Melee attack'],['ranged','Ranged attack'],['ability','Hero ability'],['jump','Jump'],['take','Take loot / hold to drop']];
const DEFMAP={melee:'LT',ranged:'RT',ability:'RB',jump:'B',take:'Y'};
const BTNS=['LT','RT','LB','RB','A','B','X','Y'];
const BL={LT:'L2 / LT',RT:'R2 / RT',LB:'L1 / LB',RB:'R1 / RB',A:'✕ / A',B:'○ / B',X:'□ / X',Y:'△ / Y'};
function mapOf(p){const m=meta.maps&&meta.maps[p.dev];return m?Object.assign({},DEFMAP,m):DEFMAP}
function remap(p,act,dir){meta.maps=meta.maps||{};const m=Object.assign({},mapOf(p)),old=m[act];let i=BTNS.indexOf(old);
  i=(i+dir+BTNS.length)%BTNS.length;const nb=BTNS[i];for(const k in m)if(k!==act&&m[k]===nb)m[k]=old;m[act]=nb;meta.maps[p.dev]=m;storeJ('lastspark_meta',meta)}
/* ---------------- who did it: damage credit and causes of defeat ---------------- */
let HSRC=null;
const art=e=>e.boss?'the '+e.name:(/^[AEIOU]/i.test(e.name)?'an ':'a ')+e.name;
function hitOwner(w,sx,sy){if(w&&w.owner)return w.owner;if(w)for(const p of G.players)if(p.weapons.includes(w))return p;if(sx!=null)for(const p of G.players)if(p.x===sx&&p.y===sy)return p;return null}
function hazName(x,y){const hz=hzAt(x,y);if(hz&&hz.t==='hot')return'a grade '+hz.g+' heat tile';if(hz&&hz.t==='vent')return'a fire vent';return'scorched floor'}
function dmgNum(x,y,d,col,sz){G.fx.push({k:'t',num:1,x:x+rand(-8,8),y,txt:(Math.round(d*10)/10)+'',col,sz,t:.9})}
function numCol(w){if(!w)return'#ffb37a';const els=w.els||[];if(w.mod==='Burning'||els.includes('fire'))return'#ff8a3d';if(w.mod==='Frost'||w.frost||els.includes('frost'))return'#8fe3ff';if(w.poison||els.includes('acid'))return'#a6ff4d';if(els.includes('storm')||w.kind==='chain')return'#ffe14a';return'#fff2b0'}
/* ---------------- ramps: walk up or down freely ---------------- */
function rampAt(x,y){const R=G.room;if(!R.rp||x<0||y<0||x>=RW||y>=RH)return null;return R.rp[idx(x/T|0,y/T|0)]}
function rampFrac(e,rp){const fx=(e.x%T)/T,fy=(e.y%T)/T;return rp.d[0]>0?fx:rp.d[0]<0?1-fx:rp.d[1]>0?fy:1-fy}
function addRamps(R,rng){
  rng=rng||Math.random;const h=R.h,hz=R.hz;R.rp=new Array(COLS*ROWS).fill(null);
  const D=[[1,0],[-1,0],[0,1],[0,-1]],ok=(c,r)=>c>=0&&r>=0&&c<COLS&&r<ROWS;
  for(const L of [0,1]){
    // group the raised areas at level L+1 into connected pieces
    const comp=new Int16Array(COLS*ROWS).fill(-1);let nc=0;
    for(let i=0;i<COLS*ROWS;i++){if(comp[i]>=0||h[i]<L+1||h[i]>=9)continue;const q=[i];comp[i]=nc;
      while(q.length){const n=q.pop(),c=n%COLS,r=n/COLS|0;for(const [dc,dr] of D){const cc=c+dc,rr=r+dr;if(!ok(cc,rr))continue;const m=idx(cc,rr);if(comp[m]<0&&h[m]>=L+1&&h[m]<9){comp[m]=nc;q.push(m)}}}nc++}
    const cand=[];for(let c=0;c<COLS;c++)for(let r=0;r<ROWS;r++){const n=idx(c,r);if(h[n]!==L||hz[n]||R.rp[n]||doorZone(c,r))continue;
      for(const [dc,dr] of D){const mc=c+dc,mr=r+dr,bc=c-dc,br=r-dr;if(!ok(mc,mr)||!ok(bc,br))continue;const m=idx(mc,mr),b=idx(bc,br);
        if(h[m]===L+1&&!R.rp[m]&&h[b]<=L&&!R.rp[b]&&h[b]<9)cand.push({n,c,r,d:[dc,dr],k:comp[m]})}}
    for(let k=0;k<nc;k++){const cs=cand.filter(o=>o.k===k);for(let j=cs.length-1;j>0;j--){const t=rng()*(j+1)|0;[cs[j],cs[t]]=[cs[t],cs[j]]}
      const pickd=[];for(const o of cs){if(pickd.length>=2)break;if(R.rp[o.n])continue;if(pickd.some(q=>Math.abs(q.c-o.c)+Math.abs(q.r-o.r)<5))continue;R.rp[o.n]={d:o.d};pickd.push(o)}}
  }
}
function drawRamp(c,r,rp){
  const R=G.room,th=theme(),h=R.h[idx(c,r)],x=OX+c*T,y0=OY+r*T,L=h*LIFT,U=(h+1)*LIFT,[dx,dy]=rp.d;
  const lift=(cx,cy)=>((dx>0&&cx)||(dx<0&&!cx)||(dy>0&&cy)||(dy<0&&!cy))?U:L;
  const P=[[0,0],[1,0],[1,1],[0,1]].map(([a,b])=>[x+a*T,y0+b*T-lift(a,b)]);
  const g=ctx.createLinearGradient(x+T/2-dx*T/2,y0+T/2-dy*T/2-(L+U)/2,x+T/2+dx*T/2,y0+T/2+dy*T/2-(L+U)/2);g.addColorStop(0,th.top[h]);g.addColorStop(1,th.top[Math.min(2,h+1)]);
  if(dx){ctx.fillStyle=th.face[Math.min(2,h+1)]||'#2c3342';ctx.beginPath();ctx.moveTo(P[3][0],P[3][1]);ctx.lineTo(P[2][0],P[2][1]);ctx.lineTo(P[2][0],y0+T-L);ctx.lineTo(P[3][0],y0+T-L);ctx.fill()}
  ctx.fillStyle=g;ctx.beginPath();P.forEach(q=>ctx.lineTo(q[0],q[1]));ctx.closePath();ctx.fill();
  ctx.strokeStyle='rgba(255,255,255,.16)';ctx.lineWidth=1.5;for(let k=1;k<5;k++){const f=k/5;ctx.beginPath();
    if(dx){const xx=x+(dx>0?f:1-f)*T,ll=L+(U-L)*f;ctx.moveTo(xx,y0-ll);ctx.lineTo(xx,y0+T-ll)}else{const yy=y0+(dy>0?f:1-f)*T,ll=L+(U-L)*f;ctx.moveTo(x,yy-ll);ctx.lineTo(x+T,yy-ll)}ctx.stroke()}
  const cx=x+T/2,cy=y0+T/2-(L+U)/2;ctx.strokeStyle='rgba(255,230,160,.55)';ctx.lineWidth=2.5;ctx.lineCap='round';for(const o of [-7,5]){ctx.beginPath();ctx.moveTo(cx+dx*o-dy*8-dx*6,cy+dy*o-dx*8-dy*6);ctx.lineTo(cx+dx*(o+6),cy+dy*(o+6));ctx.lineTo(cx+dx*o+dy*8-dx*6,cy+dy*o+dx*8-dy*6);ctx.stroke()}ctx.lineCap='butt';
}
/* ---------------- enemy pathfinding: shortest route, using ramps and portals ---------------- */
function flowTo(p){
  const F=G.flow||(G.flow={}),key=G.dungeon*100+G.roomIdx,tc=clamp(p.x/T|0,0,COLS-1),tr=clamp(p.y/T|0,0,ROWS-1),tgt=idx(tc,tr);let f=F[p.i];
  if(f&&f.key===key&&f.tgt===tgt&&G.time-f.t<.5)return f.d;
  const R=G.room,h=R.h,N=COLS*ROWS,d=new Float32Array(N).fill(1e9),done=new Uint8Array(N);d[tgt]=0;
  const pp=(G.portals||[]).map(q=>{const o=portalPartner(q);return o?[idx(q.c,q.r),idx(o.c,o.r)]:null}).filter(Boolean);
  const cost=(a,b)=>{if(h[b]>=9||h[a]>=9)return 1e9;let c=1;if(h[b]>h[a]){if(h[b]>h[a]+1)return 1e9;const rp=R.rp&&R.rp[a];c=rp&&idx((a%COLS)+rp.d[0],(a/COLS|0)+rp.d[1])===b?1:3}
    const z=R.hz[b];if(z&&z.t==='hot')c+=3*z.g;else if(z&&z.t==='vent')c+=2;return c};
  for(let it=0;it<N;it++){let b=-1,bd=1e9;for(let i=0;i<N;i++)if(!done[i]&&d[i]<bd){bd=d[i];b=i}if(b<0)break;done[b]=1;
    const c=b%COLS,r=b/COLS|0;for(const [dc,dr] of [[1,0],[-1,0],[0,1],[0,-1]]){const cc=c+dc,rr=r+dr;if(cc<0||rr<0||cc>=COLS||rr>=ROWS)continue;const a=idx(cc,rr),v=bd+cost(a,b);if(v<d[a])d[a]=v}
    for(const [x,y] of pp){if(y===b&&bd+4<d[x])d[x]=bd+4;if(x===b&&bd+4<d[y])d[y]=bd+4}}
  F[p.i]={key,tgt,t:G.time,d};return d;
}
function steer(e,tg){
  const d=flowTo(tg),c=clamp(e.x/T|0,0,COLS-1),r=clamp(e.y/T|0,0,ROWS-1),n=idx(c,r),cur=d[n];
  if(cur>=1e8||cur<=1.5)return null;
  let best=null,bv=cur;const bias=(e.look&&e.look.rot)||0;
  [[1,0],[-1,0],[0,1],[0,-1]].forEach(([dc,dr],k)=>{const cc=c+dc,rr=r+dr;if(cc<0||rr<0||cc>=COLS||rr>=ROWS)return;const v=d[idx(cc,rr)]+((k+bias*3|0)%4)*.01;if(v<bv){bv=v;best=[cc,rr]}});
  if(!best)return null;return Math.atan2(best[1]*T+T/2-e.y,best[0]*T+T/2-e.x);
}
/* ---------------- the Armadillo: roll into an armored ball ---------------- */
function endRoll(p){if(!(p.ball>0))return;p.ball=0;p.abil=3*(1/(1+G.team.focus));p.abilMax=p.abil;snd(260,.12,'triangle',.05,120);fxBurst(p.x,p.y+6,'#c9a77a',8,90)}
function drawArmadillo(x,y,p,s=1){
  if(p.ball>0){const im=S('sheet_armadillo_ball');if(im){const k=roleRank(p);sprF(im,(p.walk/1.6|0)%4,0,x,y-10*s,54*s,k?`hue-rotate(${HUES[k]}deg)`:null);return}
    ctx.save();ctx.translate(x,y-8*s);ctx.rotate(p.walk*.6);ctx.fillStyle='#8a7a68';ctx.beginPath();ctx.arc(0,0,13*s,0,TAU);ctx.fill();ctx.strokeStyle='#5b5046';ctx.lineWidth=2*s;for(let k=-1;k<=1;k++){ctx.beginPath();ctx.arc(0,0,13*s,-1.2+k*.9,-.6+k*.9);ctx.lineTo(0,0);ctx.stroke()}ctx.restore();return}
  if(heroSheet('armadillo',p,x,y-12*s,62*s))return;
  if(S('armadillo')){spr('armadillo',x,y-9*s,48*s,{flip:Math.cos(p.face)<-.2});return}
  const wk=Math.sin(p.walk||0)*2;ctx.save();ctx.translate(x,y);ctx.scale(s,s);ctx.fillStyle='#6b5a49';ctx.fillRect(-7,4,4,5+wk*.3);ctx.fillRect(3,4,4,5-wk*.3);
  ctx.fillStyle='#a8957d';ctx.beginPath();ctx.ellipse(0,-8,13,12,0,0,TAU);ctx.fill();ctx.strokeStyle='#6d6153';ctx.lineWidth=2;for(let k=-1;k<=1;k++){ctx.beginPath();ctx.moveTo(k*6,-19);ctx.lineTo(k*6,3);ctx.stroke()}
  ctx.fillStyle='#d9b98f';ctx.beginPath();ctx.ellipse(Math.cos(p.face)*9,-6+Math.sin(p.face)*5,6,5,0,0,TAU);ctx.fill();ctx.restore();
}
'''
rep("function updPlayer(p,dt){", HELPERS.lstrip('\n') + "function updPlayer(p,dt){")

# ---------------- updPlayer: triggers, mapping, Armadillo, hazard credit ----------------
rep("  if(p.burn>0){p.burn-=dt;p.burnT-=dt;if(p.burnT<=0){p.burnT=1;if(p.hp>1&&!p.ghost){p.hp--;fxText(p.x,p.y-26,'-1','#ff9a2e')}}}\n  const sp=178*(1+G.team.boots)*(p.air<=0&&onAcid(p)?.7:1);",
    "  if(p.burn>0){p.burn-=dt;p.burnT-=dt;if(p.burnT<=0){p.burnT=1;if(p.hp>1&&!p.ghost&&!(p.ball>0)){p.hp--;p.st.taken++;fxText(p.x,p.y-26,'-1','#ff9a2e',20)}}}\n"
    "  const M=mapOf(p);if(p.ball>0){p.ball-=dt;if(p.ball<=0){p.ball=.001;endRoll(p)}}\n"
    "  const sp=178*(1+G.team.boots)*(p.air<=0&&onAcid(p)?.7:1)*(p.ball>0?1.7:1);")
rep("  else if(P('B')){p.air=JUMP;p.jumpBase=p.gh;snd(500,.08,'sine',.04,300)}\n  if(p.ghost)return;\n  if(p.air<=0&&p.dash<=0){const hd=hazDmg(p.x,p.y);if(hd)hurt(p,hd)}",
    "  else if(P(M.jump)){p.air=JUMP;p.jumpBase=p.gh;snd(500,.08,'sine',.04,300)}\n  if(p.ghost)return;\n"
    "  if(p.air<=0&&p.dash<=0){const hd=hazDmg(p.x,p.y);if(hd){HSRC=hazName(p.x,p.y);hurt(p,hd);HSRC=null}}")
rep("cycleWeapons(p,P);const firing=I.RT||I.A||(meta.rsfire&&(I.ax||I.ay));for(const w of p.weapons)w.t-=dt;\n  if(firing)for(const w of activeW(p))if(w.t<=0)fireWeapon(p,w);",
    "cycleWeapons(p,P);for(const w of p.weapons)w.t-=dt;\n"
    "  {const both=(!Object.values(M).includes('A')&&I.A)||(meta.rsfire&&(I.ax||I.ay)),wm=p.eq.m[p.am],wr=p.eq.r[p.ar];\n"
    "   if(!(p.ball>0)){if((I[M.melee]||both)&&wm&&wm.t<=0){p.last='m';fireWeapon(p,wm)}if((I[M.ranged]||both)&&wr&&wr.t<=0){p.last='r';fireRanged(p,wr)}}}")
rep("  if(P('RB')&&p.abil<=0){\n    const cdm=1/(1+G.team.focus);\n    if(p.role==='adv')",
    "  if(p.role==='dillo'&&P(M.ability)&&p.ball>0)endRoll(p);\n"
    "  else if(P(M.ability)&&p.abil<=0){\n    const cdm=1/(1+G.team.focus);\n"
    "    if(p.role==='dillo'){p.ball=2.5;p.abil=0;p.abilMax=2.5;p.atkT=0;snd(180,.15,'triangle',.06,-60);fxBurst(p.x,p.y,'#c9a77a',10,110)}\n    else if(p.role==='adv')")
rep("  yButton(p,I,dt);\n}", "  yButton(p,I,dt,M.take);\n}")
rep("function yButton(p,I,dt){\n  if(I.Y){", "function yButton(p,I,dt,tb){\n  if(I[tb||'Y']){")
rep("if(p.yHold>=.8&&!p.yDone){p.yDone=true;dropWeapon(p,curW(p),true)}}", "if(p.yHold>=.8&&!p.yDone){p.yDone=true;dropWeapon(p,curW(p),true)}}")
rep("function tryPickup(p){let best=null,bd=34;for(const k of G.pickups){const dd=Math.hypot(k.x-p.x,k.y-p.y);if(dd<bd&&(k.kind==='pow'||k.owner===p.i||k.owner<0)){bd=dd;best=k}}if(best)takePickup(p,best)}",
    "function tryPickup(p){let best=null,bd=34;for(const k of G.pickups){const dd=Math.hypot(k.x-p.x,k.y-p.y);if(dd<bd&&(k.kind==='pow'||k.owner===p.i||k.owner<0)){bd=dd;best=k}}if(best)takePickup(p,best)}")

# ---------------- hurt: Armadillo ball, numbers, credit, causes ----------------
rep("  if(p.ghost||p.inv>0||p.dash>0)return false;", "  if(p.ghost||p.inv>0||p.dash>0||p.ball>0)return false;")
rep("p.hp-=d;p.inv=.9+G.team.aegis;", "p.hp-=d;p.st.taken+=d;p.inv=.9+G.team.aegis;")
rep("fxText(p.x,p.y-26,'-'+d,'#ff5a5a');fxBurst(p.x,p.y,'#ff5a5a',8);", "G.fx.push({k:'t',num:1,x:p.x,y:p.y-30,txt:'-'+d,col:'#ff4d5e',sz:24,t:1});fxBurst(p.x,p.y,'#ff5a5a',8);")
rep("  if(p.hp<=0){p.hp=0;p.ghost=true;fxText(p.x,p.y-44,'GHOST','#bcd');if(G.players.every(q=>q.ghost))gameOver()}",
    "  if(p.hp<=0){p.hp=0;p.ghost=true;p.killedBy=HSRC||'something unseen';fxText(p.x,p.y-44,'GHOST','#bcd');toast(`P${p.i+1} (${roleOf(p.role).n}) was defeated by ${p.killedBy}`);if(G.players.every(q=>q.ghost))gameOver()}")
rep("function hurtBy(e,p,d,sx,sy){if(hurt(p,d,sx,sy)&&e&&e.element)elHit(e.element,p)}",
    "function hurtBy(e,p,d,sx,sy){HSRC=e?art(e):null;const ok=hurt(p,d,sx,sy);HSRC=null;if(ok&&e&&e.element)elHit(e.element,p)}")
rep("function enemyShot(e,a,spd,d,o){G.shots.push(Object.assign({x:e.x,", "function enemyShot(e,a,spd,d,o){G.shots.push(Object.assign({src:art(e),x:e.x,")
rep("else for(const p of G.players)if(!p.ghost&&Math.hypot(p.x-s.x,p.y-s.y)<p.r+s.r){if(hurt(p,s.dmg,s.x-s.vx,s.y-s.vy)&&s.el)elHit(s.el,p);",
    "else for(const p of G.players)if(!p.ghost&&Math.hypot(p.x-s.x,p.y-s.y)<p.r+s.r){HSRC=s.src||'a stray bolt';const hh=hurt(p,s.dmg,s.x-s.vx,s.y-s.vy);HSRC=null;if(hh&&s.el)elHit(s.el,p);")
rep("if(key==='vital'){for(const p of G.players){if(tier>0)p.maxHp++;if(p.ghost){p.ghost=false;p.hp=Math.min(p.maxHp,v);p.inv=1.5;fxText(p.x,p.y-30,'AWAKE!','#ff9db0')}else p.hp=Math.min(p.maxHp,p.hp+v)}}",
    "if(key==='vital'){for(const p of G.players){if(tier>0)p.maxHp++;if(p.ghost){p.ghost=false;p.killedBy=null;p.hp=Math.min(p.maxHp,v);p.inv=1.5;fxText(p.x,p.y-30,'AWAKE!','#ff9db0')}else{p.hp=Math.min(p.maxHp,p.hp+v);G.fx.push({k:'t',num:1,x:p.x,y:p.y-30,txt:'+'+v,col:'#6dff9a',sz:22,t:1})}}}")

# ---------------- hitEnemy: corrode, credit, numbers, parts, core drops ----------------
rep("return}}}e.hp-=d;e.flash=.12;fxText(e.x+rand(-8,8),e.y-e.r-10,(Math.round(d*10)/10)+'','#ffe9a8');",
    "return}}}if(e.corrode>0)d*=1.25;{const who=hitOwner(w,sx,sy);if(who)e.lastBy=who.i;const ow=G.players[e.lastBy];if(ow&&ow.st)ow.st.dealt+=Math.min(d,Math.max(0,e.hp))}\n"
    "  e.hp-=d;e.flash=.12;dmgNum(e.x,e.y-e.r-10,d,numCol(w),w?clamp(14+d*4,15,32):13);if(w&&w.els&&w.els.length)partHits(e,d,w);")
rep("  if(e.hp<=0){G.kills++;{const KD=KINDS[e.kind];if(KD&&KD.onDeath)KD.onDeath(e)}",
    "  if(e.hp<=0){G.kills++;{const ow=G.players[e.lastBy];if(ow&&ow.st)ow.st.kills++}if(e.element&&PARTS[e.element]&&Math.random()<.3){G.pickups.push({kind:'part',type:e.element,owner:-1,x:e.x,y:e.y,vx:0,vy:0,thr:0});fxText(e.x,e.y-30,PARTS[e.element].n+'!',PARTS[e.element].c)}{const KD=KINDS[e.kind];if(KD&&KD.onDeath)KD.onDeath(e)}")
rep("  e.slow-=dt;if(e.burn>0)", "  e.slow-=dt;if(e.corrode>0)e.corrode-=dt;if(e.burn>0)")
rep("kb:w.kb>110?w.kb:90})}", "kb:w.kb>110?w.kb:90,bounce:w.bounce||0})}")

# Triple-shot weapons (a shape built in)
rep("const KMODS={arc:['Quick','Sweeping','Long','Heavy'],thrust:['Quick','Long','Heavy'],ring:['Quick','Long','Heavy'],shot:['Quick','Heavy','Piercing','Twin'],boom:['Quick','Heavy','Twin'],",
    "const KMODS={arc:['Quick','Sweeping','Long','Heavy'],thrust:['Quick','Long','Heavy'],ring:['Quick','Long','Heavy'],shot:['Quick','Heavy','Piercing','Twin','Triple'],boom:['Quick','Heavy','Twin','Triple'],")
rep("  if(mod==='Wide')w.rad*=1.35;", "  if(mod==='Triple'){w.count+=2;w.spread=w.spread||.2;w.dmg*=.6}\n  if(mod==='Wide')w.rad*=1.35;")
rep("const MODDESC={", "const MODDESC={Triple:'fires three side by side',")

# ---------------- pickups: parts ----------------
rep("function takePickup(p,k){\n", "function takePickup(p,k){\n  if(k.kind==='part'){const a={type:k.type},eq=addPart(p,a);fxText(k.x,k.y-24,PARTS[k.type].n+(eq?'':' (backpack)'),PARTS[k.type].c);fxBurst(k.x,k.y,PARTS[k.type].c,14);G.pickups.splice(G.pickups.indexOf(k),1);snd(760,.15,'triangle',.07,300);return}\n")
rep("col=k.kind==='pow'?POW[k.key].c:(PCOL[k.owner]||'#e6ebf2');",
    "col=k.kind==='pow'?POW[k.key].c:k.kind==='part'?PARTS[k.type].c:(PCOL[k.owner]||'#e6ebf2');")
rep("  if(k.kind==='pow'&&S('pow_'+k.key)){", "  if(k.kind==='part'){ctx.fillStyle='rgba(20,26,36,.9)';ctx.beginPath();ctx.arc(x,y,19,0,TAU);ctx.fill();ctx.strokeStyle=col;ctx.lineWidth=2.5;ctx.stroke();ctx.shadowBlur=0;drawPart(k.type,x,y,34)}\n  else if(k.kind==='pow'&&S('pow_'+k.key)){")
rep("text('P'+(k.owner+1),x,y+26,11,col,'center','800')}\n", "if(k.owner>=0)text('P'+(k.owner+1),x,y+26,11,col,'center','800')}\n")
rep("    if(k.kind==='pow'){const P=POW[k.key];title=P.n+' '+ROM[k.tier];desc=P.d(P.v[k.tier],k.tier);col=P.c}",
    "    if(k.kind==='pow'){const P=POW[k.key];title=P.n+' '+ROM[k.tier];desc=P.d(P.v[k.tier],k.tier);col=P.c}\n"
    "    else if(k.kind==='part'){const P=PARTS[k.type];title=P.n;desc=P.d+'  ·  Workbench part for ranged weapons';col=P.c}")
rep("  if(R.wdrop&&!R.wgiven){", "  if(R.type!=='entry'&&(R.type==='boss'||Math.random()<.45)){R.hz[idx(11,6)]=null;G.pickups.push({kind:'part',type:pick(PARTKEYS),owner:-1,x:11*T+T/2,y:6*T+T/2,vx:0,vy:0,thr:0})}\n  if(R.wdrop&&!R.wgiven){")

# ---------------- ramps: generation, movement, drawing ----------------
rep("  {\n  }\n  return R;\n}", "  addRamps(R,mulberry((d*7919+i*104729+(G?G.seed:0))|0));\n  return R;\n}")
rep("  let ledge=false;const base=e.float?8:e.air>0?e.jumpBase+1:e.gh;",
    "  let ledge=false;let base=e.float?8:e.air>0?e.jumpBase+1:e.gh;if(!e.float&&!(e.air>0)&&rampAt(e.x,e.y))base=Math.max(base,hAt(e.x,e.y)+1);")
rep("const entH=e=>e.float?0:e.air>0?Math.max(e.jumpBase,Math.min(hAt(e.x,e.y),e.jumpBase+1)):e.gh;",
    "const entH=e=>{if(e.float)return 0;if(e.air>0)return Math.max(e.jumpBase,Math.min(hAt(e.x,e.y),e.jumpBase+1));const rp=rampAt(e.x,e.y);return rp?hAt(e.x,e.y)+rampFrac(e,rp):e.gh};")
rep("  const hz=R.hz[i];if(!hz)return;\n  if(hz.t==='hot'){", "  if(R.rp&&R.rp[i])drawRamp(c,r,R.rp[i]);\n  const hz=R.hz[i];if(!hz)return;\n  if(hz.t==='hot'){")

# ---------------- enemy pathfinding ----------------
rep("      vx+=Math.cos(ang)*e.spd*dir*sl;vy+=Math.sin(ang)*e.spd*dir*sl;",
    "      if(dir===1&&ang===e.face&&!e.float&&!e.boss){const sa=steer(e,tg);if(sa!=null)ang=sa}\n      vx+=Math.cos(ang)*e.spd*dir*sl;vy+=Math.sin(ang)*e.spd*dir*sl;")

# ---------------- damage number drawing ----------------
rep("    else{ctx.globalAlpha=clamp(f.t*2,0,1);text(f.txt,OX+f.x,OY+f.y,15,f.col,'center','800');ctx.globalAlpha=1}",
    "    else{ctx.globalAlpha=clamp(f.t*2,0,1);const sz=f.sz||15;if(f.num){const pop=1+Math.max(0,f.t-.75)*2.2;ctx.font=`900 ${sz*pop|0}px system-ui,sans-serif`;ctx.textAlign='center';ctx.lineWidth=4;ctx.strokeStyle='rgba(8,10,16,.85)';ctx.strokeText(f.txt,OX+f.x,OY+f.y);ctx.fillStyle=f.col;ctx.fillText(f.txt,OX+f.x,OY+f.y);ctx.textAlign='left'}else text(f.txt,OX+f.x,OY+f.y,sz,f.col,'center','800');ctx.globalAlpha=1}")
rep("function fxText(x,y,txt,col='#fff'){G.fx.push({k:'t',x,y,txt,col,t:.9})}", "function fxText(x,y,txt,col='#fff',sz){G.fx.push({k:'t',x,y,txt,col,t:.9,sz,num:sz?1:0})}")
rep("drawHero(sx,gy-arc,p);", "drawHero(sx,gy-arc,p);if(p.ball>0){ctx.strokeStyle='rgba(255,179,92,.7)';ctx.lineWidth=2;ctx.beginPath();ctx.arc(sx,gy-arc-6,20,-Math.PI/2,-Math.PI/2+TAU*clamp(p.ball/2.5,0,1));ctx.stroke()}")

# ---------------- hero drawing ----------------
rep("  else if(p.role==='cactus')drawCactus(x,y+2*s,p,s);else drawSpider(x,y+4*s,p,s);",
    "  else if(p.role==='cactus')drawCactus(x,y+2*s,p,s);else if(p.role==='dillo')drawArmadillo(x,y+2*s,p,s);else drawSpider(x,y+4*s,p,s);")

# ---------------- lobby: pick with left / right, lock with A ----------------
between("function updLobby(){", "function update(dt){", r'''function updLobby(){
  for(const id in devs){const d=devs[id],sl=lobby.slots.find(s=>s.dev===id),P=k=>pressed(d,k);
    if(P('LB')&&saveData)lobby.resume=!lobby.resume;
    if(!sl){if((P('A')||P('X')||P('Y')||P('RB'))&&lobby.slots.length<4){audioKick();lobby.slots.push({dev:id,role:ROLEKEYS[lobby.slots.length%ROLEKEYS.length],lock:false});snd(300,.1,'triangle',.06)}
      else if(P('START')&&lobby.slots.length){for(const s2 of lobby.slots)s2.lock=true;startRun(lobby.resume&&!!saveData);return}
      continue}
    const nv=navEdge(d);
    if(!sl.lock&&nv.x){const i=ROLEKEYS.indexOf(sl.role);sl.role=ROLEKEYS[(i+nv.x+ROLEKEYS.length)%ROLEKEYS.length];snd(380+((i+nv.x+ROLEKEYS.length)%ROLEKEYS.length)*60,.06,'triangle',.05)}
    else if(P('A')&&!sl.lock){sl.lock=true;snd(660,.14,'triangle',.06,300)}
    if(P('B')){if(sl.lock)sl.lock=false;else lobby.slots.splice(lobby.slots.indexOf(sl),1)}
    if(P('START')){for(const s2 of lobby.slots)s2.lock=true;startRun(lobby.resume&&!!saveData);return}
  }
}
''')
rep("  for(const id in devs){const d=devs[id];if(G.players.length<4&&!G.players.some(p=>p.dev===id)){for(const b in ROLE_BTN)if(pressed(d,b)){addPlayer(id,ROLE_BTN[b]);break}}}",
    "  {const J=LS.join||(LS.join={});for(const id in devs){const d=devs[id];if(G.players.length>=4||G.players.some(p=>p.dev===id)){delete J[id];continue}const P=k=>pressed(d,k);\n"
    "    if(!J[id]){if(P('A'))J[id]={r:0};continue}const nv=navEdge(d);if(nv.x)J[id].r=(J[id].r+nv.x+ROLEKEYS.length)%ROLEKEYS.length;\n"
    "    if(P('B'))delete J[id];else if(P('A')){addPlayer(id,ROLEKEYS[J[id].r]);delete J[id]}}}")
rep("function toLobby(){mode='lobby';", "function toLobby(){mode='lobby';LS.join={};")
rep("    if(!p){text('P'+(i+1)+'  press ✕ □ △ or R1 to join',x+w/2,y+36,12,'#4d586b','center');continue}",
    "    if(!p){const J=LS.join||{},ids=Object.keys(J),jn=J[ids[i-G.players.length]];\n"
    "      if(jn){const rk=ROLEKEYS[jn.r];text('◀  '+ROLES[rk].n+'  ▶',x+w/2,y+28,15,ROLES[rk].col,'center','800');text('✕ / A to join   ○ / B cancel',x+w/2,y+50,11,'#8f9bb0','center','700')}\n"
    "      else text('P'+(i+1)+'  press ✕ / A to join',x+w/2,y+36,12,'#4d586b','center');continue}")
rep("    const cd=p.abil>0?1-p.abil/(p.abilMax||1):1;", "    const cd=p.ball>0?p.ball/2.5:p.abil>0?1-p.abil/(p.abilMax||1):1;")

# lobby drawing
rep("    const sl=lobby.slots[i],x=110+i*270,y=214,w=250,h=206;", "    const sl=lobby.slots[i],x=110+i*270,y=204,w=250,h=230;")
rep("    if(sl){const fake={face:[Math.PI/2,Math.PI,-Math.PI/2,0][(t/1.6|0)%4],",
    "    if(sl){const fake={face:Math.PI/2+((t/1.1|0)%8)*Math.PI/4,")
rep("text(roleOf(sl.role).kit,x+w/2,y+188,13,'#aeb8c8','center')}",
    "text(roleOf(sl.role).kit,x+w/2,y+188,13,'#aeb8c8','center');\n"
    "      if(sl.lock){ctx.fillStyle='#1d2a1f';rr(x+60,y+198,w-120,24,12);ctx.fill();text('READY',x+w/2,y+215,13,'#7dffb0','center','800')}\n"
    "      else{const bob=Math.sin(t*6)*3;text('◀',x+24-bob,y+124,30,PCOL[i],'center','800');text('▶',x+w-24+bob,y+124,30,PCOL[i],'center','800');text('◀ ▶ choose    ✕ / A lock in',x+w/2,y+214,12,'#8f9bb0','center','700')}}")
rep("    else{text('press to pick a hero',x+w/2,y+66,13,'#5d6a82','center');ROLEKEYS.forEach((k,j)=>text(ROLES[k].btn+'   '+ROLES[k].n,x+w/2,y+98+j*26,15,'#8f9bb0','center','700'))}",
    "    else{text('press ✕ / A to join',x+w/2,y+110,15,'#5d6a82','center','700');text(ROLEKEYS.length+' heroes to choose from',x+w/2,y+136,12,'#4d586b','center')}")
rep("text(ready?'Press  OPTIONS / MENU  to start':'Each player: press a button on your controller to pick a hero',W/2,462,24,",
    "text(ready?'Press  OPTIONS / MENU  to start':'Each player: press ✕ / A to join, then pick a hero',W/2,466,24,")
rep("text('1 to 4 players  ·  PS5 and Xbox controllers together  ·  ○ / B leaves  ·  change your pick any time before starting',W/2,490,14,",
    "text('1 to 4 players  ·  PS5 and Xbox together  ·  ◀ ▶ choose, ✕ / A lock in, ○ / B change or leave',W/2,492,14,")
rep("text('Left stick: move     Right stick: aim     R2 / RT: attack     ○ / B: jump     R1 / RB: hero ability',130,614,15,'#d5dbe6');",
    "text('Left stick: move     Right stick: aim     L2: melee     R2: ranged     ○ / B: jump     R1 / RB: hero ability',130,614,15,'#d5dbe6');")
rep("text('D-pad: switch weapons     tap △ / Y: take loot, hold: drop     Select: 3D map     Options: pause, save, backpack',130,638,15,'#d5dbe6');",
    "text('D-pad: switch weapons     tap △ / Y: take loot, hold: drop     Select: 3D map     Options: equipment, save, controls',130,638,15,'#d5dbe6');")
rep("text('Keyboard: WASD move, arrows aim, J or I attack,", "text('Keyboard: WASD move, arrows aim, O melee, I ranged, J both,")
rep("text('Left stick: move   Right stick: aim   R2 / RT: attack   ○ / B: jump   R1 / RB: hero ability',x,OY+RH-110,15,'#e6ebf2','center');",
    "text('Left stick: move   Right stick: aim   L2: melee   R2: ranged   ○ / B: jump   R1 / RB: hero ability',x,OY+RH-110,15,'#e6ebf2','center');")
rep("text('D-pad: switch weapons   tap △ / Y: take loot, hold: drop   Select: 3D map   Options: pause menu',x,OY+RH-86,15,'#e6ebf2','center');",
    "text('D-pad: switch weapons   tap △ / Y: take loot, hold: drop   Select: 3D map   Options: equipment and controls',x,OY+RH-86,15,'#e6ebf2','center');")
rep("RB:!!keys.KeyL,LT:!!keys.KeyO,RT:!!keys.KeyI,", "RB:!!keys.KeyL,LT:!!keys.KeyO,RT:!!keys.KeyI,")

# ---------------- save / load / migrate ----------------
rep("eq:{m:p.eq.m.map(w=>p.weapons.indexOf(w)),r:p.eq.r.map(w=>p.weapons.indexOf(w))},am:p.am,ar:p.ar}))};",
    "eq:{m:p.eq.m.map(w=>p.weapons.indexOf(w)),r:p.eq.r.map(w=>p.weapons.indexOf(w))},am:p.am,ar:p.ar,parts:p.parts.map(a=>a.type),peq:p.peq.map(a=>p.parts.indexOf(a)),st:p.st}))};")
rep("p.am=q.am|0;p.ar=q.ar|0;fixLoadout(p,!q.eq)}",
    "p.am=q.am|0;p.ar=q.ar|0;fixLoadout(p,!q.eq);p.parts=(q.parts||[]).map(t=>({type:t}));p.peq=(q.peq||[]).map(i=>p.parts[i]).filter(Boolean);if(q.st)p.st=Object.assign({dealt:0,taken:0,kills:0},q.st)}")
rep("const PLAYER_DEFAULTS={am:0,", "const PLAYER_DEFAULTS={ball:0,parts:[],peq:[],st:{dealt:0,taken:0,kills:0},killedBy:null,am:0,")
rep("const ENEMY_DEFAULTS={element:null,", "const ENEMY_DEFAULTS={corrode:0,lastBy:-1,element:null,")
rep("  for(const R of G.rooms)fill(R,ROOM_DEFAULTS);", "  for(const R of G.rooms){fill(R,ROOM_DEFAULTS);if(!R.rp)addRamps(R)}G.flow=null;if(LS.pz)LS.pz.tab=(LS.pz.tab|0)%3;")

# ---------------- game over: recap ----------------
rep("  if(mode==='over')drawOverlay('THE SPARK GOES OUT',[",
    "  if(mode==='over'){drawRecap();return}\n  if(mode==='over')drawOverlay('THE SPARK GOES OUT',[")

# ---------------- pause: Equipment / Stats / Menu ----------------
PAUSE = open(__file__.replace('2026-12-10-pass2.py', 'pass2_pause.js'), encoding='utf-8').read()
between("/* ---------------- pause menu with tabs (Dec 10) ---------------- */", "function drawOverlay(title,lines){", PAUSE)
rep("if(P('START')){mode='pause';LS.pz={tab:0,cur:0,pi:p.i,conf:false};snd(400,.06);return}",
    "if(P('START')){mode='pause';LS.pz={tab:0,cur:0,pi:p.i,conf:false,foc:'bag',bi:0,si:0,pick:null};snd(400,.06);return}")

open(p, 'w', encoding='utf-8').write(s)
print('patched', p)
