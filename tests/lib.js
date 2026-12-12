const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const W = ms => new Promise(r => setTimeout(r, ms));
async function open(opts = {}) {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 720 } }, opts.ctx || {}));
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 3).join('\n')));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); });
  await page.goto('file:///home/claude/pungryu/dist/index.html#debug');
  await W(1200);
  return { browser, ctx, page, errs };
}
async function newChar(page) {
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
  await page.reload(); await W(1200);
  await page.click('#slots .big'); await W(300);
  await page.click('#slots .big'); await W(1800);
}
const D = (page, fn, arg) => page.evaluate(fn, arg);
module.exports = { open, newChar, W, D };
