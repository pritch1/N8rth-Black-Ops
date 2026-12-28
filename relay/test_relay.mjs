/* Local test of the relay: real RS256 tokens signed with a test key (served as a mocked CCP JWKS), mocked ESI, Durable Objects in memory.
   Covers the brief Part 8.7 checklist parts that a server can prove. */
import fs from 'node:fs';
import { handle } from './router.js';
import { Room } from './room.js';
import { cardTries, cardEsi, badIds } from './names.js';
import { verifyToken } from './login.js';
import { whereCache as charCache } from '../server/eve.js';
import { readLocate } from './locator.js';
const { subtle } = globalThis.crypto;
let pass = 0, fails = 0;
const check = (n, ok, d = '') => { console.log((ok ? '  PASS  ' : '  FAIL  ') + n + (d ? '  (' + d + ')' : '')); ok ? pass++ : fails++; };
const b64u = (u8) => Buffer.from(u8).toString('base64url');
const kp = await subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pub = await subtle.exportKey('jwk', kp.publicKey);
const evil = await subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
async function token(id, name, opt = {}) {
  const h = b64u(Buffer.from(JSON.stringify({ alg: 'RS256', kid: opt.kid || 'JWT-Signature-Key', typ: 'JWT' })));
  const p = b64u(Buffer.from(JSON.stringify({ sub: 'CHARACTER:EVE:' + id, name, iss: 'https://login.eveonline.com', aud: ['client123', 'EVE Online'], exp: Math.floor(Date.now() / 1000) + (opt.exp ?? 1000), scp: opt.scp || ['esi-location.read_location.v1'] })));
  const sig = new Uint8Array(await subtle.sign('RSASSA-PKCS1-v1_5', (opt.key || kp).privateKey, new TextEncoder().encode(h + '.' + p)));
  return h + '.' + p + '.' + b64u(sig);
}
const CHARS = { 1: { corporation_id: 98335809, alliance_id: 500 }, 2: { corporation_id: 98335809, alliance_id: 500 }, 3: { corporation_id: 98335809, alliance_id: 500 }, 4: { corporation_id: 777, alliance_id: 888 }, 5: { corporation_id: 98335809, alliance_id: 500 } };
let esiCalls = 0;
globalThis.fetch = async (u, opt = {}) => {
  u = String(u);
  if (u.includes('/oauth/jwks')) { globalThis.jwksCalls = (globalThis.jwksCalls || 0) + 1; } if (u.includes('/oauth/jwks')) return new Response(JSON.stringify({ keys: [{ ...pub, kid: 'JWT-Signature-Key', alg: 'RS256' }, { kty: 'EC', kid: 'other' }] }));
  if (u.includes('/universe/names/')) { globalThis.namesCalls = (globalThis.namesCalls || 0) + 1; if (globalThis.esiDown) return new Response('', { status: 502 }); const N = { 30003978: ['P-ZMZV', 'solar_system'], 30003979: ['X"<b>y', 'solar_system'], 29988: ['Proteus', 'inventory_type'], 30003980: ['Q-DOWN', 'solar_system'], 90000001: ['Some Pilot', 'character'] }; if (JSON.parse(opt.body).some((i) => !N[i])) return new Response('{"error":"Ensure all IDs are valid"}', { status: 404 }); return new Response(JSON.stringify(JSON.parse(opt.body).filter((i) => N[i]).map((i) => ({ id: i, name: N[i][0], category: N[i][1] })))); }
  if (u.includes('/characters/affiliation/')) { esiCalls++; if (globalThis.affDown) return new Response('', { status: 502 }); return new Response(JSON.stringify(JSON.parse(opt.body).filter((i) => CHARS[i]).map((i) => ({ character_id: i, ...CHARS[i] })))); } /* 0.17.18 */
  return new Response('', { status: 404 });
};
/* in-memory Durable Objects: one Room per name; "restart" drops the instance but keeps storage */
const stores = new Map(), rooms = new Map();
const mkState = (name) => { if (!stores.has(name)) stores.set(name, new Map()); const s = stores.get(name); return { storage: { get: async (k) => structuredClone(s.get(k)), put: async (k, v) => { s.set(k, structuredClone(v)); }, delete: async (k) => s.delete(k), list: async ({ prefix, limit = Infinity, startAfter = '' }) => new Map([...s].filter(([k]) => k.startsWith(prefix) && k > startAfter).sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(0, limit).map(([k, v]) => [k, structuredClone(v)])), setAlarm: async (t) => { alarms.set(name, t); }, getAlarm: async () => alarms.get(name) ?? null, deleteAlarm: async () => { alarms.delete(name); } } }; };
const alarms = new Map();
const env = { MEMBER_CORPS: '98335809', SHARED_ADMINS: 'admin pilot', CREATORS: '98335809', CLIENT_IDS: 'client123', FLEETKEY_SECRET: 'test-secret-0123456789abcdef0123456789abcdef', ROOMS: { idFromName: (n) => n, get: (n) => { if (!rooms.has(n)) rooms.set(n, new Room(mkState(n), env)); return rooms.get(n); } } };
const ORIGIN = 'https://northblackops.com';
async function call(path, { tok, key, body, method, origin = ORIGIN } = {}) {
  const h = { Origin: origin }; if (tok) h.Authorization = 'Bearer ' + tok; if (key) h['X-Room-Key'] = key;
  const r = await handle(new Request('https://relay.example' + path, { method: method || (body ? 'POST' : 'GET'), headers: h, body: body ? JSON.stringify(body) : undefined }), env);
  let j = null; try { j = await r.json(); } catch (_) { /* empty */ }
  return { s: r.status, j, h: r.headers };
}
const T = { admin: await token(1, 'Admin Pilot'), hunt: await token(2, 'Hunter Pilot'), tm: await token(3, 'Trouble Pilot'), out: await token(4, 'Outsider'), fc: await token(5, 'Fc Pilot') };
/* 0.17.19: roles are set in one place for every room; rooms ask for them every 5 s, so the tests make them ask at once */
const role = async (op, id, o = {}) => { const x = await call('/roles', { tok: o.tok || T.admin, body: { op, id, name: o.name } }); for (const q of rooms.values()) q.siteAt = 0; return x; };

/* N8RTH emptied between the parts of this test: nobody on the roster, no fleet, no op, no Discord, no fleet keys. Roles stay */
function fresh() {
  const q = rooms.get('n8rth'), s = stores.get('n8rth'); if (!q || !q.cfg) return;
  for (const k of ['roster', 'viewers', 'sent', 'rate']) q[k].clear(); if (q.fkTok) q.fkTok.clear(); q.posts = []; q.srvFleet = null; q.fleetSaved = 0; q.forceAt = null;
  for (const k of ['fleet', 'op', 'hook', 'repDay', 'autoReps']) delete q.cfg[k]; q.cfg.settings = {}; q.cfg.audit = []; s.set('cfg', structuredClone(q.cfg)); s.delete('fk'); alarms.delete('n8rth');
}
console.log('Unauthenticated and outsiders get nothing');
let r = await call('/r/n8rth/roster');
check('no login: 404, nothing useful', r.s === 404 && JSON.stringify(r.j) === '{"error":"not_found"}');
r = await call('/r/n8rth/roster', { tok: (await token(1, 'Admin Pilot', { key: evil })) });
check('a token signed by someone else is refused (404)', r.s === 404);
r = await call('/r/n8rth/roster', { tok: await token(1, 'Admin Pilot', { exp: -120 }) });
check('an expired token is refused (404)', r.s === 404);
r = await call('/r/n8rth/roster', { tok: T.admin, origin: 'https://evil.example' });
check('another web site is refused (403)', r.s === 403);

console.log('Share');
fresh();
await role('grantHunter', 2); await role('approve', 3);
for (const [what, path] of [['reading one', 'roster'], ['reporting to one', 'report'], ['making one', 'create']]) { r = await call('/r/backroom/' + path, { tok: T.admin, body: path === 'roster' ? undefined : {} }); check('0.17.25: private rooms are gone: ' + what + ' gives a plain 404', r.s === 404 && !rooms.has('backroom')); }
r = await call('/r/n8rth/report', { tok: T.out, body: { role: 'hunter', system: 30000142 } });
check('an outsider cannot report', r.s === 403 && r.j.error === 'not_corp' && !rooms.get('n8rth').roster.has(4));
await call('/r/n8rth/report', { tok: T.hunt, body: { role: 'hunter', system: 30000001, ship: 11172 } });
await call('/r/n8rth/report', { tok: T.tm, body: { role: 'trouble', system: 30000005 } });
r = await call('/r/n8rth/roster', { tok: T.hunt });
check('a hunter sees approved trouble makers and itself', r.s === 200 && r.j.roster.length === 2 && r.j.roster.some((e) => e.role === 'trouble' && e.sys === 30000005) && r.j.roster.every((e) => e.role === 'trouble' || e.me));
r = await call('/r/n8rth/roster', { tok: T.tm });
check('an approved trouble maker sees the hunter', r.j.roster.length === 2 && r.j.roster.some((e) => e.role === 'hunter' && e.id === 2));
r = await call('/r/n8rth/roster', { tok: T.admin });
check('the Admin sees everyone', r.j.roster.length === 2);
await call('/r/n8rth/roster', { tok: T.admin });
r = await call('/r/n8rth/roster', { tok: T.hunt });
check('"who can see me" counts current viewers allowed to see me (the Admin and the approved trouble maker)', r.j.whoSees.count === 2 && r.j.whoSees.kinds.includes('Admin') && r.j.whoSees.kinds.includes('Trouble maker'), JSON.stringify(r.j.whoSees));

console.log('Hidden, force-see, assigned roles');
await call('/r/n8rth/report', { tok: T.tm, body: { role: 'trouble', system: 30000005, hidden: true } });
r = await call('/r/n8rth/roster', { tok: T.hunt });
check('a HIDDEN pilot keeps reporting but members do not see them', !r.j.roster.some((e) => e.id === 3));
r = await call('/r/n8rth/roster', { tok: T.admin });
check('...nor does the Admin without the override', !r.j.roster.some((e) => e.id === 3));
r = await call('/r/n8rth/roster?force=1', { tok: T.admin });
check('Admin "see hidden pilots" shows them (location kept)', r.j.roster.some((e) => e.id === 3 && e.hidden && e.sys === 30000005));
r = await call('/r/n8rth/roster?force=1', { tok: T.hunt });
check('the override does nothing for a non-admin', !r.j.roster.some((e) => e.id === 3));
r = await call('/r/n8rth/roster', { tok: T.tm });
check('the hidden pilot is told they are hidden and still sees their own entry', r.j.me.hidden === true && r.j.roster.some((e) => e.me));
r = await call('/r/n8rth/admin', { tok: T.admin });
check('using the override is written to the audit trail', r.j.audit.some((a) => /see hidden pilots/.test(a.what)));
await call('/r/n8rth/report', { tok: T.tm, body: { role: 'trouble', system: 30000005 } });
await call('/r/n8rth/report', { tok: T.hunt, body: { role: 'trouble', system: 30000001 } });
r = await call('/r/n8rth/roster', { tok: T.hunt });
check('a pilot who was given Hunter shows as hunter whatever their page says', r.j.me.roleLock === 'hunter' && r.j.roster.find((e) => e.me).role === 'hunter');
await role('revokeHunter', 2);
r = await call('/r/n8rth/roster', { tok: T.hunt });
check('...taken away: back to their own choice at once', r.j.me.roleLock === null && r.j.roster.find((e) => e.me).role === 'trouble');
await call('/r/n8rth/report', { tok: T.hunt, body: { role: 'hunter', system: 30000001 } });
r = await call('/r/n8rth/roster?role=hunter', { tok: T.hunt });
check('HUNTER CANNOT BE CHOSEN: a page that says hunter counts as fleet and is sent nobody else', r.j.me.role === 'fleet' && r.j.roster.length === 1 && r.j.roster[0].me && r.j.roster[0].role === 'fleet', JSON.stringify(r.j.roster));
await role('grantHunter', 2);

console.log('One-call sync (0.13.1)');
r = await call('/r/n8rth/sync', { tok: T.tm, body: { report: { role: 'trouble', system: 30000077 } } });
check('sync reports and returns the roster in one request', r.s === 200 && r.j.roster.some((e) => e.me && e.sys === 30000077));
r = await call('/r/n8rth/sync', { tok: T.tm, body: {} });
check('sync without a report only reads (OFF pilots)', r.s === 200 && r.j.roster.some((e) => e.me && e.sys === 30000077));
r = await call('/r/n8rth/sync', { tok: T.out, body: { report: { role: 'hunter', system: 1 } } });
check('sync still refuses outsiders', r.s === 403 && !('roster' in r.j) && !rooms.get('n8rth').roster.has(4));

console.log('OFF removes at once');
await call('/r/n8rth/leave', { tok: T.hunt, body: {} });
r = await call('/r/n8rth/roster', { tok: T.tm });
check('OFF (leave) removes the hunter at once, seen from another pilot', !r.j.roster.some((e) => e.id === 2));

console.log('Roles');
r = await call('/r/n8rth/admin', { tok: T.fc });
check('a non-admin gets nothing from admin', r.s === 404);
await call('/r/n8rth/report', { tok: T.fc, body: { role: 'hunter', system: 30000009 } });
r = await call('/r/n8rth/roster', { tok: T.fc });
check('before FC: the pilot sees like a hunter', r.j.me.fc === false);
await role('grantFC', 5);
r = await call('/r/n8rth/roster', { tok: T.fc });
check('FC given on the site counts in this room', r.j.me.fc === true && r.j.me.view.all === true);
r = await call('/r/n8rth/admin', { tok: T.admin, body: { op: 'setting', fcSeeAll: false, matrix: { hunter: { hunters: true } } } });
check('the old "Who sees what" and "FC sees everything" switches are gone', r.s === 400 && r.j.error === 'bad_op' && (await call('/r/n8rth/roster', { tok: T.fc })).j.me.view.all === true);
r = await call('/r/n8rth/admin', { tok: T.admin, body: { op: 'grantFC', id: 2 } });
check('a room can no longer give roles of its own', r.s === 400 && r.j.error === 'bad_op');
await role('revokeAllFC');
r = await call('/r/n8rth/roster', { tok: T.fc });
check('"Revoke all FC" works', r.j.me.fc === false);
r = await call('/r/n8rth/admin', { tok: T.admin });
check('the N8RTH audit trail records grants and revokes, never locations', r.j.audit.some((a) => /granted FC/.test(a.what)) && r.j.audit.some((a) => /revoked ALL FC/.test(a.what)) && !JSON.stringify(r.j.audit).includes('3000000'));
r = await call('/r/n8rth/admin', { tok: T.admin });
check('admin view: no locations (an empty rules list, for pages from before)', Array.isArray(r.j.rules) && r.j.rules.length === 0 && !JSON.stringify(r.j).includes('30000005'));

r = await call('/r/n8rth/admin', { tok: T.admin, body: { op: 'addRule', kind: 'char', value: 4, name: 'Outsider' } });
check('allow rules and key changes are gone', r.s === 400 && r.j.error === 'bad_op' && (await call('/r/n8rth/admin', { tok: T.admin, body: { op: 'rotateKey' } })).s === 400);

console.log('Restart');
await call('/r/n8rth/report', { tok: T.hunt, body: { role: 'hunter', system: 30000001 } });
rooms.clear(); /* relay restart: memory gone, storage kept */
r = await call('/r/n8rth/roster', { tok: T.admin });
check('relay restart leaves no pilot data behind (roster empty, room settings kept)', r.s === 200 && r.j.roster.length === 0 && r.j.me.admin === true);
check('stored room data never holds a location', !JSON.stringify([...stores.get('n8rth').values()]).includes('30000001'));

