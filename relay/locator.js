/* The "__locator" store: targets, sightings, locator characters, alerts. Holders of the role only; everyone else gets a plain 404. */
import { csv, mayEnter } from "../server/access.js";
import { CORP_MS } from "../server/eve.js";
import { HOOK_RE, alertText } from "./discord.js";
import { fkOpen, fkSeal, jwtScopes } from "./keys.js";
import { charInfo, signedIn, verifyToken } from "./login.js";
import { esiNames } from "./names.js";
import { DAY_MS, ESI, UA, bodyOf, nothing, okInt, okSys, passOn, plain, tooBig } from "./site.js";

export const LOC_ROOM = "__locator", LOC_SCOPE = "esi-characters.read_notifications.v1", LOC_EVERY_MS = 600000, LOC_KEEP_MS = 90 * 86400000, LOC_TARGETS = 100, LOC_KEYS = 40, LOC_KEYS_EACH = 5, LOC_HIST = 300; /* 0.17.20 */
export const LOC_FRESH_MS = 3600000, LOC_SAME_MS = 30 * 60000, LOC_ALERTS = 20, LOC_POSTS = 30, LOC_BACK = 200, LOC_BACK_RUN = 25, LOC_GANG = 60, LOC_HAND_MS = 600000; /* 0.17.21: newest sightings only; the same ship in the same system again within 30 min is no new alert; Discord posts an hour; old killmails read per target / per run (free plan: 50 requests a run); biggest gang that counts as company */
export const PODS = [670, 33328]; /* a capsule says where a pilot is, not what they fly */
/* ---------- 0.17.20: locator (holders of the role only) ---------- */
export async function locator(request, env, fetcher) { /* GET: targets and my locator characters; GET ?h=<id>: one target's sightings; POST { op, ... } */
  if (request.method !== "GET" && request.method !== "POST") return nothing(request);
  const { who, stop } = await signedIn(request, env, fetcher); if (stop) return stop;
  const body = await bodyOf(request, 10000); if (body === null) return tooBig(request);
  let alt = null; if (body) { try { const b = JSON.parse(body); if (b.op === "key" && jwtScopes(b.at).includes(LOC_SCOPE)) alt = await verifyToken(b.at, env, fetcher); } catch (_) { alt = null; } } /* the second login: proves the same person holds both */
  const r = await env.ROOMS.get(env.ROOMS.idFromName(LOC_ROOM)).fetch(new Request("https://room/loc" + new URL(request.url).search, { method: request.method, headers: { "Content-Type": "application/json", "X-NBO-Who": JSON.stringify(who), "X-NBO-Alt": alt ? JSON.stringify({ id: alt.id, name: alt.name }) : "" }, body: request.method === "POST" ? body : undefined }));
  return passOn(request, r);
}
/* EVE's locate result is YAML: characterID and a targetLocation block whose keys are numbers (3 region, 4 constellation, 5 system, 15 station).
   Read loosely (quoted or bare keys, block or one-line form). null = it does not look like that. */
export function readLocate(text) {
  const t = String(text || ""), c = /(?:^|\n)\s*characterID:\s*(\d+)/.exec(t), m = /(?:^|\n)targetLocation:([^\n]*(?:\n[ \t]+[^\n]*)*)/.exec(t);
  const num = (k) => { const x = m && new RegExp("(?:^|[\\s{,])['\"]?" + k + "['\"]?:\\s*(\\d+)").exec(m[1]); return x ? +x[1] : 0; };
  return c && okSys(num(5)) ? { id: +c[1], sys: num(5), st: num(15) > 0 } : null;
}

