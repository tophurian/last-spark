# One-off patch: new enemies, elements, projectile and spell weapons (Dec 8 session).
import re, sys
p = sys.argv[1] if len(sys.argv) > 1 else 'game.js'
s = open(p).read()
def rep(a, b, cnt=1):
    global s
    if a not in s:
        raise SystemExit('MISSING: ' + a[:90])
    s = s.replace(a, b, cnt)

# ---------- weapons ----------
rep("const WKEYS=Object.keys(WPN);", r'''/* ---- projectile and spell weapons (Dec 8) ---- */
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
const WKEYS=Object.keys(WPN);''')

rep("    for(let i=0;i<n;i++){const a=p.face+(n>1?(i-(n-1)/2)*sp:0);",
    "    for(let i=0;i<n;i++){const a=p.face+(n>1?(i-(n-1)/2)*sp:0)+(w.wobble?rand(-w.wobble,w.wobble):0);")
rep("col,w,homing:w.homing,big:w.big,boom:bm,owner:p,t:0})}",
    "col,w,homing:w.homing,big:w.big,boom:bm,owner:p,t:0,look:w.look,split:w.split,kb:w.kb>110?w.kb:90})}")

# ---------- enemies, attacks, elements ----------
rep("const PARTNAME={charge:'Ram',pulse:'Pulse',shot:'Bolt',blink:'Phase'};", r'''Object.assign(KINDS,{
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
function hurtBy(e,p,d,sx,sy){if(hurt(p,d,sx,sy)&&e&&e.element)elHit(e.element,p)}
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
function enemyShot(e,a,spd,d,o){G.shots.push(Object.assign({x:e.x,y:e.y,vx:Math.cos(a)*spd,vy:Math.sin(a)*spd,dmg:d,friendly:false,r:6,life:3,col:elColor(e),el:e.element,hit:new Set()},o||{}))}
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
const PARTNAME={charge:'Ram',pulse:'Pulse',shot:'Bolt',blink:'Phase',snipe:'Snipe',nova:'Nova',mine:'Mine'};''')
rep("  const all=['charge','pulse','shot','blink'];for(let i=3;i>0;i--)", "  const all=['charge','pulse','shot','blink','snipe','nova','mine'];for(let i=all.length-1;i>0;i--)")
rep("if(d>=2)pool.push('hybrid','hybrid');", "if(d>=2)pool.push('hybrid','hybrid');pool.push('sniper','miner','splitter');if(d>=2||idx>=2)pool.push('spinner','shield');")
rep("    if(rng()<.2+d*.04)spec.trait=['Armored','Swift','Relentless'][rng()*3|0];",
    "    if(rng()<.2+d*.04)spec.trait=['Armored','Swift','Relentless'][rng()*3|0];\n    if(rng()<Math.min(.6,.12+d*.08))spec.element=ELKEYS[rng()*ELKEYS.length|0];")
rep("  return {kind:'boss',pattern,kiln,trait,extra,name:(kiln?'Kiln':PATNAME[pattern])+' Guardian',seed:rng()*1e6|0};",
    "  const element=kiln?'fire':d>=2&&rng()<.5?['fire','acid','storm'][rng()*3|0]:null;\n  return {kind:'boss',pattern,kiln,trait,extra,element,name:(kiln?'Kiln':PATNAME[pattern])+' Guardian',seed:rng()*1e6|0};")
rep("  e.trait=s.trait||null;e.cdm=1;", "  e.trait=s.trait||null;e.cdm=1;\n  e.element=s.element&&ENEL[s.element]?s.element:null;if(e.element&&!(e.boss&&e.kiln))e.name=ENEL[e.element].n+' '+e.name;")

