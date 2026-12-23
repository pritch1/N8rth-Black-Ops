/* 0.17.7 test: sharing chip cycles ON -> HIDDEN -> OFF; Settings › Server status for the page Admin only; extra characters read
   without a room (location, ship, jump fatigue); Range tab "Range from"; Timers window stack (my characters + fleet). EVE and relay mocked. */
const { asAdmin, chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
let ADMIN = 1; /* the character ID of the page Admin, read each time a page is served */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const UNI = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'universe.json'), 'utf8'));
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(100); } return false; };
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const ALL = ['esi-location.read_location.v1', 'esi-characters.read_fatigue.v1', 'esi-killmails.read_killmails.v1', 'esi-location.read_ship_type.v1', 'esi-ui.write_waypoint.v1', 'esi-fleets.read_fleet.v1', 'esi-search.search_structures.v1', 'esi-universe.read_structures.v1'];
const jwt = (id, name, scp) => b64({ alg: 'RS256' }) + '.' + b64({ scp, sub: 'CHARACTER:EVE:' + id, name, aud: [CFG.clientId, 'EVE Online'], iss: 'https://login.eveonline.com', exp: Math.floor(Date.now() / 1000) + 1200 }) + '.sig';
const S = UNI.systems, sysOf = (n) => S.find((s) => s[1] === n);
const MAIN = sysOf('1DQ1-A'), ALT = sysOf('Amamake'), ALT2 = sysOf('Tama');
const BLOPS = 22430, CARRIER = 23757;
const E = { mainName: 'Test Pilot', altSys: ALT[0], altShip: BLOPS, altBlue: Date.now() + 42 * 60000, room: false, lead: false, syncs: [], reports: [] };
const handle = async (route, rq) => {
  const u = rq.url(), f = (b, s = 200) => route.fulfill({ status: s, headers: J, body: typeof b === 'string' ? b : JSON.stringify(b) });
  if (/login\.eveonline\.com\/v2\/oauth\/token/.test(u)) {
    const p = new URLSearchParams(rq.postData() || ''), alt = p.get('refresh_token') === 'r2', alt3 = p.get('refresh_token') === 'r3';
    await f({ access_token: alt ? jwt(90000002, 'Alt Pilot', ALL) : alt3 ? jwt(90000003, 'Old Alt', ['esi-location.read_location.v1']) : jwt(90000001, E.mainName, ALL), refresh_token: p.get('refresh_token') || 'r', expires_in: 1199 }); return true;
  }
  if (/characters\/90000001\/location/.test(u)) { await f({ solar_system_id: MAIN[0] }); return true; }
  if (/characters\/90000001\/ship/.test(u)) { await f({ ship_type_id: CARRIER }); return true; }
  if (/characters\/90000001\/fatigue/.test(u)) { await f({ jump_fatigue_expire_date: new Date(Date.now() + 5 * 60000).toISOString(), last_jump_date: new Date(Date.now() - 60000).toISOString() }); return true; }
  if (/characters\/90000002\/location/.test(u)) { await f({ solar_system_id: E.altSys }); return true; }
  if (/characters\/90000002\/ship/.test(u)) { await f({ ship_type_id: E.altShip }); return true; }
  if (/characters\/90000002\/fatigue/.test(u)) { await f({ jump_fatigue_expire_date: new Date(E.altBlue).toISOString() }); return true; }
  if (/characters\/90000003\/location/.test(u)) { await f({ solar_system_id: ALT2[0] }); return true; }
  if (/characters\/9000000[123]\/?(\?|$)/.test(u)) { await f({ alliance_id: 99001, corporation_id: 98000001, name: 'x' }); return true; }
  if (/north-black-ops-relay\.northblackops\.workers\.dev\/shared/.test(u)) { await f({ ok: true, admin: false, ansi: '', harb: [] }); return true; }
  const m = /north-black-ops-relay\.northblackops\.workers\.dev\/r\/([^/]+)\/(\w+)/.exec(u);
  if (m) {
    const body = rq.postData() ? JSON.parse(rq.postData()) : {};
    if (m[2] === 'report') { E.reports.push(body); await f({ ok: true }); return true; }
    if (m[2] === 'leave') { await f({ ok: true }); return true; }
    if (m[2] === 'sync') {
      E.syncs.push(body);
      const roster = [{ id: 1, name: E.mainName, role: 'hunter', sys: MAIN[0], at: Date.now(), stale: false, me: true, blue: Date.now() + 5 * 60000 },
        { id: 7, name: 'Fleet Seven', role: 'fleet', sys: MAIN[0], at: Date.now(), stale: false, blue: Date.now() + 30 * 60000 }, { id: 8, name: 'Fleet Eight', role: 'fleet', sys: MAIN[0], at: Date.now(), stale: false, blue: null }];
      await f({ ok: true, now: Date.now(), op: null, fleet: null, waiting: [], me: { id: 1, name: E.mainName, admin: E.lead, fc: false, sharing: true, role: 'hunter', view: { hunters: true, trouble: 'all', all: E.lead } }, whoSees: { count: 0, kinds: [], fcView: true }, roster }); return true;
    }
    await f({ ok: true }); return true;
  }
  if (/workers\.dev\/api\/v1\//.test(u)) { await f({}, 404); return true; }
  if (/images\.evetech\.net\/characters/.test(u)) { await route.fulfill({ status: 200, headers: { 'content-type': 'image/png' }, body: fs.readFileSync(path.join(__dirname, 'mock_logo.png')) }); return true; }
  return false;
};
const txt = (page, sel) => page.textContent(sel);

(async () => {
  const { srv, url } = await serve((h) => asAdmin(ADMIN)(h));
  const browser = await chromium.launch();
  let c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }), page = c.page;
  await c.ctx.addInitScript((cid) => {
    if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
    localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'r', id: 90000001, name: 'Test Pilot', cid }));
    localStorage.setItem('nbo.alts', JSON.stringify([{ id: 90000002, name: 'Alt Pilot', rt: 'r2', cid, share: 'on', role: 'hunter' }, { id: 90000003, name: 'Old Alt', rt: 'r3', cid, share: 'on', role: 'hunter' }]));
  }, CFG.clientId);
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo && __nbo.me().state === 'in');

  console.log('Extra characters without a room');
  await until(async () => page.evaluate(() => __nbo.hunters.HU.alts.every((a) => a.sys >= 0) && __nbo.hunters.HU.alts[0].blueEnd !== undefined), 10000);
  const al = await page.evaluate(() => __nbo.hunters.HU.alts.map((a) => ({ n: a.name, sys: a.sys, ship: a.ship || 0, blue: a.blueEnd })));
  check('outside a room, each extra character is read: location, ship and jump fatigue', al[0].sys >= 0 && al[0].ship === BLOPS && al[0].blue > Date.now() + 40 * 60000 && al[1].sys >= 0, JSON.stringify(al));
  check('...a character added without the ship/fatigue permissions is still located, and not asked for them', al[1].ship === 0 && al[1].blue === undefined);
  await page.click('#tabs [data-tab="hunters"]'); await sleep(300);
  const hb = await page.evaluate(() => document.getElementById('acctAlts').innerText); /* 0.17.9: the list is in the EVE login box */
  check('the EVE login box shows My characters outside a room, with ship, blue and a hint for missing permissions', /Alt Pilot · Amamake · Sin · blue \d+:\d\d|Alt Pilot · Amamake · Sin · blue 4\d:\d\d/.test(hb) && /Old Alt · Tama · no ship\/fatigue permission: remove and add again/.test(hb), hb.slice(0, 400));

  console.log('Range from');
  await page.click('#tabs [data-tab="blops"]').catch(() => {}); await page.evaluate(() => { const b = document.querySelector('[data-sub="range"]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
  check('Range tab: "Range from" lists me and my characters with system and ship', await until(async () => page.isVisible('#rgFrom')) && (await page.$$eval('#rgFrom option', (l) => l.map((o) => o.textContent))).join('|').match(/^Me: Test Pilot · 1DQ1-A.*\|Alt Pilot · Amamake · Sin\|Old Alt · Tama$/) !== null, (await page.$$eval('#rgFrom option', (l) => l.map((o) => o.textContent))).join('|'));
  await page.selectOption('#rgFrom', '90000002'); await sleep(300);
  let st = await page.evaluate(() => ({ o: __nbo.RG.origin >= 0 ? __nbo.N && document.getElementById('origin').value : '', ship: __nbo.RG.ship, follow: __nbo.me().follow }));
  const blopsIdx = await page.evaluate(() => [...document.querySelectorAll('#shipSel option')].find((o) => /Black Ops/.test(o.textContent)).value);
  check('...picking a character moves the origin there and the ship class follows its ship (Black Ops)', st.o === 'Amamake' && String(st.ship) === blopsIdx && st.follow === false, JSON.stringify(st));
  check('...the ship line names that character', /Alt Pilot flies a Sin/.test(await txt(page, '#shipNow')));
  E.altSys = sysOf('Rahadalon')[0]; await page.evaluate(() => __nbo.hunters.altTick()); await sleep(500);
  check('...when that character moves, the origin follows it', (await page.inputValue('#origin')) === 'Rahadalon');
  await page.evaluate(() => __nbo.hunters.locMain && 0);
  await page.selectOption('#rgFrom', '0'); await sleep(300);
  st = await page.evaluate(() => ({ o: document.getElementById('origin').value, follow: __nbo.me().follow }));
  check('...back to "Me": origin and follow return to the main', st.o === '1DQ1-A' && st.follow === true, JSON.stringify(st));
  await page.selectOption('#rgFrom', '90000002'); await sleep(200);
  await page.fill('#origin', 'Tama'); await page.press('#origin', 'Enter'); await sleep(300);
  check('...choosing an origin by hand ends "Range from" (back to Me)', (await page.inputValue('#rgFrom')) === '0');

  console.log('Timers window');
  await page.evaluate(() => __nbo.timers && __nbo.timers.open ? __nbo.timers.open() : document.getElementById('tmOpen') && document.getElementById('tmOpen').click());
  if (!(await page.isVisible('#twStack'))) { await page.evaluate(() => { const b = document.querySelector('[data-sub="fleet"]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); }); await page.click('#tmOpen'); }
  await until(async () => /My characters/.test(await txt(page, '#twStack')));
  const ts = await txt(page, '#twStack');
  check('stacked blue timers: main, each extra character, and a hint for the one without permission', /My characters \(blue\)/.test(ts) && /Test Pilot \(main\)\s*\d:\d\d/.test(ts) && /Alt Pilot\s*4\d:\d\d/.test(ts) && /Old Alt\s*no fatigue permission/.test(ts), ts.slice(0, 300));
  check('...no Fleet list for an ordinary pilot', !/Fleet ·/.test(ts));

  console.log('In a room (FC/Admin)');
  E.lead = true;
  await page.evaluate(() => { localStorage.setItem('nbo.hunters', JSON.stringify({ joined: true, share: 'on' })); });
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo && __nbo.me().state === 'in');
  await until(() => E.syncs.length > 0 && E.reports.some((r) => r.ship === BLOPS), 12000);
  const rep = E.reports.find((r) => r.ship === BLOPS);
  check('in a room, an extra character reports its ship and blue timer too', rep && rep.ship === BLOPS && rep.blue > Date.now() + 40 * 60000, JSON.stringify(rep));
  await page.evaluate(() => { const b = document.querySelector('[data-sub="fleet"]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); }); await page.click('#tmOpen').catch(() => {});
  await until(async () => /Fleet ·/.test(await txt(page, '#twStack')));
  const fs2 = await txt(page, '#twStack');
  check('FC/Admin: the Timers window lists the fleet\'s blue timers, soonest first, and who has not shared', /Fleet · ready at \d\d:\d\d EVE/.test(fs2) && fs2.indexOf('Test Pilot (you)') < fs2.indexOf('Fleet Seven') && /Fleet Eight\s*not shared/.test(fs2), fs2.slice(0, 400));

  console.log('Sharing switch, on the portrait\'s menu');
  await page.evaluate(() => { if (document.getElementById('acct').hidden) document.getElementById('acctBtn').click(); }); await until(async () => page.isVisible('#shareRow'));
  const cyc = [];
  for (const k of ['hidden', 'off', 'on']) { await page.click('[data-share="' + k + '"]'); await sleep(250); cyc.push(await page.evaluate(() => __nbo.hunters.HU.cfg.share)); }
  check('Hidden, Off and On each do what they say', cyc.join() === 'hidden,off,on', cyc.join());
  await page.evaluate(() => { if (!document.getElementById('acct').hidden) document.getElementById('acctBtn').click(); });

  console.log('Settings › Server status');
  await page.evaluate(() => { document.getElementById('win-settings').hidden = false; });
  check('a standard member does not see Server status', !(await page.isVisible('#stWrap')));
  check('no page errors', realErrors(c.log).length === 0, realErrors(c.log).join(' | ').slice(0, 300));
  await c.ctx.close();

  E.mainName = 'pritch1'; ADMIN = 90000001;
  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }); page = c.page;
  await c.ctx.addInitScript((cid) => localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'r', id: 90000001, name: 'pritch1', cid })), CFG.clientId);
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo && __nbo.me().state === 'in');
  await until(async () => page.evaluate(() => __nbo.me().admin), 8000);
  await page.evaluate(() => { document.getElementById('win-settings').hidden = false; __nbo.statusRender(); });
  check('...the page Admin sees it', await page.isVisible('#stWrap') && !(await page.isVisible('#stCheck')) && (await page.click('#stWrap summary'), await page.isVisible('#stCheck')));
  await browser.close(); srv.close();
  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
