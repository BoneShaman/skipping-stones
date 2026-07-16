/* skip-physics skill curve: excellent ≫ good ≫ weak; failures fail legibly */
const { startServer, launch, boot, makeT } = require('./helpers');

module.exports = async function run() {
  const t = makeT('physics');
  const { server, port } = await startServer();
  const { browser, page, errors } = await launch();
  try {
    await boot(page, port);
    const sim = (speed, elev, spin, pitch, flat = .85) =>
      page.evaluate(([speed, elev, spin, pitch, flat]) => {
        const P = DBG.Physics;
        const mkQ = () => ({ clone() { return mkQ() }, copy() { return this }, multiply() { return this },
          setFromUnitVectors() { return this }, setFromAxisAngle() { return this } });
        const org = DBG.rig.position.clone(); org.y += 1.25;
        const dir = org.clone().multiplyScalar(-1); dir.y = 0; dir.normalize();
        const props = { r: .042, t: .011, flat, edge: .4, asym: .08, dens: 2600, mass: .19,
          pal: { name: 'test' }, com: { x: 0, y: 0, z: 0 }, rough: .7, wet: 0,
          stability: Math.min(flat * .94, .95), bandF: 30, bandDir: 0, speckle: false };
        const fake = { position: { copy() {} }, quaternion: mkQ(), parent: null, traverse() {},
          geometry: { dispose() {} }, material: { dispose() {} } };
        const vel = dir.clone().multiplyScalar(speed * Math.cos(elev)); vel.y = speed * Math.sin(elev);
        const right = dir.clone().cross(new dir.constructor(0, 1, 0)).normalize();
        const np = new dir.constructor(0, 1, 0).applyAxisAngle(right, pitch);
        const st = P.spawn(props, fake, org, vel, np, spin, 0, 'test', {});
        let g = 0;
        while (!st.dead && g < 60 * 40) { P.update(1 / 60); GAME.time += 1 / 60; g++; }
        return { skips: st.contacts,
          dist: +(st.events.length ? Math.hypot(st.events[st.events.length - 1].pos.x - st.origin.x,
            st.events[st.events.length - 1].pos.z - st.origin.z) : 0).toFixed(0) };
      }, [speed, elev, spin, pitch, flat]);

    const med = async (args, n = 3) => {
      const r = [];
      for (let i = 0; i < n; i++) r.push((await sim(...args)).skips);
      return r.sort((a, b) => a - b)[1];
    };
    const excellent = await med([24, .06, 48, .16]);
    const good = await med([16, .12, 32, .18]);
    const weak = await med([9, .15, 20, .18]);
    const steep = await med([16, .45, 30, .18]);
    const noSpin = await med([18, .1, 4, .18]);
    const eli = await med([20, .09, 50, .17, .92]);

    t.ok(excellent >= 11, `excellent throw: ${excellent} skips (≥11)`);
    t.ok(good >= 5 && good <= 12, `good throw: ${good} skips (5–12)`);
    t.ok(excellent > good, 'excellent beats good');
    t.ok(weak <= 2, `weak throw dies (${weak})`);
    t.ok(steep <= 2, `too steep punches in (${steep})`);
    t.ok(noSpin <= 2, `no spin flutters out (${noSpin})`);
    t.ok(eli >= 11, `eli-grade throw: ${eli} skips (≥11)`);
    t.ok(errors.length === 0, `no page errors (${errors.slice(0, 2).join('; ') || 'clean'})`);
  } finally {
    await browser.close(); server.close();
  }
  return t.report();
};

if (require.main === module) module.exports().then(ok => process.exit(ok ? 0 : 1));
