/* The database (Cloudflare D1): small values by name, tables, clean-up, and how much of the free daily allowance is used. */
export const SCHEMA = "3";
export const OURS_DAYS = 90, OURS_ATT = 500; /* keep our kills 90 days; at most 500 attackers stored per kill */
export const KEEP_MIN = 7 * 24 * 60;      /* keep 7 days of per-minute kill batches */
export async function stateGet(db, key) { const r = await db.prepare("SELECT value FROM collector_state WHERE key=?").bind(key).first(); return r ? r.value : null; }
export function stateStmt(db, key, value) { return db.prepare("INSERT INTO collector_state(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at WHERE collector_state.value IS NOT excluded.value").bind(key, String(value), Date.now()); }
export async function stateSet(db, key, value) { await stateStmt(db, key, value).run(); }

/* ---------- schema (run once; cheap, touches no old rows) ---------- */
export async function migrate(db) {
  const was = await stateGet(db, "schema");
  if (was === SCHEMA) return false;
  const ours = [db.prepare("CREATE TABLE IF NOT EXISTS our_kill (id INTEGER PRIMARY KEY, t INTEGER NOT NULL, sys INTEGER NOT NULL, isk REAL NOT NULL, loss INTEGER NOT NULL, data TEXT NOT NULL)"),
    db.prepare("CREATE INDEX IF NOT EXISTS our_kill_t ON our_kill(t)")];
  if (was === "2") { await db.batch([...ours, stateStmt(db, "schema", SCHEMA)]); return true; } /* 0.17.1: add our_kill only (keep the R2Z2 position) */
  await db.batch([...ours,
    db.prepare("CREATE TABLE IF NOT EXISTS kill_min (minute INTEGER PRIMARY KEY, n INTEGER NOT NULL, data TEXT NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS intel_reports (id TEXT PRIMARY KEY, type TEXT, system_id INTEGER, system_name TEXT, source TEXT, confidence TEXT, notes TEXT, created_at INTEGER, expires_at INTEGER, visibility TEXT)"),
    db.prepare("DELETE FROM collector_state WHERE key IN ('r2z2_sequence','archive_next_date','archive_backoff_until')"), /* restart R2Z2 at the live edge; old archive back-fill is off */
    stateStmt(db, "schema", SCHEMA),
  ]);
  return true;
}
export async function prune(db, minute) {
  await db.prepare("DELETE FROM kill_min WHERE minute<?").bind(minute - KEEP_MIN).run();
  await db.prepare("DELETE FROM our_kill WHERE t<?").bind(Math.floor(Date.now() / 1000) - OURS_DAYS * 86400).run(); /* 0.17.1 */
  await db.prepare("DELETE FROM intel_reports WHERE expires_at<?").bind(Date.now() - 86400000).run();
  await db.prepare("DELETE FROM collector_state WHERE key>='usage:' AND key<?").bind(usageKey(Date.now() - 14 * 86400000)).run(); /* keep 14 days */
  await db.prepare("DELETE FROM collector_state WHERE key>='ourskills:' AND key<'ourskills;' AND updated_at<?").bind(Date.now() - 3600000).run(); /* 0.17.17: the kill lists kept for everybody */
  await db.prepare("DELETE FROM collector_state WHERE key>='story-ask:' AND key<'story-ask;' AND updated_at<?").bind(Date.now() - 60 * 86400000).run(); /* 0.17.19: what pilots sent about a fight */
}

/* ---------- 0.16.0: count this collector's own D1 rows (D1 reports rows_read / rows_written per statement) ---------- */
export function metered(db, u) {
  const add = (m) => { if (m) { u.r += +m.rows_read || 0; u.w += +m.rows_written || 0; } };
  const wrap = (st) => ({ raw: st, bind: (...a) => wrap(st.bind(...a)),
    first: async () => { const r = await st.all(); add(r && r.meta); return (r && r.results && r.results[0]) || null; },
    all: async () => { const r = await st.all(); add(r && r.meta); return r; },
    run: async () => { const r = await st.run(); add(r && r.meta); return r; } });
  return { prepare: (s) => wrap(db.prepare(s)), batch: async (list) => { const rs = await db.batch(list.map((x) => x.raw || x)); for (const r of rs || []) add(r && r.meta); return rs; } };
}
export const usageKey = (t) => "usage:" + new Date(t).toISOString().slice(0, 10);
export async function saveUsage(db, u) { /* one upsert per run; the upsert itself (about 1 read + 1 write) is counted too */
  await db.prepare("INSERT INTO collector_state(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=json_object('r',json_extract(value,'$.r')+?,'w',json_extract(value,'$.w')+?,'runs',json_extract(value,'$.runs')+1),updated_at=excluded.updated_at")
    .bind(usageKey(Date.now()), JSON.stringify({ r: u.r + 1, w: u.w + 1, runs: 1 }), Date.now(), u.r + 1, u.w + 1).run();
}
