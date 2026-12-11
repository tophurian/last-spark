#!/usr/bin/env python3
"""Dec 11: phone and tablet play. Thumb sticks, on-screen buttons, tappable menus, auto-jump at ledges,
and tapping the phone's top corners as shoulder buttons (motion sensor)."""
import sys
p = sys.argv[1] if len(sys.argv) > 1 else 'game.js'
s = open(p, encoding='utf-8').read()

def rep(old, new, n=1):
    global s
    c = s.count(old)
    assert c == n, f'expected {n} match(es), found {c} for: {old[:100]!r}'
    s = s.replace(old, new)

TOUCH = r'''
/* ---------------- touch controls (Dec 11) ---------------- */
// Buttons per screen: x, y, radius in game coordinates; b is the controller button it presses.
const TB={
  play:[{b:'B',x:1188,y:646,r:42,t:'JUMP'},{b:'LT',x:1084,y:666,r:34,t:'MELEE'},{b:'RT',x:1212,y:548,r:34,t:'RANGED'},
    {b:'Y',x:1212,y:462,r:26,t:'TAKE'},{b:'RB',x:1212,y:384,r:28,t:'POWER'},{b:'RB',x:66,y:384,r:28,t:'POWER'},
    {b:'CYC',x:66,y:466,r:24,t:'⇄'},{b:'START',x:1246,y:136,r:22,t:'II'},{b:'SEL',x:1192,y:136,r:22,t:'MAP'}],
  menu:[{b:'A',x:1196,y:640,r:40,t:'OK'},{b:'B',x:1092,y:668,r:30,t:'BACK'},{b:'Y',x:1212,y:542,r:26,t:'DROP'},{b:'X',x:1112,y:574,r:24,t:'OFF'},{b:'START',x:1246,y:136,r:22,t:'▶'}],
  lobby:[{b:'A',x:1196,y:640,r:40,t:'OK'},{b:'B',x:1092,y:668,r:30,t:'BACK'},{b:'START',x:1196,y:536,r:36,t:'START'}],
  over:[{b:'START',x:1196,y:640,r:42,t:'AGAIN'}]
};
function touchLayout(){return mode==='play'?(G&&G.map?TB.play.filter(b=>b.b==='SEL'||b.b==='START'):TB.play):mode==='pause'?TB.menu:mode==='over'?TB.over:TB.lobby}
function hit(x,y,w,h,f){(LS.hits||(LS.hits=[])).push({x,y,w,h,f})}
function cornerTap(){
  if(meta.ctaps===false)return null;const q=LS.mq;if(!q||!q.length)return null;
  const sens=[.65,1,1.5][meta.ctsens??1],now=performance.now();let out=null;
  while(q.length){const m=q.shift();if(now-(LS.ctLast||0)<350||now-m.t>500)continue;
    if(Math.abs(m.z)>230/sens&&m.acc>3/sens){LS.ctLast=now;
      if(LS.ctCal){meta.ctsign=m.z>0?1:-1;storeJ('lastspark_meta',meta);LS.ctCal=false;if(G)toast('Got it: that was the top-right corner')}
      else out=(m.z>0?1:-1)*(meta.ctsign||1)>0?'R':'L'}}
  return out}
function touchDev(){
  const k=devs.touch||(devs.touch={id:'touch',cur:BLANK,prev:BLANK,touch:true});k.prev=k.cur;
  const TS=LS.touches||{},C=LS.tclaim||(LS.tclaim={}),L=touchLayout(),cur=Object.assign({},BLANK);
  for(const id in C)if(!TS[id])delete C[id];
  for(const id in TS){const t=TS[id];let c=C[id];
    if(!c){const bt=L.find(q=>Math.hypot(t.x0-q.x,t.y0-q.y)<=q.r+12),hs=LS.hits||[];let hh=null;
      for(let i=hs.length-1;i>=0;i--){const h=hs[i];if(t.x0>=h.x&&t.x0<=h.x+h.w&&t.y0>=h.y&&t.y0<=h.y+h.h){hh=h;break}}
      c=C[id]=bt?{k:'btn',b:bt.b}:hh?{k:'hit',h:hh}:t.x0<W*.46?{k:'L',cx:t.x0,cy:t.y0}:{k:'R',cx:t.x0,cy:t.y0}}
    if(c.k==='btn'){if(c.b==='CYC'){if(!c.done){c.done=1;cur[LS.tfk==='r'?'DU':'DR']=true}}else cur[c.b]=true}
    else if(c.k==='L'||c.k==='R'){const R=70;let dx=t.x-c.cx,dy=t.y-c.cy,m=Math.hypot(dx,dy);
      if(m>R){c.cx=t.x-dx/m*R;c.cy=t.y-dy/m*R;dx=t.x-c.cx;dy=t.y-c.cy;m=R}
      const v=m<8?0:Math.min(1,m/R),nx=m?dx/m*v:0,ny=m?dy/m*v:0;c.vx=nx;c.vy=ny;
      if(c.k==='L'){cur.mx=nx;cur.my=ny}else{cur.ax=nx;cur.ay=ny;if(v>.45&&mode==='play'){const tp=G&&G.players.find(q=>q.dev==='touch'),kind=LS.tfk==='m'||(tp&&!tp.eq.r.length)?'m':(tp&&!tp.eq.m.length?'r':LS.tfk||'r');cur[kind==='m'?'LT':'RT']=true}}}
    if(t.end){if(c.k==='hit'&&Math.hypot(t.x-t.x0,t.y-t.y0)<34){try{c.h.f()}catch(e){console.error(e)}snd(560,.04,'triangle',.03)}delete TS[id];delete C[id]}
  }
  if(cur.LT)LS.tfk='m';if(cur.RT)LS.tfk='r';
  const ct=cornerTap();if(ct==='R')cur.RB=true;if(ct==='L'){if(mode==='play')cur[LS.tfk==='r'?'DU':'DR']=true;else cur.LB=true}
  k.cur=cur;
}
function drawTouch(){
  ctx.setTransform(cv.width/W,0,0,cv.height/H,0,0);
  if(innerHeight>innerWidth){ctx.fillStyle='rgba(6,8,12,.94)';ctx.fillRect(0,0,W,H);text('Turn your phone sideways',W/2,H/2-10,56,'#fff','center','800');text('Last Spark plays in landscape',W/2,H/2+44,28,'#8f9bb0','center','600');return}
  const C=LS.tclaim||{},held={};for(const id in C)if(C[id].k==='btn')held[C[id].b]=1;
  for(const b of touchLayout()){const on=held[b.b]||(b.b==='LT'&&LS.tfk==='m'&&mode==='play')||(b.b==='RT'&&LS.tfk!=='m'&&mode==='play');
    ctx.globalAlpha=on?.85:.5;ctx.fillStyle=on?'rgba(122,167,255,.35)':'rgba(20,26,36,.55)';ctx.beginPath();ctx.arc(b.x,b.y,b.r,0,TAU);ctx.fill();
    ctx.strokeStyle=on?'#cfe0ff':'rgba(230,235,242,.55)';ctx.lineWidth=2;ctx.stroke();
    text(b.t,b.x,b.y+Math.min(6,b.r*.18),Math.max(11,Math.min(17,b.r*.42)),'#fff','center','800');ctx.globalAlpha=1}
  let anyL=false,anyR=false;
  for(const id in C){const c=C[id];if(c.k!=='L'&&c.k!=='R')continue;if(c.k==='L')anyL=true;else anyR=true;
    ctx.globalAlpha=.45;ctx.strokeStyle='#e6ebf2';ctx.lineWidth=3;ctx.beginPath();ctx.arc(c.cx,c.cy,70,0,TAU);ctx.stroke();
    ctx.globalAlpha=.6;ctx.fillStyle=c.k==='L'?'#7dffb0':'#ffd666';ctx.beginPath();ctx.arc(c.cx+(c.vx||0)*70,c.cy+(c.vy||0)*70,26,0,TAU);ctx.fill();ctx.globalAlpha=1}
  if(mode==='play'){ctx.globalAlpha=.28;if(!anyL){ctx.strokeStyle='#e6ebf2';ctx.lineWidth=2;ctx.beginPath();ctx.arc(200,580,70,0,TAU);ctx.stroke();text('move',200,586,16,'#e6ebf2','center','700')}
    if(!anyR){ctx.strokeStyle='#e6ebf2';ctx.lineWidth=2;ctx.beginPath();ctx.arc(900,580,70,0,TAU);ctx.stroke();text('aim + '+(LS.tfk==='m'?'melee':'ranged'),900,586,16,'#e6ebf2','center','700')}ctx.globalAlpha=1}
}
'''
rep("if(id!=='kb'&&d.seen!==frameNo){d.prev=d.cur;d.cur=BLANK}", "if(id!=='kb'&&id!=='touch'&&d.seen!==frameNo){d.prev=d.cur;d.cur=BLANK}")
rep("const pressed=(d,k)=>", TOUCH.lstrip('\n') + "const pressed=(d,k)=>")
rep("  k.cur={mx,my,ax,ay,A:!!keys.KeyJ,", "  if(LS.isTouch)touchDev();\n  k.cur={mx,my,ax,ay,A:!!keys.KeyJ,")
rep("function tick(dt){pull();update(dt);draw();push()}", "function tick(dt){pull();update(dt);draw();if(LS.isTouch)drawTouch();push()}")
rep("function draw(){\n  ctx.setTransform(cv.width/W,0,0,cv.height/H,0,0);", "function draw(){\n  LS.hits=[];ctx.setTransform(cv.width/W,0,0,cv.height/H,0,0);")

