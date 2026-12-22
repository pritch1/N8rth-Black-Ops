/* M17 test: BLOPS › Ops. The relay, our intel server, EVE login and ESI are mocked here (the real relay and intel server have their
   own tests: relay/test_relay.mjs, worker/test_worker.mjs). The phone app (service worker, offline map) runs for real in Chromium. */
const { chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const UNI = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'universe.json'), 'utf8'));
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
const SHOTS = path.join(ROOT, 'dist', 'shots17'); fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(100); } return false; };
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (scp) => b64({ alg: 'RS256' }) + '.' + b64({ scp: ['esi-location.read_location.v1', 'esi-characters.read_fatigue.v1'].concat(scp || []), sub: 'CHARACTER:EVE:90000001', name: 'Test Pilot', aud: [CFG.clientId, 'EVE Online'], iss: 'https://login.eveonline.com', exp: Math.floor(Date.now() / 1000) + 1200 }) + '.sig';
const S = UNI.systems, G = UNI.gates;
const nb = (i) => G.filter((g) => g[0] === i || g[1] === i).map((g) => (g[0] === i ? g[1] : g[0]));
const hops = (a) => { const h = new Map([[a, 0]]), q = [a]; while (q.length) { const u = q.shift(); for (const v of nb(u)) if (!h.has(v)) { h.set(v, h.get(u) + 1); q.push(v); } } return h; };
const Oi = S.findIndex((s) => s[1] === '1DQ1-A'), O = S[Oi], H0 = hops(Oi);
const ly = (a, b) => Math.hypot(S[a][4] - S[b][4], S[a][5] - S[b][5], S[a][6] - S[b][6]);
const at = (n) => S[[...H0.entries()].find(([i, d]) => d === n && S[i][3] < 0.45)[0]];
const NEAR = at(1), FAR = at(9), TMS = S[[...H0.entries()].find(([i, d]) => d >= 2 && d <= 4 && S[i][3] < 0.45 && ly(i, Oi) < 7)[0]];
const OWN_ALLI = 99001, FRAT = 99003581;
/* the fake room (follows relay 0.17.0) */
const R = { roster: new Map(), reports: [], ops: [], alerts: [], adminOps: [], op: null, hook: true, fatigue: Date.now() + 20 * 60000 };
R.roster.set(2, { id: 2, name: 'Hunter Two', role: 'hunter', sys: NEAR[0], at: Date.now(), blue: Date.now() + 30 * 60000 });
R.roster.set(4, { id: 4, name: 'Trouble Four', role: 'trouble', sys: TMS[0], at: Date.now(), blue: null });
const kmNow = Date.now() - 5 * 60000;
const SUMMARY = { ok: true, killmails: [{ killmail_id: 7001, killmail_time: new Date(kmNow).toISOString(), solar_system_id: NEAR[0], victim: { character_id: 5001, corporation_id: 5002, alliance_id: 5003, ship_type_id: 587 }, total_value: 2e7, attacker_count: 3, attackers: [6001, 6002], sides: [FRAT], attacker_corps: [6100], attacker_ships: [24690] }] };
const K = (id, sys, isk, va, sides, aco) => [id, Math.floor((Date.now() - 50 * 60000) / 1000), sys, 1, 587, isk, 2, [9], sides.concat(va ? [va] : []), sides[0] || 0, 4242, va, [24690], aco];
const AAR = [K(1, O[0], 100, 5003, [OWN_ALLI], [98000001]), K(2, NEAR[0], 50, OWN_ALLI, [FRAT], [6100]), K(3, NEAR[0], 10, 5003, [FRAT], [6100]), K(4, FAR[0], 999, 5003, [OWN_ALLI], [98000001])];
/* v0.17.1 battle reports: one fight (4 kills, 2 systems, 9 minutes) and one single kill far away */
const T0 = Math.floor(Date.now() / 1000) - 3 * 3600, OTHER = 5555, FRIEND = 7777;
const fk = (id, dt, sys, v, a, isk) => ({ id, t: T0 + dt, s: sys, isk, h: 'h', v, a, n: a.length });
const FIGHT = [
  fk(101, 0, O[0], [5001, 6100, FRAT, 22456, 900], [[3001, 98000001, OWN_ALLI, 22430, 900, 1], [3002, 98000001, OWN_ALLI, 22430, 100, 0]], 80e6),
  fk(102, 180, O[0], [3002, 98000001, OWN_ALLI, 22430, 2000], [[5002, 6100, FRAT, 17738, 1500, 1], [5003, 6200, OTHER, 11993, 500, 0]], 300e6),
  fk(103, 360, NEAR[0], [3003, 98000001, OWN_ALLI, 670, 10], [[5002, 6100, FRAT, 17738, 10, 1]], 5e6),
  fk(104, 540, NEAR[0], [5004, 6100, FRAT, 22456, 900], [[3001, 98000001, OWN_ALLI, 22430, 400, 0], [8001, 7000001, FRIEND, 11993, 500, 1]], 60e6)];
