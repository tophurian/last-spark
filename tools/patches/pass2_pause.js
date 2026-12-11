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
    ctx.fillStyle=on?'#243049':o.a?'#17202a':'#131822';rr(x,y,64,64,10);ctx.fill();if(on||pk){ctx.strokeStyle=pk?'#ffd666':'#7aa7ff';ctx.lineWidth=2.5;ctx.stroke()}
    itemIcon(o,x+32,y+33,46);const tg=itemTag(p,o);if(tg){ctx.fillStyle='rgba(20,40,28,.9)';rr(x+34,y+3,28,16,6);ctx.fill();text(tg,x+48,y+15,10,'#7dffb0','center','800')}}
  if(top>0)text('▲ more',330,385,11,'#5d6a82','center','700');
  if((top+rowsV)*BAGC<items.length)text('▼ more',330,676,11,'#5d6a82','center','700');
  // loadout
  const M=mapOf(p),sk=z.foc==='slot'&&z.pick?(p.weapons.includes(z.pick)?slotOf(z.pick):'p'):null;
  const secs=[['m',`MELEE  ·  ${BL[M.melee]}  ·  D-pad ◀ ▶`,196],['r',`RANGED  ·  ${BL[M.ranged]}  ·  D-pad ▲ ▼`,320],['p','WORKBENCH  ·  parts bolted onto every ranged attack',444]];
  for(const [k,label,y0] of secs){const live=sk===k,dim=sk&&!live;ctx.globalAlpha=dim?.35:1;text(label,642,y0,12,live?'#ffd666':'#8f9bb0','left','800');
    const a=secArr(p,k);for(let s2=0;s2<3;s2++){const x=640+s2*196,y=y0+10,o=a[s2],cur=live&&z.si===s2,act=(k==='m'&&s2===p.am)||(k==='r'&&s2===p.ar);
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
  const rows=menuRows(z,p);
  rows.forEach((r,i)=>{const on=i===z.cur,y=180+i*46;ctx.fillStyle=on?'#243049':r.ctl?'#11161f':'#131822';rr(W/2-320,y,640,40,10);ctx.fill();if(on){ctx.strokeStyle='#7aa7ff';ctx.lineWidth=2;ctx.stroke()}
    if(r.v!=null){text(r.t,W/2-296,y+26,17,on?'#fff':'#c8cfdb','left',on?'800':'600');text((on&&r.ctl?'◀  ':'')+r.v+(on&&r.ctl?'  ▶':''),W/2+296,y+26,17,r.ctl?'#ffd666':'#7dffb0','right','800')}
    else text(r.t,W/2,y+26,17,on?'#fff':'#c8cfdb','center',on?'800':'600')});
  text(`Controls apply to P${p.i+1}'s controller and are remembered next time.`,W/2,180+rows.length*46+18,13,'#5d6a82','center','600');
  return '▲ ▼ choose     ✕ / A select     ◀ ▶ change a button     L2 / R2 other player     ○ / B resume';
}
function drawPause(){
  const z=PZ(),p=G.players[z.pi]||G.players[0];
  ctx.fillStyle='rgba(6,8,12,.92)';ctx.fillRect(0,0,W,H);
  text('PAUSED',W/2,50,30,'#fff','center','800');text(`Dungeon ${G.dungeon}  ·  ${G.room.name}`,W/2,74,14,'#ffd666','center','700');
  const tw=200,x0=W/2-tw*1.5;
  PTABS.forEach((t,i)=>{const on=i===z.tab;ctx.fillStyle=on?'#243049':'#131822';rr(x0+i*tw+4,88,tw-8,34,10);ctx.fill();if(on){ctx.strokeStyle='#7aa7ff';ctx.lineWidth=2;ctx.stroke()}
    text(t,x0+i*tw+tw/2,111,16,on?'#fff':'#8f9bb0','center','800')});
  text('◀ L1 / LB',x0-14,111,13,'#5d6a82','right','700');text('R1 / RB ▶',x0+tw*3+14,111,13,'#5d6a82','left','700');
  const col=PCOL[p.i];ctx.fillStyle='#131822';rr(W/2-190,132,380,30,15);ctx.fill();
  text(`P${p.i+1}  ·  ${p.ghost?'Ghost':roleOf(p.role).n}`,W/2,153,15,col,'center','800');
  if(G.players.length>1){text('◀ L2',W/2-170,153,12,'#5d6a82','left','700');text('R2 ▶',W/2+170,153,12,'#5d6a82','right','700')}
  const foot=z.tab===0?drawEquip(z,p):z.tab===1?drawStats(p):drawMenuTab(z,p);
  text(foot,W/2,700,13,'#8f9bb0','center','600');
  if(G.toast){ctx.font='700 15px system-ui';const tw2=ctx.measureText(G.toast.txt).width+40;ctx.fillStyle='rgba(30,50,36,.95)';rr(W/2-tw2/2,640,tw2,30,15);ctx.fill();text(G.toast.txt,W/2,661,15,'#7dffb0','center','700')}
}
function drawRecap(){
  ctx.fillStyle='rgba(6,8,12,.88)';ctx.fillRect(0,0,W,H);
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
