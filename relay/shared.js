/* The "__shared" store: bridges, structures and blues for everyone, and who opened the page (7 days). */
import { allows, groupsOf } from "../server/access.js";
import { signedIn } from "./login.js";
import { bodyOf, chosen, passOn, tooBig } from "./site.js";

export const SEEN_KEEP_MS = 7 * 86400000, SEEN_WRITE_MS = 5 * 60000, SEEN_MAX = 2000; /* 0.17.5: pilots using the tool */

/* ---------- 0.17.2: alliance-wide bridges and structures ---------- */
export async function shared(request, env, fetcher) {
  const { who, stop } = await signedIn(request, env, fetcher); if (stop) return stop;
  const body = await bodyOf(request, 80000); if (body === null) return tooBig(request);
  const stub = env.ROOMS.get(env.ROOMS.idFromName("__shared"));
  const q = new URL(request.url).searchParams, mode = q.get("seen") === "1" ? "?seen=1" : q.get("ping") === "1" ? "?ping=1" + (q.has("role") ? "&role=" + chosen(q.get("role")) : "") : ""; /* 0.17.5 */
  const r = await stub.fetch(new Request("https://room/shared" + mode, { method: request.method, headers: { "Content-Type": "application/json", "X-NBO-Who": JSON.stringify(who) }, body: request.method === "POST" ? body : undefined }));
  return passOn(request, r);
}
export function cleanShared(b, old) {
  const out = { ansi: old.ansi || "", harb: old.harb || [] };
  if (typeof b.ansi === "string") out.ansi = b.ansi.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").slice(0, 8000);
  if (Array.isArray(b.harb)) out.harb = b.harb.filter((h) => Array.isArray(h) && Number.isSafeInteger(+h[0]) && +h[0] >= 30000000 && +h[0] < 33000000 && ["K", "F", "O"].includes(h[1])).slice(0, 500).map((h) => [+h[0], h[1]]);
  /* 0.17.28: blues for everyone: [id, "a" alliance or "c" corporation, name, "e" read from EVE or "h" by hand]. null = never set, so a page may offer its own list once. A page from before sends none: the list stays */
  out.blues = old.blues || null; out.bluesAt = old.bluesAt || 0;
  if (Array.isArray(b.blues)) {
    const seen = new Set();
    out.blues = b.blues.filter((x) => Array.isArray(x) && Number.isSafeInteger(+x[0]) && +x[0] > 0 && (x[1] === "a" || x[1] === "c") && !seen.has(+x[0]) && seen.add(+x[0])).slice(0, 600).map((x) => [+x[0], x[1], String(x[2] || "").replace(/[\u0000-\u001f\u007f<>]/g, " ").trim().slice(0, 60), x[3] === "e" ? "e" : "h"]);
    if (Number.isSafeInteger(+b.bluesAt) && +b.bluesAt > 0 && +b.bluesAt <= Date.now() + 60000) out.bluesAt = +b.bluesAt; /* when EVE was read */
  }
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
    if (sq.get("ping") === "1") return this.out({ ok: true });
    if (sq.get("seen") === "1") return admin ? this.out({ ok: true, ...(await this.seenList()) }) : this.out({ error: "not_found" }, 404);
    const cur = (await this.state.storage.get("shared")) || { ansi: "", harb: [], at: 0, byName: "" };
    if (request.method === "POST") {
      if (!admin) return this.out({ error: "not_found" }, 404);
      let b = {}; try { b = JSON.parse(await request.text() || "{}"); } catch (_) { return this.out({ error: "bad_body" }, 400); }
      const next = { ...cleanShared(b, cur), at: Date.now(), byName: who.name };
      await this.state.storage.put("shared", next);
      return this.out({ ok: true, admin, ...next });
    }
    if (!allows(groupsOf(who, this.env), "bridges")) { cur.ansi = ""; cur.harb = []; cur.at = 0; cur.byName = ""; cur.blues = null; cur.bluesAt = 0; }
    return this.out({ ok: true, member: true, admin, blues: null, bluesAt: 0, ...cur }); /* 0.17.18: only a pilot of the corporation gets this far */

  }
};
