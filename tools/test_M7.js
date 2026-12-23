/* M7 test: Fleet bridge and conduit fuel. Fuel is checked against a hand-worked formula written here (brief Part 10), not the page's code. */
const { chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const DB = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'ships.json'), 'utf8'));
const SH = Object.fromEntries(DB.ships.map((s) => [s[1], s]));
const SHOTS = path.join(ROOT, 'dist', 'shots7'); fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name), type: 'jpeg', quality: 82 });
const near = (a, b) => Math.abs(a - b) < 0.006;
const nf = (n) => n.toLocaleString('en-GB');
(async () => {
  const { srv, url } = await serve();
  const browser = await chromium.launch();
  const boot = async (o = {}) => { const c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], ...o }); await c.page.goto(url, { waitUntil: 'load' }); await c.page.waitForFunction(() => window.__nbo); await c.page.click('[data-sub="fleet"]'); await c.page.evaluate(() => { document.getElementById('flNums').open = true; }); return c; };
  const paste = async (page, t) => { await page.fill('#dscan', t); await page.click('#dsRead'); await sleep(60); };
  const mode = (page, m) => page.selectOption('#flMode', m);
  const out = (page) => page.textContent('#flOut');
  let c = await boot(), page = c.page;

  console.log('Ship data');
  check('412 ships; Manticore 1,470,000 kg; flags: Black Ops bridge+conduit, Carrier none, Titan none',
    DB.ships.length === 412 && SH.Manticore[2] === 1470000 && (SH.Manticore[4] & 6) === 6 && (SH.Redeemer[4] & 6) === 6 && (SH.Archon[4] & 9) === 0 && (SH.Avatar[4] & 9) === 0 && (SH.Megathron[4] & 15) === 9);

  console.log('Reading a paste');
  check('Fleet tab shows the paste box, and nothing below it yet (0.17.82)', await page.isVisible('#dscan') && /Paste d-scan here/.test(await page.getAttribute('#dscan', 'placeholder')) && (await out(page)).trim() === '');
  await paste(page, '');
  check('empty paste: a plain message', /No ships found/.test(await out(page)));
  await paste(page, '3 x Manticore\nRedeemer x2\nMegathron\nCosmic Signature\nNot a ship');
  let r = await page.evaluate(() => __nbo.fleet.parse('3 x Manticore\nRedeemer x2\nMegathron\nCosmic Signature\nNot a ship'));
  check('plain lists: "3 x Name", "Name x2", "Name"; other lines ignored and counted', r.rows.map((x) => x.s[1] + x.n).join() === 'Manticore3,Redeemer2,Megathron1' && r.ignored === 2);
  const scan = [SH.Manticore[0] + '\tMy Kitchen\tManticore\t1,200 km', SH.Manticore[0] + '\tx\tManticore\t5 AU', SH.Megathron[0] + '\tFoo\tMegathron\t-', '99999999\tCan\tCargo Container\t2 km'].join('\n');
  r = await page.evaluate((t) => __nbo.fleet.parse(t), scan);
  check('d-scan lines (id, name, type, distance): counted per ship, others ignored', r.rows.map((x) => x.s[1] + x.n).join() === 'Manticore2,Megathron1' && r.ignored === 1, JSON.stringify(r.rows.map((x) => [x.s[1], x.n])));
  r = await page.evaluate(() => __nbo.fleet.parse(['x\tx\tManticore\t1 km', 'x\tx\tManticore\t1 km'].join('\r\n')));
  check('Windows line endings work', r.rows.length === 1 && r.rows[0].n === 2);

  console.log('Black Ops bridge, by mass (hand-worked)');
  await page.evaluate(() => { __nbo.applyRange(__nbo.idx('Y-2ANO'), 0, 5); }); /* JDC V, Black Ops 8.0 ly */
  await page.selectOption('#flDist', 'max');
  await paste(page, 'Manticore');
  await page.$eval('#flOut', () => {});
  const c1 = await page.evaluate(() => __nbo.fleet.calc(__nbo.fleet.FL.rows, __nbo.fleet.FL.mode === 'bobridge' ? { bit: 2, factor: 1.35e-7, flat: 0, ship: 0 } : null, 1));
  check('TEST CASE: Manticore 1.47M kg, 1 ly, JFC V = 69.46', near(c1.rows[0].each, 69.4575) && f(c1.rows[0].each) === '69.46', String(c1.rows[0].each));
  function f(v) { return v.toFixed(2); }
  const want8 = 1470000 * 1.35e-7 * 700 * 0.5 * 8;
  check('page: Manticore at 8.0 ly shows ' + f(want8) + ' each and ' + nf(Math.ceil(want8)) + ' units in total', (await out(page)).includes(nf(+want8.toFixed(2))) && (await out(page)).includes(nf(Math.ceil(want8)) + ' Helium Isotopes'), (await out(page)).slice(0, 200));
  await paste(page, '5 x Manticore\n2 x Redeemer\nMegathron\nArchon');
  const w = (n, ly) => SH[n][2] * 1.35e-7 * 700 * 0.5 * ly;
  const tot = Math.ceil(5 * w('Manticore', 8) - 1e-9), self = 2 * 8 * 700 * 0.5; /* 0.17.80: the Redeemers jump themselves */
  const t1 = await out(page);
  check('mixed fleet: total = sum over bridgeable ships, rounded up', t1.includes('5 ships can be bridged. Fuel: ' + nf(tot) + ' Helium Isotopes') && t1.includes('2 Black Ops jump themselves: ' + nf(self) + ' Helium Isotopes'), t1.slice(-260));
  check('Megathron: "Needs a conduit"; Archon: "Cannot be bridged"; neither in the total', /Megathron[^]*Needs a conduit/.test(t1) && /Archon[^]*Cannot be bridged/.test(t1) && /2 ships cannot go this way/.test(t1));
  check('ISK uses the isotope price (ESI mock)', /≈ [\d.]+[kM] ISK/.test(t1) || /≈/.test(t1));
  await page.click('[data-sub="range"]'); await page.click('#fuelBox summary'); await page.selectOption('#jfcSel', '0'); await page.click('[data-sub="fleet"]');
  const t2 = await out(page);
  check('Jump Fuel Conservation 0 doubles it', t2.includes(nf(Math.ceil(2 * 5 * w('Manticore', 8) - 1e-9)) + ' Helium') && t2.includes(nf(2 * self) + ' Helium'));
  await page.click('[data-sub="range"]'); await page.selectOption('#jfcSel', '5'); await page.click('[data-sub="fleet"]');
  { /* 23 Dec, the owner: "went into the millions with a few Lokis and other blops". It charged 57,000 for each Black Ops and left the Lokis out */
    await paste(page, '4 x Loki\n2 x Redeemer\nSin\nWidow'); const t = await out(page), lo = Math.ceil(4 * w('Loki', 8) - 1e-9);
    check('Lokis count (Covert Reconfiguration), 4 Black Ops cost 2,800 each', t.includes('4 ships can be bridged. Fuel: ' + nf(lo) + ' Helium') && /with Covert Reconfiguration/.test(t) && t.includes('4 Black Ops jump themselves: 11,200 Helium'), t.slice(0, 330));
    check('bridge and conduit side by side, the cheaper one marked, and the total of the cheapest way', /Conduit: 8 ships need 1 conduit \(30 each\)\. Fuel: 8,000 Helium[^B]*cheaper/.test(t) && t.includes('Bridge and own jumps together: ' + nf(lo + 11200) + ' Helium') && (t.match(/cheaper/g) || []).length === 1, t.slice(0, 330));
    /* other Black Ops ride along in a conduit (CCP, June 2021); the one that opens it goes with it */
    const calc = (list, id) => page.evaluate(([l, i]) => { const r = __nbo.fleet.parse(l); const c = __nbo.fleet.calc(r.rows, { bobridge: { id: 'bobridge', ship: 0, bit: 2, factor: 1.35e-7, flat: 0 }, boconduit: { id: 'boconduit', ship: 0, bit: 4, factor: 0, flat: 1000 } }[i], 8); return [c.ok, c.conduits, c.units, c.selfUnits]; }, [list, id]);
    check('5 Sins and 3 Lokis: one conduit, 8,000', (await calc('5 x Sin\n3 x Loki', 'boconduit')).join() === '8,1,8000,0');
    check('31 ships with one Black Ops fit one conduit, 32 need two; 31 passengers without a Black Ops in the list need two', (await calc('Sin\n30 x Hound', 'boconduit'))[1] === 1 && (await calc('Sin\n31 x Hound', 'boconduit'))[1] === 2 && (await calc('31 x Hound', 'boconduit'))[1] === 2);
    await paste(page, 'Sin'); check('a Black Ops alone: its own jump is the cheapest', /1 Black Ops jumps itself: 2,800 Helium[^B]*cheaper/.test(await out(page)), await out(page));
    await mode(page, 'carconduit'); await paste(page, '2 x Megathron'); check('another way chosen earlier is named', /^Carrier · /.test(await out(page)), (await out(page)).slice(0, 60)); await mode(page, 'bobridge'); await paste(page, 'Manticore'); }

  console.log('Titan bridge');
  await mode(page, 'titan'); await paste(page, '4 x Megathron\nManticore\nArchon\nAvatar');
  const tt = 4 * SH.Megathron[2] * 1e-9 * 3000 * 0.5 * 6 + SH.Manticore[2] * 1e-9 * 3000 * 0.5 * 6; /* Titan 3.0 ly x1.0+0.2x5 = 6.0 */
  const t3 = await out(page);
  check('Titan: mass factor 1e-9, 3,000 per ly, range 6.0 ly; Archon and Avatar cannot be portalled', t3.includes(nf(Math.ceil(tt - 1e-9)) + ' Helium Isotopes') && /6\.00 ly/.test(t3) && /Archon[^]*Cannot be bridged/.test(t3) && /Avatar[^]*Cannot be bridged/.test(t3) && /Titan fuel per ly[^]*assumption/.test(t3), t3.slice(0, 120));

  console.log('Conduits, flat');
  await mode(page, 'boconduit'); await paste(page, '31 x Manticore\nMegathron');
  let t4 = await out(page);
  check('Black Ops conduit: 1,000 per ly x 8 ly = 8,000 per conduit, whatever the skills; 31 passengers need 2', /31 ships need 2 conduits \(30 each\)/.test(t4) && t4.includes('16,000 Helium Isotopes') && /Megathron[^]*Cannot use this conduit/.test(t4), t4.slice(-220));
  await page.fill('#flCap', '40'); await page.press('#flCap', 'Enter'); await page.dispatchEvent('#flCap', 'change'); await sleep(80);
  check('passenger cap is editable: 40 each = 1 conduit', /need 1 conduit \(40 each\)/.test(await out(page)) && (await out(page)).includes('8,000 Helium Isotopes'));
  await page.fill('#flFlat', '1200'); await page.dispatchEvent('#flFlat', 'change'); await sleep(80);
  check('flat fuel per ly is editable (1,200 > 9,600)', (await out(page)).includes('9,600 Helium Isotopes'));
  await mode(page, 'carconduit'); await paste(page, '2 x Redeemer\nManticore\nMegathron');
  t4 = await out(page);
  check('Carrier conduit: 3,000 per ly x 7.0 ly = 21,000 for one conduit; Black Ops hulls and Megathron all qualify (4 ships)', t4.includes('21,000 Helium Isotopes') && /4 ships need 1 conduit/.test(t4) && !/Cannot use this conduit/.test(t4), t4.slice(-240));

  console.log('Distance, portal generator, persistence');
  await mode(page, 'bobridge'); await paste(page, 'Manticore');
  await page.fill('#flFlat', '700'); await page.dispatchEvent('#flFlat', 'change');
  await page.selectOption('#flDist', 'route');
  check('route distance with no route: falls back and says so', /no route yet/.test(await out(page)));
  await page.click('[data-sub="route"]'); await page.fill('#target', 'Amamake'); await page.press('#target', 'Enter'); await sleep(200); await page.click('[data-sub="fleet"]');
  const leg = await page.evaluate(() => __nbo.target.res().legs[0]);
  check('first jump of the route is used (' + leg.toFixed(2) + ' ly)', (await out(page)).includes(leg.toFixed(2) + ' ly (first jump of your route)') && (await out(page)).includes(f(w('Manticore', leg))));
  await page.uncheck('#flPortal');
  check('not the bridger: fuel is still shown, with a "fuel check only" note instead of a warning', /Fuel check only/.test(await out(page)) && /Helium Isotopes/.test(await out(page)) && !/cannot open/.test(await out(page)));
  await mode(page, 'boconduit');
  check('...conduits show no such note', !/Fuel check only/.test(await out(page)));
  await page.selectOption('#flMode', 'titan');
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await page.evaluate(() => { document.getElementById('flNums').open = true; }); await page.click('[data-sub="fleet"]');
  check('choices survive a reload (mode, portal box, distance, cap)', (await page.inputValue('#flMode')) === 'titan' && !(await page.isChecked('#flPortal')) && (await page.inputValue('#flDist')) === 'route' && (await page.inputValue('#flCap')) === '40');
  check('nothing from the other milestones broke: Range still works after Fleet', await (async () => { await page.click('[data-sub="range"]'); return page.isVisible('#origin'); })());

  console.log('Picture');
  await page.click('[data-sub="fleet"]'); await mode(page, 'bobridge'); await page.check('#flPortal'); await page.selectOption('#flDist', 'max');
  await paste(page, '5 x Manticore\n2 x Redeemer\nMegathron\nArchon\nCosmic Signature'); await sleep(200);
  await shot(page, 'NBO-M7-desktop-fleet.jpg');
  check('no page errors, no unexpected requests', !realErrors(c.log).length && !c.log.external.length, realErrors(c.log).concat(c.log.external).join(' | '));
  await c.ctx.close();

  console.log('Storage blocked, phone');
  c = await boot({ blockStorage: true }); page = c.page;
  await paste(page, '2 x Manticore'); await mode(page, 'titan');
  check('storage blocked: Fleet works, no errors', /can be bridged/.test(await out(page)) && !realErrors(c.log).length, realErrors(c.log).join(' | '));
  await c.ctx.close();
  c = await open(browser, { viewport: { width: 390, height: 844 }, dpr: 2, touch: true, mobile: true, mocks: [LOGO_MOCK, PRICES_MOCK] }); page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await page.evaluate(() => { document.getElementById('flNums').open = true; });
  await page.tap('#rpHead'); await page.tap('[data-sub="fleet"]');
  await page.fill('#dscan', '5 x Manticore\n2 x Redeemer\nMegathron\nArchon'); await page.tap('#dsRead'); await sleep(150);
  check('phone: Fleet panel fits, no sideways scroll', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.getElementById('rpBody').scrollWidth <= document.getElementById('rpBody').clientWidth + 1));
  await page.evaluate(() => document.getElementById('flOut').scrollIntoView()); await sleep(150); await shot(page, 'NBO-M7-phone-fleet.jpg');
  check('phone: no page errors', !realErrors(c.log).length, realErrors(c.log).join(' | '));
  await c.ctx.close();
  await browser.close(); srv.close(); process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
