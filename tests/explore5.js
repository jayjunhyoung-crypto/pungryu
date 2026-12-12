const { open, newChar, W, D } = require('./lib');
const { film } = require('./film');
(async () => {
  const { browser, page, errs } = await open();
  await newChar(page);
  await D(page, () => { __dbg.closeWin(); __dbg.goMap('peachfield'); });
  await W(2200);
  await D(page, () => { __dbg.FROZEN = true; const P = __dbg.P, G = __dbg.G; for (const m of G.mobs) m.x = 9000; const r = G.W.ropes[0]; P.x = r.x; P.y = r.y2; P.on = r.bot; P.safeT = 99; });
  await D(page, () => { __dbg.IN.held.add('up'); });
  await film(page, 'climb', 12, { every: 4, h: 360, oy: 60 });
  await D(page, () => { __dbg.IN.held.delete('up'); });
  await D(page, () => { const P = __dbg.P; P.climb = null; const G = __dbg.G; P.x = 600; P.y = G.W.gy; P.on = G.W.plats[0]; P.vy = 0; __dbg.IN.pressed.add('jump'); __dbg.IN.held.add('right'); });
  await film(page, 'jump', 16, { every: 3, h: 360, oy: 60 });
  await D(page, () => { __dbg.IN.held.delete('right'); });
  console.log('ropes', await D(page, () => __dbg.G.W.ropes.length), errs);
  await browser.close();
})();
