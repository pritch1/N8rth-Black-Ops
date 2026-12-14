/* Local test of the relay: real RS256 tokens signed with a test key (served as a mocked CCP JWKS), mocked ESI, Durable Objects in memory.
   Covers the brief Part 8.7 checklist parts that a server can prove. */
import fs from 'node:fs';
fs.writeFileSync('./.test_build.mjs', fs.readFileSync('./index.js', 'utf8') + '\nexport { handle, verifyToken, sha256 };\n');
const { handle, Room } = await import('./.test_build.mjs');
const { subtle } = globalThis.crypto;
let pass = 0, fails = 0;
const check = (n, ok, d = '') => { console.log((ok ? '  PASS  ' : '  FAIL  ') + n + (d ? '  (' + d + ')' : '')); ok ? pass++ : fails++; };
const b64u = (u8) => Buffer.from(u8).toString('base64url');
const kp = await subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pub = await subtle.exportKey('jwk', kp.publicKey);
const evil = await subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
async function token(id, name, opt = {}) {
  const h = b64u(Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'JWT-Signature-Key', typ: 'JWT' })));
  const p = b64u(Buffer.from(JSON.stringify({ sub: 'CHARACTER:EVE:' + id, name, iss: 'https://login.eveonline.com', aud: ['client123', 'EVE Online'], exp: Math.floor(Date.now() / 1000) + (opt.exp ?? 1000), scp: ['esi-location.read_location.v1'] })));
  const sig = new Uint8Array(await subtle.sign('RSASSA-PKCS1-v1_5', (opt.key || kp).privateKey, new TextEncoder().encode(h + '.' + p)));
  return h + '.' + p + '.' + b64u(sig);
}
const CHARS = { 1: { corporation_id: 98335809, alliance_id: 500 }, 2: { corporation_id: 98335809, alliance_id: 500 }, 3: { corporation_id: 98335809, alliance_id: 500 }, 4: { corporation_id: 777, alliance_id: 888 }, 5: { corporation_id: 98335809, alliance_id: 500 } };
let esiCalls = 0;
globalThis.fetch = async (u) => {
  u = String(u);
  if (u.includes('/oauth/jwks')) return new Response(JSON.stringify({ keys: [{ ...pub, kid: 'JWT-Signature-Key', alg: 'RS256' }, { kty: 'EC', kid: 'other' }] }));
  const m = /characters\/(\d+)\//.exec(u); if (m) { esiCalls++; return CHARS[m[1]] ? new Response(JSON.stringify(CHARS[m[1]])) : new Response('{}', { status: 404 }); }
  return new Response('', { status: 404 });
};
/* in-memory Durable Objects: one Room per name; "restart" drops the instance but keeps storage */
const stores = new Map(), rooms = new Map();
const mkState = (name) => { if (!stores.has(name)) stores.set(name, new Map()); const s = stores.get(name); return { storage: { get: async (k) => structuredClone(s.get(k)), put: async (k, v) => { s.set(k, structuredClone(v)); } } }; };
const env = { CREATORS: '98335809', CLIENT_IDS: 'client123', ROOMS: { idFromName: (n) => n, get: (n) => { if (!rooms.has(n)) rooms.set(n, new Room(mkState(n), env)); return rooms.get(n); } } };
const ORIGIN = 'https://pritch1.github.io';
async function call(path, { tok, key, body, method, origin = ORIGIN } = {}) {
  const h = { Origin: origin }; if (tok) h.Authorization = 'Bearer ' + tok; if (key) h['X-Room-Key'] = key;
  const r = await handle(new Request('https://relay.example' + path, { method: method || (body ? 'POST' : 'GET'), headers: h, body: body ? JSON.stringify(body) : undefined }), env);
  let j = null; try { j = await r.json(); } catch (_) { /* empty */ }
  return { s: r.status, j, h: r.headers };
}
const T = { admin: await token(1, 'Admin Pilot'), hunt: await token(2, 'Hunter Pilot'), tm: await token(3, 'Trouble Pilot'), out: await token(4, 'Outsider'), fc: await token(5, 'Fc Pilot') };
const KEY = 'correct horse battery';

