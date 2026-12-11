#!/usr/bin/env python3
"""Dec 11: online play. Host with a 5-digit code, friends join; see net_online.js for how it works."""
import sys, os
p = sys.argv[1] if len(sys.argv) > 1 else 'game.js'
s = open(p, encoding='utf-8').read()
def rep(old, new, n=1):
    global s
    c = s.count(old)
    assert c == n, f'expected {n} match(es), found {c} for: {old[:100]!r}'
    s = s.replace(old, new)
def between(a, b, new):
    global s
    i = s.index(a); j = s.index(b, i); s = s[:i] + new + s[j:]

NETJS = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'net_online.js'), encoding='utf-8').read()
rep("function pull(){", NETJS + "function pull(){")

# sound: the host records what it plays so guests hear it too
rep("function snd(f,d=.08,type='square',v=.05,slide=0){", "function snd(f,d=.08,type='square',v=.05,slide=0){{const n=LS.net;if(n&&n.role==='host'&&n.cn&&n.sq.length<40)n.sq.push([f,d,type,v,slide])}")

# devices
rep("if(id!=='kb'&&id!=='touch'&&d.seen!==frameNo){d.prev=d.cur;d.cur=BLANK}", "if(id!=='kb'&&id!=='touch'&&!d.net&&d.seen!==frameNo){d.prev=d.cur;d.cur=BLANK}")
rep("  if(LS.isTouch)touchDev();\n", "  netDevs();if(LS.isTouch)touchDev();\n")
rep("function hit(x,y,w,h,f){(LS.hits||(LS.hits=[])).push({x,y,w,h,f})}", "function hit(x,y,w,h,f,local){(LS.hits||(LS.hits=[])).push({x,y,w,h,f,local:!!local})}")

# touch: per-device settings, guests send their taps to the host
between("function cornerTap(){", "function touchDev(){", r'''function cornerTap(){
  const ts=NET.role==='guest'?(((NET.snap&&NET.snap.meta&&NET.snap.meta.tset)||{})[myTouch()]||{}):tset('touch');
  if(ts.ctaps===false)return null;const q=LS.mq;if(!q||!q.length)return null;
  const sens=[.65,1,1.5][ts.ctsens??1],now=performance.now();let out=null;
  while(q.length){const m=q.shift();if(now-(LS.ctLast||0)<350||now-m.t>500)continue;
    if(Math.abs(m.z)>230/sens&&m.acc>3/sens){LS.ctLast=now;
      if(ts.cal){setT('ctsign',m.z>0?1:-1);setT('cal',false)}
      else out=(m.z>0?1:-1)*(ts.ctsign||1)>0?'R':'L'}}
  return out}
''')
rep("const tp=G&&G.players.find(q=>q.dev==='touch')", "const tp=G&&G.players.find(q=>q.dev===myTouch())")
rep("{try{c.h.f()}catch(e){console.error(e)}snd(560,.04,'triangle',.03)}", "{if(NET.role==='guest'&&!c.h.local){nsend(NET.hc,{t:'tap',x:t.x0,y:t.y0})}else{try{c.h.f('touch')}catch(e){console.error(e)}}snd(560,.04,'triangle',.03)}")
rep("if(lg&&d&&d.touch&&meta.autojump!==false&&", "if(lg&&d&&d.touch&&tset(d.id).autojump!==false&&")
between("  ...(LS.isTouch?[\n", "  {t:'Right stick also attacks'", r'''  ...(devTouch(p.dev)?[
    {t:'Auto-jump at ledges',v:tset(p.dev).autojump===false?'OFF':'ON',f:()=>{const t=tset(p.dev);t.autojump=t.autojump===false;storeJ('lastspark_meta',meta)}},
    {t:'Tap phone corners for R1 / L1',v:tset(p.dev).ctaps===false?'OFF':p.dev!==myTouch()?'ON':LS.motionDenied?'NOT ALLOWED':LS.motionOn?'ON':'WAITING',f:()=>{const t=tset(p.dev);t.ctaps=t.ctaps===false;storeJ('lastspark_meta',meta)}},
    {t:'Corner tap sensitivity',v:['LOW','MEDIUM','HIGH'][tset(p.dev).ctsens??1],ctl:'ctsens',f:d=>{const t=tset(p.dev);t.ctsens=((t.ctsens??1)+(d||1)+3)%3;storeJ('lastspark_meta',meta)}},
    {t:tset(p.dev).cal?'Now tap the TOP-RIGHT corner of that phone':'Teach it which corner is right',f:()=>{tset(p.dev).cal=true}}]:[]),
''')

