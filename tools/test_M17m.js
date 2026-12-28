/* 0.17.67 test (O-11): corporation only, page side. The relay and the intel server are mocked and answer the way the real ones do
   (their own tests: relay/test_relay.mjs, worker/test_worker.mjs). EVE login and ESI are mocked. */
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
  const start = async (extra = {}) => {
    const c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle });
    await c.page.goto(url + 'icon-192.png', { waitUntil: 'load' }); /* same address, but a picture: a page that asks the servers for nothing */ await c.page.evaluate((o) => { localStorage.setItem('nbo.hunters', JSON.stringify({ room: 'n8rth', joined: true })); for (const k in o) localStorage.setItem(k, o[k]); }, { ...(extra.out ? {} : { 'nbo.auth': JSON.stringify({ rt: 'rt-1', id: 90000001, name: 'Test Pilot', cid: CFG.clientId }) }), ...(extra.ls || {}) });
    R.room.length = R.intel.length = R.tok.length = 0; R.shared = 0; return c;
  };
  console.log('A pilot of the corporation');
  let c = await start(), p = c.page; R.wait = 1500;
  await p.goto(LAND, { waitUntil: 'load' }); await until(async () => (await st(p)).gate.st === 'check');
  let s = await st(p);
  check('first time: the landing page stays while the corporation is checked, and says so', s.land && /Checking your corporation/.test(s.btn), JSON.stringify({ ...s, auth: 0 }));
  await until(async () => !(await st(p)).land); s = await st(p);
  check('confirmed: the map opens and this browser remembers it', s.s === 'in' && !s.land && s.member === '90000001');
  R.wait = 3000; await p.reload({ waitUntil: 'load' }); await until(async () => (await st(p)).s === 'in'); s = await st(p);
  check('next time: no waiting on the landing page', s.s === 'in' && !s.land); R.wait = 0;
  await sleep(3500);
  check('BUILD A BR is offered without opening Intel first', await p.evaluate(() => !document.getElementById('buildLink').hidden));
  check('intel runs from the login on, without opening Intel (0.17.98)', await p.evaluate(() => window.__nbo.intel.IN.started && !window.__nbo.intel.IN.cfg.auto));
  R.intel.length = 0; await p.evaluate(() => window.__nbo.intel.start()); await until(async () => R.intel.some((x) => /intelligence/.test(x.p))); await p.evaluate(() => window.__nbo.br.load(true)); await p.evaluate(() => window.__nbo.kills.tick());
  check('every read of the intel server carries the login', R.intel.length >= 2 && R.intel.every((x) => x.auth.startsWith('Bearer ')), R.intel.map((x) => x.p + (x.auth ? '+' : '-')).join());

  console.log('Leaving the corporation with the page open');
  R.member = false; await p.evaluate(() => window.__nbo.shared.pingMs(200));
  check('the next check-in logs the pilot out and shows the landing page', await until(async () => { const x = await st(p); return x.s === 'out' && x.land; }));
  s = await st(p);
  check('...it says why, and the login is gone from this browser', /Test Pilot is not in The Northerners/.test(s.note) && !s.auth && !s.member, s.note);
  await sleep(500); const n0 = R.room.length + R.shared; await sleep(2500);
  check('...and nothing more is sent', R.room.length + R.shared === n0, String(R.room.length + R.shared - n0));
  check('no page errors', realErrors(c.log).length === 0, realErrors(c.log).join(' | ')); await c.ctx.close();

  console.log('A pilot of another corporation of the alliance');
  c = await start(); p = c.page; await p.goto(LAND, { waitUntil: 'load' });
  check('logged out again and back on the landing page', await until(async () => { const x = await st(p); return x.s === 'out' && x.land && /not in The Northerners/.test(x.note); }));
  s = await st(p); check('...the login button works again', s.btn === 'Log in with EVE Online' && await p.evaluate(() => !document.getElementById('landLogin').disabled));
  await p.screenshot({ path: path.join(__dirname, '..', 'dist', 'shot_notcorp.png') });
  check('no page errors', realErrors(c.log).length === 0, realErrors(c.log).join(' | ')); await c.ctx.close();

  console.log('The relay cannot answer');
  R.member = true; R.down = true; c = await start(); p = c.page; await p.goto(LAND, { waitUntil: 'load' });
  check('the map still opens (the servers keep the lock)', await until(async () => { const x = await st(p); return x.s === 'in' && !x.land; }));
  s = await st(p); check('...but the pilot is not remembered as confirmed', !s.member); R.down = false; await c.ctx.close();

  console.log('BUILD A BR page');
  c = await start(); p = c.page; await p.goto(url + 'build.html', { waitUntil: 'load' });
  check('a pilot of the corporation sees the fights (the page renews the map\'s login)', await until(async () => (await p.$$('#fights .fight')).length > 0), await p.$eval('#s1err', (e) => e.textContent));
  const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('nbo.auth')));
  check('...a new key from EVE goes back where the map keeps it; the short pass is not stored', kept.rt === 'rt-' + R.next && kept.id === 90000001 && !/Bearer|eyJ/.test(JSON.stringify(kept)), JSON.stringify(kept));
  const p2 = await c.ctx.newPage(); await p2.goto(url, { waitUntil: 'load' }); await until(async () => (await st(p2)).s === 'in'); await sleep(500);
  await p.reload({ waitUntil: 'load' }); await until(async () => (await p.$$('#fights .fight')).length > 0); const newest = 'rt-' + R.next; R.tok.length = 0;
  await p2.evaluate(() => window.__nbo.renew()); await sleep(300);
  check('...and an open map uses that newest key', R.tok.length === 1 && R.tok[0] === newest, R.tok.join());
  await c.ctx.close(); c = await start({ out: true }); p = c.page; await p.goto(url + 'build.html', { waitUntil: 'load' }); await until(async () => p.isVisible('#s1err'));
  check('without a login: a plain message, and the zKillboard box still works', /needs your EVE login/.test(await p.textContent('#s1err')) && await p.isVisible('#wZkGo'));
  R.member = false; await c.ctx.close(); c = await start(); p = c.page; await p.goto(url + 'build.html', { waitUntil: 'load' }); await until(async () => p.isVisible('#s1err'));
  check('another corporation: says who it is for', /for pilots of The Northerners only/.test(await p.textContent('#s1err')));
  check('no page errors', realErrors(c.log).length === 0, realErrors(c.log).join(' | '));

  console.log('Reports stay open');
  await c.ctx.close(); c = await start({ out: true }); p = c.page; const t = Math.floor(Date.now() / 1000);
  await p.goto(url + 'report.html?br=' + (t - 7200) + '-' + (t - 3600) + '-30003978', { waitUntil: 'load' }); await until(async () => R.intel.some((x) => /ours\/full/.test(x.p)));
  check('a report link reads its kills without any login', R.intel.some((x) => /ours\/full/.test(x.p) && !x.auth) && !R.intel.some((x) => !/ours\/full/.test(x.p)));
  await browser.close(); srv.close(); process.exit(summary() ? 0 : 1);
})();
