#!/usr/bin/env python3
"""Dec 11: a full-screen button on phones and tablets; on iPhone (no full screen for websites) it explains
Add to Home Screen, which launches the game without browser bars (manifest.webmanifest)."""
import sys
p = sys.argv[1] if len(sys.argv) > 1 else 'game.js'
s = open(p, encoding='utf-8').read()
def rep(old, new, n=1):
    global s
    c = s.count(old); assert c == n, f'expected {n}, found {c}: {old[:80]!r}'; s = s.replace(old, new)

rep("function touchDev(){", r'''const isStandalone=()=>{try{return navigator.standalone===true||matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches}catch(e){return false}};
const isFull=()=>!!(document.fullscreenElement||document.webkitFullscreenElement)||isStandalone();
function goFull(){const el=document.documentElement,rq=el.requestFullscreen||el.webkitRequestFullscreen;
  if(rq){try{const r=rq.call(el,{navigationUI:'hide'});const lock=()=>{try{screen.orientation.lock('landscape').catch(()=>{})}catch(e){}};if(r&&r.then)r.then(lock).catch(()=>{LS.fsHelp=true});else lock()}catch(e){LS.fsHelp=true}}
  else LS.fsHelp=true}
const FSB={x:1138,y:136,r:22};
function touchDev(){''')
rep("  const TS=LS.touches||{},C=LS.tclaim||(LS.tclaim={}),L=touchLayout(),cur=Object.assign({},BLANK);",
    "  const TS=LS.touches||{},C=LS.tclaim||(LS.tclaim={}),L=touchLayout(),cur=Object.assign({},BLANK);\n"
    "  if(LS.fsHelp){for(const id in TS){if(TS[id].end){LS.fsHelp=false;delete TS[id];delete C[id]}}k.cur=cur;return}\n"
    "  for(const id in TS){const t=TS[id];if(!C[id]&&!isFull()&&Math.hypot(t.x0-FSB.x,t.y0-FSB.y)<=FSB.r+14){C[id]={k:'fs'}}if(C[id]&&C[id].k==='fs'&&t.end){goFull();delete TS[id];delete C[id]}}")
rep("  let anyL=false,anyR=false;\n",
    "  if(!isFull()){const b=FSB,pulse=mode==='lobby'?.5+.3*Math.sin(performance.now()/300):.55;ctx.globalAlpha=pulse;ctx.fillStyle='rgba(20,26,36,.7)';ctx.beginPath();ctx.arc(b.x,b.y,b.r,0,TAU);ctx.fill();ctx.strokeStyle='#ffd666';ctx.lineWidth=2;ctx.stroke();\n"
    "    ctx.lineWidth=2.5;const q=8,e=4;for(const [sx,sy] of [[-1,-1],[1,-1],[-1,1],[1,1]]){ctx.beginPath();ctx.moveTo(b.x+sx*q,b.y+sy*(q-e));ctx.lineTo(b.x+sx*q,b.y+sy*q);ctx.lineTo(b.x+sx*(q-e),b.y+sy*q);ctx.stroke()}\n"
    "    ctx.globalAlpha=1;if(mode==='lobby')text('full screen',b.x,b.y+38,12,'#ffd666','center','700')}\n"
    "  let anyL=false,anyR=false;\n")
rep("function tick(dt){", r'''function drawFsHelp(){if(!LS.fsHelp)return;ctx.setTransform(cv.width/W,0,0,cv.height/H,0,0);
  ctx.fillStyle='rgba(6,8,12,.95)';ctx.fillRect(0,0,W,H);text('PLAY FULL SCREEN',W/2,170,44,'#fff','center','800');
  const ios=/iPhone|iPod/.test(navigator.userAgent)||(/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1);
  const lines=ios?['iPhone does not let websites go full screen, but you can install the game:','1.  Tap the Share button  (the square with an arrow, at the bottom or top of Safari)','2.  Choose  "Add to Home Screen"','3.  Open Last Spark from its new icon. It runs full screen with no browser bars.']
    :['This browser would not switch to full screen.','Open the browser menu (⋮) and choose  "Add to Home screen"  or  "Install app",','then start Last Spark from its icon. It runs full screen with no browser bars.'];
  lines.forEach((l,i)=>text(l,W/2,250+i*48,i===0?20:22,i===0?'#aeb8c8':'#e6ebf2','center',i===0?'600':'700'));
  text('Tap anywhere to close',W/2,600,18,'#8f9bb0','center','600')}
function tick(dt){''')
rep("function tick(dt){pull();sim(dt);paint();push()}", "function tick(dt){pull();sim(dt);paint();if(LS.isTouch)drawFsHelp();push()}")
rep("step(n,dt=1/60){pull();for(let i=0;i<n;i++)sim(dt);paint();push()},", "step(n,dt=1/60){pull();for(let i=0;i<n;i++)sim(dt);paint();if(LS.isTouch)drawFsHelp();push()},")
open(p, 'w', encoding='utf-8').write(s); print('patched', p)