export const LocatorStore = (Base) => class extends Base {
  /* ---------- 0.17.20: the "__locator" store ---------- */
  async locLoad() { if (!this.loc) { this.loc = (await this.state.storage.get("loc")) || { t: {} }; this.lk = (await this.state.storage.get("lk")) || {}; } }
  async locSave() { await this.state.storage.put("loc", this.loc); }
  async lkSave() { await this.state.storage.put("lk", this.lk); }
  async locSeen(id, x, now) { /* one sighting { t (ms), sys, how: locate | kill | loss | hand (0.17.36: a pilot saw them, by = who), ship, st, mates } of a listed target. true = something new */
    const T = this.loc.t[id]; if (!T || !okSys(x.sys) || !(x.t > now - LOC_KEEP_MS && x.t < now + 600000)) return false;
    const h = ((await this.state.storage.get("h:" + id)) || []).filter((e) => e[0] > now - LOC_KEEP_MS && !(x.how === "hand" && e[2] === "hand" && e[5] === x.by && e[0] > x.t - LOC_HAND_MS)); /* the same pilot again at once: the first one was a slip */
    if (h.some((e) => e[0] === x.t && e[1] === x.sys)) return false;
    const ship = okInt(x.ship, 1, 2147483647) && !PODS.includes(+x.ship) ? +x.ship : 0;
    h.push([x.t, +x.sys, x.how, ship, x.st ? 1 : 0, ...(x.by ? [x.by] : [])]); h.sort((a, b) => b[0] - a[0]); h.length = Math.min(h.length, LOC_HIST);
    await this.state.storage.put("h:" + id, h);
    if (Array.isArray(x.mates) && x.mates.length) { /* 0.17.21: who was on that kill with them */
      const m = ((await this.state.storage.get("m:" + id)) || []).filter((e) => e[0] > now - LOC_KEEP_MS); m.push([x.t, [...new Set(x.mates.map(Number))].filter((c) => okInt(c, 1, 2147483647) && c !== +id).slice(0, LOC_GANG)]);
      m.sort((a, b) => b[0] - a[0]); m.length = Math.min(m.length, LOC_HIST); await this.state.storage.put("m:" + id, m);
    }
    if (x.t > (T.at || 0)) { T.at = x.t; T.sys = +x.sys; T.how = x.how; T.st = x.st ? 1 : 0; if (x.by) T.seenBy = x.by; else delete T.seenBy; }
    if (ship && x.t > (T.shipAt || 0)) { T.ship = ship; T.shipAt = x.t; T.shipHow = x.how; }
    if (ship && ship === T.want) { if (x.how === "loss" && x.t > (T.dead || 0) && x.t >= T.shipAt - (T.shipHow === "hand" ? LOC_FRESH_MS : 0)) T.dead = x.t; else if (x.how !== "loss" && T.dead && x.t > T.dead) T.dead = 0; } /* seen in a new one: hunt on */
    return true;
  }
  async locFind(b) { /* { id } or { name } -> { id, name } at EVE; null = no such pilot */
    const post = async (p, d) => { const r = await fetch(ESI + p, { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": UA }, body: JSON.stringify(d) }); if (r.status === 404) return null; if (!r.ok) throw new Error("esi " + r.status); return r.json(); };
    if (okInt(b.id, 1, 2147483647)) { const j = await post("/universe/names/", [+b.id]), x = (j || []).find((e) => +e.id === +b.id && e.category === "character"); return x ? { id: +x.id, name: plain(x.name, 40) } : null; }
    const name = plain(b.name, 40); if (name.length < 3) return null;
    const j = await post("/universe/ids/", [name]), x = ((j && j.characters) || [])[0]; return x ? { id: +x.id, name: plain(x.name, 40) } : null;
  }
  async locKill(id, kid, hash, now) { /* one public killmail, read at EVE. Returns its time, or 0 when it is not about them */
    const q = await fetch(ESI + "/killmails/" + kid + "/" + hash + "/", { headers: { Accept: "application/json", "User-Agent": UA }, signal: AbortSignal.timeout(6000) }); if (!q.ok) throw new Error("esi " + q.status);
    const k = await q.json(), v = k.victim || {}, A = k.attackers || [], a = A.find((y) => +y.character_id === +id), lost = +v.character_id === +id, t = Date.parse(k.killmail_time);
    if (lost || a) await this.locSeen(id, { t, sys: +k.solar_system_id, how: lost ? "loss" : "kill", ship: +(lost ? v : a).ship_type_id || 0, mates: !lost && A.length <= LOC_GANG ? A.map((y) => y.character_id) : [] }, now);
    return t || 0;
  }
  async locPast(id, now) { /* a new target: the newest public killmails at once, so there is something to show; the older ones are read bit by bit (locBack). true = the list was read */
    let L; try { const r = await fetch("https://zkillboard.com/api/characterID/" + id + "/", { headers: { Accept: "application/json", "User-Agent": UA }, signal: AbortSignal.timeout(6000) }); if (!r.ok) return false; L = await r.json(); } catch (_) { return false; }
    const q = (Array.isArray(L) ? L : []).slice(0, LOC_BACK).map((z) => [+z.killmail_id, String((z.zkb || {}).hash || "")]).filter(([k, h]) => okInt(k, 1, 1e13) && /^[0-9a-f]{40}$/i.test(h));
    for (const [k, h] of q.splice(0, 5)) { try { await this.locKill(id, k, h, now); } catch (_) { /* the live feed fills it in */ } }
    if (q.length) await this.state.storage.put("q:" + id, q); else await this.state.storage.delete("q:" + id);
    this.loc.t[id].back = q.length; return true;
  }
  async locBack(now, room) { /* 0.17.21: older killmails, a few per run, until 90 days back; then "back" is 0 */
    for (const T of Object.values(this.loc.t)) {
      if (room <= 0) return;
      if (T.back === undefined) { room -= 6; if (!(await this.locPast(T.id, now))) { T.back = -1; T.retry = now + LOC_FRESH_MS; } else delete T.retry; continue; }
      if (!T.back) continue;
      let q = (await this.state.storage.get("q:" + T.id)) || [], bad = 0;
      while (q.length && room > 0 && bad < 3) {
        room--; try { const t = await this.locKill(T.id, q[0][0], q[0][1], now); q.shift(); if (t && t < now - LOC_KEEP_MS) q = []; } catch (_) { bad++; q.push(q.shift()); }
      }
      if (bad >= 3) { T.miss = (T.miss || 0) + 1; if (T.miss >= 5) q = []; } else delete T.miss; /* EVE keeps failing: enough, the live feed goes on */
      T.back = q.length; if (q.length) await this.state.storage.put("q:" + T.id, q); else await this.state.storage.delete("q:" + T.id);
    }
  }
  async locHabits(id, h, now) { /* usual hours (distinct hours with a kill or loss), home systems (distinct days seen there), company */
    const hours = new Array(24).fill(0), slots = new Set(), days = new Map(), n = new Map(); let kills = 0;
    for (const [t, sys, how] of h) {
      const day = Math.floor(t / DAY_MS); if (!days.has(sys)) days.set(sys, new Set()); days.get(sys).add(day);
      if (how === "locate" || how === "hand") continue; kills++; const s = Math.floor(t / 3600000); if (!slots.has(s)) { slots.add(s); hours[s % 24]++; }
    }
    const M = ((await this.state.storage.get("m:" + id)) || []).filter((e) => e[0] > now - LOC_KEEP_MS); for (const [, ids] of M) for (const c of ids) n.set(c, (n.get(c) || 0) + 1);
    const top = [...n].filter((e) => e[1] > 1).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 6), nm = await this.locNames(top.map((e) => e[0]));
    return { hours, homes: [...days].map(([s, d]) => [s, d.size]).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 4), mates: top.map(([c, k]) => [c, nm(c), k]), gangs: M.length, kills, from: h.length ? h[h.length - 1][0] : 0 };
  }
  async locNames(ids) { let f = null; if (ids.length) { try { f = await esiNames(ids, fetch); } catch (_) { f = null; } } return (id) => ((f && f(id)) || {}).name || "#" + id; }
  /* ---------- 0.17.21: alerts ---------- */
  locAlert(T, x, now) { /* a fresh killmail with the target in the ship we want */
    const L = this.loc.al = this.loc.al || [];
    if (x.t < now - LOC_FRESH_MS || L.some((a) => a.id === T.id && a.sys === x.sys && a.ship === x.ship && Math.abs(x.t - a.at) < LOC_SAME_MS)) return null;
    const a = { n: this.loc.aln = (this.loc.aln || 0) + 1, id: T.id, name: T.name, sys: x.sys, ship: x.ship, at: x.t, kid: x.kid || 0 };
    L.unshift(a); L.length = Math.min(L.length, LOC_ALERTS); return a;
  }
  async locPost(list, now) { /* Discord: one message per alert. Never holds up the list: a failure is only noted for the owner */
    const H = this.loc.hook; if (!H) return { sent: false, why: "no_webhook" };
    let out = { sent: false, why: "nothing" };
    for (const a of list) {
      this.posts = this.posts.filter((t) => now - t < 3600000);
      if (this.posts.length >= LOC_POSTS) { out = { sent: false, why: "hourly_limit" }; break; }
      let text = "Test: alerts for the wanted ship arrive here.";
      if (!a.test) {
        const nm = await this.locNames([a.sys, a.ship]), m = Math.max(0, Math.round((now - a.at) / 60000));
        text = "**" + alertText(a.name).replace(/[*_`~|>\\]/g, "") + "** is on a kill in a **" + alertText(nm(a.ship)) + "**, " + alertText(nm(a.sys)) + ", " + m + " min ago." + (a.kid ? " <https://zkillboard.com/kill/" + a.kid + "/>" : "");
      }
      this.posts.push(now);
      try {
        const r = await fetch(await fkOpen(this.env, "locator-hook", H), { method: "POST", signal: AbortSignal.timeout(6000), headers: { "Content-Type": "application/json", "User-Agent": UA }, body: JSON.stringify({ username: "NØRTH-BLACK-OPS", content: (H.role ? "<@&" + H.role + "> " : "") + text, allowed_mentions: { parse: [], roles: H.role ? [H.role] : [] } }) });
        out = r.ok ? { sent: true, why: "" } : { sent: false, why: r.status === 404 || r.status === 401 ? "webhook_refused" : "discord_" + r.status };
      } catch (_) { out = { sent: false, why: "discord_unreachable" }; }
    }
    H.at = now; H.why = out.why; return out;
  }
  async locKeysCheck(now) { /* keys whose main lost the role or left the corporation go. Roles unreadable or EVE down: nothing is deleted, asked again next time */
    const ok = await this.syncRoles(now); let ch = false;
    for (const [sid, k] of Object.entries(this.lk)) {
      let out = ok && !this.may({ id: k.main }, "locator");
      if (!out && now - (k.corpAt || 0) > CORP_MS) { try { out = !mayEnter(await charInfo(k.main, fetch), this.env); k.corpAt = now; ch = true; } catch (_) { /* next time */ } }
      if (out) { delete this.lk[sid]; (this.fkTok || new Map()).delete(+sid); ch = true; }
    }
    if (ch) await this.lkSave();
  }
  async locAlarm(now) { /* every 10 minutes while there is a key (EVE renews this list no faster) */
    await this.locLoad(); for (const T of Object.values(this.loc.t)) if (T.back < 0 && now >= (T.retry || 0)) delete T.back; /* zKillboard did not answer last time: once more */
    const busy = Object.values(this.loc.t).some((T) => T.back > 0 || T.back === undefined);
    if (busy && now < (this.loc.keysAt || 0) - 5000) { await this.locBack(now, LOC_BACK_RUN); await this.locSave(); return this.locWake(now); } /* 0.17.21: a run in between, for old killmails only */
    this.loc.keysAt = now + LOC_EVERY_MS; await this.locKeysCheck(now);
    for (const sid of Object.keys(this.lk).sort((a, b) => (this.lk[a].ok || 0) - (this.lk[b].ok || 0))) { /* longest unread first */
      const id = +sid, k = this.lk[sid]; if (!k || k.gone) continue;
      try {
        const tok = await this.fkAccess(id, k, LOC_SCOPE); delete k.rot;
        const r = await fetch(ESI + "/characters/" + id + "/notifications/", { headers: { Accept: "application/json", "User-Agent": UA, Authorization: "Bearer " + tok } });
        if (!r.ok) throw new Error("EVE answered " + r.status);
        const L = await r.json(); let last = k.last || 0, odd = 0;
        for (const n of Array.isArray(L) ? L : []) {
          const nid = +n.notification_id || 0; if (nid > last) last = nid;
          if (n.type !== "LocateCharMsg") continue;
          const x = readLocate(n.text); if (!x) { odd++; continue; } /* counted, so the pilot hears that EVE's layout is not what we expect */
          if (nid > (k.last || 0) && this.loc.t[x.id]) await this.locSeen(x.id, { t: Date.parse(n.timestamp), sys: x.sys, how: "locate", ship: 0, st: x.st }, now);
        }
        k.last = last; k.odd = odd; k.ok = now; k.err = "";
      } catch (e) {
        if (this.lk[sid] !== k) continue; /* removed or replaced while EVE was asked */
        if (e && e.kind === "revoked") this.lk[sid] = { name: k.name, main: k.main, corpAt: k.corpAt, gone: true }; /* the key itself is deleted; the pilot is told to add the character again */
        else k.err = String(e && e.message || e).slice(0, 60);
      }
    }
    if (busy && !Object.keys(this.lk).length) await this.locBack(now, LOC_BACK_RUN); /* with keys to read, the old killmails wait for the next run */
    await this.locSave(); await this.lkSave(); await this.locWake(now);
  }
  async locWake(now, soon) { /* soon = a key was just added: read it at once. A minute while old killmails wait, else when the keys are due */
    if (!this.state.storage.setAlarm) return; if (soon) { this.loc.keysAt = 0; await this.locSave(); return this.state.storage.setAlarm(now + 3000); }
    const back = Object.values(this.loc.t).some((T) => T.back > 0 || T.back === undefined), keys = Object.values(this.lk).some((k) => !k.gone), due = Math.max(now + 60000, this.loc.keysAt || 0);
    if (back || keys || Object.values(this.loc.t).some((T) => T.back < 0)) await this.state.storage.setAlarm(back ? Math.min(now + 60000, due) : due);
  }
  async locatorStore(request, path) {
    const now = Date.now(); await this.locLoad(); const T = this.loc.t;
    if (path === "loc-ids") { /* our intel server, once a minute */
      if (Object.values(T).some((x) => x.back === undefined) && this.state.storage.getAlarm && !(await this.state.storage.getAlarm())) await this.locWake(now); /* 0.17.21: targets from before habits: start reading */
      return this.out({ ids: Object.keys(T).map(Number) });
    }
    if (path === "loc-hits") { /* our intel server: killmails with a listed pilot on them */
      let b = null; try { b = await request.json(); } catch (_) { b = null; } let n = 0; const al = [];
      for (const x of Array.isArray(b && b.hits) ? b.hits.slice(0, 500) : []) {
        const e = x && { t: +x.t * 1000, sys: +x.s, how: x.lost ? "loss" : "kill", ship: +x.ship || 0, kid: okInt(x.k, 1, 1e13) ? +x.k : 0, mates: x.lost || !Array.isArray(x.m) ? [] : x.m.slice(0, LOC_GANG) }; if (!e || !(await this.locSeen(+x.c, e, now))) continue;
        n++; const W = T[+x.c]; if (e.how === "kill" && W.want && e.ship === W.want) { const a = this.locAlert(W, e, now); if (a) al.push(a); }
      }
      if (n) await this.locSave(); if (al.length && this.loc.hook) { await this.locPost(al, now); await this.locSave(); }
      return this.out({ ok: true, n });
    }
    if (path === "loc-keys") { const alts = {}; for (const k of Object.values(this.lk)) (alts[k.main] = alts[k.main] || []).push(k.name); return this.out({ alts }); } /* for the owner's Users and roles */
    if (path === "loc-check") { this.siteAt = 0; await this.locKeysCheck(now); return this.out({ ok: true }); }
    let who; try { who = JSON.parse(request.headers.get("X-NBO-Who") || "null"); } catch (_) { who = null; }
    if (path !== "loc" || !who || !who.id) return this.out({ error: "not_found" }, 404);
    if (this.limited(who.id)) return this.out({ error: "slow_down" }, 429);
    if (!(await this.syncRoles(now))) return this.out({ error: "try_again" }, 503);
    if (!this.may(who, "locator")) { this.siteAt = 0; if (!(await this.syncRoles(now)) || !this.may(who, "locator")) return this.out({ error: "not_found" }, 404); } /* given a moment ago: ask N8RTH once more before saying no */
    if (request.method === "GET") {
      const h = new URL(request.url).searchParams.get("h");
      if (h !== null) {
        if (!Object.prototype.hasOwnProperty.call(T, h)) return this.out({ error: "not_found" }, 404);
        const H = ((await this.state.storage.get("h:" + +h)) || []).filter((e) => e[0] > now - LOC_KEEP_MS);
        return this.out({ ok: true, id: +h, h: H.slice(0, 50), hab: await this.locHabits(+h, H, now) });
      }
      return this.out(this.locList(who, now));
    }
    let b = {}; try { b = JSON.parse(await request.text() || "{}"); } catch (_) { b = {}; }
    const op = String(b.op || ""), id = okInt(b.id, 1, 2147483647) ? +b.id : 0, t = Object.prototype.hasOwnProperty.call(T, id) ? T[id] : null;
    if (op === "add") {
      if (Object.keys(T).length >= LOC_TARGETS) return this.out({ error: "too_many" }, 400);
      let p; try { p = await this.locFind(b); } catch (_) { return this.out({ error: "eve_unreachable" }, 503); }
      if (!p) return this.out({ error: "no_pilot" }, 400);
      if (T[p.id]) return this.out({ error: "listed" }, 400);
      T[p.id] = { id: p.id, name: p.name, by: who.name, added: now, want: 0 };
      for (const k of Object.values(this.lk)) k.last = 0; /* locates already in the characters' notifications count for the new target too */
      if (!(await this.locPast(p.id, now))) { T[p.id].back = -1; T[p.id].retry = now + 600000; } await this.locSave(); await this.lkSave(); await this.locWake(now);
    } else if (op === "key") {
      let alt = null; try { alt = JSON.parse(request.headers.get("X-NBO-Alt") || "null"); } catch (_) { alt = null; }
      const rt = String(b.rt || ""), cid = String(b.cid || "");
      if (!alt || !alt.id || rt.length < 8 || rt.length > 3000 || !csv(this.env.CLIENT_IDS).includes(cid.toLowerCase())) return this.out({ error: "bad_key" }, 400);
      const K = Object.entries(this.lk).filter(([sid]) => +sid !== alt.id);
      if (K.length >= LOC_KEYS || K.filter(([, k]) => k.main === who.id).length >= LOC_KEYS_EACH) return this.out({ error: "too_many_keys" }, 400);
      let k; try { k = { name: alt.name, main: who.id, cid, ...(await fkSeal(this.env, alt.id, rt)), set: now, corpAt: now, last: 0 }; } catch (_) { return this.out({ error: "not_set_up" }, 503); }
      (this.fkTok || new Map()).delete(alt.id);
      try { await this.fkAccess(alt.id, k, LOC_SCOPE); } catch (e) { return this.out({ error: e && e.kind === "revoked" ? "bad_key" : "eve_unreachable" }, e && e.kind === "revoked" ? 400 : 503); }
      delete k.rot; this.lk[alt.id] = k; await this.lkSave(); await this.locWake(now, true);
    } else if (op === "keydel") {
      const k = this.lk[id]; if (!k || (k.main !== who.id && !this.may(who, "owner"))) return this.out({ error: "not_found" }, 404);
      delete this.lk[id]; (this.fkTok || new Map()).delete(id); await this.lkSave();
    } else if (op === "seen" && this.may(who, "locator.alerts")) { /* alerts up to this number were closed by this pilot */
      const n = okInt(b.n, 1, this.loc.aln || 0) ? +b.n : 0; this.loc.seen = this.loc.seen || {}; if (n > (this.loc.seen[who.id] || 0)) { this.loc.seen[who.id] = n; await this.locSave(); }
    } else if (["hook", "hooktest", "hookdel"].includes(op)) { /* the owner's Discord webhook */
      if (!this.may(who, "owner")) return this.out({ error: "bad_op" }, 400);
      if (op === "hookdel") this.loc.hook = null;
      else if (op === "hook") {
        const u = String(b.url || "").trim(), role = String(b.role || "").trim(), H = this.loc.hook; if ((u || !H) && !HOOK_RE.test(u)) return this.out({ error: "bad_webhook" }, 400); if (role && !/^\d{15,21}$/.test(role)) return this.out({ error: "bad_role" }, 400);
        let box = H; if (u) { try { box = await fkSeal(this.env, "locator-hook", u); } catch (_) { return this.out({ error: "not_set_up" }, 503); } }
        this.loc.hook = { c: box.c, iv: box.iv, role, at: 0, why: "" };
      } else if (!this.loc.hook) return this.out({ error: "no_webhook" }, 400);
      else await this.locPost([{ test: true }], now);
      await this.locSave();
    } else if (!t) return this.out({ error: ["remove", "want", "ship", "place"].includes(op) ? "not_listed" : "bad_op" }, 400);
    else if (op === "remove") { delete T[id]; for (const k of ["h:", "m:", "q:"]) await this.state.storage.delete(k + id); this.loc.al = (this.loc.al || []).filter((a) => a.id !== id); await this.locSave(); }
    else if (op === "place") { /* 0.17.36: a pilot sees the target there now. What comes in later from before this moment does not move the marker back */
      if (!okSys(b.sys)) return this.out({ error: "bad_system" }, 400);
      await this.locSeen(id, { t: now, sys: +b.sys, how: "hand", ship: 0, by: who.name }, now); await this.locSave();
    } else if (op === "want" || op === "ship") {
      const ship = +b.ship === 0 && op === "want" ? 0 : okInt(b.ship, 1, 2147483647) ? +b.ship : -1; if (ship < 0) return this.out({ error: "bad_ship" }, 400);
      if (op === "want") { if (t.want !== ship) { t.want = ship; t.dead = 0; } } else { t.ship = ship; t.shipAt = now; t.shipHow = "hand"; t.shipBy = who.name; if (ship === t.want) t.dead = 0; }
      await this.locSave();
    } else return this.out({ error: "bad_op" }, 400);
    return this.out(this.locList(who, now));
  }
  locList(who, now) {
    const lead = this.may(who, "locator.alerts"), seen = (this.loc.seen || {})[who.id] || 0, H = this.loc.hook;
    return { ok: true, now, alerts: lead ? (this.loc.al || []).filter((a) => a.n > seen && a.at > now - LOC_FRESH_MS) : undefined, hook: this.may(who, "owner") ? (H ? { on: true, role: H.role || "", at: H.at || 0, why: H.why || "" } : { on: false }) : undefined, targets: Object.values(this.loc.t).map(({ retry, miss, ...T }) => T), mine: Object.entries(this.lk).filter(([, k]) => k.main === who.id).map(([sid, k]) => ({ id: +sid, name: k.name, ok: k.ok || 0, err: k.err || "", gone: !!k.gone, odd: k.odd || 0 })) }; /* never a key */
  }
};
