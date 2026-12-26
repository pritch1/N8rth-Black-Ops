/* The "__reports" store: battle reports an FC saved, open to anyone with the link for 90 days. */
import { FLEET_JUMPS, FLEET_PILOTS, FLEET_SHIPS, FLEET_SYS, okInt, okSys, plain } from "./site.js";

export const REP_KEEP_MS = 90 * 86400000, REP_DAY_MAX = 20, REP_KILLS = 600, REP_MAX_BYTES = 120000, REP_TOTAL = 5000; /* 0.17.4 */
export function cleanReport(b, now) { /* null if not a sensible report */
  if (!b || typeof b !== "object") return null;
  const t0 = +b.t0, t1 = +b.t1, nowS = Math.floor(now / 1000);
  if (!okInt(t0, nowS - 91 * 86400, nowS + 60) || !okInt(t1, t0, t0 + 12 * 3600 + 120)) return null;
  const kills = Array.isArray(b.kills) ? b.kills.filter((k) => Array.isArray(k) && okInt(k[0], 1, 1e13) && /^[0-9a-f]{0,64}$/i.test(String(k[1] || "")) && Number.isFinite(+k[2]) && +k[2] >= 0).slice(0, REP_KILLS).map((k) => [+k[0], String(k[1] || "").toLowerCase(), Math.round(Math.min(+k[2], 1e15))]) : [];
  const sys = Array.isArray(b.sys) ? [...new Set(b.sys.filter(okSys).map(Number))].slice(0, FLEET_SYS) : [];
  let fleet = null;
  if (b.fleet && typeof b.fleet === "object") {
    const f = b.fleet, ms = (x) => (okInt(x, (t0 - 86400) * 1000, (t1 + 86400) * 1000) ? +x : t0 * 1000);
    fleet = { byName: plain(f.byName, 40), endByName: plain(f.endByName, 40), peak: okInt(f.peak, 0, 10000) ? +f.peak : 0,
      sys: Array.isArray(f.sys) ? [...new Set(f.sys.filter(okSys).map(Number))].slice(0, FLEET_SYS) : [],
      pilots: Array.isArray(f.pilots) ? f.pilots.filter((p) => p && okInt(p.id, 1, 2147483647)).slice(0, FLEET_PILOTS).map((p) => ({ id: +p.id, name: plain(p.name, 40) || "Pilot",
        ships: Array.isArray(p.ships) ? [...new Set(p.ships.filter((x) => okInt(x, 1, 2147483647)).map(Number))].slice(0, FLEET_SHIPS) : [], first: ms(p.first), last: ms(p.last),
        jumps: Array.isArray(p.jumps) ? p.jumps.filter((x) => Array.isArray(x) && okInt(x[0], (t0 - 86400) * 1000, (t1 + 86400) * 1000) && okSys(x[1])).slice(0, FLEET_JUMPS).map((x) => [+x[0], +x[1]]) : [] })) : [] };
  }
  if (!kills.length && !fleet) return null;
  return { v: 1, t0, t1, kills, sys, fleet };
}
export function repId() { const b = new Uint8Array(12); crypto.getRandomValues(b); return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_"); }

export const ReportStore = (Base) => class extends Base {
  async reports(request, path) { /* 0.17.4: the saved-report store ("__reports"); rep-save is only called by a room, never from outside */
    const now = Date.now();
    if (path === "rep-get") {
      const id = new URL(request.url).searchParams.get("id") || "";
      const r = /^[A-Za-z0-9_-]{16}$/.test(id) ? await this.state.storage.get("rep:" + id) : null;
      if (!r || now - r.at > REP_KEEP_MS) return this.out({ error: "not_found" }, 404);
      return this.out({ ok: true, id, ...r, until: r.at + REP_KEEP_MS });
    }
    let rep; try { rep = JSON.parse(await request.text()); } catch (_) { return this.out({ error: "bad_body" }, 400); }
    const id = repId(), gone = [], idx = ((await this.state.storage.get("idx")) || []).filter(([x, at]) => { const keep = now - at <= REP_KEEP_MS; if (!keep) gone.push(x); return keep; });
    while (idx.length >= REP_TOTAL) gone.push(idx.shift()[0]);
    for (const x of gone) await this.state.storage.delete("rep:" + x);
    idx.push([id, now]);
    await this.state.storage.put("rep:" + id, { ...rep, at: now });
    await this.state.storage.put("idx", idx);
    return this.out({ ok: true, id, until: now + REP_KEEP_MS });
  }
  async onReport({ who, body, now }) { /* 0.17.4: FC/Admin save a finished battle report (public link, 90 days) */
    if (!this.may(who, "report.save")) return this.out({ error: "not_found" }, 404);
    const day = new Date(now).toISOString().slice(0, 10);
    if (!this.cfg.repDay || this.cfg.repDay.d !== day) this.cfg.repDay = { d: day, n: 0 };
    if (this.cfg.repDay.n >= REP_DAY_MAX) return this.out({ error: "daily_limit", max: REP_DAY_MAX }, 429);
    const rep = cleanReport(body, now); if (!rep) return this.out({ error: "bad_report" }, 400);
    rep.byName = who.name;
    const r = await this.env.ROOMS.get(this.env.ROOMS.idFromName("__reports")).fetch(new Request("https://room/rep-save", { method: "POST", body: JSON.stringify(rep) }));
    let j = null; try { j = await r.json(); } catch (_) { j = null; }
    if (!j || !j.ok) return this.out({ error: "store_failed" }, 500);
    { const f = this.cfg.fleet; if (rep.fleet && f && Math.abs(rep.t0 - f.t0 / 1000) < 60) await this.attReport(f.t0, j.id); } /* 0.17.30: the report of the last fleet */
    this.cfg.repDay.n++; this.audit(who, "saved a battle report (" + rep.kills.length + " kills" + (rep.fleet ? ", fleet of " + rep.fleet.pilots.length : "") + ")"); await this.save();
    return this.out({ ok: true, id: j.id, until: j.until });

  }
};
