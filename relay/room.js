/* One room (a Cloudflare Durable Object). The special stores are the same class under a name no room can have. */
import { ROLES, memberAlliances, memberCorps } from "../server/access.js";
import { sha256 } from "../server/eve.js";
import { CardStore } from "./cards.js";
import { ALERT_KINDS, Discord, HOOK_RE } from "./discord.js";
import { FeedbackStore } from "./feedback.js";
import { EVE_DROP_MS, EVE_STALE_MS, FK_MAX, Fleet } from "./fleet.js";
import { Keys } from "./keys.js";
import { LinkStore } from "./links.js";
import { LocatorStore } from "./locator.js";
import { ReportStore } from "./reports.js";
import { Roles } from "./roles.js";
import { SharedStore } from "./shared.js";
import { FLEET_SAVE_MS, HOME_ROOM, STALE_MS, chosen, useSite } from "./site.js";

export const BAD_KEY_MAX = 10, BAD_KEY_MS = 15 * 60000; /* 0.16.0: wrong-key lock */
export const KEEP_MS = 90000;             /* 0.15.2: keep the room awake this long after the last request (memory-only roster) */
export const VIEWER_MS = 40000;           /* someone who polled the roster in the last 40 s counts as "can see me now" */
export const WAIT_MS = 24 * 3600000, WAIT_MAX = 60, DENY_MS = 24 * 3600000; /* 0.17.5: join requests */
export const OP_MS = 24 * 3600000;        /* 0.17.0: a shared op is forgotten after 24 h */
export const OLD_SETTINGS = { fcSeeAll: true, matrix: { hunter: { hunters: false, trouble: false }, trouble: { hunters: false, trouble: false } } }; /* 0.17.19: only so that a page from before v0.17.69 can still draw its Room admin panel */

