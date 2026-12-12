const { open, newChar, W, D } = require('./lib');
(async () => {
  const { browser, page, errs } = await open();
  await newChar(page);
  await page.screenshot({ path: '/tmp/e1_start.png' });
  console.log(await D(page, () => ({ map: __dbg.G.map, mode: __dbg.G.mode, lv: __dbg.S.lv, job: __dbg.S.job, win: __dbg.WIN && __dbg.WIN.name, quests: Object.keys(__dbg.S.q || {}) })));
  console.log('errs', errs);
  await browser.close();
})();
