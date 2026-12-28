/* 0.17.68 test: logging out puts every open tab back on the landing page, and a late login renewal cannot log you back in. */
const { chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const fs = require('fs'), path = require('path');
const CFG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'config.json'), 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn().catch(() => false)) return true; await sleep(100); } return false; };
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (id, name) => b64({ alg: 'RS256' }) + '.' + b64({ scp: ['esi-location.read_location.v1'], sub: 'CHARACTER:EVE:' + id, name, aud: [CFG.clientId, 'EVE Online'], iss: 'https://login.eveonline.com', exp: Math.floor(Date.now() / 1000) + 1199 }) + '.x';
const R = { member: true, down: false, wait: 0, room: [], intel: [], shared: 0, tok: [], next: 1 };
const handle = async (route, rq) => {
  const u = rq.url(), auth = rq.headers()['authorization'] || '', f = (b, s = 200) => route.fulfill({ status: s, headers: J, body: JSON.stringify(b) });
  if (/go\.northblackops\.com[^/]*\/shared/.test(u)) { R.shared++; if (R.wait) await sleep(R.wait); if (R.down) await f({ error: 'eve_unreachable' }, 503); else if (!R.member) await f({ error: 'not_corp' }, 403); else await f({ ok: true, member: true, admin: false, ansi: '', harb: [], at: 0 }); return true; }
  const m = /go\.northblackops\.com[^/]*\/r\/([^/]+)\/(\w+)/.exec(u); if (m) { R.room.push(m[1] + '/' + m[2]); if (R.down) await f({ error: 'eve_unreachable' }, 503); else if (!R.member) await f({ error: 'not_corp' }, 403); else await f({ ok: true, now: Date.now(), me: { id: 90000001, name: 'Test Pilot', admin: false, fc: false, view: {} }, whoSees: { count: 0, kinds: [] }, roster: [] }); return true; }
  if (/intel\.northblackops\.com[^/]*\/api/.test(u)) { R.intel.push({ p: u.replace(/^https:\/\/[^/]+/, ''), auth }); const open0 = /health|ours\/full/.test(u); if (!open0 && !auth) await f({ error: 'login' }, 401); else if (!open0 && !R.member) await f({ error: 'not_corp' }, 403); else if (/ours\?/.test(u)) await f({ days: 3, alliance: 1, kills: [[1, Math.floor(Date.now() / 1000) - 3600, 30003978, 1e8, 0, [98335809]], [2, Math.floor(Date.now() / 1000) - 3500, 30003978, 1e8, 0, [98335809]], [3, Math.floor(Date.now() / 1000) - 3400, 30003978, 1e8, 0, [98335809]]] }); else await f({ ok: true, generatedAt: Date.now(), camps: [], fights: [], gangs: [], killmails: [], history: [], kills: [] }); return true; }
  if (/oauth\/token/.test(u)) { const rt = new URLSearchParams(rq.postData() || '').get('refresh_token'); R.tok.push(rt); await f({ access_token: jwt(90000001, 'Test Pilot'), refresh_token: 'rt-' + (++R.next), expires_in: 1199 }); return true; }
  if (/characters\/90000001\/location/.test(u)) { await f({ solar_system_id: 30000142 }); return true; }
  if (/characters\/90000001(\?|$|\/\?)/.test(u)) { await f({ name: 'Test Pilot', corporation_id: R.member ? 98335809 : 555, alliance_id: 99010468 }); return true; }
  if (/alliances\/99010468/.test(u)) { await f({ name: 'WOMP', ticker: 'WOMP' }); return true; }
  if (/images\.evetech\.net/.test(u)) { await route.fulfill({ status: 200, headers: { 'content-type': 'image/png' }, body: fs.readFileSync(path.join(__dirname, 'mock_logo.png')) }); return true; }
  return false;
};
const st = (page) => page.evaluate(() => ({ s: window.__nbo.me().state, gate: window.__nbo.gate(), land: !document.getElementById('land').hidden, btn: document.getElementById('landLoginTxt').textContent, note: document.getElementById('landNote').textContent, member: localStorage.getItem('nbo.member'), auth: localStorage.getItem('nbo.auth') }));

(async () => {
  const { srv, url } = await serve(), browser = await chromium.launch(), LAND = url + (url.includes('?') ? '&' : '?') + 'land=1';
  const c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }), p = c.page;
  const auth = (pg) => pg.evaluate(([cid]) => localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'rt-1', id: 90000001, name: 'Test Pilot', cid })), [CFG.clientId]);
  const onMap = async (pg) => { const x = await st(pg); return x.s === 'in' && !x.land; };
  await p.goto(url + 'build.html', { waitUntil: 'load' }); await p.evaluate(() => localStorage.setItem('nbo.landed', '1')); await auth(p);
  await p.goto(LAND, { waitUntil: 'load' }); await until(() => onMap(p));
  const q = await c.ctx.newPage(); await q.goto(LAND, { waitUntil: 'load' }); await until(() => onMap(q));
  check('the map is open in two tabs', await onMap(p) && await onMap(q));
  await p.evaluate(() => window.__nbo.renew()); await sleep(800);
  check('renewing the login in one tab leaves the other alone', await onMap(q));
  await p.evaluate(() => document.getElementById('logoutBtn').click());
  check('log out: that tab is on the landing page', await until(async () => { const x = await st(p); return x.s === 'out' && x.land; }));
  check('...and so is the other tab', await until(async () => { const x = await st(q); return x.s === 'out' && x.land; }));
  check('...and no login is left in the browser', await until(async () => (await q.evaluate(() => localStorage.getItem('nbo.auth'))) === null) /* that tab may still be reloading */);
  check('no page errors', realErrors(c.log).length === 0, realErrors(c.log).join(' | '));
  await c.ctx.close();
  /* before any of the page's code has run (a slow phone coming back from EVE), only the landing page may show */
  const n = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, javaScriptEnabled: false }), np = await n.newPage();
  await n.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort()); /* no test may reach a real server */
  await np.goto(url, { waitUntil: 'domcontentloaded' });
  const covered = [];
  for (const [x, y] of [[360, 25], [320, 68], [195, 420], [60, 560], [195, 820]]) covered.push(await np.locator('#land').evaluate((l, [px, py]) => l.contains(document.elementFromPoint(px, py)), [x, y]).catch(() => false));
  check('while the page loads, the landing page covers every button', covered.every(Boolean), covered.join());
  check('...and its button waits', await np.locator('#landLogin').isDisabled() && /Loading/.test(await np.locator('#landLogin').textContent()));
  await n.close(); await browser.close(); srv.close(); process.exit(summary() ? 0 : 1);
})();
