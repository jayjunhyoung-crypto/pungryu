const { open, newChar, W, D } = require('./lib');
const { film } = require('./film');
(async () => {
  const { browser, page, errs } = await open();
  await newChar(page);
  await D(page, () => { __dbg.closeWin(); __dbg.S.lv = 8; __dbg.recalc(); __dbg.goMap('jeolgu'); });
  await W(2200);
  await D(page, () => { __dbg.FROZEN = true; const P = __dbg.P, G = __dbg.G; const m = G.mobs.find(m => m.key === 'rabbit' && m.plat.ground) || G.mobs.find(m => m.key === 'rabbit');
    P.x = m.x - 120; P.y = m.y; P.on = m.plat; P.face = 1; P.inv = 0; P.safeT = 0; m.aggro = 10; m.t = 0; m.st = 'idle'; for (const o of G.mobs) if (o !== m) o.x = 5000; });
  await film(page, 'slam', 24, { every: 3, w: 700, h: 340 });
  // a charger: borrow a 불가사리 in the same spot
  await D(page, () => { const P = __dbg.P, G = __dbg.G; const m = __dbg.mkMob('bulga', P.on, P.x + 300); m.aggro = 10; m.t = 0; G.mobs.push(m); P.inv = 0; });
  await film(page, 'charge', 24, { every: 3, w: 900, h: 340 });
  console.log('errs', errs);
  await browser.close();
})();
