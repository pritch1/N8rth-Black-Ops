/* 0.17.12 test: Send feedback in Settings (any pilot; login optional) and the page Admin's Feedback list. The relay is mocked here
   (its side is in relay/test_relay.mjs). */
const { chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const fs = require('fs'), path = require('path');
const CFG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'config.json'), 'utf8'));
const VER = fs.readFileSync(path.join(__dirname, '..', 'VERSION'), 'utf8').trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(100); } return false; };
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = () => b64({ alg: 'RS256' }) + '.' + b64({ scp: ['esi-location.read_location.v1'], sub: 'CHARACTER:EVE:90000001', name: 'Test Pilot', aud: [CFG.clientId, 'EVE Online'], iss: 'https://login.eveonline.com', exp: Math.floor(Date.now() / 1000) + 1200 }) + '.sig';
const R = { cards: [{ id: 'CCCCCCCCCCCCCCCC', at: Date.now() - 60000, src: 'zk=1', sysN: ['P-ZMZV'], shipN: 'Proteus', k: 1, l: 2, loss: true }, { id: 'DDDDDDDDDDDDDDDD', at: Date.now() - 120000, src: 'zk=2', sysN: ['V-LEKM'], shipN: 'Sin', k: 1, l: 0, loss: false }], cpDels: [], pics: 0, posts: [], dels: [], gets: 0, slow: false, admin: true, notes: [
  { id: 'AAAAAAAAAAAAAAAA', at: Date.now() - 60000, text: 'Range button\nhard to find', page: 'tool', ver: '0.17.12', name: 'Hunter Two', cid: 2 },
  { id: 'BBBBBBBBBBBBBBBB', at: Date.now() - 3600000, text: 'Love the report page', page: 'tool', ver: '', name: '', cid: 0 }] };