# hurt() reports whether it landed
s = re.sub(r"function hurt\(p,d,sx,sy\)\{\n  if\(p\.ghost\|\|p\.inv>0\|\|p\.dash>0\)return;", "function hurt(p,d,sx,sy){\n  if(p.ghost||p.inv>0||p.dash>0)return false;", s, count=1)
rep("if(p.hp<=0){p.hp=0;p.ghost=true;fxText(p.x,p.y-44,'GHOST','#bcd');if(G.players.every(q=>q.ghost))gameOver()}\n}",
    "if(p.hp<=0){p.hp=0;p.ghost=true;fxText(p.x,p.y-44,'GHOST','#bcd');if(G.players.every(q=>q.ghost))gameOver()}\n  return true;\n}")

# enemy attacks use elements
rep("if(a==='pulse'){e.pr=e.kind==='surge'?95:110}", "if(a==='pulse'){e.pr=(e.kind==='surge'?95:110)*areaOf(e)}")
rep("    for(const p of tgs){const c=p.x/T|0,r=p.y/T|0;e.marks.push(...patternTiles(e.pattern,c,r,p.x-e.x,p.y-e.y));e.lobs.push({x:c*T+T/2,y:r*T+T/2})}",
    "    for(const p of tgs){const c=p.x/T|0,r=p.y/T|0;e.marks.push(...patternTiles(e.pattern,c,r,p.x-e.x,p.y-e.y));e.lobs.push({x:c*T+T/2,y:r*T+T/2})}\n    if(e.element==='fire'){const add=[];for(const m of e.marks)for(const [dc,dr] of [[1,0],[-1,0],[0,1],[0,-1]]){const c=m.c+dc,r=m.r+dr;if(c>=0&&r>=0&&c<COLS&&r<ROWS&&!e.marks.some(q=>q.c===c&&q.r===r)&&!add.some(q=>q.c===c&&q.r===r))add.push({c,r})}e.marks.push(...add)}")
rep("Math.hypot(p.x-b.cx,p.y-b.cy)<118)hurt(p,dmg(2),b.cx,b.cy);G.fx.push({k:'ring',x:b.cx,y:b.cy,r:118,t:.35,col:e.light});",
    "Math.hypot(p.x-b.cx,p.y-b.cy)<118*areaOf(e))hurtBy(e,p,dmg(2),b.cx,b.cy);G.fx.push({k:'ring',x:b.cx,y:b.cy,r:118*areaOf(e),t:.35,col:elColor(e)});if(e.element==='acid')acidAt(b.cx,b.cy,70);")
rep("Math.hypot(p.x-e.x,p.y-e.y)<e.pr+p.r*.5)hurt(p,dmg(4),e.x,e.y);G.fx.push({k:'ring',x:e.x,y:e.y,r:e.pr,t:.35,col:'#ffd23b'});",
    "Math.hypot(p.x-e.x,p.y-e.y)<e.pr+p.r*.5)hurtBy(e,p,dmg(4),e.x,e.y);G.fx.push({k:'ring',x:e.x,y:e.y,r:e.pr,t:.35,col:e.element?elColor(e):'#ffd23b'});if(e.element==='acid')acidAt(e.x,e.y,e.pr*.6);")
rep("G.shots.push({x:e.x,y:e.y,vx:Math.cos(a)*270,vy:Math.sin(a)*270,dmg:dmg(1),friendly:false,r:6,life:3,col:e.light})",
    "enemyShot(e,a,270,dmg(1))")
