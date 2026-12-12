/* film: freeze the clock, step frames, grab the canvas around the player */
const { W } = require('./lib');
async function film(page, name, frames, opts = {}) {
  const shots = [];
  const every = opts.every || 2, cw = opts.w || 520, ch = opts.h || 300;
  for (let i = 0; i < frames; i++) {
    if (opts.before) await opts.before(i);
    await page.evaluate(n => __dbg.stepFrames(n), every);
    const url = await page.evaluate(([cw, ch, oy]) => {
      const c = document.querySelector('canvas'), P = __dbg.P, G = __dbg.G;
      const sc = c.width / __dbg.VW;
      const sx = (P.x - G.camX) * sc, sy = (P.y - G.camY) * sc;
      const o = document.createElement('canvas'); o.width = cw; o.height = ch;
      o.getContext('2d').drawImage(c, sx - cw / 2, sy - ch + (oy || 40), cw, ch, 0, 0, cw, ch);
      return o.toDataURL('image/png');
    }, [cw, ch, opts.oy]);
    shots.push(Buffer.from(url.split(',')[1], 'base64'));
  }
  const fs = require('fs');
  fs.mkdirSync('/tmp/film', { recursive: true });
  shots.forEach((b, i) => fs.writeFileSync(`/tmp/film/${name}_${String(i).padStart(3, '0')}.png`, b));
  return shots.length;
}
module.exports = { film };
