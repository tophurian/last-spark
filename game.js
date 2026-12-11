'use strict';
/* ============================================================
   LAST SPARK - a co-op roguelite for 1-4 players on one screen
   Designed out loud by Topher & Thoren. This build by Claude.

   HOT-SWAPPABLE: engine.js evaluates this whole file as a function
   body with LS (the long-lived store) and calls tick() every frame.
   A new version can replace it mid-run. Rules for safe edits:
   - Keep run state in G / LS, never in new top-level variables.
   - Give every new field on players, enemies, rooms or the team a
     default in the *_DEFAULTS objects so migrate() can add it to a
     run that is already going.
   - New enemy attacks: add an ATK entry with start/fire/tele hooks.
   - New weapons: add a WPN entry (optional fire hook for new kinds).
   ============================================================ */
const cv=LS.cv,ctx=LS.ctx;
const W=1280,H=720,T=48,COLS=24,ROWS=12,OX=64,OY=112,LIFT=12,RW=COLS*T,RH=ROWS*T;
const TAU=Math.PI*2,JUMP=.42;
const rand=(a,b)=>a+Math.random()*(b-a),pick=a=>a[Math.random()*a.length|0],clamp=(v,a,b)=>v<a?a:v>b?b:v;
function mulberry(s){return function(){s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function loadJ(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}}
function storeJ(k,v){try{if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,JSON.stringify(v));return true}catch(e){return false}}
function segDist(px,py,x1,y1,x2,y2){const dx=x2-x1,dy=y2-y1,l=dx*dx+dy*dy;let t=l?((px-x1)*dx+(py-y1)*dy)/l:0;t=clamp(t,0,1);return Math.hypot(px-x1-dx*t,py-y1-dy*t)}
const S=n=>LS.sprite(n);
function spr(n,x,y,size,o){const im=S(n);if(!im)return false;o=o||{};ctx.save();ctx.translate(x,y);if(o.rot)ctx.rotate(o.rot);ctx.scale((o.flip?-1:1)*(o.sx||1),o.sy||1);if(o.filter)ctx.filter=o.filter;ctx.imageSmoothingEnabled=false;ctx.drawImage(im,-size/2,-size/2,size,size);ctx.restore();return true}
const HUES=[0,110,200,290];
// animated sheets: 4 rows (down, left, right, up) x 4 frames
function sprF(im,col,row,x,y,size,filter){const c=im.width/4;ctx.save();if(filter)ctx.filter=filter;ctx.imageSmoothingEnabled=false;ctx.drawImage(im,col*c,row*c,c,c,x-size/2,y-size/2,size,size);ctx.restore()}
const dirRow=a=>{const cx=Math.cos(a),sy=Math.sin(a);return Math.abs(cx)>Math.abs(sy)?(cx<0?1:2):(sy>0?0:3)};
// 8-direction sheets are 4 wide x 8 tall: down, down-left, left, up-left, up, up-right, right, down-right
const dir8=a=>((Math.round((a-Math.PI/2)/(Math.PI/4))%8)+8)%8;
// Hero animations (the Universal LPC list, adapted): sheet_<hero>.png is the walk; the others are
// sheet_<hero>_idle / _jump / _slash / _thrust / _shoot / _cast / _hurt / _defeat. Missing ones fall back.
// Walk pacing: the animation advances by distance travelled, one 4-frame cycle per two steps.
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
function roleRank(p){if(p.rank!=null)return p.rank;return G?G.players.filter(q=>q.role===p.role&&q.i<p.i).length:0}
const ROM=['I','II','III'],PCOL=['#4fd1ff','#ffb14f','#9be564','#ff7ad1'],TUNIC=['#1fa89a','#3f9d4f','#7d63c9','#c8546a'];

/* ---------------- sound (tiny synth) ---------------- */
function audioKick(){LS.audioKick()}
function snd(f,d=.08,type='square',v=.05,slide=0){{const n=LS.net;if(n&&n.role==='host'&&n.cn&&n.sq.length<40)n.sq.push([f,d,type,v,slide])}const AC=LS.AC;if(!AC||AC.state!=='running')return;try{const o=AC.createOscillator(),g=AC.createGain();o.type=type;o.frequency.value=f;if(slide)o.frequency.exponentialRampToValueAtTime(Math.max(30,f+slide),AC.currentTime+d);g.gain.value=v;g.gain.exponentialRampToValueAtTime(.0001,AC.currentTime+d);o.connect(g);g.connect(AC.destination);o.start();o.stop(AC.currentTime+d)}catch(e){}}

/* ---------------- input: any mix of controllers + keyboard ---------------- */
const keys=LS.keys,devs=LS.devs;let padBlocked=false;
const BLANK={mx:0,my:0,ax:0,ay:0,A:false,B:false,X:false,Y:false,LB:false,RB:false,LT:false,RT:false,SEL:false,DU:false,DD:false,DL:false,DR:false,START:false};
function toggleFS(){try{if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen().catch(()=>{})}catch(e){}}
// keyboard, click and full-screen listeners live in engine.js so they never double up
function readDevs(){
  const frameNo=++LS.frameNo;let pads=[];
  try{pads=navigator.getGamepads?navigator.getGamepads():[]}catch(e){padBlocked=true}
  for(const gp of pads){
    if(!gp||!gp.connected)continue;
    const id='gp'+gp.index,d=devs[id]||(devs[id]={id,cur:BLANK,prev:BLANK});
    d.ps=/dualsense|dualshock|054c|playstation|wireless controller/i.test(gp.id);d.seen=frameNo;d.prev=d.cur;
    const b=i=>!!(gp.buttons[i]&&(gp.buttons[i].pressed||gp.buttons[i].value>.5));
    let mx=gp.axes[0]||0,my=gp.axes[1]||0;
    const m=Math.hypot(mx,my);if(m<.25)mx=my=0;else if(m>1){mx/=m;my/=m}
    let ax=gp.axes[2]||0,ay=gp.axes[3]||0;if(Math.hypot(ax,ay)<.45)ax=ay=0;
    d.cur={mx,my,ax,ay,A:b(0),B:b(1),X:b(2),Y:b(3),LB:b(4),RB:b(5),LT:b(6),RT:b(7),SEL:b(8)||b(17),START:b(9),DU:b(12),DD:b(13),DL:b(14),DR:b(15)};
  }
  for(const id in devs){const d=devs[id];if(id!=='kb'&&id!=='touch'&&!d.net&&d.seen!==frameNo){d.prev=d.cur;d.cur=BLANK}}
  const k=devs.kb||(devs.kb={id:'kb',cur:BLANK,prev:BLANK,kb:true});k.prev=k.cur;
  let mx=(keys.KeyD?1:0)-(keys.KeyA?1:0),my=(keys.KeyS?1:0)-(keys.KeyW?1:0);const ax=(keys.ArrowRight?1:0)-(keys.ArrowLeft?1:0),ay=(keys.ArrowDown?1:0)-(keys.ArrowUp?1:0);
  const m=Math.hypot(mx,my);if(m>1){mx/=m;my/=m}
  netDevs();if(LS.isTouch)touchDev();
  const Ms=LS.mouse,play=mode==='play'&&!!G,kp=play&&G.players.find(q=>q.dev===(NET.role==='guest'?NET.pre+'kb':'kb'));let aX=ax,aY=ay,wU=false,wD=false,wL=false,wR=false;
  if(Ms){if(kp&&!ax&&!ay&&Ms.t){const dx=Ms.x-(OX+kp.x),dy=Ms.y-(OY+kp.y-entH(kp)*LIFT-14),m=Math.hypot(dx,dy);if(m>6){aX=dx/m;aY=dy/m}}
    if(Ms.wheel){const up=Ms.wheel<0;Ms.wheel=0;if(play){if(kp&&kp.last==='r'){if(up)wU=true;else wD=true}else{if(up)wL=true;else wR=true}}else{if(up)wU=true;else wD=true}}}
  const mL=!!(Ms&&play&&Ms.down[0]),mR=!!(Ms&&play&&Ms.down[2]);
  k.cur={mx,my,ax:aX,ay:aY,A:!!keys.KeyJ,B:!!(keys.KeyK||keys.Space),X:!!keys.KeyH,Y:!!(keys.KeyU||keys.KeyF),LB:!!(keys.KeyM&&!play||keys.KeyZ),RB:!!(keys.KeyL||keys.ShiftLeft||keys.ShiftRight),LT:!!keys.KeyO||mR,RT:!!keys.KeyI||mL,SEL:!!(keys.KeyM||keys.Tab),START:!!(keys.Enter||keys.KeyP||keys.Escape),DU:!!keys.KeyR||wU,DD:!!keys.KeyG||wD,DL:!!keys.KeyQ||wL,DR:!!keys.KeyE||wR};
  mouseClicks();
}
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
function hit(x,y,w,h,f,local){(LS.hits||(LS.hits=[])).push({x,y,w,h,f,local:!!local})}
function cornerTap(){
  const ts=NET.role==='guest'?(((NET.snap&&NET.snap.meta&&NET.snap.meta.tset)||{})[myTouch()]||{}):tset('touch');
  if(ts.ctaps===false)return null;const q=LS.mq;if(!q||!q.length)return null;
  const sens=[.65,1,1.5][ts.ctsens??1],now=performance.now();let out=null;
  while(q.length){const m=q.shift();if(now-(LS.ctLast||0)<350||now-m.t>500)continue;
    if(Math.abs(m.z)>230/sens&&m.acc>3/sens){LS.ctLast=now;
      if(ts.cal){setT('ctsign',m.z>0?1:-1);setT('cal',false)}
      else out=(m.z>0?1:-1)*(ts.ctsign||1)>0?'R':'L'}}
  return out}
const isStandalone=()=>{try{return navigator.standalone===true||matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches}catch(e){return false}};
const isFull=()=>!!(document.fullscreenElement||document.webkitFullscreenElement)||isStandalone();
function goFull(){const el=document.documentElement,rq=el.requestFullscreen||el.webkitRequestFullscreen;
  if(rq){try{const r=rq.call(el,{navigationUI:'hide'});const lock=()=>{try{screen.orientation.lock('landscape').catch(()=>{})}catch(e){}};if(r&&r.then)r.then(lock).catch(()=>{LS.fsHelp=true});else lock()}catch(e){LS.fsHelp=true}}
  else if(LS.isTouch)LS.fsHelp=true}
