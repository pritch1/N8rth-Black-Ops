/* 0.17.3/0.17.4 test: Ops › Fleet ("Fleet up / Stand down"), the fleet report, its kill rule, zKillboard fallback, saved reports. The relay and our intel server are mocked here
   (the real relay's fleet record has its own tests in relay/test_relay.mjs). */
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
let TOKNAME = 'Test Pilot'; /* 0.17.50: Demo mode needs the Admin login */
const jwt = () => b64({ alg: 'RS256' }) + '.' + b64({ scp: ['esi-location.read_location.v1'], sub: 'CHARACTER:EVE:90000001', name: TOKNAME, aud: [CFG.clientId, 'EVE Online'], iss: 'https://login.eveonline.com', exp: Math.floor(Date.now() / 1000) + 1200 }) + '.sig';
const S = UNI.systems, G = UNI.gates;
const nb = (i) => G.filter((g) => g[0] === i || g[1] === i).map((g) => (g[0] === i ? g[1] : g[0]));
const hops = (a) => { const h = new Map([[a, 0]]), q = [a]; while (q.length) { const u = q.shift(); for (const v of nb(u)) if (!h.has(v)) { h.set(v, h.get(u) + 1); q.push(v); } } return h; };
const Oi = S.findIndex((s) => s[1] === '1DQ1-A'), O = S[Oi], H0 = hops(Oi);
const at = (n) => S[[...H0.entries()].find(([i, d]) => d === n && S[i][3] < 0.45)[0]];
const NEAR = at(1), TWO = at(2), FAR = at(9);
const OWN_ALLI = 99001, FRAT = 99003581;
const T0 = Math.floor(Date.now() / 1000) - 3 * 3600;
const fk = (id, dt, sys, v, a, isk) => ({ id, t: T0 + dt, s: sys, isk, h: 'h', v, a, n: a.length });
const KILLS = [
  fk(201, 0, O[0], [5001, 6100, FRAT, 22456, 900], [[3001, 98000001, OWN_ALLI, 22430, 900, 1]], 80e6),        /* fleet system */
  fk(202, 300, NEAR[0], [3002, 98000001, OWN_ALLI, 22430, 2000], [[5002, 6100, FRAT, 17738, 1500, 1], [2, 98000001, OWN_ALLI, 22436, 10, 0]], 300e6), /* elsewhere, fleet pilot on it: in */
  fk(203, 400, TWO[0], [5003, 6100, FRAT, 587, 10], [[3001, 98000001, OWN_ALLI, 22430, 10, 1]], 5e6),           /* elsewhere, no fleet pilot: out */
  fk(206, 500, NEAR[0], [5006, 6100, FRAT, 587, 10], [[5, 98000001, OWN_ALLI, 11987, 10, 1]], 4e6),             /* fleet pilot, but before his time in the fleet: out */
  fk(204, 6 * 3600, O[0], [5004, 6100, FRAT, 587, 10], [[3001, 98000001, OWN_ALLI, 22430, 10, 1]], 7e6)];      /* after the fleet: out */
const ZK = { id: 301, h: 'c'.repeat(40), t: T0 + 100 }; /* on zKillboard only: a fleet pilot (3) on it, in the fleet system */
const pilot = (id, name, ships) => ({ id, name, ships, first: T0 * 1000, last: (T0 + 1800) * 1000 });
const REC = { t0: (T0 - 600) * 1000, t1: (T0 + 1800) * 1000, byName: 'Test Pilot', endByName: 'Test Pilot', peak: 5, sys: [O[0]],
  pilots: [pilot(1, 'Test Pilot', [22430]), pilot(2, 'Hunter Two', [22436, 11969]), pilot(3, 'Cyno Three', [11957]), pilot(4, 'Bomber Four', [12038]), { ...pilot(5, 'Guard Five', [11987]), first: (T0 + 1000) * 1000 }, pilot(6, 'No Ship Six', [])] };
