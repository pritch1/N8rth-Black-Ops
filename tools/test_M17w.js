/* 0.17.84 test: the campaign counters on the build page. Pretend kills only. */
const { chromium, serve, open, check, summary } = require('./harness');
const fs = require('fs'), path = require('path');
const T = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'ships.json'), 'utf8')), CFG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'config.json'), 'utf8'));
const ship = (g) => T.ships.find((x) => T.groups[x[3]] === g)[0], sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn().catch(() => false)) return true; await sleep(60); } return false; };
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, S = { status: 200, rows: [], asked: 0, auth: '' };
const ROWS = [ /* [age, loss, ship, mine, n, isk] */
  [0, 0, ship('Titan'), 1, 1, 150e9], [1, 0, ship('Titan'), 1, 1, 1000e9], [0, 0, ship('Black Ops'), 1, 4, 8e9], [0, 1, ship('Black Ops'), 1, 2, 4e9], [0, 0, ship('Dreadnought'), 1, 3, 12e9], [0, 0, ship('Lancer Dreadnought'), 1, 2, 30e9],
  [0, 0, ship('Force Recon Ship'), 1, 5, 2e9], [1, 0, ship('Combat Recon Ship'), 1, 6, 2e9], [0, 0, ship('Capsule'), 1, 9, 1e9], [0, 1, ship('Capsule'), 0, 1, 1e6], [2, 0, ship('Carrier'), 1, 7, 20e9], [0, 0, ship('Stealth Bomber'), 0, 40, 5e9], [0, 0, 35832, 1, 1, 9e9]];
