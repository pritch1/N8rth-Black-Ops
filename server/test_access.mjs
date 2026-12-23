/* Who may do what: every kind of pilot tries every ability, against the real code of both servers (EVE and the database are pretended).
   EXPECT is written out by hand on purpose. If you change ROLES in access.js, this test fails until you change the line here too. */
import fs from 'node:fs'; import { createRequire } from 'node:module';
import { ROLES } from './access.js';
const { e2e } = createRequire(import.meta.url)('../tools/e2e.js');
let pass = 0, fails = 0; const check = (n, ok, d = '') => { console.log((ok ? '  PASS  ' : '  FAIL  ') + n + (d ? '  (' + d + ')' : '')); ok ? pass++ : fails++; };
const OWN = 1086224349, OURS = 98335809, ALLY = 99010468, WHERE = { 9: [555, 1], 8: [555, 1], 7: [556, ALLY], 6: [557, ALLY] }; /* the rest fly for the corporation */
const P = { 1: 'Plain Pilot', 2: 'Hugo Hunter', 3: 'Fern Command', 4: 'Ada Admin', 5: 'Lou Locator', 6: 'Ally Pilot', 7: 'Ally Command', 8: 'Left The Corp', 9: 'Stranger', 10: 'Hidden Pilot', 11: 'Seen Pilot', [OWN]: 'pritch1' };
const server = async (u, o) => /affiliation/.test(u) ? new Response(JSON.stringify(JSON.parse(o.body).map((i) => ({ character_id: i, corporation_id: (WHERE[i] || [OURS])[0], alliance_id: (WHERE[i] || [0, ALLY])[1] })))) : null;
const { relay, stores, rooms, env, token } = await e2e({ P, LOC: {}, OWN, browser: null, url: '', server });
const T = {}; for (const id of Object.keys(P)) T[id] = await token(+id);
const ask = async (id, path, body, key) => { const r = await relay(new Request('https://relay.example' + path, { method: body ? 'POST' : 'GET', headers: { Origin: 'https://pritch1.github.io', Authorization: 'Bearer ' + T[id], ...(key ? { 'X-Room-Key': key } : {}) }, body: body ? JSON.stringify(body) : undefined }), env); return { s: r.status, j: await r.json().catch(() => null) }; };

/* the intel server */
const tmp = new URL('../worker/.test_access.mjs', import.meta.url); fs.writeFileSync(tmp, fs.readFileSync(new URL('../worker/index.js', import.meta.url), 'utf8'));
const W = (await import(tmp.href)).default; fs.rmSync(tmp);
const db = { prepare: () => ({ bind() { return this; }, first: async () => null, all: async () => ({ results: [] }), run: async () => ({ meta: {} }) }), batch: async () => [] };
const intel = async (id, path) => (await W.fetch(new Request('https://intel.example' + path, { headers: { Authorization: 'Bearer ' + T[id] } }), { DB: db, CLIENT_IDS: env.CLIENT_IDS, ...(env.MEMBER_ALLIANCES ? { MEMBER_ALLIANCES: env.MEMBER_ALLIANCES } : {}) })).status === 200;

/* the scene: roles given by the owner through the real "Users and roles", two pilots in the home room, a private room with a key */
const KEY = 'room key 12345', setup = [];
await ask(OWN, '/r/n8rth/sync', { report: { system: 30000142, role: 'fleet' } });
await ask(OWN, '/shared', { ansi: 'Jita » Perimeter', harb: [] });
for (const [op, id] of [['grantHunter', 2], ['grantFC', 3], ['grantAdmin', 4], ['grantLocator', 5], ['grantFC', 7], ['grantFC', 8], ['grantAdmin', 8], ['grantLocator', 8]]) setup.push((await ask(OWN, '/roles', { op, id, name: P[id] })).s);
setup.push((await ask(1, '/r/backroom/create', {}, KEY)).s);
await ask(11, '/r/n8rth/sync', { report: { system: 30000142, role: 'fleet' } }); await ask(10, '/r/n8rth/sync', { report: { system: 30000142, role: 'fleet', hidden: true } });
check('the scene is set', setup.every((s) => s === 200), setup.join());