rep("if(e.marks.some(m=>m.c===c&&m.r===r))hurt(p,dmg(4))}", "if(e.marks.some(m=>m.c===c&&m.r===r))hurtBy(e,p,dmg(4))}\n        if(e.element==='acid')for(const m of e.marks)acidAt(m.c*T+T/2,m.r*T+T/2,0);")
rep("Math.hypot(p.x-e.x,p.y-e.y)<e.r+p.r+2)hurt(p,dmg(2),e.x,e.y);", "Math.hypot(p.x-e.x,p.y-e.y)<e.r+p.r+2)hurtBy(e,p,dmg(2),e.x,e.y);\n    if(e.element==='acid')acidAt(e.x,e.y,0);")
rep("Math.hypot(p.x-e.x,p.y-e.y)<e.r+p.r-2)hurt(p,dmg(e.contact),e.x,e.y);", "Math.hypot(p.x-e.x,p.y-e.y)<e.r+p.r-2)hurtBy(e,p,dmg(e.contact),e.x,e.y);")
rep("if(e.atk.includes('shot')&&!e.boss){if(td<170)", "if((e.atk.includes('shot')||e.atk.includes('snipe'))&&!e.boss){if(td<170)")
rep("    e.face=Math.atan2(tg.y-e.y,tg.x-e.x);",
    "    {const want=Math.atan2(tg.y-e.y,tg.x-e.x),K=KINDS[e.kind];if(K&&K.turn){let da=want-e.face;da=Math.atan2(Math.sin(da),Math.cos(da));e.face+=clamp(da,-K.turn*dt,K.turn*dt)}else e.face=want}")

# enemy poison, shield, death hook
rep("  e.slow-=dt;if(e.burn>0){e.burn-=dt;e.burnT-=dt;if(e.burnT<=0){e.burnT=.5;hitEnemy(e,.4);if(e.hp<=0)return}}",
    "  e.slow-=dt;if(e.burn>0){e.burn-=dt;e.burnT-=dt;if(e.burnT<=0){e.burnT=.5;hitEnemy(e,.4);if(e.hp<=0)return}}\n  if(e.poison>0){e.poison-=dt;e.poisonT-=dt;if(e.poisonT<=0){e.poisonT=.5;hitEnemy(e,.3);if(e.hp<=0)return}}")
m = re.search(r"function hitEnemy\(e,d,sx,sy,kb,w\)\{\n  if\(e\.hp<=0\)return;", s)
if not m: raise SystemExit('MISSING hitEnemy head')
s = s[:m.end()] + "\n  {const K=KINDS[e.kind];if(K&&K.shield&&sx!=null){let da=Math.atan2(sy-e.y,sx-e.x)-e.face;da=Math.atan2(Math.sin(da),Math.cos(da));if(Math.abs(da)<1.05){e.flash=.05;if(!e.blockT||G.time-e.blockT>.25){e.blockT=G.time;fxText(e.x,e.y-e.r-12,'BLOCK','#e8ecf5');snd(900,.05,'square',.03,-400)}return}}}" + s[m.end():]
rep("if(w&&w.mod==='Frost')e.slow=2.4;", "if(w&&w.mod==='Frost')e.slow=2.4;if(w&&w.poison)e.poison=Math.max(e.poison||0,3);if(w&&w.frost)e.slow=2.4;")
rep("  if(e.hp<=0){G.kills++;", "  if(e.hp<=0){G.kills++;{const KD=KINDS[e.kind];if(KD&&KD.onDeath)KD.onDeath(e)}")

# shots: custom shots, bounce, prism, element on enemy hits, explosions
rep("    if(s.upd){s.upd(s,dt);if(s.life<=0)continue}", "    if(s.upd){s.upd(s,dt);if(s.life<=0||s.custom)continue}")
rep("    else if(s.x<0||s.y<0||s.x>RW||s.y>RH||hAt(s.x,s.y)>=9){s.life=0;fxBurst(clamp(s.x,0,RW),clamp(s.y,0,RH),s.col,3,60);continue}",
    "    else if(s.x<0||s.y<0||s.x>RW||s.y>RH||hAt(s.x,s.y)>=9){\n      if(s.bounce>0){s.bounce--;s.hit=new Set();const px=s.x-s.vx*dt,py=s.y-s.vy*dt,xb=s.x<0||s.x>RW||hAt(s.x,py)>=9,yb=s.y<0||s.y>RH||hAt(px,s.y)>=9;if(xb)s.vx=-s.vx;if(yb)s.vy=-s.vy;if(!xb&&!yb){s.vx=-s.vx;s.vy=-s.vy}s.x=px;s.y=py;snd(900,.04,'square',.02);fxBurst(s.x,s.y,'#e6edf7',4,80)}\n      else{s.life=0;fxBurst(clamp(s.x,0,RW),clamp(s.y,0,RH),s.col,3,60);continue}}")
