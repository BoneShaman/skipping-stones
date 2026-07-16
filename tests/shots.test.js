/* visual tour — writes screenshots to tests/shots/ for eyeballing. always "passes". */
const fs = require('fs');
const path = require('path');
const { startServer, launch, boot } = require('./helpers');

module.exports = async function run() {
  const dir = path.join(__dirname, 'shots');
  fs.mkdirSync(dir, { recursive: true });
  const { server, port } = await startServer();
  const { browser, page } = await launch({ context: { viewport: { width: 1280, height: 720 } } });
  try {
    await boot(page, port);
    const shot = n => page.screenshot({ path: path.join(dir, n + '.png') });
    await shot('01-boot');
    await page.evaluate(() => { const s = DBG.Weather.sun().dir;
      GAME.look.yaw = Math.atan2(-s.x, -s.z); GAME.look.pitch = .1; });
    await page.waitForTimeout(500); await shot('02-toward-sun');
    await page.evaluate(() => { const j = DBG.World.jetty;
      DBG.rig.position.set(j.b.x + j.dir.x * 11, .98, j.b.z + j.dir.z * 11);
      GAME.look.yaw = Math.atan2(-j.dir.x, -j.dir.z); GAME.look.pitch = -.08; });
    await page.waitForTimeout(500); await shot('03-jetty-deck');
    for (const w of ['mist', 'autumn', 'evening', 'moon']) {
      await page.evaluate(k => DBG.Weather.set(k, true), w);
      await page.waitForTimeout(1600); await shot('0' + (4 + ['mist','autumn','evening','moon'].indexOf(w)) + '-' + w);
    }
    await page.evaluate(() => { DBG.Weather.set('gold', true); DBG.Notebook.show(); });
    await page.waitForTimeout(600); await shot('08-notebook');
    await page.evaluate(() => { DBG.Notebook.hide(); DBG.Save.d.openStage = 1; DBG.Papercard.show(); });
    await page.waitForTimeout(600); await shot('09-poster');
    await page.evaluate(() => DBG.Papercard.hide());
    console.log(`shots: written to ${dir}`);
  } finally {
    await browser.close(); server.close();
  }
  console.log('shots: done (visual — inspect manually)');
  return true;
};

if (require.main === module) module.exports().then(ok => process.exit(ok ? 0 : 1));
