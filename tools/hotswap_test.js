// Proves live updates work: starts a run, changes the game underneath it,
// and checks the run survives. Also pushes a crashing update and a broken
// file to make sure the game rolls back instead of freezing.
// Usage: node tools/hotswap_test.js        (works on a temp copy of the repo)
const path = require('path'), fs = require('fs'), http = require('http'), os = require('os'), cp = require('child_process');
let chromium; for (const m of ['playwright', '/opt/npm-tools/node_modules/playwright']) { try { chromium = require(m).chromium; break; } catch (e) {} }
const SRC = path.resolve(__dirname, '..');
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'lastspark-'));
fs.cpSync(SRC, ROOT, { recursive: true, filter: p => !p.includes(path.join('tools', 'out')) && !p.includes('.git') });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
const server = http.createServer((q, r) => { let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); r.end(d); }); });
const game = path.join(ROOT, 'game.js'), orig = fs.readFileSync(game, 'utf8');
const stamp = note => cp.execFileSync('python3', ['-I', path.join(ROOT, 'tools', 'deploy.py'), note]).toString().trim();
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fails++; };

(async () => {
  stamp('baseline');
  await new Promise(r => server.listen(0, r));
  const browser = await chromium.launch({ executablePath: fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    window.__pads = [0, 1].map(i => ({ index: i, connected: true, id: 'pad' + i, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }));
    navigator.getGamepads = () => window.__pads;
    window.__press = async (i, b) => { window.__pads[i].buttons[b].pressed = true; await new Promise(r => setTimeout(r, 120)); window.__pads[i].buttons[b].pressed = false; await new Promise(r => setTimeout(r, 120)); };
  });
  await page.goto(`http://localhost:${server.address().port}/?poll=1`);
  await page.waitForFunction(() => window.LS && LS.mod && window.__t);
  await page.evaluate(async () => { await __press(0, 0); await __press(1, 2); await __press(0, 9); });
  await page.waitForFunction(() => __t.mode === 'play');
  // walk into the first combat room so there are enemies and a real run to protect
  await page.evaluate(() => { const G = __t.G; G.room.cleared = true; G.players.forEach(p => { p.x = 23 * 48; p.y = 6 * 48; }); });
  await page.waitForFunction(() => __t.G.roomIdx === 1, null, { timeout: 5000 });
  const before = await page.evaluate(() => { const G = __t.G; G.players[0].hp = 3; return { room: G.roomIdx, name: G.room.name, enemies: G.enemies.length, seed: G.seed, roles: G.players.map(p => p.role) }; });

  // 1. a normal update: a stat change plus a brand-new weapon and enemy attack
  fs.writeFileSync(game, orig
    .replace("sword:{n:'Sword',kind:'arc',arc:1.9,reach:66,cd:.42,dmg:1,", "sword:{n:'Sword',kind:'arc',arc:1.9,reach:66,cd:.42,dmg:5,")
    .replace("const WKEYS=Object.keys(WPN);", "WPN.testray={n:'Test Ray',kind:'shot',cd:.5,dmg:1,d:'test'};const WKEYS=Object.keys(WPN);window.__swapMark='B';"));
  console.log(stamp('Sword buff'));
  await page.waitForFunction(() => window.__swapMark === 'B', null, { timeout: 8000 }).catch(() => {});
  await sleep(500);
  const after = await page.evaluate(() => { const G = __t.G; return { mark: window.__swapMark, room: G.roomIdx, name: G.room.name, seed: G.seed, hp: G.players[0].hp, sword: G.players[0].weapons[0].dmg, roles: G.players.map(p => p.role), mode: __t.mode, note: LS.note && LS.note.txt, t: G.time }; });
  check(after.mark === 'B', 'new game.js took over mid-run');
  check(after.room === before.room && after.name === before.name && after.seed === before.seed, 'same dungeon and room after the update');
  check(after.hp === 3 && JSON.stringify(after.roles) === JSON.stringify(before.roles), 'players kept health and roles');
  check(Math.abs(after.sword - 5) < 1e-9, 'sword already uses the new damage (5)');
  check(/Sword buff/.test(after.note || ''), 'players saw the update note');
  const tA = after.t; await sleep(600);
  check(await page.evaluate(t => __t.G.time > t, tA), 'game keeps running after the update');

  // 2. an update that crashes every frame: must roll back
  fs.writeFileSync(game, orig.replace("function tick(dt){pull();", "window.__swapMark='C';function tick(dt){throw new Error('test crash');pull();"));
  console.log(stamp('Crashing update'));
  await sleep(3500);
  const crash = await page.evaluate(() => ({ note: LS.note && LS.note.txt, bad: LS.note && LS.note.bad, mode: __t.mode, t: __t.G && __t.G.time, room: __t.G.roomIdx }));
  await sleep(600);
  const t2 = await page.evaluate(() => __t.G.time);
  check(crash.bad && /previous version|kept the old/.test(crash.note || ''), 'crashing update was rolled back: "' + crash.note + '"');
  check(t2 > crash.t && crash.room === before.room, 'run continues on the previous version');

  // 3. a file with a syntax error: must be refused
  fs.writeFileSync(game, orig + '\n}}} oops');
  console.log(stamp('Broken file'));
  await sleep(3500);
  const broken = await page.evaluate(() => ({ note: LS.note && LS.note.txt, t: __t.G.time }));
  await sleep(600);
  check(/error|old version/.test(broken.note || '') && (await page.evaluate(() => __t.G.time)) > broken.t, 'broken file refused, game still running: "' + broken.note + '"');

  // 4. a fixed update after the bad ones still goes through
  fs.writeFileSync(game, orig.replace("const WKEYS=Object.keys(WPN);", "const WKEYS=Object.keys(WPN);window.__swapMark='D';"));
  console.log(stamp('Fixed'));
  await page.waitForFunction(() => window.__swapMark === 'D', null, { timeout: 8000 }).catch(() => {});
  check(await page.evaluate(() => window.__swapMark === 'D' && Math.abs(__t.G.players[0].weapons[0].dmg - 1) < 1e-9), 'a good update after bad ones loads and the sword is back to 1');

  // 5. art-only change: only that image reloads
  const sp = path.join(ROOT, 'sprites', 'sheet_enemy_ram.png'), h0 = await page.evaluate(() => LS.spr.sheet_enemy_ram && LS.spr.sheet_enemy_ram.h);
  fs.copyFileSync(path.join(ROOT, 'sprites', 'sheet_enemy_pulse.png'), sp);
  console.log(stamp('New ram art'));
  await sleep(3000);
  const h1 = await page.evaluate(() => LS.spr.sheet_enemy_ram && LS.spr.sheet_enemy_ram.h);
  check(h0 && h1 && h0 !== h1, 'changed sprite reloaded without a page reload (' + h0 + ' -> ' + h1 + ')');

  const unexpected = errors.filter(e => !/test crash|oops|Unexpected token|Unexpected identifier/.test(e));
  check(unexpected.length === 0, 'no unexpected page errors' + (unexpected.length ? ': ' + unexpected.join(' | ') : ''));
  await browser.close(); server.close(); fs.rmSync(ROOT, { recursive: true, force: true });
  console.log(fails ? `${fails} check(s) failed` : 'All live-update checks passed');
  process.exit(fails ? 1 : 0);
})();