const handle = async (route, rq) => {
  const u = rq.url(), f = (b, s = 200) => route.fulfill({ status: s, headers: J, body: JSON.stringify(b) });
  if (/(?:go|intel)\.northblackops\.com\/feedback/.test(u)) {
    const auth = rq.headers().authorization || '', q = new URL(u).searchParams;
    if (rq.method() === 'GET') { R.gets++; await (auth && R.admin ? f({ ok: true, notes: R.notes }) : f({ error: 'not_found' }, 404)); return true; }
    if (q.get('del')) { R.dels.push(q.get('del')); R.notes = R.notes.filter((n) => n.id !== q.get('del')); await f({ ok: true }); return true; }
    R.posts.push({ body: JSON.parse(rq.postData()), auth });
    await (R.slow ? f({ error: 'slow_down' }, 429) : f({ ok: true })); return true;
  }
  if (/(?:go|intel)\.northblackops\.com\/card/.test(u)) { /* 0.17.51: card pictures list */
    const auth = rq.headers().authorization || '', q = new URL(u).searchParams;
    if (q.get('del')) { R.cpDels.push(q.get('del') + ':' + rq.method()); R.cards = R.cards.filter((c) => c.id !== q.get('del')); await f({ ok: true }); return true; }
    await (auth && R.admin ? f({ ok: true, cards: R.cards }) : f({ error: 'not_found' }, 404)); return true; }
  if (/(?:go|intel)\.northblackops\.com\/b\/[A-Za-z0-9_-]{16}\.jpg/.test(u)) { R.pics++; await route.fulfill({ status: 200, headers: { 'content-type': 'image/jpeg' }, body: Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP////////////////////////////////////////////////////////////////////////////////////8AAAj/2Q==', 'base64') }); return true; }
  if (/(?:go|intel)\.northblackops\.com\/shared/.test(u)) { await f({ ok: true, admin: R.admin, ansi: '', harb: [], at: 0 }); return true; }
  if (/login\.eveonline\.com\/v2\/oauth\/token/.test(u)) { await f({ access_token: jwt(), refresh_token: 'r', expires_in: 1199 }); return true; }
  if (/characters\/90000001\/location/.test(u)) { await f({ solar_system_id: 30004759 }); return true; }
  if (/characters\/90000001\/?(\?|$)/.test(u)) { await f({ alliance_id: 99001, corporation_id: 98000001, name: 'Test Pilot' }); return true; }
  return false;
};
const showSettings = (page) => page.evaluate(() => { document.getElementById('win-settings').hidden = false; });

(async () => {
  const { srv, url } = await serve();
  const browser = await chromium.launch();
  const c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }), page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await showSettings(page);

  console.log('Logged out');
  check('Settings has a Send feedback box for everyone', await page.isVisible('#fbText') && await page.isVisible('#fbSend'));
  check('it says the note goes without a name when logged out', /without a name/.test(await page.textContent('#fbWho')));
  await page.setViewportSize({ width: 390, height: 520 }); await showSettings(page); await page.focus('#fbText');
  const vis = await page.evaluate(() => { const b = document.getElementById('fbSend').getBoundingClientRect(), t = document.getElementById('fbText').getBoundingClientRect(); return b.bottom <= t.top + 1; });
  check('on a phone the Send button sits above the text box (stays in view with the keyboard open)', vis);
  const top = await page.evaluate(() => { const w = document.querySelector('#win-settings .wb'), r = (q) => document.querySelector(q).getBoundingClientRect(); return r('#fbText').bottom < r('#win-settings [data-about]').top && w.firstElementChild.textContent === 'Feedback'; });
  check('Send feedback is first in Settings, above About and privacy', top);
  const scr = await page.evaluate(() => { const w = document.getElementById('wins'), b = document.getElementById('fbText'); const ev = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 7 }); b.dispatchEvent(ev); const wh = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 200 }); b.dispatchEvent(wh); return { tooTall: w.scrollHeight > w.clientHeight, pd: ev.defaultPrevented, wd: wh.defaultPrevented, ta: getComputedStyle(w).touchAction }; });
  check('on a phone the window stack scrolls: the map leaves touches and the wheel over a window alone', scr.tooTall && !scr.pd && !scr.wd && /pan-y/.test(scr.ta), JSON.stringify(scr));
  await page.setViewportSize({ width: 1280, height: 800 });
  check('the Admin feedback list is hidden', !(await page.isVisible('#fbAdminWrap')));
  await page.click('#fbSend'); await sleep(200);
  check('an empty note is not sent', R.posts.length === 0);
  await page.fill('#fbText', 'The fleet tab\nis confusing');
  check('a character counter shows', /^\d+ \/ 1000$/.test(await page.textContent('#fbCount')) && (await page.textContent('#fbCount')).startsWith('26 '));
  await page.click('#fbSend'); await until(async () => R.posts.length === 1);
  const p1 = R.posts[0];
  check('Send posts only the note, "tool" and the page version, with no login', p1 && Object.keys(p1.body).sort().join() === 'page,text,ver' && p1.body.text === 'The fleet tab\nis confusing' && p1.body.ver === VER && p1.body.page === 'tool' && !p1.auth, JSON.stringify(p1));
  await until(async () => (await page.inputValue('#fbText')) === '');
  check('the box is cleared after sending', (await page.inputValue('#fbText')) === '');
  R.slow = true; await page.fill('#fbText', 'again'); await page.click('#fbSend'); await until(async () => R.posts.length === 2); await sleep(300);
  check('when the server says slow down, the note stays in the box', (await page.inputValue('#fbText')) === 'again');
  R.slow = false; await page.fill('#fbText', '');

  console.log('Logged in as the page Admin');
  await page.evaluate((cid) => localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'r', id: 90000001, name: 'Test Pilot', cid })), CFG.clientId);
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await until(async () => page.evaluate(() => __nbo.me().state === 'in')); await showSettings(page);
  await until(async () => page.isVisible('#fbAdminWrap'));
  check('it says the character name goes with the note', /Test Pilot/.test(await page.textContent('#fbWho')));
  await page.fill('#fbText', 'logged in note'); await page.click('#fbSend'); await until(async () => R.posts.length === 3);
  check('a logged-in note is sent with the EVE login (so the relay adds the name)', /^Bearer /.test(R.posts[2].auth));
  check('the page Admin sees Feedback from pilots', await page.isVisible('#fbAdminWrap'));
  await page.click('#fbAdminWrap summary'); await page.click('#fbLoad'); await until(async () => (await page.$$('#fbBox .fbn')).length === 2);
  const box = await page.textContent('#fbBox');
  check('Show notes lists every note with time, name, version and text', /2 notes/.test(box) && /Hunter Two · v0\.17\.12 · tool/.test(box) && /no name/.test(box) && /Love the report page/.test(box), box.slice(0, 200));
  await page.click('[data-fb="AAAAAAAAAAAAAAAA"] button'); await until(async () => (await page.$$('#fbBox .fbn')).length === 1);
  check('Delete removes the note on the server and in the list', R.dels.join() === 'AAAAAAAAAAAAAAAA' && (await page.$$('#fbBox .fbn')).length === 1);
  await page.click('#fbCopy'); await sleep(300);
  const copied = await page.evaluate(async () => { try { return await navigator.clipboard.readText(); } catch (_) { return document.getElementById('fbText').value; } });
  check('Copy all gives one line per note, ready to paste', /^- .* EVE · no name · tool: Love the report page$/.test(copied), copied);

  await page.click('#cpLoad'); await until(async () => (await page.$$('#cpBox .cpn')).length === 2);
  const cpb = await page.textContent('#cpBox');
  check('0.17.51: the page Admin sees the Discord card pictures with time, systems and ship (a loss says so)', /2 card pictures/.test(cpb) && /P-ZMZV · loss: Proteus/.test(cpb) && /V-LEKM · Sin/.test(cpb), cpb.slice(0, 200));
  check('...each picture is shown from the relay and links to its card', await until(async () => R.pics >= 1, 4000) && /\/b\/CCCCCCCCCCCCCCCC$/.test(await page.getAttribute('[data-cp="CCCCCCCCCCCCCCCC"] a', 'href')));
  await page.click('[data-cp="CCCCCCCCCCCCCCCC"] button'); await until(async () => (await page.$$('#cpBox .cpn')).length === 1);
  check('...Remove picture asks the relay (POST) and drops it from the list', R.cpDels.join() === 'CCCCCCCCCCCCCCCC:POST' && (await page.$$('#cpBox .cpn')).length === 1);
  check('...no page errors from the pictures (allowed by the page\'s rules)', realErrors(c.log).filter((e) => /Content Security|Refused/.test(e)).length === 0, realErrors(c.log).join(' | ').slice(0, 300));

  console.log('Logged in, not the Admin');
  R.admin = false; await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await until(async () => page.evaluate(() => __nbo.me().state === 'in')); await showSettings(page); await sleep(800);
  check('a pilot who is not the Admin can send but sees no list', await page.isVisible('#fbText') && !(await page.isVisible('#fbAdminWrap')));

  check('no page errors', realErrors(c.log).length === 0, realErrors(c.log).join(' | ').slice(0, 300));
  await browser.close(); srv.close();
  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