console.log('Unauthenticated and outsiders get nothing');
let r = await call('/r/northerners/roster');
check('no login: 404, nothing useful', r.s === 404 && JSON.stringify(r.j) === '{"error":"not_found"}');
r = await call('/r/northerners/roster', { tok: (await token(1, 'Admin Pilot', { key: evil })), key: KEY });
check('a token signed by someone else is refused (404)', r.s === 404);
r = await call('/r/northerners/roster', { tok: await token(1, 'Admin Pilot', { exp: -120 }), key: KEY });
check('an expired token is refused (404)', r.s === 404);
r = await call('/r/northerners/create', { tok: T.out, key: KEY, body: {} });
check('only the allowed corporation can create a room', r.s === 404);
r = await call('/r/northerners/roster', { tok: T.admin, key: KEY });
check('a room that does not exist looks the same as a wrong key (404)', r.s === 404);
r = await call('/r/northerners/roster', { tok: T.admin, key: KEY, origin: 'https://evil.example' });
check('another web site is refused (403)', r.s === 403);

console.log('Create, admit, share');
r = await call('/r/northerners/create', { tok: T.admin, key: KEY, body: {} });
check('the admin creates the room', r.s === 200 && r.j.created);
check('the room stores only a key hash, rules, roles, settings and audit (no locations)', (() => { const c = stores.get('northerners').get('cfg'); return c.keyHash.length === 64 && !JSON.stringify(c).includes(KEY) && !('roster' in c); })());
r = await call('/r/northerners/create', { tok: T.admin, key: KEY, body: {} });
check('a room cannot be created twice', r.s === 404);
r = await call('/r/northerners/roster', { tok: T.hunt, key: 'wrong key' });
check('wrong key: 404', r.s === 404);
r = await call('/r/northerners/roster', { tok: T.out, key: KEY });
check('logged in but not on the allow list: 404', r.s === 404);
r = await call('/r/northerners/report', { tok: T.out, key: KEY, body: { role: 'hunter', system: 30000142 } });
check('an outsider cannot report', r.s === 404);
await call('/r/northerners/report', { tok: T.hunt, key: KEY, body: { role: 'hunter', system: 30000001, ship: 11172 } });
await call('/r/northerners/report', { tok: T.tm, key: KEY, body: { role: 'trouble', system: 30000005 } });
r = await call('/r/northerners/roster', { tok: T.hunt, key: KEY });
check('a hunter sees trouble makers and itself, not other hunters (0.12.2 default)', r.s === 200 && r.j.roster.length === 2 && r.j.roster.some((e) => e.role === 'trouble' && e.sys === 30000005) && r.j.roster.every((e) => e.role === 'trouble' || e.me));
r = await call('/r/northerners/roster', { tok: T.tm, key: KEY });
check('a trouble maker sees only their own entry (0.12.2 default)', r.j.roster.length === 1 && r.j.roster[0].me);
r = await call('/r/northerners/roster', { tok: T.admin, key: KEY });
check('the Admin sees everyone', r.j.roster.length === 2);
await call('/r/northerners/roster', { tok: T.admin, key: KEY });
r = await call('/r/northerners/roster', { tok: T.hunt, key: KEY });
check('"who can see me" counts current viewers allowed to see me (the Admin)', r.j.whoSees.count === 1 && r.j.whoSees.kinds.includes('Admin'), JSON.stringify(r.j.whoSees));

console.log('Hidden, force-see, assigned roles');
await call('/r/northerners/report', { tok: T.tm, key: KEY, body: { role: 'trouble', system: 30000005, hidden: true } });
r = await call('/r/northerners/roster', { tok: T.hunt, key: KEY });
check('a HIDDEN pilot keeps reporting but members do not see them', !r.j.roster.some((e) => e.id === 3));
r = await call('/r/northerners/roster', { tok: T.admin, key: KEY });
check('...nor does the Admin without the override', !r.j.roster.some((e) => e.id === 3));
r = await call('/r/northerners/roster?force=1', { tok: T.admin, key: KEY });
check('Admin "see hidden pilots" shows them (location kept)', r.j.roster.some((e) => e.id === 3 && e.hidden && e.sys === 30000005));
r = await call('/r/northerners/roster?force=1', { tok: T.hunt, key: KEY });
check('the override does nothing for a non-admin', !r.j.roster.some((e) => e.id === 3));
r = await call('/r/northerners/roster', { tok: T.tm, key: KEY });
check('the hidden pilot is told they are hidden and still sees their own entry', r.j.me.hidden === true && r.j.roster.some((e) => e.me));
r = await call('/r/northerners/admin', { tok: T.admin, key: KEY });
check('using the override is written to the audit trail', r.j.audit.some((a) => /see hidden pilots/.test(a.what)));
await call('/r/northerners/report', { tok: T.tm, key: KEY, body: { role: 'trouble', system: 30000005 } });
await call('/r/northerners/admin', { tok: T.admin, key: KEY, body: { op: 'setRole', id: 2, role: 'trouble' } });
await call('/r/northerners/report', { tok: T.hunt, key: KEY, body: { role: 'hunter', system: 30000001 } });
r = await call('/r/northerners/roster', { tok: T.hunt, key: KEY });
check('an assigned role wins over the pilot\'s choice', r.j.me.roleLock === 'trouble' && r.j.roster.find((e) => e.me).role === 'trouble');
await call('/r/northerners/admin', { tok: T.admin, key: KEY, body: { op: 'setRole', id: 2, role: '' } });
await call('/r/northerners/report', { tok: T.hunt, key: KEY, body: { role: 'hunter', system: 30000001 } });
r = await call('/r/northerners/roster', { tok: T.hunt, key: KEY });
check('clearing it lets the pilot choose again', r.j.me.roleLock === null && r.j.roster.find((e) => e.me).role === 'hunter');