const R = { me: { admin: true, fc: false }, fleet: null, posts: [], fullUrl: '', roster: new Map(), down: false, zk: [], saves: [] };
R.roster.set(2, { id: 2, name: 'Hunter Two', role: 'hunter', sys: NEAR[0], at: Date.now(), blue: null });
const brief = () => (R.fleet ? { t0: R.fleet.t0, t1: R.fleet.t1, byName: R.fleet.byName, n: R.fleet.pilots.length } : null);
const handle = async (route, rq) => {
  const u = rq.url(), f = (b, s = 200) => route.fulfill({ status: s, headers: J, body: typeof b === 'string' ? b : JSON.stringify(b) });
  if (/north-black-ops-relay\.northblackops\.workers\.dev\/shared(\?ping=1&role=\w+)?$/.test(u)) { await f({ error: 'not_found' }, 404); return true; }
  if (/north-black-ops-relay\.northblackops\.workers\.dev\/rep\/ABCDEFGHIJKLMNOP$/.test(u)) { R.repRead = (R.repRead || 0) + 1; const b = R.saves[R.saves.length - 1]; await f({ ok: true, id: 'ABCDEFGHIJKLMNOP', ...b, kills: b.kills.concat([[ZK.id, ZK.h, 2e6]]), byName: 'Test Pilot', at: Date.now(), until: Date.now() + 90 * 86400000 }); return true; }
  if (/zkillboard\.com\/api\/systemID\//.test(u)) { R.zk.push(u); await f([{ killmail_id: ZK.id, zkb: { hash: ZK.h, totalValue: 2e6 } }]); return true; }
  if (/esi\.evetech\.net\/.*killmails\/301\//.test(u)) { R.esiKm = (R.esiKm || 0) + 1; await f({ killmail_id: 301, killmail_time: new Date(ZK.t * 1000).toISOString(), solar_system_id: O[0], victim: { character_id: 5301, corporation_id: 6100, alliance_id: FRAT, ship_type_id: 587, damage_taken: 10 }, attackers: [{ character_id: 3, corporation_id: 98000001, alliance_id: OWN_ALLI, ship_type_id: 11957, damage_done: 10, final_blow: true }] }); return true; }
  const m = /north-black-ops-relay\.northblackops\.workers\.dev\/r\/([^/]+)\/(\w+)/.exec(u);
  if (m) {
    if ((rq.headers()['x-room-key'] || '') !== 'secret-key-1') { await f({ error: 'not_found' }, 404); return true; }
    const body = rq.postData() ? JSON.parse(rq.postData()) : {};
    if (m[2] === 'fleet') {
      if (!R.me.admin && !R.me.fc) { await f({ error: 'not_found' }, 404); return true; }
      if (rq.method() === 'POST') {
        R.posts.push(body);
        if (body.action === 'up') R.fleet = { t0: Date.now(), t1: 0, byName: 'Test Pilot', endByName: '', peak: 2, sys: [O[0]], pilots: [pilot(1, 'Test Pilot', [22430]), pilot(2, 'Hunter Two', [22436])] };
        else if (body.action === 'down') { if (!R.fleet || R.fleet.t1) { await f({ error: 'no_fleet' }, 400); return true; } R.fleet = JSON.parse(JSON.stringify(REC)); }
        else if (body.action === 'forget') R.fleet = null;
      }
      await f({ ok: true, fleet: R.fleet }); return true;
    }
    if (m[2] === 'leave') { await f({ ok: true }); return true; }
    if (m[2] === 'rep') { R.saves.push(body); await f({ ok: true, id: 'ABCDEFGHIJKLMNOP', until: Date.now() + 90 * 86400000 }); return true; }
    if (m[2] === 'sync') {
      if (body.report) R.roster.set(1, { id: 1, name: 'Test Pilot', role: body.report.role, sys: body.report.system, at: Date.now(), blue: null });
      await f({ ok: true, now: Date.now(), op: null, fleet: brief(), me: { id: 1, name: 'Test Pilot', admin: R.me.admin, fc: R.me.fc, sharing: true, role: 'hunter', view: { hunters: true, trouble: 'all', all: true } }, whoSees: { count: 1, kinds: ['Hunter'], fcView: true }, roster: [...R.roster.values()].map((e) => ({ ...e, stale: false, me: e.id === 1 })) }); return true;
    }
    if (m[2] === 'admin') { await f({ ok: true, rules: [], admins: [], fcs: [], members: [], settings: { fcSeeAll: true, matrix: { hunter: { hunters: false, trouble: true }, trouble: { hunters: false, trouble: false } }, discord: {} }, hook: false, audit: [] }); return true; }
    await f({ error: 'not_found' }, 404); return true;
  }
  if (/workers\.dev\/api\/v1\/ours\/full/.test(u) && R.down) { await f({ error: 'x' }, 500); return true; }
  if (/workers\.dev\/api\/v1\/ours\/full/.test(u)) { R.fullUrl = u; const q = new URL(u).searchParams; await f({ alliance: OWN_ALLI, kills: KILLS.filter((k) => k.t >= +q.get('from') && k.t <= +q.get('to')) }); return true; }
  if (/workers\.dev\/api\/v1\//.test(u)) { await f({}, 404); return true; }
  if (/login\.eveonline\.com\/v2\/oauth\/token/.test(u)) { await f({ access_token: jwt(), refresh_token: 'r', expires_in: 1199 }); return true; }
  if (/characters\/90000001\/location/.test(u)) { await f({ solar_system_id: O[0] }); return true; }
  if (/characters\/90000001\/?(\?|$)/.test(u)) { await f({ alliance_id: OWN_ALLI, corporation_id: 98000001, name: 'Test Pilot' }); return true; }
  if (/universe\/names/.test(u)) { await f([{ id: FRAT, name: 'Fraternity.', category: 'alliance' }, { id: OWN_ALLI, name: 'Test Alliance', category: 'alliance' }]); return true; }
  if (/images\.evetech\.net\/characters/.test(u)) { await route.fulfill({ status: 200, headers: { 'content-type': 'image/png' }, body: fs.readFileSync(path.join(__dirname, 'mock_logo.png')) }); return true; }
  return false;
};
const txt = (page, sel) => page.textContent(sel);

(async () => {
  const { srv, url } = await serve((h) => asAdmin(ADMIN)(h));
  const browser = await chromium.launch();
  const c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }), page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(300);

  console.log('Without a room');
  await page.click('#subtabs [data-sub="ops"]'); await sleep(200);
  check('Ops has a Fleet part that needs a room; no Fleet up button and nothing sent', /Needs a HUNTERS room/.test(await txt(page, '#opFleet')) && !(await page.$('#opFleetUp')) && !c.log.requests.some((r) => /\/fleet/.test(r.url)));

  console.log('Admin: Fleet up');
  await page.evaluate((cid) => { localStorage.setItem('nbo.hunters', JSON.stringify({ room: 'testroom', joined: true })); localStorage.setItem('nbo.roomkey', 'secret-key-1'); localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'r', id: 90000001, name: 'Test Pilot', cid })); }, CFG.clientId);
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await until(async () => page.evaluate(() => __nbo.me().state === 'in'));
  await page.click('#tabs [data-tab="hunters"]'); await sleep(300);
  await page.click('#tabs [data-tab="blops"]'); await page.click('#subtabs [data-sub="ops"]');
  check('an Admin sees one "Fleet up" button and what it records', await until(async () => page.isVisible('#opFleetUp')) && /records who reports/.test(await txt(page, '#opFleet')));
  await page.click('#opFleetUp');
  await until(async () => /Fleet up since/.test(await txt(page, '#opFleet')));
  let t = await txt(page, '#opFleet');
  check('..."Fleet up" asks the relay to start the record and shows the fleet as up', R.posts.length === 1 && R.posts[0].action === 'up' && /Fleet up since .* Test Pilot .* 2 pilots recorded/.test(t), t);
  check('...the button turns into "Stand down", with "Fleet report"', await page.isVisible('#opFleetDown') && await page.isVisible('#opFleetRep') && !(await page.$('#opFleetUp')));

  console.log('A member');
  R.me = { admin: false, fc: false }; await page.evaluate(() => __nbo.hunters.poll()); await sleep(700);
  t = await txt(page, '#opFleet');
  check('a member sees that a fleet is up and that their name and ship are recorded; no buttons', /Fleet up since/.test(t) && /your name and ship type are recorded/.test(t) && !(await page.$('#opFleetDown')) && !(await page.$('#opFleetRep')), t);
  R.me = { admin: false, fc: true }; await page.evaluate(() => __nbo.hunters.poll()); await sleep(700);
  check('an FC gets the buttons too', await page.isVisible('#opFleetDown'));

  console.log('Stand down: the fleet report');
  await page.click('#opFleetDown');
  await until(async () => (await page.isVisible('#brFleet')) && /kills/.test(await txt(page, '#brBody')), 10000);
  check('..."Stand down" asks the relay to end it', R.posts.some((p) => p.action === 'down'));
  const fb = await txt(page, '#brFleet');
  check('...the battle report window opens with the Fleet part: FC, pilots, peak', await page.isVisible('#win-br') && /FC Test Pilot/.test(fb) && /6 pilots · peak 5 at once · 1 system/.test(fb), fb.slice(0, 200));
  const rows = await page.$$eval('#brFleet .opr b', (bs) => bs.map((b) => b.textContent));
  check('...ship types grouped Black Ops first: bridgers, then Force Recon (cyno), then the rest', rows[0] === '2× Black Ops' && rows[1] === '2× Force Recon (cyno)' && rows.includes('1× Stealth Bomber') && rows.includes('1× Logistics'), JSON.stringify(rows.slice(0, 6)));
  check('...a pilot who changed ship counts once per ship type; pilots without a ship type are counted', /Sin, Widow/.test(fb) && /1 pilot without a ship type/.test(fb));
  check('...Black Ops bridge counts (Black Ops hulls jump themselves)', /Black Ops bridge: 3 can take it · 0 conduit only · 1 cannot be bridged/.test(fb), (fb.match(/Black Ops bridge:[^.]*/) || [''])[0]);
  check('...the pilot list shows each pilot with the ships flown', /Hunter Two.*Widow, Arazu/.test(fb) && /No Ship Six.*no ship type/.test(fb));
  const q = new URL(R.fullUrl).searchParams;
  check('...our kills are read for the fleet window, 30 s either side', +q.get('from') === T0 - 600 - 30 && +q.get('to') === T0 + 1800 + 30, R.fullUrl);
  const body = await txt(page, '#brBody');
  check('...kill rule: our kill in the fleet system, and a fleet pilot\'s kill elsewhere, are in; elsewhere without a fleet pilot, before a pilot\'s time, and after the fleet are out', /2 kills · 380\.0M ISK destroyed/.test(body) && !R.zk.length, body.slice(0, 300));
  const rt = await page.inputValue('#brText');
  check('...the copy text has the fleet part and the kills', /Fleet: .* FC Test Pilot, 6 pilots \(peak 5 at once\), 1 system\b/.test(rt) && /2x Black Ops: Sin, Widow/.test(rt) && /Pilots: Test Pilot \(Sin\), Hunter Two \(Widow\/Arazu\)/.test(rt) && /2 kills/.test(rt) && /Fleet = the room's reports/.test(rt), rt.slice(0, 400));
  check('...the kills still have the share link and the replay', await page.isVisible('#brShare') && await page.isVisible('#brPlay'));

  console.log('zKillboard (0.17.4)');
  await page.click('#brZk');
  await until(async () => /3 kills/.test(await txt(page, '#brBody')), 10000);
  check('..."Check zKillboard too" asks zKillboard for the fleet\'s systems, reads the full killmail from EVE, keeps it by the rule', /3 kills/.test(await txt(page, '#brBody')) && R.zk.length === 1 && new RegExp('systemID/' + O[0] + '/pastSeconds/\\d+/').test(R.zk[0]) && R.esiKm === 1 && /zKillboard: 1 system, 1 of 1 kills read/.test(await txt(page, '#brFleet')), R.zk.join());
  R.down = true; await page.click('#win-br .wx'); await page.click('#opFleetRep');
  await until(async () => /used zKillboard instead/.test(await txt(page, '#brBody')), 10000);
  check('...when our intel server cannot be read, zKillboard is used by itself', /used zKillboard instead/.test(await txt(page, '#brFleet')) && /1 kill\b/.test(await txt(page, '#brBody')), (await txt(page, '#brBody')).slice(0, 200));
  R.down = false; await page.click('#win-br .wx'); await page.click('#opFleetRep');
  await until(async () => /2 kills/.test(await txt(page, '#brBody')));

  console.log('Saved reports (0.17.4)');
  check('an FC/Admin sees "Save report" with what it shares', await page.isVisible('#brSave') && /Anyone with that link sees it, including pilot names and ships/.test(await txt(page, '#brBody')));
  await page.click('#brSave'); await until(async () => page.isVisible('#brSavedLink'));
  const sv = R.saves[0] || {};
  check('..."Save report" sends the kill IDs, hashes and values, the systems and the fleet record to the relay', sv.kills && sv.kills.length === 2 && sv.kills.every((k) => k.length === 3 && k[1] === 'h') && sv.fleet && sv.fleet.pilots.length === 6 && sv.t0 === T0 - 600 && sv.t1 === T0 + 1800 && sv.sys.length === 2, JSON.stringify(sv).slice(0, 300));
  check('...then shows "Copy saved link" and until when it is kept', await page.isVisible('#brSavedLink') && /anyone with the saved link can open it until \d{4}-\d\d-\d\d/.test(await txt(page, '#brBody')) && /\?rep=ABCDEFGHIJKLMNOP/.test(await page.inputValue('#brText')));
  await page.click('#win-br .wx'); await sleep(200);
  t = await txt(page, '#opFleet');
  check('after Stand down: "Last fleet", with "Fleet up", "Fleet report" and "Forget"', /Last fleet .* 6 pilots/.test(t) && await page.isVisible('#opFleetUp') && await page.isVisible('#opFleetRep') && await page.isVisible('#opFleetForget'), t);

  console.log('A fleet with no kills');
  R.fleet = { ...JSON.parse(JSON.stringify(REC)), sys: [FAR[0]] }; R.fleet.pilots.forEach((p) => { p.id += 1000; }); /* nobody here was on a kill */
  await page.click('#opFleetRep'); await until(async () => page.isVisible('#brFleet'));
  await until(async () => /No kills by the fleet's pilots/.test(await txt(page, '#brBody')));
  check('..."Fleet report" reads the record; no kills: the fleet part, a plain note, copy text, no share link or replay', /No kills by the fleet's pilots/.test(await txt(page, '#brBody')) && !(await page.$('#brShare')) && !(await page.$('#brPlay')) && /NØRTH-BLACK-OPS fleet report/.test(await page.inputValue('#brText')));
  await page.click('#win-br .wx'); await sleep(200);
  await page.click('#opFleetForget'); await until(async () => !(await page.$('#opFleetForget')));
  check('"Forget" asks the relay to delete the record', R.posts.some((p) => p.action === 'forget') && R.fleet === null);

  console.log('Opening a saved link (no login)');
  await page.evaluate(() => { localStorage.removeItem('nbo.auth'); localStorage.removeItem('nbo.roomkey'); localStorage.removeItem('nbo.hunters'); });
  await page.goto(url + '?br=1797453933-1797457225-30003978.30004009', { waitUntil: 'commit' }).catch(() => {}); await sleep(1500);
  check('an old map link with ?br= (or ?rep=) now opens the report page, not the map', /report\.html\?br=1797453933-1797457225-30003978\.30004009/.test(page.url()), page.url());
  await page.goto(url + '?map=1&rep=ABCDEFGHIJKLMNOP', { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await until(async () => (await page.isVisible('#brFleet')) && /kills/.test(await txt(page, '#brBody')), 10000);
  const sb = await txt(page, '#brBody');
  check('?rep= opens the saved report for anyone: the fleet part and the kills (one read from EVE by ID and hash)', R.repRead >= 1 && /FC Test Pilot/.test(sb) && /3 kills/.test(sb) && /Saved by Test Pilot/.test(sb), sb.slice(0, 240));
  check('...without a login there is no Save button and no zKillboard button', !(await page.$('#brSave')) && !(await page.$('#brZk')) && await page.isVisible('#brSavedLink'));
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);

  console.log('Demo mode');
  TOKNAME = 'pritch1'; ADMIN = 90000001; await page.evaluate((cid) => { localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'r', id: 90000001, name: 'pritch1', cid })); localStorage.setItem('nbo.hunters', JSON.stringify({ demo: true })); }, CFG.clientId);
  const before = R.posts.length;
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(500);
  await page.click('#tabs [data-tab="blops"]'); await page.click('#subtabs [data-sub="ops"]');
  if (!(await until(async () => page.isVisible('#opFleetUp'), 9000))) { await page.click('#tabs [data-tab="hunters"]'); await sleep(200); const d = await page.$('#huDemo'); if (d) await d.check(); await page.click('#tabs [data-tab="blops"]'); await page.click('#subtabs [data-sub="ops"]'); }
  const demoOk = await until(async () => page.isVisible('#opFleetUp'), 4000);
  if (demoOk) {
    await page.click('#opFleetUp'); await sleep(200); await page.click('#opFleetDown');
    await until(async () => page.isVisible('#brFleet'));
    const d = await txt(page, '#brFleet');
    check('Demo mode: Fleet up and Stand down work without sending anything; demo ships, Black Ops first', R.posts.length === before && /Black Ops/.test(d) && /You \(demo\)/.test(d), d.slice(0, 160));
  } else check('Demo mode: Fleet up button shows', false, 'demo did not start');

  check('no page errors', realErrors(c.log).length === 0, realErrors(c.log).join(' | ').slice(0, 300));
  await browser.close(); srv.close();
  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
