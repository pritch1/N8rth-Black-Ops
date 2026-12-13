/* M4 test: Fuel and ISK, plus the three fixes from the M3 review (grey-out, click card with "Set as origin").
   Fuel figures are checked against HAND-WORKED numbers from the brief's formulas (Part 10), not against the page's own code.
   ESI prices are a mock; nothing here talks to the real EVE servers. */
const { chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK, PRICES } = require('./harness');
const fs = require('fs'), path = require('path');

const ROOT = path.join(__dirname, '..');
const UNI = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'universe.json'), 'utf8'));
const SYSBY = Object.fromEntries(UNI.systems.map((s) => [s[1], s]));
const SHOTS = path.join(ROOT, 'dist', 'shots4');
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name), type: 'jpeg', quality: 82 });
const HE = 512.34, NI = 410.5, OX = 650.25, HY = 120; /* mock average prices (see tools/harness.js) */
const iskFmt = (v) => (v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'k' : String(Math.round(v)));
const nfmt = (n) => n.toLocaleString('en-GB');
const dist3 = (a, b) => Math.hypot(a[4] - b[4], a[5] - b[5], a[6] - b[6]);
const SHIP = { blops: 0, carrier: 1, dread: 2, super: 3, titan: 4, fax: 5, jf: 6 };

