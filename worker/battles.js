/* Battles all over New Eden for the map (0.17.26): kills of one system with never more than ten quiet minutes between them, big enough to be worth a look. Worked out from the kills
   as they come in, every 5 minutes, each kill once. Neighbouring systems are not joined: that glued Tama's and Amamake's small fights into "battles" of ten hours (three days of
   kills, 29 to 31 Dec 2026). With these limits there are about 50 a day. */
import { CAPS } from "./capitals.js";
import { stateGet, stateStmt } from "./store.js";

const QUIET = 600, LATE = 300, KEEP = 172800, STEP_MIN = 240, FIRST_MIN = 1440; /* seconds of quiet that end a battle; time a killmail may take to reach us; how long a battle is listed; minutes of kills read in one run; how far back the first run looks */
const PODS = new Set([670, 33328]);
export const isBattle = (o) => o.k >= 5 && o.p.length >= 10 && ((o.k >= 12 && o.p.length >= 25) || o.w >= 5000);
/* [system, first kill (s), last kill (s), kills, ships lost, worth in millions, pilots seen on them, capitals lost, 1 = capitals were there, dearest loss, its worth, [[corporation or alliance, kills, losses], ...], 1 = may still go on] */
const row = (o, on) => [o.s, o.a, o.b, o.n, o.k, Math.round(o.w), o.p.length, o.c, o.f, o.x[0], Math.round(o.x[1]), Object.entries(o.o).map(([id, v]) => [+id, v[0], v[1]]).sort((a, b) => b[1] + b[2] - a[1] - a[2]).slice(0, 3), on ? 1 : 0];
export function battleStep(st, kills, clock) { /* st = { open, done }; kills as compact() in feed.js writes them; clock (s) = until when the kills have been read */
  for (const k of kills.slice().sort((a, b) => a[1] - b[1])) {
    const pil = k[7] || [], t = k[1], lost = k[11] || k[10]; if (!pil.length) continue; /* by EVE's own ships alone */
    let o = st.open.find((x) => x.s === k[2] && t >= x.a - QUIET && t <= x.b + QUIET); if (!o) { o = { s: k[2], a: t, b: t, n: 0, k: 0, w: 0, c: 0, f: 0, x: [0, 0], p: [], o: {} }; st.open.push(o); }
    o.a = Math.min(o.a, t); o.b = Math.max(o.b, t); o.n++; o.w += +k[5] || 0; if (k[3] && !PODS.has(k[4])) o.k++; if (CAPS.has(k[4])) { o.c++; o.f = 1; } if ((k[12] || []).some((s) => CAPS.has(s))) o.f = 1;
    if ((+k[5] || 0) > o.x[1]) o.x = [k[4], +k[5]];
    const had = new Set(o.p); for (const c of k[3] ? [...pil, k[3]] : pil) if (!had.has(c)) { had.add(c); o.p.push(c); }
    for (const [id, n] of [[k[9], 0], [lost, 1]]) if (id) (o.o[id] = o.o[id] || [0, 0])[n]++;
  }
  const over = (o) => clock - o.b > QUIET + LATE; for (const o of st.open) if (over(o) && isBattle(o)) st.done.push(row(o, false));
  st.open = st.open.filter((o) => !over(o)); st.done = st.done.filter((r) => clock - r[2] < KEEP); return st;
}
export const battleList = (st) => [...st.open.filter(isBattle).map((o) => row(o, true)), ...st.done].sort((a, b) => b[2] - a[2]);
export async function refreshBattles(db, minute) { /* after an outage, and the first time, it catches up four hours of kills at a time */
  let st = null; try { st = JSON.parse(await stateGet(db, "battles-open") || "null"); } catch (_) { /* start again */ }
  if (!st || !Array.isArray(st.open) || !Array.isArray(st.done) || !(st.m > minute - KEEP / 60)) st = { m: minute - FIRST_MIN, open: [], done: [] };
  const to = Math.min(minute, st.m + STEP_MIN); if (to <= st.m) return;
  const rows = (await db.prepare("SELECT data FROM kill_min WHERE minute>? AND minute<=? ORDER BY minute").bind(st.m, to).all()).results || [], kills = [];
  for (const r of rows) try { kills.push(...JSON.parse(r.data)); } catch (_) { /* that minute is lost */ }
  battleStep(st, kills, to * 60); st.m = to;
  await db.batch([stateStmt(db, "battles-open", JSON.stringify(st)), stateStmt(db, "battles", JSON.stringify({ at: to * 60000, list: battleList(st) }))]);
}
