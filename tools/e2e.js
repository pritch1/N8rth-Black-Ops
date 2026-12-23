/* e2e: the page against the REAL relay code (relay/index.js) in this process, with logins signed by a test key and EVE mocked. Used by
   test_M17o.js and test_M17p.js. `server(u, o)` may answer extra requests of the relay, `client(u, route, rq)` of the page. */
const { open, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..'), CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 25000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(100); } return false; };
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
const { subtle } = globalThis.crypto, b64u = (x) => Buffer.from(x).toString('base64url');
async function e2e({ P, LOC, OWN, browser, url, server, client, scopes = {} }) {
  /* the relay */
  const tmp = path.join(ROOT, 'relay', '.test_e2e_' + process.pid + '.mjs'); process.on('exit', () => fs.rmSync(tmp, { force: true })); /* beside the relay, so its imports work */
  fs.writeFileSync(tmp, fs.readFileSync(path.join(ROOT, 'relay', 'index.js'), 'utf8') + '\nexport { handle };\n');
  const { handle: relay, Room } = await import(pathToFileURL(tmp).href);
  const kp = await subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const pub = await subtle.exportKey('jwk', kp.publicKey);
  const token = async (id) => {
    const t = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1' })) + '.' + b64u(JSON.stringify({ sub: 'CHARACTER:EVE:' + id, name: P[id], iss: 'https://login.eveonline.com', aud: [CFG.clientId, 'EVE Online'], scp: scopes[id] || ['esi-location.read_location.v1'], iat: Math.floor(Date.now() / 1000) - 5, exp: Math.floor(Date.now() / 1000) + 1200 }));
    return t + '.' + b64u(new Uint8Array(await subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, new TextEncoder().encode(t))));
  };
  globalThis.fetch = async (u, o = {}) => (server && await server(String(u), o, token)) || (/oauth\/jwks/.test(u) ? new Response(JSON.stringify({ keys: [{ ...pub, kid: 'k1', alg: 'RS256' }] })) : /affiliation/.test(u) ? new Response(JSON.stringify(JSON.parse(o.body).map((i) => ({ character_id: i, corporation_id: P[i] && !/\\(out\\)/.test(P[i]) ? 98335809 : 555, alliance_id: 99010468 })))) : new Response('', { status: 404 }));
  const stores = new Map(), rooms = new Map(), env = { MEMBER_CORPS: '98335809', CREATORS: '98335809', SHARED_ADMINS: String(OWN), CLIENT_IDS: CFG.clientId, FLEETKEY_SECRET: 'e2e-secret-0123456789abcdef0123456789abcdef' };
  env.ROOMS = { idFromName: (n) => n, get: (n) => { if (!rooms.has(n)) { const s = new Map(); stores.set(n, s); rooms.set(n, new Room({ storage: { setAlarm: async () => {}, getAlarm: async () => null, get: async (k) => structuredClone(s.get(k)), put: async (k, v) => { s.set(k, structuredClone(v)); }, delete: async (k) => s.delete(k), list: async ({ prefix }) => new Map([...s].filter(([k]) => k.startsWith(prefix))) } }, env)); } return rooms.get(n); } };
  const sent = {}; /* what the relay answered to each pilot's roster requests */
  const handle = async (route, rq) => {
    const u = rq.url(), f = (b, s = 200) => route.fulfill({ status: s, headers: J, body: JSON.stringify(b) });
    if (/north-black-ops-relay/.test(u)) {
      if (rq.method() === 'OPTIONS') { await route.fulfill({ status: 204, headers: { ...J, 'access-control-allow-headers': '*, Authorization, X-Room-Key, Content-Type', 'access-control-allow-methods': 'GET,POST' } }); return true; }
      const h = rq.headers(), r = await relay(new Request(u, { method: rq.method(), headers: { Origin: 'https://pritch1.github.io', ...(h.authorization ? { Authorization: h.authorization } : {}), ...(h['x-room-key'] ? { 'X-Room-Key': h['x-room-key'] } : {}) }, body: rq.postData() || undefined }), env);
      const t = await r.text(); if (/\/sync/.test(u) && r.status === 200) { const j = JSON.parse(t); sent[j.me.id] = t; }
      await route.fulfill({ status: r.status, headers: J, body: t }); return true;
    }
    if (client && await client(u, route, rq, token)) return true;
    if (/workers\.dev\//.test(u)) { await f({}, 404); return true; }
    if (/oauth\/token/.test(u)) { const id = +/refresh_token=rt-(\d+)/.exec(rq.postData())[1]; await f({ access_token: await token(id), refresh_token: 'rt-' + id, expires_in: 1199 }); return true; }
    const l = /characters\/(\d+)\/location/.exec(u); if (l) { await f({ solar_system_id: LOC[l[1]] }); return true; }
    if (/characters\/\d+\/?(\?|$)/.test(u)) { await f({ alliance_id: 99010468, corporation_id: 98335809, name: 'x' }); return true; }
    if (/universe\/names/.test(u)) { await f([]); return true; }
    if (/images\.evetech\.net\/characters/.test(u)) { await route.fulfill({ status: 200, headers: { 'content-type': 'image/png' }, body: fs.readFileSync(path.join(__dirname, 'mock_logo.png')) }); return true; }
    return false;
  };
  const all = [];
  const pilot = async (id, opt = {}) => {
    const c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle, home: true, ...opt }); all.push(c);
    await c.ctx.addInitScript(([id, name, cid, hu, alts]) => { if (localStorage.getItem('nbo.auth')) return; localStorage.setItem('nbo.landed', '1'); localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'rt-' + id, id, name, cid })); if (hu) localStorage.setItem('nbo.hunters', JSON.stringify(hu)); if (alts) localStorage.setItem('nbo.alts', JSON.stringify(alts)); }, [id, P[id], CFG.clientId, opt.hu, opt.alts]);
    await c.page.goto(url, { waitUntil: 'load' }); await c.page.waitForFunction(() => window.__nbo);
    c.ok = await until(() => c.page.evaluate(() => __nbo.hunters.HU.st === 'in' && __nbo.shared.SH.loaded), 15000);
    c.poll = async () => { const at = await c.page.evaluate(() => __nbo.hunters.HU.at); await sleep(20); await c.page.evaluate(() => __nbo.hunters.poll()); await until(() => c.page.evaluate((a) => __nbo.hunters.HU.at > a, at)); };
    c.names = () => c.page.evaluate(() => __nbo.hunters.HU.roster.filter((e) => !e.me).map((e) => e.name).sort().join());
    c.body = () => c.page.textContent('#huBody');
    c.settings = async () => { await c.page.evaluate(() => { if (document.getElementById('win-settings').hidden) document.querySelector('.tool[data-tool="settings"] .tb').click(); }); };
    return c;
  };
  return { relay, rooms, stores, env, sent, token, pilot, all };
}
module.exports = { e2e, sleep, until, ROOT, CFG };