const FSB={x:1138,y:136,r:22};
function touchDev(){
  const k=devs.touch||(devs.touch={id:'touch',cur:BLANK,prev:BLANK,touch:true});k.prev=k.cur;
  const TS=LS.touches||{},C=LS.tclaim||(LS.tclaim={}),L=touchLayout(),cur=Object.assign({},BLANK);
  if(LS.fsHelp){for(const id in TS){if(TS[id].end){LS.fsHelp=false;delete TS[id];delete C[id]}}k.cur=cur;return}
  for(const id in TS){const t=TS[id];if(!C[id]&&!isFull()&&Math.hypot(t.x0-FSB.x,t.y0-FSB.y)<=FSB.r+14){C[id]={k:'fs'}}if(C[id]&&C[id].k==='fs'&&t.end){goFull();delete TS[id];delete C[id]}}
  for(const id in C)if(!TS[id])delete C[id];
  for(const id in TS){const t=TS[id];let c=C[id];
    if(!c){const bt=L.find(q=>Math.hypot(t.x0-q.x,t.y0-q.y)<=q.r+12),hs=LS.hits||[];let hh=null;
      for(let i=hs.length-1;i>=0;i--){const h=hs[i];if(t.x0>=h.x&&t.x0<=h.x+h.w&&t.y0>=h.y&&t.y0<=h.y+h.h){hh=h;break}}
      c=C[id]=bt?{k:'btn',b:bt.b}:hh?{k:'hit',h:hh}:t.x0<W*.46?{k:'L',cx:t.x0,cy:t.y0}:{k:'R',cx:t.x0,cy:t.y0}}
    if(c.k==='btn'){if(c.b==='CYC'){if(!c.done){c.done=1;cur[LS.tfk==='r'?'DU':'DR']=true}}else cur[c.b]=true}
    else if(c.k==='L'||c.k==='R'){const R=70;let dx=t.x-c.cx,dy=t.y-c.cy,m=Math.hypot(dx,dy);
      if(m>R){c.cx=t.x-dx/m*R;c.cy=t.y-dy/m*R;dx=t.x-c.cx;dy=t.y-c.cy;m=R}
      const v=m<8?0:Math.min(1,m/R),nx=m?dx/m*v:0,ny=m?dy/m*v:0;c.vx=nx;c.vy=ny;
      if(c.k==='L'){cur.mx=nx;cur.my=ny}else{cur.ax=nx;cur.ay=ny;if(v>.45&&mode==='play'){const tp=G&&G.players.find(q=>q.dev===myTouch()),kind=LS.tfk==='m'||(tp&&!tp.eq.r.length)?'m':(tp&&!tp.eq.m.length?'r':LS.tfk||'r');cur[kind==='m'?'LT':'RT']=true}}}
    if(t.end){if(c.k==='hit'&&Math.hypot(t.x-t.x0,t.y-t.y0)<34){if(NET.role==='guest'&&!c.h.local){nsend(NET.hc,{t:'tap',x:t.x0,y:t.y0})}else{try{c.h.f('touch')}catch(e){console.error(e)}}snd(560,.04,'triangle',.03)}delete TS[id];delete C[id]}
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
  if(!isFull()){const b=FSB,pulse=mode==='lobby'?.5+.3*Math.sin(performance.now()/300):.55;ctx.globalAlpha=pulse;ctx.fillStyle='rgba(20,26,36,.7)';ctx.beginPath();ctx.arc(b.x,b.y,b.r,0,TAU);ctx.fill();ctx.strokeStyle='#ffd666';ctx.lineWidth=2;ctx.stroke();
    ctx.lineWidth=2.5;const q=8,e=4;for(const [sx,sy] of [[-1,-1],[1,-1],[-1,1],[1,1]]){ctx.beginPath();ctx.moveTo(b.x+sx*q,b.y+sy*(q-e));ctx.lineTo(b.x+sx*q,b.y+sy*q);ctx.lineTo(b.x+sx*(q-e),b.y+sy*q);ctx.stroke()}
    ctx.globalAlpha=1;if(mode==='lobby')text('full screen',b.x,b.y+38,12,'#ffd666','center','700')}
  let anyL=false,anyR=false;
  for(const id in C){const c=C[id];if(c.k!=='L'&&c.k!=='R')continue;if(c.k==='L')anyL=true;else anyR=true;
    ctx.globalAlpha=.45;ctx.strokeStyle='#e6ebf2';ctx.lineWidth=3;ctx.beginPath();ctx.arc(c.cx,c.cy,70,0,TAU);ctx.stroke();
    ctx.globalAlpha=.6;ctx.fillStyle=c.k==='L'?'#7dffb0':'#ffd666';ctx.beginPath();ctx.arc(c.cx+(c.vx||0)*70,c.cy+(c.vy||0)*70,26,0,TAU);ctx.fill();ctx.globalAlpha=1}
  if(mode==='play'){ctx.globalAlpha=.28;if(!anyL){ctx.strokeStyle='#e6ebf2';ctx.lineWidth=2;ctx.beginPath();ctx.arc(200,580,70,0,TAU);ctx.stroke();text('move',200,586,16,'#e6ebf2','center','700')}
    if(!anyR){ctx.strokeStyle='#e6ebf2';ctx.lineWidth=2;ctx.beginPath();ctx.arc(900,580,70,0,TAU);ctx.stroke();text('aim + '+(LS.tfk==='m'?'melee':'ranged'),900,586,16,'#e6ebf2','center','700')}ctx.globalAlpha=1}
}
// mouse clicks: in menus they press whatever is under the pointer (the same targets a finger can tap)
function mouseClicks(){const Ms=LS.mouse;if(!Ms||!Ms.clicks.length)return;const cl=Ms.clicks.splice(0);if(mode==='play'&&G&&!G.map)return;
  for(const c of cl){const hs=LS.hits||[];for(let i=hs.length-1;i>=0;i--){const h=hs[i];if(c.x>=h.x&&c.x<=h.x+h.w&&c.y>=h.y&&c.y<=h.y+h.h){
    if(NET.role==='guest'&&!h.local)nsend(NET.hc,{t:'tap',x:c.x,y:c.y,dev:'kb'});else{try{h.f('kb')}catch(e){console.error(e)}}snd(560,.04,'triangle',.03);break}}}}
const KBL={melee:'Right click',ranged:'Left click',ability:'Shift',jump:'Space',take:'F'};
function btnName(p,act){return p&&/(^|_)kb$/.test(p.dev)&&mapOf(p)[act]===DEFMAP[act]?KBL[act]:BL[mapOf(p)[act]]}
const pressed=(d,k)=>!!(d&&d.cur[k]&&!d.prev[k]);
function anyPressed(k){for(const id in devs)if(pressed(devs[id],k))return devs[id];return null}

/* ---------------- loot tables ---------------- */
const pct=v=>Math.round(v*100)+'%';
const POW={
  boots:{n:'Fleet Boots',c:'#5fd4ff',v:[.10,.18,.25],d:v=>`Everyone moves ${pct(v)} faster`},
  ward:{n:'Ward Charm',c:'#c9a0ff',v:[.5,.75,1],d:v=>`+${v} team armor. Each full point blocks 1 damage (min 1)`},
  vital:{n:'Vital Core',c:'#ff6b81',v:[2,3,4],d:(v,t)=>`Heal everyone ${v} HP${t?', +1 max HP':''}. Wakes ghosts!`},
  coil:{n:'Quick Coil',c:'#ffe066',v:[.10,.16,.22],d:v=>`Everyone attacks ${pct(v)} faster`},
  rune:{n:'Long Reach Rune',c:'#7dffb0',v:[.10,.16,.22],d:v=>`Melee weapons reach ${pct(v)} farther`},
  might:{n:'Might Sigil',c:'#ff9a4d',v:[.20,.30,.40],d:v=>`All weapons hit ${pct(v)} harder`},
  aegis:{n:'Aegis Loop',c:'#9fd0ff',v:[.3,.5,.7],d:v=>`+${v}s of safety after taking a hit`},
  focus:{n:'Focus Lens',c:'#ff8be0',v:[.12,.2,.28],d:v=>`Hero abilities recharge ${pct(v)} faster`}
};
const POWKEYS=Object.keys(POW);
const KMODS={arc:['Quick','Sweeping','Long','Heavy'],thrust:['Quick','Long','Heavy'],ring:['Quick','Long','Heavy'],shot:['Quick','Heavy','Piercing','Twin','Triple'],boom:['Quick','Heavy','Twin','Triple'],bomb:['Quick','Heavy','Wide'],chain:['Quick','Heavy','Forked']};
const ELEM=['Burning','Frost','Stunning'];
const MODDESC={Triple:'fires three side by side',Burning:'sets enemies on fire',Frost:'slows enemies',Stunning:'can stun',Piercing:'passes through enemies',Twin:'one extra',Wide:'bigger blast',Forked:'two more jumps',Quick:'faster',Heavy:'harder hits',Long:'longer reach',Sweeping:'wider swing'};
const WPN={
  sword:{n:'Sword',kind:'arc',arc:1.9,reach:66,cd:.42,dmg:1,w:5,d:'Swings in an arc'},
  axe:{n:'Battle Axe',kind:'arc',arc:2.4,reach:68,cd:.6,dmg:1.6,w:9,d:'Wide chopping arc'},
  great:{n:'Greatsword',kind:'arc',arc:2.9,reach:90,cd:.95,dmg:2.4,w:8,kb:200,d:'Huge slow sweep'},
  maul:{n:'Maul',kind:'arc',arc:2.0,reach:64,cd:1.0,dmg:3,w:13,kb:320,d:'Slow, crushing, knocks back'},
  daggers:{n:'Daggers',kind:'arc',arc:1.3,reach:48,cd:.2,dmg:.55,w:4,d:'Very fast short slashes'},
  pike:{n:'Pike',kind:'thrust',reach:108,cd:.55,dmg:1.3,w:5,d:'Long straight thrust'},
  whip:{n:'Chain Whip',kind:'thrust',reach:175,cd:.5,dmg:.8,w:4,d:'Cracks a very long way out'},
  ring:{n:'Ringblade',kind:'ring',reach:62,cd:.95,dmg:1,w:7,d:'Spins all the way around you'},
  flail:{n:'Flail',kind:'ring',reach:100,cd:1.3,dmg:1.7,w:11,dur:.5,kb:240,d:'Big heavy circle around you'},
  bow:{n:'Boltbow',kind:'shot',cd:.6,dmg:1,d:'Fires bolts'},
  scatter:{n:'Scatterbow',kind:'shot',cd:.85,dmg:.6,count:5,spread:.17,life:.36,d:'Sprays a fan of bolts up close'},
  javelin:{n:'Javelin',kind:'shot',cd:1.1,dmg:2.2,pierce:true,speed:540,big:true,d:'Heavy spear that goes through enemies'},
  wand:{n:'Seeker Wand',kind:'shot',cd:.7,dmg:.8,homing:true,speed:360,life:2,d:'Orbs that curve toward enemies'},
  boom:{n:'Boomerang',kind:'boom',cd:1.0,dmg:1,d:'Flies out and comes back, hitting twice'},
  flask:{n:'Blast Flask',kind:'bomb',cd:1.3,dmg:2,rad:72,d:'Lobbed over ledges, explodes in a circle'},
  arc:{n:'Arc Caster',kind:'chain',cd:.8,dmg:.8,jumps:3,range:230,d:'Lightning that jumps between enemies'}
};
/* ---- projectile and spell weapons (Dec 8) ---- */
KMODS.gust=['Quick','Heavy','Wide'];
Object.assign(WPN,{
  blowgun:{n:'Blowgun',kind:'shot',cd:.3,dmg:.35,speed:780,life:.9,poison:true,look:'dart',d:'Quick darts that poison'},
  heavybow:{n:'Heavy Crossbow',kind:'shot',cd:1.15,dmg:3,speed:820,pierce:true,kb:260,look:'heavy',d:'Slow, huge bolts that go through enemies'},
  repeater:{n:'Repeating Crossbow',kind:'shot',cd:.16,dmg:.45,speed:700,wobble:.09,look:'bolt',d:'Fires a stream of small bolts'},
  disc:{n:'Ricochet Disc',kind:'boom',cd:.9,dmg:1.1,d:'Bounces off walls up to 3 times',fire:fireDisc},
  stars:{n:'Throwing Stars',kind:'shot',cd:.55,dmg:.6,count:3,spread:.28,pierce:true,speed:560,life:.8,look:'star',d:'Three spinning stars that go through enemies'},
  ember:{n:'Ember Staff',kind:'bomb',cd:.95,dmg:1.6,rad:70,d:'Fireball that explodes, sets enemies burning and burns away acid',fire:fireEmber},
  froststaff:{n:'Frost Staff',kind:'shot',cd:.75,dmg:.7,count:3,spread:.2,speed:560,life:.7,frost:true,look:'ice',d:'Ice shards that slow enemies'},
  storm:{n:'Storm Staff',kind:'chain',cd:1.2,dmg:1.8,jumps:3,range:400,d:'Calls lightning down on up to 3 enemies in front of you',fire:fireStorm},
  meteor:{n:'Meteor Staff',kind:'bomb',cd:2.1,dmg:3.2,rad:95,d:'Drops a meteor where you aim after a moment',fire:fireMeteor},
  gust:{n:'Gust Wand',kind:'gust',cd:.85,dmg:.4,rad:190,d:'Blows enemies far back and clears acid',fire:fireGust},
  prism:{n:'Prism Wand',kind:'shot',cd:.6,dmg:1,speed:600,split:true,look:'prism',d:'A bolt that splits in three when it hits'}
});
const WKEYS=Object.keys(WPN);
function modsFor(type){const b=WPN[type];let m=type==='daggers'?['Quick','Long','Twin']:KMODS[b.kind].slice();if(b.pierce)m=m.filter(x=>x!=='Piercing');return m.concat(ELEM)}
function makeWeapon(type,mod,tier){
  const b=WPN[type]||WPN.sword,w=Object.assign({},b,{type,mod:mod||null,tier:tier|0,dmg:b.dmg*[1,1.25,1.5][tier|0],kb:b.kb||110,t:0,flip:1,count:b.count||1,pierce:!!b.pierce,arc:b.arc||0,reach:b.reach||0,w:b.w||0});
  if(mod==='Quick')w.cd*=.78;if(mod==='Sweeping')w.arc*=1.35;if(mod==='Long')w.reach*=1.22;
  if(mod==='Heavy'){w.dmg*=1.4;w.cd*=1.1}if(mod==='Piercing')w.pierce=true;
  if(mod==='Twin'){if(b.kind==='shot'||b.kind==='boom')w.count++;else w.dmg*=1.6}
  if(mod==='Triple'){w.count+=2;w.spread=w.spread||.2;w.dmg*=.6}
  if(mod==='Wide')w.rad*=1.35;if(mod==='Forked')w.jumps+=2;
  w.name=(mod?mod+' ':'')+b.n+(mod||tier?' '+ROM[tier|0]:'');return w;
}
function rollTier(){const d=G?G.dungeon:1,r=Math.random();return r<.6-d*.06?0:r<.9-d*.04?1:2}
function rollWeapon(have){let t,n=0;do{t=pick(WKEYS)}while(have&&have.some(w=>w.type===t)&&++n<4);return makeWeapon(t,Math.random()<.8?pick(modsFor(t)):null,rollTier())}

/* ---------------- enemy parts bin ---------------- */
const KINDS={
  corrupted:{n:'Corrupted Guardian',hp:4,spd:74,r:16,contact:1,atk:[],light:'#ff3b5c',cost:1},
  ram:{n:'Ram Guardian',hp:3,spd:52,r:17,contact:0,atk:['charge'],light:'#c26bff',cost:2},
  pulse:{n:'Pulse Guardian',hp:6,spd:56,r:17,contact:0,atk:['pulse'],light:'#57e66a',cost:3},
  surge:{n:'Surge Guardian',hp:6,spd:82,r:17,contact:1,atk:['pulse'],light:'#ffd23b',cost:3},
  invis:{n:'Invis Guardian',hp:4,spd:0,r:15,contact:0,atk:['blink'],light:'#ff5be6',cost:2}
};
const ATK={charge:{range:330,wind:.7,cd:2.6},pulse:{range:105,wind:1.0,cd:3.0},shot:{range:460,wind:.45,cd:2.2},blink:{range:9999,wind:0,cd:3.4},mortar:{range:9999,wind:1.1,cd:2.5}};
Object.assign(KINDS,{
  sniper:{n:'Sniper Guardian',hp:3,spd:60,r:15,contact:0,atk:['snipe'],light:'#ff8a2a',cost:2},
  spinner:{n:'Spinner Guardian',hp:6,spd:38,r:17,contact:1,atk:['nova'],light:'#fff1a8',cost:3},
  miner:{n:'Miner Guardian',hp:5,spd:50,r:17,contact:0,atk:['mine'],light:'#b6ff3b',cost:2},
  splitter:{n:'Splitter Guardian',hp:6,spd:62,r:18,contact:1,atk:[],light:'#ff5fa2',cost:3,onDeath:splitApart},
  splitling:{n:'Splitling',hp:2,spd:96,r:11,contact:1,atk:[],light:'#ff5fa2',cost:0},
  shield:{n:'Shield Guardian',hp:7,spd:48,r:18,contact:1,atk:[],light:'#e8ecf5',cost:3,shield:true,turn:1.6}
});
Object.assign(ATK,{
  snipe:{range:560,wind:1.05,cd:3.3,recover:.5,
    start(e,tg){e.aim=Math.atan2(tg.y-e.y,tg.x-e.x)},
    tele(e){const k=1-e.t/(ATK.snipe.wind*e.cdm);ctx.save();ctx.strokeStyle=elColor(e);ctx.globalAlpha=.3+.6*k*(Math.sin(G.time*30)>0?1:.55);ctx.lineWidth=1.5+k*2.5;ctx.beginPath();ctx.moveTo(OX+e.x,OY+e.y-8);ctx.lineTo(OX+e.x+Math.cos(e.aim)*620,OY+e.y-8+Math.sin(e.aim)*620);ctx.stroke();ctx.restore()},
    fire(e,tg,dmg){enemyShot(e,e.aim,720,dmg(2),{look:'snipe',r:5,life:1.2});snd(1300,.08,'square',.04,-900)}},
  nova:{range:400,wind:.85,cd:3.4,recover:.5,
    tele(e){const k=1-e.t/(ATK.nova.wind*e.cdm);ctx.save();ctx.strokeStyle=elColor(e);ctx.lineWidth=3;ctx.globalAlpha=.3+.6*k;for(let i=0;i<8;i++){const a=(e.novaOff||0)+i*TAU/8;ctx.beginPath();ctx.moveTo(OX+e.x+Math.cos(a)*20,OY+e.y-6+Math.sin(a)*20);ctx.lineTo(OX+e.x+Math.cos(a)*(26+k*24),OY+e.y-6+Math.sin(a)*(26+k*24));ctx.stroke()}ctx.restore()},
    fire(e,tg,dmg){for(let i=0;i<8;i++)enemyShot(e,(e.novaOff||0)+i*TAU/8,185,dmg(1),{r:7,life:3});e.novaOff=(e.novaOff||0)+TAU/16;snd(520,.12,'triangle',.05,-200)}},
  mine:{range:9999,wind:.5,cd:2.8,recover:.4,
    fire(e,tg,dmg){if(G.shots.filter(s=>s.mine&&s.owner===e).length>=3)return;dropMine(e,dmg(2))}}
});
/* ---- elements: fire spreads wider and burns, acid leaves puddles, storm chains to anyone nearby ---- */
const ENEL={fire:{n:'Blazing',col:'#ff7a1a',area:1.35},acid:{n:'Corroding',col:'#9dff3b',area:1},storm:{n:'Storm',col:'#ffe14a',area:1}};
const ELKEYS=Object.keys(ENEL);
function elColor(e){return e&&e.element&&ENEL[e.element]?ENEL[e.element].col:(e?e.light:'#fff')}
function areaOf(e){return e&&e.element&&ENEL[e.element]?ENEL[e.element].area:1}
function hurtBy(e,p,d,sx,sy){HSRC=e?art(e):null;const ok=hurt(p,d,sx,sy);HSRC=null;if(ok&&e&&e.element)elHit(e.element,p)}
function elHit(el,p){
  if(el==='fire'){p.burn=2.2;p.burnT=Math.min(p.burnT||1,1)}
  else if(el==='acid')acidAt(p.x,p.y,0);
  else if(el==='storm'){
    const wet=onAcid(p);
    for(const q of G.players){if(q===p||q.ghost)continue;
      if(Math.hypot(q.x-p.x,q.y-p.y)<150||(wet&&onAcid(q))){G.beams.push({x1:p.x,y1:p.y,x2:q.x,y2:q.y,t:.3,T:.3,h:0,rgb:'255,225,74',zig:1});hurt(q,1,p.x,p.y)}}
  }
}
function acidAt(x,y,rad){
  const c0=x/T|0,r0=y/T|0,n=Math.ceil(rad/T);
  for(let r=r0-n;r<=r0+n;r++)for(let c=c0-n;c<=c0+n;c++){
    if(c<0||r<0||c>=COLS||r>=ROWS||G.room.h[idx(c,r)]>=9||doorZone(c,r))continue;
    if(rad&&Math.hypot(c*T+T/2-x,r*T+T/2-y)>rad+T*.3)continue;
    const old=G.room.temps.find(t=>t.c===c&&t.r===r&&t.k==='acid');if(old)old.ttl=6;else G.room.temps.push({c,r,g:1,ttl:6,k:'acid'});
  }
}
function onAcid(o){const c=o.x/T|0,r=o.y/T|0;return G.room.temps.some(t=>t.k==='acid'&&t.c===c&&t.r===r)}
function burnAcid(x,y,rad){
  let n=0;
  G.room.temps=G.room.temps.filter(t=>{if(t.k!=='acid'||Math.hypot(t.c*T+T/2-x,t.r*T+T/2-y)>rad+T*.3)return true;
    n++;fxBurst(t.c*T+T/2,t.r*T+T/2,'#ff9a2e',6,120);for(const e of G.enemies)if((e.x/T|0)===t.c&&(e.y/T|0)===t.r)hitEnemy(e,1);return false});
  if(n){fxText(x,y-30,'acid burns away','#ffb347');snd(70,.3,'sawtooth',.06)}
}
function enemyShot(e,a,spd,d,o){G.shots.push(Object.assign({src:art(e),x:e.x,y:e.y,vx:Math.cos(a)*spd,vy:Math.sin(a)*spd,dmg:d,friendly:false,r:6,life:3,col:elColor(e),el:e.element,hit:new Set()},o||{}))}
function dropMine(e,d){G.shots.push({mine:true,custom:true,owner:e,x:e.x,y:e.y+4,arm:1.1,fuse:-1,dmg:d,el:e.element,col:elColor(e),area:areaOf(e),life:12,friendly:false,r:0,vx:0,vy:0,hit:new Set(),upd:updMine,draw:drawMine});snd(300,.06,'square',.03)}
function updMine(s,dt){
  s.life-=dt;if(s.arm>0){s.arm-=dt;return}
  if(s.fuse<0){if(G.players.some(p=>!p.ghost&&Math.hypot(p.x-s.x,p.y-s.y)<42))s.fuse=.5;else return}
  s.fuse-=dt;if(s.fuse>0)return;
  s.life=0;const R=70*s.area;
  for(const p of G.players)if(!p.ghost&&Math.hypot(p.x-s.x,p.y-s.y)<R){if(hurt(p,s.dmg,s.x,s.y)&&s.el)elHit(s.el,p)}
  if(s.el==='acid')acidAt(s.x,s.y,R*.6);
  G.fx.push({k:'ring',x:s.x,y:s.y,r:R,t:.35,col:s.col});fxBurst(s.x,s.y,s.col,14,200);G.shake=Math.max(G.shake,.35);snd(90,.25,'sawtooth',.06);
}
function drawMine(s){
  const x=OX+s.x,y=OY+s.y-hAt(s.x,s.y)%9*LIFT;
  ctx.fillStyle='#2b313d';ctx.beginPath();ctx.ellipse(x,y,10,6,0,0,TAU);ctx.fill();
  const on=s.arm>0?.3:s.fuse>=0?(Math.sin(G.time*40)>0?1:.2):(Math.sin(G.time*5)>0?.9:.35);
  ctx.globalAlpha=on;ctx.fillStyle=s.col;ctx.shadowColor=s.col;ctx.shadowBlur=10;ctx.beginPath();ctx.arc(x,y-2,3.5,0,TAU);ctx.fill();ctx.shadowBlur=0;ctx.globalAlpha=1;
  if(s.fuse>=0){ctx.strokeStyle=s.col;ctx.lineWidth=2;ctx.globalAlpha=.6;ctx.beginPath();ctx.arc(x,y,70*s.area,0,TAU);ctx.stroke();ctx.globalAlpha=1}
}
function splitApart(e){
  for(const k of [-1,1]){const m=mkEnemy({kind:'splitling',seed:(Math.random()*1e6|0),element:e.element},clamp(e.x+k*14,20,RW-20),e.y);m.state='rest';m.t=.35;m.kx=k*220;G.enemies.push(m)}
  fxText(e.x,e.y-e.r-20,'split!','#ff9ac4');
}
/* ---- custom weapon behaviours ---- */
function fireDisc(p,w){
  const mg=1+G.team.might,n=w.count||1;
  for(let i=0;i<n;i++){const a=p.face+(n>1?(i-(n-1)/2)*.22:0);
    G.shots.push({x:p.x+Math.cos(a)*16,y:p.y+Math.sin(a)*16,vx:Math.cos(a)*520,vy:Math.sin(a)*520,dmg:w.dmg*mg,friendly:true,pierce:true,hit:new Set(),r:9,life:2.4,col:PCOL[p.i],w,bounce:3,look:'disc',kb:120})}
  snd(640,.08,'triangle',.04,-200);
}
function fireEmber(p,w){
  const mg=1+G.team.might,a=p.face;
  G.shots.push({x:p.x+Math.cos(a)*16,y:p.y+Math.sin(a)*16,vx:Math.cos(a)*430,vy:Math.sin(a)*430,dmg:w.dmg*mg*.5,friendly:true,hit:new Set(),r:8,life:1.1,col:'#ff8a2a',w,look:'fireball',explode:{r:w.rad*(1+G.team.rune),dmg:w.dmg*mg,fire:true}});
  snd(240,.15,'sawtooth',.04,200);
}
function fireStorm(p,w){
  const mg=1+G.team.might,range=w.range*(1+G.team.rune);
  const tg=G.enemies.filter(e=>{const d=Math.hypot(e.x-p.x,e.y-p.y);let da=Math.atan2(e.y-p.y,e.x-p.x)-p.face;da=Math.atan2(Math.sin(da),Math.cos(da));return d<range&&Math.abs(da)<.95}).sort((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y)).slice(0,w.jumps);
  const spots=tg.length?tg.map(e=>({x:e.x,y:e.y})):[{x:clamp(p.x+Math.cos(p.face)*200,20,RW-20),y:clamp(p.y+Math.sin(p.face)*200,20,RH-20)}];
  spots.forEach((q,i)=>G.shots.push({custom:true,friendly:true,x:q.x,y:q.y,t:0,dur:.3+i*.09,life:1,dmg:w.dmg*mg,w,col:'#ffe14a',hit:new Set(),vx:0,vy:0,r:0,upd:updStrike,draw:drawStrike}));
  snd(1600,.06,'square',.03,-600);
}
function updStrike(s,dt){
  s.t+=dt;if(s.t<s.dur)return;s.life=0;
  for(const e of G.enemies)if(Math.hypot(e.x-s.x,e.y-s.y)<46+e.r*.5)hitEnemy(e,s.dmg,null,null,0,s.w);
  G.beams.push({x1:s.x+rand(-30,30),y1:s.y-320,x2:s.x,y2:s.y,t:.22,T:.22,h:0,rgb:'255,225,74',zig:1});
  G.fx.push({k:'ring',x:s.x,y:s.y,r:46,t:.3,col:'#ffe14a'});fxBurst(s.x,s.y,'#fff6b0',10,180);G.shake=Math.max(G.shake,.25);snd(120,.2,'sawtooth',.06,-60);
}
function drawStrike(s){const k=s.t/s.dur;ctx.strokeStyle='#ffe14a';ctx.lineWidth=2;ctx.globalAlpha=.4+.5*k;ctx.beginPath();ctx.arc(OX+s.x,OY+s.y,46*(1.4-k*.4),0,TAU);ctx.stroke();ctx.globalAlpha=1}
function fireMeteor(p,w){
  const mg=1+G.team.might,tx=clamp(p.x+Math.cos(p.face)*240,24,RW-24),ty=clamp(p.y+Math.sin(p.face)*240,24,RH-24);
  G.shots.push({custom:true,friendly:true,x:tx,y:ty,t:0,dur:.85,life:2,dmg:w.dmg*mg,rad:w.rad*(1+G.team.rune),w,col:'#ff5a2a',hit:new Set(),vx:0,vy:0,r:0,upd:updMeteor,draw:drawMeteor});
  snd(200,.3,'sine',.04,-120);
}
function updMeteor(s,dt){s.t+=dt;if(s.t<s.dur)return;s.life=0;blast(s.x,s.y,s.rad,s.dmg,s.w,true);G.shake=Math.max(G.shake,.7);snd(55,.5,'sawtooth',.08,-30)}
function drawMeteor(s){
  const k=Math.min(1,s.t/s.dur),x=OX+s.x,y=OY+s.y;
  ctx.fillStyle=`rgba(0,0,0,${.15+.35*k})`;ctx.beginPath();ctx.ellipse(x,y,s.rad*(.3+.7*k),s.rad*(.3+.7*k)*.5,0,0,TAU);ctx.fill();
  ctx.strokeStyle='#ff7a3a';ctx.lineWidth=2;ctx.setLineDash([6,6]);ctx.beginPath();ctx.arc(x,y,s.rad,0,TAU);ctx.stroke();ctx.setLineDash([]);
  const my=y-260*(1-k),mx=x-90*(1-k);ctx.fillStyle='#ff9a3a';ctx.shadowColor='#ff5a00';ctx.shadowBlur=18;ctx.beginPath();ctx.arc(mx,my,9+k*5,0,TAU);ctx.fill();ctx.shadowBlur=0;
  ctx.strokeStyle='rgba(255,140,40,.5)';ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(mx,my);ctx.lineTo(mx-30,my-70);ctx.stroke();
}
function fireGust(p,w){
  const mg=1+G.team.might,R=w.rad*(1+G.team.rune);
  for(const e of G.enemies){const d=Math.hypot(e.x-p.x,e.y-p.y);let da=Math.atan2(e.y-p.y,e.x-p.x)-p.face;da=Math.atan2(Math.sin(da),Math.cos(da));if(d<R+e.r&&Math.abs(da)<.75)hitEnemy(e,w.dmg*mg,p.x,p.y,620,w)}
  const before=G.room.temps.length;
  G.room.temps=G.room.temps.filter(t=>{if(t.k!=='acid')return true;const x=t.c*T+T/2,y=t.r*T+T/2,d=Math.hypot(x-p.x,y-p.y);let da=Math.atan2(y-p.y,x-p.x)-p.face;da=Math.atan2(Math.sin(da),Math.cos(da));return !(d<R&&Math.abs(da)<.75)});
  if(G.room.temps.length<before)fxText(p.x,p.y-40,'acid blown away','#d6ff7a');
  for(let i=0;i<16;i++){const a=p.face+rand(-.7,.7),sp=rand(300,520);G.fx.push({k:'p',x:p.x+Math.cos(a)*14,y:p.y+Math.sin(a)*14,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,t:rand(.2,.4),col:'#e8f4ff'})}
  snd(400,.25,'sine',.05,-300);
}
function blast(x,y,r,dmg,w,fire){
  for(const e of G.enemies)if(e.hp>0&&Math.hypot(e.x-x,e.y-y)<r+e.r){hitEnemy(e,dmg,x,y,200,w);if(fire&&e.hp>0)e.burn=Math.max(e.burn||0,3)}
  G.fx.push({k:'ring',x,y,r,t:.35,col:fire?'#ff8a2a':'#ffb347'});fxBurst(x,y,fire?'#ff8a2a':'#ffb347',18,240);G.shake=Math.max(G.shake,.4);snd(80,.3,'sawtooth',.07);
  if(fire)burnAcid(x,y,r);
}
function splitPrism(s,e){
  const a=Math.atan2(s.vy,s.vx),sp=Math.hypot(s.vx,s.vy);
  for(const k of [-1,0,1])G.shots.push({x:s.x,y:s.y,vx:Math.cos(a+k*.55)*sp,vy:Math.sin(a+k*.55)*sp,dmg:s.dmg*.6,friendly:true,hit:new Set([e]),r:4,life:.55,col:s.col,w:s.w,look:'prism',child:true,kb:60});
}
function drawShotLook(s){
  const a=Math.atan2(s.vy,s.vx);ctx.save();ctx.translate(OX+s.x,OY+s.y-8);ctx.shadowColor=s.col;ctx.shadowBlur=8;
  const L=s.look;
  if(L==='dart'){ctx.rotate(a);ctx.strokeStyle='#d8c08a';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-9,0);ctx.lineTo(7,0);ctx.stroke();ctx.fillStyle='#7dff7a';ctx.beginPath();ctx.moveTo(7,-2);ctx.lineTo(11,0);ctx.lineTo(7,2);ctx.fill();ctx.fillStyle='#e8e0d0';ctx.fillRect(-11,-2.5,4,5)}
  else if(L==='heavy'){ctx.rotate(a);ctx.fillStyle='#6b4a2a';ctx.fillRect(-20,-2,28,4);ctx.fillStyle='#e6edf7';ctx.beginPath();ctx.moveTo(8,-6);ctx.lineTo(22,0);ctx.lineTo(8,6);ctx.fill();ctx.fillStyle=s.col;ctx.fillRect(-22,-5,5,10)}
  else if(L==='bolt'){ctx.rotate(a);ctx.fillStyle=s.col;ctx.fillRect(-7,-1.5,12,3);ctx.fillStyle='#e6edf7';ctx.beginPath();ctx.moveTo(5,-3);ctx.lineTo(10,0);ctx.lineTo(5,3);ctx.fill()}
  else if(L==='star'){ctx.rotate(G.time*20);ctx.fillStyle='#dfe6f2';ctx.beginPath();for(let i=0;i<8;i++){const rr=i%2?3:9,aa=i*Math.PI/4;ctx.lineTo(Math.cos(aa)*rr,Math.sin(aa)*rr)}ctx.closePath();ctx.fill();ctx.fillStyle=s.col;ctx.beginPath();ctx.arc(0,0,2,0,TAU);ctx.fill()}
  else if(L==='ice'){ctx.rotate(a);ctx.fillStyle='#e6f8ff';ctx.shadowColor='#bfefff';ctx.beginPath();ctx.moveTo(-8,-3);ctx.lineTo(10,0);ctx.lineTo(-8,3);ctx.closePath();ctx.fill()}
  else if(L==='prism'){ctx.rotate(G.time*8);ctx.fillStyle='#ffffff';ctx.beginPath();ctx.moveTo(0,-6);ctx.lineTo(5,0);ctx.lineTo(0,6);ctx.lineTo(-5,0);ctx.closePath();ctx.fill();ctx.strokeStyle=`hsl(${(G.time*400)%360},100%,70%)`;ctx.lineWidth=1.5;ctx.stroke()}
  else if(L==='fireball'){ctx.shadowColor='#ff5a00';ctx.shadowBlur=16;ctx.fillStyle='#ff8a2a';ctx.beginPath();ctx.arc(0,0,8,0,TAU);ctx.fill();ctx.fillStyle='#fff1a8';ctx.beginPath();ctx.arc(0,0,4,0,TAU);ctx.fill();ctx.globalAlpha=.5;ctx.fillStyle='#ff5a1a';ctx.beginPath();ctx.arc(-Math.cos(a)*9,-Math.sin(a)*9,5,0,TAU);ctx.fill()}
  else if(L==='disc'){ctx.rotate(G.time*25);ctx.strokeStyle='#e6edf7';ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,0,8,0,TAU);ctx.stroke();ctx.strokeStyle=s.col;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-8,0);ctx.lineTo(8,0);ctx.stroke()}
  else if(L==='snipe'){ctx.rotate(a);ctx.fillStyle=s.col;ctx.fillRect(-16,-2,24,4);ctx.fillStyle='#fff';ctx.fillRect(2,-1,8,2)}
  else{ctx.fillStyle=s.col;ctx.beginPath();ctx.arc(0,0,s.r||5,0,TAU);ctx.fill()}
  ctx.restore();
}
const PARTNAME={charge:'Ram',pulse:'Pulse',shot:'Bolt',blink:'Phase',snipe:'Snipe',nova:'Nova',mine:'Mine'};
function genHybrid(rng){
  const all=['charge','pulse','shot','blink','snipe','nova','mine'];for(let i=all.length-1;i>0;i--){const j=rng()*(i+1)|0;[all[i],all[j]]=[all[j],all[i]]}
  const atk=all.slice(0,rng()<.5?1:2),trail=rng()<.25,contact=rng()<.5;
  const lights=['#ff6a3d','#b6ff3b','#ff3bd0','#e9e04a','#ff4f7b','#8cff9a'];
  return {kind:'hybrid',atk,trail,contact:contact?1:0,spd:atk.includes('shot')?60:50+rng()*35,hp:4+atk.length,
    light:lights[rng()*lights.length|0],name:(trail?'Cinder-':contact?'Gnash-':'')+atk.map(a=>PARTNAME[a]).join('-')+' Guardian'};
}
const PATNAME={plus:'Siege',line:'Lance',square:'Quake',ring:'Halo'};
function genBoss(rng,d){
  const pattern=['plus','line','square','ring'][rng()*4|0],kiln=rng()<.3,trait=['Armored','Swift','Relentless'][rng()*3|0];
  const extra=d>=3&&rng()<.65?(rng()<.5?'pulse':'shot'):null;
  const element=kiln?'fire':d>=2&&rng()<.5?['fire','acid','storm'][rng()*3|0]:null;
  return {kind:'boss',pattern,kiln,trait,extra,element,name:(kiln?'Kiln':PATNAME[pattern])+' Guardian',seed:rng()*1e6|0};
}
function genEncounter(rng,d,idx,type){
  const list=[];
  if(type==='boss'){list.push(genBoss(rng,d));for(let i=0;i<Math.min(3,d-1);i++)list.push({kind:rng()<.5?'corrupted':'ram',seed:rng()*1e6|0});return list}
  if(d===1&&idx===1)return [{kind:'corrupted',seed:rng()*1e6|0},{kind:'ram',seed:rng()*1e6|0}];
  if(d===1&&idx===2)list.push({kind:'pulse',seed:rng()*1e6|0});
  let budget=1.5+d*1.5+idx-list.length*2;
  const pool=['corrupted','corrupted','ram','pulse','invis'];if(d>=2||idx>=2)pool.push('surge');if(d>=2)pool.push('hybrid','hybrid');pool.push('sniper','miner','splitter');if(d>=2||idx>=2)pool.push('spinner','shield');
  while(budget>0&&list.length<8){
    const k=pool[rng()*pool.length|0],spec=k==='hybrid'?genHybrid(rng):{kind:k};
    if(rng()<.2+d*.04)spec.trait=['Armored','Swift','Relentless'][rng()*3|0];
    if(rng()<Math.min(.6,.12+d*.08))spec.element=ELKEYS[rng()*ELKEYS.length|0];
    spec.seed=rng()*1e6|0;list.push(spec);budget-=k==='hybrid'?3:KINDS[k].cost;
  }
  return list;
}

/* ---------------- procedural rooms ---------------- */
const NAME_A=['Sunken','Rusted','Humming','Shattered','Silent','Ember','Hollow','Glass','Buried','Wired','Crooked','Frozen'];
const NAME_B=['Foundry','Gallery','Vault','Causeway','Works','Cistern','Assembly','Crossing','Reliquary','Engine Room','Terrace','Stacks'];
const idx=(c,r)=>r*COLS+c;
const doorZone=(c,r)=>(c<3||c>COLS-4)&&r>=4&&r<=7;
const reserved=(c,r)=>((c<3||c>COLS-4)&&r>=4&&r<=7)||(r===6&&(c===10||c===13))||(r===8&&c>=9&&c<=15&&c%2===1);
function genRoom(rng,type,d,i){
  const h=new Array(COLS*ROWS).fill(0),hz=new Array(COLS*ROWS).fill(null);
  const R={type,h,hz,temps:[],cleared:type==='entry',enc:[],wdrop:false,
    name:type==='entry'?'Entry Gate':type==='boss'?'Exit Hall':NAME_A[rng()*NAME_A.length|0]+' '+NAME_B[rng()*NAME_B.length|0]};
  // terraces: brighter = higher. You can always walk down, you must jump to go up.
  const plats=type==='boss'?1+(rng()*2|0):type==='entry'?2:2+(rng()*3|0);
  for(let k=0;k<plats;k++){
    const w=3+(rng()*6|0),hh=2+(rng()*4|0),c0=1+(rng()*(COLS-w-2)|0),r0=rng()*(ROWS-hh+1)|0;
    for(let r=r0;r<r0+hh;r++)for(let c=c0;c<c0+w;c++)if(!doorZone(c,r))h[idx(c,r)]=Math.max(h[idx(c,r)],1);
    if(w>=5&&hh>=4&&rng()<.6)for(let r=r0+1;r<r0+hh-1;r++)for(let c=c0+1;c<c0+w-1;c++)if(!doorZone(c,r))h[idx(c,r)]=2;
  }
  if(type==='combat')for(let k=rng()*4|0;k>0;k--){const c=4+(rng()*(COLS-8)|0),r=rng()*ROWS|0;if(!reserved(c,r))h[idx(c,r)]=9}
  if(type!=='entry'){
    const dens=Math.min(3,1+d*.4);
    // hot tiles in three grades
    for(let k=1+(rng()*dens|0);k>0;k--){
      let c=4+(rng()*(COLS-8)|0),r=rng()*ROWS|0;const g=rng()<.55?1:rng()<.7?2:3;
      for(let n=2+(rng()*4|0);n>0;n--){if(c>=0&&c<COLS&&r>=0&&r<ROWS&&!reserved(c,r)&&h[idx(c,r)]<9)hz[idx(c,r)]={t:'hot',g};if(rng()<.5)c+=rng()<.5?1:-1;else r+=rng()<.5?1:-1}
    }
    // vents: two groups that take turns
    if(rng()<.6)for(let g=0;g<2;g++){
      let c=4+(rng()*(COLS-10)|0),r=1+(rng()*(ROWS-2)|0);const horiz=rng()<.5;
      for(let n=3+(rng()*3|0);n>0;n--){if(c<COLS&&r<ROWS&&!reserved(c,r)&&h[idx(c,r)]<9&&!hz[idx(c,r)])hz[idx(c,r)]={t:'vent',g};if(horiz)c++;else r++}
    }
    // a stream that carries you along
    if(rng()<.55){
      if(rng()<.5){const c=5+(rng()*(COLS-10)|0),dir=rng()<.5?1:-1,r0=rng()*4|0,len=5+(rng()*(ROWS-r0-5)|0);
        for(let r=r0;r<Math.min(ROWS,r0+len);r++)if(!reserved(c,r)){h[idx(c,r)]=0;hz[idx(c,r)]={t:'stream',dx:0,dy:dir}}}
      else{const r=rng()*ROWS|0,dir=rng()<.5?1:-1,c0=4+(rng()*6|0),len=6+(rng()*6|0);
        for(let c=c0;c<Math.min(COLS-4,c0+len);c++)if(!reserved(c,r)){h[idx(c,r)]=0;hz[idx(c,r)]={t:'stream',dx:dir,dy:0}}}
    }
    // enemies are rolled when the room is entered, so newly added enemy types show up from the next room
    R.encSeed=rng()*1e9|0;R.encD=d;R.encI=i;
  }
  // guarantee a safe, jumpable route from door to door and to every reward spot
  const reach=()=>{const seen=new Uint8Array(COLS*ROWS),q=[idx(1,5)];seen[q[0]]=1;
    while(q.length){const n=q.pop(),c=n%COLS,r=n/COLS|0;
      for(const [dc,dr] of [[1,0],[-1,0],[0,1],[0,-1]]){const cc=c+dc,rr=r+dr;if(cc<0||cc>=COLS||rr<0||rr>=ROWS)continue;const m=idx(cc,rr);
        if(seen[m]||h[m]>=9||h[m]>h[n]+1||(hz[m]&&hz[m].t!=='stream'))continue;seen[m]=1;q.push(m)}}
    return seen[idx(COLS-2,6)]&&seen[idx(10,6)]&&seen[idx(13,6)]&&[9,11,13,15].every(c=>seen[idx(c,8)])};
  if(!reach()){
    const fix=(c,r)=>{const m=idx(c,r);h[m]=h[m]>=9?0:Math.min(h[m],1);if(hz[m])hz[m]=null};
    for(let c=0;c<COLS;c++){fix(c,5);fix(c,6)}
    for(const c of [9,11,13,15]){fix(c,7);fix(c,8)}
  }
  addRamps(R,mulberry((d*7919+i*104729+(G?G.seed:0))|0));
  return R;
}
function genDungeon(d){
  const rng=mulberry((G.seed^Math.imul(d,2654435761))|0),rooms=[];let i=0;
  if(d===1)rooms.push(genRoom(rng,'entry',d,i++));
  const n=d===1?2:Math.min(2+(d>>1),4);
  for(let k=0;k<n;k++){const R=genRoom(rng,'combat',d,i++);R.wdrop=true;rooms.push(R)}
  const B=genRoom(rng,'boss',d,i);B.wdrop=true;rooms.push(B);
  G.rooms=rooms;
}

/* ---------------- world helpers ---------------- */
function hAt(x,y){if(x<0||y<0||x>=RW||y>=RH)return 9;return G.room.h[idx(x/T|0,y/T|0)]}
function hzAt(x,y){if(x<0||y<0||x>=RW||y>=RH)return null;return G.room.hz[idx(x/T|0,y/T|0)]}
const VCYC=4.4;function ventState(g){if(G.room.cleared)return 0;const ph=(G.time+g*VCYC/2)%VCYC;return ph<2.3?0:ph<3.2?1:2}
function hazDmg(x,y,ignoreHeat){
  const hz=hzAt(x,y);let d=0;
  if(hz){if(hz.t==='hot'&&!ignoreHeat)d=hz.g;else if(hz.t==='vent'&&ventState(hz.g)===2)d=2}
  if(!ignoreHeat){const c=x/T|0,r=y/T|0;for(const t of G.room.temps)if(t.c===c&&t.r===r)d=Math.max(d,t.g)}
  return d;
}
// shared movement rules for players AND grounded enemies: down is free, up needs a jump
function moveEnt(e,dx,dy){
  let ledge=false;let base=e.float?8:e.air>0?e.jumpBase+1:e.gh;if(!e.float&&!(e.air>0)&&rampAt(e.x,e.y))base=Math.max(base,hAt(e.x,e.y)+1);
  for(let ax=0;ax<2;ax++){
    const mvx=ax===0?dx:0,mvy=ax===1?dy:0;if(!mvx&&!mvy)continue;
    const nx=e.x+mvx,ny=e.y+mvy;
    if(nx<e.r||nx>RW-e.r||ny<e.r||ny>RH-e.r)continue;
    const th=hAt(nx,ny),ph=hAt(nx+Math.sign(mvx)*e.r*.7,ny+Math.sign(mvy)*e.r*.7);
    if(th>=9||ph>=9)continue;
    if(th>base){ledge=true;continue}
    e.x=nx;e.y=ny;
  }
  if(!(e.air>0))e.gh=hAt(e.x,e.y);
  return ledge;
}
function fxBurst(x,y,col,n=8,sp=140){for(let i=0;i<n;i++){const a=rand(0,TAU),s=rand(.3,1)*sp;G.fx.push({k:'p',x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,t:rand(.25,.55),col})}}
function fxText(x,y,txt,col='#fff',sz){G.fx.push({k:'t',x,y,txt,col,t:.9,sz,num:sz?1:0})}
function toast(txt){G.toast={txt,t:2.2}}

/* ---------------- run state ---------------- */
let G=LS.G||null,mode=LS.mode||'lobby';
const lobby=LS.lobby||(LS.lobby={slots:[],resume:false});
let meta=LS.meta||loadJ('lastspark_meta',{cleared:0,best:0}),saveData='saveData' in LS?LS.saveData:loadJ('lastspark_save',null);
const legacy=()=>Math.min(5,(meta.cleared/2)|0);
function newTeam(){const t={counts:{}};for(const k of POWKEYS)t[k]=0;return t}
/* ---- heroes: pick with A / X / Y / RB in the lobby ---- */
const ROLES={
  adv:{n:'Adventurer',abil:'DASH',col:'#7dffb0',wpn:'sword',btn:'✕ / A',kit:'Sword  ·  Dash'},
  grd:{n:'Guardian',abil:'LASER',col:'#49c6ff',wpn:'axe',btn:'□ / X',kit:'Battle Axe  ·  Laser Beam'},
  portal:{n:'Rift Walker',abil:'PORTAL',col:'#c79bff',wpn:'wand',btn:'△ / Y',kit:'Seeker Wand  ·  Portals'},
  cactus:{n:'Cactus',abil:'SPINES',col:'#9be564',wpn:'pike',btn:'R1 / RB',kit:'Pike  ·  Spine Burst'},
  dillo:{n:'Armadillo',abil:'ROLL',col:'#ffb35c',wpn:'maul',btn:'',kit:'Maul  ·  Armored Roll'}
};
const ROLEKEYS=Object.keys(ROLES);
const roleOf=r=>ROLES[r]||ROLES.adv;

