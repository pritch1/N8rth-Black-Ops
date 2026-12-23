/* 0.17.6 test: join links, waiting for approval, FLEET role, check-ins.
   The relay is mocked here (its own tests are in relay/test_relay.mjs). */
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
const jwt = () => b64({ alg: 'RS256' }) + '.' + b64({ scp: ['esi-location.read_location.v1'], sub: 'CHARACTER:EVE:90000001', name: 'Test Pilot', aud: [CFG.clientId, 'EVE Online'], iss: 'https://login.eveonline.com', exp: Math.floor(Date.now() / 1000) + 1200 }) + '.sig';
const S = UNI.systems, sysOf = (n) => S.find((s) => s[1] === n);
const O = sysOf('1DQ1-A'), FAR = sysOf('Amamake');
const R = { mode: 'in', lead: true, syncs: [], waits: [], pings: 0, seenReads: 0, admins: [], role: '' };
const now = () => Date.now();
const handle = async (route, rq) => {
  const u = rq.url(), f = (b, s = 200) => route.fulfill({ status: s, headers: J, body: typeof b === 'string' ? b : JSON.stringify(b) });
  if (/north-black-ops-relay\.northblackops\.workers\.dev\/shared/.test(u)) {
    const q = new URL(u).searchParams;
    if (q.get('ping') === '1') { R.pings++; await f({ ok: true }); return true; }
    if (q.get('seen') === '1') { R.seenReads++; await f({ ok: true, now: 2, today: 3, week: 4, pilots: [{ id: 91, name: 'Fresh Pilot', corp: 98000001, alliance: 99001, first: now() - 3600000, last: now() - 60000 }, { id: 92, name: 'Old Pilot', corp: 98000001, alliance: 99001, first: now() - 5 * 86400000, last: now() - 2 * 86400000 }] }); return true; }
    await f({ ok: true, admin: true, ansi: '', harb: [], at: 0, byName: '' }); return true;
  }
  const m = /north-black-ops-relay\.northblackops\.workers\.dev\/r\/([^/]+)\/(\w+)/.exec(u);
  if (m) {
    if ((rq.headers()['x-room-key'] || '') !== 'invite-key-1') { await f({ error: 'not_found' }, 404); return true; }
    const body = rq.postData() ? JSON.parse(rq.postData()) : {};
    if (m[2] === 'leave') { await f({ ok: true }); return true; }
    if (m[2] === 'wait') { R.waits.push(body); R.waiting = []; await f({ ok: true, waiting: [] }); return true; }
    if (m[2] === 'admin') { if (rq.method() === 'POST') R.admins.push(body); await f({ ok: true, rules: [], admins: [], fcs: [], members: [], settings: { fcSeeAll: true, matrix: { hunter: { hunters: false, trouble: true }, trouble: { hunters: false, trouble: false } }, discord: {} }, hook: false, audit: [] }); return true; }
    if (m[2] === 'sync') {
      R.syncs.push({ room: m[1], body }); if (body.report) R.role = body.report.role;
      if (R.mode === 'waiting') { await f({ error: 'waiting' }, 403); return true; }
      if (R.mode === 'turned') { await f({ error: 'denied' }, 403); return true; }
      const roster = [{ id: 1, name: 'Test Pilot', role: R.role || 'hunter', sys: O[0], at: now(), stale: false, me: true }];
      if (R.lead) roster.push({ id: 7, name: 'Line Seven', role: 'fleet', sys: FAR[0], ship: 22430, at: now(), stale: false }, { id: 8, name: 'Line Eight', role: 'fleet', sys: O[0], at: now(), stale: false });
      await f({ ok: true, now: now(), op: null, fleet: null, waiting: R.lead ? (R.waiting || []) : undefined, me: { id: 1, name: 'Test Pilot', admin: R.lead, fc: false, sharing: true, role: R.role || 'fleet', view: { hunters: true, trouble: 'all', all: R.lead } }, whoSees: { count: 0, kinds: [], fcView: true }, roster }); return true;
    }
    await f({ error: 'not_found' }, 404); return true;
  }
  if (/workers\.dev\/api\/v1\//.test(u)) { await f({}, 404); return true; }
  if (/login\.eveonline\.com\/v2\/oauth\/token/.test(u)) { await f({ access_token: jwt(), refresh_token: 'r', expires_in: 1199 }); return true; }
  if (/characters\/90000001\/location/.test(u)) { await f({ solar_system_id: O[0] }); return true; }
  if (/characters\/90000001\/?(\?|$)/.test(u)) { await f({ alliance_id: 99001, corporation_id: 98000001, name: 'Test Pilot' }); return true; }
  if (/universe\/names/.test(u)) { await f([{ id: 98000001, name: 'Test Corp', category: 'corporation' }, { id: 99001, name: 'Test Alliance', category: 'alliance' }, { id: 777, name: 'Outside Corp', category: 'corporation' }]); return true; }
  if (/images\.evetech\.net\/characters/.test(u)) { await route.fulfill({ status: 200, headers: { 'content-type': 'image/png' }, body: fs.readFileSync(path.join(__dirname, 'mock_logo.png')) }); return true; }
  return false;
};
const txt = (page, sel) => page.textContent(sel);
const LINK = '#join=invite-room&k=invite-key-1&role=fleet';

(async () => {
  const { srv, url } = await serve();
  const browser = await chromium.launch();
  let c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }), page = c.page;

  console.log('Join link, not logged in');
  await page.goto(url + LINK, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(300);
  const st = await page.evaluate(() => ({ h: JSON.parse(localStorage.getItem('nbo.hunters') || '{}'), k: localStorage.getItem('nbo.roomkey'), hash: location.hash }));
  check('0.17.74 (S4): a join link joins nothing by itself; it is kept and taken out of the address bar', st.h.room !== 'invite-room' && st.k !== 'invite-key-1' && st.hash === '' && (await page.evaluate(() => JSON.parse(localStorage.getItem('nbo.invite')).room)) === 'invite-room', JSON.stringify(st));
  check('...it says to log in; nothing is sent to the relay before the login', /log in with EVE, then you are asked whether to join/i.test(await page.evaluate(() => document.body.innerText)) && !R.syncs.length);

  console.log('After the login');
  await page.evaluate((cid) => localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'r', id: 90000001, name: 'Test Pilot', cid })), CFG.clientId);
  R.mode = 'waiting';
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await until(() => page.isVisible('#invite'), 15000);
  check('...logged in, the page asks first and says what is shared', /Join room invite-room\?/.test(await txt(page, '#invite')) && /FCs and Admins see your system, ship and jump timer/.test(await txt(page, '#invite')) && !R.syncs.some((x) => x.room === 'invite-room'));
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '/invite.png' });
  await page.click('#inviteNo');
  check('..."Not now": the room is not joined and the link is forgotten', !(await page.isVisible('#invite')) && !R.syncs.some((x) => x.room === 'invite-room') && (await page.evaluate(() => localStorage.getItem('nbo.invite'))) === null);
  await page.goto('about:blank'); await page.goto(url + LINK, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await until(() => page.isVisible('#invite'), 15000);
  R.syncs.length = 0; await page.click('#inviteYes');
  await until(() => R.syncs.length > 0, 10000);
  check('...logged in, the page joins the room from the link as FLEET', R.syncs[0].room === 'invite-room' && R.syncs[0].body.report && R.syncs[0].body.report.role === 'fleet', JSON.stringify(R.syncs[0]));
  await page.click('#tabs [data-tab="hunters"]');
  const wtg = await until(() => page.evaluate(() => /Waiting for an FC or Admin to let you in to room invite-room as FLEET/.test(document.getElementById('huBody').textContent) && !!document.getElementById('huStopWait'))); /* one look: the page may try once more right after */
  check('not on the allow list: "Waiting for an FC or Admin" with a Stop waiting button', wtg);
  const n0 = R.syncs.length; await sleep(1200);
  check('...it does not hammer the relay while waiting (checks every 15 s)', R.syncs.length - n0 <= 1, String(R.syncs.length - n0));
  R.mode = 'in'; R.lead = false; await page.evaluate(() => __nbo.hunters.poll());
  await until(async () => /only the FC and Admin see you/.test(await txt(page, '#huBody')));
  check('approved: in the room as FLEET, told only FC and Admin see them; no invite links or waiting list', /You share as FLEET: only the FC and Admin see you/.test(await txt(page, '#huBody')) && !(await page.$('#huInvite')));
  R.mode = 'turned'; await page.evaluate(() => __nbo.hunters.poll());
  await until(async () => /turned your request down/.test(await txt(page, '#huBody')));
  check('turned away: says so (24 hours)', /You can ask again in 24 hours/.test(await txt(page, '#huBody')));

  console.log('FC/Admin view');
  R.mode = 'in'; R.lead = true; R.waiting = [{ id: 44, name: 'Outsider Pilot', corp: 777, alliance: 0, role: 'hunter', at: now() }];
  await page.evaluate(() => { const h = JSON.parse(localStorage.getItem('nbo.hunters')); h.role = 'hunter'; localStorage.setItem('nbo.hunters', JSON.stringify(h)); });
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await page.click('#tabs [data-tab="hunters"]');
  await until(async () => (await page.$('[data-wait="44"]')) !== null, 10000);
  const wt = await txt(page, '[data-wait="44"]');
  check('a lead sees "Waiting to join" with name, corp, wanted role, Approve and Deny', /Outsider Pilot/.test(wt) && /wants FLEET/.test(wt) && /Approve/.test(wt) && /Deny/.test(wt), wt);
  await page.click('[data-wait="44"] button.pri');
  await until(() => R.waits.length > 0);
  check('..."Approve" asks the relay to let them in', R.waits[0].op === 'approve' && R.waits[0].id === 44);
  await until(async () => !(await page.$('[data-wait="44"]')));
  const fleetRows = (await page.$$eval('[data-fleet]', (l) => l.map((x) => x.textContent))).filter((x) => !/\(you\)/.test(x)); /* your own FLEET row is there too */
  check('the FLEET list shows line pilots with system, ship and jumps / ly, nearest first', fleetRows.length === 2 && /Line Eight/.test(fleetRows[0]) && /0 jumps · 0\.0 ly/.test(fleetRows[0]) && /Line Seven/.test(fleetRows[1]) && /\d+ jumps · \d+\.\d ly/.test(fleetRows[1]), JSON.stringify(fleetRows));
  check('...the role switch has FLEET and TROUBLE MAKER; Hunter is only given (0.17.69)', (await page.$$eval('#huBody .hutop [data-role]', (l) => l.map((x) => x.dataset.role))).join() === 'fleet,trouble');
  check('invite links: fleet and trouble maker buttons', (await page.$$eval('#huInvite [data-invite]', (l) => l.map((x) => x.dataset.invite))).join() === 'fleet,trouble');
  const link = await page.evaluate(() => __nbo.hunters.invite('fleet'));
  check('...the fleet link holds room, key and role in the part after # (not sent to the web host)', new URL(link).hash === '#join=invite-room&k=invite-key-1&role=fleet' && new URL(link).search === '', link);
  const pins = await page.$$eval('#huPins .hpin.fleet', (l) => l.length);
  check('...fleet pilots show on the map with their own colour ring', pins >= 1, String(pins));

  console.log('Check-ins (the list itself: test_M17o.js)');
  await page.evaluate(() => { __nbo.shared.pingMs(200); }); await sleep(900);
  check('the page checks in on its own while open (every 5 minutes; shortened here)', R.pings >= 2, String(R.pings));
  { const p0 = R.pings; await page.evaluate(() => Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })); await sleep(900);
    check('...also with the tab in the background (game in front)', R.pings > p0, String(R.pings - p0)); }

  console.log('Not the page Admin');
  await c.ctx.close();
  check('no page errors', realErrors(c.log).length === 0, realErrors(c.log).join(' | ').slice(0, 300));
  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle: async (route, rq) => { if (/workers\.dev\/shared/.test(rq.url())) { await route.fulfill({ status: 200, headers: J, body: JSON.stringify({ ok: true, admin: false, ansi: '', harb: [] }) }); return true; } return handle(route, rq); } }); page = c.page;
  await c.ctx.addInitScript((cid) => localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'r', id: 90000001, name: 'Test Pilot', cid })), CFG.clientId);
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo && __nbo.me().state === 'in'); await sleep(800);
  await page.evaluate(() => { document.getElementById('win-settings').hidden = false; });
  check('...an ordinary pilot does not see "Users and roles"', !(await page.isVisible('#urWrap')));
  await browser.close(); srv.close();
  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
