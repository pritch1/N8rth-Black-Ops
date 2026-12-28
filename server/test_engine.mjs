/* Runs both servers on Cloudflare's own engine (workerd, through Miniflare), whole, as they are uploaded, with pretend EVE servers.
   The other server tests run in Node, which forgives things the real engine refuses: on 23 Dec 2026 no pilot could log in on the test copy,
   because EVE was called with o.fetcher(...), and every Node test was green. Needs: npm i -g miniflare@4 (and NODE_PATH, see CLAUDE.md). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const { Miniflare, Response } = createRequire(import.meta.url)('miniflare');
const ROOT = path.resolve(import.meta.dirname, '..'), DATE = '2026-08-01'; /* the newest date this Miniflare knows; Cloudflare runs ours with 2026-12-14 */
let pass = 0, fails = 0;
const check = (n, ok, d = '') => { console.log((ok ? '  PASS  ' : '  FAIL  ') + n + (d ? '  (' + d + ')' : '')); ok ? pass++ : fails++; };
const { subtle } = globalThis.crypto, b64u = (x) => Buffer.from(x).toString('base64url');
const kp = await subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pub = await subtle.exportKey('jwk', kp.publicKey);
async function token(id, name, aud = 'client123', scp = ['esi-location.read_location.v1']) {
  const t = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' })) + '.' + b64u(JSON.stringify({ sub: 'CHARACTER:EVE:' + id, name, iss: 'https://login.eveonline.com', aud: [aud, 'EVE Online'], iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 1000, scp }));
  return t + '.' + b64u(await subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, Buffer.from(t)));
}
const S = { keys: true, fleet: false, slow: 0 }, wait = (ms) => new Promise((r) => setTimeout(r, ms)); /* switches of the pretend EVE */
const CORP = { 1: 98335809, 2: 98335809, 4: 777 }, out = [];
async function eve(request) { /* everything the servers ask outside comes here: nothing reaches the internet */
  const u = request.url; out.push(u);
  if (u.includes('/oauth/jwks')) return !S.keys ? new Response('', { status: 503 }) : Response.json({ keys: [{ ...pub, kid: 'k1', alg: 'RS256' }] });
  if (u.includes('/characters/affiliation/')) return Response.json((await request.json()).filter((i) => CORP[i]).map((i) => ({ character_id: i, corporation_id: CORP[i], alliance_id: 500 })));
  if (u.includes('/oauth/token')) { const id = +new URLSearchParams(await request.text()).get('refresh_token').split('-')[1]; return Response.json({ access_token: await token(id, 'Pilot ' + id, 'client123', ['esi-fleets.read_fleet.v1', 'esi-ui.write_waypoint.v1', 'esi-location.read_online.v1', 'esi-location.read_location.v1']), expires_in: 1200, refresh_token: 'refresh-' + id + '-x' }); }
  if (/characters\/\d+\/fleet\//.test(u)) { if (S.slow) { S.asked = true; await wait(S.slow); } return S.fleet ? Response.json({ fleet_id: 900, fleet_boss_id: 2 }) : new Response('', { status: 404 }); }
  if (/characters\/\d+\/online\//.test(u)) return Response.json({ online: true });
  if (/characters\/\d+\/location\//.test(u)) return Response.json({ solar_system_id: 30000142 });
  if (/autopilot\/waypoint/.test(u)) return new Response(null, { status: 204 });
  if (u.startsWith('https://zkillboard.com/api/corporationID/98335809/')) return u.endsWith('/page/1/') ? Response.json([1, 2, 3].map((i) => ({ killmail_id: 5000 + i, killmail_time: '2016-03-04T05:06:07Z', solar_system_id: 30002537, victim: { character_id: 9, corporation_id: i === 3 ? 98335809 : 5, ship_type_id: 587, damage_taken: 10 }, attackers: [{ character_id: 1, corporation_id: 98335809, alliance_id: 77, ship_type_id: 24690, damage_done: 1, final_blow: true }], zkb: { hash: 'ab', totalValue: 1.5e6 } }))) : Response.json([]);
  return new Response('', { status: 404 });
}
const files = (dir) => fs.readdirSync(path.join(ROOT, dir)).filter((f) => /^\w+\.js$/.test(f)).map((f) => ({ type: 'ESModule', path: dir + '/' + f, contents: fs.readFileSync(path.join(ROOT, dir, f), 'utf8') }));
const mods = (dir) => [...files(dir).sort((a) => (a.path.endsWith('/index.js') ? -1 : 1)), ...files('server')]; /* the start file goes first */
const vars = { CLIENT_IDS: 'client123' };
/* Miniflare refuses a request with a foreign Origin; this small worker in front puts our page's Origin on, then calls the server like Cloudflare does */
const FRONT = 'export default { fetch(r, env) { const h = new Headers(r.headers), to = h.get("X-To"); h.delete("X-To"); h.set("Origin", "https://northblackops.com"); return env[to].fetch(new Request(r.url, { method: r.method, headers: h, body: r.body })); } };';
const STORE = fs.mkdtempSync(path.join(os.tmpdir(), 'nbo-engine-')); /* kept between the two starts below, like Cloudflare keeps it when a server copy is replaced */
const start = () => new Miniflare({ durableObjectsPersist: STORE, workers: [
  { name: 'front', modules: [{ type: 'ESModule', path: 'front.js', contents: FRONT }], compatibilityDate: DATE, serviceBindings: { relay: 'relay', intel: 'intel', probe: 'probe', old: 'old' } },
  { name: 'probe', modules: [{ type: 'ESModule', path: 'probe.js', contents: 'import { intelKills } from "./relay/site.js"; export default { async fetch(r, env) { const t = Math.floor(Date.now() / 1000); return Response.json({ kills: await intelKills(new URL(r.url).pathname === "/link" ? env : {}, t - 7200, t) }); } };' }, ...mods('relay').slice(0)], compatibilityDate: DATE, serviceBindings: { INTEL: 'intel' }, outboundService: eve },
  { name: 'old', modules: [{ type: 'ESModule', path: 'old.js', contents: 'import { oldKills } from "./worker/oldkills.js"; import { migrate } from "./worker/store.js"; export default { async fetch(r, env) { await env.DB.prepare("CREATE TABLE IF NOT EXISTS collector_state(key TEXT PRIMARY KEY, value TEXT, updated_at INTEGER)").run(); await migrate(env.DB); const S = await oldKills(env.DB, env); return Response.json({ S, rows: (await env.DB.prepare("SELECT id,t,loss,isk,json_extract(data,\'$.a[0][3]\') AS ship FROM our_kill WHERE id>5000 AND id<5010 ORDER BY id").all()).results }); } };' }, ...files('worker'), ...files('server')], compatibilityDate: DATE, durableObjects: { ROOMS: { className: 'Room', scriptName: 'relay' } }, d1Databases: { DB: 'test' }, outboundService: eve },
  { name: 'relay', modules: mods('relay'), compatibilityDate: DATE, durableObjects: { ROOMS: 'Room' }, serviceBindings: { INTEL: 'intel' }, outboundService: eve, bindings: { ...vars, MEMBER_CORPS: '98335809', CREATORS: '98335809', SHARED_ADMINS: '1', FLEETKEY_SECRET: 'test-secret-0123456789abcdef0123456789abcdef' } },
  { name: 'intel', modules: mods('worker'), compatibilityDate: DATE, durableObjects: { ROOMS: { className: 'Room', scriptName: 'relay' } }, kvNamespaces: { VOICE: 'voice' }, d1Databases: { DB: 'test' }, outboundService: eve, bindings: vars },
] });
let mf = start();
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
  r = await ask('relay', '/roles', T.admin, { op: 'grantHunter', id: 2, name: 'Pilot Two' }); r = await ask('relay', '/r/n8rth/send', T.pilot, { op: 'key', rt: 'refresh-2', cid: 'client123', share: 'on' }); check('Send out: a hunter lets the server set the destination', r.s === 200 && r.j.send.key === true, say(r));
  r = await ask('relay', '/r/n8rth/send', T.admin, { op: 'go', list: [[2, 30000144]] }); check('...and it is set in EVE', r.s === 200 && r.j.pilots.find((p) => p.id === 2).order.st === 'set' && out.some((u) => /waypoint.*30000144/.test(u)), say(r));
  r = await ask('relay', '/feedback', T.pilot, { text: 'a note from the engine test', v: '0.0.0' }); check('a feedback note is taken', r.s === 200, say(r));
  r = await ask('relay', '/r/n8rth/admin', T.admin); check('the Admin page of the room opens', r.s === 200, say(r));
  r = await ask('relay', '/r/n8rth/leave', T.pilot, {}); check('a pilot can leave', r.s === 200, say(r));
  r = await ask('relay', '/r/n8rth/roster', T.out); check('another corporation is refused', r.s === 403 && r.j.error === 'not_corp', say(r));
  r = await ask('relay', '/r/n8rth/roster', T.app); check('a login of another EVE app is refused', r.s === 404, say(r));
  r = await ask('relay', '/r/n8rth/roster'); check('no login: refused', r.s === 404, say(r));
  const db = await mf.getD1Database('DB', 'intel'); await db.exec('CREATE TABLE collector_state (key TEXT PRIMARY KEY, value TEXT, updated_at INTEGER)');
  r = await ask('intel', '/api/v1/health'); check('the intel server starts', r.s === 200 && r.j.ok, say(r));
  { const kv = await mf.getKVNamespace('VOICE', 'intel'), K = 'ab'.repeat(16), pass = 'q'.repeat(40), mp3 = new Uint8Array(3000).fill(9); mp3.set([0x49, 0x44, 0x33]); await kv.put('p:' + Buffer.from(await subtle.digest('SHA-256', new TextEncoder().encode(pass))).toString('hex'), '1');
    const f = (p, o = {}) => mf.dispatchFetch('https://server.example/api/v1/voice/' + p, { ...o, headers: { 'X-To': 'intel', ...(o.headers || {}) } }), auth = { Authorization: 'Bearer ' + pass };
    const a = await f(K + '/friday.mp3', { method: 'PUT', body: mp3, headers: auth }), b = await f(K, { method: 'PUT', body: JSON.stringify({ friday: { m: 1, s: 9, b: [[0, [['It starts with a Muninn.', 0, 2]]]] } }), headers: auth }), c = await f(K), d = await f(K + '/friday.mp3', { headers: { Range: 'bytes=0-1' } });
    check('a recording of the report read aloud goes in and comes out, in pieces too', a.status === 200 && b.status === 200 && (await c.json()).voices.friday.s === 9 && d.status === 206 && (await d.arrayBuffer()).byteLength === 2, [a.status, b.status, c.status, d.status].join()); }
  { const n = Math.floor(Date.now() / 1000) - 5000, u = '/api/v1/story?t0=' + n + '&t1=' + (n + 900) + '&sys=30000207', send = (tok) => mf.dispatchFetch('https://server.example/api/v1/story', { method: 'POST', headers: { 'X-To': 'intel', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: JSON.stringify({ t0: n, t1: n + 900, sys: [30000207], kind: 'vigil', who: 'correspondent', text: 'For a friend of ours.' }) }).then((x) => x.status);
    const no = await send(''), out0 = await send(T.out), yes = await send(T.pilot); r = await ask('intel', u); check('context for a report: on the real engine only a pilot of ours may send it, and it is kept', no === 401 && out0 === 403 && yes === 200 && r.s === 200 && r.j.asked === true && r.j.story === null, [no, out0, yes, say(r)].join(' ')); }
  r = await ask('intel', '/api/v1/summary', T.pilot); check('a pilot of the corporation may read the intel', r.s === 200, say(r));
  await db.exec('CREATE TABLE our_kill (id INTEGER PRIMARY KEY, t INTEGER NOT NULL, sys INTEGER NOT NULL, isk REAL NOT NULL, loss INTEGER NOT NULL, data TEXT NOT NULL)');
  for (const [id, loss, corp] of [[1, 0, 98335809], [2, 0, 5], [3, 1, 98335809]]) await db.prepare('INSERT INTO our_kill VALUES(?,?,?,?,?,?)').bind(id, Math.floor(Date.now() / 1000) - 3600, 30002537, 5e9, loss, JSON.stringify({ v: [1, loss ? corp : 77, 99, 11567, 0], a: [[2, loss ? 77 : corp, 99, 587, 1, 1]] })).run();
  r = await ask('intel', '/api/v1/ours/classes', T.pilot); check('the campaign counters: the real database adds them up and keeps them', r.s === 200 && JSON.stringify(r.j.rows) === '[[0,0,11567,0,1,5000000000],[0,0,11567,1,1,5000000000],[0,1,11567,1,1,5000000000]]' && !!(await db.prepare("SELECT value FROM collector_state WHERE key='campaign'").first()), say(r));
  { const n = Math.floor(Date.now() / 1000), dy = Math.floor(n / 86400); r = await ask('intel', '/api/v1/ours/classes?from=' + (dy - 3) + '&to=' + dy, T.pilot); check('0.17.17: the counters of a campaign, by day', r.s === 200 && r.j.rows.length > 0 && r.j.first > 0, say(r));
    r = await ask('intel', '/api/v1/ours/kills?ships=11567&from=' + (n - 86400) + '&to=' + n, T.pilot); check('...and the kills behind one of them, put together by the real database', r.s === 200 && r.j.kills.length > 0 && r.j.kills[0].length === 8 && r.j.kills[0][7][0] === 1 && r.j.kills[0][5][3] === 11567 && Array.isArray(r.j.kills[0][6]), say(r));
    r = await ask('intel', '/api/v1/ours/kills?loss=1&who=alli&ships=11567,587&from=' + (n - 86400) + '&to=' + n, T.pilot); check('...losses of the alliance', r.s === 200 && Array.isArray(r.j.kills), say(r));
    r = await ask('intel', '/api/v1/ours/kills?ships=11567&from=1&to=' + n, T.out); check('...another corporation gets nothing', r.s === 403, say(r));
    r = await ask('relay', '/r/n8rth/camp', T.pilot); check('0.17.31: no campaign yet; it can be asked for', r.s === 200 && r.j.camp === null, say(r)); }
  r = await ask('probe', '/link'); check('the relay gets a fleet\'s kills from the intel server over the private link', r.s === 200 && r.j.kills && r.j.kills.length === 3 && Array.isArray(r.j.kills[0].v), say(r));
  r = await ask('probe', '/none'); check('...and without that link it hears nothing (here nobody answers at the public address), and says so with null', r.s === 200 && r.j.kills === null, say(r)); while (out.some((u) => /intel\.northblackops\.com/.test(u))) out.splice(out.findIndex((u) => /intel\.northblackops\.com/.test(u)), 1);
  r = await ask('intel', '/api/v1/summary', T.out); check('...another corporation may not', r.s === 403, say(r));
  r = await ask('intel', '/api/v1/summary'); check('...nor somebody without a login', r.s === 401, say(r));
  /* the four faults the reviewer found on 23 Dec 2026 (relay 0.17.27) */
  r = await ask('relay', '/r/n8rth/sync', T.pilot, {}); check('Pilot Two is FC now', r.j.me.fc === true, say(r));
  S.slow = 1500; r = await ask('relay', '/r/n8rth/fleetkey', T.pilot, { rt: 'refresh-2', cid: 'client123' }); check('an FC lets the server read their fleet', r.s === 200, say(r));
  for (let i = 0; i < 80 && !S.asked; i++) await wait(100);
  r = await ask('relay', '/r/n8rth/fleetkey', T.pilot, { stop: true }); check('...and presses Stop while a read is on its way', r.s === 200 && S.asked === true, say(r));
  await wait(2500); r = await ask('relay', '/r/n8rth/sync', T.pilot, {}); check('...the key stays gone when that read ends', r.j.fk && r.j.fk.mine === false, say(r)); S.slow = 0;
  r = await ask('relay', '/r/n8rth/fleetkey', T.pilot, { rt: 'refresh-2', cid: 'client123' }); /* its first read is due in 2 s: it falls into the outage */
  await mf.dispose(); S.keys = false; mf = start(); /* a new server copy, while CCP's key list does not answer */
  r = await ask('relay', '/r/n8rth/sync', T.pilot, {}); check('CCP does not answer: a pilot hears "EVE unreachable" (503), not "no login" (404)', r.s === 503 && r.j.error === 'eve_unreachable', say(r));
  r = await ask('relay', '/shared', T.pilot); check('...the map is not told "not in the corporation" either', r.s === 503, say(r));
  r = await ask('relay', '/feedback', T.pilot, { text: 'note while EVE is down', v: '0.0.0' }); check('...a feedback note still arrives, without the name', r.s === 200, say(r));
  r = await ask('intel', '/api/v1/summary', T.pilot); check('...the intel server says the same', r.s === 503, say(r));
  await wait(3000); S.keys = true;
  r = await ask('relay', '/r/n8rth/sync', T.pilot, {}); check('...and when CCP is back, the FC\'s fleet key is still there', r.s === 200 && r.j.fk.mine === true, say(r));
  r = await ask('old', '/'); check('old kills: the intel server asks the relay, the relay zKillboard, and the database takes them', r.s === 200 && r.j.S.n === 3 && r.j.S.p === 2 && r.j.S.size > 0 && JSON.stringify(r.j.rows.map((x) => [x.id, x.t, x.loss, x.isk, x.ship])) === '[[5001,1457067967,0,1500000,24690],[5002,1457067967,0,1500000,24690],[5003,1457067967,1,1500000,24690]]', say(r));
  r = await ask('old', '/'); check('...and an empty page leads to the month before', r.s === 200 && r.j.S.p === 1 && r.j.S.n === 3, say(r));
  check('the servers asked only the pretend EVE', out.length > 0 && out.every((u) => /^https:\/\/(login\.eveonline\.com|esi\.evetech\.net|zkillboard\.com)\//.test(u)), [...new Set(out)].join(' '));
} finally { await mf.dispose(); fs.rmSync(STORE, { recursive: true, force: true }); }
console.log('\n' + pass + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
