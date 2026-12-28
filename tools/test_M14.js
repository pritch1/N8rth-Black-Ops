/* M14 test: look and feel polish. No background canvas (same colours as CSS), keyboard on the map, reduced motion, calmer headings,
   Links and Settings windows filled, phone layout of every tab, contrast of the palette (unchanged) against the panel colour. */
const { chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const fs = require('fs'), path = require('path');
const SHOTS = path.join(__dirname, '..', 'dist', 'shots14'); fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const hex = (h) => { h = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.substr(i, 2), 16) / 255); };
const Lum = (c) => { const [r, g, b] = hex(c).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const x = Lum(a), y = Lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

(async () => {
  const { srv, url } = await serve();
  const browser = await chromium.launch();
  let c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK, { match: /(?:go|intel)\.northblackops\.com\/(api\/v1\/)?(health|summary)/, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: { ok: true, version: '0.16.0' } }] }), page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(400);
  console.log('No background');
  check('no background canvas any more', (await page.$('#cBg')) === null && (await page.$$('#stage canvas')).length === 2);
  const bg = await page.evaluate(() => getComputedStyle(document.getElementById('stage')).backgroundImage);
  check('the backdrop is the same two colours as before, as plain CSS', /radial-gradient/.test(bg) && /13, 21, 34/.test(bg) && /5, 8, 13/.test(bg), bg);
  const ms = await page.evaluate(() => __nbo.benchDraw(20));
  check('drawing the whole map stays fast', ms < 40, ms.toFixed(1) + ' ms per frame');

  console.log('Keyboard');
  await page.focus('#stage');
  const before = await page.evaluate(() => ({ cx: __nbo.M.cx, s: __nbo.M.scale }));
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('+'); await sleep(100);
  const after = await page.evaluate(() => ({ cx: __nbo.M.cx, s: __nbo.M.scale }));
  check('arrow keys pan and + zooms the map', after.cx > before.cx && after.s > before.s, JSON.stringify([before, after]));
  await page.keyboard.press('0'); await sleep(700);
  check('0 shows the whole universe again', await page.evaluate(() => __nbo.allInView()));
  check('the map can be reached with Tab and says how to use it', (await page.getAttribute('#stage', 'tabindex')) === '0' && /Arrow keys pan/.test(await page.getAttribute('#stage', 'aria-label')));
  await page.click('[data-tool="settings"] .tb');
  check('Settings lists the keyboard keys', /arrows move, \+ and − zoom, 0 shows everything/.test(await page.textContent('#win-settings')));
  await page.click('[data-tool="layers"] .tb');
  check('the Map window has 2D/3D, the line switches and a way to the bridges (0.17.81)', await page.isVisible('#win-layers #m3d') && (await page.$('#win-layers [data-layer="huLines"]')) !== null && await page.isVisible('#lkAnsi'));
  await page.uncheck('#win-layers [data-layer="ansiblex"]');
  check('a line switch is remembered', !(await page.isChecked('#win-layers [data-layer="ansiblex"]')) && await page.evaluate(() => JSON.parse(localStorage.getItem('nbo.layers')).ansiblex === false));
  await page.check('#win-layers [data-layer="ansiblex"]');
  await page.click('#lkAnsi'); await sleep(300);
  check('"Edit Ansiblex bridges" opens PULSE at the bridges box', await page.isVisible('#puAnsi'));

  console.log('Headings and contrast (palette unchanged)');
  await page.click('#tabs [data-tab="blops"]'); await page.click('#subtabs [data-sub="intel"]');
  const h = await page.evaluate(() => { const e = document.querySelector('h3.sh'); const s = getComputedStyle(e); return { size: parseFloat(s.fontSize), tt: s.textTransform }; });
  check('section headings are small capitals like the rest of the panel', h.size <= 12 && h.tt === 'uppercase', JSON.stringify(h));
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'core.css'), 'utf8');
  const v = (k) => new RegExp('--' + k + ':(#[0-9a-f]{6})').exec(css)[1];
  const rows = ['text', 'muted', 'accent', 'amber'].map((k) => [k, ratio(v(k), '#0a1019')]);
  check('text colours meet WCAG AA (4.5:1) on the panel', rows.every(([, r]) => r >= 4.5), rows.map(([k, r]) => k + ' ' + r.toFixed(1)).join(', '));
  check('palette values unchanged', v('text') === '#d6e2ee' && v('muted') === '#7f93a8' && v('accent') === '#4fd1e8' && v('amber') === '#ffb454' && /--bg:#05080d/.test(css));
  check('no page errors', realErrors(c.log).length === 0, realErrors(c.log).join(' | '));
  await c.ctx.close();

  console.log('Reduced motion');
  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK, { match: /(?:go|intel)\.northblackops\.com\/(api\/v1\/)?(health|summary)/, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: { ok: true, version: '0.16.0' } }] }); page = c.page;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(300);
  await page.fill('#q', 'Jita').catch(() => {});
  const jump = await page.evaluate(() => { const i = __nbo.idx('Jita'); document.getElementById('q') ? 0 : 0; const s = window.__nbo; return null; });
  await page.press('#q', 'Enter').catch(() => {});
  await sleep(60);
  const rm = await page.evaluate(() => ({ settled: __nbo.settled(), w: __nbo.world(__nbo.idx('Jita')), ...__nbo.mid() }));
  check('with reduced motion the map jumps at once (no glide, no pulse)', rm.settled && Math.abs(rm.w.x - rm.cx) < 1e-6 && Math.abs(rm.w.y - rm.cy) < 1e-6, JSON.stringify(rm));
  await c.ctx.close();

  console.log('Phone: every tab');
  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK, { match: /(?:go|intel)\.northblackops\.com\/(api\/v1\/)?(health|summary)/, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: { ok: true, version: '0.16.0' } }], viewport: { width: 390, height: 844 }, mobile: true, touch: true }); page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(300);
  await page.evaluate(() => { __nbo.applyRange(__nbo.idx('Kuharah'), 0, 5); __nbo.target.set(__nbo.idx('MC6O-F')); });
  const noSide = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && document.getElementById('rpBody').scrollWidth <= document.getElementById('rpBody').clientWidth + 1);
  let ok = true; const bad = [];
  for (const s of ['range', 'route', 'fleet', 'intel']) { await page.click('#subtabs [data-sub="' + s + '"]'); await sleep(200); if (!(await noSide())) { ok = false; bad.push(s); } await page.screenshot({ path: path.join(SHOTS, 'phone-' + s + '.jpg'), type: 'jpeg', quality: 70 }); }
  for (const t of ['hunters', 'pulse']) { await page.click('#tabs [data-tab="' + t + '"]'); await sleep(400); if (!(await noSide())) { ok = false; bad.push(t); } await page.screenshot({ path: path.join(SHOTS, 'phone-' + t + '.jpg'), type: 'jpeg', quality: 70 }); }
  check('phone width: no sideways scrolling on any tab', ok, bad.join(', '));
  const small = await page.evaluate(() => [...document.querySelectorAll('#rpBody .btn.sm')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 30).length);
  check('phone: small buttons are at least 30 px tall (easier to tap)', small === 0, String(small));
  check('no page errors (phone)', realErrors(c.log).length === 0, realErrors(c.log).join(' | '));
  await c.ctx.close();
  await browser.close(); srv.close();
  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