function mkPlayer(dev,role,i){const p={dev,role,i,x:0,y:0,r:13,gh:0,air:0,jumpBase:0,hp:5,maxHp:5,face:0,weapons:[makeWeapon(roleOf(role).wpn,null,0)],abil:0,inv:0,ghost:false,kx:0,ky:0,dash:0,dashA:0,walk:0,eq:null,am:0,ar:0,yHold:0,yDone:false,last:'m',ball:0,parts:[],peq:[],st:{dealt:0,taken:0,kills:0},killedBy:null};fixLoadout(p,true);return p}
function applyPower(key,tier,quiet){
  const v=POW[key].v[tier],tm=G.team;tm.counts[key]=(tm.counts[key]||0)+1;
  if(key==='vital'){for(const p of G.players){if(tier>0)p.maxHp++;if(p.ghost){p.ghost=false;p.killedBy=null;p.hp=Math.min(p.maxHp,v);p.inv=1.5;fxText(p.x,p.y-30,'AWAKE!','#ff9db0')}else{p.hp=Math.min(p.maxHp,p.hp+v);G.fx.push({k:'t',num:1,x:p.x,y:p.y-30,txt:'+'+v,col:'#6dff9a',sz:22,t:1})}}}
  else tm[key]+=v;
  if(!quiet)snd(660,.18,'triangle',.07,400);
}
function startRun(resume){
  const s=resume?saveData:null;
  G={seed:s?s.seed:(Math.random()*2e9|0),dungeon:s?s.dungeon:1,roomIdx:s?s.roomIdx:0,rooms:[],room:null,players:[],enemies:[],shots:[],swings:[],fx:[],beams:[],pickups:[],
     time:s?s.time:0,bonus:s?s.bonus:0,team:newTeam(),kills:s?s.kills:0,map:false,toast:null,banner:null,gather:0,shake:0,freeze:0,hurtFlash:0};
  lobby.slots.forEach((sl,i)=>G.players.push(mkPlayer(sl.dev,sl.role,i)));
  if(s){
    Object.assign(G.team,s.team);G.team.counts=Object.assign({},s.team.counts);
    const left=s.players.slice();
    for(const p of G.players){let k=left.findIndex(q=>q.role===p.role);if(k<0)k=left.length?0:-1;if(k<0)continue;const q=left.splice(k,1)[0];
      p.hp=q.hp;p.maxHp=q.maxHp;p.ghost=q.ghost;p.weapons=q.weapons.map(w=>makeWeapon(w.type,w.mod,w.tier));p.eq={m:((q.eq&&q.eq.m)||[]).map(i=>p.weapons[i]).filter(Boolean),r:((q.eq&&q.eq.r)||[]).map(i=>p.weapons[i]).filter(Boolean)};p.am=q.am|0;p.ar=q.ar|0;fixLoadout(p,!q.eq);p.parts=(q.parts||[]).map(t=>({type:t}));p.peq=(q.peq||[]).map(i=>p.parts[i]).filter(Boolean);if(q.st)p.st=Object.assign({dealt:0,taken:0,kills:0},q.st)}
    if(G.players.every(p=>p.ghost))for(const p of G.players){p.ghost=false;p.hp=2}
  }else for(let i=0;i<legacy();i++)applyPower(pick(POWKEYS.filter(k=>k!=='vital')),0,true);
  genDungeon(G.dungeon);mode='play';
  enterRoom(G.roomIdx,s?s.cleared:false,s?s.pend:false,s?s.wp:null);
}
function spawnEnemies(R){
  const n=G.players.length;let list=R.enc.slice();
  if(n>2){const extra=Math.round(list.length*.4*(n-2));for(let i=0;i<extra;i++){const s=list[1+(i%Math.max(1,list.length-1))]||list[0];if(s.kind!=='boss')list.push(Object.assign({},s,{seed:(s.seed||1)+i*77}))}}
  if(n===1&&list.length>2&&R.type==='combat')list=list.slice(0,-1);
  for(const s of list){
    let x,y,tries=0;do{x=(s.kind==='boss'?17:12+Math.random()*9)*T+T/2;y=(s.kind==='boss'?5.5:1+Math.random()*10)*T;tries++}while(tries<30&&(hAt(x,y)>=9||hazDmg(x,y)||hzAt(x,y)));
    G.enemies.push(mkEnemy(s,x,y));
  }
}
function enterRoom(i,cleared,pend,wp){
  const R=G.room=G.rooms[i];G.roomIdx=i;G.portals=[];G.enemies=[];G.shots=[];G.swings=[];G.fx=[];G.beams=[];G.pickups=[];G.gather=0;R.temps=[];
  G.players.forEach((p,k)=>{p.x=1.4*T+(k>1?T*.9:0);p.y=(4.9+(k%2)*1.2)*T+T/2;p.gh=0;p.air=0;p.kx=p.ky=0;p.dash=0});
  if(cleared){R.cleared=true;R.wgiven=true;if(pend)spawnRewards();for(const k of wp||[])if(k.owner<G.players.length)G.pickups.push({kind:'wpn',wp:makeWeapon(k.type,k.mod,k.tier),owner:k.owner,x:(9+k.owner*2)*T+T/2,y:8*T+T/2})}
  else if(!R.cleared){if(R.encSeed!=null&&!R.enc.length)R.enc=genEncounter(mulberry(R.encSeed),R.encD,R.encI,R.type);spawnEnemies(R)}
  G.banner={t:2.6,txt:R.name,sub:`Dungeon ${G.dungeon}  ·  Room ${i+1} of ${G.rooms.length}`};
}
function addPlayer(dev,role){
  const p=mkPlayer(dev,role,G.players.length),a=G.players[0];p.x=a.x+20;p.y=a.y+20;p.gh=hAt(p.x,p.y);p.inv=2;
  p.maxHp=a.maxHp;p.hp=p.maxHp;G.players.push(p);toast(`Player ${p.i+1} joined as the ${roleOf(role).n}. Press Options to see their equipment.`);
}
function saveRun(manual){
  const data={seed:G.seed,dungeon:G.dungeon,roomIdx:G.roomIdx,bonus:G.bonus,team:G.team,kills:G.kills,time:G.time,cleared:G.room.cleared,
    pend:G.pickups.some(k=>k.kind==='pow'),room:G.room.name,wp:G.pickups.filter(k=>k.kind==='wpn').map(k=>({owner:k.owner,type:k.wp.type,mod:k.wp.mod,tier:k.wp.tier})),
    players:G.players.map(p=>({role:p.role,hp:p.hp,maxHp:p.maxHp,ghost:p.ghost,weapons:p.weapons.map(w=>({type:w.type,mod:w.mod,tier:w.tier})),eq:{m:p.eq.m.map(w=>p.weapons.indexOf(w)),r:p.eq.r.map(w=>p.weapons.indexOf(w))},am:p.am,ar:p.ar,parts:p.parts.map(a=>a.type),peq:p.peq.map(a=>p.parts.indexOf(a)),st:p.st}))};
  const ok=storeJ('lastspark_save',data);if(ok)saveData=data;
  if(manual){toast(ok?'Run saved':'Could not save in this browser');snd(520,.12,'triangle',.06)}
}
function gameOver(){mode='over';meta.best=Math.max(meta.best,G.dungeon);storeJ('lastspark_meta',meta);storeJ('lastspark_save',null);saveData=null;snd(180,.6,'sawtooth',.06,-120)}
function toLobby(){mode='lobby';LS.join={};lobby.slots=[];lobby.resume=false;saveData=loadJ('lastspark_save',null)}

/* ---------------- rewards ---------------- */
function spawnRewards(){
  const R=G.room,keys=POWKEYS.slice();
  const anyGhost=G.players.some(p=>p.ghost);
  const a=anyGhost&&Math.random()<.6?'vital':keys[Math.random()*keys.length|0];keys.splice(keys.indexOf(a),1);const b=pick(keys);
  [[10,a],[13,b]].forEach(([c,key])=>{R.hz[idx(c,6)]=null;G.pickups.push({kind:'pow',key,tier:rollTier(),x:c*T+T/2,y:6*T+T/2})});
  if(R.type!=='entry'&&(R.type==='boss'||Math.random()<.45)){R.hz[idx(11,6)]=null;G.pickups.push({kind:'part',type:pick(PARTKEYS),owner:-1,x:11*T+T/2,y:6*T+T/2,vx:0,vy:0,thr:0})}
  if(R.wdrop&&!R.wgiven){R.wgiven=true;G.players.forEach((p,i)=>{const c=9+i*2;R.hz[idx(c,8)]=null;G.pickups.push({kind:'wpn',wp:rollWeapon(p.weapons),owner:i,x:c*T+T/2,y:8*T+T/2})})}
}
function clearRoom(){
  const R=G.room;R.cleared=true;G.bonus++;G.shots=G.shots.filter(s=>s.friendly);R.temps=[];
  if(R.type==='boss'){
    for(const p of G.players){p.hp=p.maxHp;if(p.ghost){p.ghost=false;fxText(p.x,p.y-30,'AWAKE!','#ff9db0')}}
    meta.cleared++;meta.best=Math.max(meta.best,G.dungeon);storeJ('lastspark_meta',meta);
    toast(`Dungeon ${G.dungeon} cleared! Everyone healed. Walk through the door together.`);snd(523,.5,'triangle',.07,520);
  }else{toast('Room clear! Step on a reward to read it. Options opens your equipment.');snd(440,.25,'triangle',.06,220)}
  spawnRewards();
}
function nextRoom(){
  let i=G.roomIdx+1;
  if(i>=G.rooms.length){G.dungeon++;genDungeon(G.dungeon);i=0}
  enterRoom(i,false);saveRun(false);
}
function takePickup(p,k){
  if(k.kind==='part'){const a={type:k.type},eq=addPart(p,a);fxText(k.x,k.y-24,PARTS[k.type].n+(eq?'':' (backpack)'),PARTS[k.type].c);fxBurst(k.x,k.y,PARTS[k.type].c,14);G.pickups.splice(G.pickups.indexOf(k),1);snd(760,.15,'triangle',.07,300);return}
  if(k.kind==='pow'){applyPower(k.key,k.tier);fxText(k.x,k.y-24,POW[k.key].n+' '+ROM[k.tier],POW[k.key].c);fxBurst(k.x,k.y,POW[k.key].c,14);G.pickups=G.pickups.filter(q=>q.kind!=='pow')}
  else{const eqd=addWeapon(p,k.wp);fxText(k.x,k.y-24,k.wp.name+(eqd?'':' (backpack)'),PCOL[p.i]);fxBurst(k.x,k.y,PCOL[p.i],14);G.pickups.splice(G.pickups.indexOf(k),1);snd(700,.15,'triangle',.07,300)}
}

/* ---------------- players ---------------- */
function hurt(p,d,sx,sy){
  if(p.ghost||p.inv>0||p.dash>0||p.ball>0)return false;
  d=Math.max(1,Math.round(d-Math.floor(G.team.ward+1e-6)));p.hp-=d;p.st.taken+=d;p.hurtT=.3;p.inv=.9+G.team.aegis;
  G.shake=Math.max(G.shake,.6);G.freeze=.06;G.hurtFlash=.5;G.fx.push({k:'t',num:1,x:p.x,y:p.y-30,txt:'-'+d,col:'#ff4d5e',sz:24,t:1});fxBurst(p.x,p.y,'#ff5a5a',8);snd(160,.15,'sawtooth',.07,-60);
  if(sx!=null){const a=Math.atan2(p.y-sy,p.x-sx);p.kx=Math.cos(a)*300;p.ky=Math.sin(a)*300}
  if(p.hp<=0){p.hp=0;p.ghost=true;p.deadT=.8;p.killedBy=HSRC||'something unseen';fxText(p.x,p.y-44,'GHOST','#bcd');toast(`P${p.i+1} (${roleOf(p.role).n}) was defeated by ${p.killedBy}. A Vital Core or clearing the dungeon brings them back.`);if(G.players.every(q=>q.ghost))gameOver()}
  return true;
}
function castChain(p,w){
  let cur={x:p.x,y:p.y},n=0;const hit=new Set();
  while(n<w.jumps){let best=null,bd=n?165:w.range;
    for(const e of G.enemies){if(hit.has(e)||e.hp<=0)continue;const d=Math.hypot(e.x-cur.x,e.y-cur.y);if(d>bd)continue;
      if(!n){let da=Math.atan2(e.y-p.y,e.x-p.x)-p.face;da=Math.atan2(Math.sin(da),Math.cos(da));if(Math.abs(da)>.9)continue}
      bd=d;best=e}
    if(!best)break;G.beams.push({x1:cur.x,y1:cur.y,x2:best.x,y2:best.y,t:.18,T:.18,h:0,rgb:'255,236,120',zig:1});hit.add(best);
    hitEnemy(best,w.dmg*(1+G.team.might),cur.x,cur.y,60,w);cur={x:best.x,y:best.y};n++}
  if(!n)G.beams.push({x1:p.x,y1:p.y,x2:p.x+Math.cos(p.face)*46,y2:p.y+Math.sin(p.face)*46,t:.08,T:.08,h:0,rgb:'255,236,120',zig:1});
  return n>0;
}
function fireWeapon(p,w){
  w.t=w.cd/(1+G.team.coil);p.atkT=.28;p.atkAnim=animOf(w);const mg=1+G.team.might,col=PCOL[p.i];
  if(w.fire){w.fire(p,w);return}
  if(w.kind==='shot'||w.kind==='boom'){
    const n=w.count,sp=w.spread||.16,bm=w.kind==='boom',spd=bm?540:(w.speed||640);
    for(let i=0;i<n;i++){const a=p.face+(n>1?(i-(n-1)/2)*sp:0)+(w.wobble?rand(-w.wobble,w.wobble):0);
      G.shots.push({x:p.x+Math.cos(a)*16,y:p.y+Math.sin(a)*16,vx:Math.cos(a)*spd,vy:Math.sin(a)*spd,dmg:w.dmg*mg,friendly:true,pierce:w.pierce,hit:new Set(),r:w.big?8:5,life:bm?2.5:(w.life||1.1),col,w,homing:w.homing,big:w.big,boom:bm,owner:p,t:0,look:w.look,split:w.split,kb:w.kb>110?w.kb:90,bounce:w.bounce||0})}
    snd(bm?500:880,.06,'square',.03,-300);return;
  }
  if(w.kind==='bomb'){const tx=clamp(p.x+Math.cos(p.face)*210,24,RW-24),ty=clamp(p.y+Math.sin(p.face)*210,24,RH-24);
    G.shots.push({bomb:true,friendly:true,x:p.x,y:p.y,x0:p.x,y0:p.y,tx,ty,t:0,dur:.5,dmg:w.dmg*mg,rad:w.rad*(1+G.team.rune),life:1,col,w,hit:new Set(),vx:0,vy:0,r:0});snd(260,.1,'sine',.04,200);return}
  if(w.kind==='chain'){if(castChain(p,w))snd(1500,.1,'sawtooth',.04,-800);else w.t=.15;return}
  const dur=w.kind==='thrust'?.2:w.kind==='ring'?(w.dur||.34):clamp(w.cd*.5,.12,.26);
  w.flip=-w.flip;G.swings.push({p,w,t:0,dur,a0:p.face,dir:w.flip,hit:new Set(),pa:null});
  snd(w.type==='maul'?140:300,.07,'triangle',.035,-80);
}
function swingGeom(s,frac){
  const w=s.w,reach=w.reach*(1+G.team.rune);
  if(w.kind==='thrust')return {a:s.a0,r0:12,r1:12+reach*Math.sin(frac*Math.PI)};
  if(w.kind==='ring')return {a:s.a0+TAU*frac*s.dir,r0:18,r1:reach};
  return {a:s.a0+(frac-.5)*w.arc*s.dir,r0:14,r1:reach};
}
function hitEnemy(e,d,sx,sy,kb,w){
  if(e.hp<=0)return;
  {const K=KINDS[e.kind];if(K&&K.shield&&sx!=null){let da=Math.atan2(sy-e.y,sx-e.x)-e.face;da=Math.atan2(Math.sin(da),Math.cos(da));if(Math.abs(da)<1.05){e.flash=.05;if(!e.blockT||G.time-e.blockT>.25){e.blockT=G.time;fxText(e.x,e.y-e.r-12,'BLOCK','#e8ecf5');snd(900,.05,'square',.03,-400)}return}}}if(e.corrode>0)d*=1.25;{const who=hitOwner(w,sx,sy);if(who)e.lastBy=who.i;const ow=G.players[e.lastBy];if(ow&&ow.st)ow.st.dealt+=Math.min(d,Math.max(0,e.hp))}
  e.hp-=d;e.flash=.12;dmgNum(e.x,e.y-e.r-10,d,numCol(w),w?clamp(14+d*4,15,32):13);if(w&&w.els&&w.els.length)partHits(e,d,w);
  if(!e.boss&&sx!=null&&kb){const a=Math.atan2(e.y-sy,e.x-sx);e.kx=Math.cos(a)*kb;e.ky=Math.sin(a)*kb}
  if(w&&w.mod==='Burning')e.burn=3;if(w&&w.mod==='Frost')e.slow=2.4;if(w&&w.poison)e.poison=Math.max(e.poison||0,3);if(w&&w.frost)e.slow=2.4;
  if(w&&w.mod==='Stunning'&&!e.boss&&e.state==='move'&&Math.random()<.35){e.state='rest';e.t=.6;fxText(e.x,e.y-e.r-24,'STUN','#ffe066')}
  snd(220,.04,'square',.03);
  if(e.hp<=0){G.kills++;{const ow=G.players[e.lastBy];if(ow&&ow.st)ow.st.kills++}if(e.element&&PARTS[e.element]&&Math.random()<.3){G.pickups.push({kind:'part',type:e.element,owner:-1,x:e.x,y:e.y,vx:0,vy:0,thr:0});fxText(e.x,e.y-30,PARTS[e.element].n+'!',PARTS[e.element].c)}{const KD=KINDS[e.kind];if(KD&&KD.onDeath)KD.onDeath(e)}fxBurst(e.x,e.y,e.light,e.boss?46:18,e.boss?280:170);fxBurst(e.x,e.y,'#8c95a8',e.boss?20:8,120);G.fx.push({k:'ring',x:e.x,y:e.y,r:e.r*2.4,t:.35,col:e.light});
    G.shake=Math.max(G.shake,e.boss?1:.3);G.freeze=e.boss?.12:.035;snd(e.boss?90:130,e.boss?.5:.2,'sawtooth',.07,-50)}
}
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
function yButton(p,I,dt,tb){
  if(I[tb||'Y']){p.yHold+=dt;if(p.yHold>=.8&&!p.yDone){p.yDone=true;dropWeapon(p,curW(p),true)}}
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
  if(p.ball>0){const im=S('sheet_armadillo_ball');if(im){const k=roleRank(p);sprF(im,(p.walk/1.6|0)%4,0,x,y-9*s,50*s,k?`hue-rotate(${HUES[k]}deg)`:null);return}
    ctx.save();ctx.translate(x,y-8*s);ctx.rotate(p.walk*.6);ctx.fillStyle='#8a7a68';ctx.beginPath();ctx.arc(0,0,13*s,0,TAU);ctx.fill();ctx.strokeStyle='#5b5046';ctx.lineWidth=2*s;for(let k=-1;k<=1;k++){ctx.beginPath();ctx.arc(0,0,13*s,-1.2+k*.9,-.6+k*.9);ctx.lineTo(0,0);ctx.stroke()}ctx.restore();return}
  if(heroSheet('armadillo',p,x,y-10*s,52*s))return;
  if(S('armadillo')){spr('armadillo',x,y-9*s,48*s,{flip:Math.cos(p.face)<-.2});return}
  const wk=Math.sin(p.walk||0)*2;ctx.save();ctx.translate(x,y);ctx.scale(s,s);ctx.fillStyle='#6b5a49';ctx.fillRect(-7,4,4,5+wk*.3);ctx.fillRect(3,4,4,5-wk*.3);
  ctx.fillStyle='#a8957d';ctx.beginPath();ctx.ellipse(0,-8,13,12,0,0,TAU);ctx.fill();ctx.strokeStyle='#6d6153';ctx.lineWidth=2;for(let k=-1;k<=1;k++){ctx.beginPath();ctx.moveTo(k*6,-19);ctx.lineTo(k*6,3);ctx.stroke()}
  ctx.fillStyle='#d9b98f';ctx.beginPath();ctx.ellipse(Math.cos(p.face)*9,-6+Math.sin(p.face)*5,6,5,0,0,TAU);ctx.fill();ctx.restore();
}
function updPlayer(p,dt){
  const d=devs[p.dev],I=d?d.cur:BLANK,P=k=>pressed(d,k);
  if(P('START')){mode='pause';LS.pz={tab:0,cur:0,pi:p.i,conf:false,foc:'bag',bi:0,si:0,pick:null};snd(400,.06);return}
  if(P('SEL'))G.map=!G.map;
  p.inv-=dt;p.abil-=dt;p.atkT=(p.atkT||0)-dt;if(p.hurtT>0)p.hurtT-=dt;if(p.deadT>0)p.deadT-=dt;p.moving=!!(I.mx||I.my);
  if(I.ax||I.ay)p.face=Math.atan2(I.ay,I.ax);else if(I.mx||I.my)p.face=Math.atan2(I.my,I.mx);
  if(p.burn>0){p.burn-=dt;p.burnT-=dt;if(p.burnT<=0){p.burnT=1;if(p.hp>1&&!p.ghost&&!(p.ball>0)){p.hp--;p.st.taken++;fxText(p.x,p.y-26,'-1','#ff9a2e',20)}}}
  const M=mapOf(p);if(p.ball>0){p.ball-=dt;if(p.ball<=0){p.ball=.001;endRoll(p)}}
  const sp=178*(1+G.team.boots)*(p.air<=0&&onAcid(p)?.7:1)*(p.ball>0?1.7:1);let vx=I.mx*sp,vy=I.my*sp;
  if(p.dash>0){p.dash-=dt;vx=Math.cos(p.dashA)*660;vy=Math.sin(p.dashA)*660;if(Math.random()<.6)G.fx.push({k:'p',x:p.x,y:p.y,vx:0,vy:0,t:.25,col:PCOL[p.i]})}
  vx+=p.kx;vy+=p.ky;const dec=Math.pow(.001,dt);p.kx*=dec;p.ky*=dec;
  if(p.air<=0){const hz=hzAt(p.x,p.y);if(hz&&hz.t==='stream'){vx+=hz.dx*115;vy+=hz.dy*115}}
  const ox=p.x,oy=p.y,lg=moveEnt(p,vx*dt,vy*dt);if(lg&&d&&d.touch&&tset(d.id).autojump!==false&&p.air<=0&&(I.mx||I.my)&&!(p.ball>0)){p.air=JUMP;p.jumpBase=p.gh;snd(500,.08,'sine',.04,300)}
  {const ha=HERO_ART[p.role]||HERO_ART.adv,dd=Math.hypot(p.x-ox,p.y-oy);if(I.mx||I.my||p.ball>0)p.walk+=walkGain(S('sheet_'+ha[0]),ha[1],Math.max(dd,(I.mx||I.my)?sp*dt*.25:0))}
  if(p.air>0){p.air-=dt;if(p.air<=0){p.air=0;p.gh=hAt(p.x,p.y);fxBurst(p.x,p.y+8,'#9aa6ba',4,45)}}
  else if(P(M.jump)){p.air=JUMP;p.jumpBase=p.gh;snd(500,.08,'sine',.04,300)}
  if(p.ghost)return;
  if(p.air<=0&&p.dash<=0){const hd=hazDmg(p.x,p.y);if(hd){HSRC=hazName(p.x,p.y);hurt(p,hd);HSRC=null}}
  cycleWeapons(p,P);for(const w of p.weapons)w.t-=dt;
  {const both=(!Object.values(M).includes('A')&&I.A)||(meta.rsfire&&(I.ax||I.ay)),wm=p.eq.m[p.am],wr=p.eq.r[p.ar];
   if(!(p.ball>0)){if((I[M.melee]||both)&&wm&&wm.t<=0){p.last='m';fireWeapon(p,wm)}if((I[M.ranged]||both)&&wr&&wr.t<=0){p.last='r';fireRanged(p,wr)}}}
  if(p.role==='dillo'&&P(M.ability)&&p.ball>0)endRoll(p);
  else if(P(M.ability)&&p.abil<=0){
    const cdm=1/(1+G.team.focus);if(p.role!=='adv'&&p.role!=='dillo'){p.atkT=.28;p.atkAnim='cast'}
    if(p.role==='dillo'){p.ball=2.5;p.abil=0;p.abilMax=2.5;p.atkT=0;snd(180,.15,'triangle',.06,-60);fxBurst(p.x,p.y,'#c9a77a',10,110)}
    else if(p.role==='adv'){p.dash=.17;p.dashA=(I.mx||I.my)?Math.atan2(I.my,I.mx):p.face;p.abil=2.2*cdm;p.abilMax=p.abil;snd(600,.12,'sine',.05,500)}
    else if(p.role==='portal'){placePortal(p);p.abil=.7*cdm;p.abilMax=p.abil}
    else if(p.role==='cactus'){spineBurst(p);p.abil=3.2*cdm;p.abilMax=p.abil}
    else{const L=580,x2=p.x+Math.cos(p.face)*L,y2=p.y+Math.sin(p.face)*L;
      for(const e of G.enemies)if(segDist(e.x,e.y,p.x,p.y,x2,y2)<e.r+10)hitEnemy(e,2*(1+G.team.might),p.x,p.y,160);
      G.beams.push({x1:p.x,y1:p.y,x2,y2,t:.22,T:.22,h:p.gh,rgb:'120,220,255'});G.shake=Math.max(G.shake,.25);p.abil=4.2*cdm;p.abilMax=p.abil;snd(1200,.25,'sawtooth',.05,-900)}
  }
  yButton(p,I,dt,M.take);
}
function updSwings(dt){
  for(const s of G.swings){
    const p=s.p;s.t+=dt;const f1=Math.min(1,s.t/s.dur),f0=s.pf||0;s.pf=f1;
    if(p.ghost){s.t=s.dur;continue}
    for(let k=1;k<=3;k++){
      const g=swingGeom(s,f0+(f1-f0)*k/3),ca=Math.cos(g.a),sa=Math.sin(g.a);
      const x1=p.x+ca*g.r0,y1=p.y+sa*g.r0,x2=p.x+ca*g.r1,y2=p.y+sa*g.r1;
      for(const e of G.enemies){if(s.hit.has(e)||e.hp<=0)continue;
        if(segDist(e.x,e.y,x1,y1,x2,y2)<e.r+s.w.w){s.hit.add(e);hitEnemy(e,s.w.dmg*(1+G.team.might),p.x,p.y,s.w.kb,s.w)}}
    }
  }
  G.swings=G.swings.filter(s=>s.t<s.dur);
}
function updShots(dt){
  for(const s of G.shots){
    if(s.upd){s.upd(s,dt);if(s.life<=0||s.custom)continue}
    if(s.bomb){s.t+=dt;if(s.t>=s.dur){s.life=0;for(const e of G.enemies)if(Math.hypot(e.x-s.tx,e.y-s.ty)<s.rad+e.r)hitEnemy(e,s.dmg,s.tx,s.ty,220,s.w);
      G.fx.push({k:'ring',x:s.tx,y:s.ty,r:s.rad,t:.35,col:'#ffb347'});fxBurst(s.tx,s.ty,'#ffb347',16,220);G.shake=Math.max(G.shake,.4);snd(80,.3,'sawtooth',.07)}continue}
    if(s.homing){let b=null,bd=280;for(const e of G.enemies){const d=Math.hypot(e.x-s.x,e.y-s.y);if(d<bd&&!s.hit.has(e)){bd=d;b=e}}
      if(b){const sp=Math.hypot(s.vx,s.vy),a=Math.atan2(s.vy,s.vx);let da=Math.atan2(b.y-s.y,b.x-s.x)-a;da=Math.atan2(Math.sin(da),Math.cos(da));const na=a+clamp(da,-7*dt,7*dt);s.vx=Math.cos(na)*sp;s.vy=Math.sin(na)*sp}}
    if(s.boom){s.t+=dt;if(!s.back&&s.t>.36){s.back=true;s.hit=new Set()}
      if(s.back){const o=s.owner,a=Math.atan2(o.y-s.y,o.x-s.x);s.vx=Math.cos(a)*600;s.vy=Math.sin(a)*600;if(Math.hypot(o.x-s.x,o.y-s.y)<22)s.life=0}}
    s.x+=s.vx*dt;s.y+=s.vy*dt;s.life-=dt;
    if(s.boom){s.x=clamp(s.x,4,RW-4);s.y=clamp(s.y,4,RH-4)}
    else if(s.x<0||s.y<0||s.x>RW||s.y>RH||hAt(s.x,s.y)>=9){
      if(s.bounce>0){s.bounce--;s.hit=new Set();const px=s.x-s.vx*dt,py=s.y-s.vy*dt,xb=s.x<0||s.x>RW||hAt(s.x,py)>=9,yb=s.y<0||s.y>RH||hAt(px,s.y)>=9;if(xb)s.vx=-s.vx;if(yb)s.vy=-s.vy;if(!xb&&!yb){s.vx=-s.vx;s.vy=-s.vy}s.x=px;s.y=py;snd(900,.04,'square',.02);fxBurst(s.x,s.y,'#e6edf7',4,80)}
      else{s.life=0;fxBurst(clamp(s.x,0,RW),clamp(s.y,0,RH),s.col,3,60);continue}}
    if(s.friendly){for(const e of G.enemies){if(s.hit.has(e)||e.hp<=0)continue;if(Math.hypot(e.x-s.x,e.y-s.y)<e.r+s.r){s.hit.add(e);hitEnemy(e,s.dmg,s.x-s.vx,s.y-s.vy,s.kb||90,s.w);if(s.split&&!s.child)splitPrism(s,e);if(!s.pierce&&!s.boom){s.life=0;break}}}}
    else for(const p of G.players)if(!p.ghost&&Math.hypot(p.x-s.x,p.y-s.y)<p.r+s.r){HSRC=s.src||'a stray bolt';const hh=hurt(p,s.dmg,s.x-s.vx,s.y-s.vy);HSRC=null;if(hh&&s.el)elHit(s.el,p);if(p.inv>0)s.life=0;break}
  }
  for(const s of G.shots)if(s.life<=0&&!s.done){s.done=1;const x=clamp(s.x,1,RW-1),y=clamp(s.y,1,RH-1);if(s.explode)blast(x,y,s.explode.r,s.explode.dmg,s.w,s.explode.fire);if(!s.friendly&&s.el==='acid'&&!s.mine)acidAt(x,y,0)}
  G.shots=G.shots.filter(s=>s.life>0);
}

