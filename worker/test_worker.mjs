/* Local test: worker against an in-memory SQLite that mimics D1, with mocked R2Z2 and ESI. Counts rows read/written roughly via changes. */
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
fs.writeFileSync('./.test_build.mjs', fs.readFileSync('./index.js', 'utf8') + '\nexport { compact, buildIntel, migrate, collect, refreshIntel, prune, collectEsi, route, cron, refreshTrack, trackMemo };\n');
const W = await import('./.test_build.mjs');
const sq = new DatabaseSync(':memory:');
sq.exec("CREATE TABLE collector_state(key TEXT PRIMARY KEY, value TEXT, updated_at INTEGER); CREATE TABLE killmails(killmail_id INTEGER PRIMARY KEY, raw_json TEXT); INSERT INTO killmails VALUES(1,'old');");
let stmts = 0;
class St { constructor(sql) { this.sql = sql; this.args = []; } bind(...a) { this.args = a; return this; }
  async first() { stmts++; return sq.prepare(this.sql).get(...this.args) ?? null; } async all() { stmts++; return { results: sq.prepare(this.sql).all(...this.args) }; }
  async run() { stmts++; const r = sq.prepare(this.sql).run(...this.args); return { meta: { changes: Number(r.changes) } }; } }
const DB = { prepare: (s) => new St(s), batch: async (list) => { sq.exec('BEGIN'); try { for (const s of list) await s.run(); sq.exec('COMMIT'); } catch (e) { sq.exec('ROLLBACK'); throw e; } } };
const env = { DB, INTEL_REPORT_TOKEN: 'secret-token' };
let edge = 1000, now0 = Date.now(), fails = 0, pass = 0;
const check = (n, ok, d = '') => { console.log((ok ? '  PASS  ' : '  FAIL  ') + n + (d ? '  (' + d + ')' : '')); ok ? pass++ : fails++; };
const km = (id, sys, chars, alli) => ({ killmail_id: id, hash: 'h', zkb: { totalValue: 25e6 }, killmail: { killmail_id: id, killmail_time: new Date(Date.now() - 60000).toISOString(), solar_system_id: sys, victim: { character_id: 9000 + id, ship_type_id: 587, alliance_id: 77 }, attackers: chars.map((c) => ({ character_id: c, corporation_id: 5, alliance_id: alli })) } });
const feed = new Map();
const esiShape = ({ killmail, ...rest }) => ({ ...rest, esi: killmail, sequence_id: 0 }); /* 0.16.4: R2Z2's current packet shape (Dec 2026) */
for (let i = 1; i <= 12; i++) feed.set(1000 + i, i % 2 ? km(i, 30002537, [1, 2, 3, 4], 99) : esiShape(km(i, 30002537, [1, 2, 3, 4], 99))); /* 12 kills (old and new packet shape) by the same 4 pilots in one system -> camp + gang */ /* 12 kills by the same 4 pilots in one system -> camp + gang */
global.fetch = async (u) => {
  u = String(u);
  const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (u.endsWith('/ephemeral/sequence.json')) return j({ sequence: edge });
  const m = /ephemeral\/(\d+)\.json$/.exec(u); if (m) return feed.has(+m[1]) ? j(feed.get(+m[1])) : new Response('', { status: 404 });
  if (u.includes('/system_kills/')) return j([{ system_id: 30002537, npc_kills: 5, ship_kills: 4, pod_kills: 1 }]);
  if (u.includes('/system_jumps/')) return j([{ system_id: 30002537, ship_jumps: 40 }]);
  if (u.includes('/sovereignty/map/')) return j([{ system_id: 30002537, alliance_id: 99 }]);
  if (u.includes('/status/')) return j({ players: 20000 });
  if (u.includes('/corporations/98335809/')) return j({ alliance_id: 99, name: 'The Northerners' });
  return new Response('', { status: 404 });
};
/* the after-action window rounds up to 10 minutes, so a clock minute ending in 9 would leave out the next-minute row */
const nowM = Math.floor(Date.now() / 60000), minute = nowM % 10 === 9 ? nowM - 1 : nowM;
await W.migrate(DB);
check('migration creates kill_min, our_kill and sets schema 3, old table untouched', sq.prepare("SELECT value FROM collector_state WHERE key='schema'").get().value === '3' && !!sq.prepare("SELECT name FROM sqlite_master WHERE name='our_kill'").get() && sq.prepare('SELECT COUNT(*) n FROM killmails').get().n === 1);
check('migration runs once', (await W.migrate(DB)) === false);
edge = 1000 + 5; /* pointer says 1005; collector starts 5 behind = 1000 */
const r = await W.collect(DB, minute);
check('collector reads packets up to the live edge (old and new "esi" packet shape) and stores ONE row for the minute', r.read === 12 && r.stored === 12 && sq.prepare('SELECT COUNT(*) n FROM kill_min').get().n === 1, JSON.stringify(r));
const row = JSON.parse(sq.prepare('SELECT data FROM kill_min').get().data)[0];
check('compact kill keeps id, system, attackers, sides, primary org', row[0] === 1 && row[2] === 30002537 && row[7].length === 4 && row[8].includes(99) && row[8].includes(77) && row[9] === 99, JSON.stringify(row));
check('compact kill (0.11) keeps victim corp/alliance, attacker ships and corps', row.length === 14 && Array.isArray(row[12]) && Array.isArray(row[13]), JSON.stringify(row.slice(10)));
await W.refreshIntel(DB, minute);
{ /* 0.17.1: our kills (battle reports) */
  check('before our alliance is known, nothing is kept as ours', sq.prepare('SELECT COUNT(*) n FROM our_kill').get().n === 0);
  const a = await W.refreshTrack(DB, {});
  check('our alliance is looked up from the corporation (The Northerners -> its alliance)', a === 99 && sq.prepare("SELECT value FROM collector_state WHERE key='track_alliance'").get().value === '99');
  const loss = km(13, 30002538, [7, 8], 55); loss.killmail.victim.alliance_id = 99; loss.killmail.victim.corporation_id = 4242; loss.killmail.attackers.push({ character_id: 9, corporation_id: 6, alliance_id: 55, ship_type_id: 24690, damage_done: 900, final_blow: true });
  feed.set(1013, loss); feed.set(1014, km(14, 30002539, [7], 55)); feed.set(1015, km(15, 30002537, Array.from({ length: 700 }, (_, x) => 10000 + x), 99));
  edge = 1015;
  const r2 = await W.collect(DB, minute + 1);
  check('a kill by us and a loss of ours are kept in full; a kill not involving us is not', r2.ours === 2 && sq.prepare('SELECT COUNT(*) n FROM our_kill').get().n === 2, JSON.stringify(r2));
  const rq = (p) => W.route(new Request('https://w.example' + p, { headers: { Origin: 'https://pritch1.github.io' } }), env).then(async (x) => ({ s: x.status, j: await x.json() }));
  let x = await rq('/api/v1/ours?days=1');
  check('"Our fights" list: id, time, system, ISK, loss flag', x.s === 200 && x.j.alliance === 99 && x.j.kills.length === 2 && x.j.kills.some((k) => k[0] === 13 && k[4] === 1) && x.j.kills.some((k) => k[0] === 15 && k[4] === 0), JSON.stringify(x.j));
  { const l = x.j.kills.find((k) => k[0] === 13), w = x.j.kills.find((k) => k[0] === 15);
    check('0.17.3: each row names our corps on it: the victim corp on a loss, our attackers\' corps on a kill (not the enemy\'s)', l && JSON.stringify(l[5]) === '[4242]' && w && JSON.stringify(w[5]) === '[5]', JSON.stringify([l, w])); }
  const now = Math.floor(Date.now() / 1000);
  x = await rq('/api/v1/ours/full?from=' + (now - 3600) + '&to=' + now);
  const f = x.j.kills && x.j.kills.find((k) => k.id === 13), big = x.j.kills && x.j.kills.find((k) => k.id === 15);
  check('battle report data: every attacker with corp, alliance, ship, damage and final blow', x.s === 200 && f && f.a.length === 3 && f.a[2][2] === 55 && f.a[2][3] === 24690 && f.a[2][5] === 1 && f.v[2] === 99, JSON.stringify(f));
  check('...a kill with 700 attackers keeps 500 and the true count', big && big.a.length === 500 && big.n === 700);
  x = await rq('/api/v1/ours/full?from=' + (now - 20 * 3600) + '&to=' + now);
  check('...a window over 12 hours is refused', x.s === 400);
  sq.prepare('INSERT INTO our_kill VALUES(?,?,?,?,?,?)').run(1, now - 91 * 86400, 30002537, 1, 0, '{}');
  await W.prune(DB, minute); check('prune removes our kills older than 90 days', !sq.prepare('SELECT 1 FROM our_kill WHERE id=1').get() && sq.prepare('SELECT COUNT(*) n FROM our_kill').get().n === 2);
  sq.prepare("UPDATE collector_state SET value='2' WHERE key='schema'").run(); sq.prepare('DROP TABLE our_kill').run();
  const seq0 = sq.prepare("SELECT value FROM collector_state WHERE key='r2z2_sequence'").get().value;
  await W.migrate(DB);
  check('upgrading from schema 2 adds our_kill and keeps the live-feed position', !!sq.prepare("SELECT name FROM sqlite_master WHERE name='our_kill'").get() && sq.prepare("SELECT value FROM collector_state WHERE key='r2z2_sequence'").get().value === seq0);
}
{ /* 0.17.0: after-action window */
  const rq = (q) => W.route(new Request('https://w.example/api/v1/kills' + q, { headers: { Origin: 'https://pritch1.github.io' } }), env).then(async (r) => ({ s: r.status, j: await r.json() }));
  let x = await rq('?from=' + (minute - 30) + '&to=' + (minute + 1));
  check('after-action: kills in a time window come back as compact rows', x.s === 200 && x.j.kills.length === 15 && x.j.kills[0][2] === 30002537, JSON.stringify(x.j).slice(0, 120));
  x = await rq('?from=' + (minute - 600) + '&to=' + minute);
  check('...a window over 6 hours is refused', x.s === 400);
  x = await rq('?from=' + (minute - 9 * 1440) + '&to=' + (minute - 9 * 1440 + 60));
  check('...and so is one older than 7 days', x.s === 400);
}
const intel = JSON.parse(sq.prepare("SELECT value FROM collector_state WHERE key='intel_cache'").get().value);
check('intel finds the camp and the gang trail', intel.camps.length === 1 && intel.camps[0].systemId === 30002537 && intel.gangs.length === 1 && intel.gangs[0].orgId === 99, JSON.stringify({ c: intel.camps.length, g: intel.gangs.length }));
const call = async (p, init = {}) => { const res = await W.default.fetch(new Request('https://x' + p, init), env); return { s: res.status, j: await res.json(), h: res.headers }; };
let a = await call('/api/v1/summary', { headers: { Origin: 'https://pritch1.github.io' } });
check('summary is served from the cache row, CORS for the site', a.s === 200 && a.j.killsLastHour === 12 && a.j.killmails.length === 12 && a.h.get('access-control-allow-origin') === 'https://pritch1.github.io');
{ const d = await call('/api/v1/summary', { headers: { Origin: 'https://north-black-ops-dev.northblackops.workers.dev' } }), e = await call('/api/v1/summary', { headers: { Origin: 'https://evil.example' } });
  check('0.17.4: the dev address may read; any other site still gets the main address back', d.h.get('access-control-allow-origin') === 'https://north-black-ops-dev.northblackops.workers.dev' && e.h.get('access-control-allow-origin') === 'https://pritch1.github.io');
  const l = await call('/api/v1/summary', { headers: { Origin: 'http://localhost:8080' } });
  check('0.17.5: a localhost page is not told it may read (same as the relay, S9)', l.h.get('access-control-allow-origin') === 'https://pritch1.github.io'); }