# auto-jump at ledges for touch players
rep("  const ox=p.x,oy=p.y;moveEnt(p,vx*dt,vy*dt);\n",
    "  const ox=p.x,oy=p.y,lg=moveEnt(p,vx*dt,vy*dt);if(lg&&d&&d.touch&&meta.autojump!==false&&p.air<=0&&(I.mx||I.my)&&!(p.ball>0)){p.air=JUMP;p.jumpBase=p.gh;snd(500,.08,'sine',.04,300)}\n")

# tappable pause screens
rep("PTABS.forEach((t,i)=>{const on=i===z.tab;", "PTABS.forEach((t,i)=>{hit(x0+i*tw+4,88,tw-8,34,()=>{z.tab=i;z.cur=0;z.conf=false;z.foc='bag';z.pick=null});const on=i===z.tab;")
rep("const col=PCOL[p.i];ctx.fillStyle='#131822';rr(W/2-190,132,380,30,15);ctx.fill();",
    "const col=PCOL[p.i],np=G.players.length;if(np>1){hit(W/2-190,132,190,30,()=>{z.pi=(z.pi+np-1)%np;z.bi=0;z.foc='bag';z.pick=null});hit(W/2,132,190,30,()=>{z.pi=(z.pi+1)%np;z.bi=0;z.foc='bag';z.pick=null})}ctx.fillStyle='#131822';rr(W/2-190,132,380,30,15);ctx.fill();")