/* ---------------- enemies ---------------- */
function mkEnemy(s,x,y){
  const rng=mulberry(s.seed||1),dmgB=G.dungeon>=3?1+((G.dungeon-3)>>1):0;
  let e;
  if(s.kind==='boss'){
    s.pattern=s.pattern||'plus';e={kind:'boss',boss:true,float:true,name:s.name||((s.kiln?'Kiln':PATNAME[s.pattern]||'Siege')+' Guardian'),hp:16+G.dungeon*5+G.bonus*2+(G.players.length-1)*8,spd:s.kiln?70:40,r:30,contact:1,atk:['mortar'].concat(s.extra?[s.extra]:[]),light:s.kiln?'#ff7a1a':'#ff2d55',pattern:s.pattern,trail:s.kiln,kiln:s.kiln};
  }else if(s.kind==='hybrid'){
    e={kind:'hybrid',name:s.name,hp:s.hp+G.bonus,spd:s.spd,r:16,contact:s.contact,atk:s.atk.slice(),light:s.light,trail:s.trail};
  }else{const k=KINDS[s.kind];e={kind:s.kind,name:k.n,hp:k.hp+G.bonus,spd:k.spd,r:k.r,contact:k.contact,atk:k.atk.slice(),light:k.light}}
  e.trait=s.trait||null;e.cdm=1;
  e.element=s.element&&ENEL[s.element]?s.element:null;if(e.element&&!(e.boss&&e.kiln))e.name=ENEL[e.element].n+' '+e.name;
  if(e.trait==='Armored')e.hp=Math.ceil(e.hp*1.5);if(e.trait==='Swift')e.spd*=1.3;if(e.trait==='Relentless')e.cdm=.7;
  Object.assign(e,{x,y,maxHp:e.hp,gh:0,air:0,jumpBase:0,state:'rest',t:.9+Math.random()*.5,cds:{},kx:0,ky:0,flash:0,face:Math.PI,dmgB,hop:0,burn:0,burnT:0,slow:0,hes:rand(1,4),trailT:0,hzcd:0,alpha:1,
    look:{hue:rng()*360|0,sides:5+(rng()*4|0),legs:2+(rng()*3|0)*2,panels:[rng()*TAU,rng()*TAU,rng()*TAU],bolts:3+(rng()*4|0),rot:rng()*TAU,eye:rng()<.5?1:2,ant:rng()<.5}});
  for(const a of e.atk)e.cds[a]=rand(.5,2);if(e.boss){e.t=1.8;e.cds.mortar=.3}
  e.gh=hAt(x,y);return e;
}
function patternTiles(pat,c,r,dx,dy){
  const o=[];
  if(pat==='plus')o.push([0,0],[1,0],[-1,0],[0,1],[0,-1]);
  else if(pat==='line'){const hz=Math.abs(dx)>=Math.abs(dy);for(let k=-2;k<=2;k++)o.push(hz?[k,0]:[0,k])}
  else if(pat==='square'){for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)o.push([a,b])}
  else for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)if(a||b)o.push([a,b]);
  return o.map(([a,b])=>({c:c+a,r:r+b})).filter(t=>t.c>=0&&t.c<COLS&&t.r>=0&&t.r<ROWS);
}
function startAttack(e,a,tg){
  e.state='wind';e.cur=a;e.t=ATK[a].wind*e.cdm;e.cds[a]=ATK[a].cd*e.cdm;
  if(ATK[a].start)ATK[a].start(e,tg);
  if(a==='charge')e.aim=Math.atan2(tg.y-e.y,tg.x-e.x);
  if(a==='pulse'){e.pr=(e.kind==='surge'?95:110)*areaOf(e)}
  if(a==='blink'){const cx=clamp(tg.x,150,RW-150),cy=clamp(tg.y,140,RH-140),a0=rand(0,TAU),ord=[0,1,2].sort(()=>Math.random()-.5);
    if(e.lastCorner!=null&&ord[2]===e.lastCorner)ord.reverse();e.lastCorner=ord[2];
    e.blink={cx,cy,pts:ord.map(k=>({x:cx+Math.cos(a0+k*TAU/3)*125,y:cy+Math.sin(a0+k*TAU/3)*125})),i:0};e.t=.01}
  if(a==='mortar'){
    const live=G.players.filter(p=>!p.ghost),tgs=[tg];if(G.dungeon>=2&&live.length>1)tgs.push(pick(live.filter(p=>p!==tg)));
    const wind={plus:1.1,line:.8,square:1.45,ring:1.1}[e.pattern]*e.cdm;e.t=wind;e.windMax=wind;e.marks=[];e.lobs=[];
    for(const p of tgs){const c=p.x/T|0,r=p.y/T|0;e.marks.push(...patternTiles(e.pattern,c,r,p.x-e.x,p.y-e.y));e.lobs.push({x:c*T+T/2,y:r*T+T/2})}
    if(e.element==='fire'){const add=[];for(const m of e.marks)for(const [dc,dr] of [[1,0],[-1,0],[0,1],[0,-1]]){const c=m.c+dc,r=m.r+dr;if(c>=0&&r>=0&&c<COLS&&r<ROWS&&!e.marks.some(q=>q.c===c&&q.r===r)&&!add.some(q=>q.c===c&&q.r===r))add.push({c,r})}e.marks.push(...add)}
  }
}
function updEnemy(e,dt){
  e.flash-=dt;e.hop-=dt;e.hes-=dt;e.hzcd-=dt;
  for(const a in e.cds)e.cds[a]-=dt;
  e.slow-=dt;if(e.corrode>0)e.corrode-=dt;if(e.burn>0){e.burn-=dt;e.burnT-=dt;if(e.burnT<=0){e.burnT=.5;hitEnemy(e,.4);if(e.hp<=0)return}}
  if(e.poison>0){e.poison-=dt;e.poisonT-=dt;if(e.poisonT<=0){e.poisonT=.5;hitEnemy(e,.3);if(e.hp<=0)return}}
  const sl=e.slow>0?(e.boss?.8:.55):1;
  if(e.air>0){e.air-=dt;if(e.air<=0){e.air=0;e.gh=hAt(e.x,e.y)}}
  let tg=null,td=1e9;for(const p of G.players){if(p.ghost)continue;const d=Math.hypot(p.x-e.x,p.y-e.y);if(d<td){td=d;tg=p}}
  let vx=e.kx,vy=e.ky;const dec=Math.pow(.002,dt);e.kx*=dec;e.ky*=dec;
  const dmg=n=>n+e.dmgB;
  if(e.state==='rest'||e.state==='hes'){e.t-=dt;if(e.t<=0)e.state='move'}
  else if(e.state==='move'&&tg){
    {const want=Math.atan2(tg.y-e.y,tg.x-e.x),K=KINDS[e.kind];if(K&&K.turn){let da=want-e.face;da=Math.atan2(Math.sin(da),Math.cos(da));e.face+=clamp(da,-K.turn*dt,K.turn*dt)}else e.face=want}
    // the last uncorrupted Guardian: sometimes they almost remember it
    if(tg.role==='grd'&&e.hes<=0&&!e.boss){e.hes=rand(5,9);if(Math.random()<.3){e.state='hes';e.t=.9}}
    let done=false;
    for(const a of e.atk){if(e.cds[a]<=0&&td<ATK[a].range){startAttack(e,a,tg);done=true;break}}
    if(!done&&e.spd>0){
      let dir=1,ang=e.face;
      if((e.atk.includes('shot')||e.atk.includes('snipe'))&&!e.boss){if(td<170)dir=-1;else if(td<260){ang+=Math.PI/2;}}
      if(e.boss){if(e.kiln){ang=Math.sin(G.time*.9+e.look.rot)>0?Math.PI/2:-Math.PI/2;if(td>420)ang=e.face}else if(td<190)dir=-1;else if(td<330)ang+=Math.PI/2*(Math.sin(G.time*.4)>0?1:-1)}
      if(dir===1&&ang===e.face&&!e.float&&!e.boss){const sa=steer(e,tg);if(sa!=null)ang=sa}
      vx+=Math.cos(ang)*e.spd*dir*sl;vy+=Math.sin(ang)*e.spd*dir*sl;
    }
  }
  else if(e.state==='wind'){
    e.t-=dt;
    if(e.cur==='blink'){
      if(e.t<=0){const b=e.blink;if(b.i<3){const q=b.pts[b.i++];fxBurst(e.x,e.y,e.light,6,80);e.x=clamp(q.x,20,RW-20);e.y=clamp(q.y,20,RH-20);if(hAt(e.x,e.y)>=9){e.x=b.cx;e.y=b.cy}e.gh=hAt(e.x,e.y);e.t=.48*e.cdm;snd(900,.05,'sine',.03,400)}
        else{for(const p of G.players)if(Math.hypot(p.x-b.cx,p.y-b.cy)<118*areaOf(e))hurtBy(e,p,dmg(2),b.cx,b.cy);G.fx.push({k:'ring',x:b.cx,y:b.cy,r:118*areaOf(e),t:.35,col:elColor(e)});if(e.element==='acid')acidAt(b.cx,b.cy,70);snd(110,.25,'sawtooth',.06);e.blink=null;e.state='rest';e.t=1.3}}
    }else if(e.t<=0){
      if(ATK[e.cur]&&ATK[e.cur].fire){const A=ATK[e.cur];A.fire(e,tg,dmg);if(e.state==='wind'){e.state='rest';e.t=A.recover||.6}}
      else if(e.cur==='charge'){e.state='act';e.t=.55}
      else if(e.cur==='pulse'){for(const p of G.players)if(Math.hypot(p.x-e.x,p.y-e.y)<e.pr+p.r*.5)hurtBy(e,p,dmg(4),e.x,e.y);G.fx.push({k:'ring',x:e.x,y:e.y,r:e.pr,t:.35,col:e.element?elColor(e):'#ffd23b'});if(e.element==='acid')acidAt(e.x,e.y,e.pr*.6);snd(90,.3,'sawtooth',.07);G.shake=Math.max(G.shake,.45);e.state='rest';e.t=.6}
      else if(e.cur==='shot'){if(tg){const a=Math.atan2(tg.y-e.y,tg.x-e.x);enemyShot(e,a,270,dmg(1))}e.state='rest';e.t=.4}
      else if(e.cur==='mortar'){for(const p of G.players){const c=p.x/T|0,r=p.y/T|0;if(e.marks.some(m=>m.c===c&&m.r===r))hurtBy(e,p,dmg(4))}
        if(e.element==='acid')for(const m of e.marks)acidAt(m.c*T+T/2,m.r*T+T/2,0);
        for(const m of e.marks)fxBurst(m.c*T+T/2,m.r*T+T/2,'#ff8a3d',4,90);snd(70,.35,'sawtooth',.08);G.shake=Math.max(G.shake,.55);e.marks=null;e.lobs=null;e.state='rest';e.t=.6}
    }
  }
  else if(e.state==='act'){ // ram charge along the dashed line
    e.t-=dt;const ox=e.x,oy=e.y,ledge=moveEnt(e,Math.cos(e.aim)*540*dt,Math.sin(e.aim)*540*dt);
    for(const p of G.players)if(!p.ghost&&Math.hypot(p.x-e.x,p.y-e.y)<e.r+p.r+2)hurtBy(e,p,dmg(2),e.x,e.y);
    if(e.element==='acid')acidAt(e.x,e.y,0);
    if(e.t<=0||ledge||Math.hypot(e.x-ox,e.y-oy)<1){e.state='rest';e.t=1.1}
  }
  if(!tg&&e.state==='move'){/* everyone is a ghost */}
  if(e.state!=='act'&&(vx||vy)){
    if(e.air<=0&&!e.float){const hz=hzAt(e.x,e.y);if(hz&&hz.t==='stream'){vx+=hz.dx*115;vy+=hz.dy*115}}
    const ex=e.x,ey=e.y,ledge=moveEnt(e,vx*dt,vy*dt);e.walk=(e.walk||0)+Math.hypot(e.x-ex,e.y-ey);
    if(ledge&&e.air<=0&&e.hop<=0&&e.state==='move'){e.air=JUMP;e.jumpBase=e.gh;e.hop=.9}
  }
  if(e.contact&&e.state!=='rest'&&e.state!=='hes')for(const p of G.players)if(!p.ghost&&Math.hypot(p.x-e.x,p.y-e.y)<e.r+p.r-2)hurtBy(e,p,dmg(e.contact),e.x,e.y);
  if(e.trail&&e.state==='move'){e.trailT-=dt;if(e.trailT<=0){e.trailT=.3;const c=e.x/T|0,r=e.y/T|0;if(!reserved(c,r)&&!G.room.temps.some(t=>t.c===c&&t.r===r))G.room.temps.push({c,r,g:2,ttl:3})}}
  if(!e.float&&e.air<=0&&e.hzcd<=0){const hd=hazDmg(e.x,e.y,e.trail);if(hd){e.hzcd=.8;hitEnemy(e,hd)}}
  e.alpha=e.kind==='invis'?(e.state==='rest'?1:e.state==='wind'?.75:.45):1;
}
function updEnemies(dt){
  for(const e of G.enemies)updEnemy(e,dt);
  for(let i=0;i<G.enemies.length;i++)for(let j=i+1;j<G.enemies.length;j++){const a=G.enemies[i],b=G.enemies[j],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1,m=a.r+b.r;
    if(d<m){const push=(m-d)/2,ux=dx/d,uy=dy/d;if(!a.boss&&a.state!=='act')moveEnt(a,-ux*push,-uy*push);if(!b.boss&&b.state!=='act')moveEnt(b,ux*push,uy*push)}}
  G.enemies=G.enemies.filter(e=>e.hp>0);
}

/* ---------------- main update ---------------- */
function updLobby(){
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
function update(dt){
  if(mode==='play'&&G&&G.freeze>0){G.freeze-=dt;return}
  readDevs();
  if(mode==='lobby'){if(netUI())return;return updLobby()}
  if(mode==='over'){if(anyPressed('Y')||anyPressed('START'))toLobby();return}
  if(mode==='pause'){updPause(dt);return}
  G.time+=dt;G.shake=Math.max(0,G.shake-dt*3.5);G.hurtFlash=Math.max(0,G.hurtFlash-dt*1.6);
  {const J=LS.join||(LS.join={});for(const id in devs){const d=devs[id];if(G.players.length>=4||G.players.some(p=>p.dev===id)){delete J[id];continue}const P=k=>pressed(d,k);
    if(!J[id]){if(P('A'))J[id]={r:0};continue}const nv=navEdge(d);if(nv.x)J[id].r=(J[id].r+nv.x+ROLEKEYS.length)%ROLEKEYS.length;
    if(P('B'))delete J[id];else if(P('A')){addPlayer(id,ROLEKEYS[J[id].r]);delete J[id]}}}
  for(const p of G.players){updPlayer(p,dt);if(mode!=='play')return}
  updEnemies(dt);updShots(dt);updSwings(dt);updPortals(dt);updPickups(dt);
  if(mode!=='play')return;
  const R=G.room;
  if(Math.random()<.35){const hot=[];R.hz.forEach((z,i)=>{if(z&&z.t==='hot')hot.push(i)});if(hot.length){const m=pick(hot);G.fx.push({k:'p',x:(m%COLS)*T+rand(8,40),y:(m/COLS|0)*T+rand(8,40),vx:rand(-8,8),vy:-rand(25,60),t:rand(.5,1),col:'#ffb347'})}}
  for(const t of R.temps)t.ttl-=dt;R.temps=R.temps.filter(t=>t.ttl>0);
  for(const f of G.fx){f.t-=dt;if(f.k==='p'){f.x+=f.vx*dt;f.y+=f.vy*dt}else if(f.k==='t')f.y-=28*dt}
  G.fx=G.fx.filter(f=>f.t>0);for(const b of G.beams)b.t-=dt;G.beams=G.beams.filter(b=>b.t>0);
  if(G.toast){G.toast.t-=dt;if(G.toast.t<=0)G.toast=null}
  if(G.banner){G.banner.t-=dt;if(G.banner.t<=0)G.banner=null}
  if(!R.cleared&&G.enemies.length===0)clearRoom();
  if(R.cleared){
    const all=G.players.every(p=>p.x>(COLS-2.6)*T&&p.y>4*T&&p.y<8*T);
    if(all){G.gather+=dt;if(G.gather>.35)nextRoom()}else G.gather=0;
  }
}

/* ============================================================
   DRAWING
   ============================================================ */
const THEMES=[
  {top:['#262d3a','#43516a','#6d82a3'],top2:['#232a36','#3f4c64','#677c9c'],face:['#000','#28313f','#3d4a60'],wall:'#343c4d',wall2:'#2a3140'},
  {top:['#22322b','#3b5a47','#63906d'],top2:['#1f2e27','#375442','#5d8967'],face:['#000','#203228','#33503f'],wall:'#31443a',wall2:'#27382f'},
  {top:['#33281e','#5d4530','#93704d'],top2:['#2f251c','#57402c','#8c6a48'],face:['#000','#32251a','#543f2b'],wall:'#4a3a2c',wall2:'#3b2e23'},
  {top:['#2b2538','#4c4166','#7b6da3'],top2:['#282234','#473d60','#74669c'],face:['#000','#292339','#43395b'],wall:'#3d3550',wall2:'#312a41'}];
const theme=()=>THEMES[(G.dungeon-1)%THEMES.length];
const TORCH=[3,9,15,21];
const lm=document.createElement('canvas');lm.width=320;lm.height=180;const lx=lm.getContext('2d');
function drawLight(){
  const R=G.room;lx.globalCompositeOperation='source-over';lx.clearRect(0,0,320,180);lx.fillStyle='rgba(3,5,12,.56)';lx.fillRect(0,24,320,156);
  lx.globalCompositeOperation='destination-out';
  const L=(x,y,r,a)=>{x/=4;y/=4;r/=4;const g=lx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,`rgba(0,0,0,${a})`);g.addColorStop(.55,`rgba(0,0,0,${a*.6})`);g.addColorStop(1,'rgba(0,0,0,0)');lx.fillStyle=g;lx.fillRect(x-r,y-r,r*2,r*2)};
  for(const c of TORCH)L(OX+c*T,OY-10,210+Math.sin(G.time*9+c)*14,.85);
  for(const p of G.players)L(OX+p.x,OY+p.y-10,p.ghost?130:270,1);
  for(const e of G.enemies){L(OX+e.x,OY+e.y,e.boss?230:120,.8);if(e.state==='wind'&&e.cur==='pulse')L(OX+e.x,OY+e.y,e.pr*1.5,.9);if(e.blink)L(OX+e.blink.cx,OY+e.blink.cy,190,.9);
    if(e.marks)for(const m of e.marks)L(OX+m.c*T+T/2,OY+m.r*T+T/2,70,.9)}
  for(const k of G.pickups)L(OX+k.x,OY+k.y,100,.85);
  for(const s of G.shots)L(OX+(s.bomb?s.tx:s.x),OY+(s.bomb?s.ty:s.y),70,.6);
  for(const b of G.beams)L(OX+(b.x1+b.x2)/2,OY+(b.y1+b.y2)/2,220,.8);
  for(const f of G.fx)if(f.k==='ring')L(OX+f.x,OY+f.y,f.r*2,.9);
  R.hz.forEach((z,i)=>{if(z&&(z.t==='hot'||(z.t==='vent'&&ventState(z.g))))L(OX+(i%COLS)*T+T/2,OY+(i/COLS|0)*T+T/2,z.t==='hot'?62+z.g*8:90,.6)});
  for(const t of R.temps)L(OX+t.c*T+T/2,OY+t.r*T+T/2,80,.6);
  if(R.cleared)L(OX+RW,OY+6*T,260,.95);
  lx.globalCompositeOperation='source-over';ctx.drawImage(lm,0,0,W,H);
}
function rr(x,y,w,h,r){ctx.beginPath();ctx.roundRect(x,y,w,h,r)}
function text(s,x,y,size,col,align='left',weight='600'){ctx.font=`${weight} ${size}px system-ui,sans-serif`;ctx.fillStyle=col;ctx.textAlign=align;ctx.fillText(s,x,y)}
function drawTile(c,r){
  const R=G.room,th=theme(),i=idx(c,r),h=R.h[i],x=OX+c*T,pil=h>=9,lift=pil?30:h*LIFT,y=OY+r*T-lift;
  if(lift>0){ctx.fillStyle=pil?'#2c3342':th.face[h];ctx.fillRect(x,y+T,T,lift);ctx.fillStyle='rgba(0,0,0,.25)';for(let k=12;k<T;k+=16)ctx.fillRect(x+k,y+T,1.5,lift)}
  const ti=S(pil?'tile_pillar':h?'tile_raised':'tile_floor');
  if(ti){ctx.imageSmoothingEnabled=false;ctx.drawImage(ti,x,y,T,T);if(!pil){ctx.globalAlpha=h===1?.58:h===2?.3:.42;ctx.fillStyle=th.top[h];ctx.fillRect(x,y,T,T);ctx.globalAlpha=1}}
  else{ctx.fillStyle=pil?'#7c869b':((c+r)&1?th.top[h]:th.top2[h]);ctx.fillRect(x,y,T,T)}
  if(pil){if(!ti){ctx.fillStyle='rgba(255,255,255,.12)';ctx.fillRect(x+6,y+6,T-12,T-12)}ctx.fillStyle='rgba(0,0,0,.25)';ctx.fillRect(x,y+T,T,3);return}
  // carved stone slabs: bevel, cracks and studs, different in every dungeon
  if(!ti){ctx.fillStyle='rgba(255,255,255,.055)';ctx.fillRect(x,y,T,1.5);ctx.fillRect(x,y,1.5,T);ctx.fillStyle='rgba(0,0,0,.2)';ctx.fillRect(x,y+T-1.5,T,1.5);ctx.fillRect(x+T-1.5,y,1.5,T);
  const hs=(Math.imul(c+1,73856093)^Math.imul(r+1,19349663)^G.seed^Math.imul(G.roomIdx+G.dungeon*16,83492791))>>>0;
  if(hs%5===0){ctx.strokeStyle='rgba(0,0,0,.28)';ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(x+6+hs%20,y+4);ctx.lineTo(x+14+(hs>>4)%18,y+20+(hs>>8)%8);ctx.lineTo(x+8+(hs>>12)%26,y+T-5);ctx.stroke()}
  else if(hs%7===0){ctx.fillStyle='rgba(255,255,255,.09)';for(const [a,b] of [[7,7],[T-9,7],[7,T-9],[T-9,T-9]])ctx.fillRect(x+a,y+b,2.5,2.5)}
  else if(hs%11===0){ctx.fillStyle='rgba(0,0,0,.16)';ctx.fillRect(x+8+hs%22,y+10+(hs>>5)%22,7,4)}
  }
  const hn=r>0?R.h[i-COLS]:h,hw=c>0?R.h[i-1]:h,he=c<COLS-1?R.h[i+1]:h;
  ctx.fillStyle='rgba(255,255,255,.22)';if(hn<h)ctx.fillRect(x,y,T,2);if(hw<h)ctx.fillRect(x,y,2,T);if(he<h)ctx.fillRect(x+T-2,y,2,T);
  if(hn>h&&hn<9){ctx.fillStyle='rgba(0,0,0,.22)';ctx.fillRect(x,y,T,6)}
  if(R.rp&&R.rp[i])drawRamp(c,r,R.rp[i]);
  const hz=R.hz[i];if(!hz)return;
  if(hz.t==='hot'){
    const pl=.75+.25*Math.sin(G.time*4+c+r);const hi=S('tile_hot');ctx.fillStyle=['','#b9521c','#d9361a','#f01f55'][hz.g];ctx.globalAlpha=pl;if(hi){ctx.save();rr(x+3,y+3,T-6,T-6,6);ctx.clip();ctx.globalAlpha=pl*(.55+hz.g*.15);ctx.drawImage(hi,x,y,T,T);ctx.restore()}rr(x+3,y+3,T-6,T-6,6);if(!hi)ctx.fill();ctx.globalAlpha=1;
    ctx.strokeStyle='rgba(255,220,120,.6)';ctx.lineWidth=1.5;ctx.stroke();ctx.fillStyle='rgba(0,0,0,.45)';ctx.beginPath();ctx.arc(x+T/2,y+T/2,11,0,TAU);ctx.fill();text(hz.g+'',x+T/2,y+T/2+7,19,'#fff3c4','center','800');
  }else if(hz.t==='vent'){
    const st=ventState(hz.g),vi=S('tile_vent');if(vi)ctx.drawImage(vi,x,y,T,T);else{ctx.fillStyle='#161a22';rr(x+5,y+5,T-10,T-10,5);ctx.fill();
    ctx.strokeStyle='#59647a';ctx.lineWidth=2;for(let k=0;k<3;k++){ctx.beginPath();ctx.moveTo(x+11,y+14+k*10);ctx.lineTo(x+T-11,y+14+k*10);ctx.stroke()}}
    if(st===1&&Math.sin(G.time*22)>0){ctx.strokeStyle='#ffe04a';ctx.lineWidth=3;rr(x+4,y+4,T-8,T-8,5);ctx.stroke()}
    if(st===2){ctx.fillStyle='rgba(255,140,40,.85)';rr(x+4,y+4,T-8,T-8,5);ctx.fill();ctx.fillStyle='#fff1a8';for(let k=0;k<3;k++){const fx=x+12+k*12,fh=10+8*Math.sin(G.time*18+k*2+c);ctx.beginPath();ctx.moveTo(fx-5,y+T-10);ctx.lineTo(fx,y+T-12-fh);ctx.lineTo(fx+5,y+T-10);ctx.fill()}}
  }else if(hz.t==='stream'){
    const wi=S('tile_stream');if(wi){const o=(G.time*40)%T;ctx.save();ctx.beginPath();ctx.rect(x,y,T,T);ctx.clip();ctx.drawImage(wi,x+hz.dx*o,y+hz.dy*o,T,T);ctx.drawImage(wi,x+hz.dx*(o-T),y+hz.dy*(o-T),T,T);ctx.restore()}else{ctx.fillStyle='rgba(38,120,200,.8)';ctx.fillRect(x,y,T,T)}ctx.strokeStyle=wi?'rgba(210,240,255,.55)':'rgba(190,235,255,.85)';ctx.lineWidth=2.5;
    const off=(G.time*36)%24;for(let k=-1;k<2;k++){const o=k*24+off,cx=x+T/2+hz.dx*(o-12),cy=y+T/2+hz.dy*(o-12);
      if(Math.abs(cx-x-T/2)>T/2-6||Math.abs(cy-y-T/2)>T/2-6)continue;ctx.beginPath();ctx.moveTo(cx-hz.dx*6-hz.dy*7,cy-hz.dy*6-hz.dx*7);ctx.lineTo(cx,cy);ctx.lineTo(cx-hz.dx*6+hz.dy*7,cy-hz.dy*6+hz.dx*7);ctx.stroke()}
  }
}
const entH=e=>{if(e.float)return 0;if(e.air>0)return Math.max(e.jumpBase,Math.min(hAt(e.x,e.y),e.jumpBase+1));const rp=rampAt(e.x,e.y);return rp?hAt(e.x,e.y)+rampFrac(e,rp):e.gh};
const entArc=e=>e.air>0?Math.sin((1-e.air/JUMP)*Math.PI)*22:0;

