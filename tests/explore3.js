const { open, newChar, W, D } = require('./lib');
const { film } = require('./film');
(async () => {
  const { browser, page, errs } = await open();
  await newChar(page);
  await D(page, () => { __dbg.closeWin(); __dbg.goMap('peachfield'); });
  await W(2200);
  await D(page, () => { __dbg.FROZEN = true; const P = __dbg.P, G = __dbg.G; for (const m of G.mobs) { if (m.plat.ground) { m.x = Math.max(m.x, 1200); } } P.x = 500; P.inv = 0; });
  await D(page, () => __dbg.stepFrames(30));
  // walk right
  await D(page, () => __dbg.IN.held.add('right'));
  await film(page, 'walk', 24, { every: 3 });
  await D(page, () => __dbg.IN.held.delete('right'));
  // punch a meju placed in front
  await D(page, () => { const P = __dbg.P, G = __dbg.G; const m = G.mobs.find(m => m.key === 'meju' && m.plat.ground); m.x = P.x + P.face * 75; m.st = 'idle'; m.t = 9; m.vx = 0; P.inv = 5; });
  await D(page, () => __dbg.stepFrames(5));
  await film(page, 'punch', 30, { every: 2, before: async i => { if (i === 0 || i === 14) await D(page, () => { __dbg.IN.pressed.add('atk'); __dbg.IN.held.add('atk'); }); if (i === 1 || i === 15) await D(page, () => __dbg.IN.held.delete('atk')); } });
  // pebble at a mob 300 px away
  await D(page, () => { const P = __dbg.P, G = __dbg.G; const m = G.mobs.find(m => !m.dead && m.plat.ground); m.x = P.x + P.face * 300; m.st = 'idle'; m.t = 9; __dbg.S.mp = 99; });
  await D(page, () => __dbg.stepFrames(30));
  await film(page, 'pebble', 36, { every: 2, w: 760, before: async i => { if (i === 0) await D(page, () => { __dbg.IN.pressed.add('sk0'); }); } });
  // get hit by touching a squirrel
  await D(page, () => { const P = __dbg.P, G = __dbg.G; P.inv = 0; const m = G.mobs.find(m => m.key === 'squirrel' && !m.dead && m.plat.ground) || G.mobs.find(m => !m.dead); m.plat = P.on; m.y = P.y; m.x = P.x + P.face * 40; m.st = 'idle'; m.t = 9; });
  await film(page, 'hurt', 30, { every: 2 });
  console.log('errs', errs);
  await browser.close();
})();
