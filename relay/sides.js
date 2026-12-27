/* The "__sides" store (0.17.32): who was on which side of a fight, set by an FC or Admin, for everybody who opens a report of it.
   A fight is known by its systems and its time, not by a link, so every link to it shows the same sides. */
import { json, nothing, okInt, okSys } from "./site.js";

export const SIDE_KEEP_MS = 400 * 86400000, SIDE_MAX = 60, SIDE_PAD = 60, SIDE_TOTAL = 5000, SIDE_WHOLE = 6 * 3600; /* a longer window is an evening, not a fight: its parts do not take its sides */
/* a side entry: { t0, t1 (seconds, first and last kill), sys: [ids], sides: { group id: "A" us | "B" them | "C" neither }, by, at }. every group somebody pressed, also when the page would have said the same; {} = back to automatic */
export function cleanFight(t0, t1, sys) { /* null if it makes no sense */
  const s = [...new Set((Array.isArray(sys) ? sys : []).filter(okSys).map(Number))].slice(0, SIDE_MAX);
  return okInt(t0, 1041379200, Math.floor(Date.now() / 1000) + 3600) && okInt(t1, +t0, +t0 + 13 * 3600) && s.length ? { t0: +t0, t1: +t1, sys: s } : null;
}
export function cleanSides(o) {
  if (!o || typeof o !== "object" || Array.isArray(o)) return null; const out = {}, l = Object.entries(o); if (l.length > SIDE_MAX) return null;
  for (const [id, s] of l) { if (!/^\d{5,12}$/.test(id) || !["A", "B", "C"].includes(s)) return null; out[id] = s; } return out;
}
/* how much two fights are the same. time and place: shared minutes and shared systems, of all minutes and systems of the two together. "of" = b is a part of a (one kill of a fight, or its busiest hour) */
export function sameFight(a, b) {
  const shared = b.sys.filter((s) => a.sys.includes(s)).length, place = shared / (a.sys.length + b.sys.length - shared); if (!shared) return { time: 0, place: 0, of: false };
  const a0 = a.t0 - SIDE_PAD, a1 = a.t1 + SIDE_PAD, b0 = b.t0 - SIDE_PAD, b1 = b.t1 + SIDE_PAD, both = Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
  return { time: both / (Math.max(a1, b1) - Math.min(a0, b0)), place, of: shared === b.sys.length && both >= 0.9 * (b1 - b0) && a.t1 - a.t0 <= SIDE_WHOLE };
}
const dayKey = (t) => "s:" + String(Math.floor(t / 86400)).padStart(6, "0");
export async function sidesRead(request, env) { /* open to anyone with a report, like the report itself. It says the sides, never who set them */
  if (request.method !== "GET") return nothing(request);
  const q = new URL(request.url).searchParams, f = cleanFight(q.get("t0"), q.get("t1"), String(q.get("sys") || "").split(".").slice(0, SIDE_MAX)); if (!f) return json(request, { error: "bad_fight" }, 400);
  const r = await env.ROOMS.get(env.ROOMS.idFromName("__sides")).fetch(new Request("https://room/side-get", { method: "POST", body: JSON.stringify(f) }));
  return json(request, await r.json(), r.status);
}

export const SideStore = (Base) => class extends Base {
  async sidesNear(f) { /* the entries that can be this fight: of its day and the one before */
    const out = []; for (let d = f.t0 - 86400; d <= f.t1 + 86399; d += 86400) for (const [k, v] of await this.state.storage.list({ prefix: dayKey(d) + ":" })) if (!out.some((x) => x[0] === k)) out.push([k, v]); return out;
  }
  async sideStore(request, path) { /* only in the "__sides" object: side-get through sidesRead(), side-put by the room below */
    let b; try { b = JSON.parse(await request.text()); } catch (_) { return this.out({ error: "bad_body" }, 400); }
    const f = cleanFight(b.t0, b.t1, b.sys), now = Date.now(); if (!f) return this.out({ error: "bad_fight" }, 400);
    const near = (await this.sidesNear(f)).map(([k, v]) => ({ k, v, ...sameFight(v, f) })).filter((x) => now - x.v.at <= SIDE_KEEP_MS).sort((x, y) => y.time * y.place - x.time * x.place || y.v.at - x.v.at), seen = near.find((x) => (x.time >= 0.5 && x.place >= 0.5) || x.of);
    if (path === "side-get") return this.out({ ok: true, sides: seen ? seen.v.sides : null, at: seen ? seen.v.at : 0 });
    const set = b.clear === true ? {} : cleanSides(b.set), base = cleanSides(b.base || {}); if (!set || !base) return this.out({ error: "bad_sides" }, 400);
    const old = near.find((x) => x.time >= 0.8 && x.place >= 0.5), st = this.state.storage, key = old ? old.k : dayKey(f.t0) + ":" + now.toString(36) + Math.floor(Math.random() * 1e6).toString(36);
    const sides = b.clear === true ? {} : Object.fromEntries(Object.entries({ ...((old || seen || { v: { sides: base } }).v.sides || {}), ...set }).slice(-SIDE_MAX)); /* only what was pressed changes: two FCs at work do not undo each other */
    if (!old && now - ((await st.get("swept")) || 0) > 86400000) { await st.put("swept", now); const all = [...(await st.list({ prefix: "s:" })).entries()], gone = all.filter(([, v]) => now - v.at > SIDE_KEEP_MS).map(([k]) => k); for (const k of [...gone, ...all.filter(([k]) => !gone.includes(k)).slice(0, Math.max(0, all.length - gone.length - SIDE_TOTAL + 1)).map(([k]) => k)]) await st.delete(k); }
    await st.put(key, { ...f, sides, by: b.by || null, at: now }); return this.out({ ok: true, sides, at: now });
  }
  async onSides({ request, who, body, now }) { /* in N8RTH: may this pilot set them, and setting them */
    const edit = this.may(who, "report.save"); if (request.method === "GET") return this.out({ ok: true, edit });
    if (!edit) return this.out({ error: "not_found" }, 404);
    const f = cleanFight(body.t0, body.t1, body.sys), set = body.clear === true ? {} : cleanSides(body.set), base = cleanSides(body.base || {}); if (!f || !set || !base) return this.out({ error: f ? "bad_sides" : "bad_fight" }, 400);
    const r = await this.env.ROOMS.get(this.env.ROOMS.idFromName("__sides")).fetch(new Request("https://room/side-put", { method: "POST", body: JSON.stringify({ ...f, set, base, clear: body.clear === true, by: { id: who.id, name: who.name } }) }));
    if (r.status === 200) { const what = "set the sides of the fight of " + new Date(f.t0 * 1000).toISOString().slice(0, 16).replace("T", " ") + " in system " + f.sys[0], a = this.cfg.audit[0]; if (!a || a.what !== what || a.by !== who.id || now - a.at > 600000) { this.audit(who, what); await this.save(); } } /* one line for a row of presses */
    return this.out(await r.json(), r.status);
  }
};
