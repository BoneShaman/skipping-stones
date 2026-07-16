/* core loop: boot, cursor pickup (no pointer lock), E pickup, throw → whisper,
   tutorial, windup bonus, replay, poster card open/close */
const { startServer, launch, boot, throwOnce, makeT } = require('./helpers');

module.exports = async function run() {
  const t = makeT('core');
  const { server, port } = await startServer();
  const { browser, page, errors } = await launch();
  try {
    await boot(page, port);
    await page.waitForTimeout(1800);   // "pick one" appears ~5 s after boot
    const b = await page.evaluate(() => ({ state: GAME.state, stones: DBG.StoneField.live.size,
      hint: document.getElementById('whisper').textContent }));
    t.eq(b.state, 'SHORE', 'boots to SHORE');
    t.ok(b.stones > 20, `stones populate near spawn (${b.stones})`);
    t.eq(b.hint, 'pick one', 'tutorial whispers "pick one"');

    // --- cursor pickup with NO pointer lock (headless never locks) ---
    await page.evaluate(() => {
      const cp = DBG.rig.position;
      let best = null, bd = 1e9;
      for (const e of DBG.StoneField.live) {
        if (e.taken || !e.mesh) continue;
        const d = Math.hypot(e.pos.x - cp.x, e.pos.z - cp.z);
        if (d > 1.5 && d < 4.5 && d < bd) { bd = d; best = e; }
      }
      window.__target = best;
      const to = best.pos.clone().sub(cp);
      GAME.look.yaw = Math.atan2(-to.x, -to.z);
      GAME.look.pitch = -.35;
    });
    await page.waitForTimeout(400);
    // re-project and re-aim up to 3 times — headless frame pacing can shift the projection
    let hovered = false;
    for (let attempt = 0; attempt < 3 && !hovered; attempt++) {
      const pos = await page.evaluate(() => {
        const v = window.__target.mesh.position.clone().project(DBG.camera);
        return { x: (v.x * .5 + .5) * innerWidth, y: (-v.y * .5 + .5) * innerHeight };
      });
      await page.mouse.move(pos.x, pos.y);
      await page.waitForTimeout(400);
      hovered = await page.evaluate(() => !!DBG.Interaction.hoverMesh);
    }
    t.ok(hovered, 'cursor hover highlights stone (unlocked)');
    await page.mouse.down(); await page.mouse.up();
    await page.waitForTimeout(1600);
    t.ok(await page.evaluate(() => !!DBG.Hand.held), 'click picks the stone up');

    // put it down, step back, then pick up with E
    await page.evaluate(async () => {
      DBG.exitInspect(); DBG.Interaction.dropStone();
      await new Promise(r => setTimeout(r, 300));
      const e = DBG.StoneField.nearest(DBG.rig.position, 5);
      window.__target = e;
      // step back so the stone sits comfortably in view, aim yaw AND pitch at it
      const away = DBG.rig.position.clone().sub(e.pos); away.y = 0; away.normalize();
      DBG.rig.position.addScaledVector(away, 1.6);
      const to = e.pos.clone().sub(DBG.rig.position);
      GAME.look.yaw = Math.atan2(-to.x, -to.z);
      GAME.look.pitch = -Math.atan2(1.5, Math.hypot(to.x, to.z));
    });
    await page.waitForTimeout(400);
    // aim is view-centre when the pointer is captured, cursor otherwise — cover both:
    await page.mouse.move(550, 350);
    await page.evaluate(() => { // re-aim the view dead-on (mouse.move may have nudged it if locked)
      const e = window.__target;
      const cam = DBG.camera.getWorldPosition(e.pos.clone().set(0, 0, 0));
      const to = e.mesh.position.clone().sub(cam);
      GAME.look.yaw = Math.atan2(-to.x, -to.z);
      GAME.look.pitch = Math.atan2(to.y, Math.hypot(to.x, to.z));
    });
    await page.waitForTimeout(400);
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(1500);
    t.ok(await page.evaluate(() => !!DBG.Hand.held), 'E picks up the hovered stone');
    await page.evaluate(() => { DBG.exitInspect(); DBG.Interaction.dropStone(); });

    // --- throws, tutorial, windup ---
    const th1 = await throwOnce(page, { sweep: 1.0 });
    t.ok(!th1.error, `throw 1 completes (${th1.error || th1.skips + ' skips'})`);
    t.ok(th1.tut >= 3, `tutorial advances after throw (stage ${th1.tut})`);
    const th2 = await throwOnce(page, { sweep: 1.35 });
    t.ok(!th2.error && th2.skips >= 4, `strong throw skips well (${th2.skips})`);
    t.ok(th2.windup > .3, `windup detected on full sweep (${th2.windup})`);
    t.eq(await page.evaluate(() => DBG.Save.d.tutorial), 5, 'tutorial completes on a good throw');

    // --- replay ---
    const rep = await page.evaluate(async () => {
      DBG.Replay.start();
      await new Promise(r => setTimeout(r, 1000));
      const mid = { state: GAME.state, mesh: !!DBG.Replay.mesh };
      DBG.Replay.stop();
      return { mid, after: GAME.state };
    });
    t.eq(rep.mid.state, 'REPLAY', 'replay starts');
    t.eq(rep.after, 'SHORE', 'replay returns to shore');

    // --- poster card opens and CLOSES every way ---
    await page.evaluate(() => { DBG.Save.d.openStage = 0; DBG.Papercard.show(); });
    await page.waitForTimeout(300);
    t.ok(await page.evaluate(() => DBG.Papercard.open), 'poster card opens (stage 0)');
    await page.click('#pcclose');
    t.ok(await page.evaluate(() => !DBG.Papercard.open), '"walk away" closes it even before invitation');
    await page.evaluate(() => DBG.Papercard.show());
    await page.keyboard.press('Escape');
    t.ok(await page.evaluate(() => !DBG.Papercard.open), 'escape closes it');
    await page.evaluate(() => DBG.Papercard.show());
    await page.evaluate(() => { // click the sheet first (must NOT consume the backdrop handler)
      document.querySelector('#papercard .sheet').click();
    });
    await page.evaluate(() => document.getElementById('papercard').click());
    t.ok(await page.evaluate(() => !DBG.Papercard.open), 'backdrop click closes it after a stray sheet click');

    // --- guidance: the notebook always knows what today is for ---
    const guide = await page.evaluate(() => {
      const out = {};
      DBG.Save.d.tutorial = 0; out.fresh = DBG.guidanceLine();
      DBG.Save.d.tutorial = 5; DBG.Save.d.openStage = 0; DBG.Save.d.eliMet = false;
      out.findEli = DBG.guidanceLine();
      DBG.Save.d.openStage = 1; DBG.Save.d.posterSeen = false;
      out.poster = DBG.guidanceLine();
      DBG.Save.d.posterSeen = true;
      DBG.CAMPAIGN.slice(0, 4).forEach(e => DBG.Save.d.camp.won[e.id] = true);
      out.travel = DBG.guidanceLine();
      // reset
      DBG.Save.d.camp.won = {}; DBG.Save.d.openStage = 1;
      return out;
    });
    t.ok(guide.fresh.includes('throw'), 'guidance: fresh player told to throw');
    t.ok(guide.findEli.includes('old man'), 'guidance: points at eli');
    t.ok(guide.poster.includes('poster'), 'guidance: points at the poster');
    t.ok(guide.travel.includes('quarry') || guide.travel.includes('series'),
      `guidance: points at the next venue (${guide.travel.slice(0, 40)}…)`);

    // --- stamina run: shift is faster, legs run out, breath recovers ---
    const run = await page.evaluate(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const start = DBG.rig.position.clone();
      GAME.look.yaw = Math.atan2(DBG.rig.position.x, DBG.rig.position.z) + Math.PI; // inland, room to run
      GAME.keys['KeyW'] = true; GAME.keys['ShiftLeft'] = true;
      await sleep(2500);
      const stamMid = DBG.Player.stamina;
      GAME.keys['KeyW'] = false; GAME.keys['ShiftLeft'] = false;
      const ranDist = DBG.rig.position.distanceTo(start);
      await sleep(2500);
      return { ranDist: +ranDist.toFixed(1), stamMid: +stamMid.toFixed(2),
        stamAfter: +DBG.Player.stamina.toFixed(2) };
    });
    t.ok(run.stamMid < 1, `running drains stamina (${run.stamMid})`);
    t.ok(run.stamAfter > run.stamMid, `stamina recovers at rest (${run.stamMid} → ${run.stamAfter})`);
    t.ok(run.ranDist > 1, `running covers ground (${run.ranDist} m)`);

    t.ok(errors.length === 0, `no page errors (${errors.slice(0, 2).join('; ') || 'clean'})`);
  } finally {
    await browser.close(); server.close();
  }
  return t.report();
};

if (require.main === module) module.exports().then(ok => process.exit(ok ? 0 : 1));
