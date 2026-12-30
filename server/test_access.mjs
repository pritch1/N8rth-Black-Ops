/* Who may do what: every kind of pilot tries every ability, against the real code of both servers (EVE and the database are pretended).
   EXPECT is written out by hand on purpose. If you change ROLES in access.js, this test fails until you change the line here too. */
import { createRequire } from 'node:module';
import { ROLES } from './access.js';
import W from '../worker/index.js';
import { roleMemo } from '../worker/lock.js';
const { e2e } = createRequire(import.meta.url)('../tools/e2e.js');
let pass = 0, fails = 0; const check = (n, ok, d = '') => { console.log((ok ? '  PASS  ' : '  FAIL  ') + n + (d ? '  (' + d + ')' : '')); ok ? pass++ : fails++; };
const OWN = 1086224349, OURS = 98335809, ALLY = 99010468, WHERE = { 9: [555, 1], 8: [555, 1], 7: [556, ALLY], 6: [557, ALLY] }; /* the rest fly for the corporation */
const P = { 1: 'Plain Pilot', 2: 'Hugo Hunter', 3: 'Fern Command', 4: 'Ada Admin', 5: 'Lou Locator', 6: 'Ally Pilot', 7: 'Ally Command', 8: 'Left The Corp', 9: 'Stranger', 10: 'Hidden Pilot', 11: 'Seen Pilot', [OWN]: 'pritch1' };
const server = async (u, o) => /affiliation/.test(u) ? new Response(JSON.stringify(JSON.parse(o.body).map((i) => ({ character_id: i, corporation_id: (WHERE[i] || [OURS])[0], alliance_id: (WHERE[i] || [0, ALLY])[1] })))) : null;
const { relay, stores, rooms, env, token } = await e2e({ P, LOC: {}, OWN, browser: null, url: '', server });
const T = {}; for (const id of Object.keys(P)) T[id] = await token(+id);
const ask = async (id, path, body, key) => { const r = await relay(new Request('https://relay.example' + path, { method: body ? 'POST' : 'GET', headers: { Origin: 'https://northblackops.com', Authorization: 'Bearer ' + T[id], ...(key ? { 'X-Room-Key': key } : {}) }, body: body ? JSON.stringify(body) : undefined }), env); return { s: r.status, j: await r.json().catch(() => null) }; };

/* the intel server */
const db = { prepare: () => ({ bind() { return this; }, first: async () => null, all: async () => ({ results: [] }), run: async () => ({ meta: {} }) }), batch: async () => [] };
const intel = async (id, path) => { roleMemo.at = 0; return (await W.fetch(new Request('https://intel.example' + path, { headers: { Authorization: 'Bearer ' + T[id] } }), { DB: db, ROOMS: env.ROOMS, CLIENT_IDS: env.CLIENT_IDS, ...(env.MEMBER_ALLIANCES ? { MEMBER_ALLIANCES: env.MEMBER_ALLIANCES } : {}) })).status === 200; };

/* the scene: roles given by the owner through the real "Users and roles", two pilots in the home room, a private room with a key */
const setup = [];
await ask(OWN, '/r/n8rth/sync', { report: { system: 30000142, role: 'fleet' } });
await ask(OWN, '/shared', { ansi: 'Jita » Perimeter', harb: [] });
for (const [op, id] of [['grantHunter', 2], ['grantFC', 3], ['grantAdmin', 4], ['grantLocator', 5], ['grantFC', 7], ['grantFC', 8], ['grantAdmin', 8], ['grantLocator', 8]]) setup.push((await ask(OWN, '/roles', { op, id, name: P[id] })).s);
await ask(11, '/r/n8rth/sync', { report: { system: 30000142, role: 'fleet' } }); await ask(10, '/r/n8rth/sync', { report: { system: 30000142, role: 'fleet', hidden: true } });
check('the scene is set', setup.every((s) => s === 200), setup.join());

