/* The "__shared" store: bridges (ours and enemy), structures and blues for everyone, and who opened the page (7 days). */
import { allows, groupsOf } from "../server/access.js";
import { signedIn } from "./login.js";
import { bodyOf, chosen, passOn, tooBig } from "./site.js";

export const SEEN_KEEP_MS = 7 * 86400000, SEEN_WRITE_MS = 5 * 60000, SEEN_MAX = 2000; /* 0.17.5: pilots using the tool */

/* ---------- 0.17.2: alliance-wide bridges and structures ---------- */
export async function shared(request, env, fetcher) {
  const { who, stop } = await signedIn(request, env, fetcher); if (stop) return stop;
  const body = await bodyOf(request, 100000); if (body === null) return tooBig(request);
  const stub = env.ROOMS.get(env.ROOMS.idFromName("__shared"));
  const q = new URL(request.url).searchParams, mode = q.get("seen") === "1" ? "?seen=1" : q.get("ping") === "1" ? "?ping=1" + (q.has("role") ? "&role=" + chosen(q.get("role")) : "") : ""; /* 0.17.5 */
  const r = await stub.fetch(new Request("https://room/shared" + mode, { method: request.method, headers: { "Content-Type": "application/json", "X-NBO-Who": JSON.stringify(who) }, body: request.method === "POST" ? body : undefined }));
  return passOn(request, r);
}
/* 0.17.28: blues and enemy bridges come as one change at a time, worked into the list here: a page never sends its whole list, so an old page cannot put an old list back */
export const BLUES_MAX = 1000, FOE_MAX = 300;
const own = (o, k) => (Array.isArray(o[k]) ? o[k] : []);
function blueRows(list, from) { /* [id, "a" alliance or "c" corporation, name, "e" read from EVE or "h" by hand] */
  const seen = new Set();
  return list.filter((x) => Array.isArray(x) && Number.isSafeInteger(+x[0]) && +x[0] > 0 && (x[1] === "a" || x[1] === "c") && !seen.has(+x[0]) && seen.add(+x[0]))
    .map((x) => [+x[0], x[1], String(x[2] || "").replace(/[\u0000-\u001f\u007f<>]/g, " ").trim().slice(0, 60), from || (x[3] === "e" ? "e" : "h")]);
}
function changeBlues(out, c) { /* { add: rows } | { del: id } | { eve: rows, at } (the rows read from EVE before are replaced, the ones by hand stay, and are kept first when the list is full) */
  let l = out.blues || [];
  if (Array.isArray(c.eve)) {
    const eve = blueRows(c.eve, "e"), ids = new Set(eve.map((x) => x[0]));
    l = [...l.filter((x) => x[3] !== "e" && !ids.has(x[0])), ...eve];
    if (Number.isSafeInteger(+c.at) && +c.at > 0 && +c.at <= Date.now() + 60000) out.bluesAt = +c.at;
  } else if (c.del !== undefined) l = l.filter((x) => x[0] !== +c.del);
  else if (Array.isArray(c.add)) { const had = new Set(l.map((x) => x[0])); l = [...blueRows(c.add).filter((x) => !had.has(x[0])), ...l]; }
  out.blues = l.slice(0, BLUES_MAX);
}
function changeFoe(out, c) { /* { add: [[id, id]] } | { del: [[id, id]] }: enemy Ansiblex bridges */
  const sys = (x) => Number.isSafeInteger(+x) && +x >= 30000000 && +x < 31000000, key = (p) => p[0] + ":" + p[1];
  const rows = (l) => l.filter((p) => Array.isArray(p) && sys(p[0]) && sys(p[1]) && +p[0] !== +p[1]).map((p) => [Math.min(+p[0], +p[1]), Math.max(+p[0], +p[1])]);
  const del = new Set(rows(own(c, "del")).map(key)), m = new Map(out.foe.filter((p) => !del.has(key(p))).map((p) => [key(p), p]));
  for (const p of rows(own(c, "add"))) m.set(key(p), p);
  out.foe = [...m.values()].slice(0, FOE_MAX);
}
export function cleanShared(b, old) {
  const out = { ansi: old.ansi || "", harb: old.harb || [] };
  if (typeof b.ansi === "string") out.ansi = b.ansi.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").slice(0, 8000);
  if (Array.isArray(b.harb)) out.harb = b.harb.filter((h) => Array.isArray(h) && Number.isSafeInteger(+h[0]) && +h[0] >= 30000000 && +h[0] < 33000000 && ["K", "F", "O"].includes(h[1])).slice(0, 500).map((h) => [+h[0], h[1]]);
  out.blues = old.blues || null; out.bluesAt = old.bluesAt || 0; out.foe = old.foe || [];
  if (b.blue && typeof b.blue === "object") changeBlues(out, b.blue);
  if (b.foe && typeof b.foe === "object") changeFoe(out, b.foe);
  return out;
}