rep("    ctx.fillStyle=on?'#243049':o.a?'#17202a':'#131822';rr(x,y,64,64,10);",
    "    hit(x,y,64,64,()=>{z.bi=i;z.pick=o.w||o.a;const k=secOf(o),a=secArr(p,k),j=a.indexOf(z.pick);z.si=j>=0?j:Math.min(a.length,2);z.foc='slot'});\n    ctx.fillStyle=on?'#243049':o.a?'#17202a':'#131822';rr(x,y,64,64,10);")
rep("      ctx.fillStyle=cur?'#2b3550':'#131822';rr(x,y,186,92,12);",
    "      hit(x,y,186,92,()=>{if(z.foc==='slot'&&z.pick&&sk===k){placeItem(p,k,s2,z.pick);z.foc='bag';z.pick=null}else if(o){z.bi=Math.max(0,bagItems(p).findIndex(it=>(it.w||it.a)===o));z.pick=o;z.foc='slot';z.si=s2}});\n      ctx.fillStyle=cur?'#2b3550':'#131822';rr(x,y,186,92,12);")
i = s.index("function drawMenuTab(z,p){"); j = s.index("function drawPause(){", i)
s = s[:i] + r'''function drawMenuTab(z,p){
  const rows=menuRows(z,p),rh=rows.length>9?34:46,fs=rows.length>9?15:17;
  rows.forEach((r,i)=>{const on=i===z.cur,y=176+i*rh;
    if(r.ctl){hit(W/2-320,y,320,rh-6,()=>{z.cur=i;r.f(-1)});hit(W/2,y,320,rh-6,()=>{z.cur=i;r.f(1)})}else hit(W/2-320,y,640,rh-6,()=>{z.cur=i;r.f(1)});
    ctx.fillStyle=on?'#243049':r.ctl?'#11161f':'#131822';rr(W/2-320,y,640,rh-6,10);ctx.fill();if(on){ctx.strokeStyle='#7aa7ff';ctx.lineWidth=2;ctx.stroke()}
    const ty=y+rh/2+fs*.35;
    if(r.v!=null){text(r.t,W/2-296,ty,fs,on?'#fff':'#c8cfdb','left',on?'800':'600');text(((on||LS.isTouch)&&r.ctl?'◀  ':'')+r.v+((on||LS.isTouch)&&r.ctl?'  ▶':''),W/2+296,ty,fs,r.ctl?'#ffd666':'#7dffb0','right','800')}
    else text(r.t,W/2,ty,fs,on?'#fff':'#c8cfdb','center',on?'800':'600')});
  text(LS.isTouch?'Tap a row to change it. Tap ◀ or ▶ sides to change a setting.':`Controls apply to P${p.i+1}'s controller and are remembered next time.`,W/2,176+rows.length*rh+16,13,'#5d6a82','center','600');
  return LS.isTouch?'Tap the tabs, rows and items     BACK or ▶ to resume':'▲ ▼ choose     ✕ / A select     ◀ ▶ change a button     L2 / R2 other player     ○ / B resume';
}
''' + s[j:]
rep("  {t:'Right stick also attacks',v:meta.rsfire?'ON':'OFF',",
    "  ...(LS.isTouch?[\n"
    "    {t:'Auto-jump at ledges',v:meta.autojump===false?'OFF':'ON',f:()=>{meta.autojump=meta.autojump===false;storeJ('lastspark_meta',meta)}},\n"
    "    {t:'Tap phone corners for R1 / L1',v:meta.ctaps===false?'OFF':LS.motionDenied?'NOT ALLOWED':LS.motionOn?'ON':'WAITING',f:()=>{meta.ctaps=meta.ctaps===false;LS.enableMotion&&LS.enableMotion();storeJ('lastspark_meta',meta)}},\n"
    "    {t:'Corner tap sensitivity',v:['LOW','MEDIUM','HIGH'][meta.ctsens??1],ctl:'ctsens',f:d=>{meta.ctsens=((meta.ctsens??1)+(d||1)+3)%3;storeJ('lastspark_meta',meta)}},\n"
    "    {t:LS.ctCal?'Now tap the TOP-RIGHT corner of your phone':'Teach it which corner is right',f:()=>{LS.ctCal=true}}]:[]),\n"
    "  {t:'Right stick also attacks',v:meta.rsfire?'ON':'OFF',")
