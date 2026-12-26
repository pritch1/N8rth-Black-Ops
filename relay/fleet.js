/* Fleet up / Stand down: the fleet record, and reading the EVE fleet with a fleet boss's key. */
import { ATT_WAIT_MS } from "./attend.js";
import { csv, mayEnter } from "../server/access.js";
import { CORP_MS } from "../server/eve.js";
import { fkSeal } from "./keys.js";
import { charInfo } from "./login.js";
import { REP_DAY_MAX, cleanReport } from "./reports.js";
import { ESI, FLEET_JUMPS, FLEET_PILOTS, FLEET_SAVE_MS, FLEET_SHIPS, FLEET_SYS, STALE_MS, UA, intelKills, okInt, plain } from "./site.js";

export const FLEET_MAX_MS = 12 * 3600000, FLEET_KEEP_MS = 24 * 3600000; /* 0.17.3: a fleet ends by itself after 12 h; its record goes 24 h after the end */
export const EVE_STALE_MS = 150000, EVE_DROP_MS = 600000; /* 0.17.8 */
export const FK_IDLE_MS = 120000, AUTO_MISS = 3, AUTO_TRIES = 10; /* 0.17.14: watching for a fleet; 3 reads without it = closed */
export const FK_EVERY_MS = 60000, FK_KEEP_MS = 30 * 86400000, FK_MAX = 10; /* 0.17.9 */

