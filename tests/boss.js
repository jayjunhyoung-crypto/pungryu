const { open, newChar, W, D } = require('./lib');
(async () => {
  const { browser, page, errs } = await open();
  await newChar(page);
  const res = await D(page, () => {
    const D = __dbg; D.closeWin(); D.FROZEN = true;
    D.S.lv = 16; D.advanceTo('musin'); for (const id of D.JOBS.musin.skills) D.S.sk[id] = D.SK[id].req <= 16 ? 5 : 0; D.recalc(); D.S.hp = D.ST.mhp; D.S.mp = D.ST.mmp;
    D.goMap(D.bossMap('wking')); return D.bossMap('wking');
  });
  await W(1500);
  let t = 0, out;
  while (t < 240) {
    out = await D(page, () => { const D = __dbg; if (D.P.dead) D.revive(); if (!D.AUTO.on) D.setAuto(true, true); if (D.S.hp < D.ST.mhp * 0.4) D.S.hp = D.ST.mhp; D.S.mp = D.ST.mmp; D.stepFrames(60, 1 / 60, true); const b = D.G.boss; return { map: D.G.map, boss: b ? Math.round(b.hp / b.mhp * 100) : null, dead: b && b.dead }; });
    t++; if (out.dead || out.boss === 0) break;
  }
  console.log('boss map', res, 'after', t, 's', out);
  await page.screenshot({ path: '/tmp/boss_end.png' });
  console.log('errs', errs);
  await browser.close();
})();