const s0 = stmts; await call('/api/v1/summary'); await call('/api/v1/intelligence'); await call('/api/v1/intelligence');
check('repeat API calls within 30 s hit memory, not D1 (at most 1 query for the new intel route)', stmts - s0 <= 1, 'queries=' + (stmts - s0));
await W.collectEsi(DB);
a = await call('/api/v1/esi'); check('hourly ESI snapshot stored and served', a.j.kills.length === 1 && a.j.sov[0].alliance_id === 99);
a = await call('/api/v1/history'); check('history served (small top-150 rows), full snapshot kept for PULSE', a.j.history.length === 1 && !!sq.prepare("SELECT 1 FROM collector_state WHERE key LIKE 'esi_full:%'").get());
a = await call('/api/v1/reports'); check('reports without token: 401', a.s === 401);
a = await call('/api/v1/reports', { method: 'POST', headers: { Authorization: 'Bearer secret-token' }, body: JSON.stringify({ type: 'camp', systemId: 30002537, systemName: 'Amamake', expiresInMinutes: 60 }) });
check('reports with token: saved', a.s === 200 && a.j.report.systemName === 'Amamake');
a = await call('/api/v1/reports', { method: 'POST', headers: { Authorization: 'Bearer secret-token' }, body: 'nonsense' }); check('bad report body: 400, no crash', a.s === 400);
a = await call('/api/v1/nope'); check('unknown path 404', a.s === 404);
sq.prepare('INSERT INTO kill_min VALUES(?,?,?)').run(minute - 8 * 1440, 1, '[]');
await W.prune(DB, minute); check('prune removes batches older than 7 days', sq.prepare('SELECT COUNT(*) n FROM kill_min').get().n === 2);
/* CPU: a realistic 2-hour window (~3000 kills, 20 attackers each) */
const big = []; for (let m = 0; m < 120; m++) { const l = []; for (let i = 0; i < 25; i++) l.push([m * 100 + i, Math.floor(Date.now() / 1000) - m * 60, 30000000 + (i % 300), 1, 587, 12.5, 20, Array.from({ length: 20 }, (_, x) => 100 + x + i), [1, 2], 99]); big.push({ data: JSON.stringify(l) }); }
let t = performance.now(); for (let n = 0; n < 5; n++) W.buildIntel(big, Date.now()); t = (performance.now() - t) / 5;
check('intel build CPU for 3000 kills is small (target < 10 ms on Cloudflare)', t < 25, t.toFixed(1) + ' ms here');
/* 0.16.0 (M16) */
a = await call('/api/v1/reports', { headers: { Authorization: 'Bearer secret-tokeN' } }); check('a token that differs in one letter is refused', a.s === 401);
const metaDB = { prepare: (q) => { const st = DB.prepare(q); const w = (x) => ({ bind: (...b) => w(x.bind(...b)), first: x.first.bind(x), run: async () => ({ ...(await x.run()), meta: { rows_read: 2, rows_written: 1 } }), all: async () => ({ ...(await x.all()), meta: { rows_read: 3, rows_written: 0 } }), _x: x }); return w(st); },
  batch: async (l) => { await DB.batch(l.map((x) => x._x || x)); return l.map(() => ({ meta: { rows_read: 1, rows_written: 1 } })); } };
