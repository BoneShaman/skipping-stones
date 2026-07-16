/* the full ladder: venues load, modes work, progression runs stillwater → grey final → credits */
const { startServer, launch, boot, throwOnce, makeT } = require('./helpers');

module.exports = async function run() {
  const t = makeT('campaign');
  const { server, port } = await startServer();
  const { browser, page, errors } = await launch();
  try {
    await boot(page, port);

    // --- all six venues load and are standable ---
    const venues = await page.evaluate(async () => {
      const out = [];
      for (const k of ['quarry', 'kasa', 'mirror', 'cut', 'grey', 'stillwater']) {
        await DBG.Venue.load(k, { instant: true });
        const g = DBG.World.groundAt(DBG.rig.position.x, DBG.rig.position.z);
        out.push({ k, ok: g.ok, stones: DBG.StoneField.entries.length,
          fixtures: DBG.World.cur.fixtures, weather: DBG.Weather.curKey });
      }
      return out;
    });
    t.ok(venues.every(v => v.ok), 'player stands on solid ground at every venue');
    t.ok(venues.every(v => v.stones > 80), 'stones seed at every venue');
    t.ok(venues.filter(v => v.fixtures).length === 1, 'jetty & locals exist only at stillwater');

    // --- venue physics character ---
    const phys = await page.evaluate(async () => {
      const out = {};
      await DBG.Venue.load('mirror', { instant: true });
      out.mirrorDrag = DBG.World.cur.dragMul;
      out.mirrorWind = DBG.Weather.windAt(DBG.rig.position).length();
      await DBG.Venue.load('grey', { instant: true });
      out.greyWave = +DBG.Weather.waveAmp().toFixed(3);
      out.greyWind = DBG.Weather.windAt(DBG.rig.position).length();
      await DBG.Venue.load('quarry', { instant: true });
      out.quarryEcho = DBG.World.cur.echo;
      await DBG.Venue.load('stillwater', { instant: true });
      out.swWave = +DBG.Weather.waveAmp().toFixed(3);
      return out;
    });
    t.ok(phys.mirrorDrag < 1, `thin air at mirror basin (drag ×${phys.mirrorDrag})`);
    t.ok(phys.greyWave > phys.swWave * 1.5, `grey sound waves are heavy (${phys.greyWave} vs ${phys.swWave})`);
    t.ok(phys.quarryEcho > 0, 'the quarry echoes');

    // --- march the whole ladder: win every event by direct score injection,
    //     but genuinely start each one (venue travel + mode setup) ---
    const ladder = await page.evaluate(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      DBG.Save.d.tutorial = 5; DBG.Save.d.openStage = 1;
      const log = [];
      for (const ev of DBG.CAMPAIGN) {
        DBG.Competition.start(ev.id);
        for (let i = 0; i < 100 && !DBG.Competition.active; i++) await sleep(100);
        if (!DBG.Competition.active) { log.push(ev.id + ':failed-to-start'); break; }
        const entry = {
          id: ev.id, venue: DBG.World.key, mode: ev.mode,
          targets: DBG.Targets.active, countRule: DBG.Targets.countRule,
          table: !!DBG.Competition.tableGroup, pool: DBG.Competition.pool ? DBG.Competition.pool.length : 0,
          bar: document.getElementById('scorebar').textContent.slice(0, 30),
        };
        // skip to a winning finish
        DBG.Competition.you = 99; DBG.Competition.opp = 1;
        DBG.Competition.throwNum = ev.throws;
        DBG.Competition.finish();
        for (let i = 0; i < 200 && DBG.Competition.active; i++) await sleep(100);
        entry.won = DBG.campWon(ev.id);
        log.push(entry);
        if (ev.id === 'g_final') break;
      }
      // credits begin ten seconds after the final whisper
      for (let i = 0; i < 140 && !(DBG.Credits.active || GAME.state === 'CREDITS'); i++) await sleep(100);
      return { log, unlocked: DBG.campUnlockedIdx(), nickname: DBG.Save.d.nickname,
        credits: DBG.Credits.active || GAME.state === 'CREDITS' };
    });
    const l = ladder.log;
    t.eq(l.length, 14, 'all fourteen events ran');
    t.ok(l.every(e => e.won), 'every event can be won and recorded');

    t.ok(l.find(e => e.id === 'q_pure').venue === 'quarry', 'campaign travels to the quarry');
    t.ok(l.find(e => e.id === 'k_line').targets && !l.find(e => e.id === 'k_line').countRule,
      'call your line uses order, not counts');
    t.ok(l.find(e => e.id === 'm_drawn').table && l.find(e => e.id === 'm_drawn').pool === 6,
      'stones drawn lays six stones on the table');
    t.ok(l.find(e => e.id === 'g_final').venue === 'grey', 'the final is at grey sound');
    t.eq(ladder.unlocked, 14, 'ladder fully unlocked after the final');
    t.ok(!!ladder.nickname, `nickname inferred (“${ladder.nickname}”)`);
    t.ok(ladder.credits, 'the championship rolls credits');

    t.ok(errors.length === 0, `no page errors (${errors.slice(0, 3).join('; ') || 'clean'})`);
  } finally {
    await browser.close(); server.close();
  }
  return t.report();
};

if (require.main === module) module.exports().then(ok => process.exit(ok ? 0 : 1));