class Core {
  constructor(state, env) {
    this.state = state; this.env = env; useSite(env);
    this.roster = new Map();   /* MEMORY ONLY: charId -> { id, name, role, sys, ship, note, at } */
    this.viewers = new Map();  /* charId -> { at, cls } who polled recently (for "who can see me") */
    this.rate = new Map();     /* charId -> [timestamps] */
    this.cfg = null;
    this.keep = 0;             /* 0.15.2: keep-awake timer */
    this.badKeys = new Map();  /* 0.16.0: charId -> [times of wrong keys] (memory only) */
    this.sent = new Map();     /* 0.17.0: alert kind+key -> time posted (memory only) */
    this.posts = [];           /* 0.17.0: times of Discord posts in the last hour */
  }
  keepAwake() { clearTimeout(this.keep); this.keep = setTimeout(() => { this.keep = 0; }, KEEP_MS); }
  async load() {
    if (this.cfg) return this.cfg;
    this.cfg = (await this.state.storage.get("cfg")) || null;
    if (this.cfg && this.cfg.home && !this.cfg.hunters) { this.cfg.hunters = Object.entries(this.cfg.roleLock || {}).filter(([, v]) => v === "hunter").map(([id]) => +id); this.cfg.approved = []; } /* 0.17.19: Hunters an Admin had assigned stay Hunters */
    return this.cfg;
  }
  async save() { await this.state.storage.put("cfg", this.cfg); }
  audit(by, what) { this.cfg.audit.unshift({ at: Date.now(), by: by.id, byName: by.name, what: String(what).slice(0, 160) }); this.cfg.audit.length = Math.min(this.cfg.audit.length, 200); }
  out(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } }); }
  limited(id) {
    const now = Date.now(), l = (this.rate.get(id) || []).filter((t) => now - t < 10000); l.push(now); this.rate.set(id, l);
    return l.length > 40;
  }
  opNow() { const o = this.cfg.op; return o && Date.now() - o.at < OP_MS ? o : null; }
  allowed(who) {
    if (this.may(who, "rooms.any")) return true;
    return this.cfg.rules.some((r) => r.on && ((r.kind === "char" && r.value === who.id) || (r.kind === "corp" && r.value === who.corp) || (r.kind === "alliance" && who.alliance && r.value === who.alliance)));
  }
  view(who, role) { /* the same rule in words, for the page's texts; what is sent is decided by sees() */
    const all = this.may(who, "see.all");
    return { hunters: all || (role !== "fleet" && this.roles().approved.includes(who.id)), trouble: all || role === "hunter" ? "all" : "own", all };
  }
  async fetch(request) {
    const path = new URL(request.url).pathname.slice(1);
    if (path === "rep-get" || path === "rep-save") return this.reports(request, path); /* 0.17.4: only in the "__reports" object */
    if (path === "fb-add" || path === "fb-list" || path === "fb-del") return this.feedback(request, path); /* 0.17.7: only in "__feedback" */
    if (path === "card-put" || path === "card-get" || path === "card-img" || path === "card-list" || path === "card-del") return this.cards(request, path); /* 0.17.12: only in "__cards" */
    if (path === "link-put" || path === "link-get") return this.links(request, path); /* 0.17.17: only in "__links" */
    if (path === "loc" || path.startsWith("loc-")) return this.locatorStore(request, path); /* 0.17.20: only in "__locator" */
    if (path === "seen-list") return this.out({ ok: true, ...(await this.seenList()) }); /* only asked by roles() above, after N8RTH said yes */
    if (path === "role-snap") { await this.load(); return this.out(this.roles()); } /* 0.17.19: only asked by other rooms (syncRoles), never from outside */
    this.keepAwake();
    let who; try { who = JSON.parse(request.headers.get("X-NBO-Who") || "null"); } catch (_) { who = null; }
    if (!who || !who.id) return this.out({ error: "not_found" }, 404);
    (this.lastWho = this.lastWho || new Map()).set(who.id, who);
    if (this.limited(who.id)) return this.out({ error: "slow_down" }, 429);
    if (path === "shared") return this.onShared({ request, who });
    const keyHash = request.headers.get("X-NBO-KeyHash") || "";
    let body = {}; if (request.method === "POST") { try { body = JSON.parse(await request.text() || "{}"); } catch (_) { body = {}; } }
    await this.load();
    if (path === "gone") { /* 0.17.18: sent by the relay when a pilot is not (or no longer) in the corporation */
      this.roster.delete(who.id); this.viewers.delete(who.id);
      if (this.cfg) await this.dropKey(who, "fleet key removed (not in the corporation)");
      return this.out({ ok: true });
    }
    if (this.cfg && !this.watchChecked && this.state.storage.getAlarm) { this.watchChecked = true; try { if (!(await this.state.storage.getAlarm()) && Object.keys((await this.state.storage.get("fk")) || {}).length) await this.state.storage.setAlarm(Date.now() + 2000); } catch (_) { /* next request */ } } /* 0.17.14 */
    const home = request.headers.get("X-NBO-Room") === HOME_ROOM; /* 0.17.10: the room for everyone, no key */
    if (!this.may(who, home ? "home" : "rooms")) return this.out({ error: "not_found" }, 404);
    if (path === "create") {
      if (this.cfg || home) return this.out({ error: "not_found" }, 404); /* 0.17.10: N8RTH makes itself */
      const creators = String(this.env.CREATORS || "").split(",").map((s) => +s.trim()).filter(Boolean);
      if (!keyHash || !creators.length || !(creators.includes(who.corp) || creators.includes(who.alliance) || creators.includes(who.id))) return this.out({ error: "not_found" }, 404);
      this.cfg = { created: Date.now(), keyHash, names: { [who.id]: who.name },
        rules: [{ id: 1, kind: "corp", value: who.corp, name: "your corporation", on: true }], nextRule: 2,
        settings: {}, audit: [] };
      this.audit(who, "created the room; allow rule: corporation " + who.corp);
      await this.save();
      return this.out({ ok: true, created: true });
    }
    if (home) {
      const want = [...(ROLES.member.can.includes("home") ? memberCorps(this.env).map((v) => ["corp", v, "the corporation"]) : []), ...(ROLES.ally.can.includes("home") ? memberAlliances(this.env).map((v) => ["alliance", v, "the alliance"]) : [])];
      let ch = false;
      if (!this.cfg) { this.cfg = { created: Date.now(), home: true, keyHash: "", admins: [], fcs: [], hunters: [], approved: [], names: {}, rules: [], nextRule: 1, settings: {}, audit: [] }; this.audit(who, "the room N8RTH was created (first use)"); ch = true; }
      const gone = (x) => x.kind === "alliance" && !want.some((w) => w[0] === x.kind && w[1] === x.value);
      if (this.cfg.rules.some(gone)) { this.cfg.rules = this.cfg.rules.filter((x) => !gone(x)); this.audit(who, "N8RTH is no longer for an alliance (rule removed)"); ch = true; } /* 0.17.18 */
      for (const [kind, value, name] of want) if (!this.cfg.rules.some((x) => x.kind === kind && x.value === value)) { this.cfg.rules.push({ id: this.cfg.nextRule++, kind, value, name, on: true }); ch = true; }
      if (this.isOwner(who) && !this.cfg.admins.includes(who.id)) { this.cfg.admins.push(who.id); this.cfg.names[who.id] = who.name; this.audit(who, "is Admin of N8RTH (page Admin)"); ch = true; }
      if (ch) await this.save();
    }
    if (!this.cfg) return this.out({ error: "not_found" }, 404);
    const bad = (this.badKeys.get(who.id) || []).filter((t) => Date.now() - t < BAD_KEY_MS);
    if (bad.length >= BAD_KEY_MAX) return this.out({ error: "not_found" }, 404); /* locked: the right key does not help either */
    if (!home && (!keyHash || keyHash !== this.cfg.keyHash)) {
      bad.push(Date.now()); this.badKeys.set(who.id, bad); if (this.badKeys.size > 500) this.badKeys.delete(this.badKeys.keys().next().value);
      if (bad.length === BAD_KEY_MAX) { this.audit(who, "locked out for 15 minutes after " + BAD_KEY_MAX + " wrong room keys"); await this.save(); }
      return this.out({ error: "not_found" }, 404);
    }
    const now = Date.now(), ask = { request, who, body, now, home };
    if (!home && !(await this.syncRoles(now))) return this.out({ error: "try_again" }, 503); /* 0.17.19 */
    if (path === "roles") return this.onRoles(ask);
    if (!this.allowed(who)) { /* 0.17.5: right key, not on the allow list: wait for an FC or Admin */
      this.cfg.waiting = this.cfg.waiting || {}; this.cfg.denied = this.cfg.denied || {};
      if ((this.cfg.denied[who.id] || 0) > now) return this.out({ error: "denied" }, 403);
      if (path === "leave") { if (this.cfg.waiting[who.id]) { delete this.cfg.waiting[who.id]; await this.save(); } return this.out({ ok: true }); }
      const w = this.cfg.waiting[who.id], wantRole = chosen(body.role || (body.report || {}).role || (w && w.role));
      if (!w || w.role !== wantRole || now - w.at > 3600000) {
        for (const [id, x] of Object.entries(this.cfg.waiting)) if (now - x.at > WAIT_MS) delete this.cfg.waiting[id];
        if (!w && Object.keys(this.cfg.waiting).length >= WAIT_MAX) return this.out({ error: "waiting_full" }, 403);
        this.cfg.waiting[who.id] = { name: who.name, corp: who.corp || 0, alliance: who.alliance || 0, role: wantRole, at: now };
        if (!w) this.audit(who, "asked to join (not on the allow list)");
        await this.save();
      }
      return this.out({ error: "waiting" }, 403);
    }
    if (this.cfg.names[who.id] !== who.name) { this.cfg.names[who.id] = who.name; await this.save(); }
    if (path === "leave") { this.roster.delete(who.id); return this.out({ ok: true }); }
    /* 0.13.1 "sync" = report (if body.report) + roster in ONE request: halves the Cloudflare free-plan request use */
    if (path === "report" || (path === "sync" && body.report && typeof body.report === "object")) {
      if (path === "sync") body = body.report;
      const sys = Number.isSafeInteger(+body.system) && +body.system > 0 ? +body.system : 0;
      const entry = { id: who.id, name: who.name, role: chosen(body.role), hidden: body.hidden === true, blue: Number.isSafeInteger(+body.blue) && body.blue !== null ? Math.min(Math.max(+body.blue, 0), now + 6 * 3600000) : null, sys, ship: Number.isSafeInteger(+body.ship) && +body.ship > 0 ? +body.ship : 0, note: String(body.note || "").slice(0, 80), at: now };
      this.roster.set(who.id, entry);
      if (this.cfg.fleet && !this.fleetEnd(this.cfg.fleet) && (this.fleetNote(entry, now, entry.hidden ? 0 : body.jump) || now - (this.fleetSaved || 0) > FLEET_SAVE_MS)) { this.fleetSaved = now; await this.save(); } /* 0.17.3 */
      if (path === "report") return this.out({ ok: true, role: this.roleOf(entry) }); /* 0.17.19: an extra character's page learns whether it is a hunter */
    }
    if (path === "roster" || path === "me" || path === "sync") {
      const mine = this.roster.get(who.id), myRole = this.roleOf({ id: who.id, role: mine && !mine.eve ? mine.role : new URL(request.url).searchParams.get("role") });
      const v = this.view(who, myRole), force = this.may(who, "see.hidden") && new URL(request.url).searchParams.get("force") === "1";
      if (force && (!this.forceAt || now - (this.forceAt.get(who.id) || 0) > 600000)) { (this.forceAt = this.forceAt || new Map()).set(who.id, now); this.audit(who, "used \"see hidden pilots\""); await this.save(); }
      this.viewers.set(who.id, { at: now, role: myRole });
      const list = [];
      for (const e of this.roster.values()) {
        if (e.eve && now - e.at > EVE_DROP_MS) continue; /* 0.17.8: the fleet boss stopped reading the EVE fleet */
        const stl = now - e.at > (e.eve ? EVE_STALE_MS : STALE_MS);
        if (e.id === who.id) { list.push({ ...e, role: this.roleOf(e), stale: stl, me: true }); continue; }
        if (e.hidden && !force) continue;
        if (!this.sees(who.id, myRole, e)) continue; /* 0.17.19 */
        list.push({ ...e, role: this.roleOf(e), stale: stl });
      }
      /* who can see me: everyone polling now whose view includes my role */
      let canSee = 0; const kinds = new Set();
      if (mine && !mine.hidden) for (const [id, x] of this.viewers) {
        if (id === who.id || now - x.at > VIEWER_MS) continue;
        if (this.sees(id, this.roleOf({ id, role: x.role }), mine)) { canSee++; kinds.add(this.isAdmin({ id }) ? "Admin" : this.isFc({ id }) ? "FC" : x.role === "trouble" ? "Trouble maker" : "Hunter"); }
      }
      let fk; if (this.may(who, "fleet.key")) { const keys = (await this.state.storage.get("fk")) || {}; fk = { mine: !!keys[who.id], names: Object.values(keys).map((k) => k.name).slice(0, FK_MAX), srv: this.srvFleet || null, auto: (this.cfg.autoReps || []).slice(0, 3) }; } /* 0.17.9 */
      return this.out({ ok: true, now, fk, op: this.opNow(), fleet: this.fleetBrief(), waiting: this.may(who, "wait.decide") ? this.waitList(now) : undefined, me: { id: who.id, name: who.name, admin: this.isAdmin(who), fc: this.isFc(who), sharing: !!mine, hidden: !!(mine && mine.hidden), role: myRole, roleLock: myRole === "hunter" ? "hunter" : null, approved: this.roles().approved.includes(who.id), locator: this.may(who, "locator") || undefined, view: v, force },
        whoSees: { count: canSee, kinds: [...kinds], fcView: true, hidden: !!(mine && mine.hidden) }, roster: list });
    }
    if (path === "op") return this.onOp(ask);
    if (path === "fleetkey") return this.onFleetKey(ask);
    if (path === "fleet") return this.onFleet(ask);
    if (path === "rep") return this.onReport(ask);
    if (path === "wait") return this.onWait(ask);
    if (path === "alert") return this.onAlert(ask);
    if (path === "admin") return this.onAdmin(ask);
    return this.out({ error: "not_found" }, 404);
  }
  async onOp({ who, body, now }) { /* 0.17.0: FC/Admin set or clear the shared op (target + planned jump route; system IDs only) */
    if (!this.may(who, "op.set")) return this.out({ error: "not_found" }, 404);
    const okId = (x) => Number.isSafeInteger(+x) && +x >= 30000000 && +x < 33000000;
    if (body.clear === true) { this.cfg.op = null; this.audit(who, "cleared the shared op"); }
    else {
      if (!okId(body.target)) return this.out({ error: "bad_target" }, 400);
      const route = Array.isArray(body.route) ? body.route.filter(okId).map(Number).slice(0, 60) : [];
      this.cfg.op = { target: +body.target, route, ship: String(body.ship || "").slice(0, 30), by: who.id, byName: who.name, at: now };
      this.audit(who, "set the shared op (target and " + route.length + "-system route)");
    }
    await this.save();
    return this.out({ ok: true, op: this.opNow() });

  }
  async onWait({ request, who, body, now }) { /* 0.17.5: FC/Admin approve or deny pilots waiting to join */
    if (!this.may(who, "wait.decide")) return this.out({ error: "not_found" }, 404);
    if (request.method === "POST") {
      const id = +body.id || 0, w = (this.cfg.waiting || {})[id];
      if (!w) return this.out({ error: "not_waiting" }, 400);
      delete this.cfg.waiting[id];
      if (body.op === "approve") {
        this.cfg.rules.push({ id: this.cfg.nextRule++, kind: "char", value: id, name: w.name, on: true });
        this.cfg.names[id] = w.name;
        this.audit(who, "let in " + w.name + " (allow rule for the character)");
      } else if (body.op === "deny") {
        this.cfg.denied = this.cfg.denied || {}; this.cfg.denied[id] = now + DENY_MS;
        for (const [x, t] of Object.entries(this.cfg.denied)) if (t < now) delete this.cfg.denied[x];
        this.audit(who, "turned away " + w.name + " (24 hours)");
      } else return this.out({ error: "bad_op" }, 400);
      await this.save();
    }
    return this.out({ ok: true, waiting: this.waitList(now) });

  }
  async onAdmin({ request, who, body }) {
    if (!this.may(who, "room.admin")) return this.out({ error: "not_found" }, 404);
    if (request.method === "GET") return this.out({ ok: true, rules: this.cfg.rules, admins: [], fcs: [], members: [], settings: { ...this.cfg.settings, ...OLD_SETTINGS }, hook: !!this.cfg.hook, audit: this.cfg.audit.slice(0, 50) }); /* never locations; never the webhook address */
    const op = String(body.op || ""), id = +body.id || 0, nm = (x) => this.cfg.names[x] || "#" + x;
    if (op === "addRule") {
      const kind = ["char", "corp", "alliance"].includes(body.kind) ? body.kind : null, value = Number.isSafeInteger(+body.value) && +body.value > 0 ? +body.value : 0;
      if (!kind || !value) return this.out({ error: "bad_rule" }, 400);
      this.cfg.rules.push({ id: this.cfg.nextRule++, kind, value, name: String(body.name || "").slice(0, 60), on: true }); this.audit(who, "added allow rule " + kind + " " + value + (body.name ? " (" + String(body.name).slice(0, 60) + ")" : ""));
    } else if (op === "delRule" || op === "toggleRule") {
      const r = this.cfg.rules.find((x) => x.id === id); if (!r) return this.out({ error: "no_rule" }, 400);
      if (op === "delRule") this.cfg.rules = this.cfg.rules.filter((x) => x.id !== id); else r.on = !r.on;
      this.audit(who, (op === "delRule" ? "removed" : r.on ? "switched on" : "switched off") + " allow rule " + r.kind + " " + r.value);
    } else if (op === "setHook") { /* 0.17.0 */
      const u = String(body.url || "").trim(); if (!HOOK_RE.test(u)) return this.out({ error: "bad_webhook" }, 400);
      this.cfg.hook = u; this.audit(who, "set the Discord webhook");
    } else if (op === "clearHook") { this.cfg.hook = ""; this.audit(who, "removed the Discord webhook"); }
    else if (op === "testHook") {
      const res = await this.discord("test", "the room's Discord alerts work", who, request.headers.get("X-NBO-Room") || "");
      return this.out({ ok: true, ...res });
    } else if (op === "discord") {
      const d = this.cfg.settings.discord = this.cfg.settings.discord || {};
      for (const k of ["trouble", "camp", "ready"]) if (typeof body[k] === "boolean" && (d[k] ?? true) !== body[k]) { d[k] = body[k]; this.audit(who, "Discord alert \"" + ALERT_KINDS[k] + "\": " + (body[k] ? "ON" : "OFF")); }
    } else if (op === "rotateKey" && this.cfg.home) { return this.out({ error: "no_key_room" }, 400); /* 0.17.10: N8RTH has no key */
    } else if (op === "rotateKey") {
      const key = String(body.key || ""); if (key.length < 8 || key.length > 100) return this.out({ error: "bad_key" }, 400);
      this.cfg.keyHash = await sha256("nbo-room:" + (request.headers.get("X-NBO-Room") || "") + ":" + key); this.roster.clear(); this.viewers.clear(); this.audit(who, "rotated the room key (everyone must use the new key)");
    } else return this.out({ error: "bad_op" }, 400);
    /* anyone no longer allowed is removed from the roster at once */
    for (const [cid] of this.roster) if (!this.stillAllowed(cid)) this.roster.delete(cid);
    await this.save();
    return this.out({ ok: true });

  }
  waitList(now) { return Object.entries(this.cfg.waiting || {}).filter(([id, w]) => now - w.at <= WAIT_MS && !this.allowed({ id: +id, corp: w.corp, alliance: w.alliance })).map(([id, w]) => ({ id: +id, name: w.name, corp: w.corp, alliance: w.alliance, role: w.role, at: w.at })).sort((a, b) => a.at - b.at); }
  stillAllowed(cid) { const w = this.lastWho && this.lastWho.get(cid); if (!w) return true; return this.allowed(w); }
}
export class Room extends LocatorStore(CardStore(LinkStore(ReportStore(FeedbackStore(SharedStore(Discord(Fleet(Keys(Roles(Core)))))))))) {}
