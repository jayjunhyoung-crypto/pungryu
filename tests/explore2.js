const { open, newChar, W, D } = require('./lib');
(async () => {
  const { browser, page, errs } = await open();
  await newChar(page);
  await D(page, () => { __dbg.closeWin(); __dbg.goMap('peachfield'); });
  await W(2500);
  const info = await D(page, () => { const P = __dbg.P; return { px: P.x, py: P.y, mobs: __dbg.G.mobs.map(m => [m.key, Math.round(m.x), Math.round(m.y)]) }; });
  console.log(JSON.stringify(info));
  await page.screenshot({ path: '/tmp/e2_field.png' });
  // stand next to nearest ground mob and punch
  await D(page, () => { const P = __dbg.P, G = __dbg.G; const m = G.mobs.filter(m => m.key === 'meju' && m.plat.ground)[0] || G.mobs[0]; P.x = m.x - 70; P.face = 1; m.x = P.x + 70; m.st = 'idle'; m.t = 5; });
  await W(200);
  for (let i = 0; i < 12; i++) { if (i % 4 === 0) await page.keyboard.press('z'); await page.screenshot({ path: `/tmp/e2_punch_${String(i).padStart(2, '0')}.png`, clip: { x: 340, y: 300, width: 600, height: 380 } }); await W(60); }
  // pebble
  await D(page, () => { const P = __dbg.P, G = __dbg.G; const m = G.mobs.filter(m => m.plat.ground && !m.dead)[0]; P.x = m.x - 320; P.face = 1; m.st = 'idle'; m.t = 5; __dbg.S.mp = 99; });
  await W(300);
  for (let i = 0; i < 14; i++) { if (i === 0) await page.keyboard.press('a'); await page.screenshot({ path: `/tmp/e2_peb_${String(i).padStart(2, '0')}.png`, clip: { x: 200, y: 280, width: 880, height: 400 } }); await W(50); }
  console.log('hotbar', await D(page, () => __dbg.hotbar()));
  console.log('errs', errs);
  await browser.close();
})();