# lobby: taps say which device they came from; online button
rep("    if(sl){const step=d=>{if(sl.lock)return;const j=ROLEKEYS.indexOf(sl.role);sl.role=ROLEKEYS[(j+d+ROLEKEYS.length)%ROLEKEYS.length]};hit(x,y,72,h,()=>step(-1));hit(x+w-72,y,72,h,()=>step(1));hit(x+72,y,w-144,h,()=>{sl.lock=!sl.lock})}",
    "    if(sl){const step=d=>{if(sl.lock)return;const j=ROLEKEYS.indexOf(sl.role);sl.role=ROLEKEYS[(j+d+ROLEKEYS.length)%ROLEKEYS.length]};hit(x,y,72,h,dv=>{if(sl.dev===dv)step(-1)});hit(x+w-72,y,72,h,dv=>{if(sl.dev===dv)step(1)});hit(x+72,y,w-144,h,dv=>{if(sl.dev===dv)sl.lock=!sl.lock})}")
rep("    else if(!lobby.slots.some(q=>q.dev==='touch'))hit(x,y,w,h,()=>{if(!devs.touch)devs.touch={id:'touch',cur:BLANK,prev:BLANK,touch:true};if(lobby.slots.length<4){audioKick();lobby.slots.push({dev:'touch',role:ROLEKEYS[lobby.slots.length%ROLEKEYS.length],lock:false})}});",
    "    else hit(x,y,w,h,dv=>{if(dv==='touch'&&!devs.touch)devs.touch={id:'touch',cur:BLANK,prev:BLANK,touch:true};if(!devs[dv]||lobby.slots.some(q=>q.dev===dv))return;if(lobby.slots.length<4){audioKick();lobby.slots.push({dev:dv,role:ROLEKEYS[lobby.slots.length%ROLEKEYS.length],lock:false})}});")
rep("  if(mode==='lobby')return updLobby();", "  if(mode==='lobby'){if(netUI())return;return updLobby()}")
rep("  if(mode==='lobby'||!G){drawLobby();return}", "  if(mode==='lobby'||!G){drawLobby();netDraw();return}")
rep("  drawYRings();drawHUD();text('build '", "  drawYRings();drawHUD();if(NET.role)text(NET.role==='host'?`online ${NET.code} · ${NET.cn} connected`:`online · ping ${NET.ping!=null?NET.ping:'?'} ms`,12,H-8,10,'#4f8f6a');text('build '")

# frame: guests draw what the host sends instead of simulating
rep("function tick(dt){pull();update(dt);draw();if(LS.isTouch)drawTouch();push()}",
    "function sim(dt){netDrain();if(NET.role==='guest'){netGuestFrame();netUI()}else{update(dt);netHostFrame()}}\n"
    "function paint(){const g=NET.role==='guest'&&NET.snap,km=meta,ks=saveData;if(g){meta=g.meta||meta;saveData=g.save||null}try{draw();if(LS.isTouch)drawTouch()}finally{meta=km;saveData=ks}}\n"
    "function tick(dt){pull();sim(dt);paint();push()}")
rep("step(n,dt=1/60){pull();for(let i=0;i<n;i++)update(dt);draw();if(LS.isTouch)drawTouch();push()},", "step(n,dt=1/60){pull();for(let i=0;i<n;i++)sim(dt);paint();push()},")
open(p, 'w', encoding='utf-8').write(s)
print('patched', p)
