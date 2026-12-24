/* 0.17.8 test: while a fleet is up, the FC's page reads EVE's fleet member list (fleet boss, Fleet permission) and sends the ship
   types to the relay, which fills in pilots already in the record who have no Ship type permission. Relay and EVE are mocked here
   (the relay side has its own tests in relay/test_relay.mjs). */
const { chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const UNI = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'universe.json'), 'utf8'));
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(100); } return false; };
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = () => b64({ alg: 'RS256' }) + '.' + b64({ scp: ['esi-location.read_location.v1', 'esi-fleets.read_fleet.v1'], sub: 'CHARACTER:EVE:90000001', name: 'Test Pilot', aud: [CFG.clientId, 'EVE Online'], iss: 'https://login.eveonline.com', exp: Math.floor(Date.now() / 1000) + 1200 }) + '.sig';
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
const R = { fk: [], boss: true, inFleet: true, members: [], ships: [], me: { admin: true, fc: false }, fleet: null, posts: [], fullUrl: '', roster: new Map(), down: false, zk: [], saves: [] };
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
    if (rq.headers()['x-room-key'] !== undefined || !/\/r\/n8rth\//.test(u)) { /* 0.17.75: one room, no key */ await f({ error: 'not_found' }, 404); return true; }
    const body = rq.postData() ? JSON.parse(rq.postData()) : {};
    if (m[2] === 'fleet') {
      if (!R.me.admin && !R.me.fc) { await f({ error: 'not_found' }, 404); return true; }
      if (rq.method() === 'POST') {
        R.posts.push(body);
        if (body.action === 'up') R.fleet = { t0: Date.now(), t1: 0, byName: 'Test Pilot', endByName: '', peak: 2, sys: [O[0]], pilots: [pilot(1, 'Test Pilot', [22430]), pilot(2, 'Hunter Two', [22436])] };
        else if (body.action === 'down') { if (!R.fleet || R.fleet.t1) { await f({ error: 'no_fleet' }, 400); return true; } R.fleet = JSON.parse(JSON.stringify(REC)); }
        else if (body.action === 'forget') R.fleet = null;
        else if (body.action === 'ships') { R.ships.push(body); let matched = 0, added = 0; for (const x of body.members || []) { const p = R.fleet && R.fleet.pilots.find((q) => q.id === x.id); if (p) { matched++; if (!p.ships.includes(x.ship)) { p.ships.push(x.ship); added++; } } } await f({ ok: true, matched, added, placed: (body.members || []).filter((x) => x.id === 77).length, fleet: R.fleet }); return true; }
      }
      await f({ ok: true, fleet: R.fleet }); return true;
    }
    if (m[2] === 'fleetkey') { R.fk.push(body); await f({ ok: true, fk: !body.stop }); return true; }
    if (m[2] === 'leave') { await f({ ok: true }); return true; }
    if (m[2] === 'rep') { R.saves.push(body); await f({ ok: true, id: 'ABCDEFGHIJKLMNOP', until: Date.now() + 90 * 86400000 }); return true; }
    if (m[2] === 'sync') {
      if (body.report) R.roster.set(1, { id: 1, name: 'Test Pilot', role: body.report.role, sys: body.report.system, at: Date.now(), blue: null });
      await f({ ok: true, now: Date.now(), op: null, fleet: R.autoFleet || brief(), fk: R.fkInfo, me: { id: 1, name: 'Test Pilot', admin: R.me.admin, fc: R.me.fc, sharing: true, role: 'hunter', view: { hunters: true, trouble: 'all', all: true } }, whoSees: { count: 1, kinds: ['Hunter'], fcView: true }, roster: [...R.roster.values()].map((e) => ({ ...e, stale: false, me: e.id === 1 })) }); return true;
    }
    if (m[2] === 'admin') { await f({ ok: true, rules: [], admins: [], fcs: [], members: [], settings: { fcSeeAll: true, matrix: { hunter: { hunters: false, trouble: true }, trouble: { hunters: false, trouble: false } }, discord: {} }, hook: false, audit: [] }); return true; }
    await f({ error: 'not_found' }, 404); return true;
  }
  if (/workers\.dev\/api\/v1\/ours\/full/.test(u) && R.down) { await f({ error: 'x' }, 500); return true; }
  if (/workers\.dev\/api\/v1\/ours\/full/.test(u)) { R.fullUrl = u; const q = new URL(u).searchParams; await f({ alliance: OWN_ALLI, kills: KILLS.filter((k) => k.t >= +q.get('from') && k.t <= +q.get('to')) }); return true; }
  if (/workers\.dev\/api\/v1\//.test(u)) { await f({}, 404); return true; }
  if (/universe\/names/.test(u)) { R.names = (R.names || 0) + 1; const ids = JSON.parse(rq.postData()); await f(ids.map((id) => ({ id, name: id === 77 ? 'Line Pilot' : 'Pilot ' + id, category: 'character' }))); return true; }
  if (/characters\/90000001\/fleet/.test(u)) { R.esiFleet = (R.esiFleet || 0) + 1; if (!R.inFleet) await f({ error: 'not in fleet' }, 404); else await f({ fleet_id: 777, role: 'fleet_commander' }); return true; }
  if (/fleets\/777\/members/.test(u)) { if (!R.boss) await f({ error: 'not boss' }, 403); else await f(R.members); return true; }
  if (/login\.eveonline\.com\/v2\/oauth\/token/.test(u)) { const q = new URLSearchParams(rq.postData() || ''); await f({ access_token: jwt(), refresh_token: q.get('grant_type') === 'authorization_code' ? 'fleet-rt-1' : 'r', expires_in: 1199 }); return true; }
  if (/login\.eveonline\.com\/v2\/oauth\/authorize/.test(u)) { R.authUrl = u; await route.fulfill({ status: 200, headers: { 'content-type': 'text/html' }, body: '<title>EVE (mock)</title>' }); return true; }
  if (/characters\/90000001\/location/.test(u)) { await f({ solar_system_id: O[0] }); return true; }
  if (/characters\/90000001\/?(\?|$)/.test(u)) { await f({ alliance_id: OWN_ALLI, corporation_id: 98000001, name: 'Test Pilot' }); return true; }
  if (/universe\/names/.test(u)) { await f([{ id: FRAT, name: 'Fraternity.', category: 'alliance' }, { id: OWN_ALLI, name: 'Test Alliance', category: 'alliance' }]); return true; }
  if (/images\.evetech\.net\/characters/.test(u)) { await route.fulfill({ status: 200, headers: { 'content-type': 'image/png' }, body: fs.readFileSync(path.join(__dirname, 'mock_logo.png')) }); return true; }
  return false;
};
const txt = (page, sel) => page.textContent(sel);

