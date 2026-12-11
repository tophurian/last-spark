// Headless playtest: serves the repo, plugs in fake controllers and lets a bot play.
// Usage: node tools/playtest.js <players 1-4> <frames> <screenshot-prefix> [god]
// Needs Playwright and Chrome. Screenshots land in tools/out/. Prints rooms
// entered, deaths, errors and final loot so you can see the game still works.
const path = require('path'), fs = require('fs'), http = require('http');
let chromium; for (const m of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { chromium = require(m).chromium; break; } catch (e) {} }
const ROOT = path.resolve(__dirname, '..'), OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
function serve() { return new Promise(res => { const s = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])).replace(/[\\/]$/, '/index.html'); fs.readFile(f.endsWith('/') ? f + 'index.html' : f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); r.end(d); }); }); s.listen(0, () => res(s)); }); }
(async () => {
  const nP = +process.argv[2] || 2, frames = +process.argv[3] || 60000, tag = process.argv[4] || 'run';
  const server = await serve(), base = 'http://localhost:' + server.address().port + '/';
  const browser = await chromium.launch({ executablePath: fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console ' + m.text()); });
  await page.addInitScript((nP) => {
    window.__pads = [];
    for (let i = 0; i < nP; i++) window.__pads.push({ index: i, connected: true, id: i % 2 ? 'Xbox Wireless Controller' : 'DualSense Wireless Controller (054c)', mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) });
    navigator.getGamepads = () => window.__pads;
    const T = 48; let f = 0, lastKey = '', stuck = 0;
    const press = (i, b, v) => { window.__pads[i].buttons[b].pressed = v; };
    window.__join = () => { const t = window.__t; for (const q of window.__pads) { q.buttons.forEach(x => x.pressed = false); q.axes[0] = q.axes[1] = 0; } t.step(2); for (let i = 0; i < nP; i++) press(i, i % 2 ? 2 : 0, true); t.step(1); for (let i = 0; i < nP; i++) { press(i, 0, false); press(i, 2, false); } t.step(20); };
    window.__start = () => { const t = window.__t; press(0, 9, true); t.step(1); press(0, 9, false); t.step(3); };
    window.__bot = (n) => {
      const t = window.__t, P = window.__pads, log = []; let newRoom = false;
      for (let k = 0; k < n; k++) {
        if (window.__err) { log.push('ERR ' + window.__err); return { log, stop: true }; }
        if (t.mode === 'over') { log.push(`OVER f${f} d${t.G.dungeon} room${t.G.roomIdx} kills${t.G.kills}`); return { log, over: true }; }
        const G = t.G, key = G.dungeon + ':' + G.roomIdx;
        if (key !== lastKey) { lastKey = key; stuck = 0; newRoom = true; log.push(`f${f} enter d${G.dungeon} r${G.roomIdx} ${G.room.type} "${G.room.name}" bonus=${G.bonus} enemies=[${G.enemies.map(e => e.name + (e.trait ? '/' + e.trait : '') + ':' + e.hp).join(', ')}] hp=${G.players.map(p => p.hp + '/' + p.maxHp + (p.ghost ? 'g' : '')).join(' ')} weps=${G.players.map(p => p.weapons.length).join(',')}`); }
        if (++stuck > 60 * 200) { log.push('AX '+JSON.stringify(P.map(q=>q.axes))+' H '+G.players.map(p=>{const c=p.x/48|0,r=p.y/48|0;return [-2,-1,0,1,2].map(d=>G.room.h[r*24+c+d]).join('')+' air'+p.air+' kx'+p.kx}).join(' | ')+' PU '+JSON.stringify(G.pickups.map(q=>[q.kind,q.x,q.y,q.owner])));log.push(`STUCK ${key} cleared=${G.room.cleared} pick=${G.pickups.length} pos=${G.players.map(p => (p.x | 0) + ',' + (p.y | 0) + ',h' + p.gh + (p.ghost ? 'g' : '')).join(' ')} en=${G.enemies.map(e => e.name + '@' + (e.x | 0) + ',' + (e.y | 0) + ' ' + e.state + ' hp' + e.hp).join(';')}`); return { log, stop: true }; }
        G.players.forEach((p, i) => {
          if (window.__god) { p.inv = 1; }
          let tx = p.x, ty = p.y, atk = false, pk = false, abil = false;
          const en = G.enemies.slice().sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
          const lead = G.players.findIndex(q => !q.ghost);
          const pu = G.pickups.find(q => q.kind === 'pow' ? i === lead : q.owner === i);
          if (en && !p.ghost) {
            const d = Math.hypot(en.x - p.x, en.y - p.y); tx = en.x; ty = en.y; atk = d < 130 || p.weapons.some(w => w.kind !== 'arc' && w.kind !== 'ring' && w.kind !== 'thrust' && d < 300); abil = d < 300 && Math.random() < .05 && p.role !== 'portal';
            if (d < 45) { tx = p.x; ty = p.y; }
            if (en.state === 'wind' && en.cur === 'pulse' && d < 160) { tx = p.x - (en.x - p.x); ty = p.y - (en.y - p.y); }
            if (en.blink && Math.hypot(en.blink.cx - p.x, en.blink.cy - p.y) < 150) { tx = p.x - (en.blink.cx - p.x) + 1; ty = p.y - (en.blink.cy - p.y); }
            for (const e of G.enemies) if (e.marks && e.marks.some(m => Math.abs(m.c - (p.x / T | 0)) < 1 && Math.abs(m.r - (p.y / T | 0)) < 1)) { tx = p.x + (p.x > 600 ? -200 : 200); ty = p.y + (p.y > 288 ? -200 : 200); }
          } else if (pu && !p.ghost) { tx = pu.x; ty = pu.y; pk = Math.hypot(pu.x - p.x, pu.y - p.y) < 20; }
          else if (G.room.cleared) { tx = 23.2 * T; ty = 6 * T; }
          // jump-aware tile pathfinding that respects telegraphed danger
          let jump = false;
          { const R = G.room, sc = p.x / T | 0, sr = p.y / T | 0, me = sr * 24 + sc;
            const danger = new Uint8Array(288);
            if (!p.ghost) for (const e of G.enemies) {
              if (e.marks) for (const m of e.marks) danger[m.r * 24 + m.c] = 1;
              const circ = e.blink ? [e.blink.cx, e.blink.cy, 140] : (e.state === 'wind' && e.cur === 'pulse') ? [e.x, e.y, e.pr + 30] : null;
              if (circ) for (let k = 0; k < 288; k++) if (Math.hypot((k % 24) * T + 24 - circ[0], (k / 24 | 0) * T + 24 - circ[1]) < circ[2]) danger[k] = 1;
            }
            const ok = (n, m) => !(R.h[m] >= 9 || R.h[m] > R.h[n] + 1 || (R.hz[m] && R.hz[m].t !== 'stream' && !p.ghost));
            let goal = Math.max(0, Math.min(11, ty / T | 0)) * 24 + Math.max(0, Math.min(23, tx / T | 0)), nxt = -1;
            const prev = new Int16Array(288).fill(-1), q = [me]; prev[me] = me; let qi = 0, found = -1;
            const flee = danger[me];
            while (qi < q.length) { const n = q[qi++]; if (flee ? !danger[n] : n === goal) { found = n; break; } const c = n % 24, r = n / 24 | 0;
              for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const cc = c + dc, rr = r + dr; if (cc < 0 || cc > 23 || rr < 0 || rr > 11) continue; const m = rr * 24 + cc;
                if (prev[m] >= 0 || !ok(n, m) || (!flee && danger[m])) continue; prev[m] = n; q.push(m); } }
            if (found >= 0 && found !== me) { let n = found; while (prev[n] !== me) n = prev[n]; nxt = n; }
            if (nxt >= 0) { tx = (nxt % 24) * T + 24; ty = (nxt / 24 | 0) * T + 24; jump = R.h[nxt] > R.h[me]; }
            else if (!flee && found < 0) { tx = p.x; ty = p.y; } }
          let dx = tx - p.x, dy = ty - p.y; const m = Math.hypot(dx, dy); if (m > 6) { dx /= m; dy /= m; } else dx = dy = 0;
          P[i].axes[0] = dx; P[i].axes[1] = dy;
          const doAtk = atk;
          if (i % 2 === 0) { const ea = en ? Math.atan2(en.y - p.y, en.x - p.x) : 0; P[i].axes[2] = atk ? Math.cos(ea) : 0; P[i].axes[3] = atk ? Math.sin(ea) : 0; atk = false; }
          press(i, 7, doAtk && i % 2 === 0); press(i, 6, doAtk && i % 2 === 0);
          press(i, 0, atk); press(i, 1, jump && f % 3 === 0); press(i, 5, abil); press(i, 3, pk && f % 4 === 0);
        });
        t.step(1); f++;
        if (newRoom && stuck === 150) return { log, shot: key.replace(':', '-') };
      }
      return { log };
    };
  }, nP);
  if (process.argv[5]) await page.addInitScript(() => { window.__god = true; });
  await page.goto(base + '?manual');
  await page.waitForFunction(() => window.__t && window.LS && window.LS.mod);
  const shot = async n => page.screenshot({ path: path.join(OUT, `${tag}-${n}.png`) });
  await page.evaluate(() => window.__t.step(2)); await shot('lobby0');
  await page.evaluate(() => window.__join()); await shot('lobby1');
  await page.evaluate(() => window.__start());
  let done = 0, overs = 0, shots = 0;
  while (done < frames) {
    const r = await page.evaluate(() => window.__bot(600)); done += 600;
    if (r.log.length) console.log(r.log.join('\n'));
    if (r.shot && shots < 14) { shots++; await shot(r.shot); }
    if (r.stop) break;
    if (r.over) { await shot('over' + overs); if (++overs >= 2) break; await page.evaluate(() => { const P = window.__pads; P[0].buttons[3].pressed = true; window.__t.step(1); P[0].buttons[3].pressed = false; window.__t.step(2); window.__join(); window.__start(); }); }
  }
  const fin = await page.evaluate(() => { const G = window.__t.G; return G && { d: G.dungeon, kills: G.kills, team: G.team.counts, weapons: G.players.map(p => p.weapons.map(w => w.name)), err: window.__err || null }; });
  console.log(JSON.stringify(fin));
  console.log('where', await page.evaluate(() => { const G = window.__t.G; return JSON.stringify({ players: G.players.map(p => [p.role, p.x / 48 | 0, p.y / 48 | 0, p.gh, p.ghost]), pickups: G.pickups.map(k => [k.kind, k.owner, k.x / 48 | 0, k.y / 48 | 0, G.room.h[(k.y / 48 | 0) * 24 + (k.x / 48 | 0)], !!(G.room.rp && G.room.rp[(k.y / 48 | 0) * 24 + (k.x / 48 | 0)])]), cleared: G.room.cleared, portals: (G.portals||[]).map(q=>[q.c,q.r]) }); }));
  // pause + map + save checks
  await page.evaluate(() => { const P = window.__pads, t = window.__t; if (t.mode !== 'play') return; P[0].buttons[4].pressed = true; t.step(1); P[0].buttons[4].pressed = false; t.step(2); });
  await shot('map');
  await page.evaluate(() => { const P = window.__pads, t = window.__t; if (t.mode !== 'play') return; P[0].buttons[4].pressed = true; t.step(1); P[0].buttons[4].pressed = false; t.step(1); P[0].buttons[6].pressed = true; t.step(1); P[0].buttons[6].pressed = false; t.step(1); P[0].buttons[9].pressed = true; t.step(1); P[0].buttons[9].pressed = false; t.step(1); });
  await shot('pause');
  console.log('save present:', await page.evaluate(() => !!localStorage.getItem('lastspark_save')), 'mode', await page.evaluate(() => window.__t.mode));
  if (errs.length) console.log('ERRORS:\n' + errs.slice(0, 10).join('\n'));
  await browser.close(); server.close();
})();
