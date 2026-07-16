/* run every suite: node tests/run-all.js  (or: npm test) */
const suites = ['core', 'physics', 'competition', 'world', 'campaign', 'shots'];
(async () => {
  let allOk = true;
  for (const s of suites) {
    console.log(`\n━━ ${s} ━━`);
    try {
      const ok = await require(`./${s}.test.js`)();
      allOk = allOk && ok;
    } catch (e) {
      console.error(`${s}: CRASHED —`, e.message);
      allOk = false;
    }
  }
  console.log(allOk ? '\nall suites passed' : '\nFAILURES — see above');
  process.exit(allOk ? 0 : 1);
})();