const REP = { t0: 1797000000, t1: 1797003600, sys: [30000142], kills: [[1, 'a'.repeat(40), 5]] };
const ok = (r) => r.s === 200 && !!r.j && r.j.ok !== false, names = (r) => ((r.j && r.j.roster) || []).map((e) => e.id);
const PROBE = {
  home: async (id) => ok(await ask(id, '/r/n8rth/roster')),
  bridges: async (id) => /Jita/.test(((await ask(id, '/shared')).j || {}).ansi || ''),
  intel: (id) => intel(id, '/api/v1/summary'),
  fights: async (id) => { const a = await intel(id, '/api/v1/ours?days=1'), b = await intel(id, '/api/v1/ours/classes'), c = await intel(id, '/api/v1/ours/kills?ships=11567&from=1&to=' + Math.floor(Date.now() / 1000)); return a === b && b === c ? a : 'differs: ' + a + ' ' + b; },
  capitals: (id) => intel(id, '/api/v1/capitals'),
  'see.all': async (id) => names(await ask(id, '/r/n8rth/roster')).includes(11),
  'see.hidden': async (id) => names(await ask(id, '/r/n8rth/roster?force=1')).includes(10),
  'op.set': async (id) => ok(await ask(id, '/r/n8rth/op', { target: 30000142, route: [] })),
  'fleet.run': async (id) => { const a = ok(await ask(id, '/r/n8rth/fleet')); return a === ok(await ask(id, '/r/n8rth/att')) ? a : 'PARTLY'; },
  'fleet.key': async (id) => ok(await ask(id, '/r/n8rth/fleetkey', { stop: true })),
  'report.save': async (id) => { const r = await ask(id, '/r/n8rth/rep', REP); return r.s === 200 || (r.j && r.j.error === 'bad_report'); },
  'alert.send': async (id) => ok(await ask(id, '/r/n8rth/alert', { kind: 'camp', key: 'x', text: 'x' })),
  'send.out': async (id) => { const a = ok(await ask(id, '/r/n8rth/send')), b = await ask(id, '/r/n8rth/send', { op: 'go', list: [[11, 30000142]] }); return a === (b.s === 200 || (b.j && b.j.error === 'nobody')) ? a : 'PARTLY'; },
  'room.admin': async (id) => ok(await ask(id, '/r/n8rth/admin')),
  'users.read': async (id) => ok(await ask(id, '/roles')),
  'roles.hunter': async (id) => ok(await ask(id, '/roles', { op: 'unapprove', id: 1 })),
  'roles.staff': async (id) => ok(await ask(id, '/roles', { op: 'revokeFC', id: 1 })),
  'roles.locator': async (id) => ok(await ask(id, '/roles', { op: 'revokeLocator', id: 1 })),
  locator: async (id) => ok(await ask(id, '/loc')),
  'locator.alerts': async (id) => { const r = await ask(id, '/loc'); return ok(r) && Array.isArray(r.j.alerts); },
  owner: async (id) => { const a = ok(await ask(id, '/shared', { ansi: 'Jita » Perimeter', harb: [] })), b = (await ask(id, '/feedback')).s === 200, c = (await ask(id, '/card')).s === 200; return a && b && c ? true : a || b || c ? 'PARTLY' : false; },
};
const BASE = 'home bridges intel fights', LEAD = BASE + ' capitals see.all op.set fleet.run fleet.key report.save alert.send send.out users.read roles.hunter', BOSS = LEAD + ' see.hidden room.admin roles.staff';
const EXPECT = [
  ['a pilot of another corporation', 9, ''], ['a former FC, Admin and Locator who left the corporation', 8, ''], ['a pilot of the alliance (not open to them today)', 6, ''], ['an alliance pilot who was given FC (not open today)', 7, ''],
  ['a pilot of the corporation', 1, BASE], ['a hunter', 2, BASE + ' capitals'], ['a Locator', 5, BASE + ' locator'],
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
check('every ability in the table is tried here', [...new Set(Object.values(ROLES).flatMap((r) => r.can))].every((a) => PROBE[a]));
for (const r of rooms.values()) clearTimeout(r.keep);
/* limits per address: one home is one asker */
const { askerOf } = await import('./asker.js'), from = (ip) => askerOf(new Request('https://x', { headers: ip ? { 'CF-Connecting-IP': ip } : {} }));
check('an IPv6 block counts as one address, however it is written', new Set(['2001:db8:1:2:3:4:5:6', '2001:0DB8:0001:0002::9', '2001:db8:1:2:ffff:ffff:ffff:ffff'].map(from)).size === 1 && from('2001:db8:1:2::9') === '2001:db8:1:2::/64', from('2001:db8:1:2::9'));
check('...the block beside it does not, nor do short ones run together', new Set(['2001:db8:1:3::9', '2001:db8:1:2::9', '2001:db8::9', '2001:db8::1:0:0:9', '::1', '2001:db8:0:1::'].map(from)).size === 5, ['2001:db8::9', '::1', '2001:db8:0:1::'].map(from).join(' '));
check('...an IPv4 address counts by itself; none is one group', from('203.0.113.7') === '203.0.113.7' && from('::ffff:203.0.113.7') === '203.0.113.7' && from('') === 'none');

console.log('\n' + pass + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
