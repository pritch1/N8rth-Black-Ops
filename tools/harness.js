/* Playwright harness: serves dist/ on localhost, blocks every outside request (or answers it from `mocks`),
   and records page errors. M1 has no network calls, so any outside request is a failure. */
const pw = require('playwright').chromium;
/* The browser itself may not leave this computer either: it likes to open a connection to the next page's server before a test can answer for it. */
const SHUT = ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'];
const chromium = { ...pw, launch: (o = {}) => pw.launch({ ...o, args: [...(o.args || []), ...SHUT] }) };
const http = require('http'), fs = require('fs'), path = require('path');

const DIST = path.join(__dirname, '..', 'dist');
let passed = 0, failed = 0;

function check(name, ok, detail) {
  if (ok) { passed++; console.log('  PASS  ' + name + (detail ? '  (' + detail + ')' : '')); }
  else { failed++; console.log('  FAIL  ' + name + (detail ? '  (' + detail + ')' : '')); }
}
function summary() { console.log('\n' + passed + ' passed, ' + failed + ' failed'); return failed === 0; }

function serve(transform) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, rsp) => {
      const rel = req.url.split('?')[0];
      const f = path.join(DIST, rel === '/' ? 'index.html' : rel);
      fs.readFile(f, (e, b) => {
        if (e) { rsp.writeHead(404); rsp.end(); return; }
        rsp.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : f.endsWith('.js') ? 'text/javascript' : f.endsWith('.webmanifest') ? 'application/manifest+json' : f.endsWith('.png') ? 'image/png' : 'application/octet-stream' });
        rsp.end(f.endsWith('.html') && transform ? transform(b.toString('utf8')) : b);
      });
    });
    srv.listen(0, '127.0.0.1', () => resolve({ srv, url: 'http://127.0.0.1:' + srv.address().port + '/' }));
  });
}

/* mocks: [{ match: RegExp, status, body, headers }] for ESI / zKill / R2Z2 in later milestones */
async function open(browser, opts = {}) {
  const ctx = await browser.newContext({
    viewport: opts.viewport || { width: 1280, height: 800 },
    deviceScaleFactor: opts.dpr || 1, hasTouch: !!opts.touch, isMobile: !!opts.mobile,
    serviceWorkers: opts.sw ? 'allow' : 'block', /* M17: the phone-app service worker only where a test asks for it */
  });
  if (!opts.home) await ctx.addInitScript(() => { try { if (!localStorage.getItem('nbo.landed')) localStorage.setItem('nbo.landed', '1'); } catch (_) { /* storage blocked */ } });
  if (opts.blockStorage) await ctx.addInitScript(() => {
    for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, { get() { throw new Error('storage blocked'); } });
  });
  const log = { errors: [], external: [], mocked: [], requests: [] };
  await ctx.route('**/*', async (route) => {
    const rq = route.request(), u = rq.url();
    if (u.startsWith('http://127.0.0.1') || u.startsWith('data:') || u.startsWith('file:')) return route.continue();
    log.requests.push({ url: u, method: rq.method(), headers: rq.headers(), post: rq.postData() });
    /* opts.handle(route, request, log): custom answer (login redirect, token endpoint, changing ESI location); return true if it answered */
    if (opts.handle && await opts.handle(route, rq, log)) { log.mocked.push(u); return; }
    const m = (opts.mocks || []).find((x) => x.match.test(u));
    if (m) { log.mocked.push(u); return route.fulfill({ status: m.status || 200, headers: m.headers || { 'access-control-allow-origin': '*' }, body: (typeof m.body === 'string' || Buffer.isBuffer(m.body)) ? m.body : JSON.stringify(m.body) }); }
    if (/(?:go|intel)\.northblackops\.com\/shared(\?ping=1&role=(trouble|fleet))?$/.test(u)) { log.mocked.push(u); return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: '{"ok":true,"admin":false,"ansi":"","harb":[],"at":0}' }); } /* v0.17.2: an empty alliance list unless a test answers it */
    if (/intel\.northblackops\.com\/api\/v1\/holes$/.test(u)) { log.mocked.push(u); return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify({ at: Date.now(), holes: [] }) }); } /* 0.17.112: no open holes unless a test says so */
    if (/login\.eveonline\.com\/v2\/oauth\/revoke/.test(u)) { log.mocked.push(u); return route.fulfill({ status: 200, body: '' }); } /* 0.17.74: log out cancels the login */
    if (/go\.northblackops\.com\/r\/n8rth\/(sync|leave)/.test(u)) { log.mocked.push(u); return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify({ ok: true, now: Date.now(), op: null, fleet: null, me: { id: 0, name: 'Nobody', admin: false, fc: false, role: 'fleet', view: {} }, roster: [] }) }); } /* 0.17.76: every login is in HUNTERS; for tests about something else */
    log.external.push(u); return route.abort();
  });
  const page = await ctx.newPage();
  /* 0.17.81: pressing the tab that is open folds the panel away. In a test, clicking a tab means "go there", so a tab that is open already is left alone. (test_M17u tries the folding itself, with a finger.) */
  for (const how of ['click', 'tap']) { const real = page[how].bind(page); page[how] = async (sel, o) => { if (/\[data-(tab|sub)=/.test(sel) && await page.evaluate((q) => { const b = document.querySelector(q), p = document.getElementById('rpBody'); return !!b && !!p && b.getAttribute('aria-pressed') === 'true' && !p.hidden; }, sel).catch(() => false)) return; return real(sel, o); }; }
  page.on('pageerror', (e) => log.errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push('console: ' + m.text()); });
  return { ctx, page, log };
}

const LOGO_MOCK = { match: /images\.evetech\.net\/corporations\/98335809\/logo/, headers: { 'content-type': 'image/png' }, body: fs.readFileSync(path.join(__dirname, 'mock_logo.png')) };

/* ESI average prices (M4): the four isotopes plus a decoy type */
const PRICES = [{ type_id: 34, average_price: 5.5, adjusted_price: 5.1 }, { type_id: 16274, average_price: 512.34, adjusted_price: 500 }, { type_id: 17888, average_price: 410.5, adjusted_price: 400 },
  { type_id: 17887, average_price: 650.25, adjusted_price: 640 }, { type_id: 17889, average_price: 120, adjusted_price: 118 }];
const PRICES_MOCK = { match: /esi\.evetech\.net\/(latest\/)?markets\/prices/, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: PRICES };

/* M6: the 2D / true space switch is in the Map tool (0.17.81) */
async function setView(page, mode) {
  const was = await page.isVisible('#win-layers');
  if (!was) await page.click('[data-tool="layers"] .tb');
  await page.click(mode === '3d' ? '#m3d' : '#m2d');
  if (!was) await page.click('[data-tool="layers"] .tb');
}

/* 0.17.74: the page Admin is known by character ID; this makes a test pilot the Admin */
const asAdmin = (id) => (html) => html.replace(/"admins":\[[^\]]*\]/, '"admins":["' + id + '"]');
module.exports = { asAdmin, setView, chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK, PRICES };
