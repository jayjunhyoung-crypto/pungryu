const { open, newChar, W, D } = require('./lib');
(async () => {
  for (const [nm, vw, vh, ins] of [['land', 844, 390, '0px 47px 21px 47px'], ['port', 390, 844, '47px 0px 34px 0px']]) {
    const { browser, page, errs } = await open({ ctx: { viewport: { width: vw, height: vh }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } });
    await newChar(page);
    await D(page, ins => { document.getElementById('safeProbe').style.padding = ins; __dbg.resize(); __dbg.closeWin(); __dbg.goMap('peachfield'); }, ins);
    await W(2500);
    await D(page, () => __dbg.setAuto(true, true));
    await W(5000);
    await page.screenshot({ path: `/tmp/mob_${nm}.png` });
    console.log(nm, await D(page, () => ({ kills: __dbg.S.kills, hp: __dbg.S.hp })), errs);
    await browser.close();
  }
})();