const SINGLE = fk(105, 3 * 3600 - 600, FAR[0], [5009, 6100, FRAT, 587, 100], [[3001, 98000001, OWN_ALLI, 22430, 100, 1]], 1e6);
const OURS = FIGHT.concat([SINGLE]).map((k) => [k.id, k.t, k.s, k.isk, k.v[2] === OWN_ALLI ? 1 : 0]);
const handle = async (route, rq) => {
  const u = rq.url(), f = (b, s = 200) => route.fulfill({ status: s, headers: J, body: typeof b === 'string' ? b : JSON.stringify(b) });
  if (/north-black-ops-relay\.northblackops\.workers\.dev\/link(\/\w+)?$/.test(u)) { /* 0.17.66: codes for report links */
    R.links = R.links || new Map(); const id = (/link\/(\w+)$/.exec(u) || [])[1];
    if (R.linkDown) await f({ error: 'slow_down' }, 429);
    else if (id) await f(R.links.has(id) ? { ok: true, src: R.links.get(id) } : { error: 'not_found' }, R.links.has(id) ? 200 : 404);
    else { const src = JSON.parse(rq.postData()).src; let c = [...R.links].find((e) => e[1] === src); if (!c) { c = ['Code' + String(100001 + R.links.size), src]; R.links.set(...c); } await f({ ok: true, id: c[0] }); }
    return true; }
  if (/north-black-ops-relay\.northblackops\.workers\.dev\/shared(\?ping=1&role=\w+)?$/.test(u)) {
    if (!R.shared) { await f({ error: 'not_found' }, 404); return true; }
    if (rq.method() === 'POST') { if (!R.shared.admin) { await f({ error: 'not_found' }, 404); return true; } const b = JSON.parse(rq.postData()); R.sharedPosts.push(b); Object.assign(R.shared, b, { at: Date.now(), byName: 'Test Pilot' }); }
    await f({ ok: true, ...R.shared }); return true;
  }
  const m = /north-black-ops-relay\.northblackops\.workers\.dev\/r\/([^/]+)\/(\w+)/.exec(u);
  if (m) {
    if ((rq.headers()['x-room-key'] || '') !== 'secret-key-1') { await f({ error: 'not_found' }, 404); return true; }
    const body = rq.postData() ? JSON.parse(rq.postData()) : {};
    if (m[2] === 'op') { R.ops.push(body); R.op = body.clear ? null : { target: body.target, route: body.route, ship: body.ship, by: 1, byName: 'Test Pilot', at: Date.now() }; await f({ ok: true, op: R.op }); return true; }
    if (m[2] === 'alert') { R.alerts.push(body); await f({ ok: true, sent: true }); return true; }
    if (m[2] === 'admin' && rq.method() === 'GET') { await f({ ok: true, rules: [], admins: [{ id: 1, name: 'Test Pilot' }], fcs: [], members: [], settings: { fcSeeAll: true, matrix: { hunter: { hunters: false, trouble: true }, trouble: { hunters: false, trouble: false } }, discord: {} }, hook: R.hook, audit: [] }); return true; }
    if (m[2] === 'admin') { R.adminOps.push(body); if (body.op === 'setHook') R.hook = true; await f({ ok: true, ...(body.op === 'testHook' ? { sent: true } : {}) }); return true; }
    if (m[2] === 'leave') { R.roster.delete(1); await f({ ok: true }); return true; }
    if (m[2] === 'sync') {
      if (body.report) { R.reports.push(body.report); R.roster.set(1, { id: 1, name: 'Test Pilot', role: body.report.role, sys: body.report.system, at: Date.now(), blue: body.report.blue === undefined ? null : body.report.blue }); }
      const now = Date.now();
      await f({ ok: true, now, op: R.op, me: { id: 1, name: 'Test Pilot', admin: true, fc: false, sharing: R.roster.has(1), role: 'hunter', view: { hunters: true, trouble: 'all', all: true } }, whoSees: { count: 2, kinds: ['Hunter'], fcView: true }, roster: [...R.roster.values()].map((e) => ({ ...e, stale: false, me: e.id === 1 })) }); return true;
    }
    await f({ error: 'not_found' }, 404); return true;
  }
  if (/workers\.dev\/api\/v1\/summary/.test(u)) { await f(SUMMARY); return true; }
  if (/workers\.dev\/api\/v1\/ours\/full/.test(u)) { R.fullUrl = u; const q = new URL(u).searchParams; await f({ from: +q.get('from'), to: +q.get('to'), alliance: OWN_ALLI, kills: FIGHT.concat([SINGLE]).filter((k) => k.t >= +q.get('from') && k.t <= +q.get('to')) }); return true; }
  if (/workers\.dev\/api\/v1\/ours/.test(u)) { R.oursUrl = u; await f({ days: 3, alliance: OWN_ALLI, kills: OURS }); return true; }
  if (/workers\.dev\/api\/v1\/kills/.test(u)) { R.aarUrl = u; await f({ from: 0, to: 0, kills: AAR }); return true; }
  if (/workers\.dev\/api\/v1\//.test(u)) { await f({}, 404); return true; }
  if (/login\.eveonline\.com\/v2\/oauth\/token/.test(u)) { await f({ access_token: jwt(), refresh_token: 'r', expires_in: 1199 }); return true; }
  if (/characters\/90000001\/location/.test(u)) { await f({ solar_system_id: O[0] }); return true; }
  if (/characters\/90000001\/fatigue/.test(u)) { await f({ jump_fatigue_expire_date: new Date(R.fatigue).toISOString(), last_jump_date: new Date(Date.now() - 600000).toISOString() }); return true; }
  if (/characters\/90000001\/?(\?|$)/.test(u)) { await f({ alliance_id: OWN_ALLI, corporation_id: 98000001, name: 'Test Pilot' }); return true; }
  if (/alliances\/99001/.test(u)) { await f({ name: 'Test Alliance', ticker: 'TST' }); return true; }
  if (/universe\/ids/.test(u)) {
    const names = JSON.parse(rq.postData() || '[]');
    if (names.includes('Fraternity.')) { await f({ alliances: [{ id: FRAT, name: 'Fraternity.' }] }); return true; }
    await f({ characters: names.filter((n) => !/nobody/i.test(n)).map((n, k) => ({ id: 70000 + k, name: n })) }); return true;
  }
  if (/characters\/affiliation/.test(u)) { const ids = JSON.parse(rq.postData() || '[]'); await f(ids.map((id) => ({ character_id: id, corporation_id: id % 2 ? 6100 : 98000001, alliance_id: id % 2 ? FRAT : OWN_ALLI }))); return true; }
  if (/universe\/names/.test(u)) { await f([{ id: OTHER, name: 'Other Alliance', category: 'alliance' }, { id: FRIEND, name: 'Friendly Third', category: 'alliance' }, { id: FRAT, name: 'Fraternity.', category: 'alliance' }, { id: OWN_ALLI, name: 'Test Alliance', category: 'alliance' }, { id: 6100, name: 'Frat Corp', category: 'corporation' }, { id: 98000001, name: 'Our Corp', category: 'corporation' }]); return true; }
  if (/images\.evetech\.net\/characters/.test(u)) { await route.fulfill({ status: 200, headers: { 'content-type': 'image/png' }, body: fs.readFileSync(path.join(__dirname, 'mock_logo.png')) }); return true; }
  return false;
};
const txt = (page, sel) => page.textContent(sel);
const dashes = (page) => page.evaluate(() => __nbo.ops.dashes());

(async () => {
  const { srv, url } = await serve();
  const browser = await chromium.launch();
  let c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }), page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(300);

  console.log('Ops tab without a room');
  check('BLOPS has an "Ops" sub-tab', (await page.$('#subtabs [data-sub="ops"]')) !== null);
  await page.click('#subtabs [data-sub="ops"]'); await sleep(200);
  check('without a room it says to join one; nothing is sent', /Join a HUNTERS room/.test(await txt(page, '#opShared')) && !c.log.requests.some((r) => /relay/.test(r.url)));
  check('the page links its app manifest and allows only its own service worker (CSP)', await page.evaluate(() => !!document.querySelector('link[rel="manifest"]') && /worker-src 'self'/.test(document.querySelector('meta[http-equiv="Content-Security-Policy"]').content)));

  console.log('In a room: readiness, shared op, Discord');
  await page.evaluate((cid) => { localStorage.setItem('nbo.hunters', JSON.stringify({ room: 'testroom', joined: true })); localStorage.setItem('nbo.roomkey', 'secret-key-1'); localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'r', id: 90000001, name: 'Test Pilot', cid })); }, CFG.clientId);
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await until(async () => page.evaluate(() => __nbo.me().state === 'in'));
  await page.click('#tabs [data-tab="hunters"]');
  await until(async () => R.reports.some((r) => r.blue > 0), 15000);
  const rep = R.reports.filter((r) => r.blue > 0).pop();
  check('my report carries my blue-timer end (Jump fatigue permission)', rep && Math.abs(rep.blue - R.fatigue) < 120000, rep && String(rep.blue - R.fatigue));
  await until(async () => R.reports.some((r) => r.jump > 0), 15000);
  { const rj = R.reports.filter((r) => r.jump > 0).pop(); check('0.17.22 ...and EVE\'s last jump time (for the fleet\'s landing times)', rj && Math.abs(rj.jump - (Date.now() - 600000)) < 60000, rj && String(rj.jump)); }
  await page.click('#tabs [data-tab="blops"]'); await page.click('#subtabs [data-sub="ops"]'); await sleep(300);
  let t = await txt(page, '#opReady');
  check('ready check: fleet ready time = the last pilot (minus 10 min), pilots without a timer listed', /Fleet ready at/.test(t) && /Hunter Two/.test(t) && /Trouble Four.*no timer shared/.test(t), t.slice(0, 200));
  const fa = await page.evaluate(() => __nbo.ops.ready().fleetAt);
  check('...fleet ready at = Hunter Two\'s blue end minus 10 minutes', Math.abs(fa - (R.roster.get(2).blue - 600000)) < 2000);
  await page.selectOption('#opReadyMin', '0'); await sleep(100);
  check('...the threshold can be changed (0 = blue gone)', Math.abs((await page.evaluate(() => __nbo.ops.ready().fleetAt)) - R.roster.get(2).blue) < 2000);
  await page.selectOption('#opReadyMin', '10');
  await until(async () => R.alerts.some((a) => a.kind === 'trouble'));
  const ta = R.alerts.find((a) => a.kind === 'trouble');
  check('Discord: the Admin page asks the relay to post "trouble maker in jump range" once', ta && /Trouble Four in .* is in jump range/.test(ta.text) && R.alerts.filter((a) => a.kind === 'trouble').length === 1, JSON.stringify(R.alerts));
  check('...the Discord box shows the webhook as set (never the address)', await page.isVisible('#opDiscord') && /A webhook is set on the relay/.test(await txt(page, '#opDiscordBody')) || (await page.click('#opDiscord summary'), /A webhook is set/.test(await txt(page, '#opDiscordBody'))));
  if (!(await page.evaluate(() => document.getElementById('opDiscord').open))) await page.click('#opDiscord summary');
  await until(async () => page.isVisible('#opHookTest'));
  await page.click('#opHookTest'); await until(async () => R.adminOps.some((o) => o.op === 'testHook')); await sleep(600);
  check('..."Send test message" goes to the relay', R.adminOps.some((o) => o.op === 'testHook'));
  await page.fill('#opHookUrl', 'https://discord.com/api/webhooks/1234567/abcdefghijklmnopqrstuvwx'); await page.click('#opHookSave');
  await until(async () => R.adminOps.some((o) => o.op === 'setHook'));
  await until(async () => (await page.inputValue('#opHookUrl').catch(() => '')) === '');
  check('..."Save" sends the webhook to the relay and clears the box', R.adminOps.some((o) => o.op === 'setHook' && /webhooks/.test(o.url)) && (await page.inputValue('#opHookUrl')) === '');
  await page.evaluate((i) => __nbo.target.set(i), S.findIndex((s) => s[0] === FAR[0])); await sleep(300);
  await page.click('#opSet'); await until(async () => R.ops.length > 0);
  const op = R.ops[0];
  check('shared op: "Share my target and route" sends the target and the planned jump route', op && op.target === FAR[0] && Array.isArray(op.route) && op.route.length >= 2 && op.route[op.route.length - 1] !== undefined, JSON.stringify(op));
  await page.evaluate(() => __nbo.target.clear()); await page.evaluate(() => __nbo.hunters.poll()); await sleep(800);
  t = await txt(page, '#opShared');
  check('...the room sees it: target, route and who set it', new RegExp('Target ' + FAR[1]).test(t) && /by Test Pilot/.test(t), t.slice(0, 160));
  check('...it is drawn on the map (mint dashed route + OP mark)', (await dashes(page)) > 0);
  await page.click('#subtabs [data-sub="route"]'); await sleep(100);
  check('...the Route tab shows it with "Use as my target"', await page.isVisible('#opRouteNote') && /Shared op: /.test(await txt(page, '#opRouteNote')));
  await page.click('#opUseRoute'); await sleep(300);
  check('..."Use as my target" sets it as my target', await page.evaluate((id) => __nbo.target.TG.t >= 0 && __nbo.name(__nbo.target.TG.t) === id, FAR[1]));
  await page.click('#subtabs [data-sub="ops"]'); await page.click('#opClear'); await sleep(500);
  check('...an FC/Admin can clear it', R.ops.some((o) => o.clear === true) && /No shared op/.test(await txt(page, '#opShared')));
  R.roster.get(2).blue = Date.now() - 60000; await page.evaluate(() => __nbo.timers.setEnds(0, 0)); await page.evaluate(() => __nbo.hunters.poll());
  await until(async () => R.alerts.some((a) => a.kind === 'ready'));
  check('when every shared timer is under the threshold: "Fleet ready" alert, once', R.alerts.filter((a) => a.kind === 'ready').length === 1 && /Fleet ready: 2 pilots/.test(R.alerts.find((a) => a.kind === 'ready').text), JSON.stringify(R.alerts.filter((a) => a.kind === 'ready')));
  check('...and the panel says so', /Fleet ready now/.test(await txt(page, '#opReady')));

  console.log('Watchlist');
  await page.click('#opWatchBox summary'); await page.selectOption('#opWKind', 'alliance'); await page.fill('#opWName', 'Fraternity.'); await page.click('#opWAdd');
  await until(async () => /Fraternity\./.test(await txt(page, '#opWatch')));
  check('add an alliance by name', /Alliance Fraternity\./.test(await txt(page, '#opWatch')));
  await until(async () => /Watchlist: Fraternity\./.test(await txt(page, '#opWatchHits')), 12000);
  check('a kill with them 1 jump away raises one alert', new RegExp('Watchlist: Fraternity\\. on a kill in ' + NEAR[1] + ', 1 jump').test(await txt(page, '#opWatchHits')), await txt(page, '#opWatchHits'));
  await page.evaluate(() => __nbo.ops.onKills());
  check('...not twice', (await page.$$('#opWatchHits .kbr')).length === 1);
  check('...the watchlist survives a reload (this browser only)', await page.evaluate(() => JSON.parse(localStorage.getItem('nbo.ops')).watch[0].id === 99003581));

  console.log('Local / d-scan reader');
  await page.click('#opLocalBox summary');
  await page.fill('#opPaste', 'Alpha Pilot\nBravo Pilot\nCharlie Pilot\nNobody Here');
  await page.click('#opRead'); await until(async () => /pilots in/.test(await txt(page, '#opLocal')));
  t = await txt(page, '#opLocal');
  check('Local: names grouped by alliance, blues marked, missing names counted', /3 pilots in 2 groups/.test(t) && /1 names not found/.test(t) && /Fraternity\./.test(t) && /Test Alliance/.test(t) && /blue/.test(t), t.slice(0, 220));
  await page.fill('#opPaste', '19720\tRevelation\tRevelation\t-\n22456\tSabre\tSabre\t12 km\n22456\tSabre\tSabre\t14 km\n670\tCapsule\tCapsule\t1 km');
  await page.click('#opRead'); await sleep(200);
  t = await txt(page, '#opLocal');
  check('d-scan: ship classes counted and dangerous hulls called out', /4 ships on d-scan/.test(t) && /Watch out: .*Revelation/.test(t) && /Sabre/.test(t), t.slice(0, 200));

  console.log('After-action summary');
  await page.click('#opAarBox summary'); await page.selectOption('#opAarArea', 'near'); await page.fill('#opAarSys', O[1]); await page.fill('#opAarN', '2'); await page.dispatchEvent('#opAarN', 'change');
  await page.fill('#opAarFrom', new Date(Date.now() - 2 * 3600000).toISOString().slice(0, 16).replace('T', ' ')); await page.click('#opAarGo');
  await until(async () => !(await page.isHidden('#opAarOut')));
  const aar = await page.inputValue('#opAarText');
  check('kills in the window and area from our server (one outside the area left out)', /Kills in area: 3/.test(aar) && R.aarUrl && /from=\d+&to=\d+/.test(R.aarUrl), aar);
  check('won / lost counted for my alliance and corp; efficiency; copy-out text', /Won: 1 \(100/.test(aar) && /Lost: 1 \(50/.test(aar) && /Efficiency: 67%/.test(aar), aar);
  await page.click('#opAarCopy');
  check('no page errors so far', !realErrors(c.log).length, realErrors(c.log).join(' | '));
  await page.click('#opAarBox summary'); await page.click('#opLocalBox summary');
  await page.evaluate(() => { document.querySelector('[data-page="ops"]').scrollTop = 0; });
  await page.screenshot({ path: path.join(SHOTS, 'ops-laptop.jpg'), type: 'jpeg', quality: 80 });
  await c.ctx.close();

  console.log('Our fights and battle reports (v0.17.1)');
  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }); page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await page.click('#subtabs [data-sub="ops"]'); await page.click('#brBox summary');
  await until(async () => (await page.$$('#brList .brf')).length > 0);
  t = await txt(page, '#brList');
  check('"Our fights" fills itself from the server: 4 kills in 2 nearby systems within 9 minutes are one fight', (await page.$$('#brList .brf')).length === 1 && /4 kills · won 2 \/ lost 2/.test(t) && new RegExp(O[1] + ' \\+1').test(t), t);
  check('...recorded automatically (status line), no login needed', /5 kills by or against .* recorded automatically/.test(await txt(page, '#brStat')), await txt(page, '#brStat'));
  await page.check('#brSingles'); check('..."Show single kills" adds the lone kill far away', (await page.$$('#brList .brf')).length === 2);
  await page.uncheck('#brSingles');
  await page.click('#brList .brf'); await until(async () => page.isVisible('#brPlay'));
  check('one click: the battle report window opens for that fight only', await page.isVisible('#win-br') && /4 kills/.test(await txt(page, '#brBody')) && R.fullUrl && /from=\d+&to=\d+/.test(R.fullUrl));
  const B = await page.evaluate(() => { const b = __nbo.br.BR.cur; const g = (x) => [...b.side].filter(([, s]) => s === x).map(([k]) => k).sort(); return { A: g('A'), B: g('B'), C: g('C'), lostA: b.S.A.lost, lostB: b.S.B.lost, iskA: b.S.A.iskLost, effA: b.S.A.eff, pA: b.S.A.pilots.size, pB: b.S.B.pilots.size }; });
  check('sides from who shot whom: us + the alliance that helped us; the enemy + their helper', JSON.stringify(B.A) === JSON.stringify([FRIEND, OWN_ALLI].sort()) && JSON.stringify(B.B) === JSON.stringify([FRAT, OTHER].sort()) && B.C.length === 0, JSON.stringify(B));
  check('ships and ISK lost per side, efficiency, pilots seen', B.lostA === 2 && B.lostB === 2 && B.iskA === 305e6 && B.effA === Math.round(100 * 140 / 445) && B.pA === 4 && B.pB === 4, JSON.stringify(B));
  await until(async () => /\?r=/.test(await page.inputValue('#brText')));
  const brt = await page.inputValue('#brText');
  check('copy-out text and a share link', /NØRTH-BLACK-OPS battle report/.test(brt) && /Us: 4 pilots seen, lost 2 ships/.test(brt) && /report\.html\?r=\w{10}$/.test(brt.trim()) && !/br=\d/.test(brt), brt);
  await page.click('[data-speed="60"]'); await page.click('#brPlay');
  const s0 = await page.evaluate(() => __nbo.br.BR.rp.cur); await sleep(2500);
  const rp = await page.evaluate(() => ({ cur: __nbo.br.BR.rp.cur, playing: __nbo.br.BR.rp.playing, anim: __nbo.br.anim() }));
  check('replay at 60×: the clock runs (about a minute of fight per second) and the map animates', rp.cur - s0 > 100 && rp.anim, JSON.stringify(rp));
  check('...running ISK bars for each side', /Us lost/.test(await txt(page, '#brLive')) && /Enemy lost/.test(await txt(page, '#brLive')));
  await page.click('#brPlay'); await page.$eval('#brSlider', (s) => { s.value = s.max; s.dispatchEvent(new Event('input')); });
  check('...pause and the time slider (end = all 4 kills counted)', /Us lost 2/.test(await txt(page, '#brLive')) && /Enemy lost 2/.test(await txt(page, '#brLive')));
  await page.screenshot({ path: path.join(SHOTS, 'battle-report.jpg'), type: 'jpeg', quality: 80 });
  const link = /(\?r=\w{10})/.exec(brt)[1];
  const c2 = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }); const p2 = c2.page;
  await p2.goto(url + '?map=1&' + link.slice(1), { waitUntil: 'load' }); await p2.waitForFunction(() => window.__nbo);
  await until(async () => p2.isVisible('#brPlay'));
  check('the share link opens the same battle report', /4 kills/.test(await p2.textContent('#brBody')));
  check('no page errors (battle reports)', !realErrors(c.log).length && !realErrors(c2.log).length, realErrors(c.log).concat(realErrors(c2.log)).join(' | '));
  await c2.ctx.close(); await c.ctx.close();

  console.log('Alliance bridges and structures on the server (v0.17.2)');
  const SID = (n) => S.find((s) => s[1] === n)[0], IDX = (n) => S.findIndex((s) => s[1] === n);
  const loginAs = async (pg) => { await pg.evaluate((cid) => localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'r', id: 90000001, name: 'Test Pilot', cid })), CFG.clientId); await pg.reload({ waitUntil: 'load' }); await pg.waitForFunction(() => window.__nbo); await until(async () => pg.evaluate(() => __nbo.me().state === 'in')); };
  R.shared = { admin: false, ansi: '1DQ1-A » T5ZI-S', harb: [[SID('T5ZI-S'), 'K']], at: Date.now(), byName: 'Boss' }; R.sharedPosts = [];
  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }); page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await page.evaluate((id) => localStorage.setItem('nbo.intel', JSON.stringify({ harb: [[id, 'F']] })), SID('HED-GP')); await loginAs(page);
  await until(async () => page.evaluate(() => __nbo.shared.SH.loaded));
  await page.click('#subtabs [data-sub="intel"]'); await sleep(200);
  t = await txt(page, '#inHarbs');
  check('a pilot on a new browser sees the alliance structures (and keeps their own)', /Keepstar · T5ZI-S \(alliance\)/.test(t) && /Fortizar · HED-GP/.test(t), t);
  check('...and the alliance bridges are used for routes', await page.evaluate((a) => __nbo.gates.ansiOk && __nbo.gates.ansiAdj && [...(__nbo.gates.ansiAdj().get(a) || [])].length > 0, IDX('1DQ1-A')).catch(() => false) || /1 bridge/.test(await txt(page, '#shAnsiNote')));
  check('...the note says they are saved on our server and set by the Admin', /Corp list \(saved on our server\): 1 bridge, 1 structure.*by Boss.*Set by the Admin/.test(await txt(page, '#shHarbNote')), await txt(page, '#shHarbNote'));
  await sleep(2000); check('...a pilot who is not the Admin never changes the alliance list', R.sharedPosts.length === 0);
  await c.ctx.close();
  R.shared = { admin: true, ansi: '1DQ1-A » T5ZI-S', harb: [[SID('T5ZI-S'), 'K']], at: Date.now(), byName: 'Test Pilot' }; R.sharedPosts = [];
  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }); page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await page.evaluate((id) => localStorage.setItem('nbo.intel', JSON.stringify({ harb: [[id, 'F']] })), SID('HED-GP')); await loginAs(page);
  await until(async () => R.sharedPosts.length > 0);
  const p1 = R.sharedPosts[0] || { harb: [] };
  check('the Admin: structures only on their browser are saved for everyone (merged, not lost)', p1.harb.some((h) => h[0] === SID('HED-GP') && h[1] === 'F') && p1.harb.some((h) => h[0] === SID('T5ZI-S')) && /1DQ1-A » T5ZI-S/.test(p1.ansi), JSON.stringify(p1));
  await page.click('#subtabs [data-sub="intel"]'); await sleep(200);
  const xs = await page.$$('#inHarbs .il'); for (const d of xs) if (/HED-GP/.test(await d.textContent())) await (await d.$('.ilx')).click();
  await until(async () => R.sharedPosts.length > 1);
  check('...removing one removes it for everyone', R.sharedPosts.length > 1 && !R.sharedPosts[R.sharedPosts.length - 1].harb.some((h) => h[0] === SID('HED-GP')));
  await page.evaluate(() => __nbo.gates.setAnsi('1DQ1-A » T5ZI-S\nT5ZI-S » 4-07MU'));
  await until(async () => /4-07MU/.test((R.sharedPosts[R.sharedPosts.length - 1] || {}).ansi || ''));
  check('...new bridges (typed or imported from EVE) are saved for everyone', /T5ZI-S » 4-07MU/.test(R.sharedPosts[R.sharedPosts.length - 1].ansi));
  console.log('Links window and footer (v0.17.2)');
  await page.click('[data-tool="links"] .tb'); await page.click('#lkBr');
  await until(async () => page.isVisible('#brPlay'));
  check('Links › "Latest battle report" opens the newest fight', /4 kills/.test(await txt(page, '#brBody')));
  await page.click('#lkFights'); await sleep(300);
  check('Links › "Our fights" opens the list in Ops', await page.isVisible('#brList') && (await page.$$('#brList .brf')).length === 1);
  check('footer: Fenris Creations (formerly CCP Games), no system/gate/region count', /Not affiliated with Fenris Creations \(formerly CCP Games\)/.test(await txt(page, '#foot')) && !/systems|gates|regions/.test(await txt(page, '#foot')));
  check('no page errors (alliance list)', !realErrors(c.log).length, realErrors(c.log).join(' | '));
  await c.ctx.close();
  R.shared = null;

  console.log('Phone width and the phone app (offline map)');
  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle, sw: true, viewport: { width: 390, height: 780 }, mobile: true, touch: true }); page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  const mf = await page.evaluate(async () => { const r = await fetch('manifest.webmanifest'); return r.json(); });
  check('manifest: name, standalone, 192 and 512 icons (one maskable)', mf.name === 'NØRTH-BLACK-OPS' && mf.display === 'standalone' && mf.icons.some((i) => i.sizes === '192x192') && mf.icons.some((i) => i.purpose === 'maskable'));
  const reg = await page.evaluate(async () => { const r = await Promise.race([navigator.serviceWorker.ready, new Promise((res) => setTimeout(() => res(null), 8000))]); return !!(r && r.active); });
  check('the service worker installs', reg);
  await until(async () => page.evaluate(async () => { const k = await caches.keys(); return k.some((x) => /^nbo-0\.17\.\d+$/.test(x)) && !!(await caches.match('./')); }));
  check('...and keeps this version of the page for offline use', await page.evaluate(async () => !!(await caches.match('./'))));
  await c.ctx.setOffline(true); await page.reload({ waitUntil: 'load' }).catch(() => {});
  const off = await until(async () => page.evaluate(() => !!(window.__nbo && __nbo.N > 5000)).catch(() => false));
  check('offline: the map still opens (whole universe)', off);
  await c.ctx.setOffline(false);
  await page.click('#subtabs [data-sub="ops"]').catch(() => {}); await sleep(200);
  const wide = await page.evaluate(() => { const p = document.querySelector('[data-page="ops"]'); return p.scrollWidth - p.clientWidth; });
  check('Ops fits a phone screen', wide <= 1, String(wide));
  check('phone app section explains how to install', /Add to Home Screen/.test(await txt(page, '#opApp')));
  await page.screenshot({ path: path.join(SHOTS, 'ops-phone.jpg'), type: 'jpeg', quality: 80 });
  check('no page errors', !realErrors(c.log).length, realErrors(c.log).join(' | '));
  await c.ctx.close();
  await browser.close(); srv.close();
  summary();
})().catch((e) => { console.error(e); process.exit(1); });