const REP = { t0: 1797000000, t1: 1797003600, sys: [30000142], kills: [[1, 'a'.repeat(40), 5]] };
const ok = (r) => r.s === 200 && !!r.j && r.j.ok !== false, names = (r) => ((r.j && r.j.roster) || []).map((e) => e.id);
const PROBE = {
  home: async (id) => ok(await ask(id, '/r/n8rth/roster')),
  rooms: async (id) => ok(await ask(id, '/r/backroom/roster', null, KEY)),
  bridges: async (id) => /Jita/.test(((await ask(id, '/shared')).j || {}).ansi || ''),
  intel: (id) => intel(id, '/api/v1/summary'),
  fights: (id) => intel(id, '/api/v1/ours?days=1'),
  'see.all': async (id) => names(await ask(id, '/r/n8rth/roster')).includes(11),
  'see.hidden': async (id) => names(await ask(id, '/r/n8rth/roster?force=1')).includes(10),
  'op.set': async (id) => ok(await ask(id, '/r/n8rth/op', { target: 30000142, route: [] })),
  'fleet.run': async (id) => ok(await ask(id, '/r/n8rth/fleet')),
  'fleet.key': async (id) => ok(await ask(id, '/r/n8rth/fleetkey', { stop: true })),
  'report.save': async (id) => { const r = await ask(id, '/r/n8rth/rep', REP); return r.s === 200 || (r.j && r.j.error === 'bad_report'); },
  'alert.send': async (id) => ok(await ask(id, '/r/n8rth/alert', { kind: 'camp', key: 'x', text: 'x' })),
  'wait.decide': async (id) => ok(await ask(id, '/r/n8rth/wait')),
  'room.admin': async (id) => ok(await ask(id, '/r/n8rth/admin')),
  'users.read': async (id) => ok(await ask(id, '/roles')),
  'roles.hunter': async (id) => ok(await ask(id, '/roles', { op: 'unapprove', id: 1 })),
  'roles.staff': async (id) => ok(await ask(id, '/roles', { op: 'revokeFC', id: 1 })),
  'roles.locator': async (id) => ok(await ask(id, '/roles', { op: 'revokeLocator', id: 1 })),
  locator: async (id) => ok(await ask(id, '/loc')),
  'locator.alerts': async (id) => { const r = await ask(id, '/loc'); return ok(r) && Array.isArray(r.j.alerts); },
  owner: async (id) => { const a = ok(await ask(id, '/shared', { ansi: 'Jita » Perimeter', harb: [] })), b = (await ask(id, '/feedback')).s === 200, c = (await ask(id, '/card')).s === 200; return a && b && c ? true : a || b || c ? 'PARTLY' : false; },
};
const BASE = 'home rooms bridges intel fights', LEAD = BASE + ' see.all op.set fleet.run fleet.key report.save alert.send wait.decide users.read roles.hunter', BOSS = LEAD + ' see.hidden room.admin roles.staff';
const EXPECT = [
  ['a pilot of another corporation', 9, ''], ['a former FC, Admin and Locator who left the corporation', 8, ''], ['a pilot of the alliance (not open to them today)', 6, ''], ['an alliance pilot who was given FC (not open today)', 7, ''],
  ['a pilot of the corporation', 1, BASE], ['a hunter', 2, BASE], ['a Locator', 5, BASE + ' locator'],
  ['an FC', 3, LEAD], ['an Admin', 4, BOSS], ['the owner', OWN, BOSS + ' roles.locator locator locator.alerts owner'],
];
async function run(list) {
  for (const [what, id, want] of list) {
    const got = []; for (const k of Object.keys(PROBE)) { const r = await PROBE[k](id); if (r) got.push(r === true ? k : k + ':' + r); for (const m of rooms.values()) m.rate.clear(); }
    const w = want.split(' ').filter(Boolean), more = got.filter((x) => !w.includes(x)), less = w.filter((x) => !got.includes(x));
    check(what + ' may: ' + (want || 'nothing at all'), !more.length && !less.length, (more.length ? 'TOO MUCH: ' + more.join(' ') + ' ' : '') + (less.length ? 'MISSING: ' + less.join(' ') : ''));
  }
}
await run(EXPECT);
{ /* two holders at once: rows add up */
  await ask(OWN, '/roles', { op: 'grantLocator', id: 3, name: P[3] }); await run([['an FC who also holds Locator', 3, LEAD + ' locator locator.alerts']]); await ask(OWN, '/roles', { op: 'revokeLocator', id: 3 });
  await ask(OWN, '/roles', { op: 'revokeFC', id: 3 }); await run([['an FC whose role was taken away', 3, BASE]]);
}
console.log('The day the Alliance row is switched on (MEMBER_ALLIANCES)');
env.MEMBER_ALLIANCES = String(ALLY);
await run([['a pilot of the alliance', 6, ROLES.ally.can.join(' ')], ['a pilot of another alliance', 9, ''], ['a pilot of the corporation, as before', 1, BASE]]);
{ const r = await ask(6, '/r/n8rth/roster'); check('...and sees only their own pin', r.s === 200 && names(r).every((i) => i === 6), JSON.stringify(names(r))); }
delete env.MEMBER_ALLIANCES; await run([['switched off again: a pilot of the alliance', 6, '']]);
await ask(1, '/r/n8rth/roster'); check('...and the home room keeps no rule for the alliance', stores.get('n8rth').get('cfg').rules.every((r) => r.kind !== 'alliance'));
check('every ability in the table is tried here', [...new Set(Object.values(ROLES).flatMap((r) => r.can))].every((a) => a === 'rooms.any' || PROBE[a]));
{ /* rooms.any: a room whose allow list no longer has the corporation */
  const c = stores.get('backroom').get('cfg'); stores.get('backroom').set('cfg', { ...c, rules: [] }); rooms.get('backroom').cfg = null;
  check('rooms.any: an Admin enters a room without being on its list, a plain pilot waits', ok(await ask(4, '/r/backroom/roster', null, KEY)) && (await ask(1, '/r/backroom/roster', null, KEY)).j.error === 'waiting');
}
for (const r of rooms.values()) clearTimeout(r.keep);
console.log('\n' + pass + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
