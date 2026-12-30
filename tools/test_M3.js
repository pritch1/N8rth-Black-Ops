/* M3 test: EVE login (PKCE), location polling, portrait marker, Back to my location.
   Everything outside the page is MOCKED: EVE login (authorize + token), ESI location, the portrait image.
   Nothing here talks to the real EVE servers, so the live checks in the M3 gate message stay open until you do them in the game. */
const { asAdmin, setView, chromium, serve, open, check, summary, LOGO_MOCK, PRICES } = require('./harness');
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const VERSION = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim();
const UNI = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'universe.json'), 'utf8'));
const SYS = (n) => UNI.systems.find((s) => s[1] === n)[0];
const CID = '0123456789abcdef0123456789abcdef', CHAR_ID = 2112000001, CHAR_NAME = 'Test Pilot Ørn';
const SHOTS = path.join(ROOT, 'dist', 'shots3');
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/* the browser itself logs a console line for every deliberate 4xx/aborted mock reply; real script errors are still counted */
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const PORTRAIT_MOCK = { match: /images\.evetech\.net\/characters\/\d+\/portrait/, headers: { 'content-type': 'image/png' }, body: fs.readFileSync(path.join(__dirname, 'mock_logo.png')) };

/* ---------- the pretend EVE ---------- */
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function newState() {
  return { sys: SYS('Jita'), auth: [], token: [], esi: [], esiStatus: 200, esiAbort: false, routeStyle: 'new', authError: '', badState: false, tokenError: '', tokenAbort: false,
    refreshFail: false, noScope: false, badAud: false, expiresIn: 1199, n: 0, pkceOk: null, esi401: 0, name: '', prices: 0 };
}
function makeJwt(S, cid) {
  S.n++;
  return b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({ scp: S.noScope ? [] : ['esi-location.read_location.v1'], jti: 'j' + S.n, sub: 'CHARACTER:EVE:' + CHAR_ID, azp: cid, tenant: 'tranquility', tier: 'live',
    aud: [S.badAud ? 'someone-else' : cid, 'EVE Online'], name: S.name || CHAR_NAME, owner: 'x', exp: Math.floor(Date.now() / 1000) + S.expiresIn, iss: 'https://login.eveonline.com' }) + '.sig';
}
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type,accept', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-expose-headers': 'x-esi-error-limit-remain' };
async function handle(S, route, rq) {
  const u = rq.url(), m = rq.method(), J = { ...CORS, 'content-type': 'application/json' };
  if (/^https:\/\/login\.eveonline\.com\/v2\/oauth\/authorize/.test(u)) {
    const q = new URL(u).searchParams; S.auth.push(Object.fromEntries(q));
    const back = new URL(q.get('redirect_uri'));
    if (S.authError) { back.searchParams.set('error', S.authError); back.searchParams.set('error_description', 'mock'); back.searchParams.set('state', q.get('state')); }
    else { back.searchParams.set('code', 'TESTCODE'); back.searchParams.set('state', S.badState ? 'tampered' : q.get('state')); }
    await route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>EVE login (mock)</title><script>location.replace(' + JSON.stringify(back.href) + ')</script>' });
    return true;
  }
  if (/^https:\/\/login\.eveonline\.com\/v2\/oauth\/token/.test(u)) {
    if (m === 'OPTIONS') { await route.fulfill({ status: 204, headers: CORS }); return true; }
    const body = new URLSearchParams(rq.postData() || ''), o = Object.fromEntries(body);
    S.token.push({ headers: rq.headers(), body: o });
    if (S.tokenAbort) { await route.abort(); return true; }
    if (o.grant_type === 'refresh_token') {
      if (S.refreshFail) { await route.fulfill({ status: 400, headers: J, body: JSON.stringify({ error: 'invalid_grant', error_description: 'refresh token revoked' }) }); return true; }
      await route.fulfill({ status: 200, headers: J, body: JSON.stringify({ access_token: makeJwt(S, o.client_id), token_type: 'Bearer', expires_in: S.expiresIn, refresh_token: 'RT-1' }) });
      return true;
    }
    if (S.tokenError) { await route.fulfill({ status: 400, headers: J, body: JSON.stringify({ error: S.tokenError, error_description: 'mock' }) }); return true; }
    const last = S.auth[S.auth.length - 1] || {};
    S.pkceOk = crypto.createHash('sha256').update(o.code_verifier || '').digest('base64url') === last.code_challenge && o.code === 'TESTCODE' && o.client_id === last.client_id;
    await route.fulfill({ status: 200, headers: J, body: JSON.stringify({ access_token: makeJwt(S, o.client_id), token_type: 'Bearer', expires_in: S.expiresIn, refresh_token: 'RT-1' }) });
    return true;
  }
  if (/^https:\/\/esi\.evetech\.net\/(latest\/)?markets\/prices/.test(u)) { S.prices++; await route.fulfill({ status: 200, headers: J, body: JSON.stringify(PRICES) }); return true; }
  if (/^https:\/\/esi\.evetech\.net\/universe\/system_(jumps|kills)/.test(u)) { await route.fulfill({ status: 200, headers: J, body: '[]' }); return true; } /* M6 HUD */
  if (/^https:\/\/esi\.evetech\.net\//.test(u)) {
    if (m === 'OPTIONS') { await route.fulfill({ status: 204, headers: CORS }); return true; }
    S.esi.push({ url: u, auth: rq.headers().authorization || '', t: Date.now() });
    if (S.esiAbort) { await route.abort(); return true; }
    if (S.routeStyle === 'old' && !u.includes('/latest/')) { await route.fulfill({ status: 404, headers: J, body: '{"error":"Not Found"}' }); return true; }
    if (S.esi401 > 0) { S.esi401--; await route.fulfill({ status: 401, headers: J, body: '{"error":"token expired"}' }); return true; }
    if (S.esiStatus !== 200) { await route.fulfill({ status: S.esiStatus, headers: J, body: '{"error":"mock"}' }); return true; }
    await route.fulfill({ status: 200, headers: { ...J, 'x-esi-error-limit-remain': '100' }, body: JSON.stringify({ solar_system_id: S.sys }) });
    return true;
  }
  return false;
}

