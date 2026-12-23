/* M12 test: HUNTERS tab. The relay is mocked here by a tiny in-test room that follows the relay's rules (the real relay has its own
   test: relay/test_relay.mjs). EVE login and ESI are mocked. */
const { chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const UNI = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'universe.json'), 'utf8'));
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
const SHOTS = path.join(ROOT, 'dist', 'shots12'); fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(100); } return false; };
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (scp, id = 90000001, name = 'Test Pilot') => b64({ alg: 'RS256' }) + '.' + b64({ scp: ['esi-location.read_location.v1'].concat(scp || []), sub: 'CHARACTER:EVE:' + id, name, aud: [CFG.clientId, 'EVE Online'], iss: 'https://login.eveonline.com', exp: Math.floor(Date.now() / 1000) + 1200 }) + '.sig';
const S = UNI.systems, G = UNI.gates;
const nb = (i) => G.filter((g) => g[0] === i || g[1] === i).map((g) => (g[0] === i ? g[1] : g[0]));
const hops = (a) => { const h = new Map([[a, 0]]), q = [a]; while (q.length) { const u = q.shift(); for (const v of nb(u)) if (!h.has(v)) { h.set(v, h.get(u) + 1); q.push(v); } } return h; };
const Oi = S.findIndex((s, i) => s[3] < 0 && nb(i).length >= 2), O = S[Oi], H0 = hops(Oi);
const at = (n) => S[[...H0.entries()].find(([i, d]) => d === n && S[i][3] < 0.45)[0]];
const TM = at(2), HA = at(1), HB = at(5), HC = at(8);
/* the fake room */
const R = { altReports: [], altLeaves: 0, exists: true, admitted: true, admin: true, roster: new Map(), reports: [], leaves: 0, adminOps: [], scopes: [], name: 'Test Pilot' };
R.roster.set(2, { id: 2, name: 'Hunter Two', role: 'hunter', sys: HB[0], at: Date.now() });
R.roster.set(3, { id: 3, name: 'Hunter Three', role: 'hunter', sys: HC[0], at: Date.now() - 120000 });
R.roster.set(4, { id: 4, name: 'Trouble Four', role: 'trouble', sys: TM[0], at: Date.now() });
const calls = [];
const handle = async (route, rq) => {
  const u = rq.url(), f = (b, s = 200) => route.fulfill({ status: s, headers: J, body: typeof b === 'string' ? b : JSON.stringify(b) });
  if (/workers\.dev/.test(u)) calls.push(rq.method() + ' ' + u.replace(/^https:\/\/[^/]+/, ''));
  const m = /north-black-ops-relay\.northblackops\.workers\.dev\/r\/([^/]+)\/(\w+)/.exec(u);
  if (m) {
    const auth = rq.headers()['authorization'] || '', key = rq.headers()['x-room-key'] || '';
    if (!auth.startsWith('Bearer ') || key !== 'secret-key-1' || !R.exists || !R.admitted) { await f({ error: 'not_found' }, 404); return true; }
    const body = rq.postData() ? JSON.parse(rq.postData()) : {};
    const sub = JSON.parse(Buffer.from(auth.slice(7).split('.')[1], 'base64url').toString()).sub;
    if (/90000002/.test(sub)) { if (m[2] === 'report') R.altReports.push(body); if (m[2] === 'sync' && body.report) R.altReports.push(body.report); if (m[2] === 'leave') R.altLeaves++; await f({ ok: true }); return true; }
    if (m[2] === 'report') { R.reports.push(body); R.roster.set(1, { id: 1, name: 'Test Pilot', role: body.role, sys: body.system, at: Date.now(), ship: body.ship }); await f({ ok: true }); return true; }
    if (m[2] === 'leave') { R.leaves++; R.roster.delete(1); await f({ ok: true }); return true; }
    if (m[2] === 'admin' && rq.method() === 'GET') { await f({ ok: true, rules: [{ id: 1, kind: 'corp', value: 98335809, name: 'The Northerners', on: true }], admins: [{ id: 1, name: 'Test Pilot' }], fcs: [], members: [{ id: 1, name: 'Test Pilot' }, { id: 2, name: 'Hunter Two' }], settings: { fcSeeAll: true, matrix: { hunter: { hunters: true, trouble: true }, trouble: { hunters: true, trouble: false } } }, audit: [{ at: Date.now(), by: 1, byName: 'Test Pilot', what: 'created the room' }] }); return true; }
    if (m[2] === 'admin') { R.adminOps.push(body); await f({ ok: true }); return true; }
    if (m[2] === 'sync' && body.report) { R.reports.push(body.report); R.roster.set(1, { id: 1, name: 'Test Pilot', role: body.report.role, sys: body.report.system, at: Date.now(), ship: body.report.ship }); }
    if (m[2] === 'roster' || m[2] === 'sync') {
      const now = Date.now(), list = [...R.roster.values()].map((e) => ({ ...e, stale: now - e.at > 75000, me: e.id === 1 })); R.syncs = (R.syncs || 0) + 1;
      await f({ ok: true, now, me: { id: 1, name: 'Test Pilot', admin: R.admin, fc: false, sharing: R.roster.has(1), role: 'hunter', view: { hunters: true, trouble: 'all', all: true } }, whoSees: { count: 3, kinds: ['Hunter', 'Admin'], fcView: true }, roster: list }); return true;
    }
    await f({ error: 'not_found' }, 404); return true;
  }
  if (/login\.eveonline\.com\/v2\/oauth\/token/.test(u) && /refresh_token=r2/.test(rq.postData() || '')) { await f({ access_token: jwt([], 90000002, 'Alt Pilot'), refresh_token: 'r2', expires_in: 1199 }); return true; }
  if (/characters\/90000002\/location/.test(u)) { await sleep(1500); /* slow EVE answer: the list must still update at once */ await f({ solar_system_id: TM[0] }); return true; }
  if (/login\.eveonline\.com\/v2\/oauth\/token/.test(u)) { await f({ access_token: jwt(R.scopes, 90000001, R.name), refresh_token: 'r', expires_in: 1199 }); return true; }
  if (/characters\/90000001\/location/.test(u)) { await f({ solar_system_id: O[0] }); return true; }
  if (/characters\/90000001\/ship/.test(u)) { await f({ ship_type_id: 22430, ship_name: 'x' }); return true; }
  if (/ui\/autopilot\/waypoint/.test(u)) { calls.push('WAYPOINT ' + u); await route.fulfill({ status: 204, headers: J, body: '' }); return true; }
  if (/universe\/ids/.test(u)) { await f({ alliances: [{ id: 99003581, name: 'Fraternity.' }] }); return true; }
  if (/universe\/names/.test(u)) { await f([]); return true; }
  if (/images\.evetech\.net\/characters/.test(u)) { await route.fulfill({ status: 200, headers: { 'content-type': 'image/png' }, body: fs.readFileSync(path.join(__dirname, 'mock_logo.png')) }); return true; }
  return false;
};
const txt = (page) => page.textContent('#huBody');
const login = async (page, url) => {
  await page.evaluate((a) => localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'r', id: 90000001, name: a.n, cid: a.cid })), { cid: CFG.clientId, n: R.name });
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await until(async () => page.evaluate(() => __nbo.me().state === 'in' && __nbo.me().sys !== null));
};

