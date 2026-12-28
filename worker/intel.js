/* Camps, fights and gangs, worked out every 5 minutes from the last hour of kills and kept as one row. */
import { VERSION } from "./site.js";
import { stateGet, stateStmt, usageKey } from "./store.js";

export const INTEL_WINDOW_MIN = 60;       /* camps / fights / gangs look at the last hour (brief: camp = last hour) */

/* ---------- intel: built every 5 minutes from the last hour, cached as one row ---------- */
export function buildIntel(rows, now) {
  const sys = new Map(), orgs = new Map(), recent = [];
  let total = 0;
  for (const r of rows) {
    let list; try { list = JSON.parse(r.data); } catch (_) { continue; }
    for (const k of list) {
      const [id, t, s, vChar, vShip, isk, nAtt, chars, sides, org] = k, at = t * 1000, age = now - at;
      if (age > INTEL_WINDOW_MIN * 60000 || age < -300000) continue;
      total++;
      if (recent.length < 600) recent.push(k);
      let g = sys.get(s);
      if (!g) { g = { s, k60: 0, k10: 0, k5: 0, isk: 0, att60: new Map(), pil10: new Set(), sides10: new Set(), last: at }; sys.set(s, g); }
      g.isk += isk; g.last = Math.max(g.last, at);
      if (age <= 3600000) { g.k60++; for (const c of chars) g.att60.set(c, (g.att60.get(c) || 0) + 1); }
      if (age <= 600000) { g.k10++; if (vChar) g.pil10.add(vChar); for (const c of chars) g.pil10.add(c); for (const x of sides) g.sides10.add(x); }
      if (age <= 300000) g.k5++;
      if (org) {
        let o = orgs.get(org);
        if (!o) { o = { org, kills: 0, att: new Set(), trail: new Map(), last: at }; orgs.set(org, o); }
        o.kills++; o.last = Math.max(o.last, at); for (const c of chars) o.att.add(c);
        const p = o.trail.get(s) || { systemId: s, kills: 0, lastSeen: at }; p.kills++; p.lastSeen = Math.max(p.lastSeen, at); o.trail.set(s, p);
      }
    }
  }
  const camps = [], fights = [], gangs = [];
  for (const g of sys.values()) {
    const rep = [...g.att60.values()].filter((n) => n >= 2).length;
    if (g.k60 >= 3 && g.att60.size >= 3 && rep >= 2) camps.push({ systemId: g.s, killmails: g.k60, attackers: g.att60.size, repeatedAttackers: rep, iskMillions: Math.round(g.isk), lastSeen: g.last, classification: "SUSPECTED", gateConfirmed: false });
    const phase = g.k10 >= 8 && g.pil10.size >= 20 && g.sides10.size >= 2 ? "ACTIVE" : g.k5 >= 3 && g.pil10.size >= 12 && g.sides10.size >= 2 ? "FORMING" : null;
    if (phase) fights.push({ systemId: g.s, phase, killmails: g.k10, pilots: g.pil10.size, sides: g.sides10.size, recent5: g.k5, lastSeen: g.last });
  }
  for (const o of orgs.values()) {
    if (o.kills >= 2 && o.att.size >= 3 && o.att.size <= 30) {
      const trail = [...o.trail.values()].sort((a, b) => a.lastSeen - b.lastSeen);
      gangs.push({ orgId: o.org, killmails: o.kills, attackers: o.att.size, systems: trail.slice(-12), lastSystemId: trail[trail.length - 1].systemId, lastSeen: o.last, classification: "INFERRED ORGANISATION TRAIL" });
    }
  }
  camps.sort((a, b) => b.lastSeen - a.lastSeen); fights.sort((a, b) => b.recent5 - a.recent5 || b.lastSeen - a.lastSeen); gangs.sort((a, b) => b.lastSeen - a.lastSeen);
  recent.sort((a, b) => b[1] - a[1]);
  return {
    intel: { generatedAt: now, windowMinutes: INTEL_WINDOW_MIN, killsAnalysed: total, camps: camps.slice(0, 100), fights: fights.slice(0, 50), gangs: gangs.slice(0, 100), source: "zKillboard R2Z2 live feed",
      limitations: ["Killmails are public submissions and incomplete.", "A system-level cluster does not identify a gate or prove a camp.", "Organisation association is inferred from attackers on public killmails.", "A lack of killmails is not evidence of safety."] },
    recent: recent.slice(0, 200).map((k) => ({ killmail_id: k[0], killmail_time: new Date(k[1] * 1000).toISOString(), solar_system_id: k[2],
      victim: { character_id: k[3] || null, corporation_id: k[10] || null, alliance_id: k[11] || null, ship_type_id: k[4] || null }, total_value: Math.round(k[5] * 1e6), attacker_count: k[6],
      attackers: k[7] || [], sides: k[8] || [], attacker_ships: k[12] || [], attacker_corps: k[13] || [] })),
  };
}
async function oldNote(db) { /* 0.17.23: how far the old kills of our corporation are */ try { const o = JSON.parse(await stateGet(db, "old-kills")); return o && { month: o.y + "-" + String(o.m).padStart(2, "0"), added: o.n, done: o.done, why: o.why, skipped: o.skipped.length, full: o.full.length }; } catch (_) { return null; } }
export async function refreshIntel(db, minute) {
  const now = Date.now();
  const rows = (await db.prepare("SELECT data FROM kill_min WHERE minute>=? ORDER BY minute").bind(minute - INTEL_WINDOW_MIN).all()).results || [];
  const { intel, recent } = buildIntel(rows, now);
  const status = await stateGet(db, "r2z2_status"), esiAt = await stateGet(db, "esi_last_sample"), lastErr = await stateGet(db, "last_error"), use = await stateGet(db, usageKey(now));
  const summary = { ok: true, version: VERSION, generatedAt: now, killsLastHour: intel.killsAnalysed, collector: { r2z2: status ? JSON.parse(status) : null, esiSampledAt: esiAt ? +esiAt : null, lastError: lastErr || null, old: await oldNote(db),
    usageToday: use ? { day: new Date(now).toISOString().slice(0, 10), ...JSON.parse(use), freeReads: 5000000, freeWrites: 100000 } : null }, killmails: recent };
  await db.batch([stateStmt(db, "intel_cache", JSON.stringify(intel)), stateStmt(db, "summary_cache", JSON.stringify(summary))]);
}