rep("hitEnemy(e,s.dmg,s.x-s.vx,s.y-s.vy,90,s.w);if(!s.pierce&&!s.boom){s.life=0;break}",
    "hitEnemy(e,s.dmg,s.x-s.vx,s.y-s.vy,s.kb||90,s.w);if(s.split&&!s.child)splitPrism(s,e);if(!s.pierce&&!s.boom){s.life=0;break}")
rep("{hurt(p,s.dmg,s.x-s.vx,s.y-s.vy);if(p.inv>0)s.life=0;break}", "{if(hurt(p,s.dmg,s.x-s.vx,s.y-s.vy)&&s.el)elHit(s.el,p);if(p.inv>0)s.life=0;break}")
rep("  G.shots=G.shots.filter(s=>s.life>0);\n}",
    "  for(const s of G.shots)if(s.life<=0&&!s.done){s.done=1;const x=clamp(s.x,1,RW-1),y=clamp(s.y,1,RH-1);if(s.explode)blast(x,y,s.explode.r,s.explode.dmg,s.w,s.explode.fire);if(!s.friendly&&s.el==='acid'&&!s.mine)acidAt(x,y,0)}\n  G.shots=G.shots.filter(s=>s.life>0);\n}")

# players: burning and acid
rep("  const sp=178*(1+G.team.boots);", "  if(p.burn>0){p.burn-=dt;p.burnT-=dt;if(p.burnT<=0){p.burnT=1;if(p.hp>1&&!p.ghost){p.hp--;fxText(p.x,p.y-26,'-1','#ff9a2e')}}}\n  const sp=178*(1+G.team.boots)*(p.air<=0&&onAcid(p)?.7:1);")

# drawing
rep("  const sn=e.boss?(e.kiln?'boss_kiln':'boss'):e.kind==='hybrid'?({charge:'enemy_ram',pulse:'enemy_pulse',shot:'enemy_corrupted',blink:'enemy_invis'})[e.atk[0]]:'enemy_'+e.kind;",
    "  const sn=e.boss?(e.kiln?'boss_kiln':'boss'):e.kind==='hybrid'?({charge:'enemy_ram',pulse:'enemy_pulse',shot:'enemy_corrupted',blink:'enemy_invis',snipe:'enemy_sniper',nova:'enemy_spinner',mine:'enemy_miner'})[e.atk[0]]:e.kind==='splitling'?'enemy_splitter':'enemy_'+e.kind;")
rep("  if(e.burn>0){ctx.fillStyle='#ff9a2e';", r'''  if(KINDS[e.kind]&&KINDS[e.kind].shield){ctx.save();ctx.strokeStyle='rgba(232,236,245,.85)';ctx.shadowColor='#fff';ctx.shadowBlur=8;ctx.lineWidth=4;ctx.beginPath();ctx.arc(x,y-6,e.r+8,e.face-1.05,e.face+1.05);ctx.stroke();ctx.restore()}
  if(e.element){const col=ENEL[e.element].col;ctx.save();ctx.globalAlpha=.55+.25*Math.sin(G.time*6+e.x);
    if(e.element==='fire'){ctx.fillStyle=col;for(let k=0;k<5;k++){const a=G.time*3+k*TAU/5,fx=x+Math.cos(a)*(e.r+3),fy=y-6+Math.sin(a)*(e.r*.6),fh=4+3*Math.sin(G.time*14+k);ctx.beginPath();ctx.moveTo(fx-3,fy);ctx.lineTo(fx,fy-6-fh);ctx.lineTo(fx+3,fy);ctx.fill()}}
    else if(e.element==='acid'){ctx.fillStyle=col;for(let k=0;k<4;k++){const ph=(G.time*.8+k*.25)%1;ctx.globalAlpha=.75*(1-ph);ctx.beginPath();ctx.arc(x-e.r*.6+k*e.r*.4,y-4+ph*14,2.5,0,TAU);ctx.fill()}}
    else{ctx.strokeStyle=col;ctx.lineWidth=1.6;for(let k=0;k<2;k++){const a=G.time*7+k*Math.PI;let px=x+Math.cos(a)*(e.r+2),py=y-6+Math.sin(a)*(e.r*.7);ctx.beginPath();ctx.moveTo(px,py);for(let j=0;j<3;j++){px+=rand(-5,5)+Math.cos(a)*4;py+=rand(-5,5)+Math.sin(a)*4;ctx.lineTo(px,py)}ctx.stroke()}}
    ctx.restore();text(ENEL[e.element].n,x,y-e.r-(e.hp<e.maxHp?24:14),10,col,'center','800')}
  if(e.poison>0){ctx.fillStyle='#7dff7a';for(let k=0;k<3;k++){const ph=(G.time*1.4+k/3)%1;ctx.globalAlpha=1-ph;ctx.beginPath();ctx.arc(x-6+k*6,y-e.r-4-ph*12,2.2,0,TAU);ctx.fill()}ctx.globalAlpha=1}
  if(e.burn>0){ctx.fillStyle='#ff9a2e';''')
