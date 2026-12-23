/* EVE's hourly numbers (kills, jumps, sovereignty), kept for the activity history. */
import { USER_AGENT } from "./site.js";
import { stateGet, stateStmt } from "./store.js";

/* ---------- hourly ESI snapshot (kills, jumps, sov) for history ---------- */
export async function collectEsi(db) {
  const last = Number(await stateGet(db, "esi_last_sample") || 0);
  if (last && Date.now() - last < 55 * 60000) return { skipped: true };
  const h = { Accept: "application/json", "User-Agent": USER_AGENT, "X-Compatibility-Date": "2025-12-16" }, base = "https://esi.evetech.net/latest";
  const get = (p, need) => fetch(base + p, { headers: h }).then((r) => { if (!r.ok) { if (need) throw new Error("ESI " + p + " HTTP " + r.status); return null; } return r.json(); });
  const [kills, jumps, sov, status] = await Promise.all([get("/universe/system_kills/", true), get("/universe/system_jumps/", true), get("/sovereignty/map/", false), get("/status/", false)]);
  const at = Date.now();
  const k = kills.map((x) => [+x.system_id, +x.npc_kills || 0, +x.ship_kills || 0, +x.pod_kills || 0]), j = jumps.map((x) => [+x.system_id, +x.ship_jumps || 0]), s = (sov || []).map((x) => [+x.system_id, +x.alliance_id || null]);
  const hour = new Date(at).toISOString().slice(0, 13);
  const top = { sampledAt: at, kills: [...k].sort((a, b) => (b[1] + b[2] + b[3]) - (a[1] + a[2] + a[3])).slice(0, 150), jumps: [...j].sort((a, b) => b[1] - a[1]).slice(0, 150) }; /* small: served by /api/v1/history */
  const stmts = [stateStmt(db, "esi_current_snapshot", JSON.stringify({ sampledAt: at, kills: k, jumps: j, sov: s })), stateStmt(db, "esi_history:" + hour, JSON.stringify(top)),
    stateStmt(db, "esi_full:" + hour, JSON.stringify({ sampledAt: at, kills: k, jumps: j })), /* every system, kept for M13 PULSE; not served yet */
    stateStmt(db, "esi_last_sample", at)];
  if (status) stmts.push(stateStmt(db, "eve_server_status", JSON.stringify({ sampledAt: at, status })));
  const cut = new Date(at - 14 * 86400000).toISOString().slice(0, 13); /* keep 14 days of both */
  stmts.push(db.prepare("DELETE FROM collector_state WHERE key>='esi_history:' AND key<?").bind("esi_history:" + cut), db.prepare("DELETE FROM collector_state WHERE key>='esi_full:' AND key<?").bind("esi_full:" + cut));
  await db.batch(stmts);
  return { sampledAt: at, systems: k.length };
}
