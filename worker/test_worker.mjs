/* Local test: worker against an in-memory SQLite that mimics D1, with mocked R2Z2 and ESI. Counts rows read/written roughly via changes. */
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
fs.writeFileSync('./.test_build.mjs', fs.readFileSync('./index.js', 'utf8') + '\nexport { compact, buildIntel, migrate, collect, refreshIntel, prune, collectEsi, route, cron };\n');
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
  return new Response('', { status: 404 });
};
const minute = Math.floor(Date.now() / 60000);
await W.migrate(DB);
check('migration creates kill_min and sets schema 2, old table untouched', sq.prepare("SELECT value FROM collector_state WHERE key='schema'").get().value === '2' && sq.prepare('SELECT COUNT(*) n FROM killmails').get().n === 1);
check('migration runs once', (await W.migrate(DB)) === false);
edge = 1000 + 5; /* pointer says 1005; collector starts 5 behind = 1000 */
const r = await W.collect(DB, minute);
check('collector reads packets up to the live edge (old and new "esi" packet shape) and stores ONE row for the minute', r.read === 12 && r.stored === 12 && sq.prepare('SELECT COUNT(*) n FROM kill_min').get().n === 1, JSON.stringify(r));
const row = JSON.parse(sq.prepare('SELECT data FROM kill_min').get().data)[0];
check('compact kill keeps id, system, attackers, sides, primary org', row[0] === 1 && row[2] === 30002537 && row[7].length === 4 && row[8].includes(99) && row[8].includes(77) && row[9] === 99, JSON.stringify(row));
check('compact kill (0.11) keeps victim corp/alliance, attacker ships and corps', row.length === 14 && Array.isArray(row[12]) && Array.isArray(row[13]), JSON.stringify(row.slice(10)));
await W.refreshIntel(DB, minute);
{ /* 0.17.0: after-action window */
  const rq = (q) => W.route(new Request('https://w.example/api/v1/kills' + q, { headers: { Origin: 'https://pritch1.github.io' } }), env).then(async (r) => ({ s: r.status, j: await r.json() }));
  let x = await rq('?from=' + (minute - 30) + '&to=' + (minute + 1));
  check('after-action: kills in a time window come back as compact rows', x.s === 200 && x.j.kills.length === 12 && x.j.kills[0][2] === 30002537, JSON.stringify(x.j).slice(0, 120));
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
await W.prune(DB, minute); check('prune removes batches older than 7 days', sq.prepare('SELECT COUNT(*) n FROM kill_min').get().n === 1);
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
