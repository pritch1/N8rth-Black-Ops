/* Fleet attendance (0.17.30): one small record per fleet, kept 90 days in room N8RTH. Who was there, in what ship, kills and losses. FC and Admin only. */
import { DAY_MS, intelKills } from "./site.js";

export const ATT_KEEP_MS = 90 * DAY_MS, ATT_MIN = 2, ATT_MIN_MS = 3 * 60000; /* one pilot alone is not a fleet, nor is a button pressed twice */
export const ATT_WAIT_MS = 10 * 60000, ATT_TRIES = 10; /* the kills are counted 10 minutes after the end: killmails come in late */
const POD = [670, 33328], keyOf = (t0) => "att:" + String(t0).padStart(14, "0");
/* { t0, t1, by, p: [[id, name, [ships], kills, losses]], k, l, rep } ; k and l are null until they are counted, rep = its saved report */

export const Attend = (Base) => class extends Base {
  async attNote(now) { /* the fleet in cfg.fleet has ended: write it down, once. The caller saves cfg */
    const f = this.cfg.fleet; if (!f || f.att || !this.fleetEnd(f)) return false;
    f.att = 1;
    const all = Object.entries(f.pilots), eve = all.some(([, p]) => p.e); /* EVE's own member list was read: only its members count, not everyone who had the tool open */
    const p = all.filter(([, x]) => !eve || x.e).map(([id, x]) => [+id, x.n, x.s.slice(), 0, 0]);
    const t1 = this.fleetEnd(f); if (p.length < ATT_MIN || t1 - f.t0 < ATT_MIN_MS || !this.fleetNow() /* an old one left lying */) return true;
    for (const [k, r] of await this.state.storage.list({ prefix: "att:" })) if (now - r.t1 > ATT_KEEP_MS) await this.state.storage.delete(k);
    await this.state.storage.put(keyOf(f.t0), { t0: f.t0, t1, by: f.byName, p, k: null, l: null, rep: "" });
    this.cfg.attWait = [...(this.cfg.attWait || []), { t0: f.t0, at: Math.max(now, t1 + ATT_WAIT_MS), n: 0 }].slice(-20);
    return true;
  }
  async attCount(now) { /* from the alarm: the kills of one ended fleet. Returns the ms until the next one is due, 0 = none waits */
    const w = (this.cfg.attWait || []).find((x) => x.at <= now);
    if (w) {
      const r = await this.state.storage.get(keyOf(w.t0)); let done = !r;
      if (r) {
        const from = Math.floor(r.t0 / 1000), kills = await intelKills(this.env, from, Math.min(Math.ceil(r.t1 / 1000), from + 12 * 3600));
        if (kills) {
          const by = new Map(r.p.map((x) => [x[0], x])); r.k = r.l = 0;
          for (const x of kills) {
            if (!x || !Array.isArray(x.v) || !Array.isArray(x.a) || POD.includes(+x.v[3])) continue;
            const lost = by.get(+x.v[0]); if (lost) { lost[4]++; r.l++; continue; }
            const on = new Set(x.a.map((a) => (Array.isArray(a) ? by.get(+a[0]) : null)).filter(Boolean)); if (on.size) r.k++;
            for (const y of on) y[3]++;
          }
          const cur = await this.state.storage.get(keyOf(w.t0)); /* read again: while the kills were asked for, its report may have been saved, or an FC pressed Forget */
          if (cur) await this.state.storage.put(keyOf(w.t0), { ...r, rep: cur.rep });
          done = true;
        }
      }
      if (done || ++w.n >= ATT_TRIES) this.cfg.attWait = (this.cfg.attWait || []).filter((x) => x.t0 !== w.t0); else w.at = now + ATT_WAIT_MS;
      await this.save();
    }
    const l = this.cfg.attWait || []; return l.length ? Math.max(1000, Math.min(...l.map((x) => x.at)) - now) : 0;
  }
  async attReport(t0, id) { const r = await this.state.storage.get(keyOf(t0)); if (r) { r.rep = id; await this.state.storage.put(keyOf(t0), r); } }
  async attForget(t0) { await this.state.storage.delete(keyOf(t0)); this.cfg.attWait = (this.cfg.attWait || []).filter((x) => x.t0 !== t0); }
  async onAttend({ request, who, now }) {
    if (request.method !== "GET" || !this.may(who, "fleet.run")) return this.out({ error: "not_found" }, 404);
    const fleets = [];
    for (const [k, r] of await this.state.storage.list({ prefix: "att:" })) { if (now - r.t1 > ATT_KEEP_MS) await this.state.storage.delete(k); else fleets.push(r); }
    return this.out({ ok: true, now, fleets: fleets.sort((a, b) => b.t0 - a.t0) });
  }
};
