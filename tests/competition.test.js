/* the stillwater open: event start, turn cycle, targets, finish & progression */
const { startServer, launch, boot, throwOnce, makeT } = require('./helpers');

module.exports = async function run() {
  const t = makeT('competition');
  const { server, port } = await startServer();
  const { browser, page, errors } = await launch();
  try {
    await boot(page, port);
    // --- event start + player turn + opponent turn ---
    const start = await page.evaluate(async () => {
      DBG.Save.d.tutorial = 5; DBG.Save.d.openStage = 1;
      DBG.Competition.start(0);
      await new Promise(r => setTimeout(r, 500));
      return { active: DBG.Competition.active, turn: DBG.Competition.turn,
        bar: document.getElementById('scorebar').textContent,
        stones: DBG.StoneField.entries.filter(e => !e.taken &&
          Math.hypot(e.pos.x - DBG.rig.position.x, e.pos.z - DBG.rig.position.z) < 6).length };
    });
    t.ok(start.active, 'event starts');
    t.eq(start.turn, 'you', 'player throws first');
    t.ok(start.bar.includes('pure skip'), 'scorebar shows the event');
    t.ok(start.stones >= 5, `stones provided at the mark (${start.stones})`);
    const th = await throwOnce(page);
    t.ok(!th.error, `competition throw completes (${th.error || th.skips + ' skips'})`);
    const opp = await page.evaluate(async () => {
      for (let i = 0; i < 900; i++) {
        await new Promise(r => setTimeout(r, 100));
        if (DBG.Competition.turn === 'you' && !DBG.Competition.opponentStone && !DBG.Opponent.phase) break;
        if (!DBG.Competition.active) break;
      }
      return { you: DBG.Competition.you, opp: DBG.Competition.opp, throwNum: DBG.Competition.throwNum };
    });
    t.ok(opp.opp > 0, `maya threw and scored (${opp.opp})`);
    t.eq(opp.throwNum, 2, 'turn advances to throw 2');
    await page.evaluate(() => DBG.Competition.end());

    // --- targets respect the count rules ---
    const tg = await page.evaluate(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      DBG.Save.d.openStage = 3;
      DBG.Competition.start(2);
      await sleep(400);
      const bell = DBG.Targets.list.find(x => x.kind === 'bell');
      const plate = DBG.Targets.list.find(x => x.kind === 'plate');
      const out = {};
      const dart = (target, contacts) => {
        const back = DBG.rig.position.clone().sub(target.pos).setY(0).normalize();
        const org = target.pos.clone().addScaledVector(back, 5); org.y = target.pos.y + .05;
        const st = DBG.Physics.launchNPCStone(org, back.clone().negate(), 15, .1, 45, 'player');
        st.contacts = contacts;
        GAME.activeThrow = null;
        return st;
      };
      let st = dart(bell, 6);
      for (let i = 0; i < 200 && !st.dead && bell.scoredBy !== st; i++) await sleep(30);
      out.bellHit = bell.scoredBy === st; out.pts = DBG.Competition.you;
      const before = DBG.Competition.you;
      st = dart(plate, 2); // needs exactly 4 — should deflect, not score
      for (let i = 0; i < 200 && !st.dead && plate.scoredBy !== st; i++) await sleep(30);
      out.plateTouched = plate.scoredBy === st;
      out.plateScored = DBG.Competition.you > before;
      DBG.Competition.end();
      return out;
    });
    t.ok(tg.bellHit && tg.pts === 6, `bell struck after 6 skips scores 6 (${tg.pts})`);
    t.ok(tg.plateTouched && !tg.plateScored, 'plate hit on wrong count deflects without scoring');

    // --- finish paths: win → progression; the grey final → credits + nickname ---
    const fin = await page.evaluate(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const out = {};
      DBG.Save.d.openStage = 2;
      DBG.Competition.start(1);
      await sleep(300);
      DBG.Competition.you = 48; DBG.Competition.opp = 40; DBG.Competition.throwNum = 3;
      DBG.Competition.finish();
      await sleep(6500);
      out.dist = { wins: DBG.Save.d.wins.slice(), stage: DBG.Save.d.openStage,
        camp: DBG.campWon('sw_dist') };
      // jump the ladder to the championship final
      DBG.CAMPAIGN.forEach(e => { if (e.id !== 'g_final') DBG.Save.d.camp.won[e.id] = true; });
      DBG.Competition.start('g_final');
      for (let i = 0; i < 120 && !DBG.Competition.active; i++) await sleep(100);
      out.finalVenue = DBG.World.key;
      out.rival = DBG.Competition.ev.rival;
      DBG.Competition.you = 16; DBG.Competition.opp = 15; DBG.Competition.throwNum = 1;
      DBG.Competition.finish();
      for (let i = 0; i < 160 && !(DBG.Credits.active || GAME.state === 'CREDITS'); i++) await sleep(100);
      out.one = { nickname: DBG.Save.d.nickname, credits: DBG.Credits.active || GAME.state === 'CREDITS' };
      return out;
    });
    t.ok(fin.dist.wins.includes('dist') && fin.dist.camp, 'distance win records in the campaign');
    t.eq(fin.finalVenue, 'grey', 'the final travels to grey sound');
    t.eq(fin.rival, 'eli', 'eli waits at the end');
    t.ok(fin.one.credits, 'winning the final rolls credits');
    t.ok(!!fin.one.nickname, `a nickname is inferred (“${fin.one.nickname}”)`);
    t.ok(errors.length === 0, `no page errors (${errors.slice(0, 2).join('; ') || 'clean'})`);
  } finally {
    await browser.close(); server.close();
  }
  return t.report();
};

if (require.main === module) module.exports().then(ok => process.exit(ok ? 0 : 1));
