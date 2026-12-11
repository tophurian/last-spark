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
  else if(m.t==='tap'){const x=+m.x,y=+m.y,hs=LS.hits||[],dv=o.pre+'touch';if(!devs[dv])return;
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