export const Fleet = (Base) => class extends Base {
  /* ---------- 0.17.3: fleet record ---------- */
  fleetEnd(f) { return f.t1 || (Date.now() - f.t0 >= FLEET_MAX_MS ? f.t0 + FLEET_MAX_MS : 0); } /* 0 = still up */
  fleetNow() { const f = this.cfg.fleet; if (!f) return null; const e = this.fleetEnd(f); return e && Date.now() - e > FLEET_KEEP_MS ? null : f; }
  fleetBrief(who) { const f = this.fleetNow(); return f ? { t0: f.t0, t1: this.fleetEnd(f), byName: f.byName, n: Object.keys(f.pilots).length, auto: !!f.auto, saved: f.auto && f.saved && f.saved !== "not_saved" && this.may(who, "fleet.run") /* the report opens for anyone with its ID */ ? f.saved : undefined } : null; }
  fleetFull() {
    const f = this.fleetNow(); if (!f) return null;
    return { t0: f.t0, t1: this.fleetEnd(f), byName: f.byName, endByName: f.endByName || "", peak: f.peak || 0, sys: f.sys.slice(),
      pilots: Object.entries(f.pilots).map(([id, p]) => ({ id: +id, name: p.n, ships: p.s.slice(), first: p.f, last: p.l, jumps: (p.j || []).map((x) => x.slice()) })).sort((a, b) => a.first - b.first) };
  }
  fleetPlace(f, members, now) { /* 0.17.8 (moved in 0.17.9): one EVE fleet member list -> ships, roster (as FLEET "eve"), record */
    const list = members.slice(0, FLEET_PILOTS), inFleet = new Set();
    let matched = 0, added = 0, placed = 0, ch = false;
    for (const m of list) {
      if (!m || !okInt(m.id, 1, 2147483647) || !okInt(m.ship, 1, 2147483647)) continue;
      const id = +m.id, ship = +m.ship, sys = okInt(m.sys, 30000000, 33000000) ? +m.sys : 0, own = this.roster.get(id);
      inFleet.add(id);
      if (own && !own.eve && own.hidden) continue; /* chose HIDDEN: never placed */
      if (own && !own.eve && now - own.at <= STALE_MS) { /* reports live: keep their own entry, only fill the ship */
        const p = f.pilots[id]; if (!p) continue;
        matched++; if (!p.e) { p.e = 1; ch = true; }
        if (!p.s.includes(ship) && p.s.length < FLEET_SHIPS) { p.s.push(ship); added++; ch = true; }
        continue;
      }
      if (f.pilots[id]) matched++;
      const name = plain(m.name, 40) || this.cfg.names[id] || own && own.name || "";
      if (!name) continue;
      const e = { id, name, role: "fleet", locked: false, hidden: false, blue: null, sys, ship, note: "", at: now, eve: true };
      this.roster.set(id, e); placed++;
      const had = f.pilots[id] ? f.pilots[id].s.length : -1;
      if (this.fleetNote(e, now)) ch = true;
      if (f.pilots[id] && !f.pilots[id].e) { f.pilots[id].e = 1; ch = true; } /* 0.17.30: seen in EVE's own member list */
      if (f.pilots[id] && f.pilots[id].s.length > Math.max(had, 0)) added++;
    }
    for (const [id, e] of this.roster) if (e.eve && !inFleet.has(id)) this.roster.delete(id); /* left the fleet */
    return { matched, added, placed, ch };
  }
  async dropKey(who, why) { /* 0.17.18 */
    const keys = (await this.state.storage.get("fk")) || {}; if (!keys[who.id]) return;
    delete keys[who.id]; await this.state.storage.put("fk", keys); (this.fkTok || new Map()).delete(who.id);
    this.audit(who, why); await this.save();
  }
  async fleetPull(f, now) { /* one read: the first key whose pilot is fleet boss places the fleet. 0.17.14: f = null means "watching":
       when a key holder is boss of an EVE fleet, the fleet record starts by itself. Returns { boss: { id, name, fid } | null, definite } */
    const keys = (await this.state.storage.get("fk")) || {}, had = Object.fromEntries(Object.entries(keys).map(([sid, k]) => [sid, k.set])), st = (this.srvFleet = this.srvFleet || {});
    const ids = Object.keys(keys).sort((a, b) => (keys[b].ok || 0) - (keys[a].ok || 0)), why = [];
    let dirty = false, done = false, removed = false, definite = true, boss = null;
    for (const sid of ids) {
      const id = +sid, k = keys[sid];
      if (now - (k.used || k.set || 0) > FK_KEEP_MS) { delete keys[sid]; dirty = true; continue; }
      if (now - (k.corpAt || 0) > CORP_MS) { /* 0.17.18: is the key holder still in the corporation? (EVE down: asked again next time) */
        try {
          if (!mayEnter(await charInfo(id, fetch), this.env)) { delete keys[sid]; (this.fkTok || new Map()).delete(id); dirty = removed = true; this.audit({ id, name: k.name }, "fleet key removed (not in the corporation)"); why.push(k.name + ": not in the corporation, key removed"); continue; }
          k.corpAt = now; dirty = true;
        } catch (_) { /* next read */ }
      }
      if (done) continue;
      const h = { Accept: "application/json", "User-Agent": UA };
      try {
        h.Authorization = "Bearer " + await this.fkAccess(id, k);
        if (k.rot) { delete k.rot; dirty = true; }
        const r1 = await fetch(ESI + "/characters/" + id + "/fleet/", { headers: h });
        if (r1.status === 404) { why.push(k.name + ": not in a fleet"); continue; }
        if (!r1.ok) { definite = false; why.push(k.name + ": EVE " + r1.status); continue; }
        const j1 = await r1.json(), fid = +j1.fleet_id, bid = +j1.fleet_boss_id || 0;
        if (!okInt(fid, 1, Number.MAX_SAFE_INTEGER)) { why.push(k.name + ": no fleet"); continue; }
        if (bid && bid !== id) { why.push(k.name + ": not fleet boss"); continue; } /* 0.17.14: EVE names the boss; no member read needed */
        if (f && f.auto && f.fid && f.fid !== fid) { boss = { id, name: k.name, fid }; why.push(k.name + ": boss of a new fleet"); done = true; continue; } /* the old record ends first */
        const r2 = await fetch(ESI + "/fleets/" + fid + "/members/", { headers: h });
        if (r2.status === 403 || r2.status === 404) { why.push(k.name + ": not fleet boss"); continue; }
        if (!r2.ok) { definite = false; why.push(k.name + ": EVE " + r2.status); continue; }
        boss = { id, name: k.name, fid };
        if (!f) { f = await this.autoStart(boss, now); if (!f) { done = this.cfg.doneFid !== fid; /* another boss may have a fleet of their own */ why.push(k.name + (this.cfg.doneFid === fid ? ": this fleet was stood down by hand" : ": the last report is still being saved")); continue; } }
        const raw = await r2.json(), list = Array.isArray(raw) ? raw.slice(0, FLEET_PILOTS) : [];
        const names = (this.fkNames = this.fkNames || new Map()), need = list.map((x) => +x.character_id).filter((x) => x > 0 && !names.has(x) && !this.cfg.names[x]);
        for (let i = 0; i < need.length; i += 1000) {
          try { const rn = await fetch(ESI + "/universe/names/", { method: "POST", headers: { Accept: "application/json", "User-Agent": UA, "Content-Type": "application/json" }, body: JSON.stringify(need.slice(i, i + 1000)) }); if (rn.ok) for (const x of await rn.json()) if (x && x.category === "character") names.set(+x.id, plain(x.name, 40)); } catch (_) { /* names next minute */ }
        }
        if (names.size > 3000) names.clear();
        const members = list.map((x) => ({ id: +x.character_id, ship: +x.ship_type_id, sys: +x.solar_system_id || 0, name: names.get(+x.character_id) || "" }));
        const res = this.fleetPlace(f, members, now);
        if (res.ch && (res.added || now - (this.fleetSaved || 0) > FLEET_SAVE_MS)) { this.fleetSaved = now; await this.save(); }
        if (!f.auto) f.fid = fid;
        k.used = k.ok = now; dirty = true; done = true;
        this.srvFleet = { at: now, n: members.length, placed: res.placed, by: k.name, err: "" };
      } catch (e) {
        if (e && e.kind === "revoked") { delete keys[sid]; dirty = true; removed = true; this.audit({ id, name: k.name }, "fleet key removed (" + e.message + ")"); why.push(k.name + ": key no longer works, removed"); }
        else { definite = false; why.push(k.name + ": " + String(e && e.message || e).slice(0, 60)); }
      }
    }
    if (!done) this.srvFleet = { ...st, err: ids.length ? why.join("; ").slice(0, 300) : "no fleet key", errAt: now };
    else if (why.length && !this.srvFleet.at) this.srvFleet = { ...st, err: why.join("; ").slice(0, 300), errAt: now };
    if (dirty) { /* the reading above waited for EVE: a key stopped or given meanwhile must stay as the pilot left it (0.17.27) */
      const cur = (await this.state.storage.get("fk")) || {};
      for (const sid of Object.keys(had)) { if (cur[sid] && cur[sid].set === had[sid]) { if (keys[sid]) cur[sid] = keys[sid]; else delete cur[sid]; } else (this.fkTok || new Map()).delete(+sid); }
      await this.state.storage.put("fk", cur);
    }
    if (removed) await this.save(); /* the audit line */
    return { boss, definite };
  }
  /* ---------- 0.17.14 (item 45): automatic fleet reports from the fleet boss's key ---------- */
  async autoStart(boss, now) { /* a key holder is boss of an EVE fleet and no fleet is up: the fleet record starts by itself */
    const old = this.cfg.fleet;
    if (old && old.auto && !old.saved && !old.quiet) return null; /* still saving the last automatic report */
    if (this.cfg.doneFid === boss.fid) return null; /* 0.17.30: an FC stood this very fleet down by hand */
    this.cfg.fleet = { t0: now, t1: 0, by: boss.id, byName: boss.name, sys: [], pilots: {}, peak: 0, auto: true, fid: boss.fid, seen: now, miss: 0 };
    for (const e of this.roster.values()) if (now - e.at <= STALE_MS) this.fleetNote(e, now);
    this.audit({ id: boss.id, name: boss.name }, "fleet up (automatic: " + boss.name + " is boss of a fleet in EVE)");
    this.srvFleet = null; this.fleetSaved = now; await this.save();
    return this.cfg.fleet;
  }
  async autoSave(g, now) { /* an automatic fleet ended: save its report, or delete the record if nobody killed or died */
    g.tries = (g.tries || 0) + 1;
    const who = { id: g.by, name: g.byName }, t0 = Math.floor(g.t0 / 1000), t1 = Math.max(t0, Math.ceil(this.fleetEnd(g) / 1000));
    const from = t0 - 60, to = Math.min(t1 + 60, from + 12 * 3600);
    const kills = await intelKills(this.env, from, to); /* null: next minute */
    if (this.cfg.fleet !== g) return; /* 0.17.30: while the kills were asked for, an FC pressed Fleet up or Forget */
    if (!kills) {
      if (g.tries >= AUTO_TRIES) { g.saved = "not_saved"; this.audit(who, "automatic report not saved: the intel server could not be read (open Fleet report to save it by hand)"); }
      await this.save(); return;
    }
    const pil = new Set(Object.keys(g.pilots).map(Number)), sys = new Set(g.sys);
    const mine = kills.filter((k) => k && okInt(k.id, 1, 1e13) && +k.t >= from && +k.t <= to && (sys.has(+k.s) || (Array.isArray(k.v) && pil.has(+k.v[0])) || (Array.isArray(k.a) && k.a.some((x) => Array.isArray(x) && pil.has(+x[0])))));
    if (!mine.length && now - this.fleetEnd(g) < ATT_WAIT_MS) { if (!g.quiet) { g.quiet = 1; await this.save(); } return; } /* 0.17.30: killmails come late: asked again each minute; a new fleet may start meanwhile */
    if (!mine.length) { this.audit(who, "stand down (automatic): no kills or losses, so no report was kept and the fleet record was deleted"); this.cfg.fleet = null; await this.save(); return; }
    delete g.quiet; const day = new Date(now).toISOString().slice(0, 10);
    if (!this.cfg.repDay || this.cfg.repDay.d !== day) this.cfg.repDay = { d: day, n: 0 };
    const rep = this.cfg.repDay.n < REP_DAY_MAX ? cleanReport({ t0, t1, kills: mine.map((k) => [+k.id, String(k.h || ""), Math.round(+k.isk || 0)]), sys: [...new Set(mine.map((k) => +k.s))], fleet: this.fleetFull() }, now) : null;
    if (!rep) { g.saved = "not_saved"; this.audit(who, "automatic report not saved (" + (this.cfg.repDay.n >= REP_DAY_MAX ? "daily limit" : "the numbers did not check out") + ")"); await this.save(); return; }
    rep.byName = g.byName;
    let j = null; try { const r = await this.env.ROOMS.get(this.env.ROOMS.idFromName("__reports")).fetch(new Request("https://room/rep-save", { method: "POST", body: JSON.stringify(rep) })); j = await r.json(); } catch (_) { j = null; }
    if (!j || !j.ok) { if (g.tries >= AUTO_TRIES) g.saved = "not_saved"; await this.save(); return; }
    g.saved = j.id; this.cfg.repDay.n++; await this.attReport(g.t0, j.id);
    this.cfg.autoReps = [{ id: j.id, t0: g.t0, t1: t1 * 1000, byName: g.byName, kills: rep.kills.length, pilots: rep.fleet ? rep.fleet.pilots.length : 0, at: now }].concat(this.cfg.autoReps || []).slice(0, 5);
    this.audit(who, "saved the battle report automatically (" + rep.kills.length + " kills and losses" + (rep.fleet ? ", fleet of " + rep.fleet.pilots.length : "") + ")");
    await this.save();
  }
  async alarm() { /* 0.17.9: every minute while a fleet is up. 0.17.14: every 2 minutes while the room holds a fleet key, to start fleets by themselves */
    if (await this.state.storage.get("loc")) return this.locAlarm(Date.now()); /* 0.17.20: the locator store */
    await this.load(); if (!this.cfg) return;
    if (!this.cfg.home) return this.state.storage.delete("fk"); /* 0.17.25: a private room of the past keeps no EVE key and wakes no more */
    const now = Date.now(); if (await this.attNote(now)) await this.save(); /* 0.17.30: a fleet that ran out its 12 hours */
    const f0 = this.cfg.fleet, up = !!(f0 && !this.fleetEnd(f0));
    const haveKeys = Object.keys((await this.state.storage.get("fk")) || {}).length > 0;
    let res = { boss: null, definite: false };
    if (up || haveKeys) { try { res = await this.fleetPull(up ? f0 : null, now); } catch (e) { this.srvFleet = { ...(this.srvFleet || {}), err: String(e && e.message || e).slice(0, 120), errAt: now }; } }
    const g = this.cfg.fleet;
    if (g && g.auto && !this.fleetEnd(g)) { /* the EVE fleet is gone (or the key holder is no longer boss) for AUTO_MISS reads in a row: stand down */
      if (res.boss && res.boss.fid === g.fid) { g.seen = now; if (g.miss) { g.miss = 0; await this.save(); } }
      else if (res.definite) {
        g.miss = (g.miss || 0) + 1;
        if (g.miss >= AUTO_MISS) { g.t1 = Math.max(g.t0 + 1000, g.seen || g.t0); g.endByName = "automatic (the EVE fleet closed)"; this.audit({ id: g.by, name: g.byName }, "stand down (automatic: the EVE fleet closed; " + Object.keys(g.pilots).length + " pilots recorded)"); }
        await this.save();
      }
    }
    if (await this.attNote(now)) await this.save();
    const h = this.cfg.fleet;
    if (h && h.auto && this.fleetEnd(h) && !h.saved) await this.autoSave(h, now);
    let att = 60000; try { att = await this.attCount(Date.now()); } catch (_) { /* once more in a minute */ }
    let so = 60000; try { so = await this.sendTick(Date.now()); } catch (_) { /* once more in a minute */ } /* 0.17.29: after the fleet, which may not wait; before what is still up is looked at, because this takes seconds and a fleet can start meanwhile */
    const k = this.cfg.fleet, stillUp = !!(k && !this.fleetEnd(k)), pending = !!(k && k.auto && this.fleetEnd(k) && !k.saved);
    const keysLeft = Object.keys((await this.state.storage.get("fk")) || {}).length > 0;
    const next = Math.min(...[stillUp || pending ? FK_EVERY_MS : keysLeft ? FK_IDLE_MS : 0, so, att].filter(Boolean)); if (next < Infinity && this.state.storage.setAlarm) await this.state.storage.setAlarm(Date.now() + next);
  }
  fkWake() { if (this.state.storage.setAlarm) return this.state.storage.setAlarm(Date.now() + 2000); }
  fleetNote(e, now, jump) { /* a report while the fleet is up; returns true when something worth storing changed */
    const f = this.cfg.fleet; if (!f || this.fleetEnd(f)) return false;
    if (e.hidden) { if (!f.pilots[e.id]) return false; delete f.pilots[e.id]; return true; }
    let ch = false;
    if (e.sys && !f.sys.includes(e.sys) && f.sys.length < FLEET_SYS) { f.sys.push(e.sys); ch = true; }
    let p = f.pilots[e.id];
    if (!p) { if (Object.keys(f.pilots).length >= FLEET_PILOTS) return ch; p = f.pilots[e.id] = { n: e.name, s: [], f: now, l: now }; ch = true; }
    p.l = now;
    if (e.ship && !p.s.includes(e.ship) && p.s.length < FLEET_SHIPS) { p.s.push(e.ship); ch = true; }
    if (okInt(jump, f.t0, now + 120000) && e.sys) { /* 0.17.11: a jump after Fleet up, with the system the pilot reports now */
      p.j = p.j || [];
      if (!p.j.some((x) => x[0] === +jump) && p.j.length < FLEET_JUMPS) { p.j.push([+jump, e.sys]); ch = true; }
    }
    let live = 0; for (const x of this.roster.values()) if (!x.hidden && now - x.at <= STALE_MS) live++;
    if (live > (f.peak || 0)) { f.peak = live; ch = true; }
    return ch;
  }
  async onFleetKey({ request, who, body, now }) { /* 0.17.9: FC/Admin give (or stop) a fleet-only EVE key so the server reads their fleet */
    if (!this.may(who, "fleet.key")) return this.out({ error: "not_found" }, 404);
    if (request.method !== "POST") return this.out({ error: "not_found" }, 404);
    const keys = (await this.state.storage.get("fk")) || {};
    if (body.stop === true) { if (keys[who.id]) { delete keys[who.id]; await this.state.storage.put("fk", keys); (this.fkTok || new Map()).delete(who.id); this.audit(who, "stopped the server reading their EVE fleet"); await this.save(); } return this.out({ ok: true, fk: false }); }
    const rt = String(body.rt || ""), cid = String(body.cid || "");
    if (rt.length < 8 || rt.length > 2000 || !csv(this.env.CLIENT_IDS).map((x) => x.toLowerCase()).includes(cid.toLowerCase())) return this.out({ error: "bad_key" }, 400);
    if (!keys[who.id] && Object.keys(keys).length >= FK_MAX) return this.out({ error: "too_many_keys" }, 403);
    let box; try { box = await fkSeal(this.env, who.id, rt); } catch (_) { return this.out({ error: "not_set_up" }, 503); }
    const k = { name: who.name, cid, ...box, set: now, used: now };
    (this.fkTok || new Map()).delete(who.id);
    try { await this.fkAccess(who.id, k); } catch (e) { return this.out({ error: e && e.kind === "revoked" ? String(e.message) : "eve_unreachable" }, e && e.kind === "revoked" ? 400 : 503); }
    delete k.rot; { const cur = (await this.state.storage.get("fk")) || {}; if (!cur[who.id] && Object.keys(cur).length >= FK_MAX) return this.out({ error: "too_many_keys" }, 403); cur[who.id] = k; await this.state.storage.put("fk", cur); } /* read again: EVE was asked in between */
    this.audit(who, "let the server read their EVE fleet"); await this.save();
    await this.fkWake(); /* 0.17.14: watch for a fleet at once (and read it if one is up) */
    return this.out({ ok: true, fk: true });

  }
  async onFleet({ request, who, body, now }) { /* 0.17.3: FC/Admin: "up" starts a fleet record, "down" ends it, "forget" deletes it; GET reads it */
    if (!this.may(who, "fleet.run")) return this.out({ error: "not_found" }, 404);
    if (request.method === "POST") {
      const act = String(body.action || ""), f = this.fleetNow();
      if (act === "up") {
        if (f) { if (!this.fleetEnd(f)) f.t1 = now; await this.attNote(now); } /* 0.17.30: the fleet before it counts too */
        this.cfg.fleet = { t0: now, t1: 0, by: who.id, byName: who.name, sys: [], pilots: {}, peak: 0 };
        for (const e of this.roster.values()) if (now - e.at <= STALE_MS) this.fleetNote(e, now); /* pilots already reporting count from the start */
        this.audit(who, "fleet up" + (f && !this.fleetEnd(f) ? " (the fleet before it was ended)" : ""));
        this.srvFleet = null; await this.fkWake(); /* 0.17.9 */
      } else if (act === "down") {
        if (!f || this.fleetEnd(f)) return this.out({ error: "no_fleet" }, 400);
        f.t1 = now; f.endByName = who.name; if (f.fid) this.cfg.doneFid = f.fid; await this.attNote(now); await this.fkWake(); this.audit(who, "stand down (" + Object.keys(f.pilots).length + " pilots recorded)");
      } else if (act === "ships") { /* 0.17.6 + 0.17.8: the fleet boss's EVE fleet list: fill ships, and place members who do not report */
        if (!f || this.fleetEnd(f)) return this.out({ error: "no_fleet" }, 400);
        const res = this.fleetPlace(f, Array.isArray(body.members) ? body.members : [], now);
        if (res.ch && (res.added || now - (this.fleetSaved || 0) > FLEET_SAVE_MS)) { this.fleetSaved = now; await this.save(); }
        return this.out({ ok: true, matched: res.matched, added: res.added, placed: res.placed, fleet: this.fleetFull() });
      } else if (act === "forget") {
        if (!this.cfg.fleet) return this.out({ ok: true, fleet: null });
        await this.attForget(this.cfg.fleet.t0); this.cfg.fleet = null; this.audit(who, "forgot the fleet record");
      } else return this.out({ error: "bad_action" }, 400);
      this.fleetSaved = now; await this.save();
    } else if (this.cfg.fleet && !this.fleetNow()) { this.cfg.fleet = null; await this.save(); } /* expired: drop it from storage */
    return this.out({ ok: true, fleet: this.fleetFull() });

  }
};
