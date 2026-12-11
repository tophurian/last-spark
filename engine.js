'use strict';
/* ============================================================
   LAST SPARK engine
   Owns everything that must survive a live update: the canvas,
   keyboard and controller state, sound, sprite images, and the
   main loop. game.js holds the rules and can be swapped mid-run.

   How live updates work:
   - Every few seconds the page reads version.json.
   - If game.js changed, the new file is compiled and its migrate()
     fills in anything the running game is missing. Then it takes
     over on the next frame. The run, players and controllers stay.
   - If only art changed, just those images reload.
   - If the new game.js fails to load, or crashes within 15 seconds
     of taking over, the previous version is put back and the game
     keeps going.
   Changes to engine.js or index.html need a page reload.
   ============================================================ */
(function(){
  const cv=document.getElementById('c');
  const q=new URLSearchParams(location.search);
  const LS=window.LS={
    cv,ctx:cv.getContext('2d'),keys:{},devs:{},frameNo:0,AC:null,
    version:null,gameHash:null,badGame:null,assetHash:{},spr:{},
    mod:null,prevMod:null,swapAt:0,note:null,manual:q.has('manual'),
    pollMs:Math.max(1,+(q.get('poll')||10))*1000
  };

  /* ---- sound and full screen (need a user gesture) ---- */
  LS.audioKick=function(){try{if(!LS.AC)LS.AC=new(window.AudioContext||window.webkitAudioContext)();if(LS.AC.state==='suspended')LS.AC.resume()}catch(e){}};
  LS.toggleFS=function(){try{if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen().catch(()=>{})}catch(e){}};
  addEventListener('keydown',e=>{LS.keys[e.code]=true;LS.audioKick();if(e.code==='KeyF'&&!e.repeat&&LS.mode!=='play')LS.toggleFS();if(/^(Arrow|Space|Enter|Tab)/.test(e.code))e.preventDefault()});
  addEventListener('keyup',e=>{LS.keys[e.code]=false});
  addEventListener('blur',()=>{for(const k in LS.keys)LS.keys[k]=false;if(LS.mouse)LS.mouse.down={}});
  cv.addEventListener('click',()=>{LS.audioKick()});

  /* ---- mouse: position in game coordinates, buttons, clicks and wheel (game.js decides what they do) ---- */
  LS.mouse={x:640,y:360,t:0,down:{},clicks:[],wheel:0};
  const mpos=e=>{const r=cv.getBoundingClientRect();return{x:(e.clientX-r.left)/r.width*1280,y:(e.clientY-r.top)/r.height*720}};
  cv.addEventListener('pointermove',e=>{if(e.pointerType!=='mouse')return;const p=mpos(e);LS.mouse.x=p.x;LS.mouse.y=p.y;LS.mouse.t=performance.now()});
  cv.addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse')return;const p=mpos(e),M=LS.mouse;M.x=p.x;M.y=p.y;M.t=performance.now();M.down[e.button]=true;if(e.button===0)M.clicks.push({x:p.x,y:p.y});LS.audioKick();try{cv.setPointerCapture(e.pointerId)}catch(_){}});
  addEventListener('pointerup',e=>{if(e.pointerType!=='mouse')return;LS.mouse.down[e.button]=false});
  cv.addEventListener('contextmenu',e=>e.preventDefault());
  cv.addEventListener('wheel',e=>{e.preventDefault();LS.mouse.wheel+=Math.sign(e.deltaY)},{passive:false});

  /* ---- touch: every finger on the canvas, in game coordinates (1280 x 720) ---- */
  LS.touches={};LS.isTouch=false;LS.mq=[];LS.motionOn=false;
  const tpos=e=>{const r=cv.getBoundingClientRect();return{x:(e.clientX-r.left)/r.width*1280,y:(e.clientY-r.top)/r.height*720}};
  function tdown(e){if(e.pointerType==='mouse')return;e.preventDefault();
    if(!LS.isTouch){LS.isTouch=true;try{if(!document.fullscreenElement&&document.documentElement.requestFullscreen)document.documentElement.requestFullscreen().then(()=>{try{screen.orientation.lock('landscape').catch(()=>{})}catch(_){}}).catch(()=>{})}catch(_){}}
    LS.audioKick();if(!LS.motionOn)LS.enableMotion();
    const p=tpos(e);LS.touches[e.pointerId]={x:p.x,y:p.y,x0:p.x,y0:p.y,t0:performance.now(),end:false};try{cv.setPointerCapture(e.pointerId)}catch(_){}}
  function tmove(e){const t=LS.touches[e.pointerId];if(!t)return;e.preventDefault();const p=tpos(e);t.x=p.x;t.y=p.y}
  function tup(e){const t=LS.touches[e.pointerId];if(!t)return;e.preventDefault();const p=tpos(e);t.x=p.x;t.y=p.y;t.end=true}
  cv.addEventListener('pointerdown',tdown,{passive:false});cv.addEventListener('pointermove',tmove,{passive:false});
  cv.addEventListener('pointerup',tup,{passive:false});cv.addEventListener('pointercancel',tup,{passive:false});
  document.addEventListener('touchmove',e=>e.preventDefault(),{passive:false});
  document.addEventListener('contextmenu',e=>{if(LS.isTouch)e.preventDefault()});

  /* ---- motion sensor, for tapping the phone's corners (iPhone asks once) ---- */
  LS.enableMotion=function(){
    if(LS.motionOn)return;const on=()=>{if(LS.motionOn)return;LS.motionOn=true;
      addEventListener('devicemotion',e=>{const r=e.rotationRate||{},a=e.acceleration||{};LS.mq.push({t:performance.now(),z:r.alpha||0,acc:Math.hypot(a.x||0,a.y||0,a.z||0)});if(LS.mq.length>90)LS.mq.splice(0,LS.mq.length-90)})};
    try{const D=window.DeviceMotionEvent;if(D&&typeof D.requestPermission==='function')D.requestPermission().then(s=>{if(s==='granted')on();else LS.motionDenied=true}).catch(()=>{LS.motionDenied=true});else if(D)on()}catch(_){}
  };

  /* ---- sprites: sprites/<name>.png, reloaded when its hash in version.json changes ---- */
  LS.sprite=function(name){
    const path='sprites/'+name+'.png',h=LS.assetHash[path]||'0';let s=LS.spr[name];
    if(!s||s.h!==h){
      if(s&&s.missing&&!LS.assetHash[path])return null;
      const im=new Image();s=LS.spr[name]={im,h,prev:s&&s.im,missing:false};
      im.onerror=()=>{s.missing=true};im.src=path+'?h='+h;
    }
    const i=s.im;if(i.complete&&i.naturalWidth)return i;
    const p=s.prev;return p&&p.complete&&p.naturalWidth?p:null;
  };

  /* ---- loading and swapping game.js ---- */
  function say(txt,bad){LS.note={txt,bad:!!bad,until:performance.now()+(bad?7000:3500)};(bad?console.warn:console.log)('[Last Spark] '+txt)}
  async function loadGame(tag,note){
    let src;
    try{const r=await fetch('game.js?v='+encodeURIComponent(tag),{cache:'no-store'});if(!r.ok)throw new Error('HTTP '+r.status);src=await r.text()}
    catch(e){say('Could not download the update: '+e.message,true);return false}
    let mod;
    try{mod=new Function('LS',src+'\n//# sourceURL=game.js?v='+tag)(LS);if(!mod||typeof mod.tick!=='function')throw new Error('game.js did not return tick()')}
    catch(e){console.error(e);say('That update has an error, so the game kept the old version',true);return false}
    const old=LS.mod;
    try{if(mod.migrate)mod.migrate(old?'swap':'boot')}
    catch(e){console.error(e);if(old&&old.migrate)try{old.migrate('rollback')}catch(_){}say('That update could not take over this run, so the game kept the old version',true);return false}
    LS.prevMod=old;LS.mod=mod;LS.swapAt=performance.now();
    if(old)say(note?'Updated: '+note:'Game updated');
    return true;
  }
  async function checkVersion(){
    let v;
    try{const r=await fetch('version.json?t='+Date.now(),{cache:'no-store'});if(!r.ok)throw 0;v=await r.json()}
    catch(e){if(!LS.mod)await loadGame('dev'+Date.now());return}
    if(v.v===LS.version)return;
    LS.assetHash=v.assets||{};
    if(v.game!==LS.gameHash&&v.game!==LS.badGame){
      if(await loadGame(v.game||v.v,v.note))LS.gameHash=v.game;else{LS.badGame=v.game;if(!LS.mod)return}
    }else if(LS.mod&&LS.version)say(v.note?'Updated: '+v.note:'New art loaded');
    LS.version=v.v;
    for(const p in LS.assetHash){const m=/^sprites\/(.+)\.png$/.exec(p);if(m)LS.sprite(m[1])}
  }
  LS.checkNow=checkVersion;

  /* ---- main loop with crash protection ---- */
  function drawNote(){
    const n=LS.note,c=LS.ctx;if(!n)return;const left=n.until-performance.now();if(left<=0){LS.note=null;return}
    c.save();c.setTransform(cv.width/1280,0,0,cv.height/720,0,0);c.globalAlpha=Math.min(1,left/400);
    c.font='700 15px system-ui,sans-serif';const w=c.measureText(n.txt).width+36;
    c.fillStyle=n.bad?'rgba(90,16,28,.94)':'rgba(14,40,28,.94)';c.beginPath();c.roundRect(640-w/2,104,w,32,16);c.fill();
    c.strokeStyle=n.bad?'#ff6b81':'#7dffb0';c.lineWidth=2;c.stroke();
    c.fillStyle='#fff';c.textAlign='center';c.textBaseline='alphabetic';c.fillText(n.txt,640,125);c.restore();
  }
  LS.step=function(dt){
    const m=LS.mod;
    if(!m){const c=LS.ctx;c.setTransform(1,0,0,1,0,0);c.fillStyle='#0b0e14';c.fillRect(0,0,cv.width,cv.height);c.fillStyle='#aeb8c8';c.font='600 40px system-ui';c.textAlign='center';c.fillText('Loading Last Spark…',cv.width/2,cv.height/2);return}
    try{m.tick(dt)}
    catch(e){
      console.error(e);window.__err=String(e&&e.stack||e);
      if(LS.prevMod&&performance.now()-LS.swapAt<15000){
        LS.badGame=LS.gameHash;LS.mod=LS.prevMod;LS.prevMod=null;
        try{LS.mod.migrate&&LS.mod.migrate('rollback')}catch(_){}
        say('That update crashed, so the previous version is back',true);
      }else if(!LS.note||!LS.note.bad)say('The game hit an error: '+String(e&&e.message||e).slice(0,80),true);
    }
    drawNote();
  };
  let last=0;
  function frame(ts){const dt=Math.min(.033,(ts-last)/1000||.016);last=ts;LS.step(dt);requestAnimationFrame(frame)}

  checkVersion().then(()=>{
    if(!LS.manual)requestAnimationFrame(frame);
    setInterval(checkVersion,LS.pollMs);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkVersion()});
  });
})();