console.log('One-call sync (0.13.1)');
r = await call('/r/northerners/sync', { tok: T.tm, key: KEY, body: { report: { role: 'trouble', system: 30000077 } } });
check('sync reports and returns the roster in one request', r.s === 200 && r.j.roster.some((e) => e.me && e.sys === 30000077));
r = await call('/r/northerners/sync', { tok: T.tm, key: KEY, body: {} });
check('sync without a report only reads (OFF pilots)', r.s === 200 && r.j.roster.some((e) => e.me && e.sys === 30000077));
r = await call('/r/northerners/sync', { tok: T.out, key: KEY, body: { report: { role: 'hunter', system: 1 } } });
check('sync still refuses outsiders', r.s === 404);

console.log('OFF removes at once');
await call('/r/northerners/leave', { tok: T.hunt, key: KEY, body: {} });
r = await call('/r/northerners/roster', { tok: T.tm, key: KEY });
check('OFF (leave) removes the hunter at once, seen from another pilot', !r.j.roster.some((e) => e.id === 2));

console.log('Roles');
r = await call('/r/northerners/admin', { tok: T.fc, key: KEY });
check('a non-admin gets nothing from admin', r.s === 404);
await call('/r/northerners/report', { tok: T.fc, key: KEY, body: { role: 'hunter', system: 30000009 } });
r = await call('/r/northerners/roster', { tok: T.fc, key: KEY });
check('before FC: the pilot sees like a hunter', r.j.me.fc === false);
r = await call('/r/northerners/admin', { tok: T.admin, key: KEY, body: { op: 'grantFC', id: 5 } });
r = await call('/r/northerners/roster', { tok: T.fc, key: KEY });
check('FC grant takes effect at once', r.j.me.fc === true && r.j.me.view.all === true);
await call('/r/northerners/admin', { tok: T.admin, key: KEY, body: { op: 'setting', fcSeeAll: false, matrix: { hunter: { trouble: false } } } });
r = await call('/r/northerners/roster', { tok: T.fc, key: KEY });
check('"FC sees everything" OFF changes what the FC sees', r.j.me.view.all === false && !r.j.roster.some((e) => e.role === 'trouble'), JSON.stringify(r.j.roster));
await call('/r/northerners/admin', { tok: T.admin, key: KEY, body: { op: 'setting', fcSeeAll: true, matrix: { hunter: { trouble: true } } } });
await call('/r/northerners/admin', { tok: T.admin, key: KEY, body: { op: 'revokeAllFC' } });
r = await call('/r/northerners/roster', { tok: T.fc, key: KEY });
check('"Revoke all FC" works at once', r.j.me.fc === false);
r = await call('/r/northerners/admin', { tok: T.admin, key: KEY });
check('audit trail records grants and revokes, never locations', r.j.audit.some((a) => /granted FC/.test(a.what)) && r.j.audit.some((a) => /revoked ALL FC/.test(a.what)) && !JSON.stringify(r.j.audit).includes('3000000'));
check('admin view has rules, roles, members, no locations', Array.isArray(r.j.rules) && Array.isArray(r.j.members) && !JSON.stringify(r.j).includes('30000005'));