/* ---------- helpers ---------- */
async function until(page, fn, arg, ms = 9000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { try { const v = await page.evaluate(fn, arg); if (v) return v; } catch (_) { /* page is navigating */ } await sleep(60); }
  return false;
}
const me = (page) => page.evaluate(() => window.__nbo.me());
const fast = (page) => page.evaluate(() => { window.__nbo.setPollMs(250); window.__nbo.pollNow(); });
const settle = (page) => until(page, () => window.__nbo.settled(), null, 5000);
async function boot(browser, S, opts = {}) {
  const c = await open(browser, { viewport: opts.viewport, touch: opts.touch, mobile: opts.mobile, blockStorage: opts.blockStorage, mocks: [LOGO_MOCK, PORTRAIT_MOCK], handle: (r, q) => handle(S, r, q) });
  await c.page.goto(opts.url, { waitUntil: 'load' });
  await c.page.waitForFunction(() => window.__nbo);
  return c;
}
async function loginUi(page, cid = CID) {
  await page.click('#acctBtn');
  await page.evaluate(() => { document.getElementById('adv').open = true; });
  await page.fill('#cidIn', cid);
  await page.click('#advSave');
  await page.click('#loginBtn');
  return until(page, () => window.__nbo.me().state === 'in' && window.__nbo.me().sys, null, 12000);
}
const visInfo = (page) => page.evaluate(() => {
  const p = document.getElementById('rangePanel').getBoundingClientRect(), s = document.getElementById('stage').getBoundingClientRect(), open = !document.getElementById('rpBody').hidden, phone = innerWidth <= 700;
  return { padL: !phone && open ? p.right - s.left + 12 : 0, padB: phone && open ? s.bottom - p.top + 8 : 0, W: s.width, H: s.height, left: s.left, top: s.top };
});
async function sysPos(page, name) { return page.evaluate((n) => window.__nbo.screen(window.__nbo.idx(n)), name); }
async function centred(page, name, tol = 3) {
  await settle(page); await sleep(120);
  const v = await visInfo(page), p = await sysPos(page, name);
  const ex = v.padL + (v.W - v.padL) / 2, ey = (v.H - v.padB) / 2;
  return { ok: Math.abs(p.x - ex) <= tol && Math.abs(p.y - ey) <= tol, dx: +(p.x - ex).toFixed(1), dy: +(p.y - ey).toFixed(1) };
}
const rect = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e || e.hidden) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; }, sel);
const msgText = (page) => page.evaluate(() => { const m = window.__nbo.me().msg; return m ? m.text : ''; });
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name), type: 'jpeg', quality: 82 });
async function dragMap(page, dx, dy) {
  const s = await rect(page, '#stage');
  const x0 = s.x + s.w * 0.6, y0 = s.y + s.h * 0.6;
  await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x0 + dx / 2, y0 + dy / 2, { steps: 6 }); await page.mouse.move(x0 + dx, y0 + dy, { steps: 6 }); await page.mouse.up();
  await sleep(150);
}

