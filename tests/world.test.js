/* the world: jetty walk, ambient skippers, file:// loading, touch boot */
const path = require('path');
const { startServer, launch, boot, throwOnce, makeT, ROOT } = require('./helpers');

module.exports = async function run() {
  const t = makeT('world');
  const { server, port } = await startServer();
  const { browser, page, errors } = await launch();
  try {
    await boot(page, port);

    // --- jetty is walkable, edges are safe ---
    const jetty = await page.evaluate(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const j = DBG.World.jetty;
      DBG.rig.position.set(j.b.x - j.dir.x * 1.5, .2, j.b.z - j.dir.z * 1.5);
      GAME.look.yaw = Math.atan2(-j.dir.x, -j.dir.z);
      GAME.keys['KeyW'] = true;
      await sleep(4500);
      GAME.keys['KeyW'] = false;
      const p = DBG.rig.position;
      const onDeck = DBG.World.jettyDeck(p.x, p.z);
      const y = p.y;
      GAME.look.yaw += Math.PI / 2;   // try to walk off the side
      GAME.keys['KeyW'] = true;
      await sleep(1500);
      GAME.keys['KeyW'] = false;
      const p2 = DBG.rig.position;
      const safe = DBG.World.jettyDeck(p2.x, p2.z) !== null || DBG.World.terrainH(p2.x, p2.z) > -.32;
      return { onDeck, y: +y.toFixed(2), safe };
    });
    t.ok(jetty.onDeck !== null, 'player can walk onto the jetty');
    t.ok(Math.abs(jetty.y - .98) < .1, `stands at deck height (${jetty.y})`);
    t.ok(jetty.safe, 'cannot fall off the side');

    // --- eli and jun throw stones that really skip ---
    const amb = await page.evaluate(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      DBG.Save.d.tutorial = 5; DBG.Save.d.throws = 20;
      const near = p => { DBG.rig.position.set(p.x + 3, 0, p.z + 3); };
      near(DBG.Eli.pos); DBG.Eli.swing = .5;
      for (let i = 0; i < 40 && !DBG.Physics.stones.some(s => s.owner === 'eli'); i++) await sleep(100);
      const eli = DBG.Physics.stones.find(s => s.owner === 'eli');
      let g = 0;
      while (eli && !eli.dead && g < 2400) { DBG.Physics.update(1 / 60); GAME.time += 1 / 60; g++; }
      near(DBG.Jun.pos); DBG.Jun.update(0); DBG.Jun.swing = .5;
      for (let i = 0; i < 40 && !DBG.Physics.stones.some(s => s.owner === 'jun'); i++) await sleep(100);
      const jun = DBG.Physics.stones.find(s => s.owner === 'jun');
      g = 0;
      while (jun && !jun.dead && g < 2400) { DBG.Physics.update(1 / 60); GAME.time += 1 / 60; g++; }
      return { eliSkips: eli ? eli.contacts : -1, junThrew: !!jun,
        junVisible: DBG.Jun.fig.group.visible, junSeen: DBG.Save.d.junSeen };
    });
    t.ok(amb.eliSkips >= 9, `eli skips an absurd number (${amb.eliSkips})`);
    t.ok(amb.junThrew, 'jun throws at the lagoon');
    t.ok(amb.junVisible, 'jun appears once you have settled in');

    // --- left-handed play: mirror swap works, and the game notices a lefty sweep ---
    const lefty = await page.evaluate(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const beforeMirror = DBG.Hand.mirror;
      DBG.Hand.setHanded('left');
      await sleep(300);
      const out = { swapped: DBG.Hand.mirror === -beforeMirror,
        offsetMirrored: Math.sign(DBG.Hand.baseOffset().x) === -Math.sign(beforeMirror * .3) };
      DBG.Hand.setHanded('right');
      // simulate a consistent left-handed sweep history
      DBG.Save.d.throws = 9; DBG.Save.d.sweepBias = .7; DBG.Save.d.handHinted = false;
      return out;
    });
    t.ok(lefty.swapped, 'handedness swap mirrors the hand rig');
    t.ok(lefty.offsetMirrored, 'left hand sits on the left of the screen');
    const leftThrow = await throwOnce(page, { sweep: -1.3 });   // a lefty's sweep direction
    t.ok(!leftThrow.error && leftThrow.skips >= 3, `reversed sweep still throws (${leftThrow.skips} skips)`);
    const hinted = await page.evaluate(() => DBG.Save.d.handHinted);
    t.ok(hinted, 'a consistent lefty sweep earns the settings whisper');

    // --- eli watches three throws, then asks ---
    const invite = await page.evaluate(async () => {
      DBG.Save.d.tutorial = 5; DBG.Save.d.openStage = 0;
      DBG.Save.d.eliMet = true; DBG.Save.d.eliInvited = true; DBG.Save.d.eliAsked = false;
      DBG.Save.d.eliWatched = 0; DBG.Save.d.throws = 5;
      const p = DBG.Eli.pos;
      DBG.rig.position.set(p.x + 4, 0, p.z + 4);
      return DBG.guidanceLine();
    });
    t.ok(invite.includes('watch') || invite.includes('old man'),
      `guidance points at throwing for eli (${invite.slice(0, 40)}…)`);
    for (let i = 0; i < 3; i++) await throwOnce(page);
    const asked = await page.evaluate(() => ({ asked: DBG.Save.d.eliAsked,
      watched: DBG.Save.d.eliWatched, stage: DBG.Save.d.openStage }));
    t.ok(asked.watched >= 3, `eli counted the throws he saw (${asked.watched})`);
    t.ok(asked.asked && asked.stage >= 1, 'three watched throws earn “You entering?”');

    // --- crouch: hold c, get low — the release height is yours ---
    const crouch = await page.evaluate(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const up = DBG.camera.position.y;
      GAME.keys['KeyC'] = true;
      await sleep(1200);
      const down = DBG.camera.position.y;
      GAME.keys['KeyC'] = false;
      await sleep(1200);
      return { up: +up.toFixed(2), down: +down.toFixed(2), back: +DBG.camera.position.y.toFixed(2) };
    });
    t.ok(crouch.down < crouch.up - .4, `crouch lowers the eye (${crouch.up} → ${crouch.down})`);
    t.ok(crouch.back > crouch.down + .4, 'standing back up restores it');

    // --- file:// still boots and plays (no pointer lock, no server) ---
    const p2 = await browser.newPage({ viewport: { width: 900, height: 600 } });
    const errs2 = [];
    p2.on('pageerror', e => errs2.push(String(e.message)));
    await p2.goto('file://' + path.join(ROOT, 'index.html'), { waitUntil: 'load' });
    await p2.waitForTimeout(3000);
    await p2.click('#startveil');
    await p2.waitForTimeout(4200);
    const fileBoot = await p2.evaluate(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const e = DBG.StoneField.nearest(DBG.rig.position, 40);
      DBG.Interaction.pickup(e);
      for (let i = 0; i < 60 && !DBG.Hand.held; i++) await sleep(100);
      return { state: GAME.state, held: !!DBG.Hand.held, locked: GAME.locked };
    });
    t.ok(fileBoot.held && !fileBoot.locked, 'file:// play works without pointer lock');
    t.ok(errs2.length === 0, `file:// no page errors (${errs2.slice(0, 2).join('; ') || 'clean'})`);
    await p2.close();

    t.ok(errors.length === 0, `no page errors (${errors.slice(0, 2).join('; ') || 'clean'})`);
  } finally {
    await browser.close(); server.close();
  }
  return t.report();
};

if (require.main === module) module.exports().then(ok => process.exit(ok ? 0 : 1));
