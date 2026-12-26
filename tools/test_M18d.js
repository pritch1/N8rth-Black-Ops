/* 0.17.102 test: fleet attendance, the page with the REAL relay code (tools/e2e.js). FC and Admin only. */
const { chromium, serve, check, summary } = require('./harness');
const fs = require('fs'), path = require('path'), { e2e, until, ROOT } = require('./e2e');
const SHOT = process.env.SHOT || '', UNI = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'universe.json'), 'utf8')), D = UNI.systems.find((s) => s[1] === '1DQ1-A')[0];
const SH = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'ships.json'), 'utf8')), ship = (n) => SH.ships.find((s) => s[1] === n)[0];
const OWN = 1086224349, P = { [OWN]: 'pritch1', 205: 'Lina Line', 206: 'Leo Line' }, LOC = { [OWN]: D, 205: D, 206: D }, DAY = 86400000;
(async () => {
  const { srv, url } = await serve(), browser = await chromium.launch(), { rooms, stores, pilot } = await e2e({ P, LOC, OWN, browser, url });
  const phone = { viewport: { width: 390, height: 844 }, touch: true, mobile: true }, fleetTab = async (c) => { await c.page.evaluate(() => { __nbo.shell.UI.tab = 'blops'; document.querySelector('#subtabs [data-sub="fleet"]').click(); }); };
  const lina = await pilot(205), own = await pilot(OWN, phone), p = own.page;
  await fleetTab(lina); await until(() => lina.page.evaluate(() => document.getElementById('opFleet').textContent.length > 0)); check('an ordinary pilot has no Attendance button', !(await lina.page.$('#opAtt')));
  await fleetTab(own); await until(() => p.$('#opAtt')); if (!(await p.isVisible('#opAtt'))) await p.click('#rpHead');
  await p.click('#opAtt'); await until(async () => /No fleet recorded/.test(await p.textContent('#attState')));
  check('nothing recorded: it says so, no empty lists or copy buttons', /No fleet recorded in the last 30 days/.test(await p.textContent('#attState')) && !(await p.isVisible('#attCopy')) && !(await p.isVisible('#attBox')));
  await p.click('#attX'); check('Close closes it', !(await p.isVisible('#att')));
  const s = stores.get('n8rth'), now = Date.now(), put = (ago, o) => { const t0 = now - ago; s.set('att:' + String(t0).padStart(14, '0'), { t0, t1: t0 + 3600000, by: 'pritch1', k: 0, l: 0, rep: '', ...o }); };
  const R = ship('Redeemer'), S = ship('Sin'), M = ship('Manticore'), L = 'A long pilot name with <b>marks</b>';
  put(2 * DAY, { p: [[1, 'Alpha', [R, 670], 3, 0], [2, 'Bravo', [M], 1, 1]], k: 3, l: 1, rep: 'ABCDEFGHIJKLMNOP' }); put(10 * DAY, { p: [[1, 'Alpha', [R], 2, 0], [2, 'Bravo', [M], 0, 0], [3, L, [], 0, 0]], k: 2 });
  put(20 * DAY, { p: [[1, 'Alpha old name', [S], 0, 0], [3, L, [M], 0, 0]], k: null, l: null }); put(25 * DAY, { p: [[2, 'Bravo', [M], 5, 0], [3, L, [M], 0, 0]], k: 5 }); put(60 * DAY, { p: [[2, 'Bravo', [R], 0, 0], [4, 'Delta', [M], 0, 0]] }); put(95 * DAY, { p: [[2, 'Bravo', [M], 0, 0], [5, 'Gone', [M], 0, 0]] });
  await p.click('#opAtt'); await until(async () => /4 fleets/.test(await p.textContent('#attState')));
  const row = (id) => p.evaluate((i) => { const e = document.querySelector('#attRows [data-pilot="' + i + '"]'); return e ? e.innerText.replace(/\s+/g, ' ') : ''; }, id), order = () => p.$$eval('#attRows [data-pilot]', (l) => l.map((x) => x.dataset.pilot).join());
  check('30 days: 4 fleets, most fleets first, then most kills', (await order()) === '2,1,3', await order());
  check('...a pilot: fleets, hulls without the pod, kills and losses, the newest name', /^Alpha 3 of 4 Redeemer 2 · Sin 1 Kills 5 · Losses 0$/.test(await row(1)), await row(1));
  check('...names are shown as text', (await row(3)).includes(L) && !(await p.$('#attRows b b')), await row(3));
  check('...it says that the kills of one fleet are not counted yet', /Kills of 1 fleet not counted yet/.test(await p.textContent('#attState')));
  check('the list of fleets links the report where there is one', await p.evaluate(() => { const l = [...document.querySelectorAll('#attFleets .opr')]; return l.length === 4 && /3 killed, 1 lost/.test(l[0].textContent) && l[0].querySelector('a').getAttribute('href') === 'report.html?rep=ABCDEFGHIJKLMNOP' && l.filter((x) => x.querySelector('a')).length === 1 && /kills not counted/.test(l[2].textContent); }));
  if (SHOT) await p.screenshot({ path: path.join(SHOT, 'attendance.png') });
  check('on a phone nothing sticks out and every button is thumb high', await p.evaluate(() => [...document.querySelectorAll('#att button,#att .atr')].filter((e) => e.checkVisibility()).every((e) => { const r = e.getBoundingClientRect(); return r.right <= innerWidth && r.left >= 0 && (e.tagName !== 'BUTTON' || e.id === 'attX' || r.height >= 40); })));
  await p.click('#attKind button:has-text("Black Ops only")'); check('Black Ops only: fleets in which somebody flew one', (await order()) === '1,2,3' && /of 3/.test(await row(1)) && /3 fleets/.test(await p.textContent('#attState')), await order());
  await p.evaluate(() => { window.CP = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.CP = t; } } }); });
  await p.click('#attCopyD'); const d = await p.evaluate(() => window.CP); check('copy for Discord', /^\*\*Fleet attendance, last 30 days, Black Ops fleets: 3 fleets\*\*\nAlpha: 3 \(Redeemer 2, Sin 1\)\n/.test(d), JSON.stringify(d));
  await p.click('#attKind button:has-text("All fleets")'); await p.click('#attDays button:has-text("90")'); check('90 days: older fleets too; the one of 95 days ago is gone, on the server as well', /5 fleets/.test(await p.textContent('#attState')) && !(await row(5)) && !!(await row(4)) && [...s.keys()].filter((k) => k.startsWith('att:')).length === 5);
  await p.click('#attCopyS'); const t = (await p.evaluate(() => window.CP)).split('\n'); check('copy for a spreadsheet: one line per pilot, tabs between', t.length === 5 && t[0] === 'Pilot\tFleets\tOut of\tKills\tLosses\tShips' && t[1] === 'Bravo\t4\t5\t6\t1\tManticore 3, Redeemer 1', JSON.stringify(t.slice(0, 2)));
  await p.click('#attDays button:has-text("7 days")'); check('7 days', /1 fleet,/.test(await p.textContent('#attState')) && (await order()) === '1,2');
  await p.keyboard.press('Escape'); check('Esc closes it', !(await p.isVisible('#att')));
  /* a real one: Fleet up, two pilots, Stand down */
  await p.evaluate(() => __nbo.hunters.poll()); await p.click('#opHand summary'); await p.click('#opFleetUp'); await until(() => p.$('#opFleetDown')); await own.poll(); await lina.poll(); await until(() => Object.keys(rooms.get('n8rth').cfg.fleet.pilots).length >= 2, 20000);
  rooms.get('n8rth').cfg.fleet.t0 -= 600000; /* ten minutes long: a shorter one than three does not count */
  await p.click('#opFleetDown'); await until(async () => !(await p.$('#opFleetDown'))); await p.waitForSelector('#win-br:not([hidden])').catch(() => 0); await p.click('#win-br .wx'); if (!(await p.isVisible('#opAtt'))) await p.click('#rpHead'); await p.click('#opAtt'); await until(async () => /fleets?,/.test(await p.textContent('#attState')));
  check('Fleet up and Stand down on the page: the fleet is in the list at once', /2 fleets/.test(await p.textContent('#attState')) && /1 of 2/.test(await row(205)) && /Ship not known/.test(await row(205)), await row(205));
  rooms.get('n8rth').onAttend = async function () { return this.out({ error: 'not_found' }, 404); }; await p.click('#attX'); await p.click('#opAtt'); await until(async () => /does not give/.test(await p.textContent('#attState'))); check('refused by the server: it says so and shows nothing', !(await p.$('#attRows > *')) && !(await p.isVisible('#attCopy')));
  await p.evaluate(() => { const H = __nbo.hunters.HU; H.me = { ...H.me, fc: false, admin: false }; __nbo.shared.SH.admin = false; }); rooms.get('n8rth').isOwner = () => false; rooms.get('n8rth').cfg.admins = [7]; await own.poll(); check('no longer FC or Admin: the window closes', await until(async () => !(await p.isVisible('#att')), 6000));
  const bad = [...own.log.errors, ...lina.log.errors].filter((e) => !/Failed to load resource/.test(e)); check('no page errors', !bad.length, bad.join(' | '));
  await browser.close(); srv.close(); process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
