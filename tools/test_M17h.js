/* 0.17.21 test: the alliance room N8RTH. Every logged-in pilot is placed in it once (no key), invite links for it carry no key,
   and a pilot in another room can go back to N8RTH. The relay side is in relay/test_relay.mjs. */
const { chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const fs = require('fs'), path = require('path');
const CFG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'config.json'), 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(100); } return false; };
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = () => b64({ alg: 'RS256' }) + '.' + b64({ scp: ['esi-location.read_location.v1'], sub: 'CHARACTER:EVE:90000001', name: 'Test Pilot', aud: [CFG.clientId, 'EVE Online'], iss: 'https://login.eveonline.com', exp: Math.floor(Date.now() / 1000) + 1200 }) + '.sig';
const R = { calls: [] };
const handle = async (route, rq) => {
  const u = rq.url(), f = (b, s = 200) => route.fulfill({ status: s, headers: J, body: JSON.stringify(b) });
  const m = /workers\.dev\/r\/([^/]+)\/(\w+)/.exec(u);
  if (m) { R.calls.push({ room: m[1], path: m[2], key: rq.headers()['x-room-key'] || '' }); await f({ ok: true, now: Date.now(), op: null, fleet: null, me: { id: 90000001, name: 'Test Pilot', admin: false, fc: false, sharing: true, role: 'hunter', view: { hunters: false, trouble: 'own', all: false } }, whoSees: { count: 0, kinds: [], fcView: true }, roster: [] }); return true; }
  if (/workers\.dev\/shared/.test(u)) { await f({ ok: true, admin: false, ansi: '', harb: [], at: 0 }); return true; }
  if (/login\.eveonline\.com\/v2\/oauth\/token/.test(u)) { await f({ access_token: jwt(), refresh_token: 'r', expires_in: 1199 }); return true; }
  if (/characters\/90000001\/location/.test(u)) { await f({ solar_system_id: 30004759 }); return true; }
  if (/characters\/90000001\/?(\?|$)/.test(u)) { await f({ alliance_id: 99001, corporation_id: 98000001, name: 'Test Pilot' }); return true; }
  return false;
};
(async () => {
  const { srv, url } = await serve();
  const browser = await chromium.launch();
  const c = await open(browser, { home: true, mocks: [LOGO_MOCK, PRICES_MOCK], handle }), page = c.page;
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate((cid) => { localStorage.setItem('nbo.hunters', JSON.stringify({ room: 'oldroom', joined: true })); localStorage.removeItem('nbo.home1'); localStorage.setItem('nbo.roomkey', 'old-room-key-1'); localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'r', id: 90000001, name: 'Test Pilot', cid })); }, CFG.clientId);
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await until(async () => R.calls.length > 0);
  const first = R.calls[0];
  check('a logged-in pilot is placed in N8RTH by themselves (even if they were in another room)', first && first.room === 'n8rth' && R.calls.every((x) => x.room === 'n8rth'), JSON.stringify(R.calls.slice(0, 3)));
  check('...with no room key', R.calls.every((x) => x.key === ''), JSON.stringify(R.calls.slice(0, 2)));
  check('...and it happens only once (the choice is remembered)', await page.evaluate(() => localStorage.getItem('nbo.home1') === '1'));
  const inv = await page.evaluate(() => __nbo.hunters && __nbo.hunters.invite ? __nbo.hunters.invite('fleet') : null);
  if (inv !== null) check('a N8RTH fleet link carries no key', /#join=n8rth&role=fleet$/.test(inv), inv);
  await page.evaluate(() => { location.hash = 'join=oldroom&k=old-room-key-1&role=hunter'; }); await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await until(() => page.isVisible('#invite')); R.calls = []; await page.click('#inviteYes'); await until(async () => R.calls.some((x) => x.room === 'oldroom'));
  check('a join link for another room still works', R.calls.some((x) => x.room === 'oldroom' && x.key === 'old-room-key-1'), JSON.stringify(R.calls));
  await page.click('#tabs [data-tab="hunters"]'); await page.evaluate(() => { const d = document.querySelector('#hunters details.fbox, details.fbox'); if (d) d.open = true; });
  await until(async () => page.isVisible('#huHome'));
  check('...and there is a "Back to N8RTH" button', await page.isVisible('#huHome'));
  R.calls = []; await page.click('#huHome'); await until(async () => R.calls.some((x) => x.room === 'n8rth'));
  check('...which puts you back in N8RTH', R.calls.some((x) => x.room === 'n8rth' && x.key === ''));
  check('no page errors', realErrors(c.log).length === 0, realErrors(c.log).join(' | ').slice(0, 300));
  await browser.close(); srv.close();
  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