(async () => {
  const { srv, url } = await serve();
  const browser = await chromium.launch();
  const c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }), page = c.page;
  R.members = [{ character_id: 1, ship_type_id: 22430, solar_system_id: O[0] }, { character_id: 2, ship_type_id: 11957, solar_system_id: O[0] }, { character_id: 77, ship_type_id: 12038, solar_system_id: O[0] }];
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await page.evaluate((cid) => { localStorage.setItem('nbo.hunters', JSON.stringify({ joined: true })); localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'r', id: 90000001, name: 'Test Pilot', cid })); }, CFG.clientId);
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await until(async () => page.evaluate(() => __nbo.me().state === 'in'));
  await page.click('#tabs [data-tab="hunters"]'); await sleep(300);
  await page.click('#tabs [data-tab="blops"]'); await page.click('#subtabs [data-sub="fleet"]');
  await until(async () => page.isVisible('#opHand')); await page.click('#opHand summary');
  check('before Fleet up nothing is read from the EVE fleet', !R.esiFleet && R.ships.length === 0);

  console.log('Fleet up as fleet boss');
  await page.click('#opFleetUp');
  await until(async () => R.ships.length >= 1);
  const sent = R.ships[0];
  check('Fleet up reads the EVE fleet list and sends every member as {id, ship, system, name} (nothing else)', sent && sent.members.length === 3 && sent.members.every((m) => Object.keys(m).join() === 'id,ship,sys,name') && sent.members.find((m) => m.id === 2).ship === 11957 && sent.members.find((m) => m.id === 77).sys === O[0] && sent.members.find((m) => m.id === 77).name === 'Line Pilot', JSON.stringify(sent));
  check('...the relay fills in the ship of a recorded pilot', R.fleet.pilots.find((p) => p.id === 2).ships.includes(11957));
  await until(async () => /EVE fleet read at/.test(await txt(page, '#opFleet')));
  const t1 = await txt(page, '#opFleet');
  check('...the Ops box says how many are in the EVE fleet and how many are shown from EVE', /3 in the fleet, 1 shown on the map from EVE/.test(t1) && /Keep this page open while you are fleet boss/.test(t1), t1);
  const n0 = R.names; await page.evaluate(() => { __nbo.ops.OP.fleetShips.at = 0; __nbo.ops.afterRoster(); }); await until(async () => R.ships.length >= 2);
  check('...names are looked up once, not every minute', R.names === n0, String(R.names));
  const n1 = R.ships.length;
  await page.evaluate(() => __nbo.ops.afterRoster()); await sleep(400);
  check('...it is read again at most once a minute', R.ships.length === n1, String(R.ships.length));
  await page.evaluate(() => { __nbo.ops.OP.fleetShips.at = 0; __nbo.ops.afterRoster(); }); await until(async () => R.ships.length > n1);
  check('...and again after a minute while the fleet is up', R.ships.length === n1 + 1);
  const n1b = R.ships.length;

  R.roster.set(77, { id: 77, name: 'Line Pilot', role: 'fleet', sys: O[0], ship: 12038, at: Date.now(), blue: null, eve: true });
  await page.evaluate(() => __nbo.hunters && __nbo.hunters.poll ? __nbo.hunters.poll() : null); await page.click('#tabs [data-tab="hunters"]');
  await until(async () => /Line Pilot/.test(await txt(page, '#huFleetBox, #hunters, body')), 15000);
  check('a fleet member placed from EVE shows in the FC\'s fleet list, marked "from EVE fleet"', /Line Pilot[\s\S]{0,120}from EVE fleet/.test(await txt(page, 'body')), (await txt(page, 'body')).match(/Line Pilot.{0,120}/s)?.[0]);
  await page.click('#tabs [data-tab="blops"]'); await page.click('#subtabs [data-sub="fleet"]');
  console.log('Not the fleet boss');
  R.boss = false; await page.evaluate(() => { __nbo.ops.OP.fleetShips.at = 0; __nbo.ops.afterRoster(); });
  await until(async () => /fleet boss only/.test(await txt(page, '#opFleet')));
  check('when EVE refuses the member list, the FC is told the fleet boss must run it; nothing is sent', /fleet boss only/.test(await txt(page, '#opFleet')) && R.ships.length === n1b);
  R.boss = true;

  console.log('Stand down');
  const n2 = R.ships.length;
  await page.click('#opFleetDown');
  await until(async () => R.posts.some((p) => p.action === 'down'));
  const iShips = R.posts.map((p) => p.action).lastIndexOf('ships'), iDown = R.posts.map((p) => p.action).indexOf('down');
  check('Stand down sends the last ships first, then ends the record', R.ships.length === n2 + 1 && iShips >= 0 && iShips < iDown, R.posts.map((p) => p.action).join(','));
  await until(async () => page.evaluate(() => !!__nbo.hunters.HU.fleet && !!__nbo.hunters.HU.fleet.t1)); /* the page has the relay's answer, not only the relay the question */
  { const at = await page.evaluate(() => { const t = Date.now(); __nbo.hunters.poll(); return t; }); await until(async () => page.evaluate((t) => { const H = __nbo.hunters.HU; return !H.polling && !H.again && H.at > t && !!H.fleet && !!H.fleet.t1; }, at)); } /* and no answer from before Stand down is still on its way */
  await page.evaluate(() => { __nbo.ops.OP.fleetShips && (__nbo.ops.OP.fleetShips.at = 0); __nbo.ops.afterRoster(); }); await sleep(500);
  check('...after Stand down nothing more is read', R.ships.length === n2 + 1);

  console.log('Server fleet read (0.17.9)');
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await until(async () => page.evaluate(() => __nbo.me().state === 'in'));
  await page.click('#tabs [data-tab="blops"]'); await page.click('#subtabs [data-sub="fleet"]');
  await until(async () => page.isVisible('#opFkGive'));
  check('Ops shows "Let the server read my fleet" to an FC/Admin', await page.isVisible('#opFkGive'));
  const pk = await (async () => { await page.click('#opFkGive'); await until(async () => !!R.authUrl, 8000); return null; })();
  const aq = new URL(R.authUrl || 'https://x/').searchParams;
  check('...it sends you to EVE asking ONLY for the fleet permission', aq.get('scope') === 'esi-fleets.read_fleet.v1', R.authUrl);
  await page.goto(url + '?code=abc&state=' + encodeURIComponent(aq.get('state')), { waitUntil: 'load' });
  await until(async () => R.fk.length > 0, 15000);
  check('...back from EVE, the new fleet-only key goes to the room (and only that)', R.fk.length === 1 && R.fk[0].rt === 'fleet-rt-1' && R.fk[0].cid === CFG.clientId && Object.keys(R.fk[0]).sort().join() === 'cid,rt', JSON.stringify(R.fk));
  check('...your main login is kept (not replaced by the fleet key)', await page.evaluate(() => __nbo.me().state === 'in' && JSON.parse(localStorage.getItem('nbo.auth')).rt !== 'fleet-rt-1'));
  console.log('Automatic fleet reports (0.17.41, item 45)');
  R.fkInfo = { mine: true, names: ['Manks Girl'], srv: null, auto: [{ id: 'AutoRepAutoRep01', t0: Date.UTC(2026, 11, 17, 22, 21), t1: Date.UTC(2026, 11, 17, 23, 22), byName: 'Manks Girl', kills: 68, pilots: 25 }] };
  await page.evaluate(() => __nbo.hunters.poll()); await until(async () => /records by itself/.test(await txt(page, '#opFleet')), 15000);
  const ot = await txt(page, '#opFleet');
  check('Ops says what the server is watching for, and shows the last automatic report with its link', /On: records by itself when Manks Girl is fleet boss in EVE/.test(ot) && /12-17 22:21–23:22\s*Manks Girl · 68 kills\s*Report/.test(ot) && await page.$eval('#opFleet a[href*="report.html?rep=AutoRepAutoRep01"]', (e) => e.target === '_blank').catch(() => false), ot.replace(/\n/g, ' ').slice(0, 400));
  check('...the key holder is told the fleet now starts and saves by itself', /records by itself/.test(ot) && /By hand/i.test(ot));
  R.autoFleet = { t0: Date.now() - 60000, t1: 0, byName: 'Manks Girl', n: 9, auto: true };
  await page.evaluate(() => __nbo.hunters.poll()); await until(async () => /started by itself/.test(await txt(page, '#opFleet')), 15000);
  check('...a fleet that started by itself says so, and the watching line goes while it is up', /Manks Girl \(started by itself\) · 9 pilots/.test(await txt(page, '#opFleet')) && !/records by itself/.test(await txt(page, '#opFleet')), (await txt(page, '#opFleet')).replace(/\n/g, ' ').slice(0, 300));
  R.autoFleet = null; R.fkInfo = undefined;
  check('no page errors', realErrors(c.log).length === 0, realErrors(c.log).join(' | ').slice(0, 300));
  await browser.close(); srv.close();
  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
