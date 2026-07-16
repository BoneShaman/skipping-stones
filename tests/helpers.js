/* shared harness for Skipping Stones tests.
   requires: npm i (playwright-core) — browsers are found in the local
   ms-playwright cache, or fall back to an installed Chrome. */
const { chromium } = require('playwright-core');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = path.resolve(__dirname, '..');

function findChromium() {
  const cache = process.platform === 'darwin'
    ? path.join(os.homedir(), 'Library/Caches/ms-playwright')
    : path.join(os.homedir(), '.cache/ms-playwright');
  const candidates = [];
  if (fs.existsSync(cache)) {
    for (const dir of fs.readdirSync(cache)) {
      const rev = +(dir.match(/-(\d+)$/) || [])[1] || 0;
      const base = path.join(cache, dir);
      const subs = [
        'chrome-headless-shell-mac-arm64/chrome-headless-shell',
        'chrome-headless-shell-mac-x64/chrome-headless-shell',
        'chrome-headless-shell-linux64/chrome-headless-shell',
        'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
        'chrome-mac/Chromium.app/Contents/MacOS/Chromium',
        'chrome-linux/chrome',
      ];
      for (const s of subs) {
        const p = path.join(base, s);
        if (fs.existsSync(p)) candidates.push({ rev, p, shell: s.includes('headless-shell') });
      }
    }
  }
  candidates.sort((a, b) => (b.shell - a.shell) || (b.rev - a.rev));
  return candidates.length ? candidates[0].p : undefined;
}

function startServer() {
  return new Promise(resolve => {
    const mime = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json',
      '.png': 'image/png', '.pdf': 'application/pdf', '.md': 'text/plain; charset=utf-8' };
    const server = http.createServer((req, res) => {
      let p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
      if (p.endsWith(path.sep) || req.url === '/') p = path.join(ROOT, 'index.html');
      fs.readFile(p, (err, data) => {
        if (err) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' });
        res.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function launch(opts = {}) {
  const exe = findChromium();
  const browser = await chromium.launch({
    executablePath: exe,
    channel: exe ? undefined : 'chrome',
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'],
  });
  const page = await browser.newPage({ viewport: { width: 1100, height: 700 }, ...opts.context });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.message)));
  return { browser, page, errors };
}

/* load the game fresh and click through the veil */
async function boot(page, port, { fresh = true } = {}) {
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' });
  await page.waitForTimeout(2000);
  if (fresh) {
    await page.evaluate(() => localStorage.removeItem('skipping_stones_v1'));
    await page.reload({ waitUntil: 'load' });
    await page.waitForTimeout(2000);
  }
  await page.click('#startveil');
  await page.waitForTimeout(4200);
}

/* pick the nearest stone and perform a synthetic sidearm throw.
   sweep ≈ screens of travel; stepping the physics synchronously avoids
   headless rAF throttling. returns {skips, tut, whisper} */
function throwOnce(page, { sweep = 1.3, rise = -0.02, snap = 0.55 } = {}) {
  return page.evaluate(async ([sweep, rise, snap]) => {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    // face the open water (test steps may have left the player facing inland)
    GAME.look.yaw = Math.atan2(DBG.rig.position.x, DBG.rig.position.z);
    GAME.look.pitch = -.05;
    // prefer a genuinely flat stone — the nearest one might be a lump
    let e = null, best = -1;
    for (const en of DBG.StoneField.live) {
      if (en.taken || !en.mesh || !en.props) continue;
      const d = Math.hypot(en.pos.x - DBG.rig.position.x, en.pos.z - DBG.rig.position.z);
      if (d > 40) continue;
      if (en.props.flat > best) { best = en.props.flat; e = en; }
    }
    if (!e) e = DBG.StoneField.nearest(DBG.rig.position, 40);
    if (!e) return { error: 'no stone in range' };
    DBG.Interaction.pickup(e);
    for (let i = 0; i < 60 && !(DBG.Hand.held && GAME.state === 'INSPECT'); i++) await sleep(100);
    if (!DBG.Hand.held) return { error: 'pickup failed' };
    DBG.beginSwing();
    if (GAME.state !== 'SWING') return { error: 'swing did not start: ' + GAME.state };
    const G = DBG.Gesture, now = performance.now() / 1000, N = 24, dur = .26;
    G.samples = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      G.samples.push({ t: now - dur + dur * t, x: .6 - sweep * t * t * (3 - 2 * t),
        y: rise * t - (t > .78 ? (t - .78) * snap : 0) });
    }
    DBG.endSwing();
    const st = GAME.activeThrow;
    if (!st) return { error: 'no throw spawned' };
    let g = 0;
    while (!st.dead && g < 2400) { DBG.Physics.update(1 / 60); GAME.time += 1 / 60; g++; }
    await sleep(3200);
    return { skips: st.contacts, tut: DBG.Save.d.tutorial,
      whisper: document.getElementById('whisper').textContent,
      windup: st.meta.interp ? +(st.meta.interp.windup || 0).toFixed(2) : null,
      speed: +st.meta.interp.speed.toFixed(1) };
  }, [sweep, rise, snap]);
}

/* tiny assertion collector */
function makeT(name) {
  const results = [];
  return {
    ok(cond, label) { results.push({ label, pass: !!cond }); },
    eq(a, b, label) { results.push({ label: `${label} (${JSON.stringify(a)})`, pass: a === b }); },
    report() {
      let fail = 0;
      for (const r of results) {
        if (!r.pass) fail++;
        console.log(`  ${r.pass ? '✓' : '✗ FAIL'}  ${r.label}`);
      }
      console.log(`${name}: ${results.length - fail}/${results.length} passed`);
      return fail === 0;
    }
  };
}

module.exports = { findChromium, startServer, launch, boot, throwOnce, makeT, ROOT };