export const SharedStore = (Base) => class extends Base {
  async noteSeen(who, role) { /* 0.17.5: "__shared" only; one storage key per pilot, written at most every 5 minutes */
    const now = Date.now(), m = (this.seenMem = this.seenMem || new Map()), had = m.get(who.id);
    if (had && now - had.wrote < SEEN_WRITE_MS && had.corp === (who.corp || 0) && (!role || had.role === chosen(role))) { had.last = now; return; }
    const old = had || (await this.state.storage.get("seen:" + who.id)) || { first: now };
    const v = { name: who.name, corp: who.corp || 0, alliance: who.alliance || 0, first: old.first || now, last: now, role: role ? chosen(role) : chosen(old.role) }; /* 0.17.19: trouble or fleet, for "Users and roles" */
    await this.state.storage.put("seen:" + who.id, v);
    m.set(who.id, { ...v, wrote: now }); if (m.size > SEEN_MAX) m.delete(m.keys().next().value);
  }
  async seenList() {
    const now = Date.now(), all = await this.state.storage.list({ prefix: "seen:" }), pilots = [], gone = [];
    for (const [k, v] of all) {
      const id = +k.slice(5), mem = this.seenMem && this.seenMem.get(id), last = Math.max(v.last, mem ? mem.last : 0);
      if (now - last > SEEN_KEEP_MS) { gone.push(k); continue; }
      pilots.push({ id, name: v.name, corp: v.corp, alliance: v.alliance, first: v.first, last, role: chosen(v.role) });
    }
    for (const k of gone) await this.state.storage.delete(k);
    pilots.sort((a, b) => b.last - a.last);
    const day = new Date(now).toISOString().slice(0, 10);
    return { now: pilots.filter((p) => now - p.last <= 15 * 60000).length, today: pilots.filter((p) => new Date(p.last).toISOString().slice(0, 10) === day).length, week: pilots.length, pilots: pilots.slice(0, 500) };
  }
  async onShared({ request, who }) { /* 0.17.2: the alliance-wide store lives in its own object ("__shared"; rooms cannot have that name) */
    const admin = this.isOwner(who), sq = new URL(request.url).searchParams;
    await this.noteSeen(who, sq.get("role"));
    if (sq.get("ping") === "1") return this.out({ ok: true, at: ((await this.state.storage.get("shared")) || {}).at || 0 }); /* 0.17.28: when the list last changed, so an open page knows to fetch it */
    if (sq.get("seen") === "1") return admin ? this.out({ ok: true, ...(await this.seenList()) }) : this.out({ error: "not_found" }, 404);
    if (request.method === "POST" && !admin) return this.out({ error: "not_found" }, 404);
    let b = {}; if (request.method === "POST") try { b = JSON.parse(await request.text() || "{}") || {}; } catch (_) { return this.out({ error: "bad_body" }, 400); }
    const cur = (await this.state.storage.get("shared")) || { ansi: "", harb: [], at: 0, byName: "" }; /* read last: nothing may wait between this and the put, or a second save slips in and one is lost */
    if (request.method === "POST") {
      const next = { ...cleanShared(b, cur), at: Math.max(Date.now(), (cur.at || 0) + 1), byName: who.name };
      await this.state.storage.put("shared", next);
      return this.out({ ok: true, admin, ...next });
    }
    if (!allows(groupsOf(who, this.env), "bridges")) { cur.ansi = ""; cur.harb = []; cur.at = 0; cur.byName = ""; cur.blues = null; cur.bluesAt = 0; cur.foe = []; }
    return this.out({ ok: true, member: true, admin, blues: null, bluesAt: 0, foe: [], ...cur }); /* 0.17.18: only a pilot of the corporation gets this far */

  }
};