rep("  for(const t of R.temps){ctx.globalAlpha=clamp(t.ttl/1.2,0,1)*.85;ctx.fillStyle='#ff7a1a';rr(OX+t.c*T+3,OY+t.r*T-R.h[idx(t.c,t.r)]%9*LIFT+3,T-6,T-6,6);ctx.fill();ctx.globalAlpha=1}",
    "  for(const t of R.temps){const ty=OY+t.r*T-R.h[idx(t.c,t.r)]%9*LIFT,fade=clamp(t.ttl/1.2,0,1);ctx.globalAlpha=fade*.85;\n    if(t.k==='acid'){ctx.fillStyle='rgba(120,220,40,.55)';rr(OX+t.c*T+2,ty+2,T-4,T-4,12);ctx.fill();ctx.fillStyle='#d6ff7a';for(let k=0;k<3;k++){const ph=(G.time*.7+k*.33+t.c*.17)%1;ctx.globalAlpha=fade*(1-ph);ctx.beginPath();ctx.arc(OX+t.c*T+10+k*14,ty+T-10-ph*18,2+ph*2,0,TAU);ctx.fill()}}\n    else{ctx.fillStyle='#ff7a1a';rr(OX+t.c*T+3,ty+3,T-6,T-6,6);ctx.fill()}ctx.globalAlpha=1}")
rep("if(p.role==='adv')drawAdventurer(sx,gy-arc+2,p);else drawSpider(sx,gy-arc+4,p);",
    "if(p.role==='adv')drawAdventurer(sx,gy-arc+2,p);else drawSpider(sx,gy-arc+4,p);\n        if(p.burn>0){ctx.fillStyle='#ff9a2e';for(let k=0;k<3;k++){const fh=5+4*Math.sin(G.time*16+k*2);ctx.beginPath();ctx.moveTo(sx-9+k*7,gy-arc-30);ctx.lineTo(sx-6+k*7,gy-arc-36-fh);ctx.lineTo(sx-3+k*7,gy-arc-30);ctx.fill()}}")
rep("    else if(s.friendly){ctx.save();ctx.translate(OX+s.x,OY+s.y-8);", "    else if(s.look){ctx.shadowBlur=0;drawShotLook(s)}\n    else if(s.friendly){ctx.save();ctx.translate(OX+s.x,OY+s.y-8);")

# defaults for runs already going
rep("const PLAYER_DEFAULTS={atkT:0,", "const PLAYER_DEFAULTS={burn:0,burnT:1,atkT:0,")
rep("const ENEMY_DEFAULTS={burn:0,burnT:0,", "const ENEMY_DEFAULTS={element:null,poison:0,poisonT:0,burn:0,burnT:0,")
open(p, 'w').write(s)
print('patched', p, len(s))