async function until(page, fn, arg, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { try { const v = await page.evaluate(fn, arg); if (v) return v; } catch (_) { /* navigating */ } await sleep(50); }
  return false;
}
const settle = () => null;
async function setup(page, { origin, ship = 0, jdc = 5, jfc, jfs, iso } = {}) {
  await page.evaluate(() => { document.getElementById('fuelBox').open = true; });
  await page.selectOption('#shipSel', String(ship));
  await page.$eval('#jdc', (e, v) => { e.value = v; e.dispatchEvent(new Event('input')); }, jdc);
  if (jfc !== undefined) await page.selectOption('#jfcSel', String(jfc));
  if (jfs !== undefined && ship === SHIP.jf) await page.selectOption('#jfsSel', String(jfs));
  if (iso !== undefined) await page.selectOption('#isoSel', String(iso));
  if (origin) { await page.fill('#origin', origin); await page.press('#origin', 'Enter'); }
  await sleep(120);
}
const fmax = (page) => page.textContent('#fuelMax');
const stageRect = (page) => page.evaluate(() => { const r = document.getElementById('stage').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
async function sysAt(page, name) { const i = await page.evaluate((n) => window.__nbo.idx(n), name); const p = await page.evaluate((k) => window.__nbo.screen(k), i), s = await stageRect(page); return { i, x: p.x + s.x, y: p.y + s.y }; }
async function goTo(page, name) { await page.fill('#q', name); await page.press('#q', 'Enter'); await until(page, () => window.__nbo.settled(), null, 5000); await sleep(150); }

(async () => {
  const { srv, url } = await serve();
  const browser = await chromium.launch();
  const boot = async (o = {}) => { const c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], ...o, handle: o.handle }); await c.page.goto(o.url || url, { waitUntil: 'load' }); await c.page.waitForFunction(() => window.__nbo); return c; };
  const pricesCalls = (log) => log.requests.filter((r) => /markets\/prices/.test(r.url));

  /* ============ A. fuel maths against hand-worked numbers ============ */
  console.log('Fuel maths (hand-worked)');
  let c = await boot(), page = c.page, log = c.log;
  check('no price request before an origin is set (page start stays quiet)', pricesCalls(log).length === 0 && log.mocked.every((u) => !/prices/.test(u)));
  await setup(page, { origin: 'Y-2ANO', ship: SHIP.blops, jdc: 5, jfc: 5 });
  check('price request is made once the first origin is set', await until(page, () => /512/.test(document.getElementById('priceIn').value || '')) !== false && pricesCalls(log).length === 1, 'calls: ' + pricesCalls(log).length);
  const cases = [
    ['Black Ops, 8.0 ly, JFC V = 2,800', SHIP.blops, 5, 5, undefined, 2800, '8.0'],
    ['Black Ops, 8.0 ly, no JFC = 5,600', SHIP.blops, 5, 0, undefined, 5600, '8.0'],
    ['Black Ops, 8.0 ly, JFC III = 3,920', SHIP.blops, 5, 3, undefined, 3920, '8.0'],
    ['Black Ops, 4.0 ly (JDC 0), no JFC = 2,800', SHIP.blops, 0, 0, undefined, 2800, '4.0'],
    ['Carrier, 7.0 ly, JFC V = 10,500', SHIP.carrier, 5, 5, undefined, 10500, '7.0'],
    ['Carrier, 7.0 ly, no JFC = 21,000', SHIP.carrier, 5, 0, undefined, 21000, '7.0'],
    ['Dreadnought, 7.0 ly, JFC V = 10,500', SHIP.dread, 5, 5, undefined, 10500, '7.0'],
    ['FAX, 7.0 ly, JFC V = 10,500', SHIP.fax, 5, 5, undefined, 10500, '7.0'],
    ['Supercarrier, 6.0 ly, JFC V = 9,000', SHIP.super, 5, 5, undefined, 9000, '6.0'],
    ['Titan, 6.0 ly, JFC V = 9,000', SHIP.titan, 5, 5, undefined, 9000, '6.0'],
    ['Jump Freighter, 10.0 ly, JFC V + JF V = 25,000', SHIP.jf, 5, 5, 5, 25000, '10.0'],
    ['Jump Freighter, 10.0 ly, JFC V, JF 0 = 50,000', SHIP.jf, 5, 5, 0, 50000, '10.0'],
    ['Jump Freighter, 10.0 ly, no skills = 100,000', SHIP.jf, 5, 0, 0, 100000, '10.0'],
    ['Jump Freighter, 5.0 ly (JDC 0), JFC V + JF V = 12,500', SHIP.jf, 0, 5, 5, 12500, '5.0'],
  ];
  for (const [label, ship, jdc, jfc, jfs, want, ly] of cases) {
    await setup(page, { ship, jdc, jfc, jfs });
    const t = await fmax(page);
    check('full-jump fuel: ' + label, t.startsWith('Full jump (' + ly + ' ly): ' + nfmt(want) + ' Helium Isotopes'), t);
  }
  await setup(page, { ship: SHIP.blops, jdc: 5, jfc: 5 });
  check('Jump Freighters skill row only shows for the Jump Freighter', !(await page.isVisible('#jfsRow')));
  await setup(page, { ship: SHIP.jf, jdc: 5, jfc: 5, jfs: 5 });
  check('...and appears for the Jump Freighter', await page.isVisible('#jfsRow'));
  check('fuel is rounded UP to whole units (page vs hand calc: 0.3 ly Black Ops, JFC V = 105)', await page.evaluate(() => window.__nbo.fuel.units(0.3, 0) === 105 && window.__nbo.fuel.units(0.3001, 0) === 106));

  /* ============ B. ISK ============ */
  console.log('Isotope price and ISK');
  await setup(page, { ship: SHIP.blops, jdc: 5, jfc: 5, iso: 0 });
  check('Helium: 2,800 units at the ESI average = 1.43M ISK', (await fmax(page)) === 'Full jump (8.0 ly): 2,800 Helium Isotopes ≈ ' + iskFmt(2800 * HE) + ' ISK', await fmax(page));
  check('price box shows the ESI price and says where it came from', (await page.inputValue('#priceIn')) === String(HE) && /ESI average price/.test(await page.textContent('#priceNote')));
  await page.selectOption('#isoSel', '2');
  check('Oxygen: price switches to its own ESI average', (await fmax(page)) === 'Full jump (8.0 ly): 2,800 Oxygen Isotopes ≈ ' + iskFmt(2800 * OX) + ' ISK' && (await page.inputValue('#priceIn')) === String(OX), await fmax(page));
  await page.selectOption('#isoSel', '3');
  check('Hydrogen: small totals show in thousands', (await fmax(page)) === 'Full jump (8.0 ly): 2,800 Hydrogen Isotopes ≈ ' + iskFmt(2800 * HY) + ' ISK', await fmax(page));
  await page.selectOption('#isoSel', '0');
  await page.fill('#priceIn', '600'); await page.press('#priceIn', 'Enter');
  check('typing your own price replaces the ESI price (2,800 x 600 = 1.68M)', (await fmax(page)) === 'Full jump (8.0 ly): 2,800 Helium Isotopes ≈ 1.68M ISK' && /Your own price/.test(await page.textContent('#priceNote')) && (await page.isVisible('#priceEsi')), await fmax(page));
  await page.fill('#priceIn', '1,234.5'); await page.press('#priceIn', 'Enter');
  check('prices with commas are understood', (await fmax(page)).includes(iskFmt(2800 * 1234.5)), await fmax(page));
  await page.fill('#priceIn', 'lots'); await page.press('#priceIn', 'Enter');
  check('a price that is not a number is refused with a message and the old price stays', /as a number/.test(await page.textContent('#msg')) && (await page.inputValue('#priceIn')) === '1234.5');
  await page.click('#priceEsi');
  check('"Use ESI" goes back to the ESI average', (await page.inputValue('#priceIn')) === String(HE) && !(await page.isVisible('#priceEsi')));
  /* per-ship fuel per ly */
  await setup(page, { ship: SHIP.titan, jdc: 5, jfc: 5 });
  check('Titan: 3,000 per ly is shown with an "assumption" warning', (await page.inputValue('#perLy')) === '3000' && /assumption/.test(await page.textContent('#perLyNote')));
  await page.fill('#perLy', '2500'); await page.press('#perLy', 'Enter');
  check('editing fuel per ly changes only that ship (Titan 6.0 ly: 7,500)', (await fmax(page)).startsWith('Full jump (6.0 ly): 7,500 ') && (await page.isVisible('#perLyReset')));
  await setup(page, { ship: SHIP.blops });
  check('...Black Ops is still 2,800', (await fmax(page)).startsWith('Full jump (8.0 ly): 2,800 '));
  await setup(page, { ship: SHIP.titan });
  await page.click('#perLyReset');
  check('Reset puts the standard value back (9,000)', (await fmax(page)).startsWith('Full jump (6.0 ly): 9,000 ') && !(await page.isVisible('#perLyReset')));
  await page.fill('#perLy', 'abc'); await page.press('#perLy', 'Enter');
  check('nonsense fuel per ly is refused', /as a number/.test(await page.textContent('#msg')) && (await page.inputValue('#perLy')) === '3000');

  /* ============ C. fuel in the list and in tooltips ============ */
  console.log('Fuel in lists and tooltips');
  await setup(page, { ship: SHIP.blops, jdc: 5, jfc: 5, iso: 0, origin: 'Y-2ANO' });
  await page.fill('#priceIn', ''); await page.press('#priceIn', 'Enter'); /* make sure ESI price is in use */
  const origin = SYSBY['Y-2ANO'];
  const rows = await page.$$eval('#rpList .rw', (els) => els.map((e) => ({ name: e.querySelector('.n').textContent, fu: e.querySelector('.fu').textContent })));
  let bad = 0;
  for (const r of rows) { const d = dist3(origin, SYSBY[r.name]), u = Math.ceil(d * 700 * 0.5 - 1e-9), want = nfmt(u) + ' units · ' + iskFmt(u * HE) + ' ISK'; if (r.fu !== want) { bad++; console.log('   row mismatch', r.name, r.fu, want); } }
  check('every shown list row has the right fuel and ISK (recomputed from the raw coordinates)', rows.length === 15 && bad === 0, rows.length + ' rows, ' + bad + ' differ; first: ' + JSON.stringify(rows[0]));
  /* tooltip on an in-range system */
  await goTo(page, rows[2].name);
  let p = await sysAt(page, rows[2].name);
  await page.mouse.move(p.x, p.y);
  await until(page, () => !document.getElementById('tip').hidden);
  const d2 = dist3(origin, SYSBY[rows[2].name]), u2 = Math.ceil(d2 * 350 - 1e-9);
  const tf = await page.textContent('#tip .tf');
  check('tooltip of an in-range system shows the fuel', tf === 'Fuel: ' + nfmt(u2) + ' Helium Isotopes ≈ ' + iskFmt(u2 * HE) + ' ISK', tf);
  await goTo(page, 'Jita'); p = await sysAt(page, 'Jita'); await page.mouse.move(p.x, p.y); await until(page, () => !document.getElementById('tip').hidden);
  check('tooltip of an out-of-range system has no fuel line', !(await page.isVisible('#tip .tf')) && /out of range/.test(await page.textContent('#tip .td')));
  await goTo(page, 'Y-2ANO'); p = await sysAt(page, 'Y-2ANO'); await page.mouse.move(p.x, p.y); await until(page, () => !document.getElementById('tip').hidden);
  check('tooltip of the origin has no fuel line', !(await page.isVisible('#tip .tf')));
  await page.mouse.move(5, 500);

  /* ============ D. settings are remembered; price cached ============ */
  console.log('Remembered settings');
  await page.selectOption('#jfcSel', '3'); await page.selectOption('#isoSel', '1');
  await page.fill('#priceIn', '777'); await page.press('#priceIn', 'Enter');
  await setup(page, { ship: SHIP.dread });
  await page.fill('#perLy', '2800'); await page.press('#perLy', 'Enter');
  const before = pricesCalls(log).length;
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await page.evaluate(() => { document.getElementById('fuelBox').open = true; });
  const kept = await page.evaluate(() => ({ jfc: document.getElementById('jfcSel').value, iso: document.getElementById('isoSel').value, price: document.getElementById('priceIn').value }));
  check('after a reload: skill level, isotope and your own price are still there', kept.jfc === '3' && kept.iso === '1' && kept.price === '777', JSON.stringify(kept));
  await page.selectOption('#shipSel', String(SHIP.dread));
  check('...and so is the edited fuel per ly', (await page.inputValue('#perLy')) === '2800');
  await page.fill('#origin', 'Y-2ANO'); await page.press('#origin', 'Enter'); await sleep(300);
  check('the ESI price is cached: a reload does not ask ESI again within 6 hours', pricesCalls(log).length === before, pricesCalls(log).length + ' vs ' + before);
  await page.click('#priceRefresh'); await sleep(400);
  check('"Reload" asks ESI again', pricesCalls(log).length === before + 1);
  await shot(page, 'NBO-M4-fuelbox.jpg');
  check('no page errors in the fuel runs', realErrors(log).length === 0 && log.external.length === 0, realErrors(log).concat(log.external).join(' | '));
  await c.ctx.close();

  /* ============ E. ESI price trouble ============ */
  console.log('ESI price trouble');
  const mode = { v: 'ok' };
  const handle = async (route, rq) => {
    if (!/esi\.evetech\.net\/(latest\/)?markets\/prices/.test(rq.url())) return false;
    const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (mode.v === 'old' && !rq.url().includes('/latest/')) { await route.fulfill({ status: 404, headers: J, body: '{"error":"Not Found"}' }); return true; }
    if (mode.v === 'down') { await route.abort(); return true; }
    if (mode.v === '500') { await route.fulfill({ status: 500, headers: J, body: '{}' }); return true; }
    if (mode.v === 'empty') { await route.fulfill({ status: 200, headers: J, body: '[{"type_id":34,"average_price":5}]' }); return true; }
    await route.fulfill({ status: 200, headers: J, body: JSON.stringify(PRICES) }); return true;
  };
  mode.v = 'old'; c = await boot({ mocks: [LOGO_MOCK], handle }); page = c.page; log = c.log;
  await setup(page, { origin: 'Y-2ANO' });
  await until(page, () => document.getElementById('priceIn').value !== '');
  check('if the current-style price route is refused, the older /latest/ route is used', (await page.inputValue('#priceIn')) === String(HE) && log.requests.some((r) => /\/latest\/markets\/prices/.test(r.url)), log.requests.map((r) => r.url.slice(0, 70)).join(' | '));
  await c.ctx.close();
  for (const [m, rx] of [['down', /Could not load the ESI price \(could not reach ESI\)/], ['500', /Could not load the ESI price \(ESI answered 500\)/], ['empty', /no isotope prices/]]) {
    mode.v = m; c = await boot({ mocks: [LOGO_MOCK], handle }); page = c.page; log = c.log;
    await setup(page, { origin: 'Y-2ANO' });
    await until(page, () => /Could not load/.test(document.getElementById('priceNote').textContent));
    const note = await page.textContent('#priceNote');
    check('price ' + m + ': plain message, fuel units still shown, page not blocked', rx.test(note) && (await fmax(page)).startsWith('Full jump (8.0 ly): 2,800 Helium Isotopes') && /no price yet/.test(await fmax(page)), note);
    if (m === 'down') {
      const row = await page.textContent('#rpList .rw .fu');
      check('...list rows show units without ISK', /^[\d,]+ units$/.test(row), row);
      await page.fill('#priceIn', '500'); await page.press('#priceIn', 'Enter');
      check('...typing a price by hand brings ISK back', (await fmax(page)).includes('1.40M ISK') && /units · /.test(await page.textContent('#rpList .rw .fu')));
      mode.v = 'ok'; await page.click('#priceRefresh'); await sleep(400);
      check('...and "Reload" recovers when ESI is back (your own price still wins)', (await page.inputValue('#priceIn')) === '500' && /ESI average is 512.34/.test(await page.textContent('#priceNote')), await page.textContent('#priceNote'));
    }
    check('price ' + m + ': no page errors', realErrors(c.log).length === 0, realErrors(c.log).join(' | '));
    await c.ctx.close();
  }
  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], blockStorage: true }); page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await setup(page, { origin: 'Y-2ANO', jfc: 2 });
  check('storage blocked: fuel still works with defaults and edits (just not remembered)', (await fmax(page)).startsWith('Full jump (8.0 ly): 4,480 Helium Isotopes') && realErrors(c.log).length === 0, await fmax(page));
  await c.ctx.close();

  /* ============ F. fixes: grey out, click card ============ */
  console.log('Fix: grey out systems out of range');
  c = await boot(); page = c.page; log = c.log;
  await page.fill('#origin', 'Y-2ANO'); await page.press('#origin', 'Enter'); await until(page, () => window.__nbo.settled(), null, 5000);
  await page.click('#fitBtn'); await sleep(900);
  const sample = () => page.evaluate(() => {
    const cv = document.getElementById('cMain'), g = cv.getContext('2d'), N = window.__nbo.N, RG = window.__nbo.RG;
    let grey = 0, tot = 0;
    for (let i = 0; i < N && tot < 600; i += 7) {
      if (RG.inR[i] || RG.hollow[i] || i === RG.origin) continue;
      const p = window.__nbo.screen(i); if (p.x < 345 || p.x > cv.width - 4 || p.y < 4 || p.y > cv.height - 4) continue;
      const d = g.getImageData(Math.round(p.x), Math.round(p.y), 1, 1).data;
      tot++; if (Math.abs(d[0] - d[1]) < 40 && Math.abs(d[1] - d[2]) < 45 && d[0] + d[1] + d[2] > 90) grey++;
    }
    return { grey, tot };
  });
  const off = await sample();
  check('option off: out-of-range systems keep their security colours (few look grey)', off.tot > 100 && off.grey / off.tot < 0.25, JSON.stringify(off));
  await page.check('#hideOut'); await sleep(250);
  const on = await sample();
  check('"Grey out systems out of range": they are still on screen, drawn grey', on.tot > 100 && on.grey / on.tot > 0.85, JSON.stringify(on));
  check('...the checkbox says what it does and the legend explains grey', (await page.textContent('label.chk:has(#hideOut)')).includes('Grey out systems out of range') && /Grey: out of range/.test(await page.textContent('#legend')));
  check('...the in-range count is unchanged and nothing was removed (all 5,432 systems still there)', (await page.evaluate(() => window.__nbo.RG.count)) === 44 && (await page.evaluate(() => window.__nbo.N)) === 5432 && (await page.evaluate(() => window.__nbo.visCount())) === 45);
  await goTo(page, 'Jita'); p = await sysAt(page, 'Jita'); await page.mouse.move(p.x, p.y); await until(page, () => !document.getElementById('tip').hidden);
  check('a greyed-out system can still be hovered (shows "out of range")', /Jita/.test(await page.textContent('#tip .tn')) && /out of range/.test(await page.textContent('#tip .td')));
  await page.mouse.move(5, 500); await shot(page, 'NBO-M4-greyout.jpg');
  await page.uncheck('#hideOut'); await sleep(200);
  const off2 = await sample();
  check('turning it off brings the colours back', off2.grey / off2.tot < 0.25 || off2.tot < 20, JSON.stringify(off2));
  await c.ctx.close();

  console.log('Fix: click a system, set it as origin');
  c = await boot(); page = c.page; log = c.log;
  await goTo(page, 'Amamake'); p = await sysAt(page, 'Amamake');
  await page.mouse.click(p.x, p.y); await sleep(200);
  check('click a system: a card opens with name, region, security and a "Set as origin" button', (await page.isVisible('#tip')) && /Amamake/.test(await page.textContent('#tip .tn')) && (await page.isVisible('#tipOrigin')));
  await page.mouse.move(p.x + 120, p.y - 120); await sleep(200);
  check('the card stays open when the mouse moves away to reach the button', await page.isVisible('#tip') && await page.isVisible('#tipOrigin'));
  await shot(page, 'NBO-M4-clickcard.jpg');
  await page.click('#tipOrigin'); await sleep(250);
  check('"Set as origin" makes it the origin, fills the box, closes the card', (await page.evaluate(() => window.__nbo.RG.origin === window.__nbo.idx('Amamake'))) && (await page.inputValue('#origin')) === 'Amamake' && !(await page.isVisible('#tip')));
  check('...and the range list is for the new origin', Number(await page.evaluate(() => document.getElementById('rpCount').dataset.n)) === 107);
  await page.mouse.click(p.x, p.y); await sleep(150);
  check('the card for the current origin has no "Set as origin" button', (await page.isVisible('#tip')) && !(await page.isVisible('#tipOrigin')) && /Your origin/.test(await page.textContent('#tip .td')));
  await goTo(page, 'Jita'); p = await sysAt(page, 'Jita'); await page.mouse.click(p.x, p.y); await sleep(150);
  check('a card is open for Jita', /Jita/.test(await page.textContent('#tip .tn')) && (await page.isVisible('#tipOrigin')));
  await page.keyboard.press('Escape'); await sleep(100);
  check('Esc closes the card', !(await page.isVisible('#tip')));
  await page.mouse.click(p.x, p.y); await sleep(100);
  const sr = await stageRect(page);
  await page.mouse.click(sr.x + sr.w - 40, sr.y + sr.h - 60); await sleep(100);
  check('clicking empty map closes the card', !(await page.isVisible('#tip')));
  await page.mouse.click(p.x, p.y); await sleep(100);
  await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x + 80, p.y + 10, { steps: 5 }); await page.mouse.up(); await sleep(100);
  check('dragging the map closes the card', !(await page.isVisible('#tip')));
  await goTo(page, 'Jita'); p = await sysAt(page, 'Jita');
  await page.mouse.click(p.x, p.y); await sleep(100);
  await page.click('#tipOrigin');
  check('a high-sec system can be the origin too', await page.evaluate(() => window.__nbo.RG.origin === window.__nbo.idx('Jita')));
  check('Pick on map still works as before', await (async () => { await page.click('#pickBtn'); await goTo(page, 'Tanoo'); const t = await sysAt(page, 'Tanoo'); await page.mouse.click(t.x, t.y); await sleep(150); return page.evaluate(() => window.__nbo.RG.origin === window.__nbo.idx('Tanoo') && !window.__nbo.RG.pick); })());
  check('no page errors in the fix runs', realErrors(c.log).length === 0, realErrors(c.log).join(' | '));
  await c.ctx.close();

  /* phone */
  console.log('Phone 390x844');
  c = await open(browser, { viewport: { width: 390, height: 844 }, dpr: 2, touch: true, mobile: true, mocks: [LOGO_MOCK, PRICES_MOCK] }); page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await goTo(page, 'Amamake'); p = await sysAt(page, 'Amamake');
  await page.touchscreen.tap(p.x, p.y); await sleep(250);
  check('phone: tap a system, card with "Set as origin" fits on screen', await (async () => { const r = await page.evaluate(() => { const e = document.getElementById('tip').getBoundingClientRect(); return { x: e.x, y: e.y, w: e.width, h: e.height }; }); return (await page.isVisible('#tipOrigin')) && r.x >= 0 && r.x + r.w <= 390 && r.y >= 0 && r.y + r.h <= 844; })());
  await shot(page, 'NBO-M4-phone-card.jpg');
  await page.tap('#tipOrigin'); await sleep(250);
  check('phone: tapping "Set as origin" sets it', await page.evaluate(() => window.__nbo.RG.origin === window.__nbo.idx('Amamake')));
  await page.tap('#rpHead'); await sleep(200);
  await page.evaluate(() => { document.getElementById('fuelBox').open = true; });
  await sleep(300);
  check('phone: fuel line and box fit the panel, no sideways scroll', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.getElementById('rpBody').scrollWidth <= document.getElementById('rpBody').clientWidth + 1));
  await shot(page, 'NBO-M4-phone-fuel.jpg');
  check('phone: no page errors', realErrors(c.log).length === 0 && c.log.external.length === 0, realErrors(c.log).concat(c.log.external).join(' | '));
  await c.ctx.close();

  await browser.close(); srv.close();
  const ok = summary();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