function drawAdventurer(x,y,p,s=1){
  if(heroSheet('adventurer',p,x,y-9*s,48*s))return;
  if(S('adventurer')){const k=roleRank(p);spr('adventurer',x,y-(9+Math.abs(Math.sin(p.walk))*2)*s,48*s,{flip:Math.cos(p.face)<-.2,filter:k?`hue-rotate(${HUES[k]}deg)`:null});return}
  const f=p.face,wk=Math.sin(p.walk)*3,tun=TUNIC[p.i%4];ctx.save();ctx.translate(x,y);ctx.scale(s,s);
  const fx=Math.cos(f),fy=Math.sin(f);
  // scarf tail streams behind
  ctx.strokeStyle='#c0562b';ctx.lineWidth=4;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(-fx*3,-17);ctx.quadraticCurveTo(-fx*12,-14+Math.sin(p.walk*.7)*3,-fx*17-fy*3,-9+Math.cos(p.walk*.7)*3);ctx.stroke();
  // boots
  ctx.fillStyle='#4a2f1d';ctx.beginPath();ctx.ellipse(-5,8+wk,4,5,0,0,TAU);ctx.ellipse(5,8-wk,4,5,0,0,TAU);ctx.fill();
  ctx.fillStyle='#e9dcc0';ctx.fillRect(-7,1+wk*.5,4,5);ctx.fillRect(3,1-wk*.5,4,5);
  // tunic
  ctx.fillStyle=tun;ctx.beginPath();ctx.moveTo(-7,-14);ctx.lineTo(7,-14);ctx.lineTo(9,3);ctx.lineTo(-9,3);ctx.closePath();ctx.fill();
  ctx.fillStyle='rgba(0,0,0,.25)';ctx.fillRect(-8,-4,16,3);ctx.fillStyle='#e8c15a';ctx.fillRect(-2,-4.5,4,4);
  // arms
  ctx.strokeStyle='#e7b48c';ctx.lineWidth=3.5;ctx.beginPath();ctx.moveTo(-8,-11);ctx.lineTo(-11+fx*3,-4-wk*.6);ctx.moveTo(8,-11);ctx.lineTo(11+fx*3,-4+wk*.6);ctx.stroke();
  // scarf + head
  ctx.fillStyle='#c0562b';rr(-7,-18,14,5,2.5);ctx.fill();
  ctx.fillStyle='#e7b48c';ctx.beginPath();ctx.arc(0,-23,7,0,TAU);ctx.fill();
  ctx.fillStyle='#6b4423';ctx.beginPath();ctx.arc(-fx*2,-25-Math.max(0,fy)*1,7.2,Math.PI+.2-fx*.5,TAU-.2-fx*.5);ctx.fill();
  if(fy>-.5){ctx.fillStyle='#1c2330';ctx.fillRect(-3+fx*3,-23,2,2.5);ctx.fillRect(2+fx*3,-23,2,2.5)}
  ctx.restore();
}
/* ---- Rift Walker portals: two per player; a third replaces the oldest; a linked pair works like neighbouring squares ---- */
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
function heldWeapon(p){if(!p.eq||p.ghost||p.ball>0||(p.deadT>0))return null;if(G&&G.swings.some(q=>q.p===p))return null;
  const m=p.eq.m[p.am],r=p.eq.r[p.ar];return p.last==='r'?(r||m):(m||r)}
function drawHeld(x,y,p,s){const w=heldWeapon(p);if(!w)return;const a=p.face,left=Math.cos(a)<0,kick=p.atkT>0&&p.atkAnim!=='slash'&&p.atkAnim!=='thrust'?Math.sin((p.atkT/.28)*Math.PI)*3:0;
  const hx=x+Math.cos(a)*(13-kick)*s,hy=y-15*s+Math.sin(a)*7*s;
  if(!spr('wpn_'+w.type,hx,hy,30*s,{rot:a,sy:left?-1:1})){ctx.save();ctx.translate(hx,hy);ctx.rotate(a);ctx.fillStyle='#c8cfdb';ctx.fillRect(-4*s,-2*s,20*s,4*s);ctx.restore()}}