console.log('Allow rules');
const rule = r.j.rules[0];
await call('/r/northerners/admin', { tok: T.admin, key: KEY, body: { op: 'toggleRule', id: rule.id } });
r = await call('/r/northerners/roster', { tok: T.tm, key: KEY });
check('switching the corporation rule off locks members out (admin keeps access)', r.s === 404 && (await call('/r/northerners/roster', { tok: T.admin, key: KEY })).s === 200);
r = await call('/r/northerners/roster', { tok: T.admin, key: KEY });
check('...and their roster entries are gone', !r.j.roster.some((e) => e.id === 3));
await call('/r/northerners/admin', { tok: T.admin, key: KEY, body: { op: 'addRule', kind: 'char', value: 4, name: 'Outsider' } });
r = await call('/r/northerners/roster', { tok: T.out, key: KEY });
check('a character rule lets that one pilot in', r.s === 200);
await call('/r/northerners/admin', { tok: T.admin, key: KEY, body: { op: 'toggleRule', id: rule.id } });

console.log('Key rotation and restart');
await call('/r/northerners/report', { tok: T.hunt, key: KEY, body: { role: 'hunter', system: 30000001 } });
await call('/r/northerners/admin', { tok: T.admin, key: KEY, body: { op: 'rotateKey', key: 'new secret key 2' } });
r = await call('/r/northerners/roster', { tok: T.hunt, key: KEY });
check('rotating the key kicks everyone with the old key', r.s === 404);
r = await call('/r/northerners/roster', { tok: T.hunt, key: 'new secret key 2' });
check('the new key works', r.s === 200 && r.j.roster.length === 0);
await call('/r/northerners/report', { tok: T.hunt, key: 'new secret key 2', body: { role: 'hunter', system: 30000001 } });
rooms.clear(); /* relay restart: memory gone, storage kept */
r = await call('/r/northerners/roster', { tok: T.admin, key: 'new secret key 2' });
check('relay restart leaves no pilot data behind (roster empty, room settings kept)', r.s === 200 && r.j.roster.length === 0 && r.j.me.admin === true);
check('stored room data never holds a location', !JSON.stringify([...stores.get('northerners').values()]).includes('30000001'));

console.log('Limits');
let last = 0; for (let i = 0; i < 45; i++) last = (await call('/r/northerners/roster', { tok: T.admin, key: 'new secret key 2' })).s;
check('rate limited (429 after 40 calls in 10 s)', last === 429);
check('CORS answers only the tool\'s address', (await call('/health')).h.get('access-control-allow-origin') === ORIGIN);
check('character lookups are cached', esiCalls <= 6, String(esiCalls));
console.log('Stays awake (0.15.2)');
{ const room = rooms.get('northerners'); check('every request arms the keep-awake timer, so Cloudflare does not hibernate the room and drop the roster', !!room.keep); clearTimeout(room.keep); for (const r of rooms.values()) clearTimeout(r.keep); }
console.log('Security review (0.16.0)');
{
  let x = await call('/r/lockroom/create', { tok: T.admin, key: 'short', body: {} });
  check('a room key under 8 characters cannot create a room', x.s === 404);
  x = await call('/r/lockroom/create', { tok: T.admin, key: 'lock room key 1', body: {} }); check('(room created with a proper key)', x.s === 200);
  for (let i = 0; i < 10; i++) x = await call('/r/lockroom/sync', { tok: T.hunt, key: 'guess-' + i, body: {} });
  x = await call('/r/lockroom/sync', { tok: T.hunt, key: 'lock room key 1', body: {} });
  check('10 wrong room keys lock that pilot out: the right key is refused for 15 minutes', x.s === 404);
  x = await call('/r/lockroom/sync', { tok: T.admin, key: 'lock room key 1', body: {} }); check('...other pilots are not affected', x.s === 200);
  x = await call('/r/lockroom/admin', { tok: T.admin, key: 'lock room key 1' });
  check('...and the lock-out is written to the audit trail once', x.j.audit.filter((e) => /locked out for 15 minutes/.test(e.what)).length === 1);
  const big = await handle(new Request('https://relay.example/r/lockroom/sync', { method: 'POST', headers: { Origin: ORIGIN, Authorization: 'Bearer ' + T.admin, 'X-Room-Key': 'lock room key 1', 'Content-Length': '5000' }, body: 'x'.repeat(10) }), env);
  check('a body announced over 4000 bytes is refused before it is read', big.status === 413);
  for (const r of rooms.values()) clearTimeout(r.keep);
}
console.log('\n' + pass + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
