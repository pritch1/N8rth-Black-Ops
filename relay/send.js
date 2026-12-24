/* Send out: an FC gives hunters and trouble makers a system; it becomes the destination in their EVE client. Lives in room N8RTH.
   Three ways it gets there: our server (the pilot approved it once at EVE, works with the browser closed), the pilot's own open page, or,
   if neither can, only the message on their screen. On by default; a pilot can switch it off. A pilot is told their own order only. */
import { csv, mayEnter } from "../server/access.js";
import { fkSeal } from "./keys.js";
import { charInfo } from "./login.js";
import { ESI, STALE_MS, UA, okInt, okSys } from "./site.js";

export const WP_SCOPE = "esi-ui.write_waypoint.v1", ONLINE_SCOPE = "esi-location.read_online.v1", LOCATION_SCOPE = "esi-location.read_location.v1";
export const SEND_MS = 6 * 3600000, SEND_LOOK_MS = 30000, SEND_RUN = 10, SEND_MAX = 40; /* an order is forgotten after 6 h; a pilot without an open page is looked up at EVE this often, and only while an FC has Send out open; pilots per request (free plan: 50 requests a run); pilots per order */

export const Send = (Base) => class extends Base {
  async sendLoad() { if (!this.so) { const s = (await this.state.storage.get("send")) || {}; this.wk = (await this.state.storage.get("wk")) || {}; this.so = { o: s.o || {}, off: s.off || [], told: s.told || [], quiet: s.quiet || [] }; this.seenAt = new Map(); } }
  async sendSave() { await this.state.storage.put("send", this.so); }
  async wkSave() { await this.state.storage.put("wk", this.wk); }
  sendRole(id) { if (this.roles().hunters.includes(id)) return "hunter"; const e = this.roster.get(id); return e && !e.eve ? this.roleOf(e) : (this.wk[id] || {}).role || "fleet"; }
  sendOrder(id, now) { const o = this.so.o[id]; return o && now - o.at < SEND_MS ? o : null; }
  sendMine(id, now) { /* what a pilot's own page hears: their order, their switch, and whether they were told about it */
    const o = this.sendOrder(id, now), role = this.sendRole(id); if (role === "fleet" && !o) return undefined;
    return { on: !this.so.off.includes(id), key: !!this.wk[id], info: !this.so.told.includes(id) && (role === "hunter" || !!o), order: o ? { sys: o.sys, by: o.by, at: o.at, st: o.st } : null };
  }
  async sendQuiet(id, on) { if (this.so.quiet.includes(id) === on) return; this.so.quiet = this.so.quiet.filter((x) => x !== id); if (on) this.so.quiet.push(id); await this.sendSave(); } /* OFF, HIDDEN and logging out are promises: no look-ups at EVE, not on the FC's list */
  async sendNoted(e) { await this.sendQuiet(e.id, !!e.hidden); const k = this.wk[e.id]; if (k && k.role !== e.role) { k.role = e.role; await this.wkSave(); } } /* the pilot's page reported */
  async sendDropKey(id) { if (this.fkTok) this.fkTok.delete("w" + id); if (this.wk[id]) { delete this.wk[id]; await this.wkSave(); } }
  async sendDrop(id) { await this.sendLoad(); await this.sendDropKey(id); if (this.so.o[id]) { delete this.so.o[id]; await this.sendSave(); } } /* left the corporation */
  async sendRoleChanged(op, id) { await this.sendLoad(); if (op === "grantHunter") { this.so.told = this.so.told.filter((x) => x !== id); await this.sendSave(); } if (op === "revokeHunter") await this.sendDropKey(id); }
  sendListed(now) { /* who an FC can send: hunters and trouble makers who share, and those the server can reach by itself */
    const ids = new Set([...[...this.roster.values()].filter((e) => !e.eve && !e.hidden).map((e) => e.id), ...Object.keys(this.wk).map(Number).filter((id) => !this.so.quiet.includes(id) && !(this.roster.get(id) || {}).hidden)]);
    return [...ids].filter((id) => this.sendRole(id) !== "fleet").map((id) => {
      const e = this.roster.get(id), live = !!e && !e.eve && now - e.at <= STALE_MS, s = this.seenAt.get(id) || {}, o = this.sendOrder(id, now);
      return { id, name: (e && e.name) || (this.wk[id] || {}).name || this.cfg.names[id] || "#" + id, role: this.sendRole(id), sys: (live ? e.sys : s.sys || (e && e.sys)) || 0, ship: (e && e.ship) || 0, live, key: !!this.wk[id], on: !this.so.off.includes(id), game: s.game === undefined ? null : s.game, order: o ? { sys: o.sys, at: o.at, st: o.st } : null };
    });
  }
  async wpAsk(id, k, path, opt = {}) {
    const tok = await this.fkAccess(id, k, WP_SCOPE); if (k.rot) { delete k.rot; if (this.wk[id] === k) await this.wkSave(); }
    return fetch(ESI + path, { ...opt, headers: { Accept: "application/json", "User-Agent": UA, Authorization: "Bearer " + tok }, signal: AbortSignal.timeout(6000) });
  }
  async sendReach(id, now) { /* one pilot the server has a key for: in game? where? and an order that still waits is passed on */
    const k = this.wk[id]; if (!k) return; const s = this.seenAt.get(id) || {}; s.at = now; this.seenAt.set(id, s);
    try {
      if (!mayEnter(await charInfo(id, fetch), this.env)) { await this.sendDrop(id); return; }
      const r = await this.wpAsk(id, k, "/characters/" + id + "/online/"); if (!r.ok) throw new Error("online " + r.status); s.game = (await r.json()).online === true;
      if (s.game) { const l = await this.wpAsk(id, k, "/characters/" + id + "/location/"); if (l.ok) { const x = +(await l.json()).solar_system_id; if (okSys(x)) s.sys = x; } }
      const o = this.sendOrder(id, now); if (!o || o.st === "set" || o.st === "off" || this.wk[id] !== k) return;
      if (!s.game) { o.st = "out"; return; }
      const w = await this.wpAsk(id, k, "/ui/autopilot/waypoint/?add_to_beginning=false&clear_other_waypoints=true&destination_id=" + o.sys, { method: "POST" });
      if (this.so.o[id] === o) o.st = w.ok ? "set" : "err";
    } catch (e) {
      if (e && e.kind === "revoked" && this.wk[id] === k) { await this.sendDropKey(id); const o = this.sendOrder(id, now); if (o && o.st !== "set") o.st = "wait"; return; } /* taken back at EVE: the pilot's page asks again */
      const o = this.sendOrder(id, now); if (o && (o.st === "wait" || o.st === "out")) o.st = "err";
    }
  }
  async sendRun(ids, now) { const t = ids.filter((id) => this.wk[id]).sort((a, b) => ((this.seenAt.get(a) || {}).at || 0) - ((this.seenAt.get(b) || {}).at || 0)).slice(0, SEND_RUN); if (t.length) { await Promise.all(t.map((id) => this.sendReach(id, now))); await this.sendSave(); } }
  async onSend({ request, who, body, now }) {
    const id = who.id, op = String(body.op || ""), lead = this.may(who, "send.out"), S = this.so;
    if (request.method === "GET") {
      if (!lead) return this.out({ error: "not_found" }, 404);
      await this.sendRun(this.sendListed(now).filter((p) => now - ((this.seenAt.get(p.id) || {}).at || 0) > SEND_LOOK_MS && (!p.live || (p.order && p.order.st !== "set" && p.order.st !== "off"))).map((p) => p.id), now);
      return this.out({ ok: true, now, pilots: this.sendListed(now) });
    }
    /* a pilot, about themselves */
    if (op === "told") { if (!S.told.includes(id)) S.told.push(id); }
    else if (op === "on" || op === "off") { S.off = S.off.filter((x) => x !== id); if (!S.told.includes(id)) S.told.push(id); if (op === "off") { S.off.push(id); await this.sendDropKey(id); } const o = this.sendOrder(id, now); if (o && o.st !== "set") o.st = op === "off" ? "off" : "wait"; }
    else if (op === "done") { const o = this.sendOrder(id, now); if (o && o.at === +body.at && ["set", "noperm", "err"].includes(body.st)) o.st = body.st; }
    else if (op === "key") {
      const rt = String(body.rt || ""), cid = String(body.cid || ""), role = this.sendRole(id);
      if (role === "fleet") return this.out({ error: "not_a_hunter" }, 400);
      if (rt.length < 8 || rt.length > 3000 || !csv(this.env.CLIENT_IDS).includes(cid.toLowerCase())) return this.out({ error: "bad_key" }, 400);
      if (!this.wk[id] && Object.keys(this.wk).length >= 200) return this.out({ error: "too_many_keys" }, 400);
      let k; try { k = { name: who.name, cid, role, ...(await fkSeal(this.env, id, rt)), set: now }; } catch (_) { return this.out({ error: "not_set_up" }, 503); }
      if (this.fkTok) this.fkTok.delete("w" + id);
      try { await this.fkAccess(id, k, WP_SCOPE); } catch (e) { return this.out({ error: e && e.kind === "revoked" ? "bad_key" : "eve_unreachable" }, e && e.kind === "revoked" ? 400 : 503); }
      delete k.rot; this.wk[id] = k; await this.wkSave(); S.off = S.off.filter((x) => x !== id); if (!S.told.includes(id)) S.told.push(id);
      const o = this.sendOrder(id, now); if (o && o.st !== "set") o.st = "wait"; await this.sendReach(id, now);
    } else if (op === "keydel") await this.sendDropKey(id);
    else if (op === "go") { /* the FC: [[pilot, system], ...]; system 0 takes an order back */
      if (!lead) return this.out({ error: "not_found" }, 404);
      const may = new Set(this.sendListed(now).map((p) => p.id)), L = (Array.isArray(body.list) ? body.list : []).slice(0, SEND_MAX).filter((x) => Array.isArray(x) && okInt(x[0], 1, 2147483647) && may.has(+x[0]) && (+x[1] === 0 || okSys(x[1]))); if (!L.length) return this.out({ error: "nobody" }, 400);
      for (const [p, sys] of L) { if (+sys === 0) delete S.o[p]; else S.o[p] = { sys: +sys, by: who.name, at: now, st: S.off.includes(+p) ? "off" : "wait" }; }
      for (const k of Object.keys(S.o)) if (now - S.o[k].at >= SEND_MS) delete S.o[k];
      const n = L.filter((x) => +x[1]).length; this.audit(who, n ? "sent " + n + " pilot" + (n === 1 ? "" : "s") + " out" : "took back " + L.length + " order" + (L.length === 1 ? "" : "s")); await this.save(); await this.sendSave(); /* never the systems */
      await this.sendRun(L.filter((x) => +x[1] && !S.off.includes(+x[0])).map((x) => +x[0]), now);
      return this.out({ ok: true, now, pilots: this.sendListed(now) });
    } else return this.out({ error: "bad_op" }, 400);
    await this.sendSave();
    return this.out({ ok: true, send: this.sendMine(id, now) });
  }
};