(async () => {
  const { srv, url } = await serve();
  const browser = await chromium.launch();
  let c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }), page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(300);
  console.log('Private by default');
  await page.click('#tabs [data-tab="hunters"]'); await sleep(300);
  check('not logged in: nothing about pilots, asks to log in', /HUNTERS is private\. Log in with EVE first/.test(await txt(page)) && !/Hunter Two|Trouble Four/.test(await txt(page)));
  check('nothing is sent to the relay without a login', calls.length === 0, calls.join(' | '));
  check('the share chip is hidden outside a room', await page.isHidden('#shareChip'));
  check('Demo mode is not offered to a logged-out visitor (0.17.50: Admin only)', !(await page.$('#huDemo')));

  console.log('Demo mode (no server, no login)');
  R.name = 'pritch1'; await login(page, url); await page.click('#tabs [data-tab="hunters"]'); await sleep(200); /* 0.17.50: the Admin login comes first */
  await page.evaluate((o) => __nbo.applyRange(__nbo.idx(o), 0, 5), O[1]);
  const adminCalls = calls.length;
  await page.check('#huDemo'); await sleep(500);
  let t = await txt(page);
  check('demo shows simulated hunters and trouble makers, clearly labelled', /DEMO: these pilots are not real/.test(t) && /Demo Hunter Alpha/.test(t) && /Demo Trouble One/.test(t));
  check('demo works with no server (nothing sent to the relay)', calls.length === adminCalls);
  const dl = await page.evaluate(() => __nbo.hunters.lines());
  check('a link line runs from each located hunter to the focused trouble maker', dl.length >= 3 && dl.every((l) => l.to === dl[0].to), JSON.stringify(dl.slice(0, 2)));
  check('demo hunter rows show gate jumps + ly to the trouble maker', /\d+ jumps? · \d+\.\d ly/.test(t));
  check('a pilot who stopped reporting is greyed as "not reporting"', /not reporting/.test(t) && (await page.$$('#huBody .hur.stale')).length >= 1);
  check('no moving parts on the map (calm: no animation loop)', !(await page.evaluate(() => __nbo.hunters.anim())));
  await page.evaluate(() => clearTimeout(__nbo.hunters.HU.demoT)); await sleep(4000); /* let the 'show me' pulse end; pause the demo movement */
  const f1 = await page.evaluate(() => document.getElementById('cFx').toDataURL()); await sleep(300); const f2 = await page.evaluate(() => document.getElementById('cFx').toDataURL());
  check('the FX layer stays still between frames', f1 === f2);
  check('pilots are shown as small portraits (letter when there is no picture)', (await page.$$('#huPins .hpin')).length >= 5 && await page.isVisible('#huPins'));
  await page.evaluate(() => __nbo.target.fit && 0);
  await page.screenshot({ path: path.join(SHOTS, 'm12-demo.jpg'), type: 'jpeg', quality: 80 });
  check('the share chip shows on the tools bar in demo', await page.isVisible('#shareChip') && /DEMO · SHARING ON/.test(await page.textContent('#shareChip')));
  await page.uncheck('#huDemo'); await sleep(200);
  check('demo off: the simulated pilots are gone', !/Demo Hunter/.test(await txt(page)) && (await page.evaluate(() => __nbo.hunters.lines())).length === 0);

  console.log('Join a room (logged in)');
  R.name = 'Test Pilot'; await page.evaluate(() => localStorage.setItem('nbo.hunters', JSON.stringify({ demo: true }))); /* a stored demo must not survive for a non-Admin */
  await login(page, url); await page.click('#tabs [data-tab="hunters"]'); await sleep(1500);
  check('a stored Demo mode is switched off for a pilot who is not an Admin, and the box is gone', !(await page.$('#huDemo')) && !/Demo Hunter/.test(await txt(page)));
  await page.evaluate(() => localStorage.removeItem('nbo.hunters')); await login(page, url);
  await page.click('#tabs [data-tab="hunters"]'); await sleep(200);
  check('logged in, no room yet: asks for room name and key', /Type your room name and key/.test(await txt(page)) && await page.isVisible('#huRoom'));
  await page.fill('#huRoom', 'northerners'); await page.fill('#huKey', 'wrong-key-1'); await page.click('#huJoin');
  await until(async () => /Not admitted/.test(await txt(page)));
  check('wrong key: not admitted, and the message does not say why (no leak)', /Not admitted\. Either the room name or key is wrong/.test(await txt(page)) && !/Trouble Four/.test(await txt(page)));
  await page.fill('#huKey', 'secret-key-1'); await page.click('#huJoin');
  await until(async () => R.reports.length > 0 && /Trouble Four/.test(await txt(page)));
  check('sharing is ON by default after admission: a report is sent at once as HUNTER', R.reports.length >= 1 && R.reports[0].role === 'hunter' && R.reports[0].system === O[0], JSON.stringify(R.reports[0]));
  { await sleep(300); const s0 = R.syncs; await page.evaluate(() => { const h = __nbo.hunters; h.poll(); h.poll(); h.poll(); h.poll(); }); await sleep(1200);
    check('v0.15.2: four quick poll calls make at most two syncs (no second polling loop)', R.syncs - s0 <= 2, String(R.syncs - s0)); }
  check('one request reports and reads the roster (sync)', calls.some((x) => /POST \/r\/northerners\/sync/.test(x)) && !calls.some((x) => /\/r\/northerners\/(report|roster)/.test(x)));
  const s0 = R.syncs; await sleep(10500);
  check('about one request every 10 s while visible', R.syncs - s0 >= 1 && R.syncs - s0 <= 2, String(R.syncs - s0));
  t = await txt(page);
  check('"Who can see me" is shown', /Who can see me now: 3 pilots \(Hunter, Admin\)/.test(t), t.slice(0, 220));
  const HT = hops(S.indexOf(TM)), jB = HT.get(S.indexOf(HB)), jC = HT.get(S.indexOf(HC));
  check('hunter rows: gate jumps + ly to the trouble maker', /Hunter Two/.test(t) && t.includes(jB + ' jumps · ') && t.includes(jC + ' jumps · '), t);
  check('trouble maker row says whether it is in my jump range', new RegExp(TM[1] + ' · (IN your jump range|out of your range|high-sec)').test(t));
  const ln = await page.evaluate(() => __nbo.hunters.lines());
  check('link lines follow the real gate path (jumps = gate path length)', ln.some((l) => l.jumps === jB) && ln.some((l) => l.jumps === jC) && ln.every((l) => l.to === TM[1]), JSON.stringify(ln));
  const cols = await page.evaluate(() => [1, 3, 4, 6, 7].map((j) => j));
  /* v0.16.3: the Links switch hides the lines only; the Layers switch hides the pilots */
  const pinsOn = async () => page.evaluate(() => !document.getElementById('huPins').hidden && [...document.querySelectorAll('#huPins .hpin')].some((p) => !p.hidden));
  const d0 = await page.evaluate(() => __nbo.hunters.dashes());
  await page.click('[data-tool="links"] .tb'); await page.uncheck('#win-links [data-layer="huLines"]'); await sleep(200);
  const d1 = await page.evaluate(() => __nbo.hunters.dashes());
  check('Links: switching off the lines hides the lines but keeps the pilot portraits', d0 >= 3 && d1 === 0 && await pinsOn(), d0 + ' -> ' + d1);
  await page.check('#win-links [data-layer="huLines"]'); await sleep(200);
  check('...and switching them on draws them again', (await page.evaluate(() => __nbo.hunters.dashes())) === d0);
  await page.click('[data-tool="layers"] .tb'); await page.uncheck('#win-layers [data-layer="hunters"]'); await sleep(200);
  check('Layers: "Hunters and trouble makers" off hides the portraits and the lines', !(await pinsOn()) && (await page.evaluate(() => __nbo.hunters.dashes())) === 0);
  await page.check('#win-layers [data-layer="hunters"]'); await sleep(200);
  for (const w of ['links', 'layers']) if (await page.isVisible('#win-' + w)) await page.click('#win-' + w + ' .wx');
  check('stale hunter (over 75 s without a report) is greyed', (await page.$$('#huBody .hur.stale')).length === 1);
  check('alert: a trouble maker within 5 jumps is announced once', /Trouble maker Trouble Four in/.test(t));
  await page.waitForTimeout(10600);
  check('...and not repeated on the next roster poll', ((await txt(page)).match(/Trouble maker Trouble Four in/g) || []).length === 1);
  check('the share chip shows SHARING ON', /^SHARING ON$/.test(await page.textContent('#shareChip')));
  check('hunter rows say IN or OUT of jump range', /(IN jump range|OUT of jump range|high-sec: cannot jump in)/.test(await txt(page)));
  const stg = await page.evaluate((h) => { const n = __nbo, U = JSON.parse(document.getElementById('nbo-data').textContent).systems, from = n.idx(h);
    let mid = -1; for (let i = 0; i < n.N; i++) if (U[i][3] < 0.45 && i !== from && n.target.tdist(from, i) <= 7.5 && n.target.tdist(from, i) > 2) { mid = i; break; }
    n.intel.IN.cfg.harb.push({ i: mid, kind: 'F' }); n.hunters.poll(); return n.name(mid); }, HC[1]);
  await until(async () => /stage at /.test(await txt(page)));
  check('out of range: a staging Fortizar or NPC station in range is suggested', /OUT of jump range \(\d+\.\d ly\) → stage at .+ \((Fortizar|NPC station), \d+\.\d ly\), then \d+\.\d ly/.test(await txt(page)), stg);
  await page.click('#huBody [data-route="4"]'); await sleep(300);
  check('"Route" opens the jump route to the trouble maker', await page.evaluate((tm) => __nbo.target.TG.t === __nbo.idx(tm), TM[1]) && await page.isVisible('#tgtOut'));
  await page.click('#tabs [data-tab="hunters"]');
  check('waypoint buttons only with the waypoint permission', !(await page.$('#huBody >> text=Waypoint')));

  console.log('OFF works at once and is remembered');
  const before = R.reports.length;
  await page.click('#huShare');
  await until(async () => R.leaves > 0);
  check('switching OFF tells the relay to delete me at once', R.leaves === 1 && !R.roster.has(1));
  await sleep(6500);
  check('no more reports while OFF', R.reports.length === before, (R.reports.length - before) + ' extra');
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await until(async () => page.evaluate(() => __nbo.hunters.HU.st === 'in'), 9000);
  await page.click('#tabs [data-tab="hunters"]');
  await sleep(800);
  check('OFF survives a reload (no report after re-join)', R.reports.length === before && /Share my location: OFF/.test(await txt(page)));
  await page.click('#huShare'); await until(async () => R.reports.length > before);
  check('ON again: reporting resumes', R.reports.length > before);
  await page.click('#huBody [data-role="trouble"]'); await until(async () => R.reports.at(-1).role === 'trouble');
  check('role TROUBLE MAKER is sent and remembered', R.reports.at(-1).role === 'trouble' && await page.evaluate(() => JSON.parse(localStorage.getItem('nbo.hunters')).role === 'trouble'));
  await page.click('#huBody [data-role="hunter"]');

  console.log('Hidden, extra characters');
  let n0 = R.reports.length;
  await page.click('#huHide'); await until(async () => R.reports.length > n0 && R.reports.at(-1).hidden === true);
  check('HIDDEN: still reporting, flagged hidden', R.reports.at(-1).hidden === true);
  check('HIDDEN: the pilot is told nobody sees them and Admins can override', /HIDDEN: your location still goes to the room/.test(await txt(page)) && /SHARING HIDDEN/.test(await page.textContent('#shareChip')));
  await page.click('#huHide'); await until(async () => R.reports.at(-1).hidden === false);
  check('stop hiding: back to ON', R.reports.at(-1).hidden === false);
  await page.evaluate((cid) => localStorage.setItem('nbo.alts', JSON.stringify([{ id: 90000002, name: 'Alt Pilot', rt: 'r2', cid, share: 'on', role: 'hunter' }])), CFG.clientId);
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await until(async () => page.evaluate(() => __nbo.hunters.HU.st === 'in'), 9000); await page.click('#tabs [data-tab="hunters"]');
  await until(async () => R.altReports.length > 0);
  check('an extra character on this browser reports as its own pilot, ON by default', R.altReports.length > 0 && R.altReports[0].system === TM[0] && R.altReports[0].hidden === false, JSON.stringify(R.altReports[0]));
  await until(async () => /Alt Pilot · [A-Za-z0-9-]+ ·/.test(await page.evaluate(() => document.getElementById('acctAlts').textContent)), 6000);
  const alts = await page.evaluate(() => document.getElementById('acctAlts').textContent);
  check('"My characters" (now in the EVE login box) lists it with its own system', /My characters on this browser \(2\)/.test(alts) && alts.includes('Alt Pilot') && /Alt Pilot · [A-Za-z0-9-]+ ·/.test(alts) && !/My characters/.test(await txt(page)), alts.slice(0, 160));
  await page.click('#acctBtn'); await sleep(200);
  check('"+ Add character" is offered in the EVE login box, not in HUNTERS', await page.isVisible('#huAddAlt') && !(await page.$('#huBody #huAddAlt')));
  await page.click('[data-alt-share="90000002:off"]'); await until(async () => R.altLeaves > 0);
  check('switching the extra character OFF removes it at once', R.altLeaves === 1);
  await page.click('#acctBtn'); await sleep(150); /* close the login box again */
  const na = R.altReports.length; await sleep(6500);
  check('...and it stops reporting', R.altReports.length === na);

  console.log('Log out and Leave the room (v0.16.2)');
  await page.click('#acctBtn'); await sleep(150);
  await page.click('[data-alt-share="90000002:on"]'); await until(async () => R.altReports.length > na);
  await page.click('#acctBtn'); await sleep(150);
  await until(async () => R.roster.has(1)); const lv0 = R.leaves, al0 = R.altLeaves;
  await page.click('#acctBtn'); await page.click('#logoutBtn');
  await until(async () => R.leaves > lv0 && R.altLeaves > al0);
  check('Log out takes me AND my extra characters out of the room at once', R.leaves === lv0 + 1 && R.altLeaves === al0 + 1 && !R.roster.has(1), (R.leaves - lv0) + ' / ' + (R.altLeaves - al0));
  const nr = R.reports.length, nar = R.altReports.length; await sleep(22000);
  check('...and nothing more is reported while logged out', R.reports.length === nr && R.altReports.length === nar, (R.reports.length - nr) + ' / ' + (R.altReports.length - nar));
  check('...the extra character is still on this browser', await page.evaluate(() => JSON.parse(localStorage.getItem('nbo.alts')).length === 1));
  await login(page, url); await page.click('#tabs [data-tab="hunters"]');
  await until(async () => R.roster.has(1) && R.altReports.length > nar, 12000);
  check('logging in again rejoins the room with sharing as it was', R.roster.has(1) && R.altReports.length > nar && /Share my location: ON/.test(await txt(page)));
  const lv1 = R.leaves, al1 = R.altLeaves;
  await page.click('#huLeave');
  await until(async () => R.leaves > lv1 && R.altLeaves > al1);
  check('"Leave the room on this browser" removes me and my extra characters (key still sent)', R.leaves === lv1 + 1 && R.altLeaves === al1 + 1 && !R.roster.has(1));
  const nr2 = R.reports.length, nar2 = R.altReports.length; await sleep(12000);
  check('...nothing more is sent, the key is forgotten and the room box is shown', R.reports.length === nr2 && R.altReports.length === nar2 && await page.evaluate(() => localStorage.getItem('nbo.roomkey') === null) && await page.isVisible('#huRoom'));
  await page.fill('#huKey', 'secret-key-1'); await page.click('#huJoin'); await until(async () => page.evaluate(() => __nbo.hunters.HU.st === 'in'));
  check('...after joining again, sharing stays OFF until I switch it on', !R.roster.has(1) && /Share my location: OFF/.test(await txt(page)));
  await page.click('#huShare'); await until(async () => R.roster.has(1));

  console.log('Busy system');
  R.roster.set(6, { id: 6, name: 'Hunter Six', role: 'hunter', sys: TM[0], at: Date.now() }); R.roster.set(7, { id: 7, name: 'Hunter Seven', role: 'hunter', sys: TM[0], at: Date.now() });
  await page.evaluate((tm) => __nbo.target.set && document.querySelector('#huBody') && 0, TM[1]);
  await until(async () => (await page.$$('#huPins .hmore')).length === 1, 14000);
  await page.evaluate((tm) => { const n = __nbo; const i = n.idx(tm); window.__c = n.screen(i); }, TM[1]);
  const busy = await page.evaluate(() => ({ pins: [...document.querySelectorAll('#huPins .hpin')].filter((p) => !p.hidden).length, more: document.querySelector('#huPins .hmore').textContent, title: document.querySelector('#huPins .hmore').title }));
  check('three pilots in one system: two portraits and a "+1" chip listing everyone', busy.more === '+1' && /Trouble Four/.test(busy.title) && /Hunter Six/.test(busy.title) && /Hunter Seven/.test(busy.title), JSON.stringify(busy));
  R.roster.delete(6); R.roster.delete(7);

  console.log('Admin');
  await page.click('#huAdmin summary'); await until(async () => /Allow rules/.test(await txt(page)));
  t = await txt(page);
  check('admin panel: rules, FC, matrix, key, audit (no locations)', /Corporation The Northerners/.test(t) && /Grant FC/.test(t) && /Trouble makers see hunters/.test(t) && /Rotate key/.test(t) && /created the room/.test(t));
  await page.selectOption('#huRolePick', '2'); await page.click('#huFcGrant'); await until(async () => R.adminOps.length >= 1);
  check('Grant FC sends grantFC for the picked pilot', R.adminOps[0].op === 'grantFC' && R.adminOps[0].id === 2, JSON.stringify(R.adminOps[0]));
  await page.click('#huBody >> text=Revoke all FC now'); await until(async () => R.adminOps.length >= 2);
  check('"Revoke all FC now" works', R.adminOps[1].op === 'revokeAllFC');
  await page.uncheck('#huFcAll'); await until(async () => R.adminOps.length >= 3);
  check('"FC/Admin see everything" switch is sent', R.adminOps[2].op === 'setting' && R.adminOps[2].fcSeeAll === false);
  await sleep(800); await page.fill('#huRuleName', 'Fraternity.'); await page.click('#huRuleAdd'); await until(async () => R.adminOps.length >= 4);
  check('an alliance allow rule is added by name (resolved to its ID)', R.adminOps[3].op === 'addRule' && R.adminOps[3].kind === 'alliance' && R.adminOps[3].value === 99003581);
  await sleep(800); await page.check('#huForce'); await until(async () => calls.some((x) => /sync\?role=\w+&force=1/.test(x)));
  check('Admin "see hidden pilots" override asks the relay for hidden pilots', calls.some((x) => /force=1/.test(x)));
  await sleep(800); await page.selectOption('#huRolePick', '2'); await page.click('#huRoleT'); await until(async () => R.adminOps.some((o) => o.op === 'setRole'));
  check('Admin can assign a role', R.adminOps.some((o) => o.op === 'setRole' && o.id === 2 && o.role === 'trouble'));
  await sleep(800); await page.fill('#huNewKey', 'brand-new-key-2'); await page.click('#huBody >> text=Rotate key'); await until(async () => R.adminOps.some((o) => o.op === 'rotateKey') && await page.evaluate(() => localStorage.getItem('nbo.roomkey') === 'brand-new-key-2'));
  check('rotate key sends the new key and keeps it in this browser', R.adminOps.at(-1).op === 'rotateKey' && R.adminOps.at(-1).key === 'brand-new-key-2' && await page.evaluate(() => localStorage.getItem('nbo.roomkey') === 'brand-new-key-2'));
  await page.screenshot({ path: path.join(SHOTS, 'm12-room.jpg'), type: 'jpeg', quality: 80 });
  check('no page errors', realErrors(c.log).length === 0, realErrors(c.log).join(' | '));
  await c.ctx.close();

  console.log('Removed from the room');
  R.admitted = false;
  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }); page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await page.evaluate(() => { localStorage.setItem('nbo.hunters', JSON.stringify({ room: 'northerners', joined: true, share: true })); localStorage.setItem('nbo.roomkey', 'secret-key-1'); });
  await login(page, url); await page.click('#tabs [data-tab="hunters"]');
  await until(async () => /Not admitted/.test(await txt(page)), 20000);
  check('a pilot no longer allowed sees nothing', /Not admitted/.test(await txt(page)) && !/Trouble Four/.test(await txt(page)));
  await c.ctx.close(); R.admitted = true;

  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle, viewport: { width: 390, height: 844 }, mobile: true, touch: true }); page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(300);
  await page.evaluate((o) => __nbo.applyRange(__nbo.idx(o), 0, 5), O[1]);
  R.name = 'pritch1'; await login(page, url); await page.evaluate((o) => __nbo.applyRange(__nbo.idx(o), 0, 5), O[1]);
  await page.click('#tabs [data-tab="hunters"]'); await page.check('#huDemo'); await sleep(600);
  await page.screenshot({ path: path.join(SHOTS, 'm12-phone.jpg'), type: 'jpeg', quality: 80 });
  check('phone width: no sideways scrolling', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  check('no page errors (phone)', realErrors(c.log).length === 0, realErrors(c.log).join(' | '));
  await c.ctx.close();
  const bl = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle, blockStorage: true });
  await bl.page.goto(url, { waitUntil: 'load' }); await bl.page.waitForFunction(() => window.__nbo); await sleep(300);
  await bl.page.click('#tabs [data-tab="hunters"]'); await sleep(400);
  check('works with storage blocked (no login, so no Demo box)', realErrors(bl.log).length === 0 && !(await bl.page.$('#huDemo')), realErrors(bl.log).join(' | '));
  await bl.ctx.close();
  await browser.close(); srv.close();
  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