await W.cron({ DB: metaDB }, '*/1 * * * *'); await W.cron({ DB: metaDB }, '*/1 * * * *');
const use = JSON.parse(sq.prepare("SELECT value FROM collector_state WHERE key=?").get('usage:' + new Date().toISOString().slice(0, 10)).value);
check('the collector counts its own D1 rows per day (one upsert per run)', use.runs === 2 && use.r > 2 && use.w > 2, JSON.stringify(use));
await W.refreshIntel(DB, minute); const sumRow = JSON.parse(sq.prepare("SELECT value FROM collector_state WHERE key='summary_cache'").get().value);
check('the summary carries today\'s collector use and the free-plan limits', sumRow.collector.usageToday && sumRow.collector.usageToday.runs === 2 && sumRow.collector.usageToday.freeReads === 5000000, JSON.stringify(sumRow.collector.usageToday));
const bad = await W.default.fetch(new Request('https://x/api/v1/reports', { headers: { Authorization: 'Bearer secret-token' } }), { INTEL_REPORT_TOKEN: 'secret-token', DB: { prepare: () => { throw new Error('secret detail'); } } });
const bj = await bad.json(); check('a server error does not echo its message', bad.status === 500 && !JSON.stringify(bj).includes('secret detail'), JSON.stringify(bj));
console.log('\n' + pass + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