(async () => {
  /* the test server blanks the published Client ID so the no-ID and baked-ID cases below stay meaningful; the real page is checked in Build */
  const { srv, url } = await serve((html) => html.replace(/"clientId":"[^"]*"/, '"clientId":""'));
  const browser = await chromium.launch();
  const CB = url; /* callback = this page's address, trailing slash included */
  const SETUP = url + '?setup'; /* the Advanced box is for admins; ?setup unlocks it on this browser */
  const src = fs.readFileSync(path.join(ROOT, 'dist', 'index.html'), 'utf8');

  console.log('Build');
  check('no client secret anywhere in the page', !/client_secret/i.test(src) && !/Authorization['"]?\s*:\s*['"]Basic/i.test(src));
  check('page carries the published Client ID (data/config.json)', JSON.parse(/id="nbo-config">([^<]*)</.exec(src)[1]).clientId === 'b4d97134ac434742ae9beb799a91fdcf');

  /* ===================== A. login round trip, desktop ===================== */
  console.log('Login round trip (mocked EVE)');
  let S = newState(), c = await boot(browser, S, { url: SETUP });
  let { page, log } = c;
  check('logged out: button says Log in with EVE, no locate button, no follow row', (await page.textContent('#acctBtn .long')) === 'Log in with EVE' && !(await page.isVisible('#locBtn')) && !(await page.isVisible('#followRow')));
  await page.click('#acctBtn'); await page.click('#loginBtn');
  check('Log in without a Client ID: clear message, Advanced opens, EVE not contacted',
    (await msgText(page)) === 'No Client ID yet.' && (await page.evaluate(() => document.getElementById('adv').open)) && S.auth.length === 0, await msgText(page));
  await page.fill('#cidIn', 'abc'); await page.click('#advSave');
  check('a made-up Client ID is refused with a message', /does not look like a Client ID/.test(await msgText(page)));
  await shot(page, 'NBO-M3-loginbox-noid.jpg');
  await page.keyboard.press('Escape');
  const okIn = await loginUi(page);
  check('login round trip works (SSO redirect, token exchange, session starts)', !!okIn, JSON.stringify(await me(page)));
  const a = S.auth[0] || {}, t = S.token[0] || { body: {}, headers: {} };
  check('authorize request: code flow, S256, every permission (0.17.5), callback = this page incl. trailing slash',
    a.response_type === 'code' && a.code_challenge_method === 'S256' && a.scope === 'esi-location.read_location.v1 esi-characters.read_fatigue.v1 esi-killmails.read_killmails.v1 esi-location.read_ship_type.v1 esi-ui.write_waypoint.v1 esi-fleets.read_fleet.v1 esi-search.search_structures.v1 esi-universe.read_structures.v1' && a.redirect_uri === CB && a.client_id === CID && (a.state || '').length >= 20 && (a.code_challenge || '').length >= 40, JSON.stringify(a).slice(0, 160));
  check('PKCE: SHA-256 of the verifier equals the challenge; code and Client ID sent', S.pkceOk === true);
  check('token request has no secret and no Authorization header', t.body.grant_type === 'authorization_code' && !('client_secret' in t.body) && !t.headers.authorization, JSON.stringify(Object.keys(t.body)));
  check('address bar is cleaned (no code/state left)', !(await page.evaluate(() => location.search)));
  let m = await me(page);
  check('character name (with non-ASCII letters) and ID read from the token', m.name === CHAR_NAME && m.id === CHAR_ID, m.name);
  check('first location: Jita, and the origin follows it', m.sys === 'Jita' && (await page.evaluate(() => window.__nbo.RG.origin === window.__nbo.idx('Jita'))));
  check('the map is centred on you (right of the open Range panel)', (await centred(page, 'Jita')).ok, JSON.stringify(await centred(page, 'Jita')));
  const e0 = S.esi.find((x) => /\/location/.test(x.url)) || {};
  check('first location call: current style route with compatibility date, bearer token',
    e0.url === 'https://esi.evetech.net/characters/' + CHAR_ID + '/location?compatibility_date=2026-12-10&user_agent=NORTH-BLACK-OPS%2F' + VERSION + '%20(unofficial%20fan%20tool)' && /^Bearer eyJ/.test(e0.auth), e0.url);
  check('portrait loads for the pin, the button, the login box and the header',
    await page.evaluate(() => [...document.querySelectorAll('img.pimg')].every((i) => i.complete && i.naturalWidth > 0 && /characters\/2112000001\/portrait/.test(i.currentSrc || i.src))));
  const pin = await rect(page, '#mePin'), jp = await sysPos(page, 'Jita');
  check('portrait pin hangs just above your system', pin && Math.abs((pin.cx) - (jp.x + (await rect(page, '#stage')).x)) < 2 && pin.cy < jp.y + (await rect(page, '#stage')).y - 30, JSON.stringify(pin));
  check('header shows your portrait and name', (await page.isVisible('#acctImg')) && (await page.textContent('#acctNm')) === CHAR_NAME);
  check('Back to my location button and follow row are visible, follow is ticked', (await page.isVisible('#locBtn')) && (await page.isChecked('#followChk')));
  await shot(page, 'NBO-M3-desktop-loggedin.jpg');
  await page.click('#acctBtn'); await sleep(150);
  await shot(page, 'NBO-M3-loginbox-in.jpg');
  await page.keyboard.press('Escape');

  /* ===================== B. location updates + follow ===================== */
  console.log('Live location and follow');
  await fast(page);
  S.sys = SYS('Y-2ANO');
  check('a jump to Y-2ANO is picked up and the origin follows', await until(page, () => window.__nbo.me().sys === 'Y-2ANO' && window.__nbo.RG.origin === window.__nbo.idx('Y-2ANO')), JSON.stringify(await me(page)));
  check('range count follows the new origin (Black Ops JDC V: 44 in range)', await page.evaluate(() => document.getElementById('rpCount').dataset.n === '44'));
  const callsA = S.esi.length; await sleep(1300);
  check('polling continues about every 250 ms in this test (6 s in the real page)', S.esi.length - callsA >= 3, (S.esi.length - callsA) + ' calls in 1.3 s');
  check('first call used the same route each time (route remembered)', S.esi.every((x) => x.url.includes('compatibility_date')));
  /* manual origin turns follow off */
  await page.fill('#origin', 'Amamake'); await page.press('#origin', 'Enter');
  check('choosing your own origin turns "follow my location" off', !(await page.isChecked('#followChk')) && (await me(page)).follow === false);
  S.sys = SYS('Tanoo');
  await until(page, () => window.__nbo.me().sys === 'Tanoo');
  check('with follow off, a jump moves your marker but not your origin', (await page.evaluate(() => window.__nbo.RG.origin === window.__nbo.idx('Amamake'))));
  await page.check('#followChk');
  check('ticking follow again snaps the origin to where you are', await until(page, () => window.__nbo.RG.origin === window.__nbo.idx('Tanoo')));
  check('explicit follow choice is remembered, an automatic switch-off is not', await page.evaluate(() => localStorage.getItem('nbo.follow')) === '1');
  S.sys = SYS('Jita'); await until(page, () => window.__nbo.me().sys === 'Jita');

  /* ===================== C. Back to my location (2D and true space) ===================== */
  console.log('Back to my location');
  await settle(page);
  await dragMap(page, -700, 260);
  await sleep(250);
  m = await me(page);
  check('2D: panned away, button pulses and an edge arrow appears, pin hides', m.off && (await page.evaluate(() => document.getElementById('locBtn').classList.contains('pulse'))) && !!(await rect(page, '#meEdge')) && !(await rect(page, '#mePin')));
  const edge = await rect(page, '#meEdge'), st = await rect(page, '#stage'), vi = await visInfo(page), jp2 = await sysPos(page, 'Jita');
  const cx0 = vi.padL + (vi.W - vi.padL) / 2, cy0 = vi.H / 2, want = Math.atan2(jp2.y - cy0, jp2.x - cx0);
  const got = await page.evaluate(() => parseFloat(getComputedStyle(document.getElementById('meEdge')).getPropertyValue('--a')));
  check('edge arrow sits inside the map and points at you', edge && edge.cx > st.x && edge.cx < st.x + st.w && edge.cy > st.y && edge.cy < st.y + st.h && Math.abs(got - want) < 0.06, 'angle ' + got + ' vs ' + want.toFixed(3));
  await shot(page, 'NBO-M3-offscreen-arrow.jpg');
  await page.click('#locBtn');
  const cen = await centred(page, 'Jita');
  check('2D: Back to my location puts you in the middle of the free map area', cen.ok, JSON.stringify(cen));
  m = await me(page);
  check('...and the pulse, arrow and pin states are back to normal', !m.off && !!(await rect(page, '#mePin')) && !(await rect(page, '#meEdge')));
  /* the edge arrow itself is also a way back */
  await dragMap(page, 900, -300); await sleep(200);
  await page.click('#meEdge');
  check('2D: clicking the edge arrow also returns to your system', (await centred(page, 'Jita')).ok);
  /* zoomed way out: locate zooms in enough to see the system */
  await page.click('#fitBtn'); await settle(page); await sleep(200);
  await page.click('#locBtn');
  check('from the whole-universe view, locate zooms in (about 60 px/ly or more) and centres you', (await centred(page, 'Jita')).ok && (await page.evaluate(() => window.__nbo.M.scale)) >= 59.9);
  /* true space */
  await setView(page, '3d'); await settle(page);
  await dragMap(page, -600, 300); await sleep(200);
  check('true space: off-screen shows the arrow too', (await me(page)).off && !!(await rect(page, '#meEdge')));
  await page.click('#locBtn');
  check('true space: Back to my location centres you', (await centred(page, 'Jita')).ok, JSON.stringify(await centred(page, 'Jita')));
  await shot(page, 'NBO-M3-truespace.jpg');
  await setView(page, '2d'); await settle(page);
  /* closed panel: centre of the whole map */
  await page.click('#rpHead'); await settle(page);
  await dragMap(page, -500, 100); await page.click('#locBtn');
  check('with the Range panel closed you are centred in the whole map', (await centred(page, 'Jita')).ok);
  await page.click('#rpHead');
  /* pan performance with the marker active */
  await page.evaluate(() => { window.__ft = []; let l = performance.now(); const f = (n) => { window.__ft.push(n - l); l = n; window.__raf = requestAnimationFrame(f); }; window.__raf = requestAnimationFrame(f); });
  const sb = await rect(page, '#stage'); await page.mouse.move(sb.x + sb.w * 0.6, sb.y + sb.h * 0.5); await page.mouse.down();
  for (let k = 0; k < 90; k++) await page.mouse.move(sb.x + sb.w * 0.6 + k * 2, sb.y + sb.h * 0.5 + (k % 7), { steps: 1 });
  await page.mouse.up();
  const ft = await page.evaluate(() => { cancelAnimationFrame(window.__raf); return window.__ft.slice(5).sort((a, b) => a - b); });
  console.log('  info  pan frame time with marker active, median ' + ft[Math.floor(ft.length / 2)].toFixed(1) + ' ms, 95th ' + ft[Math.floor(ft.length * 0.95)].toFixed(1) + ' ms');
  check('panning with the marker on stays smooth (headless, no GPU)', ft[Math.floor(ft.length / 2)] < 25, ft[Math.floor(ft.length / 2)].toFixed(1) + ' ms');
  await page.click('#locBtn'); await settle(page);

  /* ===================== D. not on this map ===================== */
  console.log('Wormhole, abyss, unknown');
  S.sys = 31000005; await until(page, () => window.__nbo.me().kind === 'wh'); await sleep(200);
  m = await me(page);
  await settle(page); await sleep(250);
  check('wormhole system (0.17.112): its own map opens with your pin on it, no message', m.kind === 'wh' && !m.msg && !!(await rect(page, '#mePin')) && (await page.evaluate(() => window.__nbo.wh.WH.on && !document.getElementById('locBtn').classList.contains('nofix'))), m.msg && m.msg.text);
  await page.click('#locBtn');
  check('pressing the button stays there and shows the system', await page.evaluate(() => window.__nbo.wh.WH.on && document.getElementById('whSel').textContent.startsWith('Thera')));
  S.sys = 32000007; await until(page, () => window.__nbo.me().kind === 'abyss');
  check('abyssal space: plain message', /abyssal/i.test(await msgText(page)));
  S.sys = 30999999; await until(page, () => window.__nbo.me().kind === 'other');
  check('unknown system id: plain message, nothing breaks', /not on this map/i.test(await msgText(page)));
  S.sys = SYS('Jita'); await until(page, () => window.__nbo.me().sys === 'Jita'); await sleep(200);
  m = await me(page);
  check('back in known space the marker and message return', m.sys === 'Jita' && !m.msg && !!(await rect(page, '#mePin')));

  /* ===================== E. ESI trouble ===================== */
  console.log('ESI trouble');
  S.esiStatus = 503; await until(page, () => window.__nbo.me().msg);
  check('ESI 503: warning with the error number, keeps retrying, keeps last system', /error 503/.test(await msgText(page)) && (await me(page)).sys === 'Jita' && (await me(page)).fails >= 1);
  check('the header button shows a warning dot', await page.isVisible('#acctDot'));
  S.esiStatus = 429; await sleep(600);
  S.esiStatus = 200; await page.evaluate(() => { window.__nbo.setPollMs(250); window.__nbo.pollNow(); });
  check('recovers by itself and clears the warning', await until(page, () => !window.__nbo.me().msg && window.__nbo.me().fails === 0, null, 20000), JSON.stringify((await me(page)).msg));
  S.esiAbort = true; await page.evaluate(() => window.__nbo.pollNow());
  check('ESI unreachable: plain message', await until(page, () => /Cannot reach EVE/.test((window.__nbo.me().msg || {}).text || '')), await msgText(page));
  S.esiAbort = false; await page.evaluate(() => { window.__nbo.setPollMs(250); window.__nbo.pollNow(); });
  await until(page, () => !window.__nbo.me().msg, null, 20000);
  S.esiStatus = 404; await page.evaluate(() => window.__nbo.pollNow());
  check('ESI 404 on both routes (offline character): says so, keeps last known system', await until(page, () => /no location/.test((window.__nbo.me().msg || {}).text || '')) && (await me(page)).sys === 'Jita');
  S.esiStatus = 200; await page.evaluate(() => { window.__nbo.setPollMs(250); window.__nbo.pollNow(); });
  await until(page, () => !window.__nbo.me().msg, null, 20000);
  /* token expiry: refresh, then 401 retry */
  S.token.length = 0; await page.evaluate(() => window.__nbo.expireAccess()); await page.evaluate(() => window.__nbo.pollNow());
  await until(page, () => true); await sleep(500);
  const rf = S.token.find((x) => x.body.grant_type === 'refresh_token');
  check('expired access token is renewed with the refresh token (no secret, no header)', !!rf && rf.body.client_id === CID && rf.body.refresh_token === 'RT-1' && !('client_secret' in rf.body) && !rf.headers.authorization, rf && JSON.stringify(rf.body));
  check('the next ESI call uses the new token', S.esi[S.esi.length - 1].auth !== S.esi[0].auth && !(await msgText(page)));
  S.token.length = 0; S.esi401 = 1; await page.evaluate(() => window.__nbo.pollNow()); await sleep(600);
  check('a 401 from ESI renews the token once and retries successfully', S.token.some((x) => x.body.grant_type === 'refresh_token') && !(await msgText(page)) && (await me(page)).state === 'in');
  /* route fallback */
  S.routeStyle = 'old'; S.esi.length = 0; await page.evaluate(() => window.__nbo.pollNow()); await sleep(500);
  check('if the current-style route is refused, the older /latest/ route is used and remembered', S.esi.length >= 2 && S.esi[0].url.includes('compatibility_date') && S.esi[1].url.includes('/latest/characters/' + CHAR_ID + '/location/') && (await me(page)).route === 1 && !(await msgText(page)), S.esi.map((x) => x.url.slice(0, 60)).join(' | '));
  S.esi.length = 0; await sleep(700);
  check('later polls go straight to the working route', S.esi.length >= 2 && S.esi.every((x) => x.url.includes('/latest/')));
  S.routeStyle = 'new'; await sleep(700);
  /* 403 stops polling */
  S.esiStatus = 403; await page.evaluate(() => window.__nbo.pollNow());
  await until(page, () => window.__nbo.me().stopped);
  m = await me(page);
  const n403 = S.esi.length; await sleep(900);
  check('ESI 403: says the location permission is missing and stops asking', m.stopped && /did not allow/.test(m.msg.text) && /esi-location\.read_location\.v1/.test(m.msg.more) && S.esi.length === n403);
  await shot(page, 'NBO-M3-error-403.jpg');
  S.esiStatus = 200;

  /* ===================== F. logout, reload resumes ===================== */
  console.log('Logout and resume');
  S = newState(); await c.ctx.close();
  c = await boot(browser, S, { url: SETUP }); page = c.page; log = c.log;
  check('start clean', (await me(page)).state === 'out');
  await loginUi(page); await fast(page);
  const nAuth1 = S.auth.length;
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  check('reload resumes the session: renewed with the refresh token, no new login', await until(page, () => window.__nbo.me().state === 'in' && window.__nbo.me().sys === 'Jita', null, 12000) && S.auth.length === nAuth1 && S.token.some((x) => x.body.grant_type === 'refresh_token'));
  check('...and centres you again', (await centred(page, 'Jita')).ok);
  await fast(page);
  await page.click('#acctBtn'); await page.click('#logoutBtn'); await sleep(200);
  m = await me(page);
  check('Log out: state out, tokens gone from memory and storage', m.state === 'out' && !m.hasAccess && !m.hasRefresh && (await page.evaluate(() => localStorage.getItem('nbo.auth'))) === null);
  check('after logout: button, pin, arrow, follow row all gone; origin stays as it was', !(await page.isVisible('#locBtn')) && !(await rect(page, '#mePin')) && !(await rect(page, '#meEdge')) && !(await page.isVisible('#followRow')) && (await page.evaluate(() => window.__nbo.RG.origin === window.__nbo.idx('Jita'))));
  const nEsi = S.esi.length; await sleep(1000);
  check('after logout intel stops asking as well (0.17.98)', await page.evaluate(() => !__nbo.intel.IN.started && !__nbo.intel.IN.feedTimer));
  check('after logout no more requests go to ESI', S.esi.length === nEsi);
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(400);
  check('after logout + reload you stay logged out', (await me(page)).state === 'out');
  /* hidden tab pauses polling */
  await loginUi(page); await fast(page); await sleep(500);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await sleep(400); const nh = S.esi.length; await sleep(1000);
  check('a hidden tab slows down to one check per 30 s but keeps checking (v0.16.1)', S.esi.length === nh && await page.evaluate(() => __nbo.pollTimer()));
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  check('coming back to the tab asks again at once', await until(page, (n) => 1, null) && (await sleep(300), S.esi.length > nh));
  /* refresh token rejected */
  S.refreshFail = true; await page.evaluate(() => { window.__nbo.expireAccess(); window.__nbo.pollNow(); });
  check('refresh token rejected (revoked/expired): logged out with a clear message', await until(page, () => window.__nbo.me().state === 'out' && /login expired/.test((window.__nbo.me().msg || {}).text || '')) && (await page.evaluate(() => localStorage.getItem('nbo.auth'))) === null, await msgText(page));
  await shot(page, 'NBO-M3-error-expired.jpg');
  check('no page errors in the login, poll, logout runs (only the browser notes on deliberate 4xx replies)', realErrors(log).length === 0, realErrors(log).join(' | '));
  check('no requests outside the mocks (EVE login, ESI, portrait, logo)', log.external.filter((u) => !/intel\.northblackops|r2z2\.zkillboard/.test(u)).length === 0, log.external.filter((u) => !/intel\.northblackops|r2z2\.zkillboard/.test(u)).join(' ')); /* intel starts with the login (0.17.98): the harness blocks it here */
  await c.ctx.close();

  /* ===================== G. login failures ===================== */
  console.log('Login failures');
  const cases = [
    ['EVE page: access denied', { authError: 'access_denied' }, /cancelled at EVE/],
    ['EVE page: scope not enabled on the app', { authError: 'invalid_scope' }, /permissions this page asks for/],
    ['EVE page: some other error', { authError: 'server_error' }, /EVE login error: server_error/],
    ['security check (state) does not match', { badState: true }, /security check did not match/],
    ['token endpoint: invalid_grant', { tokenError: 'invalid_grant' }, /rejected the login code/],
    ['token endpoint: invalid_client', { tokenError: 'invalid_client' }, /does not recognise this Client ID/],
    ['token endpoint unreachable', { tokenAbort: true }, /Could not reach EVE's login server/],
    ['token without the location scope', { noScope: true }, /without the location permission/],
    ['token for another app (wrong audience)', { badAud: true }, /could not accept/],
  ];
  for (const [label, patch, rx] of cases) {
    S = newState(); Object.assign(S, patch);
    c = await boot(browser, S, { url: SETUP }); page = c.page;
    await page.click('#acctBtn'); await page.evaluate(() => { document.getElementById('adv').open = true; }); await page.fill('#cidIn', CID); await page.click('#advSave'); await page.click('#loginBtn');
    const got = await until(page, (r) => { const m = window.__nbo.me().msg; return m && new RegExp(r).test(m.text) ? m.text : ''; }, rx.source, 8000);
    const m2 = await me(page);
    check('failure: ' + label + ' - clear message, still logged out, box opens', !!got && m2.state === 'out' && (await page.isVisible('#acct')) && (await page.evaluate(() => !!localStorage.getItem('nbo.auth')) === false), got || JSON.stringify(m2.msg));
    if (label.startsWith('EVE page: scope')) await shot(page, 'NBO-M3-error-scope.jpg');
    check('  ...and no page errors', realErrors(c.log).length === 0, realErrors(c.log).join(' | '));
    await c.ctx.close();
  }
  /* page opened as a file */
  c = await open(browser, { mocks: [LOGO_MOCK] }); page = c.page;
  await page.goto('file://' + path.join(ROOT, 'dist', 'index.html') + '?setup'); await page.waitForFunction(() => window.__nbo);
  await page.click('#acctBtn'); await page.evaluate(() => { document.getElementById('adv').open = true; }); await page.fill('#cidIn', CID); await page.click('#advSave'); await page.click('#loginBtn');
  check('opened as a file: says login needs a web address, map still works', /needs a web address/.test(await msgText(page)) && (await page.evaluate(() => window.__nbo.N)) === 5432 && c.log.external.every((u) => !/login\.eveonline/.test(u)), await msgText(page));
  await c.ctx.close();
  /* storage blocked */
  S = newState(); c = await boot(browser, S, { url: SETUP, blockStorage: true }); page = c.page;
  await page.click('#acctBtn'); await page.evaluate(() => { document.getElementById('adv').open = true; }); await page.fill('#cidIn', CID); await page.click('#advSave'); await page.click('#loginBtn');
  check('storage blocked: tells you, does not leave for EVE', /blocking site storage/.test(await msgText(page)) && S.auth.length === 0, await msgText(page));
  check('storage blocked: page still works, no page errors', (await page.evaluate(() => window.__nbo.N)) === 5432 && c.log.errors.length === 0, c.log.errors.join(' | '));
  await c.ctx.close();

  /* ===================== H. phone ===================== */
  console.log('Phone 390x844');
  S = newState();
  c = await boot(browser, S, { url: SETUP, viewport: { width: 390, height: 844 }, touch: true, mobile: true }); page = c.page;
  check('phone logged out: no horizontal scroll, Log in button on screen', (await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)) && (await rect(page, '#acctBtn')).x + (await rect(page, '#acctBtn')).w <= 390);
  await shot(page, 'NBO-M3-phone-loggedout.jpg');
  await loginUi(page); await fast(page);
  await page.waitForFunction(() => window.__nbo.settled());
  check('phone logged in: header fits, no horizontal scroll', (await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)) && (await rect(page, '#acctBtn')).x + (await rect(page, '#acctBtn')).w <= 390);
  const fb = await rect(page, '#locBtn');
  check('phone: Back to my location button is on the map, top right, not under the Range sheet', fb && fb.x > 300 && fb.y < 300 && fb.x + fb.w <= 390, JSON.stringify(fb));
  check('phone: you are centred above the collapsed Range sheet', (await centred(page, 'Jita', 4)).ok, JSON.stringify(await centred(page, 'Jita', 4)));
  await page.tap('#acctBtn'); await sleep(200);
  const pr = await rect(page, '#acct');
  check('phone: login box fits inside the screen', pr && pr.x >= 0 && pr.x + pr.w <= 390 && pr.y + pr.h <= 844, JSON.stringify(pr));
  await shot(page, 'NBO-M3-phone-loginbox.jpg');
  await page.keyboard.press('Escape'); await sleep(100);
  await page.tap('#rpHead'); await sleep(200);
  check('phone: with the Range sheet open you are centred in the visible part above it', (await (async () => { await page.tap('#locBtn'); return centred(page, 'Jita', 4); })()).ok);
  await shot(page, 'NBO-M3-phone-loggedin.jpg');
  check('phone: no page errors, no outside requests', c.log.errors.filter((e) => !/ERR_FAILED/.test(e)).length === 0 && c.log.external.filter((u) => !/intel\.northblackops|r2z2\.zkillboard/.test(u)).length === 0, c.log.errors.concat(c.log.external).join(' | '));
  await c.ctx.close();

  /* ===================== I. restored session screenshot set, wide layout ===================== */
  S = newState(); S.sys = SYS('Y-2ANO');
  c = await boot(browser, S, { url: SETUP, viewport: { width: 1280, height: 800 } }); page = c.page;
  await loginUi(page); await fast(page);
  await sleep(400); await settle(page); await sleep(300);
  await shot(page, 'NBO-M3-desktop-range.jpg');
  await setView(page, '3d'); await settle(page); await sleep(300);
  await shot(page, 'NBO-M3-desktop-range-3d.jpg');
  await c.ctx.close();

  /* ===================== J. the Advanced box is for admins ===================== */
  console.log('Advanced box: admins only');
  S = newState(); c = await boot(browser, S, { url }); page = c.page;
  await page.click('#acctBtn');
  check('ordinary pilot: no Advanced box in the login box', !(await page.isVisible('#adv')));
  await page.click('#loginBtn'); m = await me(page);
  check('...and "no Client ID" tells them to ask whoever runs the page (no mention of Advanced)', m.msg && m.msg.text === 'No Client ID yet.' && /not set up/.test(m.msg.more) && !/Advanced/.test(m.msg.more) && S.auth.length === 0, JSON.stringify(m.msg));
  await page.goto(SETUP); await page.waitForFunction(() => window.__nbo); await page.click('#acctBtn');
  check('?setup unlocks Advanced on this browser and the address is cleaned', (await page.isVisible('#adv')) && !(await page.evaluate(() => location.search)));
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await page.click('#acctBtn');
  check('...and it stays unlocked after a reload', await page.isVisible('#adv'));
  await page.evaluate(() => { document.getElementById('adv').open = true; }); await page.click('#advLock');
  check('"Hide Advanced" locks it again', !(await page.isVisible('#adv')));
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await page.click('#acctBtn');
  check('...also after a reload', !(await page.isVisible('#adv')));
  await c.ctx.close();

  const baked = await serve((html) => html.replace(/"clientId":"[^"]*"/, '"clientId":"' + CID + '"'));
  S = newState(); c = await boot(browser, S, { url: baked.url }); page = c.page;
  await page.click('#acctBtn'); await page.click('#loginBtn');
  check('Client ID built into the page: an ordinary pilot logs in without ever seeing Advanced',
    !!(await until(page, () => window.__nbo.me().state === 'in' && window.__nbo.me().sys, null, 12000)) && S.auth[0] && S.auth[0].client_id === CID && S.auth[0].redirect_uri === baked.url);
  await page.click('#acctBtn');
  m = await me(page);
  check('0.17.42: the BUILD A BR link is not shown to a pilot who is not in our corporation', !(await page.isVisible('#buildLink')));
  await page.evaluate(() => window.__nbo.ownOrg(12345, 99010468));
  check('0.17.67: a pilot of our alliance in another corporation does not see BUILD A BR', !(await page.isVisible('#buildLink')));
  await page.evaluate((id) => window.__nbo.ownOrg(id), 98335809);
  check('0.17.67: a logged-in pilot of The Northerners (98335809) sees BUILD A BR, no admin needed', (await page.isVisible('#buildLink')) && (await me(page)).admin === false);
  check('...no Advanced and no admin badge for them', !(await page.isVisible('#adv')) && !(await page.isVisible('#whoRole')) && m.admin === false && m.verified === true);
  await c.ctx.close();

  S = newState(); S.name = 'pritch1'; c = await boot(browser, S, { url: baked.url }); page = c.page;
  await page.click('#acctBtn'); await page.click('#loginBtn'); await until(page, () => window.__nbo.me().state === 'in' && window.__nbo.me().sys, null, 12000);
  check('0.17.74 (S8): a pilot who only has the Admin\'s NAME is no Admin; the character ID counts', (await me(page)).name === 'pritch1' && (await me(page)).admin === false);
  await c.ctx.close();
  const adm = await serve((html) => asAdmin(CHAR_ID)(html.replace(/"clientId":"[^"]*"/, '"clientId":"' + CID + '"')));
  S = newState(); S.name = 'pritch1'; c = await boot(browser, S, { url: adm.url }); page = c.page;
  await page.click('#acctBtn'); await page.click('#loginBtn');
  await until(page, () => window.__nbo.me().state === 'in' && window.__nbo.me().sys, null, 12000);
  await page.click('#acctBtn'); await sleep(150);
  check('an admin (character on the list in data/config.json) sees Advanced and an Admin badge', (await page.isVisible('#adv')) && (await page.isVisible('#whoRole')) && (await me(page)).admin === true);
  check('0.17.42: one REPORT tab next to PULSE, opening build.html on its own page', (await page.isVisible('#buildLink')) && (await page.getAttribute('#buildLink', 'href')) === 'build.html' && (await page.getAttribute('#buildLink', 'target')) === '_blank' && (await page.textContent('#buildLink')) === 'REPORT' && (await page.$$('#tabs a')).length === 1);
  await shot(page, 'NBO-M3-admin-box.jpg');
  await page.click('#logoutBtn'); await page.click('#acctBtn'); await sleep(100);
  check('after logging out the Advanced box is hidden again', !(await page.isVisible('#adv')));
  const rv = c.log.requests.filter((r) => /oauth\/revoke/.test(r.url)); check('0.17.74 (S7): log out cancels the login at EVE, once, with the refresh token in the body', rv.length === 1 && rv[0].method === 'POST' && /token=RT-1&client_id=/.test(rv[0].post) && !/RT-1/.test(rv[0].url), JSON.stringify(rv.map((r) => r.post)));
  await c.ctx.close(); adm.srv.close();

  S = newState(); c = await boot(browser, S, { url: baked.url }); page = c.page;
  await page.evaluate(([id, cid]) => localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'RT-1', id, name: 'pritch1', cid })), [CHAR_ID, CID]);
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  const early = await me(page);
  await until(page, () => window.__nbo.me().state === 'in' && window.__nbo.me().sys, null, 12000);
  await page.click('#acctBtn'); await sleep(100); m = await me(page);
  check('editing the saved login to say "pritch1" does not unlock Advanced (name is re-read from EVE\'s token)', !early.admin && m.name === CHAR_NAME && !m.admin && !(await page.isVisible('#adv')), JSON.stringify({ early: early.name, now: m.name }));
  await c.ctx.close(); baked.srv.close();

  await browser.close(); srv.srv ? srv.srv.close() : srv.close();
  const ok = summary();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
