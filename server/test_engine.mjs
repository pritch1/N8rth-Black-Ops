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
  if (u.startsWith('https://api.eve-scout.com/')) return Response.json([{ signature_type: 'wormhole', wh_type: 'E587', max_ship_size: 'xlarge', expires_at: new Date(Date.now() + 7200000).toISOString(), out_system_id: 31000005, out_signature: 'ABC-123', in_system_id: 30000142, in_signature: 'DEF-456' }]);
  if (/autopilot\/waypoint/.test(u)) return new Response(null, { status: 204 });
  return new Response('', { status: 404 });
}
const files = (dir) => fs.readdirSync(path.join(ROOT, dir)).filter((f) => /^\w+\.js$/.test(f)).map((f) => ({ type: 'ESModule', path: dir + '/' + f, contents: fs.readFileSync(path.join(ROOT, dir, f), 'utf8') }));
const mods = (dir) => [...files(dir).sort((a) => (a.path.endsWith('/index.js') ? -1 : 1)), ...files('server')]; /* the start file goes first */
const vars = { CLIENT_IDS: 'client123' };
/* Miniflare refuses a request with a foreign Origin; this small worker in front puts our page's Origin on, then calls the server like Cloudflare does */
const FRONT = 'export default { fetch(r, env) { const h = new Headers(r.headers), to = h.get("X-To"); h.delete("X-To"); h.set("Origin", "https://northblackops.com"); return env[to].fetch(new Request(r.url, { method: r.method, headers: h, body: r.body })); } };';
const STORE = fs.mkdtempSync(path.join(os.tmpdir(), 'nbo-engine-')); /* kept between the two starts below, like Cloudflare keeps it when a server copy is replaced */
const start = () => new Miniflare({ durableObjectsPersist: STORE, workers: [
  { name: 'front', modules: [{ type: 'ESModule', path: 'front.js', contents: FRONT }], compatibilityDate: DATE, serviceBindings: { relay: 'relay', intel: 'intel', probe: 'probe' } },
  { name: 'probe', modules: [{ type: 'ESModule', path: 'probe.js', contents: 'import { intelKills } from "./relay/site.js"; export default { async fetch(r, env) { const t = Math.floor(Date.now() / 1000); return Response.json({ kills: await intelKills(new URL(r.url).pathname === "/link" ? env : {}, t - 7200, t) }); } };' }, ...mods('relay').slice(0)], compatibilityDate: DATE, serviceBindings: { INTEL: 'intel' }, outboundService: eve },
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
  r = await ask('intel', '/api/v1/holes', T.pilot); check('0.17.24: open holes: the real engine reads them outside, once, and keeps them', r.s === 200 && r.j.holes.length === 1 && r.j.holes[0][3] === 30000142 && (await ask('intel', '/api/v1/holes', T.admin)).s === 200 && out.filter((u) => u.includes('eve-scout')).length === 1, say(r)); r = await ask('intel', '/api/v1/holes', T.out); check('...another corporation does not get them', r.s === 403, say(r));
  { /* 0.17.25: the ROAM view. The real database cuts the numbers out of the text; the real private link says who is a Hunter */
    const h = Date.now(), hour = (t) => 'esi_full:' + new Date(t).toISOString().slice(0, 13); await db.exec('CREATE TABLE cap_day (day INTEGER PRIMARY KEY, n INTEGER NOT NULL, data TEXT NOT NULL)'); await db.exec('CREATE TABLE IF NOT EXISTS kill_min (minute INTEGER PRIMARY KEY, n INTEGER NOT NULL, data TEXT NOT NULL)');
    for (const [t, k, j] of [[h, [[30004046, 235, 2, 1]], [[30004046, 153]]], [h - 3600000, [[30000001, 1, 0, 0]], [[30004046, 60]]]]) await db.prepare('INSERT INTO collector_state VALUES(?,?,?)').bind(hour(t), JSON.stringify({ sampledAt: t, kills: k, jumps: j }), 1).run();
    await db.prepare('INSERT INTO kill_min VALUES(?,?,?)').bind(Math.floor(h / 60000), 1, '[[1,2,3]]').run();
    const { capStmt } = await import('../worker/capitals.js'), row = (id) => [id, Math.floor(h / 1000), 30004046, 7, 19722, 22430, 312.4, 1, 5, 55]; for (const i of [1, 2]) await capStmt(db, [row(i)], h).run();
    r = await ask('intel', '/api/v1/hours?sys=30004046', T.pilot); check('0.17.25: 48 hours of one system, cut out by the real database', r.s === 200 && JSON.stringify(r.j.hours) === JSON.stringify([[h - 3600000, 60, 0, 0], [h, 153, 235, 3]]), say(r));
    r = await ask('intel', '/api/v1/hours', T.pilot); check('...this hour and the last', r.s === 200 && r.j.now.sampledAt === h && r.j.was.sampledAt === h - 3600000, say(r)); r = await ask('intel', '/api/v1/recent', T.pilot); check('...the kills of the last hour', r.s === 200 && r.j.kills.length === 1, say(r));
    await db.prepare('INSERT INTO collector_state VALUES(?,?,?)').bind('battles', '{"at":1,"list":[]}', 1).run(); r = await ask('intel', '/api/v1/battles', T.pilot); check('0.17.26: the battles', r.s === 200 && r.j.at === 1, say(r));
    { const { bombStmt } = await import('../worker/bombs.js'); await (await bombStmt(db, [[1, Math.floor(Date.now() / 1000) - 60, 30002691, 50004176, 1, 2, 3, 4, 670, 1, 1, [[7, 24690, 5, 6]]]], Date.now())).run(); r = await ask('intel', '/api/v1/bombs', T.pilot); check('0.17.28: smartbombs', r.s === 200 && r.j.rows.length === 1, say(r)); }
    r = await ask('intel', '/api/v1/capitals', T.pilot); check('capital pilots: Pilot Two is a Hunter, says the relay over the private link', r.s === 200 && r.j.rows.length === 2 && r.j.rows[1][0] === 2, say(r)); r = await ask('intel', '/api/v1/capitals', T.admin); check('...the owner may too', r.s === 200, say(r)); r = await ask('intel', '/api/v1/capitals', T.out); check('...another corporation may not', r.s === 403, say(r)); }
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
  check('the servers asked only EVE and EVE-Scout (pretend ones)', out.length > 0 && out.every((u) => /^https:\/\/(login\.eveonline\.com|esi\.evetech\.net|api\.eve-scout\.com)\//.test(u)), [...new Set(out)].join(' '));
} finally { await mf.dispose(); fs.rmSync(STORE, { recursive: true, force: true }); }
console.log('\n' + pass + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