function drawHeroHeld(x,y,p,s=1){const behind=Math.sin(p.face)<-.35;if(behind)drawHeld(x,y,p,s);drawHero(x,y,p,s);if(!behind)drawHeld(x,y,p,s)}
function drawHero(x,y,p,s=1){
  if(p.role==='adv')drawAdventurer(x,y+2*s,p,s);else if(p.role==='portal')drawRiftWalker(x,y+2*s,p,s);
  else if(p.role==='cactus')drawCactus(x,y+2*s,p,s);else if(p.role==='dillo')drawArmadillo(x,y+2*s,p,s);else drawSpider(x,y+4*s,p,s);
}
function drawSpider(x,y,p,s=1){
  if(heroSheet('guardian',p,x,y-9*s,54*s))return;
  if(S('guardian')){const k=roleRank(p);spr('guardian',x,y-9*s,54*s,{rot:Math.sin(p.walk)*.07,sy:1+Math.sin(p.walk*2)*.035,flip:Math.cos(p.face)<-.2,filter:k?`hue-rotate(${HUES[k]}deg)`:null});return}
  const f=p.face;ctx.save();ctx.translate(x,y-6);ctx.scale(s,s);ctx.lineCap='round';
  for(let i=0;i<8;i++){const side=i<4?-1:1,k=i%4,ba=(k-1.5)*.5,ph=Math.sin(p.walk+(i%2?Math.PI:0))*3;
    const kx=side*(13+k%2*2),ky=-6+ba*14+ph*.6,tx=side*(21+(k%2)*3),ty=7+ba*16+ph;
    ctx.strokeStyle='#5a3b21';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(side*7,ba*8);ctx.lineTo(kx,ky);ctx.lineTo(tx,ty);ctx.stroke();
    ctx.strokeStyle='#49c6ff';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(kx,ky);ctx.lineTo(kx+(tx-kx)*.45,ky+(ty-ky)*.45);ctx.stroke()}
  ctx.fillStyle='#7a5230';ctx.beginPath();ctx.ellipse(0,0,12,10,0,0,TAU);ctx.fill();
  ctx.fillStyle='#8d6340';ctx.beginPath();ctx.ellipse(-1,-2,9,6.5,0,0,TAU);ctx.fill();
  // half-built: an open panel on one flank showing the frame
  ctx.fillStyle='#1b2430';ctx.beginPath();ctx.ellipse(7,3,4,3,.5,0,TAU);ctx.fill();ctx.strokeStyle='#49c6ff';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(5,2);ctx.lineTo(9,4);ctx.moveTo(6,5);ctx.lineTo(9,1);ctx.stroke();
  // ancient glowing cracks
  ctx.shadowColor='#49c6ff';ctx.shadowBlur=6;ctx.strokeStyle='#7fe0ff';ctx.lineWidth=1.3;ctx.beginPath();ctx.moveTo(-9,-3);ctx.lineTo(-5,-1);ctx.lineTo(-6,3);ctx.lineTo(-2,6);ctx.moveTo(-2,-8);ctx.lineTo(0,-4);ctx.lineTo(4,-5);ctx.stroke();
  ctx.fillStyle='#b9f1ff';ctx.beginPath();ctx.arc(Math.cos(f)*6,Math.sin(f)*5-1,3.2,0,TAU);ctx.fill();ctx.shadowBlur=0;
  ctx.restore();
}
function drawEnemy(e,x,y){
  const L=e.look,r=e.r,col=e.flash>0?'#fff':'#3b414e',dark=e.flash>0?'#fff':'#262b35',lt=e.light,f=e.state==='wind'&&e.cur==='charge'?e.aim:e.face;
  const sn=e.boss?(e.kiln?'boss_kiln':'boss'):e.kind==='hybrid'?({charge:'enemy_ram',pulse:'enemy_pulse',shot:'enemy_corrupted',blink:'enemy_invis',snipe:'enemy_sniper',nova:'enemy_spinner',mine:'enemy_miner'})[e.atk[0]]:e.kind==='splitling'?'enemy_splitter':'enemy_'+e.kind;
  if(S(sn)||S('sheet_'+sn)){
    const bob=e.float?-8+Math.sin(G.time*2+L.rot)*3:(e.state==='move'?Math.sin(G.time*10+L.rot)*1.3:0),sz=e.boss?e.r*3:e.r*3;
    ctx.save();ctx.globalAlpha*=e.alpha;
    if(e.state==='wind'){ctx.strokeStyle=lt;ctx.shadowColor=lt;ctx.shadowBlur=14;ctx.lineWidth=3;ctx.globalAlpha*=.5+.5*Math.sin(G.time*20);ctx.beginPath();ctx.ellipse(x,y-6+bob,sz*.52,sz*.5,0,0,TAU);ctx.stroke();ctx.shadowBlur=0;ctx.globalAlpha=e.alpha}
    const flt=e.flash>0?'brightness(3)':e.kind==='hybrid'?`hue-rotate(${L.hue}deg) saturate(1.4)`:null,sh=S('sheet_'+sn);
    if(sh){ctx.translate(x,y-6+bob);if(e.state==='act')ctx.rotate(Math.sin(G.time*40)*.1);sprF(sh,(e.float||!(e.state==='move'||e.state==='act')?(G.time*(e.float?7:2.5)+L.rot|0):((e.walk||0)/(2*stepPx(sh)*sz/64)*4*WALK_FEEL+L.rot|0))%4,dirRow(f),0,0,sz,flt)}
    else spr(sn,x,y-6+bob,sz,{flip:Math.cos(f)<-.2,rot:e.state==='act'?Math.sin(G.time*40)*.12:0,filter:flt});
    ctx.restore();
  }else{
  ctx.save();ctx.translate(x,y-5);ctx.globalAlpha*=e.alpha;ctx.lineCap='round';
  if(e.float){ctx.translate(0,-8+Math.sin(G.time*2+L.rot)*3)}
  // legs
  if(!e.float&&e.kind!=='invis')for(let i=0;i<L.legs;i++){const a=L.rot+i*TAU/L.legs,ph=Math.sin(G.time*9+i*2)*2*(e.state==='move'?1:0);ctx.strokeStyle=dark;ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(Math.cos(a)*r*.6,Math.sin(a)*r*.5);ctx.lineTo(Math.cos(a)*(r+5),Math.sin(a)*(r*.7+3)+5+ph);ctx.stroke()}
  ctx.fillStyle=col;ctx.strokeStyle=dark;ctx.lineWidth=2;
  const poly=(n,rad,rot)=>{ctx.beginPath();for(let i=0;i<n;i++){const a=rot+i*TAU/n;ctx.lineTo(Math.cos(a)*rad,Math.sin(a)*rad*.85)}ctx.closePath()};
  if(e.kind==='ram'||(e.kind==='hybrid'&&e.atk[0]==='charge')){
    ctx.save();ctx.rotate(f);ctx.beginPath();ctx.moveTo(r+4,0);ctx.lineTo(-r*.7,-r*.85);ctx.lineTo(-r,0);ctx.lineTo(-r*.7,r*.85);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.strokeStyle='#cfd5e2';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(r*.3,-r*.5);ctx.quadraticCurveTo(r+6,-r*.9,r+10,-r*.3);ctx.moveTo(r*.3,r*.5);ctx.quadraticCurveTo(r+6,r*.9,r+10,r*.3);ctx.stroke();ctx.restore();
  }else if(e.kind==='invis'){ctx.beginPath();for(let i=0;i<3;i++){const a=-Math.PI/2+i*TAU/3;ctx.lineTo(Math.cos(a)*(r+3),Math.sin(a)*(r+3))}ctx.closePath();ctx.fill();ctx.stroke()}
  else if(e.kind==='surge'){ctx.beginPath();for(let i=0;i<14;i++){const a=i*TAU/14+G.time,rad=i%2?r+5:r-3;ctx.lineTo(Math.cos(a)*rad,Math.sin(a)*rad*.85)}ctx.closePath();ctx.fill();ctx.stroke()}
  else if(e.boss){poly(8,r,Math.PI/8);ctx.fill();ctx.stroke();ctx.fillStyle=dark;poly(8,r*.62,Math.PI/8);ctx.fill();
    const nc={plus:1,line:1,square:2,ring:4}[e.pattern],bl=e.pattern==='line'?r+16:r+8;ctx.strokeStyle='#8c95a8';ctx.lineWidth=e.pattern==='plus'?9:6;
    for(let i=0;i<nc;i++){const a=nc===4?i*TAU/4+G.time*.5:f+(nc===2?(i-.5)*.5:0);ctx.beginPath();ctx.moveTo(Math.cos(a)*r*.4,Math.sin(a)*r*.4);ctx.lineTo(Math.cos(a)*bl,Math.sin(a)*bl*.85);ctx.stroke()}
    if(e.kiln){ctx.fillStyle='#ff9a2e';ctx.shadowColor='#ff6a00';ctx.shadowBlur=14;for(let i=0;i<3;i++){ctx.fillRect(-12+i*9,6,5,7)}ctx.shadowBlur=0}}
  else if(e.kind==='hybrid'){poly(L.sides,r,L.rot);ctx.fill();ctx.stroke()}
  else{ctx.beginPath();ctx.ellipse(0,0,r,r*.85,0,0,TAU);ctx.fill();ctx.stroke()}
  // procedural plating + bolts
  if(e.flash<=0){ctx.strokeStyle='rgba(0,0,0,.35)';ctx.lineWidth=1.5;for(const a of L.panels){ctx.beginPath();ctx.moveTo(Math.cos(a)*r*.25,Math.sin(a)*r*.2);ctx.lineTo(Math.cos(a)*r*.9,Math.sin(a)*r*.75);ctx.stroke()}
    ctx.fillStyle='#8c95a8';for(let i=0;i<L.bolts;i++){const a=L.rot*2+i*TAU/L.bolts;ctx.fillRect(Math.cos(a)*r*.7-1,Math.sin(a)*r*.6-1,2,2)}}
  // glowing parts by ability
  ctx.shadowColor=lt;ctx.shadowBlur=8;ctx.strokeStyle=lt;ctx.fillStyle=lt;
  if(e.atk.includes('pulse')){ctx.lineWidth=2;for(let k=1;k<=3;k++){ctx.globalAlpha=e.alpha*(.4+.6*Math.abs(Math.sin(G.time*3+k)));ctx.beginPath();ctx.ellipse(0,0,r*k/4,r*k/4*.85,0,0,TAU);ctx.stroke()}ctx.globalAlpha=e.alpha}
  if(e.atk.includes('shot')&&!e.boss){ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(Math.cos(f)*4,Math.sin(f)*4);ctx.lineTo(Math.cos(f)*(r+6),Math.sin(f)*(r+6));ctx.stroke()}
  if(e.atk.includes('blink')&&e.kind!=='invis'){ctx.lineWidth=1.5;ctx.beginPath();for(let i=0;i<3;i++){const a=G.time+i*TAU/3;ctx.lineTo(Math.cos(a)*r*.55,Math.sin(a)*r*.5)}ctx.closePath();ctx.stroke()}
  if(e.trail&&!e.boss){ctx.fillRect(-r*.5,r*.3,r,3)}
  if(L.ant&&!e.boss&&e.kind!=='invis'){ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(-r*.3,-r*.6);ctx.lineTo(-r*.5,-r-7);ctx.stroke();ctx.beginPath();ctx.arc(-r*.5,-r-8,2,0,TAU);ctx.fill()}
  const ex=Math.cos(f)*r*.45,ey=Math.sin(f)*r*.4;
  if(L.eye===2&&!e.boss){ctx.beginPath();ctx.arc(ex-Math.sin(f)*4,ey+Math.cos(f)*4,2.6,0,TAU);ctx.arc(ex+Math.sin(f)*4,ey-Math.cos(f)*4,2.6,0,TAU);ctx.fill()}
  else{ctx.beginPath();ctx.arc(ex,ey,e.boss?7:4,0,TAU);ctx.fill()}
  ctx.shadowBlur=0;ctx.restore();
  }
  if(KINDS[e.kind]&&KINDS[e.kind].shield){ctx.save();ctx.strokeStyle='rgba(232,236,245,.85)';ctx.shadowColor='#fff';ctx.shadowBlur=8;ctx.lineWidth=4;ctx.beginPath();ctx.arc(x,y-6,e.r+8,e.face-1.05,e.face+1.05);ctx.stroke();ctx.restore()}
  if(e.element){const col=ENEL[e.element].col;ctx.save();ctx.globalAlpha=.55+.25*Math.sin(G.time*6+e.x);
    if(e.element==='fire'){ctx.fillStyle=col;for(let k=0;k<5;k++){const a=G.time*3+k*TAU/5,fx=x+Math.cos(a)*(e.r+3),fy=y-6+Math.sin(a)*(e.r*.6),fh=4+3*Math.sin(G.time*14+k);ctx.beginPath();ctx.moveTo(fx-3,fy);ctx.lineTo(fx,fy-6-fh);ctx.lineTo(fx+3,fy);ctx.fill()}}
    else if(e.element==='acid'){ctx.fillStyle=col;for(let k=0;k<4;k++){const ph=(G.time*.8+k*.25)%1;ctx.globalAlpha=.75*(1-ph);ctx.beginPath();ctx.arc(x-e.r*.6+k*e.r*.4,y-4+ph*14,2.5,0,TAU);ctx.fill()}}
    else{ctx.strokeStyle=col;ctx.lineWidth=1.6;for(let k=0;k<2;k++){const a=G.time*7+k*Math.PI;let px=x+Math.cos(a)*(e.r+2),py=y-6+Math.sin(a)*(e.r*.7);ctx.beginPath();ctx.moveTo(px,py);for(let j=0;j<3;j++){px+=rand(-5,5)+Math.cos(a)*4;py+=rand(-5,5)+Math.sin(a)*4;ctx.lineTo(px,py)}ctx.stroke()}}
    ctx.restore();text(ENEL[e.element].n,x,y-e.r-(e.hp<e.maxHp?24:14),10,col,'center','800')}
  if(e.poison>0){ctx.fillStyle='#7dff7a';for(let k=0;k<3;k++){const ph=(G.time*1.4+k/3)%1;ctx.globalAlpha=1-ph;ctx.beginPath();ctx.arc(x-6+k*6,y-e.r-4-ph*12,2.2,0,TAU);ctx.fill()}ctx.globalAlpha=1}
  if(e.burn>0){ctx.fillStyle='#ff9a2e';for(let k=0;k<3;k++){const fh=5+4*Math.sin(G.time*16+k*2);ctx.beginPath();ctx.moveTo(x-9+k*7,y-e.r-2);ctx.lineTo(x-6+k*7,y-e.r-6-fh);ctx.lineTo(x-3+k*7,y-e.r-2);ctx.fill()}}
  if(e.slow>0){ctx.strokeStyle='rgba(140,220,255,.9)';ctx.lineWidth=2;ctx.setLineDash([4,4]);ctx.beginPath();ctx.ellipse(x,y+4,e.r+5,(e.r+5)*.5,0,0,TAU);ctx.stroke();ctx.setLineDash([])}
  if(e.state==='hes')text('. . . ?',x,y-r-22,15,'#9fdcff','center','800');
  if(e.trait){text(e.trait,x,y+r+16,10,'#c8cfdb','center','700')}
  if(!e.boss&&e.hp<e.maxHp){ctx.fillStyle='#000a';ctx.fillRect(x-16,y-r-16,32,4);ctx.fillStyle=lt;ctx.fillRect(x-16,y-r-16,32*clamp(e.hp/e.maxHp,0,1),4)}
}
function drawWeaponShape(s){
  const p=s.p,g=swingGeom(s,Math.min(1,s.t/s.dur)),w=s.w,px=OX+p.x,py=OY+p.y-entH(p)*LIFT-entArc(p)-8;
  ctx.save();ctx.translate(px,py);ctx.rotate(g.a);ctx.lineCap='round';
  // motion smear
  if(w.kind!=='thrust'){ctx.globalAlpha=.18;ctx.fillStyle='#fff';ctx.beginPath();const back=-s.dir*.5;ctx.moveTo(g.r0,0);ctx.arc(0,0,g.r1,back,0,s.dir<0);ctx.closePath();ctx.fill();ctx.globalAlpha=1}
  const wim=S('wpn_'+w.type);
  if(wim){ctx.imageSmoothingEnabled=false;
    if(w.type==='ring'){ctx.translate(g.r1-17,0);ctx.rotate(G.time*30);ctx.drawImage(wim,-19,-19,38,38)}
    else{const x0=g.r0-10,len=Math.max(8,g.r1-x0),hh=w.kind==='thrust'?clamp(len*.45,16,40):len;ctx.drawImage(wim,x0,-hh/2,len,hh)}
    ctx.restore();return}
  ctx.strokeStyle='#6b4a2a';ctx.lineWidth=4;
  if(w.type==='great'){ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(g.r0-6,0);ctx.lineTo(g.r0+8,0);ctx.stroke();ctx.fillStyle='#dfe7f3';ctx.beginPath();ctx.moveTo(g.r0+8,-6);ctx.lineTo(g.r1-10,-5);ctx.lineTo(g.r1,0);ctx.lineTo(g.r1-10,5);ctx.lineTo(g.r0+8,6);ctx.closePath();ctx.fill();ctx.fillStyle='rgba(0,0,0,.2)';ctx.fillRect(g.r0+8,-1,g.r1-g.r0-18,2);ctx.fillStyle='#d9a441';ctx.fillRect(g.r0+5,-10,4,20)}
  else if(w.type==='whip'){ctx.strokeStyle='#9aa3b5';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(g.r0,0);for(let k=1;k<=8;k++){const r=g.r0+(g.r1-g.r0)*k/8;ctx.lineTo(r,Math.sin(k*1.6+s.t*40)*5*(1-k/9))}ctx.stroke();ctx.fillStyle='#e6edf7';ctx.beginPath();ctx.arc(g.r1,0,4.5,0,TAU);ctx.fill()}
  else if(w.type==='flail'){ctx.fillStyle='#9aa3b5';for(let k=1;k<6;k++)ctx.fillRect(g.r0+(g.r1-g.r0-12)*k/6-2,-2,4,4);ctx.fillStyle='#737c8e';ctx.beginPath();for(let k=0;k<16;k++){const a=k*TAU/16,rad=k%2?14:9;ctx.lineTo(g.r1-10+Math.cos(a)*rad,Math.sin(a)*rad)}ctx.closePath();ctx.fill()}
  else if(w.type==='sword'||w.type==='daggers'){ctx.beginPath();ctx.moveTo(g.r0-4,0);ctx.lineTo(g.r0+6,0);ctx.stroke();ctx.fillStyle='#e6edf7';ctx.beginPath();ctx.moveTo(g.r0+6,-3.5);ctx.lineTo(g.r1-6,-2.5);ctx.lineTo(g.r1,0);ctx.lineTo(g.r1-6,2.5);ctx.lineTo(g.r0+6,3.5);ctx.closePath();ctx.fill();ctx.fillStyle='#d9a441';ctx.fillRect(g.r0+4,-6,3,12)}
  else if(w.type==='axe'){ctx.beginPath();ctx.moveTo(g.r0-4,0);ctx.lineTo(g.r1-4,0);ctx.stroke();ctx.fillStyle='#cfd6e2';ctx.beginPath();ctx.moveTo(g.r1-20,-3);ctx.quadraticCurveTo(g.r1-10,-20,g.r1+2,-13);ctx.lineTo(g.r1-2,0);ctx.lineTo(g.r1+2,13);ctx.quadraticCurveTo(g.r1-10,20,g.r1-20,3);ctx.closePath();ctx.fill()}
  else if(w.type==='maul'){ctx.beginPath();ctx.moveTo(g.r0-4,0);ctx.lineTo(g.r1-8,0);ctx.stroke();ctx.fillStyle='#8f97a8';rr(g.r1-22,-14,24,28,4);ctx.fill();ctx.fillStyle='#5d6473';ctx.fillRect(g.r1-12,-14,4,28)}
  else if(w.type==='pike'){ctx.beginPath();ctx.moveTo(g.r0-8,0);ctx.lineTo(g.r1-10,0);ctx.stroke();ctx.fillStyle='#e6edf7';ctx.beginPath();ctx.moveTo(g.r1-14,-5);ctx.lineTo(g.r1+2,0);ctx.lineTo(g.r1-14,5);ctx.closePath();ctx.fill()}
  else if(w.type==='ring'){ctx.strokeStyle='#e6edf7';ctx.lineWidth=5;ctx.beginPath();ctx.arc(g.r1-12,0,11,0,TAU);ctx.stroke();ctx.strokeStyle='#ffd76a';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(g.r1-12,0,11,0,TAU);ctx.stroke()}
  ctx.restore();
}
function drawPickup(k){
  const x=OX+k.x,y=OY+k.y-hAt(k.x,k.y)*LIFT+Math.sin(G.time*3+k.x)*3,col=k.kind==='pow'?POW[k.key].c:k.kind==='part'?PARTS[k.type].c:(PCOL[k.owner]||'#e6ebf2');
  ctx.fillStyle='rgba(0,0,0,.35)';ctx.beginPath();ctx.ellipse(x,y+16,13,5,0,0,TAU);ctx.fill();
  ctx.shadowColor=col;ctx.shadowBlur=14;
  if(k.kind==='part'){ctx.fillStyle='rgba(20,26,36,.9)';ctx.beginPath();ctx.arc(x,y,19,0,TAU);ctx.fill();ctx.strokeStyle=col;ctx.lineWidth=2.5;ctx.stroke();ctx.shadowBlur=0;drawPart(k.type,x,y,34)}
  else if(k.kind==='pow'&&S('pow_'+k.key)){spr('pow_'+k.key,x,y-2,38);ctx.shadowBlur=0;ctx.fillStyle='rgba(12,16,24,.85)';rr(x-11,y+15,22,14,5);ctx.fill();text(ROM[k.tier],x,y+26,11,col,'center','800')}
  else if(k.kind==='wpn'&&S('wpn_'+k.wp.type)){ctx.fillStyle='rgba(20,26,36,.9)';ctx.beginPath();ctx.arc(x,y,19,0,TAU);ctx.fill();ctx.strokeStyle=col;ctx.lineWidth=2.5;ctx.stroke();ctx.shadowBlur=0;spr('wpn_'+k.wp.type,x,y,34,{rot:-.6});ctx.fillStyle='rgba(12,16,24,.85)';rr(x-11,y+15,22,14,5);ctx.fill();if(k.owner>=0)text('P'+(k.owner+1),x,y+26,11,col,'center','800')}
  else if(k.kind==='pow'){ctx.fillStyle=col;ctx.beginPath();for(let i=0;i<4;i++){const a=i*TAU/4+G.time;ctx.lineTo(x+Math.cos(a)*13,y+Math.sin(a)*13)}ctx.closePath();ctx.fill();ctx.shadowBlur=0;text(ROM[k.tier],x,y+5,13,'#10151c','center','800')}
  else{ctx.fillStyle='#2a303c';rr(x-14,y-11,28,22,5);ctx.fill();ctx.strokeStyle=col;ctx.lineWidth=2.5;ctx.stroke();ctx.shadowBlur=0;text('P'+(k.owner+1),x,y+5,13,col,'center','800')}
  ctx.shadowBlur=0;
}
function drawPickupInfo(){
  for(const k of G.pickups){
    const near=G.players.find(p=>!p.ghost&&Math.hypot(p.x-k.x,p.y-k.y)<34);if(!near)continue;
    let title,desc,col;
    if(k.kind==='pow'){const P=POW[k.key];title=P.n+' '+ROM[k.tier];desc=P.d(P.v[k.tier],k.tier);col=P.c}
    else if(k.kind==='part'){const P=PARTS[k.type];title=P.n;desc=P.d+'  ·  Workbench part for ranged weapons';col=P.c}
    else{const w=k.wp;title=w.name;col=PCOL[k.owner]||'#e6ebf2';
      desc=`${w.d}${w.mod?', '+MODDESC[w.mod]:''} · ${Math.round(w.dmg*10)/10} dmg · ${(1/w.cd).toFixed(1)}/s`+(k.owner>=0&&k.owner!==near.i?`  (P${k.owner+1}'s)`:'  '+(near.eq&&near.eq[slotOf(w)].length<3?'Equips in your '+(isMelee(w)?'melee':'ranged')+' slots':'Goes in your backpack'))}
    ctx.font='600 14px system-ui';const wd=Math.max(260,ctx.measureText(desc).width+28),x=clamp(OX+k.x-wd/2,8,W-wd-8),y=OY+k.y-104;
    ctx.fillStyle='rgba(12,16,24,.94)';rr(x,y,wd,62,10);ctx.fill();ctx.strokeStyle=col;ctx.lineWidth=2;ctx.stroke();
    text(title,x+14,y+22,16,col,'left','800');text(desc,x+14,y+41,14,'#d5dbe6');
    const can=k.kind==='pow'||k.owner===near.i||k.owner<0;text(can?'tap '+btnName(near,'take')+'  to take'+(k.kind==='pow'?' (one per room, shared by everyone)':''):'only P'+(k.owner+1)+' can take this',x+14,y+56,11,'#8f9bb0');
  }
}
function drawRoom(){
  const R=G.room;
  ctx.fillStyle='#10141c';ctx.fillRect(0,96,W,H-96);
  // walls
  const th=theme();ctx.fillStyle=th.wall;ctx.fillRect(OX-22,OY-40,RW+44,40);
  ctx.fillStyle='rgba(0,0,0,.28)';for(let k=0;k<3;k++){ctx.fillRect(OX-22,OY-40+k*13,RW+44,1.5);for(let c=0;c<=COLS;c++)ctx.fillRect(OX+c*T+(k%2?T/2:0)-22,OY-40+k*13,1.5,13)}
  ctx.fillStyle='#1a1f29';ctx.fillRect(OX-22,OY-6,RW+44,6);
  ctx.fillStyle=th.wall2;ctx.fillRect(OX-22,OY,22,RH+14);ctx.fillRect(OX+RW,OY,22,RH+14);ctx.fillRect(OX-22,OY+RH,RW+44,14);
  for(const c of TORCH){const x=OX+c*T,fl=Math.sin(G.time*13+c*3)*1.5;ctx.shadowColor='#ff9a2e';ctx.shadowBlur=18;ctx.fillStyle='#ff9a2e';ctx.beginPath();ctx.moveTo(x-5,OY-3);ctx.quadraticCurveTo(x+fl,OY-22-fl,x+5,OY-3);ctx.fill();ctx.fillStyle='#fff1a8';ctx.beginPath();ctx.moveTo(x-2.5,OY-3);ctx.quadraticCurveTo(x-fl*.5,OY-12,x+2.5,OY-3);ctx.fill();ctx.shadowBlur=0;ctx.fillStyle='#11151c';ctx.fillRect(x-6,OY-4,12,4)}
  // doors (left = way in, right = way on)
  const dy=OY+5*T-6,dh=2*T+12;
  ctx.fillStyle='#0a0d12';ctx.fillRect(OX-22,dy,22,dh);ctx.fillStyle='#4a556b';for(let k=0;k<4;k++)ctx.fillRect(OX-18,dy+8+k*26,14,5);
  ctx.fillStyle=R.cleared?'#0a0d12':'#5a4326';ctx.fillRect(OX+RW,dy,22,dh);
  if(R.cleared){const g=ctx.createLinearGradient(OX+RW,0,OX+RW+22,0);g.addColorStop(0,'rgba(255,214,102,.1)');g.addColorStop(1,'rgba(255,214,102,.7)');ctx.fillStyle=g;ctx.fillRect(OX+RW,dy,22,dh)}
  else{ctx.fillStyle='#d9a441';for(let k=0;k<3;k++)ctx.fillRect(OX+RW+3,dy+14+k*36,16,6)}
  for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++)drawTile(c,r);
  // temporary heat trails
  for(const t of R.temps){const ty=OY+t.r*T-R.h[idx(t.c,t.r)]%9*LIFT,fade=clamp(t.ttl/1.2,0,1);ctx.globalAlpha=fade*.85;
    if(t.k==='acid'){ctx.fillStyle='rgba(120,220,40,.55)';rr(OX+t.c*T+2,ty+2,T-4,T-4,12);ctx.fill();ctx.fillStyle='#d6ff7a';for(let k=0;k<3;k++){const ph=(G.time*.7+k*.33+t.c*.17)%1;ctx.globalAlpha=fade*(1-ph);ctx.beginPath();ctx.arc(OX+t.c*T+10+k*14,ty+T-10-ph*18,2+ph*2,0,TAU);ctx.fill()}}
    else{ctx.fillStyle='#ff7a1a';rr(OX+t.c*T+3,ty+3,T-6,T-6,6);ctx.fill()}ctx.globalAlpha=1}
  drawPortals();
  // exit zone
  if(R.cleared){const a=.35+.25*Math.sin(G.time*4);ctx.strokeStyle=`rgba(255,214,102,${a+.2})`;ctx.lineWidth=3;ctx.setLineDash([10,8]);ctx.lineDashOffset=-G.time*30;rr(OX+(COLS-2.6)*T,OY+4*T+3,2.6*T-3,4*T-6,8);ctx.stroke();ctx.setLineDash([]);
    text(G.players.length>1?'EVERYONE HERE →':'EXIT →',OX+(COLS-1.3)*T,OY+4*T-8,13,'#ffd666','center','800')}
  // telegraphs
  for(const e of G.enemies){
    if(e.state==='wind'&&ATK[e.cur]&&ATK[e.cur].tele)ATK[e.cur].tele(e);
    if(e.state==='wind'&&e.cur==='charge'){ctx.strokeStyle='rgba(194,107,255,.9)';ctx.lineWidth=4;ctx.setLineDash([12,10]);ctx.beginPath();ctx.moveTo(OX+e.x,OY+e.y);ctx.lineTo(OX+e.x+Math.cos(e.aim)*300,OY+e.y+Math.sin(e.aim)*300);ctx.stroke();ctx.setLineDash([])}
    if(e.state==='wind'&&e.cur==='pulse'){const k=1-e.t/(ATK.pulse.wind*e.cdm);ctx.fillStyle=`rgba(255,210,59,${.08+k*.2})`;ctx.strokeStyle='#ffd23b';ctx.lineWidth=3;ctx.beginPath();ctx.arc(OX+e.x,OY+e.y,e.pr,0,TAU);ctx.fill();ctx.stroke();ctx.beginPath();ctx.arc(OX+e.x,OY+e.y,e.pr*k,0,TAU);ctx.stroke()}
    if(e.blink){const b=e.blink;ctx.strokeStyle=e.light;ctx.fillStyle='rgba(255,91,230,.1)';ctx.lineWidth=3;ctx.beginPath();ctx.arc(OX+b.cx,OY+b.cy,118,0,TAU);ctx.fill();ctx.stroke();ctx.lineWidth=1.5;ctx.setLineDash([6,6]);ctx.beginPath();for(const q of b.pts)ctx.lineTo(OX+q.x,OY+q.y);ctx.closePath();ctx.stroke();ctx.setLineDash([])}
    if(e.marks){const k=1-e.t/e.windMax;for(const m of e.marks){ctx.fillStyle=`rgba(255,70,40,${.18+k*.45})`;ctx.strokeStyle='#ff7a4a';ctx.lineWidth=2.5;rr(OX+m.c*T+3,OY+m.r*T+3-(R.h[idx(m.c,m.r)]%9)*LIFT,T-6,T-6,6);ctx.fill();ctx.stroke()}}
  }
  // entities, row by row so ledges hide feet properly
  const ents=[];for(const k of G.pickups)ents.push({y:k.y,x:k.x,k});for(const e of G.enemies)ents.push({y:e.y,x:e.x,e});for(const p of G.players)ents.push({y:p.y,x:p.x,p});
  ents.sort((a,b)=>a.y-b.y);let ei=0;
  for(let r=0;r<ROWS;r++){
    const row=[];while(ei<ents.length&&(ents[ei].y/T|0)<=r)row.push(ents[ei++]);
    for(const n of row){
      if(n.k){drawPickup(n.k);continue}
      const o=n.p||n.e,h=entH(o),arc=entArc(o),sx=OX+o.x,gy=OY+o.y-h*LIFT;
      ctx.fillStyle='rgba(0,0,0,.35)';ctx.beginPath();ctx.ellipse(sx,gy+(n.e?o.r*.6:9),o.r*(1-arc/60),o.r*.4,0,0,TAU);ctx.fill();
      if(n.e)drawEnemy(o,sx,gy-arc);
      else{const p=o;ctx.save();if(p.ghost)ctx.globalAlpha=.38;else if(p.inv>0&&Math.sin(G.time*40)>0)ctx.globalAlpha=.55;
        ctx.strokeStyle=PCOL[p.i];ctx.lineWidth=2.5;ctx.beginPath();ctx.ellipse(sx,gy+9,p.r+4,6,0,0,TAU);ctx.stroke();
        drawHeroHeld(sx,gy-arc,p);if(p.ball>0){ctx.strokeStyle='rgba(255,179,92,.7)';ctx.lineWidth=2;ctx.beginPath();ctx.arc(sx,gy-arc-6,20,-Math.PI/2,-Math.PI/2+TAU*clamp(p.ball/2.5,0,1));ctx.stroke()}
        if(p.burn>0){ctx.fillStyle='#ff9a2e';for(let k=0;k<3;k++){const fh=5+4*Math.sin(G.time*16+k*2);ctx.beginPath();ctx.moveTo(sx-9+k*7,gy-arc-30);ctx.lineTo(sx-6+k*7,gy-arc-36-fh);ctx.lineTo(sx-3+k*7,gy-arc-30);ctx.fill()}}
        ctx.restore();text((p.ghost?'ghost ':'')+'P'+(p.i+1),sx,gy-arc-(p.role==='grd'?24:36),11,PCOL[p.i],'center','800')}
    }
    if(r+1<ROWS&&row.length)for(let c=0;c<COLS;c++){const hh=R.h[idx(c,r+1)];if(!hh)continue;const lift=hh>=9?30:hh*LIFT,cx=c*T+T/2;
      if(row.some(n=>{if(n.k)return false;const o=n.p||n.e;if(o.float||rampAt(o.x,o.y)||Math.abs(n.x-cx)>=T)return false;return entH(o)+entArc(o)/LIFT<hh-.05})){ctx.save();ctx.beginPath();ctx.rect(OX+c*T,OY+(r+1)*T-lift,T,lift);ctx.clip();drawTile(c,r+1);ctx.restore()}}
  }
  for(const s of G.swings)drawWeaponShape(s);
  for(const s of G.shots){if(s.draw){s.draw(s);continue}ctx.fillStyle=s.col;ctx.shadowColor=s.col;ctx.shadowBlur=10;
    if(s.bomb){const k=s.t/s.dur,x=s.x0+(s.tx-s.x0)*k,y=s.y0+(s.ty-s.y0)*k-Math.sin(k*Math.PI)*70;ctx.shadowBlur=0;ctx.strokeStyle='rgba(255,179,71,.8)';ctx.lineWidth=2;ctx.setLineDash([5,5]);ctx.beginPath();ctx.arc(OX+s.tx,OY+s.ty,s.rad,0,TAU);ctx.stroke();ctx.setLineDash([]);
      if(!spr('wpn_flask',OX+x,OY+y-10,26,{rot:s.t*14})){ctx.fillStyle='#39414f';ctx.beginPath();ctx.arc(OX+x,OY+y-8,8,0,TAU);ctx.fill();ctx.fillStyle='#ffb347';ctx.fillRect(OX+x-1.5,OY+y-21,3,6)}}
    else if(s.boom&&spr('wpn_boom',OX+s.x,OY+s.y-8,32,{rot:G.time*24})){}
    else if(s.big&&spr('wpn_javelin',OX+s.x,OY+s.y-8,44,{rot:Math.atan2(s.vy,s.vx)})){}
    else if(s.boom){ctx.save();ctx.translate(OX+s.x,OY+s.y-8);ctx.rotate(G.time*24);ctx.strokeStyle='#e8c15a';ctx.lineWidth=5;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();ctx.moveTo(-11,6);ctx.lineTo(0,-7);ctx.lineTo(11,6);ctx.stroke();ctx.restore()}
    else if(s.look){ctx.shadowBlur=0;drawShotLook(s)}
    else if(s.friendly){ctx.save();ctx.translate(OX+s.x,OY+s.y-8);ctx.rotate(Math.atan2(s.vy,s.vx));
      if(s.homing){ctx.beginPath();ctx.arc(0,0,6,0,TAU);ctx.fill();ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(0,0,2.5,0,TAU);ctx.fill()}
      else if(s.big){ctx.fillStyle='#6b4a2a';ctx.fillRect(-22,-1.5,30,3);ctx.fillStyle='#e6edf7';ctx.beginPath();ctx.moveTo(6,-5);ctx.lineTo(20,0);ctx.lineTo(6,5);ctx.fill()}
      else{ctx.globalAlpha=.35;ctx.fillRect(-26,-1.5,18,3);ctx.globalAlpha=1;ctx.fillRect(-10,-2,18,4)}
      ctx.restore()}
    else{ctx.beginPath();ctx.arc(OX+s.x,OY+s.y-6,s.r,0,TAU);ctx.fill()}
    ctx.shadowBlur=0}
  for(const b of G.beams){const a=b.t/b.T,y1=OY+b.y1-8-b.h*LIFT,y2=OY+b.y2-8-b.h*LIFT;ctx.strokeStyle=`rgba(${b.rgb},${a})`;ctx.shadowColor=`rgb(${b.rgb})`;ctx.shadowBlur=18;ctx.lineWidth=b.zig?4:12*a+2;ctx.lineCap='round';ctx.lineJoin='round';
    ctx.beginPath();ctx.moveTo(OX+b.x1,y1);if(b.zig)for(let k=1;k<5;k++)ctx.lineTo(OX+b.x1+(b.x2-b.x1)*k/5+rand(-9,9),y1+(y2-y1)*k/5+rand(-9,9));ctx.lineTo(OX+b.x2,y2);ctx.stroke();ctx.strokeStyle=`rgba(255,255,255,${a})`;ctx.lineWidth=b.zig?1.5:3;ctx.stroke();ctx.shadowBlur=0}
  // mortar shells in flight
  for(const e of G.enemies)if(e.lobs){const k=1-e.t/e.windMax;for(const l of e.lobs){const x=e.x+(l.x-e.x)*k,y=e.y+(l.y-e.y)*k-Math.sin(k*Math.PI)*150;ctx.fillStyle='#ffb347';ctx.shadowColor='#ff6a00';ctx.shadowBlur=12;ctx.beginPath();ctx.arc(OX+x,OY+y,7,0,TAU);ctx.fill();ctx.shadowBlur=0}}
  for(const f of G.fx){
    if(f.k==='p'){ctx.globalAlpha=clamp(f.t*3,0,1);ctx.fillStyle=f.col;ctx.fillRect(OX+f.x-2,OY+f.y-2,4,4);ctx.globalAlpha=1}
    else if(f.k==='ring'){ctx.globalAlpha=f.t/.35;ctx.strokeStyle=f.col;ctx.lineWidth=8;ctx.beginPath();ctx.arc(OX+f.x,OY+f.y,f.r*(1.05-f.t),0,TAU);ctx.stroke();ctx.globalAlpha=1}
    else{ctx.globalAlpha=clamp(f.t*2,0,1);const sz=f.sz||15;if(f.num){const pop=1+Math.max(0,f.t-.75)*2.2;ctx.font=`900 ${sz*pop|0}px system-ui,sans-serif`;ctx.textAlign='center';ctx.lineWidth=4;ctx.strokeStyle='rgba(8,10,16,.85)';ctx.strokeText(f.txt,OX+f.x,OY+f.y);ctx.fillStyle=f.col;ctx.fillText(f.txt,OX+f.x,OY+f.y);ctx.textAlign='left'}else text(f.txt,OX+f.x,OY+f.y,sz,f.col,'center','800');ctx.globalAlpha=1}
  }
  drawLight();
  drawPickupInfo();
  if(R.type==='entry'){
    const x=OX+RW/2;ctx.fillStyle='rgba(12,16,24,.82)';rr(x-330,OY+RH-170,660,150,12);ctx.fill();
    text('Only one Guardian was never corrupted. It is half-built, and it is on your side.',x,OY+RH-140,15,'#9fdcff','center','700');
    text(!LS.isTouch&&G.players.some(q=>q.dev==='kb')?'WASD: move   Mouse: aim   Left click: ranged   Right click: melee   Space: jump   Shift: hero ability':LS.isTouch?'Left thumb: move   Right thumb: aim and attack   MELEE / RANGED pick what you attack with   JUMP (ledges also auto-climb)':'Left stick: move   Right stick: aim   L2: melee   R2: ranged   ○ / B: jump   R1 / RB: hero ability',x,OY+RH-110,15,'#e6ebf2','center');
    text(!LS.isTouch&&G.players.some(q=>q.dev==='kb')?'Mouse wheel: switch weapon   F: take loot (hold: drop)   Tab: 3D map   Enter or P: equipment and settings':LS.isTouch?'POWER: hero ability (or tap the phone\'s top-right corner)   ⇄: switch weapon   TAKE: hold to drop   II: equipment and settings':'D-pad: switch weapons   tap △ / Y: take loot, hold: drop   Select: 3D map   Options: equipment and controls',x,OY+RH-86,15,'#e6ebf2','center');
    text('Brighter floor is higher. Walk down any ledge, jump to climb one, or walk up a ramp (its arrows point uphill).',x,OY+RH-58,14,'#ffd666','center');
    text('When you are ready, everyone walk to the glowing door on the right.',x,OY+RH-36,14,'#aeb8c8','center');
  }
  const boss=G.enemies.find(e=>e.boss);
  if(boss){const bw=520,x=W/2-bw/2,y=H-34;ctx.fillStyle='#000a';rr(x-4,y-4,bw+8,18,6);ctx.fill();ctx.fillStyle=boss.light;rr(x,y,bw*clamp(boss.hp/boss.maxHp,0,1),10,4);ctx.fill();text(boss.name+(boss.trait?'  ·  '+boss.trait:''),W/2,y-10,14,'#fff','center','800')}
}
function drawHUD(){
  ctx.fillStyle='#0b0e14';ctx.fillRect(0,0,W,96);ctx.fillStyle='#1b212c';ctx.fillRect(0,94,W,2);
  for(let i=0;i<4;i++){
    const p=G.players[i],x=12+i*252,y=8,w=244,h=62;ctx.fillStyle=p?'#151a24':'#0f131a';rr(x,y,w,h,8);ctx.fill();
    if(!p){const J=LS.join||{},ids=Object.keys(J),jn=J[ids[i-G.players.length]];
      if(jn){const rk=ROLEKEYS[jn.r];text('◀  '+ROLES[rk].n+'  ▶',x+w/2,y+28,15,ROLES[rk].col,'center','800');text('✕ / A to join   ○ / B cancel',x+w/2,y+50,11,'#8f9bb0','center','700')}
      else text('P'+(i+1)+'  press ✕ / A to join',x+w/2,y+36,12,'#4d586b','center');continue}
    ctx.save();rr(x,y,w,h,8);ctx.clip();ctx.fillStyle=PCOL[i];ctx.fillRect(x,y,5,h);
    text('P'+(i+1),x+14,y+20,15,PCOL[i],'left','800');text(p.ghost?'GHOST':roleOf(p.role).n,x+42,y+20,13,p.ghost?'#8fa0b8':'#d5dbe6','left','700');
    for(let k=0;k<p.maxHp;k++){ctx.fillStyle=k<p.hp?'#ff5a6e':'#3a2630';rr(x+14+k*13,y+28,10,10,3);ctx.fill()}
    const cd=p.ball>0?p.ball/2.5:p.abil>0?1-p.abil/(p.abilMax||1):1;ctx.fillStyle='#252c3a';rr(x+14,y+45,92,9,3);ctx.fill();ctx.fillStyle=cd>=1?roleOf(p.role).col:'#5d6a82';rr(x+14,y+45,92*cd,9,3);ctx.fill();
    text(roleOf(p.role).abil,x+112,y+54,10,'#8f9bb0','left','800');
        {const wm=p.eq.m[p.am],wr=p.eq.r[p.ar];ctx.font='600 11px system-ui,sans-serif';const fit=t=>{let q=t;while(ctx.measureText(q).width>100&&q.length>4)q=q.slice(0,-1);return q===t?q:q.trim()+'…'};
      text('M  '+(wm?fit(wm.name):'-'),x+w-10,y+20,11,p.last==='m'?'#fff':'#9aa6ba','right','700');text('R  '+(wr?fit(wr.name):'-'),x+w-10,y+36,11,p.last==='r'?'#fff':'#9aa6ba','right','700');
      const pp=(a,c)=>[0,1,2].map(i=>i<a.length?(i===c?'●':'○'):'·').join(' ');text(pp(p.eq.m,p.am)+'     '+pp(p.eq.r,p.ar),x+w-10,y+54,11,'#8f9bb0','right','600')}
    ctx.restore();
  }
  // team power-ups: fixed row so the play area never shifts
  let x=14;text('TEAM',x,88,10,'#5d6a82','left','800');x+=40;
    for(const k of POWKEYS){const n=G.team.counts[k];if(!n)continue;if(!spr('pow_'+k,x+5,83,17)){ctx.fillStyle=POW[k].c;ctx.beginPath();ctx.arc(x+5,84,5,0,TAU);ctx.fill()}const lb=powLabel(k);text(lb,x+16,88,11,POW[k].c);ctx.font='700 11px system-ui';x+=28+ctx.measureText(lb).width}
  if(x<60)text('no power-ups yet',x,88,11,'#4d586b');
  text(`Dungeon ${G.dungeon}  ·  ${G.room.name}  ·  Room ${G.roomIdx+1}/${G.rooms.length}`,W-14,88,12,'#aeb8c8','right','700');
  if(G.banner){const a=clamp(G.banner.t,0,1);ctx.globalAlpha=a;text(G.banner.txt,W/2,OY+70,40,'#fff','center','800');text(G.banner.sub,W/2,OY+98,16,'#ffd666','center','700');ctx.globalAlpha=1}
  if(G.toast){ctx.font='700 15px system-ui';const tw=ctx.measureText(G.toast.txt).width+36;ctx.globalAlpha=clamp(G.toast.t*2,0,1);ctx.fillStyle='rgba(12,16,24,.92)';rr(W/2-tw/2,OY+RH-46,tw,32,16);ctx.fill();text(G.toast.txt,W/2,OY+RH-25,15,'#ffd666','center','700');ctx.globalAlpha=1}
}
function drawMap(){
  ctx.fillStyle='rgba(6,8,12,.88)';ctx.fillRect(0,96,W,H-96);
  text(`DUNGEON ${G.dungeon}  ·  3D MAP`,W/2,170,26,'#fff','center','800');text('Brighter is higher. Gold is the route. Select closes the map.',W/2,196,14,'#aeb8c8','center');
  const n=G.rooms.length,s=Math.min(7,(W-80-(n+1)*28)/n/(COLS+ROWS)),rw=(COLS+ROWS)*s,gap=(W-80-n*rw)/(n+1),cy=330;
  ctx.strokeStyle='#ffd666';ctx.lineWidth=3;ctx.setLineDash([8,6]);ctx.beginPath();ctx.moveTo(40+gap+rw/2,cy+70);ctx.lineTo(40+gap+(n-1)*(rw+gap)+rw/2,cy+70);ctx.stroke();ctx.setLineDash([]);
  G.rooms.forEach((R,k)=>{
    const x0=40+gap+k*(rw+gap),y0=cy;
    for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){
      const hraw=R.h[idx(c,r)],h=hraw>=9?3:hraw,hz=R.hz[idx(c,r)],px=x0+(c-r+ROWS)*s,py=y0+(c+r)*s*.5-h*7;
      const col=hz?(hz.t==='stream'?'#2f7fd0':hz.t==='vent'?'#c98a2b':'#d9431f'):['#2a3342','#52647f','#8ea5c9','#c5cede'][h];
      if(h>0){ctx.fillStyle='rgba(0,0,0,.45)';ctx.fillRect(px-s,py+s*.5,s*2,h*7)}
      ctx.fillStyle=col;ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(px+s,py+s*.5);ctx.lineTo(px,py+s);ctx.lineTo(px-s,py+s*.5);ctx.closePath();ctx.fill();
    }
    const cur=k===G.roomIdx;text(R.name,x0+rw/2,y0+140,14,cur?'#ffd666':'#c8cfdb','center','800');
    text(R.type==='boss'?'BOSS':R.type==='entry'?'start':k<G.roomIdx||R.cleared?'cleared':R.enc.length?R.enc.length+' guardians':'unexplored',x0+rw/2,y0+158,12,R.type==='boss'?'#ff6b81':'#8f9bb0','center','700');
    if(cur){ctx.strokeStyle='#ffd666';ctx.lineWidth=2;rr(x0-10,y0-34,rw+20,200,10);ctx.stroke();text('YOU ARE HERE',x0+rw/2,y0-42,11,'#ffd666','center','800')}
  });
  text(`Enemies get +${G.bonus} HP from rooms cleared so far`+(G.dungeon>=3?`, and hit ${1+((G.dungeon-3)>>1)} harder`:''),W/2,580,14,'#aeb8c8','center');
}
function drawLobby(){
  const t=performance.now()/1000;ctx.fillStyle='#0b0e14';ctx.fillRect(0,0,W,H);
  for(let i=0;i<40;i++){const x=(i*173+t*12*(1+i%3))%W,y=(i*97)%H;ctx.fillStyle=`rgba(73,198,255,${.05+(i%5)*.03})`;ctx.fillRect(x,y,2,2)}
  ctx.shadowColor='#49c6ff';ctx.shadowBlur=24;text('LAST SPARK',W/2,112,72,'#eaf8ff','center','800');ctx.shadowBlur=0;
  text('A Guardian Dungeon by Topher & Thoren',W/2,146,18,'#ffd666','center','700');
  text('Every Guardian was corrupted except one, and it is only half-built. Take it down through dungeons that are never the same twice.',W/2,180,15,'#aeb8c8','center');
  for(let i=0;i<4;i++){
    const sl=lobby.slots[i],x=110+i*270,y=204,w=250,h=230;
    if(sl){const step=d=>{if(sl.lock)return;const j=ROLEKEYS.indexOf(sl.role);sl.role=ROLEKEYS[(j+d+ROLEKEYS.length)%ROLEKEYS.length]};hit(x,y,72,h,dv=>{if(sl.dev===dv)step(-1)});hit(x+w-72,y,72,h,dv=>{if(sl.dev===dv)step(1)});hit(x+72,y,w-144,h,dv=>{if(sl.dev===dv)sl.lock=!sl.lock})}
    else hit(x,y,w,h,dv=>{if(dv==='touch'&&!devs.touch)devs.touch={id:'touch',cur:BLANK,prev:BLANK,touch:true};if(!devs[dv]||lobby.slots.some(q=>q.dev===dv))return;if(lobby.slots.length<4){audioKick();lobby.slots.push({dev:dv,role:ROLEKEYS[lobby.slots.length%ROLEKEYS.length],lock:false})}});ctx.fillStyle=sl?'#151a24':'#10141c';rr(x,y,w,h,14);ctx.fill();ctx.strokeStyle=sl?PCOL[i]:'#252c3a';ctx.lineWidth=sl?3:2;ctx.stroke();
    text('PLAYER '+(i+1),x+w/2,y+30,15,sl?PCOL[i]:'#4d586b','center','800');
    if(sl){const fake={face:Math.PI/2+((t/1.1|0)%8)*Math.PI/4,walk:t*8,moving:true,i,rank:lobby.slots.slice(0,i).filter(q=>q.role===sl.role).length};{fake.role=sl.role;drawHero(x+w/2,y+(sl.role==='grd'?114:120),fake,2.6)}
      text(roleOf(sl.role).n,x+w/2,y+166,19,'#fff','center','800');text(roleOf(sl.role).kit,x+w/2,y+188,13,'#aeb8c8','center');
      if(sl.lock){ctx.fillStyle='#1d2a1f';rr(x+60,y+198,w-120,24,12);ctx.fill();text('READY',x+w/2,y+215,13,'#7dffb0','center','800')}
      else{const bob=Math.sin(t*6)*3;text('◀',x+24-bob,y+124,30,PCOL[i],'center','800');text('▶',x+w-24+bob,y+124,30,PCOL[i],'center','800');text(LS.isTouch?'tap ◀ ▶ to choose, middle to lock':'◀ ▶ choose    ✕ / A lock in',x+w/2,y+214,12,'#8f9bb0','center','700')}}
    else{text(LS.isTouch?'tap here to join':'press ✕ / A to join  (or click)',x+w/2,y+110,15,'#5d6a82','center','700');text(ROLEKEYS.length+' heroes to choose from',x+w/2,y+136,12,'#4d586b','center')}
  }
  const ready=lobby.slots.length>0;
  text(ready?'Press  OPTIONS / MENU  to start':'Each player: press ✕ / A to join, then pick a hero',W/2,466,24,ready&&Math.sin(t*5)>-.3?'#fff':'#8f9bb0','center','800');
  text('1 to 4 players  ·  PS5 and Xbox together  ·  ◀ ▶ choose, ✕ / A lock in, ○ / B change or leave',W/2,492,14,'#8f9bb0','center');
  if(saveData){const on=lobby.resume;ctx.fillStyle=on?'#1d2a1f':'#151a24';rr(W/2-300,508,600,40,10);ctx.fill();ctx.strokeStyle=on?'#7dffb0':'#353e4f';ctx.lineWidth=2;ctx.stroke();
    text((on?'RESUME saved run':'NEW run')+`   (L1 / LB switches. Save: Dungeon ${saveData.dungeon}, ${saveData.room})`,W/2,533,15,on?'#7dffb0':'#c8cfdb','center','700')}
  ctx.fillStyle='#10141c';rr(110,566,1060,108,12);ctx.fill();
  text('CONTROLS',130,590,12,'#5d6a82','left','800');
  text('Left stick: move     Right stick: aim     L2: melee     R2: ranged     ○ / B: jump     R1 / RB: hero ability',130,614,15,'#d5dbe6');
  text('D-pad: switch weapons     tap △ / Y: take loot, hold: drop     Select: 3D map     Options: equipment, save, controls',130,638,15,'#d5dbe6');
  text('Keyboard + mouse: WASD move, mouse aims, left click ranged, right click melee, Space jump, Shift ability, F take (hold: drop), wheel switches weapon, Tab map, Enter pause. Click a slot or press J to join.',130,660,12,'#8f9bb0');
  const lg=legacy();text(`Deepest dungeon: ${meta.best||'-'}     Dungeons cleared ever: ${meta.cleared}     Legacy sparks: ${lg}/5`+(lg?` (start each run with ${lg} free power-up${lg>1?'s':''})`:' (clear 2 dungeons to earn one)'),W/2,700,13,'#ffd666','center','600');
  text('build '+(LS.version||'dev'),W-12,H-8,10,'#3d4759','right');
  if(padBlocked)text('This page is not allowed to read controllers here. Open the downloaded file in Chrome or Edge instead.',W/2,22,14,'#ff6b81','center','700');
}
/* ---------------- pause menu: Equipment, Stats, Menu (Dec 10) ---------------- */
const PZ=()=>{const z=LS.pz||(LS.pz={});fill(z,{tab:0,cur:0,pi:0,conf:false,foc:'bag',bi:0,si:0,pick:null});return z};
const PTABS=['Equipment','Stats','Menu'];
const BAGC=8,BAGS=70;
function navEdge(d){const c=d.cur,q=d.prev;let x=0,y=0;
  if((c.DL&&!q.DL)||(c.ax<-.5&&q.ax>=-.5)||(c.mx<-.6&&q.mx>=-.6))x=-1;
  if((c.DR&&!q.DR)||(c.ax>.5&&q.ax<=.5)||(c.mx>.6&&q.mx<=.6))x=1;
  if((c.DU&&!q.DU)||(c.ay<-.5&&q.ay>=-.5)||(c.my<-.6&&q.my>=-.6))y=-1;
  if((c.DD&&!q.DD)||(c.ay>.5&&q.ay<=.5)||(c.my>.6&&q.my<=.6))y=1;
  return {x,y}}