const handle = async (route, rq) => {
  const u = rq.url(), f = (b, s = 200) => route.fulfill({ status: s, headers: J, body: JSON.stringify(b) });
  if (/\/ours\/classes/.test(u)) { if (S.hold) await new Promise((r) => { S.go = r; }); S.asked++; S.auth = rq.headers().authorization || ''; await f(S.status === 200 ? { at: S.at || Date.now(), corp: 98335809, from: 1, rows: S.rows } : { error: 'x' }, S.status); return true; }
  if (/\/ours\?days=/.test(u)) { await f({ alliance: 99010468, kills: [] }); return true; }
  if (/oauth\/token/.test(u)) { await f({ access_token: 'pass-1', expires_in: 1199, refresh_token: 'rt-1' }); return true; }
  if (/images\.evetech\.net\//.test(u)) { await route.fulfill({ status: 200, headers: { 'content-type': 'image/png' }, body: fs.readFileSync(path.join(__dirname, 'mock_logo.png')) }); return true; }
  return false;
};
(async () => {
  const { srv, url } = await serve(), browser = await chromium.launch(), shot = process.env.SHOT;
  const c = await open(browser, { viewport: { width: 1200, height: 900 }, handle, dpr: shot ? 1.5 : 1 }), p = c.page, tx = (s) => p.$eval(s, (e) => e.textContent);
  const tile = (n) => p.evaluate((x) => { const e = [...document.querySelectorAll('#campCls li')].find((l) => l.querySelector('.c').textContent === x); return e ? e.querySelector('.n').textContent + '/' + (e.querySelector('.x') ? parseInt(e.querySelector('.x').textContent, 10) : 0) : 'none'; }, n);
  const login = (on) => p.evaluate(([cid, o]) => (o ? localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'rt-1', id: 90000001, name: 'Test Pilot', cid })) : localStorage.removeItem('nbo.auth')), [CFG.clientId, on]);
  const load = async () => { await p.goto(url + 'build.html', { waitUntil: 'load' }); await until(async () => /No fights/.test(await tx('#s1sub'))); await sleep(200); };
  S.rows = ROWS; await load(); check('nobody logged in: no campaign, and the server is not asked', S.asked === 0 && !(await p.isVisible('#camp')));
  await login(true); await load(); await until(() => p.isVisible('#camp'));
  check('logged in: the server is asked with the EVE login', S.asked === 1 && S.auth === 'Bearer pass-1');
  { S.hold = true; await p.goto(url + 'build.html', { waitUntil: 'load' }); await until(async () => /No fights/.test(await tx('#s1sub'))); await sleep(150); const y = () => p.$eval('#s1', (e) => e.getBoundingClientRect().top), a = await y(), hid = await p.evaluate(() => getComputedStyle(document.querySelector('.nums')).visibility); S.hold = false; if (S.go) S.go(); await until(() => p.evaluate(() => !document.querySelector('#camp').classList.contains('wait'))); await sleep(100);
    check('its place is kept while the numbers are on their way: the fight list does not move', Math.abs(a - (await y())) < 160 && hid === 'hidden' && a > 200, a + ' ' + (await y())); S.asked = 1; }
  check('it opens on our corp, 30 days', (await tx('#campWho [aria-pressed=true]')) === 'Our corp' && (await tx('#campDays [aria-pressed=true]')) === '30 days');
  check('ISK killed and lost, trillions as t; pods and structures are not ships', (await tx('#campK')) === '1.21t' && (await tx('#campKs')) === 'destroyed, 9 pods' && (await tx('#campL')) === '4.0b' && (await tx('#campLs')) === 'lost, 0 pods' && (await tx('#campN')) === '22' && (await tx('#campNL')) === '2', (await tx('#campK')) + ' ' + (await tx('#campKs')) + ' ' + (await tx('#campL')) + ' ' + (await tx('#campLs')));
  check('each class has its counter, kills and losses', (await tile('Titans')) === '2/0' && (await tile('Black Ops')) === '4/2' && (await tile('Force Auxiliaries')) === 'none', [await tile('Titans'), await tile('Black Ops')].join());
  check('Lancer Dreadnoughts count as Dreadnoughts, both kinds of Recon as Recons', (await tile('Dreadnoughts')) === '5/0' && (await tile('Recons')) === '11/0');
  check('every class symbol is there', (await p.evaluate(async () => (await Promise.all([...document.querySelectorAll('#campCls .ic')].map((i) => fetch(/url\("([^"]+)"/.exec(i.style.getPropertyValue('--m'))[1]).then((r) => r.ok && r.headers.get('content-type'))))).filter((x) => x === 'image/png').length)) === (await p.$$('#campCls li:not(.pd)')).length && (await p.$$('#campCls li:not(.pd)')).length === 4 && (await p.$$('#campCls .pd')).length === 1);
  if (shot) await p.screenshot({ path: shot + '-pc.png' });
  await p.click('#campDays button:nth-child(1)'); check('7 days: the older titan is gone', (await tile('Titans')) === '1/0' && (await tile('Recons')) === '5/0');
  check('the button pressed keeps the focus', await p.evaluate(() => document.activeElement.textContent === '7 days'));
  await p.click('#campDays button:nth-child(3)'); check('90 days: carriers too', (await tile('Carriers')) === '7/0');
  S.at = Date.parse('2027-01-10T00:00:00Z'); check('no note for our corp', !(await p.isVisible('#campNote')));
  await p.click('#campWho button:nth-child(2)'); check('Alliance: kills without our corp count too, and it says from when they were collected', (await tile('Bombers')) === '40/0' && await p.isVisible('#campNote') && /15 December/.test(await tx('#campNote')));
  await load(); await until(() => p.isVisible('#camp')); check('the choice is remembered; the server was asked once per visit', (await tx('#campWho [aria-pressed=true]')) === 'Alliance' && (await tx('#campDays [aria-pressed=true]')) === '90 days' && S.asked === 2);
  await p.click('#campDays button:nth-child(1)'); check('the note goes away once the days lie after that date', !(await p.isVisible('#campNote')));
  await p.click('#wTimeGo'); await p.click('#custom'); check('it steps aside while a report is being built', !(await p.isVisible('#camp'))); await p.click('#back'); check('...and comes back', await p.isVisible('#camp'));
  await p.click('#fmGo'); check('the same for a roam report', !(await p.isVisible('#camp'))); await p.click('#fmBack'); check('...and back', await p.isVisible('#camp'));
  for (const w of [360, 390, 430]) { await p.setViewportSize({ width: w, height: 844 }); await sleep(100); check('phone ' + w + ': nothing wider than the screen', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); }
  await p.setViewportSize({ width: 390, height: 844 }); check('phone: three classes in a row, and who, how long and the score are on the first screen', await p.evaluate(() => { const l = [...document.querySelectorAll('#campCls li')].map((x) => x.getBoundingClientRect()); window.scrollTo(0, 0); return l.filter((x) => x.top === l[0].top).length === 3 && document.querySelector('#campScore').getBoundingClientRect().bottom < 420; }));
  if (shot) await p.screenshot({ path: shot + '-phone.png' });
  for (const [s, why] of [[404, 'an older server'], [403, 'another corporation'], [500, 'a server in trouble']]) { S.status = s; await load(); check(why + ': no campaign, the rest of the page works', !(await p.isVisible('#camp')) && await p.isVisible('#s1')); }
  S.status = 200; S.rows = []; await load(); check('no kills at all: no campaign', !(await p.isVisible('#camp')));
  const bad = c.log.errors.filter((e) => !/^console: Failed to load resource/.test(e)); check('no script errors', bad.length === 0, bad.join(' | '));
  await browser.close(); srv.close(); summary();
})();