console.log('Limits');
let last = 0; for (let i = 0; i < 45; i++) last = (await call('/r/n8rth/roster', { tok: T.admin })).s;
check('rate limited (429 after 40 calls in 10 s)', last === 429);
check('CORS answers only the tool\'s address', (await call('/health')).h.get('access-control-allow-origin') === ORIGIN);
check('character lookups are cached', esiCalls <= 6, String(esiCalls));
console.log('Stays awake (0.15.2)');
{ const room = rooms.get('n8rth'); check('every request arms the keep-awake timer, so Cloudflare does not hibernate the room and drop the roster', !!room.keep); clearTimeout(room.keep); for (const r of rooms.values()) clearTimeout(r.keep); }
console.log('Security review (0.16.0)');
{
  const big = await handle(new Request('https://relay.example/r/n8rth/sync', { method: 'POST', headers: { Origin: ORIGIN, Authorization: 'Bearer ' + T.admin, 'Content-Length': '5000' }, body: 'x'.repeat(10) }), env);
  check('a body announced over 4000 bytes is refused before it is read', big.status === 413);
  for (const r of rooms.values()) clearTimeout(r.keep);
}
console.log('M17 Ops (0.17.0): shared op, readiness, Discord');
{
  const HOOK = 'https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz_ABCDEFG-123';
  const posts = []; let discordStatus = 204; const f0 = globalThis.fetch;
  globalThis.fetch = async (u, o) => { if (String(u).startsWith('https://discord.com/api/webhooks/')) { posts.push(JSON.parse(o.body)); return new Response(null, { status: discordStatus }); } return f0(u, o); };
  const c = (p, o) => call('/r/n8rth/' + p, o);
  let x; fresh();
  await role('grantFC', 5);
  const blue = Date.now() + 25 * 60000;
  await c('sync', { tok: T.hunt, body: { report: { role: 'hunter', system: 30000142, blue } } });
  await c('sync', { tok: T.tm, body: { report: { role: 'trouble', system: 30000144, blue: null } } });
  x = await c('sync', { tok: T.fc, body: {} });
  const hb = x.j.roster.find((e) => e.id === 2), tb = x.j.roster.find((e) => e.id === 3);
  check('readiness: a pilot\'s blue-timer end travels with the report; FC sees it (null = not shared)', hb && hb.blue === blue && tb && tb.blue === null, JSON.stringify([hb && hb.blue, tb && tb.blue]));
  await c('sync', { tok: T.hunt, body: { report: { role: 'hunter', system: 30000142, blue: Date.now() + 99 * 3600000 } } });
  x = await c('sync', { tok: T.fc, body: {} });
  check('...a silly blue time is capped at 6 hours', x.j.roster.find((e) => e.id === 2).blue <= Date.now() + 6 * 3600000 + 1000);
  check('...and never stored', !JSON.stringify([...stores.get('n8rth').values()]).includes('"blue"'));
  x = await c('op', { tok: T.hunt, body: { target: 30000144, route: [30000142, 30000144] } });
  check('shared op: an ordinary pilot cannot set it (404)', x.s === 404);
  x = await c('op', { tok: T.fc, body: { target: 30000144, route: [30000142, 'x', 30000143, 30000144], ship: 'Black Ops' } });
  check('...an FC can; bad IDs are dropped', x.s === 200 && x.j.op.target === 30000144 && x.j.op.route.join() === '30000142,30000143,30000144', JSON.stringify(x.j));
  x = await c('sync', { tok: T.hunt, body: {} });
  check('...every member sees it with the roster', x.j.op && x.j.op.target === 30000144 && x.j.op.byName === 'Fc Pilot');
  x = await c('admin', { tok: T.admin });
  check('...the audit trail records it without the systems', x.j.audit.some((e) => /set the shared op/.test(e.what)) && !JSON.stringify(x.j.audit).includes('3000014'));
  rooms.get('n8rth').cfg.op.at -= 25 * 3600000;
  x = await c('sync', { tok: T.hunt, body: {} });
  check('...it is forgotten after 24 hours', x.j.op === null);
  await c('op', { tok: T.admin, body: { target: 30000144, route: [] } }); x = await c('op', { tok: T.admin, body: { clear: true } });
  check('...an Admin can set and clear it', x.s === 200 && x.j.op === null);
  x = await c('admin', { tok: T.admin, body: { op: 'setHook', url: 'https://evil.example/api/webhooks/1/abc' } });
  check('Discord: only a real Discord webhook address is accepted', x.s === 400);
  x = await c('admin', { tok: T.fc, body: { op: 'setHook', url: HOOK } });
  check('...only an Admin can set it', x.s === 404);
  x = await c('admin', { tok: T.admin, body: { op: 'setHook', url: HOOK } });
  const ag = await c('admin', { tok: T.admin }), sy = await c('sync', { tok: T.fc, body: {} });
  check('...it is stored but never sent back (Admin sees only "set")', x.s === 200 && ag.j.hook === true && !JSON.stringify(ag.j).includes('abcdefghij') && !JSON.stringify(sy.j).includes('abcdefghij'));
  check('0.17.34: ...and it is encrypted where it is kept', !JSON.stringify([...stores.get('n8rth')]).includes('abcdefghij') && !!stores.get('n8rth').get('cfg').hook.iv);
  x = await c('alert', { tok: T.hunt, body: { kind: 'trouble', key: '3', text: 'x' } });
  check('...an ordinary pilot cannot post alerts (404)', x.s === 404 && posts.length === 0);
  x = await c('alert', { tok: T.fc, body: { kind: 'trouble', key: '3', text: 'Trouble Pilot in Jita @everyone see https://evil.example/x <@123>' } });
  const p = posts[0] || {};
  check('...an FC page posts one alert: no @mentions, no links', x.j.sent === true && posts.length === 1 && p.allowed_mentions && p.allowed_mentions.parse.length === 0 && !/@everyone|https?:|<@123>/.test(p.content) && /Trouble maker in range/.test(p.content), p.content);
  x = await c('alert', { tok: T.admin, body: { kind: 'trouble', key: '3', text: 'again' } });
  check('...the same alert is not posted twice within 15 minutes', x.j.sent === false && x.j.why === 'already_sent' && posts.length === 1);
  await c('admin', { tok: T.admin, body: { op: 'discord', ready: false } });
  x = await c('alert', { tok: T.fc, body: { kind: 'ready', key: 'r', text: 'Fleet ready at 20:15' } });
  check('...an Admin can switch an alert kind off', x.j.sent === false && x.j.why === 'switched_off' && posts.length === 1);
  { const cfg = rooms.get('n8rth').cfg; cfg.hook = HOOK; stores.get('n8rth').set('cfg', structuredClone(cfg)); rooms.get('n8rth').cfg = null; await c('sync', { tok: T.fc, body: {} }); } /* an address from before 0.17.34 */
  check('0.17.34: an address from before is encrypted the first time the room wakes up', !JSON.stringify([...stores.get('n8rth')]).includes('abcdefghij') && !!rooms.get('n8rth').cfg.hook.iv);
  { const s = env.FLEETKEY_SECRET; env.FLEETKEY_SECRET = 'another-secret-0123456789abcdef0123456789'; const y = await c('admin', { tok: T.admin, body: { op: 'testHook' } }); check('...with another secret it cannot be read: said so, nothing sent', y.j.sent === false && y.j.why === 'webhook_unreadable' && posts.length === 1); env.FLEETKEY_SECRET = s; }
  x = await c('admin', { tok: T.admin, body: { op: 'testHook' } });
  check('..."Send test message" works', x.j.sent === true && posts.length === 2 && /Test/.test(posts[1].content));
  for (let i = 0; i < 15; i++) x = await c('alert', { tok: T.fc, body: { kind: 'camp', key: 'c' + i, text: 'camp ' + i } });
  check('...at most 12 posts per room per hour', posts.length === 12 && x.j.why === 'hourly_limit', String(posts.length));
  discordStatus = 404; rooms.get('n8rth').posts = [];
  x = await c('alert', { tok: T.fc, body: { kind: 'camp', key: 'z', text: 'z' } });
  check('...a deleted webhook is reported, not retried', x.j.sent === false && x.j.why === 'webhook_refused');
  x = await c('admin', { tok: T.admin, body: { op: 'clearHook' } });
  check('...and can be removed', x.s === 200 && (await c('admin', { tok: T.admin })).j.hook === false);
  globalThis.fetch = f0;
  for (const r of rooms.values()) clearTimeout(r.keep);
}
console.log('Fleet up / Stand down (0.17.3)');
{
  const c = (p, o) => call('/r/n8rth/' + p, o);
  fresh();
  await role('grantFC', 5);
  await c('sync', { tok: T.hunt, body: { report: { role: 'hunter', system: 30000142, ship: 22430 } } });
  let x = await c('fleet', { tok: T.hunt, body: { action: 'up' } });
  check('fleet: an ordinary pilot cannot start one (404)', x.s === 404);
  x = await c('fleet', { tok: T.hunt });
  check('...nor read the record (404)', x.s === 404);
  x = await c('fleet', { tok: T.fc, body: { action: 'sideways' } });
  check('...an unknown action is refused', x.s === 400);
  x = await c('fleet', { tok: T.fc, body: { action: 'up' } });
  check('...an FC starts it; a pilot already reporting is in it from the start', x.s === 200 && x.j.fleet && x.j.fleet.t1 === 0 && x.j.fleet.pilots.length === 1 && x.j.fleet.pilots[0].ships.join() === '22430' && x.j.fleet.sys.join() === '30000142', JSON.stringify(x.j));
  await c('sync', { tok: T.hunt, body: { report: { role: 'hunter', system: 30000144, ship: 22436 } } });
  await c('sync', { tok: T.tm, body: { report: { role: 'trouble', system: 30000144, ship: 11957, hidden: true } } });
  await c('sync', { tok: T.admin, body: { report: { role: 'hunter', system: 30000144, ship: 22430 } } });
  x = await c('sync', { tok: T.hunt, body: {} });
  check('...every member sees that a fleet is up (no names, no systems)', x.j.fleet && x.j.fleet.t1 === 0 && x.j.fleet.n === 2 && x.j.fleet.byName === 'Fc Pilot' && !('pilots' in x.j.fleet) && !('sys' in x.j.fleet), JSON.stringify(x.j.fleet));
  x = await c('fleet', { tok: T.admin });
  const hp = x.j.fleet.pilots.find((p) => p.id === 2);
  check('...the record keeps every ship a pilot flew and every system, once', hp && hp.ships.join() === '22430,22436' && x.j.fleet.sys.join() === '30000142,30000144', JSON.stringify(x.j.fleet));
  check('...a HIDDEN pilot is left out', !x.j.fleet.pilots.some((p) => p.id === 3));
  check('...peak counts pilots reporting at once (not hidden)', x.j.fleet.peak === 2, String(x.j.fleet.peak));
  { /* 0.17.11: landing times from EVE's last jump */
    const f0 = rooms.get('n8rth').cfg.fleet.t0, j1 = f0 + 5000;
    await c('sync', { tok: T.hunt, body: { report: { role: 'hunter', system: 30000144, ship: 22436, jump: j1 } } });
    await c('sync', { tok: T.hunt, body: { report: { role: 'hunter', system: 30000144, ship: 22436, jump: j1 } } });
    await c('sync', { tok: T.hunt, body: { report: { role: 'hunter', system: 30000144, ship: 22436, jump: f0 - 60000 } } });
    await c('sync', { tok: T.hunt, body: { report: { role: 'hunter', system: 30000144, ship: 22436, jump: Date.now() + 3600000 } } });
    await c('sync', { tok: T.hunt, body: { report: { role: 'hunter', system: 30000144, ship: 22436, jump: 'x' } } });
    await c('sync', { tok: T.tm, body: { report: { role: 'trouble', system: 30000144, ship: 11957, hidden: true, jump: j1 } } });
    x = await c('fleet', { tok: T.admin });
    const jp = x.j.fleet.pilots.find((p) => p.id === 2);
    check('0.17.11 a jump after Fleet up is kept once, with the system (earlier, future and bad times ignored)', jp && JSON.stringify(jp.jumps) === JSON.stringify([[j1, 30000144]]), JSON.stringify(jp));
    check('...a HIDDEN pilot\'s jump is never kept', !x.j.fleet.pilots.some((p) => p.id === 3));
    x = await c('sync', { tok: T.fc, body: {} });
    check('...jump times are not shown on the map roster', !JSON.stringify(x.j.roster || []).includes(String(j1)));
  }
  await c('sync', { tok: T.hunt, body: { report: { role: 'hunter', system: 30000144, ship: 22436, hidden: true } } });
  x = await c('fleet', { tok: T.admin });
  check('...a pilot who switches to HIDDEN is taken out of the record', !x.j.fleet.pilots.some((p) => p.id === 2));
  await c('sync', { tok: T.hunt, body: { report: { role: 'hunter', system: 30000144, ship: 22436 } } });
  const st = stores.get('n8rth').get('cfg');
  check('...the record is stored with the room settings (survives a room restart), without per-pilot systems or blue timers', st.fleet && st.fleet.sys.length === 2 && !JSON.stringify(st.fleet.pilots).includes('3000014') && !JSON.stringify(st).includes('"blue"'));
  await c('sync', { tok: T.fc, body: { report: { role: 'hunter', system: 30000144 } } }); /* no Ship type permission: no ship */
  x = await c('fleet', { tok: T.hunt, body: { action: 'ships', members: [{ id: 2, ship: 11957 }] } });
  check('0.17.6 ships from the EVE fleet list: an ordinary pilot cannot send them (404)', x.s === 404);
  x = await c('fleet', { tok: T.fc, body: { action: 'ships', members: [{ id: 5, ship: 11957 }, { id: 1, ship: 22430 }, { id: 3, ship: 12034 }, { id: 999, ship: 22428 }, { id: 'x', ship: 1 }, { id: 2, ship: -4 }, null] } });
  const sp = x.j && x.j.fleet && x.j.fleet.pilots;
  check('...the FC fills in the ship of a recorded pilot who had none; a ship already known is not doubled', x.s === 200 && x.j.matched === 2 && x.j.added === 1 && sp.find((p) => p.id === 5).ships.join() === '11957' && sp.find((p) => p.id === 1).ships.join() === '22430', JSON.stringify(x.j).slice(0, 300));
  check('...a HIDDEN pilot and a member with no name stay out; bad entries are ignored', !sp.some((p) => p.id === 3 || p.id === 999));
  x = await c('fleet', { tok: T.fc, body: { action: 'ships', members: 'nonsense' } });
  check('...a body without a member list changes nothing', x.s === 200 && x.j.matched === 0 && x.j.added === 0);
  check('...the filled-in ship is stored', stores.get('n8rth').get('cfg').fleet.pilots[5].s.join() === '11957');
  /* 0.17.8: every fleet member is placed from the boss's EVE fleet list */
  x = await c('fleet', { tok: T.fc, body: { action: 'ships', members: [{ id: 77, ship: 22430, sys: 30000144, name: 'Line\u0007 Pilot' }, { id: 2, ship: 11969, sys: 30000150, name: 'Hunter Pilot' }, { id: 3, ship: 12034, sys: 30000144, name: 'Trouble Pilot' }, { id: 78, ship: 22436, sys: 99, name: 'Odd System' }] } });
  check('0.17.8 the EVE fleet list places a member who does not use the tool', x.s === 200 && x.j.placed === 2 && x.j.fleet.pilots.some((p) => p.id === 77 && p.name === 'Line  Pilot'.replace('  ', ' ') || p.id === 77) && x.j.fleet.pilots.find((p) => p.id === 77).ships.join() === '22430' && x.j.fleet.sys.includes(30000144), JSON.stringify(x.j).slice(0, 300));
  let r1 = await c('roster', { tok: T.fc });
  const e77 = r1.j.roster.find((e) => e.id === 77), e2 = r1.j.roster.find((e) => e.id === 2);
  check('...the FC sees them on the map as FLEET, from EVE, with system and ship', !!e77 && e77.eve === true && e77.role === 'fleet' && e77.sys === 30000144 && e77.ship === 22430 && !e77.stale, JSON.stringify(r1.j.roster));
  check('...a pilot reporting live keeps their own entry (not replaced by EVE\'s)', !!e2 && !e2.eve && e2.sys === 30000144);
  check('...a HIDDEN pilot is never placed', !r1.j.roster.some((e) => e.id === 3 && e.eve) && !x.j.fleet.pilots.some((p) => p.id === 3));
  check('...a bad system is not used (no location)', r1.j.roster.find((e) => e.id === 78).sys === 0);
  r1 = await c('roster', { tok: T.hunt });
  check('...a hunter does not see EVE fleet members (FC/Admin only)', !r1.j.roster.some((e) => e.eve));
  check('...EVE fleet locations are not stored (memory only)', !JSON.stringify(stores.get('n8rth').get('cfg')).includes('"eve"'));
  x = await c('fleet', { tok: T.fc, body: { action: 'ships', members: [{ id: 78, ship: 22436, sys: 30000142, name: 'Odd System' }] } });
  r1 = await c('roster', { tok: T.fc });
  check('...a member who left the fleet goes from the map; the record keeps them', !r1.j.roster.some((e) => e.id === 77) && x.j.fleet.pilots.some((p) => p.id === 77) && r1.j.roster.find((e) => e.id === 78).sys === 30000142);
  { const room = rooms.get('n8rth'); room.roster.get(78).at -= 200000; }
  r1 = await c('roster', { tok: T.fc });
  check('...not read for 2.5 minutes: shown greyed', r1.j.roster.find((e) => e.id === 78).stale === true);
  { const room = rooms.get('n8rth'); room.roster.get(78).at -= 500000; }
  r1 = await c('roster', { tok: T.fc });
  check('...not read for 10 minutes: no longer listed', !r1.j.roster.some((e) => e.id === 78));
  const big = Array.from({ length: 300 }, (_, k) => ({ id: 2000000000 + k, ship: 22430, sys: 30000142, name: 'Pilot Name With Long Text ' + k }));
  x = await c('fleet', { tok: T.fc, body: { action: 'ships', members: big } });
  check('...a full fleet list (300 members with names) is accepted', x.s === 200 && x.j.placed >= 290, x.s + ' ' + JSON.stringify(x.j).slice(0, 120));
  x = await c('fleet', { tok: T.fc, body: { action: 'ships', members: [] } });
  x = await c('fleet', { tok: T.hunt, body: { action: 'down' } });
  check('...an ordinary pilot cannot stand it down (404)', x.s === 404);
  x = await c('fleet', { tok: T.admin, body: { action: 'down' } });
  check('...an Admin stands it down; the end time and who ended it are kept', x.s === 200 && x.j.fleet.t1 > 0 && x.j.fleet.endByName === 'Admin Pilot');
  const n0 = x.j.fleet.pilots.length;
  x = await c('fleet', { tok: T.fc, body: { action: 'ships', members: [{ id: 5, ship: 22436 }] } });
  check('0.17.6 ...no ships are taken after Stand down', x.s === 400 && x.j.error === 'no_fleet');
  await c('sync', { tok: T.fc, body: { report: { role: 'hunter', system: 30000150, ship: 22430 } } });
  x = await c('fleet', { tok: T.fc });
  check('...after Stand down nothing more is recorded', x.j.fleet.pilots.length === n0 && !x.j.fleet.sys.includes(30000150));
  x = await c('fleet', { tok: T.fc, body: { action: 'down' } });
  check('...standing down twice is refused', x.s === 400 && x.j.error === 'no_fleet');
  x = await c('admin', { tok: T.admin });
  check('...the audit trail has fleet up and stand down, without systems', x.j.audit.some((e) => e.what === 'fleet up') && x.j.audit.some((e) => /^stand down/.test(e.what)) && !JSON.stringify(x.j.audit).includes('3000014'));
  rooms.get('n8rth').cfg.fleet.t1 -= 25 * 3600000;
  x = await c('fleet', { tok: T.fc });
  check('...the record is forgotten 24 hours after the fleet ended (and dropped from storage)', x.j.fleet === null && !stores.get('n8rth').get('cfg').fleet);
  await c('fleet', { tok: T.fc, body: { action: 'up' } });
  rooms.get('n8rth').cfg.fleet.t0 -= 13 * 3600000;
  x = await c('sync', { tok: T.hunt, body: { report: { role: 'hunter', system: 30000160, ship: 22430 } } });
  check('...a fleet left up ends by itself after 12 hours', x.j.fleet && x.j.fleet.t1 === x.j.fleet.t0 + 12 * 3600000);
  x = await c('fleet', { tok: T.fc });
  check('...and records nothing after that', !x.j.fleet.sys.includes(30000160));
  x = await c('fleet', { tok: T.fc, body: { action: 'forget' } });
  check('...an FC can forget the record at once', x.s === 200 && x.j.fleet === null && !stores.get('n8rth').get('cfg').fleet);
}
console.log('Saved battle reports (0.17.4)');
{
  const c = (p, o) => call('/r/n8rth/' + p, o);
  fresh();
  await role('grantFC', 5);
  const now = Math.floor(Date.now() / 1000), H = 'a'.repeat(40);
  const rep = { t0: now - 3600, t1: now - 1800, kills: [[101, H, 5e8], [102, 'B'.repeat(40), 1e6], ['x', H, 1], [103, 'not a hash!', 3]], sys: [30000142, 'x', 30000142],
    fleet: { byName: 'Fc Pilot', endByName: 'Fc Pilot', peak: 4, sys: [30000142], pilots: [{ id: 2, name: 'Hunter\u0007 Pilot', ships: [22430, 22430, -1], first: (now - 3600) * 1000, last: (now - 1800) * 1000, jumps: [[(now - 3000) * 1000, 30000142], [(now - 3000) * 1000, 'x'], 'junk', [1, 30000142]] }, { id: 'bad' }] }, room: 'n8rth', key: 'a stray key', extra: 'x' };
  let x = await c('rep', { tok: T.hunt, body: rep });
  check('saved reports: an ordinary pilot cannot save one (404)', x.s === 404);
  x = await c('rep', { tok: T.fc, body: { t0: now - 100 * 86400, t1: now - 100 * 86400 + 60, kills: [[1, H, 1]] } });
  check('...a report older than 90 days is refused', x.s === 400 && x.j.error === 'bad_report');
  x = await c('rep', { tok: T.fc, body: { t0: now - 3600, t1: now, kills: [] } });
  check('...a report with no kills and no fleet is refused', x.s === 400);
  x = await c('rep', { tok: T.fc, body: rep });
  check('...an FC saves one and gets a 16-character link ID kept 90 days', x.s === 200 && /^[A-Za-z0-9_-]{16}$/.test(x.j.id) && Math.abs(x.j.until - (Date.now() + 90 * 86400000)) < 5000, JSON.stringify(x.j));
  const id = x.j.id;
  let g = await call('/rep/' + id);
  check('...anyone can read it without a login', g.s === 200 && g.j.t0 === rep.t0 && g.j.byName === 'Fc Pilot');
  check('...bad kills, systems and pilots are dropped; names cleaned; hashes lower case', g.j.kills.length === 2 && g.j.kills[1][1] === 'b'.repeat(40) && g.j.sys.join() === '30000142' && g.j.fleet.pilots.length === 1 && g.j.fleet.pilots[0].name === 'Hunter  Pilot' && g.j.fleet.pilots[0].ships.join() === '22430', JSON.stringify(g.j));
  check('0.17.11 ...landing times are kept with the saved report (bad ones dropped)', JSON.stringify(g.j.fleet.pilots[0].jumps) === JSON.stringify([[(now - 3000) * 1000, 30000142]]), JSON.stringify(g.j.fleet.pilots[0].jumps));
  check('...no room name, room key or stray fields are kept', !JSON.stringify(g.j).includes('n8rth') && !JSON.stringify(g.j).includes('a stray key') && !('extra' in g.j) && !JSON.stringify([...stores.get('__reports').values()]).includes('n8rth'));
  g = await call('/rep/AAAAAAAAAAAAAAAA');
  check('...an unknown ID is 404', g.s === 404);
  g = await call('/rep/' + id, { origin: 'https://evil.example' });
  check('...another web site is refused (403)', g.s === 403);
  g = await call('/rep/' + id, { body: { x: 1 } });
  check('...it cannot be written from outside (POST is 404)', g.s === 404);
  x = await call('/r/n8rth/rep', { tok: T.fc, body: { ...rep, pad: 'x'.repeat(130000) } });
  check('...a body over 120 KB is refused', x.s === 413);
  x = await c('admin', { tok: T.admin });
  check('...the audit trail notes the save', x.j.audit.some((e) => /saved a battle report \(2 kills, fleet of 1\)/.test(e.what)));
  rooms.get('n8rth').cfg.repDay.n = 20;
  x = await c('rep', { tok: T.admin, body: rep });
  check('...at most 20 saves per room per day', x.s === 429 && x.j.error === 'daily_limit');
  const st = stores.get('__reports'); const r0 = st.get('rep:' + id); r0.at -= 91 * 86400000; st.set('rep:' + id, r0); st.set('idx', st.get('idx').map(([x, at]) => [x, x === id ? at - 91 * 86400000 : at]));
  g = await call('/rep/' + id);
  check('...a report older than 90 days is gone', g.s === 404);
  rooms.get('n8rth').cfg.repDay.n = 0;
  x = await c('rep', { tok: T.admin, body: rep });
  check('...and old reports are deleted from storage at the next save', x.s === 200 && !st.has('rep:' + id) && st.has('rep:' + x.j.id) && st.get('idx').length === 1);
}
console.log('FLEET role, join requests, pilots using the tool (0.17.5)');
{
  const c = (p, o) => call('/r/n8rth/' + p, o);
  fresh();
  await role('grantFC', 5); await role('revokeHunter', 2);
  await c('sync', { tok: T.hunt, body: { report: { role: 'fleet', system: 30000142, ship: 22430 } } });
  await c('sync', { tok: T.tm, body: { report: { role: 'trouble', system: 30000144 } } });
  let x = await c('sync', { tok: T.fc, body: {} });
  check('FLEET role: an FC sees fleet pilots with their system', x.j.roster.some((e) => e.id === 2 && e.role === 'fleet' && e.sys === 30000142));
  x = await c('sync', { tok: T.tm, body: {} });
  check('...a trouble maker does not see them', !x.j.roster.some((e) => e.id === 2));
  x = await c('sync', { tok: T.hunt, body: {} });
  check('...a fleet pilot sees only themselves', x.j.roster.length === 1 && x.j.roster[0].me && x.j.me.role === 'fleet');
  check('..."who can see me" counts the FC for a fleet pilot', x.j.whoSees.count === 1 && x.j.whoSees.kinds.includes('FC'), JSON.stringify(x.j.whoSees));
  x = await role('grantFC', 77, { name: 'New\u0007 Fc' });
  check('...FC given by ID keeps the name', x.s === 200 && x.j.pilots.some((p) => p.id === 77 && p.fc && p.name === 'New  Fc'));
  await role('revokeFC', 77); await role('grantHunter', 2);

  x = await call('/shared?ping=1', { tok: T.hunt });
  check('pilots using the tool: a check-in answers small', x.s === 200 && x.j.ok && !('ansi' in x.j));
  await call('/shared', { tok: T.tm });
  x = await call('/shared?seen=1', { tok: T.hunt });
  check('...only the page Admin can read the list (404 for others)', x.s === 404);
  x = await call('/shared?seen=1', { tok: T.admin });
  check('...the Admin sees counts and names, corp, first and last seen; no locations', x.s === 200 && x.j.now >= 2 && x.j.today === x.j.now && x.j.pilots.some((p) => p.id === 2 && p.name === 'Hunter Pilot' && p.corp === 98335809 && p.first && p.last) && !JSON.stringify(x.j).includes('3000014'), JSON.stringify(x.j).slice(0, 200));
  x = await call('/shared?seen=1', { tok: T.out });
  check('...a pilot outside the corporation gets nothing', x.s === 403 && !('pilots' in x.j));
  const ss = stores.get('__shared'), v = ss.get('seen:3'); v.last -= 8 * 86400000; ss.set('seen:3', v); rooms.get('__shared').seenMem.delete(3);
  x = await call('/shared?seen=1', { tok: T.admin });
  check('...a pilot not seen for 7 days is forgotten (and deleted)', !x.j.pilots.some((p) => p.id === 3) && !ss.has('seen:3'));
  const before = [...ss.keys()].length; let writes = 0; const put0 = rooms.get('__shared').state.storage.put; rooms.get('__shared').state.storage.put = async (k, v2) => { writes++; return put0(k, v2); };
  for (let k = 0; k < 5; k++) await call('/shared?ping=1', { tok: T.hunt });
  check('...check-ins are written at most every 5 minutes per pilot', writes === 0 && [...ss.keys()].length === before, String(writes));
  rooms.get('__shared').state.storage.put = put0;
}
console.log('Alliance bridges and structures (0.17.2)');
{
  const S = (tok, body) => call('/shared', { tok, body });
  let x = await call('/shared');
  check('no login: nothing (404)', x.s === 404);
  x = await S(T.out);
  check('0.17.18: a pilot outside the corporation is refused (403 not_corp), with nothing in the answer', x.s === 403 && JSON.stringify(x.j) === '{"error":"not_corp"}');
  x = await S(T.hunt);
  check('an alliance pilot reads the (empty) list, and is not an editor', x.s === 200 && x.j.member === true && x.j.ansi === '' && x.j.harb.length === 0 && x.j.admin === false);
  x = await S(T.hunt, { ansi: '1DQ1-A » T5ZI-S', harb: [[30004759, 'K']] });
  check('...and cannot change it (404)', x.s === 404);
  x = await S(T.admin, { ansi: '1DQ1-A » T5ZI-S\n\u0007bad', harb: [[30004759, 'K'], [1, 'K'], [30000142, 'Z'], [30000144, 'F']] });
  check('the page Admin saves bridges and structures (bad entries dropped)', x.s === 200 && x.j.admin === true && x.j.harb.length === 2 && !/\u0007/.test(x.j.ansi) && x.j.byName === 'Admin Pilot', JSON.stringify(x.j));
  x = await S(T.fc);
  check('every alliance pilot now sees them, on any device', x.s === 200 && x.j.harb.some((h) => h[0] === 30004759 && h[1] === 'K') && /1DQ1-A » T5ZI-S/.test(x.j.ansi));
  rooms.delete('__shared');
  x = await S(T.hunt);
  check('kept on the server (survive a restart)', x.s === 200 && x.j.harb.length === 2);
  /* 0.17.28: blues and enemy bridges, one list for everyone, changed one step at a time */
  check('blues: "never set" is null, so the page can tell it from an empty list', x.j.blues === null && x.j.bluesAt === 0 && Array.isArray(x.j.foe) && x.j.foe.length === 0);
  const now = Date.now(), ids = (l) => l.map((r) => r[0] + r[3]).join();
  x = await S(T.hunt, { blue: { add: [[1, 'a', 'X', 'h']] } }); check('...a pilot who is no Admin cannot set them', x.s === 404);
  x = await S(T.fc, { foe: { add: [[30004759, 30000142]] } }); check('...an FC neither, nor the enemy bridges', x.s === 404);
  x = await S(T.admin, { blue: { add: [[98000001, 'c', 'Test <b>Corp</b>\u0007', 'x'], [98000001, 'c', 'Twice'], [0, 'a', 'Zero'], ['x', 'a', 'Text'], [5, 'z', 'Kind'], null] } });
  check('...the Admin adds one; doubles, bad kinds and control signs are dropped', x.s === 200 && JSON.stringify(x.j.blues) === JSON.stringify([[98000001, 'c', 'Test  b Corp /b', 'h']]) && x.j.harb.length === 2, JSON.stringify(x.j.blues));
  x = await S(T.admin, { blue: { eve: [[101, 'a', 'One'], [102, 'a', 'Two']], at: now } });
  check('...the list read from EVE joins the ones by hand', ids(x.j.blues) === '98000001h,101e,102e' && x.j.bluesAt === now, ids(x.j.blues));
  x = await S(T.admin, { blue: { add: [[7, 'a', 'Phone', 'h']] } });
  check('...one added from another, older page does not undo that', ids(x.j.blues) === '7h,98000001h,101e,102e', ids(x.j.blues));
  x = await S(T.admin, { blue: { eve: [[102, 'a', 'Two'], [103, 'a', 'Three']], at: now + 9e9 } });
  check('...reading EVE again replaces only what came from EVE; a time in the future is ignored', ids(x.j.blues) === '7h,98000001h,102e,103e' && x.j.bluesAt === now, ids(x.j.blues));
  rooms.delete('__shared'); x = await S(T.hunt); check('...every pilot reads them, also after a restart', x.j.blues.length === 4 && x.j.bluesAt === now);
  x = await S(T.admin, { ansi: '1DQ1-A » T5ZI-S', harb: [[30004759, 'K'], [30000144, 'F']] }); const at = x.j.at;
  check('...a bridge save, from this version or an older one, leaves them alone', x.j.blues.length === 4 && x.j.harb.length === 2);
  x = await call('/shared?ping=1', { tok: T.hunt }); check('...the five-minute check-in says when the list last changed, and nothing else', x.j.at === at && Object.keys(x.j).sort().join() === 'at,ok', JSON.stringify(x.j));
  x = await S(T.admin, { blue: { eve: Array.from({ length: 1200 }, (_, k) => [1000 + k, 'a', 'Alliance with quite a long name indeed ' + k]), at: now } });
  check('...1,000 at most, in one message, and those by hand are kept first', x.s === 200 && x.j.blues.length === 1000 && ids(x.j.blues).startsWith('7h,98000001h,1000e'), x.s + ' ' + (x.j.blues || []).length);
  for (const id of [7, 98000001]) x = await S(T.admin, { blue: { del: id } }); x = await S(T.admin, { blue: { eve: [], at: now } });
  check('...all taken off: an empty list, not "never set"', Array.isArray(x.j.blues) && x.j.blues.length === 0);
  x = await S(T.admin, { foe: { add: [[30004759, 30000142], [30000142, 30004759], [30000142, 30000142], [31000005, 30000142], ['a', 1], null] } });
  check('enemy bridges: saved once whichever way round; the same system twice, wormholes and rubbish dropped', JSON.stringify(x.j.foe) === '[[30000142,30004759]]', JSON.stringify(x.j.foe));
  x = await S(T.hunt); check('...every pilot reads them, apart from ours', x.j.foe.length === 1 && !/T5ZI-S.*30000142/.test(x.j.ansi));
  x = await S(T.admin, { foe: { del: [[30004759, 30000142]] } }); check('...and off again', x.j.foe.length === 0 && x.j.blues.length === 0 && x.j.harb.length === 2);
  await Promise.all(Array.from({ length: 15 }, (_, k) => S(T.admin, { blue: { add: [[500 + k, 'a', 'B' + k, 'h']] } }))); x = await S(T.hunt);
  check('fifteen saves at the same moment: all fifteen are kept', x.j.blues.length === 15, String(x.j.blues.length));
  { const a0 = x.j.at; x = await S(T.admin, { blue: { del: 500 } }); const a1 = x.j.at; x = await S(T.admin, { blue: { del: 501 } }); check('...and every save has a later time than the one before', a1 > a0 && x.j.at > a1); }
  x = await S(T.out); check('...a pilot outside the corporation still gets nothing', x.s === 403 && !('blues' in x.j) && !('foe' in x.j));
  check('stored apart from every room', !!stores.get('__shared') && !JSON.stringify(stores.get('n8rth').get('cfg')).includes('30004759'));
  for (const r of rooms.values()) clearTimeout(r.keep);
}
console.log('0.17.10: the alliance room N8RTH (no key)');
{
  const c = (p, o) => call('/r/n8rth/' + p, o);
  stores.delete('n8rth'); clearTimeout((rooms.get('n8rth') || {}).keep); rooms.delete('n8rth'); let x; await role('grantHunter', 2);
  x = await c('sync', { tok: T.hunt, body: { report: { role: 'hunter', system: 30000142 } } });
  check('an alliance pilot is in N8RTH with no key and no link', x.s === 200 && x.j.ok && x.j.me && !x.j.me.admin, JSON.stringify(x.j).slice(0, 200));
  const cfg = stores.get('n8rth').get('cfg');
  check('...N8RTH was made on first use', cfg && cfg.home && cfg.admins.includes(1));
  await c('sync', { tok: T.tm, body: { report: { role: 'trouble', system: 30000144 } } });
  await c('sync', { tok: T.fc, body: { report: { role: 'fleet', system: 30000144 } } });
  await role('unapprove', 3); x = await c('sync', { tok: T.hunt, body: { report: { role: 'hunter', system: 30000142 } } });
  check('...by default a pilot sees only their own pin', x.j.roster.length === 1 && x.j.roster[0].me, JSON.stringify(x.j.roster.map((e) => e.name)));
  x = await c('sync', { tok: T.admin, body: { report: { role: 'hunter', system: 30000142 } } });
  check('...the page Admin is Admin of N8RTH and sees everyone', x.j.me.admin === true && x.j.roster.length === 4, JSON.stringify(x.j.me));
  x = await role('grantFC', 5);
  const y = await c('sync', { tok: T.fc, body: { report: { role: 'fleet', system: 30000144 } } });
  check('...the Admin makes a pilot FC once; the FC sees everyone', x.s === 200 && y.j.me.fc === true && y.j.roster.length === 4);
  x = await c('sync', { tok: T.out, body: { report: { role: 'hunter', system: 30000142 } } });
  check('0.17.18: a pilot outside the corporation is not let in and does not wait either', x.s === 403 && x.j.error === 'not_corp' && !rooms.get('n8rth').roster.has(4));
  x = await c('sync', { tok: T.hunt, key: 'wrong key 999', body: { report: { role: 'hunter', system: 30000142 } } });
  check('...a stray key does not matter in N8RTH', x.s === 200);
}
console.log('0.17.9: the server reads the EVE fleet itself (fleet key)');
{
  const c = (p, o) => call('/r/n8rth/' + p, o), room = () => rooms.get('n8rth');
  const F = { tokCalls: [], rts: { 'rt-boss-1': 5 }, boss: 5, inFleet: true, members: [{ character_id: 5, ship_type_id: 22430, solar_system_id: 30000142 }, { character_id: 88, ship_type_id: 12038, solar_system_id: 30000144 }], esiAuth: [] };
  const f0 = globalThis.fetch;
  globalThis.fetch = async (u, o = {}) => {
    u = String(u);
    if (u.includes('/v2/oauth/token')) {
      const q = new URLSearchParams(o.body); F.tokCalls.push(q.get('refresh_token'));
      const id = F.rts[q.get('refresh_token')]; if (!id) return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
      delete F.rts[q.get('refresh_token')]; const nrt = 'rt-boss-' + (F.tokCalls.length + 1); F.rts[nrt] = id; /* EVE rotates */
      return new Response(JSON.stringify({ access_token: await token(id, id === 5 ? 'Fc Pilot' : 'Admin Pilot', { scp: F.noScope ? ['esi-location.read_location.v1'] : ['esi-fleets.read_fleet.v1'] }), expires_in: 1199, refresh_token: nrt }));
    }
    if (/characters\/\d+\/fleet\//.test(u)) { F.esiAuth.push((o.headers || {}).Authorization || ''); F.fleetReads = (F.fleetReads || 0) + 1; return F.inFleet ? new Response(JSON.stringify({ fleet_id: F.fid || 4242, role: 'fleet_commander', ...(F.bossId ? { fleet_boss_id: F.bossId } : {}) })) : new Response('{}', { status: 404 }); }
    if (u.includes('/api/v1/ours/full')) { F.intel = (F.intel || 0) + 1; if (F.intelDown) return new Response('', { status: 503 }); const q = new URL(u).searchParams; return new Response(JSON.stringify({ from: +q.get('from'), to: +q.get('to'), alliance: 500, kills: (F.kills || []).filter((k) => k.t >= +q.get('from') && k.t <= +q.get('to')) })); }
    if (/fleets\/\d+\/members\//.test(u)) { F.memberReads = (F.memberReads || 0) + 1; const id = +/CHARACTER:EVE:(\d+)/.exec(Buffer.from(String((o.headers || {}).Authorization).split('.')[1], 'base64url').toString())[1]; return id === F.boss ? new Response(JSON.stringify(F.members)) : new Response('{}', { status: 403 }); }
    if (u.includes('/universe/names/')) { F.names = (F.names || 0) + 1; return new Response(JSON.stringify(JSON.parse(o.body).map((id) => ({ id, name: id === 88 ? 'Line Eighty' : 'P' + id, category: 'character' })))); }
    return f0(u, o);
  };
  let x = await c('fleetkey', { tok: T.hunt, body: { rt: 'rt-boss-1', cid: 'client123' } });
  check('fleet key: an ordinary pilot cannot give one (404)', x.s === 404);
  x = await c('fleetkey', { tok: T.fc, body: { rt: 'rt-unknown', cid: 'client123' } });
  check('...a key EVE does not accept is refused', x.s === 400 && x.j.error === 'revoked', JSON.stringify(x.j));
  x = await c('fleetkey', { tok: T.fc, body: { rt: 'rt-boss-1', cid: 'other-app' } });
  check('...a key for another EVE app is refused', x.s === 400 && x.j.error === 'bad_key');
  F.rts['rt-admin-1'] = 1;
  x = await c('fleetkey', { tok: T.fc, body: { rt: 'rt-admin-1', cid: 'client123' } });
  check('...a key for another character is refused (an FC cannot give someone else\'s)', x.s === 400 && x.j.error === 'wrong_character', JSON.stringify(x.j));
  F.noScope = true; F.rts['rt-nofleet'] = 5;
  x = await c('fleetkey', { tok: T.fc, body: { rt: 'rt-nofleet', cid: 'client123' } });
  check('...a key without the fleet permission is refused', x.s === 400 && x.j.error === 'no_fleet_scope', JSON.stringify(x.j)); F.noScope = false;
  x = await c('fleetkey', { tok: T.fc, body: { rt: 'rt-boss-1', cid: 'client123' } });
  const st = stores.get('n8rth').get('fk');
  check('...an FC gives their own fleet key: kept encrypted, never in plain text', x.s === 200 && x.j.fk === true && st && st[5] && !JSON.stringify(stores.get('n8rth')).includes('rt-boss') && st[5].c && st[5].iv, JSON.stringify(st));
  check('...the key is not in the room settings and never sent to a page', !JSON.stringify(stores.get('n8rth').get('cfg')).includes(st[5].c));
  let r = await c('roster', { tok: T.fc });
  check('...the FC sees that the server holds their key; hunters see nothing about it', r.j.fk && r.j.fk.mine === true && r.j.fk.names.join() === 'Fc Pilot' && !JSON.stringify(r.j).includes(st[5].c) && (await c('roster', { tok: T.hunt })).j.fk === undefined);
  { const box = st[5]; const swapped = { ...st, 1: { ...box, name: 'x' } }; stores.get('n8rth').set('fk', swapped); room().fkTok.clear(); let bad = false; try { await room().fkAccess(1, swapped[1]); } catch (_) { bad = true; } check('...an encrypted key copied to another character cannot be opened', bad); stores.get('n8rth').set('fk', st); }
  x = await c('fleet', { tok: T.admin, body: { action: 'up' } });
  check('Fleet up (by anyone FC/Admin) wakes the server reader', x.s === 200 && alarms.get('n8rth') > Date.now() - 1000);
  room().fkTok.clear(); await room().alarm();
  r = await c('roster', { tok: T.admin });
  const e88 = r.j.roster.find((e) => e.id === 88);
  check('...the server reads the boss\'s EVE fleet with no page open: every member on FC/Admin maps', !!e88 && e88.eve && e88.name === 'Line Eighty' && e88.sys === 30000144 && e88.ship === 12038, JSON.stringify(r.j.roster));
  check('...and in the fleet record', (await c('fleet', { tok: T.admin })).j.fleet.pilots.some((p) => p.id === 88));
  check('...the status says when and how many (FC/Admin)', r.j.fk.srv && r.j.fk.srv.n === 2 && r.j.fk.srv.by === 'Fc Pilot' && !r.j.fk.srv.err, JSON.stringify(r.j.fk));
  check('...it wakes again a minute later while the fleet is up', alarms.get('n8rth') - Date.now() > 50000);
  check('...EVE\'s new refresh token is kept (encrypted) and the old one is not reused', !JSON.stringify(stores.get('n8rth').get('fk')).includes('rt-boss') && stores.get('n8rth').get('fk')[5].c !== st[5].c);
  const nTok = F.tokCalls.length; await room().alarm();
  check('...the access token is reused while valid (no new login each minute); names are looked up once', F.tokCalls.length === nTok && F.names === 1, F.tokCalls.length + ' ' + F.names);
  F.boss = 1; await room().alarm(); r = await c('roster', { tok: T.admin });
  check('...when the key holder is not boss, the status says so', /not fleet boss/.test(r.j.fk.srv.err), JSON.stringify(r.j.fk.srv)); F.boss = 5;
  room().fkTok.clear(); F.rts = {}; await room().alarm(); r = await c('roster', { tok: T.admin });
  check('...a key EVE revoked is deleted and logged', !stores.get('n8rth').get('fk')[5] && /key no longer works/.test(r.j.fk.srv.err) && stores.get('n8rth').get('cfg').audit.some((a) => /fleet key removed/.test(a.what || JSON.stringify(a))), JSON.stringify(r.j.fk.srv));
  F.rts['rt-boss-9'] = 5; await c('fleetkey', { tok: T.fc, body: { rt: 'rt-boss-9', cid: 'client123' } });
  x = await c('fleetkey', { tok: T.fc, body: { stop: true } });
  check('Stop deletes the key at once', x.s === 200 && x.j.fk === false && !stores.get('n8rth').get('fk')[5]);
  F.rts['rt-boss-10'] = 5; await c('fleetkey', { tok: T.fc, body: { rt: 'rt-boss-10', cid: 'client123' } });
  { const ks = stores.get('n8rth').get('fk'); ks[5].used = Date.now() - 31 * 86400000; stores.get('n8rth').set('fk', ks); }
  await room().alarm();
  check('a key unused for 30 days is deleted', !stores.get('n8rth').get('fk')[5]);
  console.log('0.17.14 (item 45): fleets start, stand down and save their report by themselves');
  {
    const a = (p, o) => call('/r/n8rth/' + p, o), ar = () => rooms.get('n8rth');
    fresh();
    await role('grantFC', 5);
    F.inFleet = false; F.rts['rt-auto-1'] = 5; F.fleetReads = 0;
    let y = await a('fleetkey', { tok: T.fc, body: { rt: 'rt-auto-1', cid: 'client123' } });
    check('giving a fleet key starts watching at once (no fleet up needed)', y.s === 200 && alarms.get('n8rth') > Date.now() - 1000 && alarms.get('n8rth') - Date.now() < 5000);
    ar().fkTok.clear(); await ar().alarm();
    check('...no EVE fleet: nothing starts; it looks again in about 2 minutes', !stores.get('n8rth').get('cfg').fleet && alarms.get('n8rth') - Date.now() > 100000 && F.fleetReads === 1);
    F.inFleet = true; F.bossId = 1; F.memberReads = 0; await ar().alarm();
    check('...the key holder is in a fleet but EVE says someone else is boss: nothing starts, the member list is not even asked for', !stores.get('n8rth').get('cfg').fleet && F.memberReads === 0);
    F.bossId = 5; await ar().alarm();
    let cfg = stores.get('n8rth').get('cfg'), r2 = await a('roster', { tok: T.admin });
    check('...the key holder is boss: the fleet record starts by itself and the whole EVE fleet is placed', cfg.fleet && cfg.fleet.auto && cfg.fleet.t1 === 0 && cfg.fleet.pilots[88] && r2.j.fleet && r2.j.fleet.auto === true && r2.j.roster.some((e) => e.id === 88 && e.eve), JSON.stringify(cfg.fleet).slice(0, 200));
    check('...written to the audit trail, and it now reads every minute', cfg.audit.some((x) => /fleet up \(automatic: Fc Pilot/.test(x.what)) && alarms.get('n8rth') - Date.now() < 65000 && alarms.get('n8rth') - Date.now() > 50000);
    F.fid = 777; await ar().alarm();
    check('...the boss forms a NEW fleet: the old record does not take the new fleet\'s pilots', !stores.get('n8rth').get('cfg').fleet.t1 && stores.get('n8rth').get('cfg').fleet.miss === 1); F.fid = 0; await ar().alarm();
    check('...back in the same fleet: the count of missed reads goes back to 0', stores.get('n8rth').get('cfg').fleet.miss === 0);
    const tNow = Math.floor(Date.now() / 1000);
    F.kills = [{ id: 9001, t: tNow, s: 30000144, isk: 250000000, h: 'abc123', v: [7777, 1, 99, 587, 100], a: [[88, 98335809, 500, 12038, 100, 1]] }, { id: 9002, t: tNow, s: 30009999 - 9000, isk: 5, h: 'def', v: [1234, 1, 2, 3, 4], a: [[4321, 1, 2, 3, 4, 1]] }];
    F.inFleet = false; await ar().alarm(); await ar().alarm();
    check('...EVE says the fleet is gone twice: still up (EVE can hiccup)', !stores.get('n8rth').get('cfg').fleet.t1);
    F.esiDown = true; const f1 = globalThis.fetch, f2 = async (u, o) => (/characters\/\d+\/fleet\//.test(String(u)) && F.esiDown ? new Response('', { status: 502 }) : f1(u, o)); globalThis.fetch = f2; await ar().alarm(); globalThis.fetch = f1; F.esiDown = false;
    check('...an EVE error does not count as "fleet gone"', !stores.get('n8rth').get('cfg').fleet.t1 && stores.get('n8rth').get('cfg').fleet.miss === 2);
    await ar().alarm(); cfg = stores.get('n8rth').get('cfg');
    check('...the third time: it stands down by itself and saves the report', cfg.fleet && cfg.fleet.t1 > 0 && /^[A-Za-z0-9_-]{16}$/.test(cfg.fleet.saved || '') && cfg.audit.some((x) => /stand down \(automatic/.test(x.what)) && cfg.audit.some((x) => /saved the battle report automatically \(1 kills/.test(x.what)), JSON.stringify(cfg.fleet).slice(0, 300));
    const rp = await call('/rep/' + cfg.fleet.saved);
    check('...the saved report has the fleet\'s kill (not the one elsewhere) and the fleet with the pilot EVE placed', rp.s === 200 && rp.j.kills.length === 1 && rp.j.kills[0][0] === 9001 && rp.j.fleet.pilots.some((p) => p.id === 88) && rp.j.byName === 'Fc Pilot', JSON.stringify(rp.j).slice(0, 200));
    r2 = await a('roster', { tok: T.fc });
    check('...FC/Admin see the link of the automatic report; hunters get neither the link nor the report number (0.17.27)', r2.j.fk.auto[0].id === cfg.fleet.saved && r2.j.fleet.saved === cfg.fleet.saved && ((h) => h.fk === undefined && h.fleet && h.fleet.saved === undefined)((await a('roster', { tok: T.hunt })).j));
    check('...it goes back to watching every 2 minutes', alarms.get('n8rth') - Date.now() > 100000);
    F.inFleet = true; await ar().alarm(); F.inFleet = false; F.kills = []; await ar().alarm(); await ar().alarm(); await ar().alarm(); cfg = stores.get('n8rth').get('cfg');
    check('0.17.30: no kills yet: the record waits 10 minutes for late killmails, asked again each minute', cfg.fleet && cfg.fleet.t1 > 0 && !cfg.fleet.saved && alarms.get('n8rth') - Date.now() < 65000);
    cfg.fleet.t1 -= 11 * 60000; ar().cfg.fleet.t0 -= 12 * 60000; ar().cfg.fleet.t1 -= 11 * 60000; await ar().alarm(); cfg = stores.get('n8rth').get('cfg');
    check('...a fleet with no kills and no losses: no report is kept and the record is deleted', !cfg.fleet && cfg.audit.some((x) => /no kills or losses/.test(x.what)) && (cfg.autoReps || []).length === 1, JSON.stringify(cfg.autoReps));
    F.inFleet = true; await ar().alarm(); F.inFleet = false; F.intelDown = true; F.kills = [{ id: 9003, t: Math.floor(Date.now() / 1000), s: 30000144, isk: 1, h: 'aa', v: [1, 1, 1, 1, 1], a: [[88, 1, 500, 1, 1, 1]] }];
    await ar().alarm(); await ar().alarm(); await ar().alarm(); cfg = stores.get('n8rth').get('cfg');
    check('...the intel server down: the report waits and it tries again every minute', cfg.fleet && cfg.fleet.t1 && !cfg.fleet.saved && alarms.get('n8rth') - Date.now() < 65000);
    F.inFleet = true; await ar().alarm(); cfg = stores.get('n8rth').get('cfg');
    check('...a new EVE fleet does not overwrite a report still being saved', cfg.fleet.t1 && !cfg.fleet.saved);
    F.inFleet = false; F.intelDown = false; await ar().alarm(); cfg = stores.get('n8rth').get('cfg');
    check('...the intel server back: the report is saved', /^[A-Za-z0-9_-]{16}$/.test(cfg.fleet.saved || '') && cfg.autoReps.length === 2);
    await a('fleet', { tok: T.admin, body: { action: 'up' } }); F.inFleet = false; await ar().alarm(); await ar().alarm(); await ar().alarm(); await ar().alarm();
    check('a fleet started BY HAND is never stood down by itself', !stores.get('n8rth').get('cfg').fleet.t1 && !stores.get('n8rth').get('cfg').fleet.auto);
    await a('fleet', { tok: T.admin, body: { action: 'down' } }); await ar().alarm();
    check('...and is not saved by itself either (the FC saves it from Fleet report)', !stores.get('n8rth').get('cfg').fleet.saved);
    await a('fleetkey', { tok: T.fc, body: { stop: true } }); alarms.delete('n8rth'); ar().cfg.attWait = []; /* 0.17.30: no kills left to count either */ await ar().alarm();
    check('with no fleet key and no fleet up, the room stops waking', !alarms.has('n8rth'));
    console.log('0.17.32: the sides of a fight, for everybody');
    {
      const T1 = Math.floor(Date.now() / 1000) - 86400, F = { t0: T1, t1: T1 + 3600, sys: [30003978, 30003953] }, get = (o = {}) => { const f = { ...F, ...o }; return call('/sides?t0=' + f.t0 + '&t1=' + f.t1 + '&sys=' + f.sys.join('.')); }, set = (t, o) => a('sides', { tok: t, body: { ...F, ...o } });
      let r = await get(); check('nothing saved: anybody may ask, without a login', r.s === 200 && r.j.sides === null);
      check('FC and Admin may set them, a hunter may not', (await a('sides', { tok: T.hunt })).j.edit === false && (await a('sides', { tok: T.fc })).j.edit === true && (await set(T.hunt, { set: { 99003581: 'A' } })).s === 404 && (await call('/r/n8rth/sides', { body: { ...F, set: {} } })).s !== 200);
      r = await set(T.fc, { set: { 99003581: 'A', 98000001: 'C' } }); const g = await get(); check('set by an FC, seen by everybody; who set it is not said', r.s === 200 && JSON.stringify(g.j.sides) === JSON.stringify({ 98000001: 'C', 99003581: 'A' }) && !/Fc Pilot|"by"/.test(JSON.stringify(g.j)), JSON.stringify(g.j));
      check('another link to the same fight: a little longer, a part of it, one kill of it', !!(await get({ t0: T1 - 300, t1: T1 + 4200 })).j.sides && !!(await get({ t0: T1 + 600, t1: T1 + 1200, sys: [30003953] })).j.sides && !!(await get({ t0: T1 + 900, t1: T1 + 900, sys: [30003978] })).j.sides);
      check('another system, another evening: not that fight', (await get({ sys: [30000142] })).j.sides === null && (await get({ t0: T1 + 7200, t1: T1 + 9000 })).j.sides === null && (await get({ t0: T1 - 9000, t1: T1 - 60 })).j.sides === null);
      const n = () => [...stores.get('__sides').keys()].filter((k) => k.startsWith('s:')).length, at = async (o) => JSON.stringify((await get(o)).j.sides);
      await set(T.admin || T.fc, { t1: T1 + 3700, set: { 99003581: 'B', 99005555: 'A' } }); check('another FC, a few kills later: only what he pressed changes', n() === 1 && (await at()) === '{"98000001":"C","99003581":"B","99005555":"A"}', await at());
      const two = { sys: [30003953, 30000142] }; await set(T.fc, { ...two, set: { 99003581: 'C' } }); check('two fights at the same time that share one system stay apart', n() === 2 && JSON.parse(await at())[99003581] === 'B' && (await at(two)) === '{"99003581":"C"}', await at(two));
      await set(T.fc, { t0: T1 + 1800, t1: T1 + 2000, sys: [30003978], set: { 98000001: 'A' } }); check('a part set on its own starts from what was shown there; the whole fight keeps its own', n() === 3 && (await at({ t0: T1 + 1800, t1: T1 + 2000, sys: [30003978] })) === '{"98000001":"A","99003581":"B","99005555":"A"}' && JSON.parse(await at())[98000001] === 'C');
      const day = { t0: T1 - 20000, t1: T1 + 20000, sys: [30000142, 30000144, 30002187, 30002510, 30002659] }, E2 = { t0: T1 - 15000, t1: T1 - 14000, sys: [30002187] }; await set(T.fc, { ...E2, set: { 99003581: 'A' } }); check('one small fight does not decide a whole evening', (await get(day)).j.sides === null);
      await set(T.fc, { ...day, set: { 99003581: 'C' } }); check('...nor an evening the small fights in it', (await get({ t0: T1 + 15000, t1: T1 + 15300, sys: [30002659] })).j.sides === null && (await at(day)) === '{"99003581":"C"}');
      const N2 = { t0: T1 - 40000, t1: T1 - 39000, sys: [30004759] }; await set(T.fc, { ...N2, set: { 99003581: 'A' }, base: { 98000001: 'C', 99003581: 'B' } }); await set(T.fc, { ...N2, set: { 99005555: 'B' }, base: { 98000001: 'A' } }); check('the sides a link came with go along the first time, and only then', (await at(N2)) === '{"98000001":"C","99003581":"A","99005555":"B"}', await at(N2));
      r = await set(T.fc, { clear: true }); check('back to automatic is for everybody too', (await at()) === '{}');
      check('what makes no sense is refused', (await set(T.fc, { set: { 1: 'A' } })).s === 400 && (await set(T.fc, { set: { 99003581: 'X' } })).s === 400 && (await set(T.fc, { set: [] })).s === 400 && (await set(T.fc, {})).s === 400 && (await set(T.fc, { set: {}, sys: [5] })).s === 400 && (await set(T.fc, { set: {}, t1: T1 + 90000 })).s === 400 && (await get({ sys: ['x'] })).s === 400 && (await set(T.fc, { set: Object.fromEntries(Array.from({ length: 61 }, (_, i) => [98000000 + i, 'A'])) })).s === 400);
      const log = ar().cfg.audit.filter((x) => /sides of the fight/.test(x.what)); check('the Admin sees in the audit trail who did it', log.length >= 1 && log.length <= 8 && log.some((x) => x.byName === 'Fc Pilot'), log.length);
      check('a link may say: our corporation alone', (await call('/link', { body: { src: 'br=' + T1 + '-' + (T1 + 60) + '-30003978&s=99003581:A&corp=1' } })).s === 200 && (await call('/link', { body: { src: 'br=' + T1 + '-' + (T1 + 60) + '-30003978&corp=2' } })).s === 400);
    }
    console.log('0.17.31: the named campaign');
    {
      const dy = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10), get = (t) => a('camp', { tok: t }), set = (t, body) => a('camp', { tok: t, body });
      let r = await get(T.hunt); check('no campaign yet; every pilot may ask, only FC and Admin may set it', r.s === 200 && r.j.camp === null && r.j.edit === false && (await get(T.fc)).j.edit === true && (await set(T.hunt, { name: 'Mine', from: dy(0), to: dy(3) })).s === 404);
      r = await set(T.fc, { name: '  Dread\nWinter  ', from: dy(-30), goal: 100, what: 'dread', to: '', by: 'x', extra: 1 }); check('at a target', r.s === 200 && r.j.camp.name === 'Dread Winter' && r.j.camp.goal === 100 && r.j.camp.what === 'dread' && r.j.camp.to === '' && r.j.camp.by === 'Fc Pilot' && !('extra' in r.j.camp), JSON.stringify(r.j));
      check('...every pilot sees it', (await get(T.hunt)).j.camp.name === 'Dread Winter');
      r = await set(T.fc, { name: 'New year', from: dy(-1), to: dy(20), goal: 5, what: 'titan' }); check('on a date: no target beside it, and it replaces the one before', r.j.camp.to === dy(20) && r.j.camp.goal === 0 && r.j.camp.what === '' && (await get(T.hunt)).j.camp.name === 'New year');
      const bad = async (o, why) => { const q = await set(T.fc, { name: 'Good name', from: dy(-1), to: dy(2), ...o }); return q.s === 400 && q.j.error === why; };
      check('what makes no sense is refused', (await bad({ name: ' ' }, 'bad_name')) && (await bad({ from: '2026-02-30' }, 'bad_start')) && (await bad({ from: dy(-95) }, 'bad_start')) && (await bad({ from: 'x' }, 'bad_start')) && (await bad({ to: dy(-2) }, 'bad_end')) && (await bad({ to: dy(500) }, 'bad_end')) && (await bad({ to: '' }, 'bad_goal')) && (await bad({ to: '', goal: 1.5, what: 'dread' }, 'bad_goal')) && (await bad({ to: '', goal: 5, what: 'ponies' }, 'bad_goal')));
      { const c = ar().cfg; c.camp = { ...c.camp, from: dy(-200) }; r = await set(T.fc, { name: 'Long one', from: dy(-200), to: dy(20) }); check('one that has run for long can still be edited', r.s === 200 && r.j.camp.name === 'Long one'); }
      r = await set(T.fc, { clear: true }); check('ended: gone for everybody', r.s === 200 && r.j.camp === null && (await get(T.hunt)).j.camp === null);
    }
    console.log('0.17.30: fleet attendance');
    {
      const S0 = () => stores.get('n8rth'), CF = () => S0().get('cfg'), T0 = Date.now(), realNow = Date.now, go = (ms) => { Date.now = () => T0 + ms; }, MIN = 60000;
      const ID = new Map([[T.admin, [1, 'Admin Pilot']], [T.hunt, [2, 'Hunter Pilot']], [T.fc, [5, 'Fc Pilot']]]), a = async (p, o) => { ar().rate.clear(); return call('/r/n8rth/' + p, { ...o, tok: await token(...ID.get(o.tok)) }); }; /* the clock runs ahead here: a new login each time */
      const att = async (tok = T.fc) => (await a('att', { tok })), due = async () => { const n = (CF().attWait || [])[0]; if (n) { go(n.at - T0 + 1000); await ar().alarm(); } };
      for (const k of [...S0().keys()]) if (k.startsWith('att:')) S0().delete(k); { const c = ar().cfg; c.attWait = []; c.fleet = null; } ar().roster.clear(); F.kills = []; F.inFleet = false;
      check('only FC and Admin read it; nobody can write to it', (await att(T.hunt)).s === 404 && (await att()).s === 200 && (await a('att', { tok: T.fc, body: { x: 1 } })).s === 404 && !(await att()).j.fleets.length);
      /* by hand, nobody's key: everyone who reports counts */
      await a('fleet', { tok: T.admin, body: { action: 'up' } }); await a('sync', { tok: T.hunt, body: { report: { role: 'fleet', system: 30000142, ship: 22428 } } }); await a('sync', { tok: T.fc, body: { report: { role: 'fleet', system: 30000142, ship: 12038 } } });
      await a('sync', { tok: T.admin, body: { report: { role: 'fleet', system: 30000142, ship: 12038, hidden: true } } }); go(20 * MIN);
      check('...a fleet that is still up is not in the list', !(await att()).j.fleets.length);
      await a('fleet', { tok: T.admin, body: { action: 'down' } }); let L = (await att()).j.fleets; const ids = L[0] && L[0].p.map((p) => p[0]).sort((x, y) => x - y), hunt = ids && ids.find((i) => i !== 5);
      check('Stand down writes the fleet down: who, in what ship; HIDDEN is left out; kills not counted yet', L.length === 1 && ids.length === 2 && ids.includes(5) && L[0].p.find((p) => p[0] === 5)[2].join() === '12038' && L[0].k === null && L[0].by && !('sys' in L[0]), JSON.stringify(L));
      const at = Math.floor(T0 / 1000) + 300; F.kills = [{ id: 1, t: at, s: 1, v: [900, 1, 1, 587, 1], a: [[5, 1, 1, 1, 1, 1], [hunt, 1, 1, 1, 1, 0], [5, 1, 1, 1, 1, 0]] }, { id: 2, t: at, s: 1, v: [900, 1, 1, 670, 1], a: [[5, 1, 1, 1, 1, 1]] }, { id: 3, t: at, s: 1, v: [hunt, 1, 1, 22428, 1], a: [[901, 1, 1, 1, 1, 1]] }, { id: 4, t: at, s: 1, v: [900, 1, 1, 587, 1], a: [[902, 1, 1, 1, 1, 1]] }];
      F.intelDown = true; await ar().alarm(); check('...the kills are not asked for before 10 minutes have passed', (await att()).j.fleets[0].k === null && alarms.get('n8rth') > Date.now() && CF().attWait.length === 1);
      await due(); check('...the intel server does not answer: it waits and tries again', (await att()).j.fleets[0].k === null && CF().attWait[0].n === 1);
      F.intelDown = false; await due(); L = (await att()).j.fleets; const row = (i) => L[0].p.find((p) => p[0] === i);
      check('...then: one kill and one loss, pods and other people\'s kills left out, nobody counted twice', L[0].k === 1 && L[0].l === 1 && row(5)[3] === 1 && row(5)[4] === 0 && row(hunt)[3] === 1 && row(hunt)[4] === 1 && !CF().attWait.length, JSON.stringify(L[0]));
      const t1 = Math.floor(L[0].t0 / 1000); const sv = await a('rep', { tok: T.fc, body: { t0: t1, t1: t1 + 600, kills: [[1, 'aa', 5]], sys: [30000142], fleet: { byName: 'x', pilots: [] } } });
      check('...a report the FC saves of that fleet is linked to it', sv.s === 200 && (await att()).j.fleets[0].rep === sv.j.id, JSON.stringify(sv.j));
      await a('fleet', { tok: T.admin, body: { action: 'forget' } }); check('Forget takes the fleet out of the attendance too', !(await att()).j.fleets.length);
      /* EVE's own list was read: a pilot who only had the tool open does not count */
      const rt = Object.keys(F.rts).find((k) => F.rts[k] === 5) || 'rt-att-1'; F.rts[rt] = 5; ar().fkTok = new Map(); await a('fleetkey', { tok: T.fc, body: { rt, cid: 'client123' } });
      F.inFleet = true; F.bossId = 5; F.fid = 9100; go(200 * MIN); await a('sync', { tok: T.hunt, body: { report: { role: 'fleet', system: 30000142, ship: 22428 } } }); ar().fkTok.clear(); await ar().alarm();
      check('(the fleet started by itself, and the record has the pilot who is not in it)', CF().fleet && CF().fleet.auto && !!ar().cfg.fleet.pilots[hunt], JSON.stringify(ar().srvFleet));
      F.inFleet = false; F.kills = []; ar().fkTok.clear(); go(204 * MIN); F.inFleet = true; await ar().alarm(); F.inFleet = false; for (let i = 0; i < 3; i++) await ar().alarm(); go(216 * MIN); await ar().alarm(); L = (await att()).j.fleets;
      check('a fleet EVE listed: only its members count; kept although nobody died and no report was kept', L.length === 1 && L[0].p.map((p) => p[0]).sort((x, y) => x - y).join() === '5,88' && !CF().fleet, JSON.stringify(L));
      check('...no kills: 0, not unknown', (await att()).j.fleets[0].k === 0);
      const keep = F.members; F.members = [keep[0]]; F.inFleet = true; F.fid = 9101; ar().roster.clear(); await ar().alarm(); go(221 * MIN); await ar().alarm(); F.inFleet = false; for (let i = 0; i < 3; i++) await ar().alarm(); check('a boss alone in a fleet is not a fleet', (await att()).j.fleets.length === 1); F.members = keep;
      F.kills = [{ id: 9, t: Math.floor(Date.now() / 1000), s: 30000144, isk: 9, h: 'ab', v: [900, 1, 1, 587, 1], a: [[88, 1, 1, 1, 1, 1]] }]; F.inFleet = true; F.fid = 9102; go(400 * MIN); F.kills[0].t = Math.floor(Date.now() / 1000); ar().fkTok.clear(); await ar().alarm(); go(405 * MIN); await ar().alarm(); F.inFleet = false; for (let i = 0; i < 3; i++) await ar().alarm();
      check('an automatic report is linked to its fleet', /^[A-Za-z0-9_-]{16}$/.test(CF().fleet.saved || '') && (await att()).j.fleets[0].rep === CF().fleet.saved, JSON.stringify(CF().fleet).slice(0, 200)); await due();
      check('...and stays linked after the kills are counted', (await att()).j.fleets[0].rep === CF().fleet.saved && (await att()).j.fleets[0].k === 1);
      /* the reviewer's three faults (26 Dec) */
      { const n = (await att()).j.fleets.length; F.inFleet = true; F.fid = 9200; F.kills = []; go(500 * MIN); ar().fkTok.clear(); await ar().alarm(); go(505 * MIN); await ar().alarm(); await a('fleet', { tok: T.fc, body: { action: 'down' } });
        for (const m of [506, 507, 517, 520]) { go(m * MIN); ar().fkTok.clear(); await ar().alarm(); } check('stood down by hand while the EVE fleet is still open: it does not start again and count twice', (await att()).j.fleets.length === n + 1 && !(CF().fleet && !CF().fleet.t1), JSON.stringify(CF().fleet));
        { const f4 = globalThis.fetch, fk = S0().get('fk'), rtB = 'rt-boss-b'; F.rts[rtB] = 1; await a('fleetkey', { tok: T.admin, body: { rt: rtB, cid: 'client123' } }); /* a second boss, with a fleet of their own */
          globalThis.fetch = async (u, o) => (/characters\/1\/fleet\//.test(String(u)) ? new Response(JSON.stringify({ fleet_id: 9300, fleet_boss_id: 1 })) : /fleets\/9300\/members/.test(String(u)) ? new Response(JSON.stringify(F.members)) : f4(u, o));
          ar().fkTok.clear(); await ar().alarm(); check('...and another boss\'s fleet is recorded meanwhile', CF().fleet && !CF().fleet.t1 && CF().fleet.fid === 9300, JSON.stringify([CF().fleet && CF().fleet.fid, ar().srvFleet]));
          globalThis.fetch = f4; await a('fleetkey', { tok: T.admin, body: { stop: true } }); await a('fleet', { tok: T.admin, body: { action: 'forget' } }); }
        F.fid = 9201; ar().fkTok.clear(); await ar().alarm(); check('...the next EVE fleet starts by itself again', CF().fleet && !CF().fleet.t1 && CF().fleet.fid === 9201);
        go(525 * MIN); await ar().alarm(); F.inFleet = false; for (let i = 0; i < 3; i++) await ar().alarm(); check('(ended, no kills yet)', CF().fleet.t1 > 0 && CF().fleet.quiet === 1);
        F.kills = [{ id: 77, t: Math.floor((T0 + 524 * MIN) / 1000), s: 1, isk: 5, h: 'ab', v: [900, 1, 1, 587, 1], a: [[88, 1, 1, 1, 1, 1]] }]; go(531 * MIN); await ar().alarm(); check('a killmail that comes 6 minutes late still makes the report', /^[A-Za-z0-9_-]{16}$/.test(CF().fleet.saved || ''));
        await due(); F.kills = []; F.inFleet = true; F.fid = 9202; go(560 * MIN); ar().fkTok.clear(); await ar().alarm(); go(565 * MIN); await ar().alarm(); F.inFleet = false; for (let i = 0; i < 2; i++) await ar().alarm(); go(590 * MIN);
        const f3 = globalThis.fetch; let hit = false; globalThis.fetch = async (u, o) => { if (String(u).includes('/ours/full') && !hit) { hit = true; await a('fleet', { tok: T.admin, body: { action: 'up' } }); } return f3(u, o); }; await ar().alarm(); globalThis.fetch = f3;
        check('Fleet up pressed while the kills of the last fleet are read: the new fleet stays up', hit && CF().fleet && !CF().fleet.auto && !CF().fleet.t1, JSON.stringify(CF().fleet)); const m = (await att()).j.fleets.length;
        await a('fleet', { tok: T.admin, body: { action: 'up' } }); await a('fleet', { tok: T.admin, body: { action: 'forget' } }); check('...a button pressed twice does not count as a fleet', (await att()).j.fleets.length === m);
        while ((CF().attWait || []).length) await due(); for (const k of [...S0().keys()].filter((k) => k.startsWith('att:')).slice(2)) S0().delete(k); }
      await a('fleetkey', { tok: T.fc, body: { stop: true } });
      go(800 * MIN); await a('fleet', { tok: T.admin, body: { action: 'up' } }); for (const t of [T.hunt, T.fc]) await a('sync', { tok: t, body: { report: { role: 'fleet', system: 30000142, ship: 12038 } } });
      go(810 * MIN); await a('fleet', { tok: T.admin, body: { action: 'up' } }); check('Fleet up while one is up: the fleet before it counts', (await att()).j.fleets.length === 3);
      for (const t of [T.hunt, T.fc]) await a('sync', { tok: t, body: { report: { role: 'fleet', system: 30000142, ship: 12038 } } });
      go(810 * MIN + 13 * 3600000); await ar().alarm(); check('a fleet nobody stood down counts when its 12 hours are over', (await att()).j.fleets.length === 4 && (await att()).j.fleets[0].t1 - (await att()).j.fleets[0].t0 === 12 * 3600000);
      go(91 * 86400000 + 900 * MIN); { const j = (await att()).j; check('after 90 days it is deleted', !j.fleets.length && ![...S0().keys()].some((k) => k.startsWith('att:')), JSON.stringify(j)); }
      Date.now = realNow; { const c = ar().cfg; c.attWait = []; c.fleet = null; delete c.doneFid; await ar().save(); } F.kills = []; F.fid = 0;
    }
    rooms.delete('n8rth'); F.rts['rt-auto-9'] = 5; stores.get('n8rth').set('fk', { 5: { name: 'Fc Pilot', c: 'x', iv: 'y', set: Date.now(), used: Date.now() } }); alarms.delete('n8rth');
    await a('roster', { tok: T.fc });
    check('after a server update, the first request to a room with a fleet key starts the watching again', alarms.get('n8rth') > Date.now() - 1000);
  }
  fresh(); await c('fleet', { tok: T.admin, body: { action: 'up' } }); await c('fleet', { tok: T.admin, body: { action: 'down' } }); alarms.delete('n8rth');
  await room().alarm();
  check('after Stand down the reader stops (no new wake-up)', !alarms.has('n8rth'));
  globalThis.fetch = f0;
}
console.log('0.17.7: pilot feedback');
{
  let x = await call('/feedback', { body: { text: 'Map is great but the Range button is hard to find', page: 'tool', ver: '0.17.12' } });
  check('a pilot with no login can send a note', x.s === 200 && x.j.ok);
  x = await call('/feedback', { tok: T.hunt, body: { text: 'Fleet tab:\nship missing', page: 'tool', ver: 'nope' } });
  check('a logged-in pilot can send a note', x.s === 200);
  x = await call('/feedback', { body: { text: ' ' } });
  check('an empty note is refused', x.s === 400);
  x = await call('/feedback', { body: { text: 'third' } });
  x = await call('/feedback', { body: { text: 'fourth in ten minutes' } });
  check('more than 3 notes in 10 minutes from one address: slow down (429)', x.s === 429);
  x = await call('/feedback', { origin: 'https://evil.example', body: { text: 'spam' } });
  check('another web site cannot send (403)', x.s === 403);
  x = await call('/feedback', {});
  check('no login: the list is hidden (404)', x.s === 404);
  x = await call('/feedback', { tok: T.hunt });
  check('a pilot who is not the page Admin cannot read the list (404)', x.s === 404);
  x = await call('/feedback', { tok: T.admin });
  const ns = (x.j && x.j.notes) || [];
  check('the page Admin reads the notes, newest first', x.s === 200 && ns.length === 3 && ns[0].text === 'third' && ns[2].text.startsWith('Map is great'), JSON.stringify(ns).slice(0, 200));
  const lg = ns.find((n) => n.name === 'Hunter Pilot');
  check('a logged-in note keeps the name; a bad version is dropped; line breaks kept', !!lg && lg.cid === 2 && lg.ver === '' && lg.text.includes('\n') && ns[2].name === '' && ns[2].ver === '0.17.12');
  check('no address or address hash is stored', !/[0-9a-f]{64}|"ip"/i.test(JSON.stringify([...stores.get('__feedback').values()])));
  x = await call('/feedback?del=' + ns[0].id, { tok: T.hunt, method: 'POST' });
  check('a pilot cannot delete a note', x.s === 404);
  x = await call('/feedback?del=' + ns[0].id, { tok: T.admin, method: 'POST' });
  const y = await call('/feedback', { tok: T.admin });
  check('the page Admin deletes a note', x.s === 200 && y.j.notes.length === 2 && !stores.get('__feedback').has('fb:' + ns[0].id));
  x = await call('/feedback', { body: { text: 'x'.repeat(5000) } });
  check('a huge note is refused', x.s === 413);
  const fb = rooms.get('__feedback'); fb.fbRate.clear();
  x = await call('/feedback', { body: { text: 'y'.repeat(1500) } });
  const z = await call('/feedback', { tok: T.admin });
  check('a long note is cut to 1000 characters', x.s === 200 && z.j.notes[0].text.length === 1000);
  const fs2 = stores.get('__feedback'), idx = fs2.get('fbidx'); idx[0][1] -= 91 * 86400000; fs2.set('fbidx', idx); const oldId = idx[0][0]; fb.fbRate.clear();
  await call('/feedback', { body: { text: 'newer one' } });
  check('a note older than 90 days is forgotten', !fs2.has('fb:' + oldId) && !(await call('/feedback', { tok: T.admin })).j.notes.some((n) => n.id === oldId));
  check('stored apart from every room', !JSON.stringify(stores.get('n8rth').get('cfg')).includes('newer one'));
}
console.log('0.17.12: Discord link cards');
{
  const good = { src: 'zk=30003978-202612132000', sys: [30003978], t0: 1797192000, k: 3400.5, l: 225, nk: 2, nl: 1, nd: 3, best: { type: 29988, isk: 3174.41 } };
  const page = async (path, method = 'GET') => { const res = await handle(new Request('https://relay.example' + path, { method }), env); return { s: res.status, t: await res.text(), h: res.headers }; };
  let x = await call('/card', { body: good });
  check('the report page makes a card: 16-character id and a /b/ link', x.s === 200 && /^[A-Za-z0-9_-]{16}$/.test(x.j.id) && x.j.url === 'https://go.northblackops.com/b/' + x.j.id, JSON.stringify(x.j));
  const id = x.j.id, n0 = stores.get('__cards').size;
  x = await call('/card', { body: good });
  check('the same numbers give the same card (nothing new stored)', x.j.id === id && stores.get('__cards').size === n0);
  const pg = await page('/b/' + id);
  check('Discord can read the card with no Origin: HTML, cached an hour', pg.s === 200 && /text\/html/.test(pg.h.get('content-type')) && /max-age=3600/.test(pg.h.get('cache-control')));
  const og = (prop) => (new RegExp('property="og:' + prop + '" content="([^"]*)"').exec(pg.t) || [])[1];
  check('og:title is the page headline for that fight', /P-ZMZV/.test(og('title')) && ['We took P-ZMZV', 'P-ZMZV: came, saw, bridged', 'Bridge over troubled P-ZMZV', 'Black Ops at P-ZMZV, no returns', 'P-ZMZV got the Northern treatment', 'Dark night at P-ZMZV (ours)', 'A massacre at P-ZMZV', 'P-ZMZV will be needing a new paint job', 'Closed for repairs: P-ZMZV', 'Nothing but wrecks at P-ZMZV'].includes(og('title')), og('title'));
  check('og:description has the ISK, the kill of the night and the counts', /Destroyed 3\.40b · Lost 225m · 94% ISK win rate/.test(og('description')) && /Kill of the night: Proteus \(3\.17b\)/.test(og('description')) && /2 kills, 1 loss · P-ZMZV · 2026-12-13 20:00 EVE/.test(og('description')), og('description'));
  check('the picture is CCP\'s 512 px render of the kill of the night, shown large', og('image') === 'https://images.evetech.net/types/29988/render?size=512' && /summary_large_image/.test(pg.t));
  check('0.17.17: a person is sent on to the report page by the card ID; the page source shows no fight link', pg.t.includes('http-equiv="refresh" content="0;url=https://northblackops.com/report.html?r=' + id + '"') && !/30003978-202612132000|[?;](br|zk|roam)=/.test(pg.t));
  { const y = await call('/link/' + id); check('0.17.17: ...and the card ID opens the same fight', y.s === 200 && y.j.src === good.src, JSON.stringify(y.j)); }
  check('the card page runs no script', !/<script/i.test(pg.t) && /default-src 'none'/.test(pg.h.get('content-security-policy')) && /frame-ancestors 'none'/.test(pg.h.get('content-security-policy')) && pg.h.get('x-frame-options') === 'DENY');
  x = await call('/card', { body: { ...good, sys: [30003979] } });
  const pg2 = await page('/b/' + x.j.id);
  check('names from EVE are escaped in the page', x.s === 200 && pg2.t.includes('X&quot;&lt;b&gt;y') && !pg2.t.includes('<b>y'));
  for (const [what, b] of [['a link to another site', { ...good, src: 'zk=https://evil.example' }], ['a javascript: link', { ...good, src: 'javascript:alert(1)' }], ['a made-up report id', { ...good, src: 'rep=short' }], ['no system', { ...good, sys: [] }], ['a system EVE does not know', { ...good, sys: [30009999] }], ['a character passed off as a ship', { ...good, best: { type: 90000001, isk: 5 } }], ['negative ISK', { ...good, k: -5 }]]) {
    x = await call('/card', { body: b }); check('refused: ' + what, x.s === 400, String(x.s));
  }
  /* 0.17.15: links with &all=1 and &s= */
  const brAll = 'br=1797190000-1797193000-30003978.30003953&all=1&s=99003581:C,99001:A';
  x = await call('/card', { body: { ...good, src: brAll, k: 501 } });
  check('0.17.15: a kill-window link with &all=1 and &s= makes a card', x.s === 200 && !!x.j.id, String(x.s));
  if (x.j.id) { const pa = await page('/b/' + x.j.id); const y = await call('/link/' + x.j.id); check('...and the card opens that same link, settings kept', pa.t.includes('report.html?r=' + x.j.id) && !pa.t.includes('1797190000') && y.j.src === brAll, JSON.stringify(y.j)); }
  x = await call('/card', { body: { ...good, src: 'rep=ABCDEFGHIJKLMNOP&s=99003581:B', k: 502 } });
  check('0.17.15: a saved report link with &s= makes a card', x.s === 200);
  for (const [what, src] of [['&all=1 on a zKillboard link', 'zk=30003978-202612132000&all=1'], ['a side that is not A, B or C', 'br=1797190000-1797193000-30003978&s=99003581:D'], ['anything else after the link', 'br=1797190000-1797193000-30003978&x=1'], ['a script in &s=', 'br=1797190000-1797193000-30003978&s=<script>'], ['61 side moves', 'br=1797190000-1797193000-30003978&s=' + Array.from({ length: 61 }, (_, i) => (99000000 + i) + ':A').join(',')], ['&s= before &all=1', 'br=1797190000-1797193000-30003978&s=99003581:C&all=1']]) {
    x = await call('/card', { body: { ...good, src, k: 503 + what.length } }); check('0.17.15 refused: ' + what, x.s === 400, String(x.s));
  }
  x = await call('/card', { body: { ...good, src: 'roam=1797190000-1797193000-2112345678.90000001&s=99003581:C', k: 601 } });
  check('0.17.15: a roam link (Follow me) makes a card', x.s === 200, String(x.s));
  for (const [what, src] of [['a roam link with no pilots', 'roam=1797190000-1797193000-'], ['a roam link with &all=1', 'roam=1797190000-1797193000-2112345678&all=1'], ['a roam link with 61 pilots', 'roam=1797190000-1797193000-' + Array.from({ length: 61 }, (_, i) => 90000000 + i).join('.')]]) {
    x = await call('/card', { body: { ...good, src, k: 602 + what.length } }); check('0.17.15 refused: ' + what, x.s === 400, String(x.s));
  }
  rooms.get('__cards').cardRate.clear(); cardTries.clear();
  x = await call('/card', { body: good, origin: 'https://evil.example' });
  check('another web site cannot make cards (403)', x.s === 403);
  x = await call('/card');
  check('GET /card gives nothing', x.s === 404);
  const miss = await page('/b/AAAAAAAAAAAAAAAA');
  check('an unknown card is a plain 404 page', miss.s === 404 && /expired or does not exist/.test(miss.t));
  globalThis.esiDown = true; x = await call('/card', { body: { ...good, sys: [30003980] } }); globalThis.esiDown = false;
  check('EVE down: the card is not made (503), the page then copies the plain link', x.s === 503);
  check('no text from the page is stored, only numbers and EVE names', (() => { const c = stores.get('__cards').get('card:' + id); return Object.keys(c).sort().join() === 'at,best,k,l,nd,nk,nl,shipN,src,sys,sysN,t0' && !JSON.stringify(stores.get('n8rth').get('cfg')).includes('P-ZMZV'); })());
  rooms.get('__cards').cardRate.clear(); cardTries.clear(); let lim = 0; for (let i = 0; i < 22; i++) { const y = await call('/card', { body: { ...good, k: 10 + i } }); if (y.s === 429) lim++; }
  check('one address: at most 20 new cards in 10 minutes', lim === 2, String(lim));
  rooms.get('__cards').cardRate.clear(); cardTries.clear();
  const J = fs.readFileSync('./test_card.jpg').toString('base64'), JP = fs.readFileSync('./test_card_prog.jpg').toString('base64'), JS = fs.readFileSync('./test_card_small.jpg').toString('base64');
  x = await call('/card', { body: { ...good, k: 777, img: J } }); const pid = x.j.id;
  const pp = await page('/b/' + pid), pic = await handle(new Request('https://relay.example/b/' + pid + '.jpg'), env), bytes = Buffer.from(await pic.arrayBuffer());
  check('a card with its picture: /b/<id>.jpg is that JPEG, cached a day', x.s === 200 && pic.status === 200 && pic.headers.get('content-type') === 'image/jpeg' && bytes.toString('base64') === J && /max-age=86400/.test(pic.headers.get('cache-control')));
  check('the card page points Discord at the picture (1200x630, large) and leaves out the text lines', pp.t.includes('property="og:image" content="https://relay.example/b/' + pid + '.jpg"') && pp.t.includes('og:image:width" content="1200"') && !/og:description/.test(pp.t) && /summary_large_image/.test(pp.t));
  x = await call('/card', { body: { ...good, k: 778, img: JP } });
  check('a progressive JPEG is fine too', (await handle(new Request('https://relay.example/b/' + x.j.id + '.jpg'), env)).status === 200);
  for (const [what, img] of [['a JPEG of the wrong size', JS], ['a PNG', fs.readFileSync('./test_card.png').toString('base64')], ['text that is not a picture', Buffer.from('<script>alert(1)</script>').toString('base64')], ['a cut-off JPEG', J.slice(0, 2000)]]) {
    x = await call('/card', { body: { ...good, k: 779 + what.length, img } });
    const q = await page('/b/' + x.j.id);
    check('dropped: ' + what + ' (the card is still made, with the ship picture)', x.s === 200 && (await handle(new Request('https://relay.example/b/' + x.j.id + '.jpg'), env)).status === 404 && /types\/29988\/render/.test(q.t));
  }
  x = await call('/card', { body: { ...good, k: 790 } }); const tid = x.j.id; await call('/card', { body: { ...good, k: 790, img: J } });
  check('a card made without a picture gets it when the same numbers come with one', (await handle(new Request('https://relay.example/b/' + tid + '.jpg'), env)).status === 200);
  x = await call('/card', { body: { ...good, img: 'A'.repeat(600000) } });
  check('a huge upload is refused (413)', x.s === 413);
  check('an unknown picture is a 404', (await handle(new Request('https://relay.example/b/AAAAAAAAAAAAAAAA.jpg'), env)).status === 404);
  console.log('0.17.13: cards cannot make the relay ask EVE about made-up numbers (security review S2)');
  cardTries.clear(); cardEsi.length = 0; badIds.clear(); globalThis.namesCalls = 0;
  x = await call('/card', { body: { ...good, sys: [30009999] } });
  check('a made-up system (inside the old range) is refused without asking EVE', x.s === 400 && globalThis.namesCalls === 0, x.s + ' / EVE asked ' + globalThis.namesCalls);
  x = await call('/card', { body: { ...good, sys: [31000123] } }); 
  check('a wormhole system is a real system: EVE is asked', globalThis.namesCalls === 1);
  globalThis.namesCalls = 0;
  x = await call('/card', { body: { ...good, k: 801, best: { type: 424242, isk: 5 } } });
  const y1 = await call('/card', { body: { ...good, k: 802, best: { type: 424242, isk: 5 } } });
  check('a ship number EVE does not know: refused, remembered, and EVE is not asked again', x.s === 400 && y1.s === 400 && globalThis.namesCalls === 1, x.s + ',' + y1.s + ' / EVE asked ' + globalThis.namesCalls);
  x = await call('/card', { body: { ...good, best: { type: 99999999, isk: 5 } } });
  check('a ship number over 1,000,000 is refused, not dropped', x.s === 400);
  cardTries.clear(); cardEsi.length = 0; globalThis.namesCalls = 0; let slow = 0, firstSlow = -1;
  for (let i = 0; i < 34; i++) { const y = await call('/card', { body: { ...good, k: 900 + i, best: { type: 500000 + i, isk: 5 } } }); if (y.s === 429) { slow++; if (firstSlow < 0) firstSlow = i; } }
  check('one address: 30 tries in 10 minutes, failed ones count too; after that EVE is not asked', slow === 4 && firstSlow === 30 && globalThis.namesCalls === 30, slow + ' slowed from try ' + firstSlow + ' / EVE asked ' + globalThis.namesCalls);
  cardTries.clear(); cardEsi.length = 0; globalThis.namesCalls = 0; let busy = 0;
  for (let i = 0; i < 33; i++) { const y = await handle(new Request('https://relay.example/card', { method: 'POST', headers: { Origin: ORIGIN, 'CF-Connecting-IP': '10.0.0.' + i }, body: JSON.stringify({ ...good, k: 950 + i, best: { type: 600000 + i, isk: 5 } }) }), env); if (y.status === 429) busy++; }
  check('at most 30 EVE look-ups a minute from many addresses', busy === 3 && globalThis.namesCalls === 30, busy + ' / EVE asked ' + globalThis.namesCalls);
  cardTries.clear(); cardEsi.length = 0; badIds.clear();
  x = await call('/card', { body: good });
  check('a real card still works after all that', x.s === 200 && x.j.id === id);
  const cs = stores.get('__cards'), ci = cs.get('cidx'), j0 = ci.findIndex(([x0]) => x0 === id); ci[j0][1] -= 91 * 86400000; const cc = cs.get('card:' + id); cc.at -= 91 * 86400000; cs.set('card:' + id, cc); cs.set('cidx', ci);
  check('a card older than 90 days is gone', (await page('/b/' + id)).s === 404);
}

console.log('0.17.16: security review S1, S3, S5, S8, S9, S12 and loss cards');
{
  const good = { src: 'zk=30003978-202612132000', sys: [30003978], t0: 1797192000, k: 3400.5, l: 225, nk: 2, nl: 1, nd: 3, best: { type: 29988, isk: 3174.41 } };
  const page = async (path) => { const res = await handle(new Request('https://relay.example' + path), env); return { s: res.status, t: await res.text() }; };
  const viaIp = (ipn, body) => handle(new Request('https://relay.example/card', { method: 'POST', headers: { Origin: ORIGIN, 'CF-Connecting-IP': ipn }, body: JSON.stringify(body) }), env).then(async (r) => ({ s: r.status, j: await r.json() }));
  cardTries.clear(); cardEsi.length = 0; rooms.get('__cards').cardRate.clear(); if (rooms.get('__cards').picRate) rooms.get('__cards').picRate.clear();
  /* S9 */
  for (const o of ['http://localhost:8080', 'http://127.0.0.1:5500']) { const x = await call('/card', { body: good, origin: o }); check('S9: a test address is refused (' + o + ')', x.s === 403, String(x.s)); }
  const pre = await handle(new Request('https://relay.example/card', { method: 'OPTIONS', headers: { Origin: 'http://localhost:8080' } }), env);
  check('S9: the browser is not told localhost may read answers', pre.headers.get('access-control-allow-origin') === ORIGIN);
  { const old = await handle(new Request('https://relay.example/health', { headers: { Origin: 'https://pritch1.github.io' } }), env), link = (o) => handle(new Request('https://relay.example/link/abcdefghij', { headers: { Origin: o } }), env); check('0.17.33: the address of before is still answered, any other is not', old.headers.get('access-control-allow-origin') === 'https://pritch1.github.io' && (await link('https://pritch1.github.io')).status === 404 && (await link(ORIGIN)).status === 404 && (await link('https://evil.example')).status === 403); }
  /* S3 */
  globalThis.jwksCalls = 0; const odd = await token(2, 'Hunter Pilot', { kid: 'made-up-key' }), odd2 = await token(3, 'Trouble Pilot', { kid: 'another-made-up' });
  await call('/feedback', { tok: odd }); await call('/feedback', { tok: odd2 }); await call('/feedback', { tok: odd });
  check('S3: unknown key IDs load CCP\'s keys at most once a minute', globalThis.jwksCalls <= 1, String(globalThis.jwksCalls));
  check('S3: a token with an unknown key ID is still refused', (await call('/feedback', { tok: odd })).s === 404);
  /* loss card */
  let x = await call('/card', { body: { ...good, k: 1601, loss: true } });
  const lp = await page('/b/' + x.j.id);
  check('a loss card says "Lossmail of the night"', x.s === 200 && /Lossmail of the night: Proteus/.test(lp.t) && !/Kill of the night/.test(lp.t));
  x = await call('/card', { body: { ...good, k: 1602, loss: 'yes' } });
  check('loss must be exactly true, else it is a normal card', /Kill of the night: Proteus/.test((await page('/b/' + x.j.id)).t));
  x = await call('/card', { body: { ...good, k: 1603, best: null, loss: true } });
  check('loss without a ship is ignored (nothing stored for it)', x.s === 200 && !('loss' in stores.get('__cards').get('card:' + x.j.id)));
  /* S1: 5 pictures a day per address */
  const J = fs.readFileSync('./test_card.jpg').toString('base64');
  const got = []; for (let i = 0; i < 7; i++) { const y = await viaIp('10.9.9.9', { ...good, k: 1700 + i, img: J }); got.push(y.s === 200 && (await handle(new Request('https://relay.example/b/' + y.j.id + '.jpg'), env)).status === 200); }
  check('S1: one address adds at most 5 card pictures a day; the 6th and 7th cards are made without one', got.filter(Boolean).length === 5 && !got[5] && !got[6], got.join());
  const other = await viaIp('10.9.9.10', { ...good, k: 1710, img: J });
  check('S1: another address still can', (await handle(new Request('https://relay.example/b/' + other.j.id + '.jpg'), env)).status === 200);
  /* S1: Admin list and delete */
  x = await call('/card');
  check('S1: no login: the picture list is not there (404)', x.s === 404);
  x = await call('/card', { tok: T.hunt });
  check('S1: a pilot who is not the page Admin gets 404', x.s === 404);
  x = await call('/card', { tok: T.admin });
  check('S1: the page Admin lists card pictures, newest first, with system and ship', x.s === 200 && x.j.cards.length >= 6 && x.j.cards[0].id === other.j.id && x.j.cards[0].sysN[0] === 'P-ZMZV' && x.j.cards[0].shipN === 'Proteus', JSON.stringify(x.j.cards && x.j.cards[0]));
  x = await call('/card?del=' + other.j.id, { tok: T.hunt, method: 'POST' });
  check('S1: only the page Admin deletes', x.s === 404 && (await handle(new Request('https://relay.example/b/' + other.j.id + '.jpg'), env)).status === 200);
  x = await call('/card?del=' + other.j.id, { tok: T.admin });
  check('S1: delete must be a POST', x.s === 404);
  x = await call('/card?del=' + other.j.id, { tok: T.admin, method: 'POST' });
  const after = await page('/b/' + other.j.id);
  check('S1: the Admin removes a picture: it is gone, the card stays with the ship picture', x.s === 200 && (await handle(new Request('https://relay.example/b/' + other.j.id + '.jpg'), env)).status === 404 && after.s === 200 && /types\/29988\/render/.test(after.t));
  check('S1: ...and it leaves the list', !(await call('/card', { tok: T.admin })).j.cards.some((c) => c.id === other.j.id));
  check('S1: deleting it again is a 404', (await call('/card?del=' + other.j.id, { tok: T.admin, method: 'POST' })).s === 404);
  /* S5 */
  cardTries.clear(); rooms.get('__cards').cardRate.clear(); let lim = 0;
  const h7 = await (async () => { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('nbo-card:10.7.7.7')); return [...new Uint8Array(d)].map((v) => v.toString(16).padStart(2, '0')).join(''); })(), cr = rooms.get('__cards').cardRate;
  for (let i = 0; i < 55; i++) { cardTries.clear(); if (i % 15 === 0) cr.set(h7, (cr.get(h7) || []).map((t) => t - 700000)); /* step past the 10-minute limit */ const y = await viaIp('10.7.7.7', { ...good, k: 1800 + i }); if (y.s === 429) lim++; }
  check('S5: one address makes at most 50 new cards a day', lim === 5, String(lim));
  const cs = stores.get('__cards'), ci = cs.get('cidx'), repId0 = ci.find((e) => e[2]);
  check('S5: saved-report cards are marked in the list', !!repId0, JSON.stringify(ci.filter((e) => e[2]).length));
  { const now0 = Date.now() - 2 * 86400000, fill = [['REPREPREPREPREP0', now0, 1], ...Array.from({ length: 4999 }, (_, i) => ['fill' + String(i).padStart(12, '0'), now0 + 1 + i])];
    cs.set('cidx', fill); cs.set('card:REPREPREPREPREP0', { src: 'rep=ABCDEFGHIJKLMNOP', at: now0 }); cs.set('card:fill000000000000', { src: 'zk=1', at: now0 + 1 });
    cardTries.clear(); cr.clear(); const y = await viaIp('10.6.6.6', { ...good, k: 1900 });
    const ci2 = cs.get('cidx');
    check('S5: store full (5000): the oldest card that is NOT a saved report goes, the saved report stays', y.s === 200 && ci2.length === 5000 && ci2[0][0] === 'REPREPREPREPREP0' && cs.has('card:REPREPREPREPREP0') && !cs.has('card:fill000000000000'), JSON.stringify(ci2.slice(0, 2))); }
  /* S8 */
  const keep = env.SHARED_ADMINS; env.SHARED_ADMINS = 'admin pilot,1';
  const fake = await token(99, 'Admin Pilot'); CHARS[99] = { corporation_id: 98335809, alliance_id: 500 };
  check('S8: with a character ID in the list, the right ID is the page Admin', (await call('/feedback', { tok: T.admin })).s === 200);
  check('S8: ...and the same NAME on another character is not', (await call('/feedback', { tok: fake })).s === 404 && (await call('/card', { tok: fake })).s === 404);
  env.SHARED_ADMINS = 'admin pilot';
  check('S8: an old list with names only still works', (await call('/feedback', { tok: fake })).s === 200);
  env.SHARED_ADMINS = keep;
  /* S12 */
  const fb = rooms.get('__feedback'), fs3 = stores.get('__feedback'); fb.fbRate.clear();
  fs3.set('fbidx', Array.from({ length: 100 }, (_, i) => ['anon' + String(i).padStart(12, '0'), Date.now() - 1000, 1]));
  for (let i = 0; i < 100; i++) fs3.set('fb:anon' + String(i).padStart(12, '0'), { at: Date.now() - 1000, text: 'anon ' + i, page: 'tool', ver: '', name: '', cid: 0 });
  x = await call('/feedback', { body: { text: 'one more anonymous' } });
  check('S12: 100 notes without a name today: no more without a name', x.s === 429);
  fb.fbRate.clear(); x = await call('/feedback', { tok: T.hunt, body: { text: 'a named note still gets in' } });
  check('S12: ...but a logged-in pilot can still send', x.s === 200);
  const big = Array.from({ length: 300 }, (_, i) => ['note' + String(i).padStart(12, '0'), Date.now() - 2 * 86400000 + i, i < 3 ? undefined : 1].filter((v) => v !== undefined));
  for (const [id0] of big) fs3.set('fb:' + id0, { at: 1, text: id0, page: '', ver: '', name: '', cid: 0 }); fs3.set('fbidx', big); fb.fbRate.clear();
  x = await call('/feedback', { tok: T.hunt, body: { text: 'store full' } });
  const ix = fs3.get('fbidx');
  check('S12: store full: a note without a name goes, the oldest named ones stay', x.s === 200 && ix.length === 300 && ix.slice(0, 3).every((e) => !e[2]) && !fs3.has('fb:note000000000003'), JSON.stringify(ix.slice(0, 4)));
}
console.log('0.17.17: private report links');
{
  const DEV = 'https://north-black-ops-dev.northblackops.workers.dev', src = 'br=1797711613-1797711694-30004019';
  let x = await call('/link', { body: { src } }); const id = x.j && x.j.id, ls = stores.get('__links'), lr = rooms.get('__links');
  check('a report link gets a 10-character code', x.s === 200 && /^[A-Za-z0-9]{10}$/.test(id), JSON.stringify(x.j));
  check('the code opens the same fight', (await call('/link/' + id)).j.src === src);
  check('the answer that makes the code repeats nothing about the fight', Object.keys(x.j).sort().join() === 'id,ok');
  x = await call('/link', { body: { src } }); check('the same link gives the same code', x.j.id === id);
  x = await call('/link', { body: { src: src.replace('694', '695') } }); check('a link one second longer gives a completely different code', x.s === 200 && x.j.id !== id && [...x.j.id].filter((c, i) => c === id[i]).length < 5, id + ' ' + x.j.id);
  rooms.delete('__links'); x = await call('/link', { body: { src } }); check('the relay restarting does not change the code', x.j.id === id);
  { const keep = stores.get('__links'); stores.delete('__links'); rooms.delete('__links'); const y = await call('/link', { body: { src } }); check('the code depends on a secret made by the server: another server gives another code', y.s === 200 && y.j.id !== id); stores.set('__links', keep); rooms.delete('__links'); }
  for (const [what, s] of [['roam', 'roam=1797190000-1797193000-2112345678.90000001'], ['zKillboard', 'zk=30003978-202612132000'], ['saved report with moved sides', 'rep=ABCDEFGHIJKLMNOP&s=99003581:B'], ['kill window with all=1 and moved sides', 'br=1797190000-1797193000-30003978&all=1&s=99003581:C']]) { x = await call('/link', { body: { src: s } }); check('works for: ' + what, x.s === 200 && (await call('/link/' + x.j.id)).j.src === s, JSON.stringify(x.j)); }
  for (const [what, s] of [['another web site', 'https://evil.example/'], ['script', 'br=<script>'], ['nothing', ''], ['a number', 5], ['extra parts', src + '&x=1']]) { x = await call('/link', { body: { src: s } }); check('refused: ' + what, x.s === 400, String(x.s)); }
  check('a body that is too big is refused', (await call('/link', { body: { src: 'br=' + '1'.repeat(4000) } })).s === 413);
  check('unknown codes, wrong lengths and the salt itself give a plain 404', (await call('/link/AAAAAAAAAA')).s === 404 && (await call('/link/salt')).s === 404 && (await call('/link/AAAAAAAAAAAAAAAA')).s === 404 && (await call('/link')).s === 404);
  check('another web site can neither make nor read codes', (await call('/link', { body: { src }, origin: 'https://evil.example' })).s === 403 && (await call('/link/' + id, { origin: 'https://evil.example' })).s === 403);
  x = await call('/link', { body: { src }, origin: DEV }); check('0.17.22: the test page may not use the live relay, report links included', x.s === 403 && x.h.get('access-control-allow-origin') !== DEV);
  { env.PAGE_URL = DEV + '/'; const y = await call('/link', { body: { src }, origin: DEV }), z = await call('/link', { body: { src }, origin: ORIGIN }), w = await handle(new Request('https://relay.example/b/AAAAAAAAAAAAAAAA'), env); delete env.PAGE_URL;
    check('...a relay set up for the test page serves that page and not the live one', y.s === 200 && y.h.get('access-control-allow-origin') === DEV && z.s === 403 && (await w.text()).includes(DEV + '/report.html'), y.s + ' ' + z.s); }
  x = await call('/shared', { tok: T.admin, origin: DEV }); const x2 = await call('/r/n8rth/roster', { tok: T.admin, origin: DEV }), x3 = await call('/feedback', { tok: T.admin, origin: DEV });
  check('...nor rooms, the alliance store or feedback', x.s === 403 && x2.s === 403 && x3.s === 403 && x.h.get('access-control-allow-origin') !== DEV);
  const st = stores.get('__links'), e = st.get('l:' + id);
  st.set('l:' + id, { ...e, at: Date.now() - 80 * 86400000 }); await call('/link', { body: { src } }); check('asking for a link again keeps it 90 more days', Date.now() - st.get('l:' + id).at < 5000);
  st.set('l:' + id, { ...e, at: Date.now() - 91 * 86400000 }); check('after 90 days the code is gone', (await call('/link/' + id)).s === 404);
  st.set('meta', { ...st.get('meta'), swept: 0 }); await call('/link', { body: { src: 'zk=k777' } }); check('...and it is deleted at the daily clean-up', !st.has('l:' + id) && st.has('salt'));
  for (let i = 0; i < 20050; i++) st.set('l:Z' + String(i).padStart(9, '0'), { src: 'zk=k123', at: Date.now() - 1e6 + i }); st.set('meta', { ...st.get('meta'), swept: 0 });
  await call('/link', { body: { src: 'zk=k778' } }); const nL = [...st.keys()].filter((k) => k.startsWith('l:')).length;
  check('store full: the oldest codes go first, newer ones stay', nL <= 20001 && !st.has('l:Z000000000') && st.has('l:Z000020049'), String(nL));
  rooms.get('__links').linkRate.clear(); let ok = 0; for (let i = 0; i < 45; i++) if ((await call('/link', { body: { src: 'zk=k9' + (100 + i) } })).s === 200) ok++;
  check('one address: at most 40 new codes in 10 minutes; known links still answer', ok === 40 && (await call('/link', { body: { src: 'zk=k778' } })).s === 200, String(ok));
  rooms.get('__links').linkRate.clear(); st.set('meta', { ...st.get('meta'), n: 2000 }); check('at most 2000 new codes a day in all', (await call('/link', { body: { src: 'zk=k5555' } })).s === 429);
}
console.log('0.17.19: Users and roles, hunters protected');
{
  const mc = env.MEMBER_CORPS; env.MEMBER_CORPS = '98335809';
  for (const q of rooms.values()) clearTimeout(q.keep);
  stores.delete('n8rth'); rooms.delete('n8rth'); stores.delete('__shared'); rooms.delete('__shared');
  for (let i = 80; i < 90; i++) CHARS[i] = { corporation_id: 98335809, alliance_id: 500 };
  CHARS[89] = { corporation_id: 555 };
  const N = { own: 1, adm: 80, fc: 81, h1: 82, h2: 83, h3: 84, tmOk: 85, tmNo: 86, fleet: 87, fc2: 88, out: 89 }, K = {};
  K.own = T.admin; for (const k of Object.keys(N)) if (k !== 'own') K[k] = await token(N[k], 'P ' + k);
  const op = async (by, o, id, name) => { const x = await call('/roles', { tok: K[by], body: { op: o, id: N[id] || id, name } }); for (const q of rooms.values()) { q.siteAt = 0; q.rate.clear(); } return x; };
  const says = { own: 'trouble', adm: 'fleet', fc: 'fleet', h1: 'hunter', h2: 'fleet', h3: 'trouble', tmOk: 'trouble', tmNo: 'trouble', fleet: 'fleet', fc2: 'hunter' };

  check('no login: nothing', (await call('/roles')).s === 404);
  check('a pilot outside the corporation: refused', (await call('/roles', { tok: K.out })).j.error === 'not_corp');
  check('an ordinary pilot cannot open the list or change a role', (await call('/roles', { tok: K.h1 })).s === 404 && (await op('h1', 'grantHunter', 'h1')).s === 404);
  let x = await call('/roles', { tok: K.own });
  check('the owner opens it; they are Admin and FC without a grant', x.s === 200 && x.j.me.owner && x.j.me.admin && x.j.me.fc && x.j.pilots.some((p) => p.id === 1 && p.owner && p.admin && p.fc), JSON.stringify(x.j).slice(0, 300));
  x = await op('own', 'grantAdmin', 'adm'); check('the owner gives Admin', x.s === 200 && x.j.pilots.find((p) => p.id === N.adm).admin);
  x = await op('adm', 'grantFC', 'fc'); check('an Admin gives FC', x.s === 200 && x.j.pilots.find((p) => p.id === N.fc).fc);
  await op('adm', 'grantFC', 'fc2');
  x = await op('fc', 'grantHunter', 'h1', 'P h1'); check('an FC gives Hunter', x.s === 200 && x.j.pilots.find((p) => p.id === N.h1).hunter && x.j.pilots.find((p) => p.id === N.h1).name === 'P h1');
  for (const o of ['grantFC', 'revokeFC', 'grantAdmin', 'revokeAdmin', 'revokeAllFC']) { x = await op('fc', o, 'fc2'); check('an FC cannot ' + o, x.s === 403 && x.j.error === 'not_allowed'); }
  for (const o of ['revokeAdmin', 'revokeFC', 'grantHunter', 'approve']) { x = await op('adm', o, 'own'); check('nobody else can change the owner: ' + o, x.s === 403 && x.j.error === 'owner'); }
  x = await op('own', 'grantHunter', 'own'); const y = await op('own', 'revokeHunter', 'own'); check('...the owner alone may switch Hunter on and off for themselves', x.s === 200 && x.j.pilots.find((p) => p.id === 1).hunter && y.s === 200 && !y.j.pilots.find((p) => p.id === 1).hunter);
  check('unknown words and bad IDs are refused', (await op('own', 'constructor', 'h1')).s === 400 && (await op('own', 'grantFC', 'x')).s === 400 && (await op('own', 'grantFC', -5)).s === 400);
  await op('fc', 'grantHunter', 'h2'); await op('fc', 'grantHunter', 'h3'); await op('fc', 'approve', 'h2'); await op('fc', 'approve', 'h3'); await op('fc', 'approve', 'tmOk');

  /* who gets whom, in N8RTH and in a private room */
  const want = { own: '*', adm: '*', fc: '*', fc2: '*', h1: ['own', 'tmOk'], h2: ['h3', 'own', 'tmOk'], h3: ['h2', 'own', 'tmOk'], tmOk: ['h1', 'h2', 'h3'], tmNo: [], fleet: [] }; /* 0.17.27: an Admin who shows as trouble maker (own) needs no approval */
  for (const [room, o] of [['n8rth', {}]]) {
    const send = (k, extra) => call('/r/' + room + '/sync', { tok: K[k], ...o, body: { report: { role: says[k], system: 30000142, ...extra } } });
    for (const k of Object.keys(says)) await send(k);
    for (const k of Object.keys(says)) {
      x = await send(k); const got = (x.j.roster || []).filter((e) => !e.me).map((e) => Object.keys(N).find((q) => N[q] === e.id)).sort().join(), exp = (want[k] === '*' ? Object.keys(says).filter((q) => q !== k) : want[k]).sort().join();
      check(room + ': ' + k + ' gets ' + (want[k] === '*' ? 'everyone' : exp || 'nobody else'), x.s === 200 && got === exp, got);
    }
    x = await send('fc'); const R = Object.fromEntries(x.j.roster.map((e) => [e.id, e.role]));
    check(room + ': the FC sees the right role on each pilot; a self-chosen "hunter" is fleet', R[N.h1] === 'hunter' && R[N.h2] === 'hunter' && R[N.h3] === 'hunter' && R[N.tmNo] === 'trouble' && R[N.fleet] === 'fleet' && R[N.fc2] === 'fleet', JSON.stringify(R));
    for (const k of ['tmNo', 'fleet']) { x = await send(k); const t = JSON.stringify(x.j); check(room + ': nothing in the whole answer to ' + k + ' names a hunter', !['P h1', 'P h2', 'P h3', '"id":' + N.h1, '"id":' + N.h2, '"id":' + N.h3].some((q) => t.includes(q)), t.slice(0, 160)); }
    await send('h1', { hidden: true }); x = await send('fc'); check(room + ': a HIDDEN hunter is hidden from FCs too, as before', !x.j.roster.some((e) => e.id === N.h1)); await send('h1');
  }
  x = await call('/r/n8rth/fleet', { tok: K.fc, body: { action: 'up' } }); check('an FC starts a fleet', x.s === 200);
  await call('/r/n8rth/fleet', { tok: K.fc, body: { action: 'ships', members: [{ id: 82, ship: 22430, sys: 30000144, name: 'P h1' }, { id: 999, ship: 22430, sys: 30000144, name: 'Someone' }] } });
  x = await call('/r/n8rth/sync', { tok: K.tmOk, body: {} }); check('...members placed from the EVE fleet list go to FCs only', !x.j.roster.some((e) => e.id === 999));

  /* an approval never changes its meaning */
  await op('fc', 'revokeHunter', 'h2'); says.h2 = 'trouble';
  x = await call('/r/n8rth/sync', { tok: K.h2, body: { report: { role: 'trouble', system: 30000142 } } });
  check('an approved hunter who loses Hunter and picks Trouble maker sees no hunters', x.j.me.role === 'trouble' && x.j.me.approved === false && x.j.roster.length === 1);
  await op('fc', 'grantHunter', 'tmOk');
  x = await call('/r/n8rth/sync', { tok: K.tmOk, body: { report: { role: 'trouble', system: 30000142 } } });
  { await role('grantAdmin', 5, { name: 'Fc Pilot' }); await call('/r/n8rth/report', { tok: T.fc, body: { role: 'trouble', system: 30000142 } }); await role('grantHunter', 2); await role('unapprove', 2);
    const seen = async () => (await call('/r/n8rth/sync', { tok: T.hunt, body: {} })).j.roster.some((e) => e.id === 5); const a = await seen(); await role('revokeAdmin', 5); const b = await seen();
    check('0.17.27: a hunter sees an Admin who shows as trouble maker without an approval; no longer once they are not Admin', a === true && b === false, a + ' ' + b); }
  check('an approved trouble maker who is made Hunter must be approved again', x.j.me.role === 'hunter' && x.j.me.approved === false && !x.j.roster.some((e) => !e.me && e.role === 'hunter'));

  /* the list */
  await call('/shared?ping=1&role=trouble', { tok: K.tmNo }); await call('/shared?ping=1&role=hunter', { tok: K.fleet });
  x = await call('/roles', { tok: K.fc }); const P = (k) => x.j.pilots.find((p) => p.id === N[k]);
  check('the FC gets the list: names, last seen, chosen role, and no locations', x.s === 200 && P('tmNo').role === 'trouble' && P('tmNo').last > 0 && P('fleet').role === 'fleet' && !JSON.stringify(x.j).includes('3000014'));
  check('...people with a role are listed even if they were not seen this week', P('h3') && P('h3').hunter && P('h3').last === 0);
  await op('own', 'revokeAllFC'); x = await call('/roles', { tok: K.own });
  check('"Revoke all FC" leaves the owner', x.j.pilots.filter((p) => p.fc).map((p) => p.id).join() === '1');
  check('...and a former FC loses the list and the full view at once', (await call('/roles', { tok: K.fc })).s === 404 && (await call('/r/n8rth/sync', { tok: K.fc, body: {} })).j.roster.every((e) => e.me));

  for (const q of rooms.values()) clearTimeout(q.keep);
  env.MEMBER_CORPS = mc; stores.delete('n8rth'); rooms.delete('n8rth');
}
console.log('0.17.20: locator');
{
  const mc = env.MEMBER_CORPS; env.MEMBER_CORPS = '98335809'; for (const q of rooms.values()) clearTimeout(q.keep);
  for (const n of ['n8rth', '__shared', '__locator']) { stores.delete(n); rooms.delete(n); }
  Object.assign(CHARS, { 80: { corporation_id: 98335809 }, 81: { corporation_id: 98335809 }, 82: { corporation_id: 98335809 }, 83: { corporation_id: 98335809 }, 700: { corporation_id: 555 } });
  const SC = ['esi-characters.read_notifications.v1'], K = { own: T.admin, loc: await token(80, 'Holder'), adm: await token(81, 'An Admin'), fc: await token(82, 'An FC'), pil: await token(83, 'A Pilot'), alt: await token(700, 'Loc Alt', { scp: SC }) };
  const HR = 3600000, iso = (h) => new Date(Date.now() - h * HR).toISOString(), store = () => stores.get('__locator'), lr = () => rooms.get('__locator');
  const N = { notes: [], reads: 0, rts: { 'rt-loc-alt-1': 700 }, scp: SC, revoked: false, down: false }, NAMES = { 501: 'Big Target', 502: 'Second Target' }, H40 = 'a'.repeat(40), f0 = globalThis.fetch;
  globalThis.fetch = async (u, o = {}) => {
    u = String(u); const j = (d, s = 200) => new Response(JSON.stringify(d), { status: s });
    if (u.includes('/v2/oauth/token')) { const rt = decodeURIComponent(/refresh_token=([^&]+)/.exec(String(o.body))[1]), id = N.rts[rt]; if (N.revoked || !id) return j({ error: 'invalid_grant' }, 400); return j({ access_token: await token(id, 'Loc Alt', { scp: N.scp }), refresh_token: rt, expires_in: 1199 }); }
    if (/characters\/700\/notifications/.test(u)) { N.reads++; return N.down ? j({}, 502) : j(N.notes); }
    if (u.includes('/universe/ids/')) { const q = JSON.parse(o.body)[0], e = Object.entries(NAMES).find(([, n]) => n.toLowerCase() === q.toLowerCase()); return j(e ? { characters: [{ id: +e[0], name: e[1] }] } : {}); }
    if (u.includes('/universe/names/')) { const i = JSON.parse(o.body)[0]; return NAMES[i] ? j([{ id: i, name: NAMES[i], category: 'character' }]) : j({}, 404); }
    if (u.includes('zkillboard.com/api/characterID/501/')) return j([{ killmail_id: 9001, zkb: { hash: H40 } }]);
    if (u.includes('/killmails/9001/')) return j({ killmail_id: 9001, killmail_time: iso(50), solar_system_id: 30000142, victim: { character_id: 7, ship_type_id: 587 }, attackers: [{ character_id: 501, ship_type_id: 22456 }] });
    return f0(u, o);
  };
  const ro = async (by, op, id) => { const x = await call('/roles', { tok: K[by], body: { op, id } }); for (const q of rooms.values()) { q.siteAt = 0; q.rate.clear(); } return x; };
  const loc = async (by, body, q = '') => { const x = await call('/loc' + q, { tok: K[by], body }); if (lr()) lr().rate.clear(); return x; };
  const hits = (list) => env.ROOMS.get('__locator').fetch(new Request('https://room/loc-hits', { method: 'POST', body: JSON.stringify({ hits: list }) })).then((x) => x.json());
  const note = (id, h, text) => ({ notification_id: id, type: 'LocateCharMsg', timestamp: iso(h), text });
  const yaml = (c, s, st) => 'agentLocation:\n  3: 10000002\n  5: 30000144\n  15: 60003760\ncharacterID: ' + c + '\nmessageIndex: 0\ntargetLocation:\n  3: 10000050\n  4: 20000500\n  5: ' + s + (st ? '\n  15: 60000001' : '') + '\n';

  await ro('own', 'grantAdmin', 81); await ro('own', 'grantFC', 82);
  let x = await ro('adm', 'grantLocator', 80); check('an Admin cannot give Locator', x.s === 403 && x.j.error === 'not_allowed'); x = await ro('fc', 'grantLocator', 80); check('...nor can an FC', x.s === 403);
  const a = await loc('loc'), b = await call('/loc/none', { tok: K.loc });
  check('without the role the answer is the same 404 as for an address that does not exist', a.s === 404 && b.s === 404 && JSON.stringify(a.j) === JSON.stringify(b.j) && (await call('/loc')).s === 404);
  for (const k of ['adm', 'fc', 'pil']) check('...Admin, FC and pilot alike: ' + k, (await loc(k)).s === 404 && (await loc(k, { op: 'add', id: 501 })).s === 404 && (await loc(k, undefined, '?h=501')).s === 404);
  x = await ro('own', 'grantLocator', 80); check('the owner gives Locator', x.s === 200 && x.j.pilots.find((p) => p.id === 80).locator);
  x = await call('/roles', { tok: K.fc }); check('...an FC sees the tag, but not whose locator characters are whose', x.j.pilots.find((p) => p.id === 80).locator === true && !JSON.stringify(x.j).includes('alts'));
  const s1 = await call('/r/n8rth/sync', { tok: K.loc, body: {} }), s2 = await call('/r/n8rth/sync', { tok: K.pil, body: {} });
  check('the holder\'s page is told; another pilot\'s answer does not contain the word', s1.j.me.locator === true && !/locator/i.test(JSON.stringify(s2.j)));

  x = await loc('loc', { op: 'add', name: 'Nobody Here' }); check('a name EVE does not know is refused', x.s === 400 && x.j.error === 'no_pilot');
  x = await loc('loc', { op: 'add', name: 'big target' }); let t = (x.j.targets || [])[0] || {};
  check('a target is added by name, with the last public killmail at once', x.s === 200 && t.id === 501 && t.name === 'Big Target' && t.sys === 30000142 && t.ship === 22456 && t.shipHow === 'kill', JSON.stringify(t));
  check('...twice is refused', (await loc('loc', { op: 'add', id: 501 })).j.error === 'listed');
  x = await loc('own'); check('...every holder (the owner is one) sees the same list', x.j.targets.length === 1);
  check('odd words and numbers are refused', (await loc('loc', { op: 'want', id: 501, ship: 'x' })).s === 400 && (await loc('loc', { op: 'want', id: 999, ship: 1 })).j.error === 'not_listed' && (await loc('loc', { op: 'nonsense', id: 501 })).s === 400 && (await loc('loc', { op: 'want', id: 'constructor', ship: 1 })).s === 400 && (await loc('loc', undefined, '?h=constructor')).s === 404);

  /* the kill feed */
  const NYX = 23913; await loc('loc', { op: 'want', id: 501, ship: NYX });
  check('the intel server is told who to look for (IDs only)', JSON.stringify(await (await env.ROOMS.get('__locator').fetch(new Request('https://room/loc-ids'))).json()) === '{"ids":[501]}');
  for (const p of ['loc-ids', 'loc-hits', 'loc-keys', 'loc-check', 'role-snap', 'old-page']) check('...that door is not open to the outside: /' + p, (await call('/' + p, { tok: K.own })).s === 404 && (await call('/r/__locator/' + p, { tok: K.own })).s === 404 && (await call('/r/n8rth/' + p, { tok: K.own })).s === 404);
  const sec = (h) => Math.floor((Date.now() - h * HR) / 1000);
  await hits([{ c: 501, t: sec(1), s: 30000144, ship: NYX, lost: 0 }, { c: 777, t: sec(1), s: 30000144, ship: 1, lost: 0 }, null, { c: 501, t: 'x', s: 1 }]);
  t = (await loc('loc')).j.targets[0]; check('a killmail moves the target and names the ship; pilots not on the list are dropped', t.sys === 30000144 && t.ship === NYX && t.how === 'kill' && ![...store().keys()].includes('h:777'));
  await hits([{ c: 501, t: sec(3), s: 30000150, ship: 587, lost: 0 }]); t = (await loc('loc')).j.targets[0]; check('an older killmail that arrives late does not move them back', t.sys === 30000144 && t.ship === NYX);
  await hits([{ c: 501, t: sec(0.5), s: 30000145, ship: NYX, lost: 1 }, { c: 501, t: sec(0.49), s: 30000145, ship: 670, lost: 1 }]);
  t = (await loc('loc')).j.targets[0]; check('losing the wanted ship is marked; the pod that follows does not count as their ship', t.dead > 0 && t.ship === NYX && t.how === 'loss');
  await hits([{ c: 501, t: sec(0.1), s: 30000145, ship: NYX, lost: 0 }]); t = (await loc('loc')).j.targets[0]; check('...seen in a new one: no longer "destroyed"', t.dead === 0);
  x = await loc('loc', { op: 'ship', id: 501, ship: 22430 }); t = x.j.targets[0]; check('a ship set by hand says so, and who set it', t.ship === 22430 && t.shipHow === 'hand' && t.shipBy === 'Holder');

  /* locator characters */
  x = await loc('loc', { op: 'key', at: K.pil, rt: 'rt-loc-alt-1', cid: 'client123' }); check('a login without the one permission is refused', x.s === 400 && x.j.error === 'bad_key');
  x = await loc('loc', { op: 'key', at: await token(700, 'Loc Alt', { scp: SC, key: evil }), rt: 'rt-loc-alt-1', cid: 'client123' }); check('...so is a login somebody else signed', x.s === 400);
  N.rts['rt-other-pilot'] = 701; x = await loc('loc', { op: 'key', at: K.alt, rt: 'rt-other-pilot', cid: 'client123' }); check('...and a key that belongs to another character', x.s === 400);
  x = await loc('pil', { op: 'key', at: K.alt, rt: 'rt-loc-alt-1', cid: 'client123' }); check('...and a pilot without the role', x.s === 404);
  x = await loc('loc', { op: 'key', at: K.alt, rt: 'rt-loc-alt-1', cid: 'client123' });
  check('the holder links an alt outside the corporation', x.s === 200 && x.j.mine.length === 1 && x.j.mine[0].id === 700 && x.j.mine[0].name === 'Loc Alt', JSON.stringify(x.j).slice(0, 200));
  check('...its key is stored encrypted and never sent back', store().get('lk')[700].c && !JSON.stringify([...store().values()]).includes('rt-loc-alt-1') && !JSON.stringify(x.j).includes(store().get('lk')[700].c));
  check('...it is read within seconds', alarms.get('__locator') - Date.now() < 5000);
  check('...the alt itself gets nothing', (await loc('alt')).j.error === 'not_corp');
  x = await call('/roles', { tok: K.own }); check('...the owner sees which characters belong to which main; an FC does not', JSON.stringify(x.j.pilots.find((p) => p.id === 80).alts) === '["Loc Alt"]' && !JSON.stringify((await call('/roles', { tok: K.fc })).j).includes('Loc Alt'));
  N.notes = [note(11, 0.05, yaml(501, 30000200, true)), note(12, 0.04, yaml(990000888, 30000201)), { notification_id: 13, type: 'CorpNewsMsg', timestamp: iso(0), text: 'body: private words' }, note(14, 0.03, 'something: else')];
  await lr().alarm(); x = await loc('loc'); t = x.j.targets[0];
  check('a locate result moves the target (docked)', t.sys === 30000200 && t.how === 'locate' && t.st === 1 && t.ship === 22430, JSON.stringify(t));
  check('...results for other pilots and other notifications are not kept anywhere', !/990000888|30000201|private words/.test(JSON.stringify([...store()])));
  check('...a result in an unknown layout is counted, so the pilot can report it', x.j.mine[0].odd === 1 && x.j.mine[0].ok > 0);
  check('...the next read is in 10 minutes', alarms.get('__locator') - Date.now() > 9 * 60000);
  for (const [n, text] of [['quoted keys, as other EVE tools see it', "agentLocation: \n  '3': 10000031\n  '5': 30000001\n  '15': 60100008\ncharacterID: 501\nmessageIndex: 1\ntargetLocation: \n  '3': 10000032\n  '4': 20000322\n  '5': 30000210\n  '15': 60100009\n"], ['one line', 'agentLocation: {3: 1, 5: 30000001}\ncharacterID: 501\nmessageIndex: 0\ntargetLocation: {3: 10000032, 5: 30000210}\n'], ['agent last, Windows line ends', 'characterID: 501\r\ntargetLocation:\r\n  3: 10000032\r\n  5: 30000210\r\nagentLocation:\r\n  5: 30000001\r\n']]) {
    const q = readLocate(text); check('layout: ' + n, q && q.id === 501 && q.sys === 30000210, JSON.stringify(q)); }
  x = await loc('loc', undefined, '?h=501'); check('the sightings are listed, newest first', x.s === 200 && x.j.h.length >= 5 && x.j.h[0][1] === 30000200 && x.j.h.every((e, i, l) => !i || l[i - 1][0] >= e[0]), JSON.stringify(x.j.h));
  N.notes.push(note(15, 30, yaml(502, 30000220))); await lr().alarm(); x = await loc('loc', { op: 'add', id: 502 }); await lr().alarm(); t = (await loc('loc')).j.targets.find((q) => q.id === 502);
  check('a new target picks up a locate that was run before they were listed', t.sys === 30000220 && t.how === 'locate', JSON.stringify(t));
  { const h = store().get('h:501'); h.push([Date.now() - 91 * 86400000, 30000142, 'kill', 1, 0]); store().set('h:501', h); check('sightings older than 90 days are not shown', !(await loc('loc', undefined, '?h=501')).j.h.some((e) => e[0] < Date.now() - 90 * 86400000)); }
  N.down = true; await lr().alarm(); x = await loc('loc'); check('EVE down: the key stays and the pilot sees why', /502/.test(x.j.mine[0].err) && !x.j.mine[0].gone); N.down = false;
  N.revoked = true; lr().fkTok.clear(); await lr().alarm(); x = await loc('loc');
  check('revoked at EVE: the key is deleted, the pilot is told to add it again', x.j.mine[0].gone === true && !store().get('lk')[700].c); N.revoked = false;
  const link = () => loc('loc', { op: 'key', at: K.alt, rt: 'rt-loc-alt-1', cid: 'client123' });
  await link(); x = await loc('own', { op: 'keydel', id: 700 }); check('Remove deletes the key at once (the owner may remove anyone\'s)', x.s === 200 && !store().get('lk')[700]);
  await link(); await ro('own', 'revokeLocator', 80); check('taking the role away deletes that pilot\'s keys at once and closes the list', !store().get('lk')[700] && (await loc('loc')).s === 404);
  await ro('own', 'grantLocator', 80); await link(); CHARS[80] = { corporation_id: 555 }; charCache.delete(80); store().get('lk')[700].corpAt = 0; lr().lk[700].corpAt = 0; await lr().alarm();
  check('...so does leaving the corporation, page open or not', !store().get('lk')[700]); CHARS[80] = { corporation_id: 98335809 }; charCache.delete(80);
  await link(); const get0 = env.ROOMS.get; lr().site = null; lr().siteAt = 0; env.ROOMS.get = (id) => id === 'n8rth' ? { fetch: async () => new Response('', { status: 500 }) } : get0(id);
  await lr().alarm(); x = await loc('loc'); env.ROOMS.get = get0; check('roles cannot be read: nobody gets the list, and no key is deleted by mistake', x.s === 503 && !!store().get('lk')[700].c);
  rooms.delete('__locator'); x = await loc('loc'); check('everything survives a restart', x.s === 200 && x.j.targets.length === 2 && x.j.mine.length === 1);
  x = await loc('loc', { op: 'remove', id: 501 }); check('removing a target deletes its sightings', x.j.targets.length === 1 && !store().has('h:501'));

  console.log('0.17.21: locator alerts, habits, company');
  stores.delete('__locator'); rooms.delete('__locator'); alarms.delete('__locator');
  const Z = { list: [], lists: 0, reads: 0, zdown: false, kdown: false, posts: [], hookS: 204 }, HOOK = 'https://discord.com/api/webhooks/123456789012345678/' + 'k'.repeat(68), H64 = 'b'.repeat(40), f1 = globalThis.fetch;
  Object.assign(NAMES, { 601: 'Quiet One' });
  globalThis.fetch = async (u, o = {}) => {
    u = String(u); const j = (d, s = 200) => new Response(JSON.stringify(d), { status: s });
    if (u.includes('discord.com/api/webhooks')) { Z.posts.push({ u, ...JSON.parse(o.body) }); return new Response(null, { status: Z.hookS }); }
    if (u.includes('zkillboard.com/api/characterID/502/')) { Z.lists++; return Z.zdown ? j({}, 520) : j(Z.list.map((k) => ({ killmail_id: k.id, zkb: { hash: H64 } }))); }
    const km = /killmails\/(\d+)\/b{40}/.exec(u); if (km) { Z.reads++; if (Z.kdown) return j({}, 502); const k = Z.list.find((q) => q.id === +km[1]); return j({ killmail_id: k.id, killmail_time: new Date(k.t).toISOString(), solar_system_id: k.s, victim: { character_id: k.lost ? 502 : 7, ship_type_id: k.ship }, attackers: [...(k.lost ? [] : [{ character_id: 502, ship_type_id: k.ship }]), ...k.with.map((c) => ({ character_id: c, ship_type_id: 1 })), { faction_id: 500010 }] }); }
    if (u.includes('/universe/names/') && JSON.parse(o.body).every((i) => i > 1000 || i === 601)) return j(JSON.parse(o.body).map((i) => ({ id: i, name: i === NYX ? 'Nyx' : i === 30000144 ? 'Perimeter' : 'Name ' + i, category: 'x' })));
    return f1(u, o);
  };
  /* 60 kills in the last 60 days at 19:xx-20:xx EVE, then older ones: 3 pilots always along, one blob of 80 */
  const day0 = Math.floor(Date.now() / 86400000) * 86400000 - 86400000;
  for (let i = 0; i < 60; i++) Z.list.push({ id: 7000 - i, t: day0 - i * 86400000 + (19 + i % 2) * HR + i * 1000, s: i % 3 ? 30000144 : 30000145, ship: 22456, with: i === 5 ? Array.from({ length: 80 }, (_, q) => 5000 + q) : [4001, ...(i % 2 ? [4002] : [])] });
  for (let i = 0; i < 20; i++) Z.list.push({ id: 6000 - i, t: Date.now() - (95 + i) * 86400000, s: 30000142, ship: 587, with: [4009] });
  x = await loc('loc', { op: 'add', id: 502 }); t = x.j.targets[0];
  check('a new target: 5 killmails at once, the rest is queued and a run is set for a minute from now', t.back === 75 && Z.reads === 5 && alarms.get('__locator') - Date.now() < 61000, JSON.stringify([t.back, Z.reads]));
  await lr().alarm(); check('...each run reads a few (the free plan allows 50 requests a run)', Z.reads === 30 && store().get('loc').t[502].back === 50, Z.reads); await lr().alarm(); await lr().alarm();
  check('...until 90 days back, then it stops', store().get('loc').t[502].back === 0 && !store().has('q:502') && Z.reads < 75 && !JSON.stringify(store().get('h:502')).includes('30000142'), Z.reads);
  x = await loc('loc', undefined, '?h=502'); const hb = x.j.hab;
  check('habits: hours (EVE time), one count per hour with a kill', hb.kills === 60 && hb.hours[19] === 30 && hb.hours[20] === 30 && hb.hours.reduce((q, w) => q + w) === 60, JSON.stringify(hb.hours));
  check('...home systems by the number of days seen there', JSON.stringify(hb.homes) === '[[30000144,40],[30000145,20]]', JSON.stringify(hb.homes));
  check('...company: who is on their kills, by name; a big blob does not count', hb.gangs === 59 && JSON.stringify(hb.mates) === '[[4001,"Name 4001",59],[4002,"Name 4002",' + (hb.mates[1] || [])[2] + ']]' && hb.mates[1][2] === 29, JSON.stringify(hb.mates));
  check('...an old loss read later does not mark the wanted ship as destroyed', await (async () => { await loc('loc', { op: 'want', id: 502, ship: 22456 }); Z.list = [{ id: 5000, t: Date.now() - 70 * 86400000 - 5000, s: 30000144, ship: 22456, lost: true, with: [] }]; const T = lr().loc.t[502]; delete T.back; await lr().alarm(); return !store().get('loc').t[502].dead && store().get('h:502').some((e) => e[2] === 'loss'); })());
  await loc('loc', { op: 'want', id: 502, ship: NYX });
  Z.zdown = true; delete lr().loc.t[502].back; let zl = Z.lists; await lr().alarm(); await lr().alarm(); check('zKillboard down: asked again in an hour, not every run', Z.lists === zl + 1 && store().get('loc').t[502].back === -1); lr().loc.t[502].retry = 1; Z.zdown = false; await lr().alarm(); check('...and then it works', store().get('loc').t[502].back === 0);
  Z.kdown = true; Z.list = Array.from({ length: 12 }, (_, i) => ({ id: 4000 + i, t: Date.now() - 9e8, s: 30000144, ship: 1, with: [] })); delete lr().loc.t[502].back; for (let i = 0; i < 8; i++) await lr().alarm(); check('EVE keeps failing on old killmails: it gives up, the list goes on', store().get('loc').t[502].back === 0); Z.kdown = false;

  /* alerts */
  await ro('own', 'grantLocator', 82); check('(the FC holds Locator now)', (await loc('fc')).s === 200);
  x = await loc('fc', { op: 'hook', url: HOOK }); check('only the owner can set the Discord webhook, and only the owner hears of it', x.s === 400 && !('hook' in (await loc('fc')).j) && (await loc('own')).j.hook.on === false);
  x = await loc('own', { op: 'hook', url: 'https://evil.example/api/webhooks/1/x' }); check('...a wrong address is refused', x.j.error === 'bad_webhook'); x = await loc('own', { op: 'hook', url: HOOK, role: 'everyone' }); check('...so is a role that is not a number', x.j.error === 'bad_role');
  x = await loc('own', { op: 'hook', url: HOOK, role: '998877665544332211' }); check('...it is kept encrypted and never sent back', x.j.hook.on === true && !JSON.stringify(x.j).includes('kkkk') && !JSON.stringify([...store()]).includes('kkkk'));
  x = await loc('own', { op: 'hooktest' }); check('...the test message arrives and says so', Z.posts.length === 1 && /Test/.test(Z.posts[0].content) && x.j.hook.at > 0 && x.j.hook.why === '');
  const hit = (h, s, ship, lost = 0, k = 1) => ({ c: 502, t: sec(h), s, ship, lost, k, m: [4001] }); Z.posts.length = 0;
  await hits([hit(0.1, 30000150, 22456)]); check('another ship: no alert', !(await loc('fc')).j.alerts.length && !Z.posts.length);
  await hits([hit(1.5, 30000151, NYX)]); check('the wanted ship, but an hour and a half ago: no alert', !(await loc('fc')).j.alerts.length && !Z.posts.length);
  await hits([hit(0.05, 30000144, NYX, 0, 88), hit(0.04, 30000144, NYX, 0, 89)]);
  x = await loc('fc'); check('the wanted ship just now: one alert, not one per killmail', x.j.alerts.length === 1 && x.j.alerts[0].name === 'Second Target' && x.j.alerts[0].ship === NYX && x.j.alerts[0].sys === 30000144, JSON.stringify(x.j.alerts));
  check('...a holder who is not FC does not get it', (await loc('loc')).s === 200 && !('alerts' in (await loc('loc')).j));
  check('...one Discord message: name, ship, system, link; only that role can be pinged', Z.posts.length === 1 && Z.posts[0].content === '<@&998877665544332211> **Second Target** is on a kill in a **Nyx**, Perimeter, 3 min ago. <https://zkillboard.com/kill/88/>' && JSON.stringify(Z.posts[0].allowed_mentions) === '{"parse":[],"roles":["998877665544332211"]}', JSON.stringify(Z.posts[0]));
  await hits([hit(0.02, 30000145, NYX)]); check('...moved to another system: a new alert', (await loc('fc')).j.alerts.length === 2 && Z.posts.length === 2);
  x = await loc('fc', { op: 'seen', n: 99 }); check('closing alerts takes real numbers only', x.j.alerts.length === 2); x = await loc('fc', { op: 'seen', n: x.j.alerts[0].n }); check('...closed for that FC, on every device; still there for others', !x.j.alerts.length && !(await loc('fc')).j.alerts.length && (await loc('own')).j.alerts.length === 2);
  check('...a holder who is not FC cannot use it', (await loc('loc', { op: 'seen', n: 1 })).s === 400);
  await hits([hit(0.01, 30000146, NYX, 1)]); check('losing it is not a "seen in it" alert', (await loc('own')).j.alerts.length === 2 && (await loc('own')).j.targets[0].dead > 0);
  Z.hookS = 404; await hits([hit(0, 30000147, NYX)]); x = await loc('own'); check('Discord refuses: the alert is still in the tool and the owner sees why', x.j.alerts.length === 3 && x.j.hook.why === 'webhook_refused'); Z.hookS = 204;
  lr().posts = Array(30).fill(Date.now()); Z.posts.length = 0; await hits([hit(-0.01, 30000148, NYX)]); check('...at most 30 Discord messages an hour', !Z.posts.length && (await loc('own')).j.hook.why === 'hourly_limit'); lr().posts = [];
  x = await loc('own', { op: 'hook', url: '', role: '' }); check('the role can be changed without typing the address again', x.s === 200 && x.j.hook.on && x.j.hook.role === ''); await loc('own', { op: 'hooktest' }); check('...no role: nobody is pinged', !/<@/.test(Z.posts[0].content) && JSON.stringify(Z.posts[0].allowed_mentions) === '{"parse":[],"roles":[]}');
  x = await loc('own', { op: 'hookdel' }); check('Remove forgets the webhook', x.j.hook.on === false && !store().get('loc').hook);
  x = await loc('own', { op: 'remove', id: 502 }); check('removing the target removes sightings, company, queue and its alerts', !store().has('h:502') && !store().has('m:502') && !store().has('q:502') && !x.j.alerts.length);
  { const T = lr().loc.t; T[601] = { id: 601, name: 'Quiet One', added: 1, want: 0 }; alarms.delete('__locator'); await env.ROOMS.get('__locator').fetch(new Request('https://room/loc-ids')); check('a target from before this version starts reading by itself', alarms.get('__locator') > Date.now()); }
  globalThis.fetch = f0; env.MEMBER_CORPS = mc; stores.delete('n8rth'); rooms.delete('n8rth');
}
console.log('0.17.18: corporation only');
{
  env.MEMBER_CORPS = '98335809';
  const min = 60000, now = () => Math.floor(Date.now() / 1000), n8 = (tok, body) => call('/r/n8rth/sync', { tok, body: body || {} });
  const iatToken = async (id, name, iat) => { const h = b64u(Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'JWT-Signature-Key', typ: 'JWT' }))), p = b64u(Buffer.from(JSON.stringify({ sub: 'CHARACTER:EVE:' + id, name, iss: 'https://login.eveonline.com', aud: ['client123', 'EVE Online'], iat, exp: now() + 1100 }))); return h + '.' + p + '.' + b64u(new Uint8Array(await subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, new TextEncoder().encode(h + '.' + p)))); };
  CHARS[60] = { corporation_id: 555, alliance_id: 500 }; CHARS[61] = { corporation_id: 98335809, alliance_id: 500 }; CHARS[62] = { corporation_id: 98335809 };
  let x = await n8(await token(60, 'Alliance Mate'), { report: { role: 'hunter', system: 30000142 } });
  check('an alliance pilot from another corporation is refused in N8RTH', x.s === 403 && x.j.error === 'not_corp' && !rooms.get('n8rth').roster.has(60));
  await role('grantFC', 60, { name: 'Alliance Mate' });
  check('(that pilot is on the FC list)', rooms.get('n8rth').cfg.fcs.includes(60));
  x = await n8(await token(60, 'Alliance Mate'), { report: { role: 'hunter', system: 30000142 } });
  check('...FC does not get around the lock', x.s === 403 && x.j.error === 'not_corp' && !rooms.get('n8rth').roster.has(60));
  x = await call('/shared?ping=1', { tok: await token(60, 'Alliance Mate') });
  check('...and the bridges, structures and pilot list are closed too', x.s === 403 && ![...stores.get('__shared').keys()].includes('seen:60'));
  x = await n8(await token(62, 'No Alliance'));
  check('a corporation pilot is let in even if the corporation has no alliance', x.s === 200);

  /* leaving the corporation */
  const t61 = await token(61, 'Leaver');
  x = await n8(t61, { report: { role: 'hunter', system: 30000142 } });
  check('a member is in and on the roster', x.s === 200 && rooms.get('n8rth').roster.has(61));
  const calls = esiCalls; await n8(t61); await n8(t61);
  check('...the corporation is not asked again on every request', esiCalls === calls);
  stores.get('n8rth').set('fk', { 61: { name: 'Leaver', c: 'x', iv: 'y', set: Date.now(), used: Date.now() } });
  CHARS[61] = { corporation_id: 555, alliance_id: 500 };
  charCache.get(61).at -= 31 * min;
  x = await n8(t61, { report: { role: 'hunter', system: 30000142 } });
  check('...after leaving, the 30-minute check cuts them off, takes them off the roster and deletes their fleet key', x.s === 403 && x.j.error === 'not_corp' && !rooms.get('n8rth').roster.has(61) && !stores.get('n8rth').get('fk')[61]);
  check('...and the audit trail says so', rooms.get('n8rth').cfg.audit.some((a) => a.by === 61 && /not in the corporation/.test(a.what)));
  CHARS[61] = { corporation_id: 98335809 }; charCache.get(61).at -= 31 * min; await n8(t61); CHARS[61] = { corporation_id: 555 };
  charCache.get(61).at -= 5 * min;
  x = await n8(await iatToken(61, 'Leaver', now()));
  check('a renewed login is checked at once, not after 30 minutes', x.s === 403 && x.j.error === 'not_corp');

  /* EVE down */
  CHARS[61] = { corporation_id: 98335809 }; charCache.delete(61); await n8(t61); globalThis.affDown = true; charCache.get(61).at -= 40 * min;
  const c0 = esiCalls; x = await n8(t61); const y = await n8(t61);
  check('EVE down: a known member stays in, and EVE is not asked again on every request', x.s === 200 && y.s === 200 && esiCalls === c0 + 1, String(esiCalls - c0));
  charCache.get(61).at -= 90 * min; x = await n8(t61);
  check('...for at most 2 hours', x.s === 503 && x.j.error === 'eve_unreachable');
  charCache.delete(4); x = await n8(T.out);
  check('...a pilot nobody has checked yet is not let in', x.s === 503);
  globalThis.affDown = false;

  /* fleet keys are checked without the pilot's page */
  const real = Date.now; Date.now = () => real() + 16000; /* past the pause after a failed look-up */
  rooms.get('n8rth').cfg.fleet = null; stores.get('n8rth').set('fk', { 60: { name: 'Alliance Mate', c: 'x', iv: 'y', set: real(), used: real() } });
  await rooms.get('n8rth').alarm();
  check('a fleet key of a pilot outside the corporation is deleted by the watcher, page open or not', !stores.get('n8rth').get('fk')[60] && rooms.get('n8rth').cfg.audit.some((a) => a.by === 60 && /not in the corporation/.test(a.what)));
  Date.now = real;

  /* the N8RTH room made by an older version */
  stores.set('n8rth', new Map([['cfg', { created: 1, home: true, keyHash: '', admins: [], fcs: [5], names: {}, roleLock: { 71: 'hunter', 72: 'trouble' }, rules: [{ id: 1, kind: 'alliance', value: 99010468, name: 'the alliance', on: true }], nextRule: 2, settings: { fcSeeAll: true, matrix: { hunter: {}, trouble: {} } }, waiting: { 9: { name: 'Old' } }, audit: [] }]])); clearTimeout(rooms.get('n8rth').keep); rooms.delete('n8rth');
  x = await n8(T.hunt); const cf = stores.get('n8rth').get('cfg');
  check('the live N8RTH room changes over by itself: FCs kept, the list of pilots who waited is deleted', x.s === 200 && cf.fcs.includes(5) && !('waiting' in cf), JSON.stringify(cf.fcs));
  check('...hunters an Admin had assigned stay hunters; an assigned trouble maker or fleet pilot chooses again', cf.hunters.join() === '71' && cf.approved.length === 0, JSON.stringify([cf.hunters, cf.approved]));
  const mc = env.MEMBER_CORPS; delete env.MEMBER_CORPS; x = await n8(T.hunt); const z = await n8(await token(60, 'Alliance Mate')); env.MEMBER_CORPS = '';  const cr = env.CREATORS; env.CREATORS = ''; const w = await n8(T.hunt); env.CREATORS = cr; env.MEMBER_CORPS = mc;
  check('no MEMBER_CORPS setting: CREATORS counts; neither set: nobody gets in', x.s === 200 && z.s === 403 && w.s === 403);

  stores.delete('__links'); rooms.delete('__links'); /* the section above used up the day's limit */
  x = await call('/link', { body: { src: 'br=1797536196-1797549509-30003978' } });
  const rd = x.j && x.j.id ? await call('/link/' + x.j.id) : { s: 0 };
  check('report links stay open to anyone, no login', x.s === 200 && rd.s === 200, JSON.stringify(x.j));
  for (const q of rooms.values()) clearTimeout(q.keep);
}
{ /* 0.17.35: old kills of our corporation, a page at a time */
  const real = globalThis.fetch, C = 98335809; let ans = null, asked = '', head = null;
  globalThis.fetch = async (u, o = {}) => { u = String(u); if (!u.startsWith('https://zkillboard.com/')) return real(u, o); asked = u; head = o.headers; return ans(); };
  const km = (id, att, x = {}) => ({ killmail_id: id, killmail_time: '2016-03-04T05:06:07Z', solar_system_id: 30002537, victim: { character_id: 9, corporation_id: 5, alliance_id: 6, ship_type_id: 587, damage_taken: 10, items: [{ flag: 5, item_type_id: 1, note: 'a "quote" \\ } ] { [' }] }, attackers: att, zkb: { hash: 'ab'.repeat(20), totalValue: 1234567.8 }, ...x });
  const us = { character_id: 1, corporation_id: C, alliance_id: 77, ship_type_id: 24690, damage_done: 1 }, them = (i) => ({ character_id: 1000 + i, corporation_id: 3, alliance_id: 4, ship_type_id: 1, damage_done: 5000 - i, final_blow: i === 299 });
  const chunks = (t, n) => () => new Response(new ReadableStream({ start(c) { const b = new TextEncoder().encode(t); for (let i = 0; i < b.length; i += n) c.enqueue(b.slice(i, i + n)); c.close(); } }));
  const page = async (q = 'corp=' + C + '&y=2016&m=3&p=2') => { const l = (await (await env.ROOMS.get('__old').fetch(new Request('https://room/old-page?' + q))).text()).split('\n'); return { h: JSON.parse(l[0]), l: l.slice(1), k: l.slice(1).flatMap((x) => JSON.parse(x)) }; };
  const list = [km(1, [us]), km(2, [...Array.from({ length: 300 }, (_, i) => them(i)), us]), km(3, [them(1)], { victim: { character_id: 1, corporation_id: C, alliance_id: 77, ship_type_id: 670 } }), km(4, [them(2)])], T = JSON.stringify(list, null, 1);
  ans = chunks(T, 7); let r = await page();
  check('old kills: the right page is asked for, with our name on it', asked === 'https://zkillboard.com/api/corporationID/98335809/year/2016/month/3/page/2/' && /NORTH-BLACK-OPS/.test(head['User-Agent']), asked);
  check('...read in crumbs of 7 bytes, with brackets and quotes inside words', r.h.ok && r.h.n === 4 && r.h.thin === 1 && r.k.map((k) => k.id).join() === '1,2,3', JSON.stringify(r.h));
  check('...in the form of the live feed', JSON.stringify(r.k[0]) === JSON.stringify({ id: 1, t: 1457067967, s: 30002537, isk: 1234568, h: 'ab'.repeat(20), v: [9, 5, 6, 587, 10], a: [[1, C, 77, 24690, 1, 0]], n: 1 }), JSON.stringify(r.k[0]));
  check('...of a big fight 200 attackers: ours first, the final blow, then the most damage, and the true number', r.k[1].a.length === 200 && r.k[1].a[0][1] === C && r.k[1].a[1][5] === 1 && r.k[1].a[2][4] === 5000 && r.k[1].n === 301);
  ans = chunks(JSON.stringify(Array.from({ length: 200 }, (_, i) => km(i + 1, [us, ...Array.from({ length: 250 }, (_, j) => ({ ...them(j), character_id: 2100000000 + j, corporation_id: 98000001, alliance_id: 99000001 }))]))), 65536); r = await page(); check('...a full page of big fights comes in pieces the database can take', r.h.n === 200 && r.l.length > 1 && r.l.every((x) => x.length < 1000000) && new Set(r.k.map((k) => k.id)).size === 200, r.l.length + ' pieces');
  ans = chunks('[]', 1); r = await page(); check('...an empty page', r.h.ok && r.h.n === 0 && r.l.length === 0);
  const why = async (f) => { ans = f; return (await page()).h.why; };
  check('...anything else is a reason, never an empty page', (await why(chunks(T.slice(0, -40), 50))) === 'cut_off' && (await why(chunks('<html>no</html>', 50))) === 'no_list' && (await why(chunks('{"error":"x"}', 50))) === 'no_list' && (await why(chunks('"blocked"', 50))) === 'no_list' && (await why(chunks('', 5))) === 'cut_off' && (await why(() => new Response('', { status: 429, headers: { 'Retry-After': '90' } }))) === 'http_429' && (await why(() => { throw new Error('down'); })) === 'no_answer');
  ans = () => new Response('', { status: 403, headers: { 'Retry-After': '90' } }); check('...with the wait they ask for', (await page()).h.wait === 90); asked = ''; check('...odd questions are not passed on', (await page('corp=1&y=1&m=3&p=1')).h.why === 'bad_page' && asked === '');
  ans = chunks(JSON.stringify([{ killmail_id: 5, zkb: { hash: 'x' } }]), 50); r = await page(); check('...only numbers, no kills: said so', r.h.n === 1 && r.h.thin === 1 && r.l.length === 0);
  globalThis.fetch = real; for (const q of rooms.values()) clearTimeout(q.keep);
}
console.log('\n' + pass + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