function bagItems(p){return p.weapons.map(w=>({w})).concat(p.parts.map(a=>({a})))}
function secOf(it){return it.w?slotOf(it.w):'p'}
function secArr(p,k){return k==='p'?p.peq:p.eq[k]}
function itemTag(p,it){const k=secOf(it),i=secArr(p,k).indexOf(it.w||it.a);return i<0?'':(k==='m'?'M':k==='r'?'R':'P')+(i+1)}
function placeItem(p,k,si,item){
  const a=secArr(p,k),j=a.indexOf(item);
  if(j>=0){if(si<a.length){a[j]=a[si];a[si]=item}else{a.splice(j,1);a.push(item)}}
  else if(si<a.length)a[si]=item;else a.push(item);
  if(k!=='p'){fixLoadout(p);const n=a.indexOf(item);if(n>=0){if(k==='m')p.am=n;else p.ar=n;p.last=k}}
}
function unequip(p,it){const k=secOf(it),a=secArr(p,k),i=a.indexOf(it.w||it.a);if(i<0)return;if(k!=='p'&&p.eq.m.length+p.eq.r.length<=1)return;a.splice(i,1);if(k!=='p')fixLoadout(p)}
function menuRows(z,p){const M=mapOf(p);return [
  {t:'Save run',f:()=>saveRun(true)},
  {t:'Resume',f:()=>{mode='play'}},
  ...ACTS.map(([k,n])=>({t:n,v:BL[M[k]],ctl:k,f:d=>remap(p,k,d||1)})),
  {t:'Reset these controls',f:()=>{if(meta.maps){delete meta.maps[p.dev];storeJ('lastspark_meta',meta)}}},
  ...(devTouch(p.dev)?[
    {t:'Auto-jump at ledges',v:tset(p.dev).autojump===false?'OFF':'ON',f:()=>{const t=tset(p.dev);t.autojump=t.autojump===false;storeJ('lastspark_meta',meta)}},
    {t:'Tap phone corners for R1 / L1',v:tset(p.dev).ctaps===false?'OFF':p.dev!==myTouch()?'ON':LS.motionDenied?'NOT ALLOWED':LS.motionOn?'ON':'WAITING',f:()=>{const t=tset(p.dev);t.ctaps=t.ctaps===false;storeJ('lastspark_meta',meta)}},
    {t:'Corner tap sensitivity',v:['LOW','MEDIUM','HIGH'][tset(p.dev).ctsens??1],ctl:'ctsens',f:d=>{const t=tset(p.dev);t.ctsens=((t.ctsens??1)+(d||1)+3)%3;storeJ('lastspark_meta',meta)}},
    {t:tset(p.dev).cal?'Now tap the TOP-RIGHT corner of that phone':'Teach it which corner is right',f:()=>{tset(p.dev).cal=true}}]:[]),
  {t:'Right stick also attacks',v:meta.rsfire?'ON':'OFF',f:()=>{meta.rsfire=!meta.rsfire;storeJ('lastspark_meta',meta)}},
  {t:z.conf?'Press ✕ / A again to end the run':'End run and pick heroes again',f:()=>{if(z.conf){z.conf=false;toLobby()}else z.conf=true}}]}
function updPause(dt){
  const z=PZ(),n=G.players.length;if(z.pi>=n)z.pi=0;z.tab=(z.tab|0)%3;
  if(G.toast){G.toast.t-=dt;if(G.toast.t<=0)G.toast=null}
  for(const id in devs){const d=devs[id],P=k=>pressed(d,k);
    if(P('START')){mode='play';snd(400,.06);return}
    if(P('B')){if(z.conf)z.conf=false;else if(z.foc==='slot'){z.foc='bag';z.pick=null;snd(300,.05,'triangle',.03)}else{mode='play';return}continue}
    const reset=()=>{z.cur=0;z.conf=false;z.foc='bag';z.pick=null};
    if(P('LB')){z.tab=(z.tab+2)%3;reset()}
    if(P('RB')){z.tab=(z.tab+1)%3;reset()}
    if(n>1&&P('LT')){z.pi=(z.pi+n-1)%n;z.bi=0;reset()}
    if(n>1&&P('RT')){z.pi=(z.pi+1)%n;z.bi=0;reset()}
    const q=G.players[z.pi],nv=navEdge(d);
    if(z.tab===0){
      const items=bagItems(q);if(!items.length)continue;
      if(z.foc==='bag'){z.bi=clamp(z.bi,0,items.length-1);
        if(nv.x||nv.y){const nb=z.bi+nv.x+nv.y*BAGC;if(nb>=0&&nb<items.length){z.bi=nb;snd(500,.03,'triangle',.03)}}
        const it=items[z.bi];
        if(P('A')){z.pick=it.w||it.a;const k=secOf(it),a=secArr(q,k),j=a.indexOf(z.pick);z.si=j>=0?j:Math.min(a.length,2);z.foc='slot';snd(620,.06,'triangle',.04)}
        else if(P('X')){unequip(q,it);snd(300,.05,'triangle',.03)}
        else if(P('Y')){if(it.w)dropWeapon(q,it.w,false);else dropPart(q,it.a,false);z.bi=Math.max(0,Math.min(z.bi,bagItems(q).length-1))}
      }else{
        if(!z.pick||!(q.weapons.includes(z.pick)||q.parts.includes(z.pick))){z.foc='bag';z.pick=null;continue}
        const k=q.weapons.includes(z.pick)?slotOf(z.pick):'p';
        if(nv.x){z.si=clamp(z.si+nv.x,0,2);snd(500,.03,'triangle',.03)}
        if(P('A')){placeItem(q,k,z.si,z.pick);z.foc='bag';z.pick=null;snd(760,.1,'triangle',.05,200)}
      }
    }else if(z.tab===2){
      const rows=menuRows(z,q);if(nv.y){z.cur=(z.cur+nv.y+rows.length)%rows.length;z.conf=false;snd(500,.03,'triangle',.03)}
      const r=rows[z.cur];if(r.ctl&&nv.x){r.f(nv.x);snd(560,.05,'triangle',.04)}else if(P('A')){r.f(1);if(mode!=='pause')return}
    }
  }
}
function wStat(w){return `${Math.round(w.dmg*(1+G.team.might)*10)/10} dmg  ·  ${((1+G.team.coil)/w.cd).toFixed(1)} / s`}
function fitT(t,maxw,size,weight='700'){ctx.font=`${weight} ${size}px system-ui,sans-serif`;let q=t;while(ctx.measureText(q).width>maxw&&q.length>3)q=q.slice(0,-1);return q===t?q:q.trim()+'…'}
function wrapT(str,x,y,maxw,lh,size,col,align='left'){ctx.font=`600 ${size}px system-ui,sans-serif`;let line='',yy=y;
  for(const wd of str.split(' ')){const tst=line?line+' '+wd:wd;if(ctx.measureText(tst).width>maxw&&line){text(line,x,yy,size,col,align);line=wd;yy+=lh}else line=tst}if(line)text(line,x,yy,size,col,align);return yy}
function itemIcon(it,x,y,size){if(it.w){if(!spr('wpn_'+it.w.type,x,y,size,{rot:-.5})){ctx.fillStyle='#c8cfdb';ctx.fillRect(x-size*.3,y-3,size*.6,6)}}else drawPart(it.a.type,x,y,size*.9)}
function partSummary(p){if(!p.peq.length)return'No parts bolted on. Ranged attacks fire normally.';const o=[],sp=partCount(p,'split'),ra=partCount(p,'rail'),co=partCount(p,'coil');
  if(sp)o.push((1+2*sp)+' shots side by side');if(ra)o.push('pierce'+(ra>1?' ×'+ra:''));if(co)o.push((2*co)+' bounces');
  for(const a of p.peq)if(PARTS[a.type].el)o.push({fire:'burn',frost:'slow',acid:'poison + corrode',storm:'arc to a 2nd enemy'}[a.type]);return'Ranged attacks: '+o.join('  ·  ')}