rep("  ctx.fillStyle='rgba(6,8,12,.88)';ctx.fillRect(0,0,W,H);\n  text('THE SPARK GOES OUT'", "  ctx.fillStyle='rgba(6,8,12,.88)';ctx.fillRect(0,0,W,H);hit(0,0,W,H,()=>toLobby());\n  text('THE SPARK GOES OUT'")

# tappable lobby
rep("    const sl=lobby.slots[i],x=110+i*270,y=204,w=250,h=230;",
    "    const sl=lobby.slots[i],x=110+i*270,y=204,w=250,h=230;\n"
    "    if(sl){const step=d=>{if(sl.lock)return;const j=ROLEKEYS.indexOf(sl.role);sl.role=ROLEKEYS[(j+d+ROLEKEYS.length)%ROLEKEYS.length]};hit(x,y,72,h,()=>step(-1));hit(x+w-72,y,72,h,()=>step(1));hit(x+72,y,w-144,h,()=>{sl.lock=!sl.lock})}\n"
    "    else if(!lobby.slots.some(q=>q.dev==='touch'))hit(x,y,w,h,()=>{if(!devs.touch)devs.touch={id:'touch',cur:BLANK,prev:BLANK,touch:true};if(lobby.slots.length<4){audioKick();lobby.slots.push({dev:'touch',role:ROLEKEYS[lobby.slots.length%ROLEKEYS.length],lock:false})}});")
rep("    else{text('press ✕ / A to join',x+w/2,y+110,15,'#5d6a82','center','700');",
    "    else{text(LS.isTouch?'tap here to join':'press ✕ / A to join',x+w/2,y+110,15,'#5d6a82','center','700');")
rep("text('◀ ▶ choose    ✕ / A lock in',x+w/2,y+214,12,'#8f9bb0','center','700')",
    "text(LS.isTouch?'tap ◀ ▶ to choose, middle to lock':'◀ ▶ choose    ✕ / A lock in',x+w/2,y+214,12,'#8f9bb0','center','700')")

# entry-room help for touch players
rep("text('Left stick: move   Right stick: aim   L2: melee   R2: ranged   ○ / B: jump   R1 / RB: hero ability',x,OY+RH-110,15,'#e6ebf2','center');",
    "text(LS.isTouch?'Left thumb: move   Right thumb: aim and attack   MELEE / RANGED pick what you attack with   JUMP (ledges also auto-climb)':'Left stick: move   Right stick: aim   L2: melee   R2: ranged   ○ / B: jump   R1 / RB: hero ability',x,OY+RH-110,15,'#e6ebf2','center');")
rep("text('D-pad: switch weapons   tap △ / Y: take loot, hold: drop   Select: 3D map   Options: equipment and controls',x,OY+RH-86,15,'#e6ebf2','center');",
    "text(LS.isTouch?'POWER: hero ability (or tap the phone\\'s top-right corner)   ⇄: switch weapon   TAKE: hold to drop   II: equipment and settings':'D-pad: switch weapons   tap △ / Y: take loot, hold: drop   Select: 3D map   Options: equipment and controls',x,OY+RH-86,15,'#e6ebf2','center');")

rep("step(n,dt=1/60){pull();for(let i=0;i<n;i++)update(dt);draw();push()},", "step(n,dt=1/60){pull();for(let i=0;i<n;i++)update(dt);draw();if(LS.isTouch)drawTouch();push()},")

open(p, 'w', encoding='utf-8').write(s)
print('patched', p)
