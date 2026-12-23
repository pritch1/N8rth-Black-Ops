/* Runs both servers on Cloudflare's own engine (workerd, through Miniflare), whole, as they are uploaded, with pretend EVE servers.
   The other server tests run in Node, which forgives things the real engine refuses: on 23 Dec 2026 no pilot could log in on the test copy,
   because EVE was called with o.fetcher(...), and every Node test was green. Needs: npm i -g miniflare@4 (and NODE_PATH, see CLAUDE.md). */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const { Miniflare, Response } = createRequire(import.meta.url)('miniflare');
const ROOT = path.resolve(import.meta.dirname, '..'), DATE = '2026-08-01'; /* the newest date this Miniflare knows; Cloudflare runs ours with 2026-12-14 */
let pass = 0, fails = 0;
const check = (n, ok, d = '') => { console.log((ok ? '  PASS  ' : '  FAIL  ') + n + (d ? '  (' + d + ')' : '')); ok ? pass++ : fails++; };
const { subtle } = globalThis.crypto, b64u = (x) => Buffer.from(x).toString('base64url');
const kp = await subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pub = await subtle.exportKey('jwk', kp.publicKey);
async function token(id, name, aud = 'client123') {
  const t = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' })) + '.' + b64u(JSON.stringify({ sub: 'CHARACTER:EVE:' + id, name, iss: 'https://login.eveonline.com', aud: [aud, 'EVE Online'], iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 1000, scp: ['esi-location.read_location.v1'] }));
  return t + '.' + b64u(await subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, Buffer.from(t)));
}
const CORP = { 1: 98335809, 2: 98335809, 4: 777 }, out = [];
async function eve(request) { /* everything the servers ask outside comes here: nothing reaches the internet */
  const u = request.url; out.push(u);
  if (u.includes('/oauth/jwks')) return Response.json({ keys: [{ ...pub, kid: 'k1', alg: 'RS256' }] });
  if (u.includes('/characters/affiliation/')) return Response.json((await request.json()).filter((i) => CORP[i]).map((i) => ({ character_id: i, corporation_id: CORP[i], alliance_id: 500 })));
  return new Response('', { status: 404 });
}
const files = (dir) => fs.readdirSync(path.join(ROOT, dir)).filter((f) => /^\w+\.js$/.test(f)).map((f) => ({ type: 'ESModule', path: dir + '/' + f, contents: fs.readFileSync(path.join(ROOT, dir, f), 'utf8') }));
const mods = (dir) => [...files(dir).sort((a) => (a.path.endsWith('/index.js') ? -1 : 1)), ...files('server')]; /* the start file goes first */
const vars = { CLIENT_IDS: 'client123' };
/* Miniflare refuses a request with a foreign Origin; this small worker in front puts our page's Origin on, then calls the server like Cloudflare does */
const FRONT = 'export default { fetch(r, env) { const h = new Headers(r.headers), to = h.get("X-To"); h.delete("X-To"); h.set("Origin", "https://pritch1.github.io"); return env[to].fetch(new Request(r.url, { method: r.method, headers: h, body: r.body })); } };';
const mf = new Miniflare({ workers: [
  { name: 'front', modules: [{ type: 'ESModule', path: 'front.js', contents: FRONT }], compatibilityDate: DATE, serviceBindings: { relay: 'relay', intel: 'intel' } },
  { name: 'relay', modules: mods('relay'), compatibilityDate: DATE, durableObjects: { ROOMS: 'Room' }, outboundService: eve, bindings: { ...vars, MEMBER_CORPS: '98335809', CREATORS: '98335809', SHARED_ADMINS: '1', FLEETKEY_SECRET: 'test-secret-0123456789abcdef0123456789abcdef' } },
  { name: 'intel', modules: mods('worker'), compatibilityDate: DATE, durableObjects: { ROOMS: { className: 'Room', scriptName: 'relay' } }, d1Databases: { DB: 'test' }, outboundService: eve, bindings: vars },
] });
async function ask(server, p, tok, body) {
  const h = { 'X-To': server }; if (tok) h.Authorization = 'Bearer ' + tok; if (body) h['Content-Type'] = 'application/json';
  const r = await mf.dispatchFetch('https://server.example' + p, { method: body ? 'POST' : 'GET', headers: h, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (_) { /* not JSON */ } return { s: r.status, j, t };
}
const say = (r) => r.s + ' ' + r.t.slice(0, 160);
try {
  const T = { admin: await token(1, 'Page Admin'), pilot: await token(2, 'Pilot Two'), out: await token(4, 'Outsider'), app: await token(1, 'Page Admin', 'another-app') };
  let r = await ask('relay', '/health'); check('the relay starts', r.s === 200 && r.j.ok, say(r));
  r = await ask('relay', '/r/n8rth/sync', T.admin, { report: { role: 'fleet', system: 30000142 } }); check('a pilot of the corporation logs in and is let into N8RTH', r.s === 200 && r.j.roster.some((e) => e.id === 1 && e.sys === 30000142), say(r));
  r = await ask('relay', '/r/n8rth/sync', T.pilot, { report: { role: 'trouble', system: 30000142 } }); check('...a second pilot too', r.s === 200, say(r));
  r = await ask('relay', '/r/n8rth/roster', T.admin); check('...the Admin sees both', r.s === 200 && r.j.roster.length === 2, say(r));
  r = await ask('relay', '/roles', T.admin); check('Users and roles: the Admin sees the pilots', r.s === 200 && Array.isArray(r.j.pilots), say(r));
  r = await ask('relay', '/roles', T.admin, { op: 'grantFC', id: 2, name: 'Pilot Two' }); check('...and can give a role', r.s === 200 && /Pilot Two/.test(r.t), say(r));
  r = await ask('relay', '/shared', T.pilot); check('shared bridges and structures can be read', r.s === 200, say(r));
  r = await ask('relay', '/loc', T.admin); check('the locator answers its owner', r.s === 200, say(r));
  r = await ask('relay', '/feedback', T.pilot, { text: 'a note from the engine test', v: '0.0.0' }); check('a feedback note is taken', r.s === 200, say(r));
  r = await ask('relay', '/r/n8rth/admin', T.admin); check('the Admin page of the room opens', r.s === 200, say(r));
  r = await ask('relay', '/r/n8rth/leave', T.pilot, {}); check('a pilot can leave', r.s === 200, say(r));
  r = await ask('relay', '/r/n8rth/roster', T.out); check('another corporation is refused', r.s === 403 && r.j.error === 'not_corp', say(r));
  r = await ask('relay', '/r/n8rth/roster', T.app); check('a login of another EVE app is refused', r.s === 404, say(r));
  r = await ask('relay', '/r/n8rth/roster'); check('no login: refused', r.s === 404, say(r));
  const db = await mf.getD1Database('DB', 'intel'); await db.exec('CREATE TABLE collector_state (key TEXT PRIMARY KEY, value TEXT, updated_at INTEGER)');
  r = await ask('intel', '/api/v1/health'); check('the intel server starts', r.s === 200 && r.j.ok, say(r));
  r = await ask('intel', '/api/v1/summary', T.pilot); check('a pilot of the corporation may read the intel', r.s === 200, say(r));
  r = await ask('intel', '/api/v1/summary', T.out); check('...another corporation may not', r.s === 403, say(r));
  r = await ask('intel', '/api/v1/summary'); check('...nor somebody without a login', r.s === 401, say(r));
  check('the servers asked only the pretend EVE', out.length > 0 && out.every((u) => /^https:\/\/(login\.eveonline\.com|esi\.evetech\.net)\//.test(u)), [...new Set(out)].join(' '));
} finally { await mf.dispose(); }
console.log('\n' + pass + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