function drawEquip(z,p){
  const items=bagItems(p),bi=clamp(z.bi,0,Math.max(0,items.length-1)),it=z.foc==='slot'&&z.pick?(p.weapons.includes(z.pick)?{w:z.pick}:{a:z.pick}):items[bi];
  // preview of the highlighted item
  ctx.fillStyle='#10141c';rr(50,178,560,172,14);ctx.fill();
  if(it){ctx.fillStyle='#161c28';rr(66,194,140,140,12);ctx.fill();itemIcon(it,136,264,110);
    const isW=!!it.w,col=isW?'#fff':PARTS[it.a.type].c,nm=isW?it.w.name:PARTS[it.a.type].n;
    text(fitT(nm,370,20,'800'),226,222,20,col,'left','800');
    text(isW?(isMelee(it.w)?'Melee weapon':'Ranged weapon'):'Workbench part · bolts onto ranged attacks',226,246,13,'#8f9bb0','left','700');
    if(isW)text(wStat(it.w),226,272,16,'#ffd666','left','700');
    wrapT(isW?it.w.d+(it.w.mod?', '+MODDESC[it.w.mod]:''):PARTS[it.a.type].d,226,isW?298:272,370,19,14,'#c8cfdb');
    const tg=itemTag(p,it);if(tg){ctx.fillStyle='#2c4a36';rr(538,196,56,26,8);ctx.fill();text(tg,566,215,14,'#7dffb0','center','800')}}
  // backpack grid
  text(`BACKPACK  ·  ${p.weapons.length} weapon${p.weapons.length===1?'':'s'}, ${p.parts.length} part${p.parts.length===1?'':'s'}`,52,378,12,'#5d6a82','left','800');
  const rowsV=4,row=bi/BAGC|0,top=clamp(row-2,0,Math.max(0,Math.ceil(items.length/BAGC)-rowsV));
  for(let i=top*BAGC;i<Math.min(items.length,(top+rowsV)*BAGC);i++){const c=i%BAGC,r=(i/BAGC|0)-top,x=52+c*BAGS,y=388+r*BAGS,o=items[i],on=z.foc==='bag'&&i===bi,pk=z.pick&&(o.w||o.a)===z.pick;
    hit(x,y,64,64,()=>{z.bi=i;z.pick=o.w||o.a;const k=secOf(o),a=secArr(p,k),j=a.indexOf(z.pick);z.si=j>=0?j:Math.min(a.length,2);z.foc='slot'});
    ctx.fillStyle=on?'#243049':o.a?'#17202a':'#131822';rr(x,y,64,64,10);ctx.fill();if(on||pk){ctx.strokeStyle=pk?'#ffd666':'#7aa7ff';ctx.lineWidth=2.5;ctx.stroke()}
    itemIcon(o,x+32,y+33,46);const tg=itemTag(p,o);if(tg){ctx.fillStyle='rgba(20,40,28,.9)';rr(x+34,y+3,28,16,6);ctx.fill();text(tg,x+48,y+15,10,'#7dffb0','center','800')}}
  if(top>0)text('▲ more',330,385,11,'#5d6a82','center','700');
  if((top+rowsV)*BAGC<items.length)text('▼ more',330,676,11,'#5d6a82','center','700');
  // loadout
  const M=mapOf(p),sk=z.foc==='slot'&&z.pick?(p.weapons.includes(z.pick)?slotOf(z.pick):'p'):null;
  const secs=[['m',`MELEE  ·  ${BL[M.melee]}  ·  D-pad ◀ ▶`,196],['r',`RANGED  ·  ${BL[M.ranged]}  ·  D-pad ▲ ▼`,320],['p','WORKBENCH  ·  parts bolted onto every ranged attack',444]];
  for(const [k,label,y0] of secs){const live=sk===k,dim=sk&&!live;ctx.globalAlpha=dim?.35:1;text(label,642,y0,12,live?'#ffd666':'#8f9bb0','left','800');
    const a=secArr(p,k);for(let s2=0;s2<3;s2++){const x=640+s2*196,y=y0+10,o=a[s2],cur=live&&z.si===s2,act=(k==='m'&&s2===p.am)||(k==='r'&&s2===p.ar);
      hit(x,y,186,92,()=>{if(z.foc==='slot'&&z.pick&&sk===k){placeItem(p,k,s2,z.pick);z.foc='bag';z.pick=null}else if(o){z.bi=Math.max(0,bagItems(p).findIndex(it=>(it.w||it.a)===o));z.pick=o;z.foc='slot';z.si=s2}});
      ctx.fillStyle=cur?'#2b3550':'#131822';rr(x,y,186,92,12);ctx.fill();if(cur){ctx.strokeStyle='#ffd666';ctx.lineWidth=2.5;ctx.stroke()}else if(act&&o){ctx.strokeStyle='rgba(122,167,255,.5)';ctx.lineWidth=1.5;ctx.stroke()}
      text((k==='m'?'M':k==='r'?'R':'P')+(s2+1),x+12,y+20,12,'#5d6a82','left','800');
      if(o){const io=k==='p'?{a:o}:{w:o};itemIcon(io,x+36,y+54,44);const nm=k==='p'?PARTS[o.type].n:o.name;text(fitT(nm,118,13),x+64,y+46,13,k==='p'?PARTS[o.type].c:'#e6ebf2','left','700');
        if(k!=='p')text(wStat(o),x+64,y+68,11,'#aeb8c8','left','600')}
      else text('empty',x+93,y+56,14,'#4d586b','center','700');
      if(cur&&z.pick){ctx.globalAlpha=.55+.3*Math.sin(G.time*6);itemIcon(k==='p'?{a:z.pick}:{w:z.pick},x+160,y+24,26);ctx.globalAlpha=1}}
    ctx.globalAlpha=1}
  ctx.fillStyle='#10141c';rr(640,560,580,56,12);ctx.fill();wrapT(partSummary(p),656,584,550,18,13,'#c8cfdb');
  return z.foc==='slot'?'◀ ▶ choose a slot     ✕ / A put it here (swaps if needed)     ○ / B cancel'
    :'◀ ▶ ▲ ▼ choose     ✕ / A equip     □ / X unequip     △ / Y drop on the floor     L2 / R2 other player     ○ / B resume';
}
function drawStats(p){
  const t=G.team;ctx.fillStyle='#10141c';rr(70,178,540,470,14);ctx.fill();rr(650,178,560,470,14);ctx.fill();
  text('TEAM BONUSES',92,206,13,'#5d6a82','left','800');let y=236,any=false;
  for(const k of POWKEYS){const c=t.counts[k];if(!c)continue;any=true;spr('pow_'+k,106,y-5,22);text(powLabel(k),130,y,16,POW[k].c,'left','800');text(`${POW[k].n} ×${c}`,590,y,13,'#8f9bb0','right','600');y+=32}
  if(!any)text('No power-ups yet. Step on a reward after a room is cleared.',92,y,14,'#4d586b');
  text((p.ghost?'GHOST':roleOf(p.role).n).toUpperCase(),672,206,13,PCOL[p.i],'left','800');
  text(`Health  ${p.hp} / ${p.maxHp}`,672,236,16,'#ff9aa8','left','700');
  const base={adv:2.2,grd:4.2,portal:.7,cactus:3.2,dillo:3}[p.role]||3,cd=base/(1+t.focus);
  text(`${roleOf(p.role).abil}:  recharges every ${Math.round(cd*10)/10}s`,672,264,16,roleOf(p.role).col,'left','700');
  text('THIS RUN',672,300,13,'#5d6a82','left','800');
  text(`Damage dealt  ${Math.round(p.st.dealt)}      Damage taken  ${p.st.taken}      Kills  ${p.st.kills}`,672,326,15,'#e6ebf2','left','700');
  if(p.killedBy)text('Last defeated by '+p.killedBy,672,350,14,'#ff9aa8','left','600');
  text('EQUIPPED',672,384,13,'#5d6a82','left','800');y=412;
  for(const w of p.eq.m.concat(p.eq.r)){spr('wpn_'+w.type,690,y-5,26);text(fitT(w.name,280,15),714,y,15,'#e6ebf2','left','700');text(wStat(w),1190,y,13,'#aeb8c8','right','600');y+=30}
  for(const a of p.peq){drawPart(a.type,690,y-5,24);text(PARTS[a.type].n,714,y,15,PARTS[a.type].c,'left','700');y+=30}
  return 'L1 / R1 tabs     L2 / R2 other player     ○ / B resume';
}
function drawMenuTab(z,p){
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
function drawPause(){
  const z=PZ(),p=G.players[z.pi]||G.players[0];
  ctx.fillStyle='rgba(6,8,12,.92)';ctx.fillRect(0,0,W,H);
  text('PAUSED',W/2,50,30,'#fff','center','800');text(`Dungeon ${G.dungeon}  ·  ${G.room.name}`,W/2,74,14,'#ffd666','center','700');
  const tw=200,x0=W/2-tw*1.5;
  PTABS.forEach((t,i)=>{hit(x0+i*tw+4,88,tw-8,34,()=>{z.tab=i;z.cur=0;z.conf=false;z.foc='bag';z.pick=null});const on=i===z.tab;ctx.fillStyle=on?'#243049':'#131822';rr(x0+i*tw+4,88,tw-8,34,10);ctx.fill();if(on){ctx.strokeStyle='#7aa7ff';ctx.lineWidth=2;ctx.stroke()}
    text(t,x0+i*tw+tw/2,111,16,on?'#fff':'#8f9bb0','center','800')});
  text('◀ L1 / LB',x0-14,111,13,'#5d6a82','right','700');text('R1 / RB ▶',x0+tw*3+14,111,13,'#5d6a82','left','700');
  const col=PCOL[p.i],np=G.players.length;if(np>1){hit(W/2-190,132,190,30,()=>{z.pi=(z.pi+np-1)%np;z.bi=0;z.foc='bag';z.pick=null});hit(W/2,132,190,30,()=>{z.pi=(z.pi+1)%np;z.bi=0;z.foc='bag';z.pick=null})}ctx.fillStyle='#131822';rr(W/2-190,132,380,30,15);ctx.fill();
  text(`P${p.i+1}  ·  ${p.ghost?'Ghost':roleOf(p.role).n}`,W/2,153,15,col,'center','800');
  if(G.players.length>1){text('◀ L2',W/2-170,153,12,'#5d6a82','left','700');text('R2 ▶',W/2+170,153,12,'#5d6a82','right','700')}
  const foot=z.tab===0?drawEquip(z,p):z.tab===1?drawStats(p):drawMenuTab(z,p);
  text(foot,W/2,700,13,'#8f9bb0','center','600');
  if(G.toast){ctx.font='700 15px system-ui';const tw2=ctx.measureText(G.toast.txt).width+40;ctx.fillStyle='rgba(30,50,36,.95)';rr(W/2-tw2/2,640,tw2,30,15);ctx.fill();text(G.toast.txt,W/2,661,15,'#7dffb0','center','700')}
}
function drawRecap(){
  ctx.fillStyle='rgba(6,8,12,.88)';ctx.fillRect(0,0,W,H);hit(0,0,W,H,()=>toLobby());
  text('THE SPARK GOES OUT',W/2,130,48,'#fff','center','800');
  text(`You reached Dungeon ${G.dungeon} and scrapped ${G.kills} guardians in ${Math.floor(G.time/60)}m ${Math.floor(G.time%60)}s`,W/2,170,18,'#ffd666','center','700');
  const ps=G.players,top=ps.reduce((a,b)=>b.st.dealt>a.st.dealt?b:a,ps[0]),tk=ps.reduce((a,b)=>b.st.taken>a.st.taken?b:a,ps[0]);
  ps.forEach((p,i)=>{const y=200+i*92,x=240,w=800;ctx.fillStyle='#131822';rr(x,y,w,80,12);ctx.fill();ctx.fillStyle=PCOL[p.i];ctx.fillRect(x,y+8,5,64);
    text(`P${p.i+1}`,x+22,y+32,20,PCOL[p.i],'left','800');text(roleOf(p.role).n,x+66,y+32,18,'#fff','left','800');
    text(`Dealt ${Math.round(p.st.dealt)}     Took ${p.st.taken}     Kills ${p.st.kills}`,x+22,y+60,15,'#c8cfdb','left','700');
    text(p.killedBy?'Defeated by '+p.killedBy:'Still standing',x+w-20,y+32,15,p.killedBy?'#ff9aa8':'#7dffb0','right','700');
    const badges=[];if(ps.length>1&&p===top&&p.st.dealt>0)badges.push(['MOST DAMAGE','#ffd666']);if(ps.length>1&&p===tk&&p.st.taken>0)badges.push(['TOOK THE MOST','#ff9aa8']);
    badges.forEach(([b,c],k)=>{const bx=x+w-20-k*150;ctx.fillStyle='rgba(255,255,255,.06)';rr(bx-140,y+46,140,24,12);ctx.fill();text(b,bx-70,y+63,12,c,'center','800')})});
  const yb=200+ps.length*92+30;
  text('△ / Y or Options / Menu:  try again',W/2,yb,18,'#e6ebf2','center','700');
  text(legacy()?`Legacy sparks: ${legacy()} free power-up${legacy()>1?'s':''} next run`:'Clear 2 dungeons in total to earn a Legacy spark',W/2,yb+30,15,'#ffd666','center','600');
}
function drawOverlay(title,lines){
  ctx.fillStyle='rgba(6,8,12,.8)';ctx.fillRect(0,0,W,H);text(title,W/2,270,56,'#fff','center','800');
  lines.forEach((l,i)=>text(l,W/2,330+i*32,i===0?18:17,i===0?'#ffd666':'#d5dbe6','center',i===0?'700':'600'));
}
function draw(){
  LS.hits=[];ctx.setTransform(cv.width/W,0,0,cv.height/H,0,0);ctx.textBaseline='alphabetic';
  if(mode==='lobby'||!G){drawLobby();netDraw();return}
  ctx.fillStyle='#0b0e14';ctx.fillRect(0,0,W,H);ctx.save();if(G.shake>0&&mode==='play')ctx.translate(rand(-1,1)*G.shake*7,rand(-1,1)*G.shake*7);drawRoom();ctx.restore();
  if(G.hurtFlash>0){const g=ctx.createRadialGradient(W/2,H/2,H*.35,W/2,H/2,H*.8);g.addColorStop(0,'rgba(255,0,30,0)');g.addColorStop(1,`rgba(255,0,30,${G.hurtFlash*.5})`);ctx.fillStyle=g;ctx.fillRect(0,96,W,H-96)}
  drawYRings();drawHUD();if(NET.role)text(NET.role==='host'?`online ${NET.code} · ${NET.cn} connected`:`online · ping ${NET.ping!=null?NET.ping:'?'} ms`,12,H-8,10,'#4f8f6a');text('build '+(LS.version||'dev'),W-12,H-6,9,'#3d4759','right');
  if(G.map&&mode==='play')drawMap();
  if(mode==='pause')drawPause();
  if(mode==='over'){drawRecap();return}
  if(mode==='over')drawOverlay('THE SPARK GOES OUT',[`You reached Dungeon ${G.dungeon} and scrapped ${G.kills} guardians in ${Math.floor(G.time/60)}m ${Math.floor(G.time%60)}s`,'△ / Y or Options / Menu:  try again',legacy()?`Legacy sparks: ${legacy()} free power-up${legacy()>1?'s':''} next run`:'Clear 2 dungeons in total to earn a Legacy spark']);
}
/* ---------------- hot swap: state hand-off and migration ---------------- */
/* ---------------- online play (Dec 11) ----------------
   One player hosts: their device runs the whole game. Friends join with a 5-digit code and only send
   their buttons; the host streams the game state back 20 times a second and each guest draws it,
   smoothing movement between updates. Phones and computers find each other through the free PeerJS
   service (peerjs.min.js); after that the data goes directly between the devices. */
const NET=LS.net||(LS.net={});
fill(NET,{role:null,peer:null,code:'',conns:{},cn:0,hc:null,st:'',err:'',ui:null,sel:0,entry:'',my:null,sq:[],q:[],pre:'',snap:null,dv:{},act:{},wc:{},kp:{}});
if(!NET.cid){NET.cid=loadJ('lastspark_cid',null)||Math.random().toString(36).slice(2,10);storeJ('lastspark_cid',NET.cid)}
const NID=LS.nid||(LS.nid={m:new WeakMap(),n:2});
const NETPFX='lastspark1-';
function netOpts(){const q=new URLSearchParams(location.search).get('peer');if(!q)return {};const [h,pt]=q.split(':');return {host:h,port:+pt||9000,path:'/',secure:false}}
function netLib(cb){if(window.Peer)return cb();if(NET.loading){NET.loading.push(cb);return}NET.loading=[cb];
  const s=document.createElement('script');s.src='peerjs.min.js?v=155';s.onload=()=>{const l=NET.loading||[];NET.loading=null;l.forEach(f=>f())};
  s.onerror=()=>{NET.loading=null;NET.err='Could not load the online play code. Check your internet connection.';NET.st=''};document.head.appendChild(s)}
// "Your connection": how long a tiny request to the game's web host takes from this device (middle of 5 tries).
async function netMeasure(){if(NET.measuring)return;NET.measuring=true;const ts=[];
  try{for(let i=0;i<6;i++){const t=performance.now();await fetch('version.json?ping='+Math.random(),{cache:'no-store'}).then(r=>r.text());ts.push(performance.now()-t)}
    ts.shift();ts.sort((a,b)=>a-b);NET.my=Math.round(ts[ts.length>>1])}catch(e){}
  NET.measuring=false;NET.myAt=performance.now()}
function netStop(msg){
  const was=NET.role;try{NET.peer&&NET.peer.destroy()}catch(e){}
  for(const id in devs)if(devs[id].net)delete devs[id];
  if(was==='host')lobby.slots=lobby.slots.filter(s=>!/^n[a-z0-9]+_/.test(s.dev));
  Object.assign(NET,{role:null,peer:null,code:'',conns:{},cn:0,hc:null,st:'',snap:null,g:null,prevM:null,curM:null,rooms:null,act:{},lastS:null});
  if(was==='guest'){G=null;mode='lobby';lobby.slots=[];lobby.resume=false;LS.join={};LS.pz=null}
  NET.err=msg||''}
function netHost(){NET.err='';NET.st='starting';netLib(()=>{
  const code=String(10000+Math.random()*90000|0),P=new window.Peer(NETPFX+code,netOpts());NET.peer=P;
  P.on('open',()=>{if(NET.peer!==P)return;NET.role='host';NET.code=code;NET.st='open'});
  P.on('connection',c=>LS.netConn(c));
  P.on('disconnected',()=>{if(NET.peer===P)try{P.reconnect()}catch(e){}});
  P.on('error',e=>{if(NET.peer!==P)return;if(e.type==='unavailable-id'){try{P.destroy()}catch(_){}netHost()}
    else if(NET.role!=='host'){NET.peer=null;NET.st='';NET.err='Could not start hosting ('+e.type+'). Check your internet connection.'}})})}
function netJoin(code){NET.err='';NET.st='connecting';netLib(()=>{
  const P=new window.Peer(netOpts());NET.peer=P;const fail=m=>{if(NET.peer===P)NET.q.push(['fail',m])};
  P.on('open',()=>{const c=P.connect(NETPFX+code,{reliable:true,serialization:'raw',metadata:{cid:NET.cid,z:ZOK?1:0}});NET.hc=c;
    c.on('open',()=>{if(NET.peer!==P)return;NET.role='guest';NET.code=code;NET.st='open';NET.ui=null;NET.pre='n'+NET.cid+'_';NET.rx=performance.now()});
    c.on('data',d=>LS.netMsg(c,d));c.on('close',()=>fail('The host ended the game, or the connection dropped'));c.on('error',()=>fail('Connection problem'));
    setTimeout(()=>{if(NET.peer===P&&NET.role!=='guest')fail('No game answered that code')},15000)});
  P.on('error',e=>fail(e.type==='peer-unavailable'?'No game found with that code':'Could not connect ('+e.type+')'))})}
const ZOK=typeof CompressionStream!=='undefined'&&typeof DecompressionStream!=='undefined';
// compressed messages start with one byte: 0 = a snapshot (may be skipped if we fall behind), 1 = must keep
async function zpack(str,keep){const b=new Uint8Array(await new Response(new Blob([str]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()),o=new Uint8Array(b.length+1);o[0]=keep?1:0;o.set(b,1);return o.buffer}
function zunpack(buf){return new Response(new Blob([new Uint8Array(buf).subarray(1)]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()}
async function zpump(c){if(NET.zrun)return;NET.zrun=true;try{while(NET.zin&&NET.zin.length){const m=NET.zin.shift();try{const t=await zunpack(m);(NET.q||(NET.q=[])).push([c,JSON.parse(t)])}catch(e){}}}finally{NET.zrun=false}}
LS.netMsg=(c,m)=>{if(m&&typeof m==='object'&&(m instanceof ArrayBuffer||ArrayBuffer.isView(m))){if(m.byteLength>400000||m.byteLength<2)return;const u=m instanceof ArrayBuffer?m:m.buffer.slice(m.byteOffset,m.byteOffset+m.byteLength),zi=NET.zin||(NET.zin=[]);
    if(new Uint8Array(u)[0]===0)for(let i=zi.length-1;i>=0;i--)if(new Uint8Array(zi[i])[0]===0)zi.splice(i,1);zi.push(u);zpump(c);return}
  if(typeof m==='string'){if(m.length>400000)return;try{m=JSON.parse(m)}catch(e){return}}(NET.q||(NET.q=[])).push([c,m])};
function nsend(c,o){try{const dc=c.dataChannel;if(dc&&dc.bufferedAmount>300000&&o.t==='s')return false;c.send(JSON.stringify(o));return true}catch(e){return false}}
LS.netConn=function(c){
  const cid=String((c.metadata&&c.metadata.cid)||'').replace(/[^a-z0-9]/g,'').slice(0,12)||('x'+(Math.random()*1e6|0));
  if(Object.keys(NET.conns).length>=6){try{c.close()}catch(e){}return}
  const o={c,cid,pre:'n'+cid+'_',last:{},acc:{},info:{},rk:null,ping:null,rx:0,z:ZOK&&!!(c.metadata&&c.metadata.z)};
  const bye=()=>{if(NET.conns[c.connectionId]!==o)return;delete NET.conns[c.connectionId];NET.cn=Object.keys(NET.conns).length;
    for(const id in devs)if(devs[id].net===o.pre)delete devs[id];lobby.slots=lobby.slots.filter(s=>!s.dev.startsWith(o.pre))};
  c.on('open',()=>{NET.conns[c.connectionId]=o;o.rx=performance.now();NET.cn=Object.keys(NET.conns).length;nsend(c,{t:'hello',pre:o.pre})});
  c.on('data',d=>LS.netMsg(c,d));c.on('close',bye);c.on('error',bye)};
function netDrain(){const q=NET.q;if(!q||!q.length)return;NET.q=[];
  for(const [c,m] of q){if(c==='fail'){if(NET.role==='guest'||NET.st==='connecting'){netStop(m);NET.ui='join'}}else netHandle(c,m)}}
function netHandle(c,m){
  if(!m||typeof m!=='object')return;
  if(NET.role==='guest'){if(c!==NET.hc)return;NET.rx=performance.now();
    if(m.t==='s')netSnap(m);else if(m.t==='rooms'){try{NET.rooms=JSON.parse(m.rooms)}catch(e){}}else if(m.t==='ping'){NET.ping=m.ping;nsend(c,{t:'pong',ts:m.ts})}else if(m.t==='hello'&&typeof m.pre==='string')NET.pre=m.pre;
    return}
  if(NET.role!=='host')return;const o=NET.conns[c.connectionId];if(!o)return;o.rx=performance.now();
  if(m.t==='in'&&m.d&&typeof m.d==='object'){let n=0;
    for(const id in m.d){if(!/^[a-z0-9]{1,8}$/.test(id)||++n>4)continue;const s=m.d[id];if(!s||typeof s!=='object')continue;const cur={};
      for(const k in BLANK){const v=s[k];cur[k]=typeof BLANK[k]==='number'?clamp(+v||0,-1,1):!!v}
      o.last[id]=cur;const a=o.acc[id]||(o.acc[id]={});for(const k in cur)if(cur[k]===true)a[k]=true;
      o.info[id]={touch:!!(m.tc&&m.tc[id]),ps:!!(m.ps&&m.ps[id])}}}
  else if(m.t==='tap'){const x=+m.x,y=+m.y,hs=LS.hits||[],dv=o.pre+(m.dev==='kb'?'kb':'touch');if(!devs[dv])return;
    for(let i=hs.length-1;i>=0;i--){const h=hs[i];if(!h.local&&x>=h.x&&x<=h.x+h.w&&y>=h.y&&y<=h.y+h.h){try{h.f(dv)}catch(e){console.error(e)}snd(560,.04,'triangle',.03);break}}}
  else if(m.t==='set'){if(m.k==='ctsign'||m.k==='cal'){tset(o.pre+'touch')[m.k]=m.k==='cal'?!!m.v:(m.v<0?-1:1);storeJ('lastspark_meta',meta)}}
  else if(m.t==='pong'){o.ping=Math.max(0,Math.round(performance.now()-(+m.ts||0)))}
}
// host: remote controllers show up as ordinary devices, so the rest of the game needs no special cases
function netDevs(){
  if(NET.role!=='host')return;const now=performance.now();
  for(const k in NET.conns){const o=NET.conns[k];if(o.rx&&now-o.rx>12000){try{o.c.close()}catch(e){}continue}
    for(const id in o.last){const nid=o.pre+id,d=devs[nid]||(devs[nid]={id:nid,cur:BLANK,prev:BLANK,net:o.pre});
      d.touch=o.info[id].touch;d.ps=o.info[id].ps;d.prev=d.cur;d.cur=Object.assign({},o.last[id],o.acc[id]);o.acc[id]={}}}
}
// state -> compact JSON. Every object gets a stable id (_i) so guests can match it between updates;
// repeat references become {_r:id}; weapons shrink to [type, mod, tier] and are rebuilt on the guest.
function nenc(v,seen){
  if(v===null||v===undefined)return null;const t=typeof v;
  if(t==='number')return Number.isInteger(v)?v:Math.round(v*100)/100;
  if(t==='string'||t==='boolean')return v;if(t!=='object')return undefined;
  if(Array.isArray(v)){const a=new Array(v.length);for(let i=0;i<v.length;i++){const r=nenc(v[i],seen);a[i]=r===undefined?null:r}return a}
  if(ArrayBuffer.isView(v)||v instanceof Set||v instanceof Map)return undefined;
  let id=NID.m.get(v);if(!id){id=NID.n++;NID.m.set(v,id)}
  if(seen.has(id))return {_r:id};seen.add(id);
  if(typeof v.type==='string'&&v.name&&'cd' in v&&WPN[v.type])return {_i:id,_w:[v.type,v.mod||null,v.tier|0],t:Math.round((v.t||0)*100)/100,flip:v.flip||1};
  const o={_i:id};for(const k in v){const r=nenc(v[k],seen);if(r!==undefined)o[k]=r}return o;
}
function ndec(v,map){
  if(v===null||typeof v!=='object')return v;
  if(Array.isArray(v)){for(let i=0;i<v.length;i++)v[i]=ndec(v[i],map);return v}
  if(v._r)return map[v._r]||null;
  if(v._w){const key=v._w.join('|');let c=NET.wc[v._i];if(!c||c.key!==key)c=NET.wc[v._i]={key,w:makeWeapon(v._w[0],v._w[1],v._w[2])};c.w.t=v.t;c.w.flip=v.flip;c.at=performance.now();map[v._i]=c.w;return c.w}
  map[v._i]=v;for(const k in v)if(k!=='_i')v[k]=ndec(v[k],map);return v;
}
function netHostFrame(){
  if(NET.role!=='host'||!NET.cn){if(NET.sq.length)NET.sq=[];return}
  const now=performance.now();
  if(now-(NET.pt||0)>1000){NET.pt=now;for(const k in NET.conns)nsend(NET.conns[k].c,{t:'ping',ts:now,ping:NET.conns[k].ping})}
  if(now-(NET.lt||0)<48)return;NET.lt=now;
  const seen=new Set();let g=null,rk=null;
  if(G){rk=JSON.stringify(G.rooms,(k,v)=>k==='temps'?undefined:v);
    const top=Object.assign({},G);delete top.rooms;delete top.room;delete top.flow;top.temps=G.room?G.room.temps:[];NID.m.set(top,1);g=nenc(top,seen)}
  const pz=mode==='pause'&&LS.pz?nenc(LS.pz,seen):null,dv={};for(const id in devs)dv[id]={touch:!!devs[id].touch,ps:!!devs[id].ps};
  const pl=[];for(const k in NET.conns)pl.push(NET.conns[k].ping);
  const base={t:'s',g,pz,mode,lobby:{slots:lobby.slots,resume:lobby.resume},join:LS.join||{},meta,save:saveData?{dungeon:saveData.dungeon,room:saveData.room}:null,snd:NET.sq.slice(0,24),dv,n:NET.cn,pl,hc:NET.my};
  const str=JSON.stringify(base),zs=[],busy=o=>{const dc=o.c.dataChannel;return !!(dc&&dc.bufferedAmount>300000)};
  const raw=(o,x)=>{try{o.c.send(x)}catch(e){}};let chain=NET.zc||Promise.resolve();
  for(const k in NET.conns){const o=NET.conns[k];
    if(rk!==null&&o.rk!==rk){o.rk=rk;NET.rkN=(NET.rkN||0)+1;const rs=JSON.stringify({t:'rooms',rooms:rk});if(o.z)chain=chain.then(()=>zpack(rs,true)).then(b=>raw(o,b));else raw(o,rs)}
    if(busy(o))continue;if(o.z){if(!NET.zbusy)zs.push(o)}else raw(o,str)}
  if(zs.length){NET.zbusy=true;chain=chain.then(()=>zpack(str)).then(b=>{NET.txZ=(NET.txZ||0)+b.byteLength;NET.txZN=(NET.txZN||0)+1;for(const o of zs)raw(o,b)}).finally(()=>{NET.zbusy=false})}
  NET.zc=chain.catch(()=>{});
  NET.sq=[];NET.last=base;NET.txB=(NET.txB||0)+str.length;NET.txN=(NET.txN||0)+1;
}
function netSnap(m){
  if(m.g){if(!NET.rooms)return;const map={},g=ndec(m.g,map);m.pz=m.pz?ndec(m.pz,map):null;
    g.rooms=NET.rooms;g.room=g.rooms[g.roomIdx]||g.rooms[0];if(!g.room)return;g.room.temps=g.temps||[];
    for(const id in map){const o=map[id];if(o&&typeof o.x==='number'&&typeof o.y==='number'){o._x=o.x;o._y=o.y}}
    g._t=g.time;NET.prevM=NET.curM;NET.curM=map;NET.g=g}
  else{NET.g=null;NET.curM=NET.prevM=null}
  const now=performance.now();NET.iv=clamp(now-(NET.at||now-50),30,200);NET.at=now;NET.snap=m;NET.dv=m.dv||{};
  if(Array.isArray(m.snd))for(const s of m.snd.slice(0,24))if(Array.isArray(s))snd(+s[0]||200,+s[1]||.08,String(s[2]||'square'),Math.min(.1,+s[3]||.05),+s[4]||0);
  if(now-(NET.wcT||0)>20000){NET.wcT=now;for(const k in NET.wc)if(now-NET.wc[k].at>20000)delete NET.wc[k]}
}
function netSendInput(){
  const c=NET.hc;if(!c||!c.open)return;const d={},tc={},ps={};
  for(const id in devs){const v=devs[id];if(v.net)continue;let on=false;for(const k in v.cur)if(v.cur[k]){on=true;break}
    if(on||id==='touch')NET.act[id]=1;if(!NET.act[id])continue;d[id]=NET.ui?BLANK:v.cur;if(v.touch)tc[id]=1;if(v.ps)ps[id]=1}
  const s=JSON.stringify(d),now=performance.now();if(s===NET.lastS&&now-(NET.lastT||0)<400)return;NET.lastS=s;NET.lastT=now;nsend(c,{t:'in',d,tc,ps})
}
function netGuestFrame(){
  readDevs();netSendInput();const m=NET.snap,now=performance.now();
  if(now-(NET.rx||now)>12000){NET.q.push(['fail','Lost the connection to the host']);return}
  if(!m){G=null;mode='lobby';return}
  mode=m.mode;lobby.slots=(m.lobby&&m.lobby.slots)||[];lobby.resume=!!(m.lobby&&m.lobby.resume);LS.pz=m.pz||LS.pz;LS.join=m.join||{};
  G=NET.g;if(!G){mode='lobby';return}
  const a=clamp((now-NET.at)/NET.iv,0,1),pm=NET.prevM||{};
  for(const id in NET.curM){const o=NET.curM[id];if(!o||o._x===undefined)continue;const p=pm[id];
    if(p&&p._x!==undefined&&Math.abs(o._x-p._x)+Math.abs(o._y-p._y)<150){o.x=p._x+(o._x-p._x)*a;o.y=p._y+(o._y-p._y)*a}else{o.x=o._x;o.y=o._y}}
  const pg=pm[1];if(pg&&pg._t!==undefined&&G._t>=pg._t&&G._t-pg._t<.5)G.time=pg._t+(G._t-pg._t)*a;
}
function tset(id){const t=meta.tset||(meta.tset={});return t[id]||(t[id]={})}
function myTouch(){return NET.role==='guest'?NET.pre+'touch':'touch'}
function devTouch(id){return NET.role==='guest'?!!(NET.dv[id]&&NET.dv[id].touch):!!(devs[id]&&devs[id].touch)}
function setT(k,v){if(NET.role==='guest')nsend(NET.hc,{t:'set',k,v});else{tset('touch')[k]=v;storeJ('lastspark_meta',meta)}}
function netLink(){return location.origin+location.pathname+'?join='+NET.code}
function netCopy(){const u=netLink();try{if(LS.isTouch&&navigator.share)navigator.share({title:'Last Spark',text:'Join my Last Spark game with code '+NET.code,url:u}).catch(()=>{});
  else navigator.clipboard.writeText(u).then(()=>{NET.copied=performance.now()}).catch(()=>{})}catch(e){}}
function netOpen(){NET.ui=NET.role==='guest'?'leave':NET.role==='host'||NET.st==='starting'?'host':'menu';NET.sel=0;if(NET.ui==='menu')NET.err='';
  if(NET.my==null||performance.now()-(NET.myAt||0)>30000)netMeasure();snd(500,.05,'triangle',.04)}
function netKey(k){if(k==='del')NET.entry=NET.entry.slice(0,-1);else if(k==='ok'){if(NET.entry.length===5&&NET.st!=='connecting')netJoin(NET.entry)}else if(NET.entry.length<5)NET.entry+=k;snd(520,.03,'triangle',.03)}
const NETPAD=['1','2','3','4','5','6','7','8','9','del','0','ok'];
// the online screens: only in hero select. Returns true while one is open (it then owns the buttons).
function netUI(){
  const kd=c=>{const v=!!keys[c],p=NET.kp[c];NET.kp[c]=v;return v&&!p};
  const P=k=>{for(const id in devs){const d=devs[id];if(!d.net&&pressed(d,k))return true}return false};
  let nx=0,ny=0;for(const id in devs){const d=devs[id];if(d.net)continue;const n=navEdge(d);nx=nx||n.x;ny=ny||n.y}
  const digits=[];for(let i=0;i<10;i++)if(kd('Digit'+i)||kd('Numpad'+i))digits.push(''+i);const bk=kd('Backspace'),kc=kd('KeyC');
  if(mode!=='lobby'){NET.ui=null;return false}
  if(!NET.ui){if(P('SEL')){netOpen();return true}return false}
  const A=P('A'),B=P('B'),S=P('START'),SEL=P('SEL');
  if(NET.ui==='menu'){if(nx)NET.sel=(NET.sel+nx+2)%2;
    if(A){if(NET.sel===0){NET.ui='host';netHost()}else{NET.ui='join';NET.entry='';NET.sel=0;NET.err=''}}else if(B||SEL)NET.ui=null}
  else if(NET.ui==='host'){if(B){netStop();NET.ui='menu'}else if(A||S||SEL)NET.ui=null;else if(kc)netCopy()}
  else if(NET.ui==='join'){
    if(nx)NET.sel=clamp((NET.sel%3)+nx,0,2)+(NET.sel/3|0)*3;if(ny)NET.sel=clamp((NET.sel/3|0)+ny,0,3)*3+NET.sel%3;
    for(const dg of digits)netKey(dg);if(bk||P('X'))netKey('del');
    if(A)netKey(NETPAD[NET.sel]);else if(S)netKey('ok');else if(B||SEL){if(NET.st==='connecting')netStop();NET.ui='menu';NET.sel=1}}
  else if(NET.ui==='leave'){if(A){netStop();NET.ui=null}else if(B||SEL)NET.ui=null}
  return true;
}
function netDraw(){
  const now=performance.now(),myms=NET.my!=null?NET.my+' ms':'measuring…',gp=NET.ping!=null?NET.ping+' ms':'…';
  if(!NET.ui){
    const lab=NET.role==='host'?`ONLINE  ·  code ${NET.code}  ·  ${NET.cn} friend${NET.cn===1?'':'s'} connected`:NET.role==='guest'?`ONLINE  ·  game ${NET.code}  ·  ping ${gp}`:'PLAY ONLINE';
    ctx.font='800 14px system-ui,sans-serif';const w=ctx.measureText(lab).width+36,x=W-22-w,y=20;
    hit(x-6,y-6,w+12,44,()=>netOpen(),true);ctx.fillStyle=NET.role?'#1d2a1f':'#182233';rr(x,y,w,32,16);ctx.fill();ctx.strokeStyle=NET.role?'#7dffb0':'#7aa7ff';ctx.lineWidth=2;ctx.stroke();
    text(lab,x+w/2,y+21,14,NET.role?'#7dffb0':'#cfe0ff','center','800');text(LS.isTouch?'tap for online play':'Select (or M): online play',x+w/2,y+48,11,'#5d6a82','center','700');return}
  LS.hits=[];ctx.fillStyle='rgba(6,8,12,.94)';ctx.fillRect(0,0,W,H);
  const conn=()=>{text('YOUR CONNECTION',W/2,560,12,'#5d6a82','center','800');text(myms,W/2,592,28,NET.my==null?'#8f9bb0':NET.my<60?'#7dffb0':NET.my<140?'#ffd666':'#ff9aa8','center','800');
    text('Compare this number with your friends. Whoever has the lowest should host.',W/2,618,14,'#aeb8c8','center','600')};
  if(NET.ui==='menu'){
    text('PLAY ONLINE',W/2,150,44,'#fff','center','800');text('One of you hosts and shares a code. Everyone else joins with it. Up to 4 heroes in total.',W/2,186,16,'#aeb8c8','center','600');
    [['HOST A GAME','Get a code to share.','The game runs on your device.'],['JOIN A GAME','Type the code a friend','gave you.']].forEach((c,i)=>{const x=W/2-330+i*340,y=240,on=NET.sel===i;
      hit(x,y,320,220,()=>{NET.sel=i;if(i===0){NET.ui='host';netHost()}else{NET.ui='join';NET.entry='';NET.sel=0;NET.err=''}},true);
      ctx.fillStyle=on?'#243049':'#131822';rr(x,y,320,220,16);ctx.fill();if(on){ctx.strokeStyle='#7aa7ff';ctx.lineWidth=3;ctx.stroke()}
      text(c[0],x+160,y+92,28,'#fff','center','800');text(c[1],x+160,y+130,15,'#aeb8c8','center','600');text(c[2],x+160,y+152,15,'#aeb8c8','center','600')});
    conn();text(LS.isTouch?'Tap a card     BACK closes':'◀ ▶ choose     ✕ / A select     ○ / B close',W/2,676,14,'#8f9bb0','center','600')}
  else if(NET.ui==='host'){
    text('HOSTING',W/2,120,36,'#fff','center','800');
    if(NET.st!=='open'){text(NET.err||'Getting a code…',W/2,300,24,NET.err?'#ff9aa8':'#aeb8c8','center','700')}
    else{text('SHARE THIS CODE',W/2-150,196,13,'#5d6a82','center','800');ctx.shadowColor='#49c6ff';ctx.shadowBlur=18;text(NET.code.split('').join(' '),W/2-150,290,92,'#eaf8ff','center','800');ctx.shadowBlur=0;
      ctx.fillStyle='#131822';rr(W/2+130,170,250,140,14);ctx.fill();text('YOUR CONNECTION',W/2+255,202,12,'#5d6a82','center','800');
      text(myms,W/2+255,250,36,NET.my==null?'#8f9bb0':NET.my<60?'#7dffb0':NET.my<140?'#ffd666':'#ff9aa8','center','800');text('lowest number should host',W/2+255,284,13,'#aeb8c8','center','600');
      const cp=now-(NET.copied||-1e9)<2000;hit(W/2-380,326,760,44,()=>netCopy(),true);ctx.fillStyle='#10141c';rr(W/2-380,326,760,44,10);ctx.fill();
      text(cp?'Link copied':netLink().replace(/^https?:\/\//,''),W/2,354,16,cp?'#7dffb0':'#cfe0ff','center','700');text(LS.isTouch?'tap the link to share it':'press C to copy the link (opening it joins without typing the code)',W/2,392,12,'#5d6a82','center','700');
      const cs=Object.values(NET.conns);text(cs.length?'CONNECTED FRIENDS':'Waiting for friends to join…',W/2,440,13,cs.length?'#5d6a82':'#aeb8c8','center','800');
      cs.forEach((o,i)=>text(`Friend ${i+1}     ping ${o.ping!=null?o.ping+' ms':'…'}`,W/2,468+i*24,16,'#7dffb0','center','700'));
      text('Keep this game on screen: if the host\'s screen sleeps or the tab is hidden, the game stops for everyone.',W/2,640,13,'#8f9bb0','center','600')}
    text(LS.isTouch?'OK: go pick heroes (keeps hosting)     BACK: stop hosting':'✕ / A: go pick heroes (keeps hosting)     ○ / B: stop hosting',W/2,676,14,'#8f9bb0','center','600')}
  else if(NET.ui==='join'){
    text('JOIN A GAME',W/2,96,36,'#fff','center','800');
    for(let i=0;i<5;i++){const x=W/2-190+i*78;ctx.fillStyle='#131822';rr(x,120,64,78,10);ctx.fill();ctx.strokeStyle=i===NET.entry.length?'#7aa7ff':'#353e4f';ctx.lineWidth=2;ctx.stroke();text(NET.entry[i]||'',x+32,176,48,'#eaf8ff','center','800')}
    text(NET.st==='connecting'?'Connecting…':NET.err||'Type the 5-digit code from the host',W/2,226,15,NET.err&&NET.st!=='connecting'?'#ff9aa8':'#aeb8c8','center','700');
    NETPAD.forEach((k,i)=>{const x=W/2-150+(i%3)*104,y=244+(i/3|0)*70,on=NET.sel===i,ok=k==='ok';hit(x,y,92,60,()=>{NET.sel=i;netKey(k)},true);
      ctx.fillStyle=on?'#243049':'#131822';rr(x,y,92,60,10);ctx.fill();if(on){ctx.strokeStyle='#7aa7ff';ctx.lineWidth=2;ctx.stroke()}
      text(k==='del'?'⌫':ok?'JOIN':k,x+46,y+40,ok?20:28,ok?(NET.entry.length===5?'#7dffb0':'#4d586b'):'#fff','center','800')});
    conn();text(LS.isTouch?'Tap the numbers, then JOIN     BACK: cancel':'Type the numbers, or ◀ ▶ ▲ ▼ and ✕ / A     Options / Enter: join     ○ / B: back',W/2,676,14,'#8f9bb0','center','600')}
  else{text('LEAVE THIS ONLINE GAME?',W/2,300,36,'#fff','center','800');text(`You are in game ${NET.code}.  Ping ${gp}`,W/2,344,18,'#aeb8c8','center','600');
    text(LS.isTouch?'OK: leave     BACK: stay':'✕ / A: leave     ○ / B: stay',W/2,420,20,'#ffd666','center','700')}
}
if(!LS.netBye){LS.netBye=1;addEventListener('pagehide',()=>{try{LS.net.peer&&LS.net.peer.destroy()}catch(e){}})}
{const jc=new URLSearchParams(location.search).get('join');if(jc&&/^\d{5}$/.test(jc)&&!NET.auto){NET.auto=1;NET.ui='join';NET.entry=jc;netMeasure();netJoin(jc)}}
function pull(){if('G' in LS)G=LS.G;if(LS.mode)mode=LS.mode;if(LS.meta)meta=LS.meta;if('saveData' in LS)saveData=LS.saveData}
function push(){LS.G=G;LS.mode=mode;LS.meta=meta;LS.saveData=saveData}
function fill(o,d){for(const k in d)if(o[k]===undefined)o[k]=d[k]&&typeof d[k]==='object'?JSON.parse(JSON.stringify(d[k])):d[k]}
// Every field a running game might be missing after an update gets a default here.
const RUN_DEFAULTS={portals:[],fx:[],beams:[],pickups:[],shots:[],swings:[],kills:0,bonus:0,shake:0,freeze:0,hurtFlash:0,gather:0,map:false,toast:null,banner:null};
const PLAYER_DEFAULTS={hurtT:0,deadT:0,atkAnim:'slash',ball:0,parts:[],peq:[],st:{dealt:0,taken:0,kills:0},killedBy:null,am:0,ar:0,yHold:0,yDone:false,last:'m',portalLock:null,burn:0,burnT:1,atkT:0,moving:false,abil:0,abilMax:1,inv:0,kx:0,ky:0,dash:0,dashA:0,walk:0,air:0,jumpBase:0,gh:0};
const ENEMY_DEFAULTS={walk:0,corrode:0,lastBy:-1,element:null,poison:0,poisonT:0,burn:0,burnT:0,slow:0,hes:2,trailT:0,hzcd:0,alpha:1,kx:0,ky:0,flash:0,hop:0,cds:{},cdm:1,dmgB:0,air:0,jumpBase:0,gh:0,state:'rest',t:.5};
const LOOK_DEFAULTS={hue:0,sides:6,legs:4,panels:[0,2,4],bolts:4,rot:0,eye:1,ant:false};
const ROOM_DEFAULTS={temps:[],enc:[],cleared:false,wdrop:false};
function migrate(why){
  pull();if(!G)return;
  fill(G,RUN_DEFAULTS);G.team=G.team||newTeam();fill(G.team,newTeam());
  for(const R of G.rooms){fill(R,ROOM_DEFAULTS);if(!R.rp)addRamps(R)}G.flow=null;if(LS.pz)LS.pz.tab=(LS.pz.tab|0)%3;
  for(const p of G.players){fill(p,PLAYER_DEFAULTS);
    const old=p.weapons,ei=p.eq?{m:p.eq.m.map(w=>old.indexOf(w)),r:p.eq.r.map(w=>old.indexOf(w))}:null;
    p.weapons=old.map(w=>{if(!WPN[w.type])return w;const n=makeWeapon(w.type,w.mod,w.tier);n.t=w.t||0;n.flip=w.flip||1;return n});
    p.eq=ei?{m:ei.m.map(i=>p.weapons[i]).filter(Boolean),r:ei.r.map(i=>p.weapons[i]).filter(Boolean)}:null;fixLoadout(p,!ei)}
  for(const e of G.enemies){fill(e,ENEMY_DEFAULTS);e.look=e.look||{};fill(e.look,LOOK_DEFAULTS);
    e.atk=(e.atk||[]).filter(a=>ATK[a]);for(const a of e.atk)if(e.cds[a]==null)e.cds[a]=1;
    if(e.cur&&!ATK[e.cur]){e.state='rest';e.t=.5;e.cur=null}}
  for(const k of G.pickups)if(k.kind==='wpn'&&k.wp&&WPN[k.wp.type])k.wp=makeWeapon(k.wp.type,k.wp.mod,k.wp.tier);
  G.swings=[]; // in-flight swings point at old weapon objects
  push();
}
function sim(dt){netDrain();if(NET.role==='guest'){netGuestFrame();netUI()}else{update(dt);netHostFrame()}}
function drawMouseExtras(){
  const kbP=mode==='play'&&G&&G.players.some(q=>/(^|_)kb$/.test(q.dev));try{cv.style.cursor=kbP&&!G.map?'crosshair':'default'}catch(e){}
  if(LS.isTouch||mode==='play'||NET.ui||LS.fsHelp||isFull())return;const b=FSB;
  hit(b.x-b.r,b.y-b.r,b.r*2,b.r*2,()=>goFull(),true);ctx.globalAlpha=.7;ctx.fillStyle='rgba(20,26,36,.7)';ctx.beginPath();ctx.arc(b.x,b.y,b.r,0,TAU);ctx.fill();ctx.strokeStyle='#ffd666';ctx.lineWidth=2;ctx.stroke();
  ctx.lineWidth=2.5;const q=8,e=4;for(const [sx,sy] of [[-1,-1],[1,-1],[-1,1],[1,1]]){ctx.beginPath();ctx.moveTo(b.x+sx*q,b.y+sy*(q-e));ctx.lineTo(b.x+sx*q,b.y+sy*q);ctx.lineTo(b.x+sx*(q-e),b.y+sy*q);ctx.stroke()}
  ctx.globalAlpha=1;if(mode==='lobby')text('full screen (F)',b.x,b.y+38,12,'#ffd666','center','700')}
function paint(){const g=NET.role==='guest'&&NET.snap,km=meta,ks=saveData;if(g){meta=g.meta||meta;saveData=g.save||null}try{draw();if(LS.isTouch)drawTouch();else drawMouseExtras()}finally{meta=km;saveData=ks}}
function drawFsHelp(){if(!LS.fsHelp)return;ctx.setTransform(cv.width/W,0,0,cv.height/H,0,0);
  ctx.fillStyle='rgba(6,8,12,.95)';ctx.fillRect(0,0,W,H);text('PLAY FULL SCREEN',W/2,170,44,'#fff','center','800');
  const ios=/iPhone|iPod/.test(navigator.userAgent)||(/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1);
  const lines=ios?['iPhone does not let websites go full screen, but you can install the game:','1.  Tap the Share button  (the square with an arrow, at the bottom or top of Safari)','2.  Choose  "Add to Home Screen"','3.  Open Last Spark from its new icon. It runs full screen with no browser bars.']
    :['This browser would not switch to full screen.','Open the browser menu (⋮) and choose  "Add to Home screen"  or  "Install app",','then start Last Spark from its icon. It runs full screen with no browser bars.'];
  lines.forEach((l,i)=>text(l,W/2,250+i*48,i===0?20:22,i===0?'#aeb8c8':'#e6ebf2','center',i===0?'600':'700'));
  text('Tap anywhere to close',W/2,600,18,'#8f9bb0','center','600')}
function tick(dt){pull();sim(dt);paint();if(LS.isTouch)drawFsHelp();push()}
// Test and demo hooks (browser console or playtest scripts):
//   __t.spawn({kind:'ram'})  __t.spawn({kind:'boss',pattern:'ring',seed:1})  __t.give(0,'whip','Frost',2)  __t.power('boots',1)
window.__t={get G(){return G},get mode(){return mode},lobby,devs,
  step(n,dt=1/60){pull();for(let i=0;i<n;i++)sim(dt);paint();if(LS.isTouch)drawFsHelp();push()},
  spawn(spec,x,y){pull();if(!G)return null;const e=mkEnemy(Object.assign({seed:Math.random()*1e6|0},spec),x||17*T,y||6*T);G.enemies.push(e);G.room.cleared=false;push();return e.name},
  give(i,type,mod,tier){pull();const p=G&&G.players[i];if(!p||!WPN[type])return null;const w=makeWeapon(type,mod||null,tier|0);addWeapon(p,w);push();return w.name},
  power(key,tier){pull();if(!G||!POW[key])return null;applyPower(key,tier|0);push();return POW[key].n},
  defs:{get KINDS(){return KINDS},get ATK(){return ATK},get WPN(){return WPN},get POW(){return POW}}};
return {tick,migrate};
