#!/usr/bin/env python3
"""Dec 11: keyboard and mouse play. Mouse aims, left click fires the ranged weapon, right click swings the
melee weapon, wheel switches weapons, clicks work in every menu. Needs the matching engine.js (LS.mouse)."""
import sys
p = sys.argv[1] if len(sys.argv) > 1 else 'game.js'
s = open(p, encoding='utf-8').read()
def rep(old, new, n=1):
    global s
    c = s.count(old); assert c == n, f'expected {n}, found {c}: {old[:80]!r}'; s = s.replace(old, new)

rep("  k.cur={mx,my,ax,ay,A:!!keys.KeyJ,B:!!(keys.KeyK||keys.Space),X:!!keys.KeyH,Y:!!keys.KeyU,LB:!!keys.KeyM,RB:!!keys.KeyL,LT:!!keys.KeyO,RT:!!keys.KeyI,SEL:!!keys.KeyM,START:!!keys.Enter,DU:!!keys.KeyR,DD:!!keys.KeyG,DL:!!keys.KeyQ,DR:!!keys.KeyE};",
    r"""  const Ms=LS.mouse,play=mode==='play'&&!!G,kp=play&&G.players.find(q=>q.dev===(NET.role==='guest'?NET.pre+'kb':'kb'));let aX=ax,aY=ay,wU=false,wD=false,wL=false,wR=false;
  if(Ms){if(kp&&!ax&&!ay&&Ms.t){const dx=Ms.x-(OX+kp.x),dy=Ms.y-(OY+kp.y-entH(kp)*LIFT-14),m=Math.hypot(dx,dy);if(m>6){aX=dx/m;aY=dy/m}}
    if(Ms.wheel){const up=Ms.wheel<0;Ms.wheel=0;if(play){if(kp&&kp.last==='r'){if(up)wU=true;else wD=true}else{if(up)wL=true;else wR=true}}else{if(up)wU=true;else wD=true}}}
  const mL=!!(Ms&&play&&Ms.down[0]),mR=!!(Ms&&play&&Ms.down[2]);
  k.cur={mx,my,ax:aX,ay:aY,A:!!keys.KeyJ,B:!!(keys.KeyK||keys.Space),X:!!keys.KeyH,Y:!!(keys.KeyU||keys.KeyF),LB:!!(keys.KeyM&&!play||keys.KeyZ),RB:!!(keys.KeyL||keys.ShiftLeft||keys.ShiftRight),LT:!!keys.KeyO||mR,RT:!!keys.KeyI||mL,SEL:!!(keys.KeyM||keys.Tab),START:!!(keys.Enter||keys.KeyP||keys.Escape),DU:!!keys.KeyR||wU,DD:!!keys.KeyG||wD,DL:!!keys.KeyQ||wL,DR:!!keys.KeyE||wR};
  mouseClicks();""")
rep("const pressed=(d,k)=>", r"""// mouse clicks: in menus they press whatever is under the pointer (the same targets a finger can tap)
function mouseClicks(){const Ms=LS.mouse;if(!Ms||!Ms.clicks.length)return;const cl=Ms.clicks.splice(0);if(mode==='play'&&G&&!G.map)return;
  for(const c of cl){const hs=LS.hits||[];for(let i=hs.length-1;i>=0;i--){const h=hs[i];if(c.x>=h.x&&c.x<=h.x+h.w&&c.y>=h.y&&c.y<=h.y+h.h){
    if(NET.role==='guest'&&!h.local)nsend(NET.hc,{t:'tap',x:c.x,y:c.y,dev:'kb'});else{try{h.f('kb')}catch(e){console.error(e)}}snd(560,.04,'triangle',.03);break}}}}
const KBL={melee:'Right click',ranged:'Left click',ability:'Shift',jump:'Space',take:'F'};
function btnName(p,act){return p&&/(^|_)kb$/.test(p.dev)&&mapOf(p)[act]===DEFMAP[act]?KBL[act]:BL[mapOf(p)[act]]}
const pressed=(d,k)=>""")
rep("const x=+m.x,y=+m.y,hs=LS.hits||[],dv=o.pre+'touch';", "const x=+m.x,y=+m.y,hs=LS.hits||[],dv=o.pre+(m.dev==='kb'?'kb':'touch');")
rep("text(can?'tap '+BL[mapOf(near).take]+'  to take'", "text(can?'tap '+btnName(near,'take')+'  to take'")
rep("  else LS.fsHelp=true}", "  else if(LS.isTouch)LS.fsHelp=true}")
rep("function paint(){", r"""function drawMouseExtras(){
  const kbP=mode==='play'&&G&&G.players.some(q=>/(^|_)kb$/.test(q.dev));try{cv.style.cursor=kbP&&!G.map?'crosshair':'default'}catch(e){}
  if(LS.isTouch||mode==='play'||NET.ui||LS.fsHelp||isFull())return;const b=FSB;
  hit(b.x-b.r,b.y-b.r,b.r*2,b.r*2,()=>goFull(),true);ctx.globalAlpha=.7;ctx.fillStyle='rgba(20,26,36,.7)';ctx.beginPath();ctx.arc(b.x,b.y,b.r,0,TAU);ctx.fill();ctx.strokeStyle='#ffd666';ctx.lineWidth=2;ctx.stroke();
  ctx.lineWidth=2.5;const q=8,e=4;for(const [sx,sy] of [[-1,-1],[1,-1],[-1,1],[1,1]]){ctx.beginPath();ctx.moveTo(b.x+sx*q,b.y+sy*(q-e));ctx.lineTo(b.x+sx*q,b.y+sy*q);ctx.lineTo(b.x+sx*(q-e),b.y+sy*q);ctx.stroke()}
  ctx.globalAlpha=1;if(mode==='lobby')text('full screen (F)',b.x,b.y+38,12,'#ffd666','center','700')}
function paint(){""")
rep("try{draw();if(LS.isTouch)drawTouch()}finally{meta=km;saveData=ks}}", "try{draw();if(LS.isTouch)drawTouch();else drawMouseExtras()}finally{meta=km;saveData=ks}}")

# help text
rep("text('Keyboard: WASD move, arrows aim, O melee, I ranged, J both, K jump, L ability, U take / hold to drop, Q E R G switch weapons, M map, Enter pause.  F or click: full screen',130,660,12,'#8f9bb0');",
    "text('Keyboard + mouse: WASD move, mouse aims, left click ranged, right click melee, Space jump, Shift ability, F take (hold: drop), wheel switches weapon, Tab map, Enter pause. Click a slot or press J to join.',130,660,12,'#8f9bb0');")
rep("text(LS.isTouch?'Left thumb: move   Right thumb: aim and attack",
    "text(!LS.isTouch&&G.players.some(q=>q.dev==='kb')?'WASD: move   Mouse: aim   Left click: ranged   Right click: melee   Space: jump   Shift: hero ability':LS.isTouch?'Left thumb: move   Right thumb: aim and attack")
rep("text(LS.isTouch?'POWER: hero ability",
    "text(!LS.isTouch&&G.players.some(q=>q.dev==='kb')?'Mouse wheel: switch weapon   F: take loot (hold: drop)   Tab: 3D map   Enter or P: equipment and settings':LS.isTouch?'POWER: hero ability")
rep("    else{text(LS.isTouch?'tap here to join':'press ✕ / A to join',", "    else{text(LS.isTouch?'tap here to join':'press ✕ / A to join  (or click)',")
open(p, 'w', encoding='utf-8').write(s); print('patched', p)
