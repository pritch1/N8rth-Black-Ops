/* What the page can ask for. */
import { TRACK_CORP, trackAlliance } from "./feed.js";
import { LIST_GUESS, LIST_ROWS_DAY, busy, busyList, listRows, priv, refused, spent } from "./lock.js";
import { VERSION, cors, fault, reply, safeInt, useSite } from "./site.js";
import { OURS_DAYS, stateGet, stateSet } from "./store.js";
import { story } from "./story.js";
import { voice } from "./voice.js";

/* ---------- API (each call reads at most one row, or the history rows; cached 30 s per isolate) ---------- */
export const memo = new Map(), fresh = (key, ms) => { const m = memo.get(key); return !!m && Date.now() - m.at < ms; };
export async function cached(key, ms, fn) { if (fresh(key, ms)) return memo.get(key).v; const v = await fn(); memo.delete(key); memo.set(key, { at: Date.now(), v }); if (memo.size > 60) memo.delete(memo.keys().next().value); return v; }
export function sameText(a, b) { /* constant-time for equal lengths */ a = String(a); b = String(b); let d = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return d === 0; }
export async function authorized(request, env) { const a = request.headers.get("Authorization") || ""; const t = a.toLowerCase().startsWith("bearer ") ? a.slice(7) : ""; return !!env.INTEL_REPORT_TOKEN && t.length > 0 && sameText(t, env.INTEL_REPORT_TOKEN); }
export async function reportsApi(request, env) {
  if (!await authorized(request, env)) return { error: "unauthorised" };
  if (request.method === "GET") {
    const rows = await env.DB.prepare("SELECT id,type,system_id,system_name,source,confidence,notes,created_at,expires_at FROM intel_reports WHERE expires_at>? ORDER BY created_at DESC LIMIT 100").bind(Date.now()).all();
    return { reports: (rows.results || []).map((r) => ({ id: r.id, type: r.type, systemId: r.system_id, systemName: r.system_name, source: r.source, confidence: r.confidence, notes: r.notes, createdAt: r.created_at, expiresAt: r.expires_at })) };
  }
  let b; try { b = await request.json(); } catch (_) { return { error: "invalid_report" }; }
  const types = ["camp", "gang", "fleet", "cyno", "staging", "dscan", "local"], type = types.includes(b.type) ? b.type : null, systemId = safeInt(b.systemId, 1, 99999999), confidence = ["high", "medium", "low"].includes(b.confidence) ? b.confidence : "low", expiry = safeInt(b.expiresInMinutes, 5, 1440);
  if (!type || !systemId || !String(b.systemName || "").trim() || !expiry) return { error: "invalid_report" };
  const id = crypto.randomUUID(), created = Date.now();
  await env.DB.prepare("INSERT INTO intel_reports(id,type,system_id,system_name,source,confidence,notes,created_at,expires_at,visibility) VALUES(?,?,?,?,?,?,?,?,?,'PRIVATE')").bind(id, type, systemId, String(b.systemName).slice(0, 80), String(b.source || "").slice(0, 120), confidence, String(b.notes || "").slice(0, 1000), created, created + expiry * 60000).run();
  return { report: { id, type, systemId, systemName: String(b.systemName), createdAt: created, expiresAt: created + expiry * 60000 } };
}
/* 0.17.15: the campaign. Every kill of ours still kept (90 days), added up by D1 per ship type; the page knows which class a ship is.
   rows: [age 0 = last 7 days, 1 = 8-30, 2 = older; loss; victim's ship; 1 = our corporation's; how many; ISK]. The answer is kept in the
   database and made again when it is 15 minutes old, or older the more rows it had to read: never more than about 900,000 rows a day. */
let counted = null, counting = null; /* this server copy's last answer, and the count that is running: everybody who asks meanwhile waits for that one */
export const campaignForget = () => { counted = null; };
const campaignOld = (v, corp) => !v || v.corp !== corp || !v.days || Date.now() - v.at >= Math.max(900000, (v.read || 0) * 100);
export function campaign(env) { if (!campaignOld(counted, Number(env.TRACK_CORP || TRACK_CORP))) return Promise.resolve(counted); return counting || (counting = campaignCount(env).then((v) => (counted = v)).finally(() => { counting = null; })); }
async function campaignCount(env) {
  const db = env.DB, corp = Number(env.TRACK_CORP || TRACK_CORP), now = Date.now(), sec = Math.floor(now / 1000);
  const kept = JSON.parse(await stateGet(db, "campaign") || "null");
  if (!campaignOld(kept, corp)) return kept;
  const r = await db.prepare("SELECT CASE WHEN t>=? THEN 0 WHEN t>=? THEN 1 ELSE 2 END AS age,loss,json_extract(data,'$.v[3]') AS ship," +
    "CASE WHEN loss=1 THEN json_extract(data,'$.v[1]')=? ELSE instr(data,?)>0 END AS mine,t/86400 AS day,COUNT(*) AS n,SUM(isk) AS isk,MIN(t) AS t0 FROM our_kill GROUP BY 1,2,3,4,5")
    .bind(sec - 7 * 86400, sec - 30 * 86400, corp, "," + corp + ",").all(), rows = r.results || [];
  const v = { at: now, corp, read: +(r.meta && r.meta.rows_read) || 0, from: rows.length ? Math.min(...rows.map((x) => x.t0)) : 0, rows: addUp(rows, (x) => [x.age, x.loss, x.ship || 0, x.mine ? 1 : 0]) };
  /* 0.17.17: the same by day, for a named campaign. A day whose kills are about to be thrown away (90 days) moves with its numbers to a row of its own, "campaign-old", for 400 days */
  const cut = Math.floor((sec - OURS_DAYS * 86400) / 86400), all = addUp(rows, (x) => [x.day, x.loss, x.ship || 0, x.mine ? 1 : 0]), gone = (kept && kept.corp === corp && Array.isArray(kept.days) ? kept.days : all).filter((x) => x[0] <= cut);
  v.days = all.filter((x) => x[0] > cut);
  if (gone.length) try { const old = await oldDays(db, corp), had = new Set(old.map((x) => x[0])); await stateSet(db, "campaign-old", JSON.stringify({ corp, days: [...old.filter((x) => x[0] > cut - 400), ...gone.filter((x) => !had.has(x[0]))] })); memo.delete("campaign-old"); } catch (e) { fault("campaign", e); v.days = [...gone, ...v.days]; } /* they move next time */
  try { await stateSet(db, "campaign", JSON.stringify(v)); } catch (e) { fault("campaign", e); } return v; /* no writes left today: it is still kept in memory */
}
async function oldDays(db, corp) { const o = JSON.parse(await stateGet(db, "campaign-old") || "null"); return o && o.corp === corp ? o.days : []; }
function addUp(rows, key) { /* [...key, how many, ISK] */
  const m = new Map(); for (const x of rows) { const k = key(x), id = k.join(), e = m.get(id); if (e) { e[4] += x.n; e[5] += x.isk; } else m.set(id, [...k, x.n, x.isk]); }
  for (const e of m.values()) e[5] = Math.round(e[5]); return [...m.values()];
}
/* 0.17.17: the kills behind one counter of the campaign: of these ship types, killed (loss=0) or lost (loss=1), by our corporation or the whole alliance; the newest 400.
   Each: [id, time, system, ISK, attackers, victim [pilot, corporation, alliance, ship, damage taken], pilots]. Pilots, [id, ship, damage, final blow]: ours on a kill (the 40 with the most damage), on a loss the six who did it.
   Last: [how many of ours, their damage together].
   Put together by D1 as text, so no Worker CPU goes into reading kills with 500 attackers. */
async function killList(env, db, q) {
  const now = Math.floor(Date.now() / 1000), day = 86400, ids = [...new Set(String(q.get("ships") || "").split(",").map((x) => safeInt(x, 1, 9999999)))];
  const from = safeInt(q.get("from"), 0, now + day), to = safeInt(q.get("to"), 0, now + 500 * day), loss = q.get("loss") === "1" ? 1 : 0, corp = q.get("who") !== "alli";
  if (ids.includes(null) || !ids.length || ids.length > 80 || from === null || to === null || !(to > from)) return null;
  const a = Math.max(from - from % 3600, now - now % 3600 - OURS_DAYS * day), b = Math.min(to + (3600 - to % 3600) % 3600, now - now % 3600 + 3600); ids.sort((x, y) => x - y);
  const key = ["ourskills", loss, corp ? 1 : 0, a, b, ids.join()].join(":");
  return { key, make: async (book) => { /* an answer is kept in the database for half an hour, for all copies of the server */
    const had = await stateGet(db, key), cutAt = had ? had.indexOf("|") : 0; if (had && Date.now() - Number(had.slice(0, cutAt)) < 1800000) return had.slice(cutAt + 1);
    const no = (s) => Object.assign(new Error("busy"), { busy: s }), mine = book(); if (!mine) throw no(60);
    if (await listRows(db, LIST_GUESS) > LIST_ROWS_DAY) { mine[1] = 0; await listRows(db, -LIST_GUESS); throw no(3600); } /* no writes left today: this fails, and nothing is read */
    const own = Number(env.TRACK_CORP || TRACK_CORP), side = corp ? own : (await trackAlliance(db)) || 0, ours = "json_extract(value,'$[" + (corp ? 1 : 2) + "]')=" + side;
    const pil = "json_array(json_extract(value,'$[0]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]')) AS p FROM json_each(our_kill.data,'$.a')";
    const r0 = await db.prepare("SELECT id,t,sys,isk,json_extract(data,'$.n') AS n,json_extract(data,'$.v') AS v,(SELECT json_group_array(json(p)) FROM (SELECT " + pil +
      (loss ? " ORDER BY json_extract(value,'$[5]') DESC,json_extract(value,'$[4]') DESC LIMIT 6" : " WHERE " + ours + " ORDER BY json_extract(value,'$[4]') DESC LIMIT 40") + ")) AS a," +
      (loss ? "json_array(0,0)" : "(SELECT json_array(COUNT(*),COALESCE(SUM(json_extract(value,'$[4]')),0)) FROM json_each(our_kill.data,'$.a') WHERE " + ours + ")") + " AS o" +
      " FROM our_kill WHERE t>=? AND t<? AND loss=? AND json_extract(data,'$.v[3]') IN (" + ids.join() + ")" + (corp ? loss ? " AND json_extract(data,'$.v[1]')=" + own : " AND instr(data,'," + own + ",')>0" : "") + " ORDER BY t DESC LIMIT 400").bind(a, b, loss).all(), rows = r0.results || [];
    const text = '{"from":' + a + ',"to":' + b + ',"kills":[' + rows.map((r) => "[" + [r.id, r.t, r.sys, Math.round(r.isk), r.n || 0, r.v, r.a, r.o].join() + "]").join() + "]}";
    mine[1] = +(r0.meta && r0.meta.rows_read) || rows.length; try { await listRows(db, mine[1] - LIST_GUESS); await stateSet(db, key, Date.now() + "|" + text); } catch (e) { fault("lists", e); } return text; /* no writes left today: this copy still remembers it */
  } };
}
export async function route(request, env) { /* 0.17.6: the corporation lock in front of everything but the open paths */
  useSite(env);
  const path = new URL(request.url).pathname;
  if (request.method === "OPTIONS" || path === "/api/v1/health" || path === "/api/v1/reports" || path === "/api/v1/ours/full" || path === "/api/v1/story" || path.startsWith("/api/v1/voice/")) return route0(request, env);
  const no = await refused(request, env, path === "/api/v1/ours" || path === "/api/v1/ours/classes" || path === "/api/v1/ours/kills" ? "fights" : "intel");
  return no ? reply(request, { error: no[1] }, no[0]) : priv(await route0(request, env));
}
export async function route0(request, env) {
  const path = new URL(request.url).pathname, db = env.DB;
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(request) });
  if (path === "/api/v1/health") return reply(request, { ok: true, version: VERSION, service: "nbo-intelligence", now: Date.now() });
  if (path === "/api/v1/reports") { const r = await reportsApi(request, env); return reply(request, r, r.error === "unauthorised" ? 401 : r.error ? 400 : 200); }
  if (path.startsWith("/api/v1/voice/")) return voice(request, env, path);
  if (path === "/api/v1/story") return story(request, env); /* 0.17.19: reading is open like the report; sending context asks for the login itself */
  if (request.method !== "GET") return reply(request, { error: "method_not_allowed" }, 405);
  if (path === "/api/v1/summary") return reply(request, await cached("summary", 30000, async () => JSON.parse(await stateGet(db, "summary_cache") || '{"ok":true,"version":"' + VERSION + '","pending":"first build after start-up","killmails":[]}')), 200, 30);
  if (path === "/api/v1/intelligence") return reply(request, await cached("intel", 30000, async () => JSON.parse(await stateGet(db, "intel_cache") || '{"generatedAt":null,"camps":[],"fights":[],"gangs":[]}')), 200, 30);
  if (path === "/api/v1/esi") return reply(request, await cached("esi", 60000, async () => {
    const raw = await stateGet(db, "esi_current_snapshot"); if (!raw) return { sampledAt: null, kills: [], jumps: [], sov: [] };
    const s = JSON.parse(raw);
    return { sampledAt: s.sampledAt, kills: s.kills.map((r) => ({ system_id: r[0], npc_kills: r[1], ship_kills: r[2], pod_kills: r[3] })), jumps: s.jumps.map((r) => ({ system_id: r[0], ship_jumps: r[1] })), sov: s.sov.filter((r) => r[1]).map((r) => ({ system_id: r[0], alliance_id: r[1] })) };
  }), 200, 60);
  if (path === "/api/v1/history") return reply(request, await cached("history", 300000, async () => {
    const rows = (await db.prepare("SELECT value FROM collector_state WHERE key>='esi_history:' AND key<'esi_history;' ORDER BY key DESC LIMIT 168").all()).results || [];
    return { history: rows.map((r) => { const s = JSON.parse(r.value); return { hour: new Date(s.sampledAt).toISOString().slice(0, 13), recordedAt: s.sampledAt, kills: s.kills, jumps: s.jumps }; }).reverse() };
  }), 200, 300);
  if (path === "/api/v1/ours") { /* 0.17.1: our kills of the last N days (1-14): [id, timeSec, system, isk, loss, corps] for "Our fights".
       0.17.17: the ship lost comes last. 0.17.3: corps = our corporations on that killmail (the victim's corp on a loss, plus the corps of our attackers), so the page
       can show one corporation's fights. Worked out by D1 (json_each), so no Worker CPU is spent reading the kills. */
    const days = safeInt(new URL(request.url).searchParams.get("days"), 1, 14) || 3, since = Math.floor(Date.now() / 1000) - days * 86400;
    return reply(request, await cached("ours:" + days, 300000, async () => {
      const ally = await trackAlliance(db);
      const rows = (await db.prepare("SELECT id,t,sys,isk,loss,json_extract(data,'$.v[3]') AS ship,CASE WHEN loss=1 THEN json_extract(data,'$.v[1]') END AS vc," +
        "(SELECT group_concat(c) FROM (SELECT DISTINCT json_extract(value,'$[1]') AS c FROM json_each(our_kill.data,'$.a') WHERE json_extract(value,'$[2]')=?)) AS ac " +
        "FROM our_kill WHERE t>=? ORDER BY t").bind(ally || 0, since).all()).results || [];
      const corps = (r) => [...new Set([r.vc, ...String(r.ac || "").split(",")].map(Number).filter((x) => x > 0))];
      return { days, alliance: ally, kills: rows.map((r) => [r.id, r.t, r.sys, r.isk, r.loss, corps(r), r.ship || 0]) };
    }), 200, 300);
  }
  if (path === "/api/v1/ours/classes") {
    const { read, days, ...v } = await cached("campaign", 60000, () => campaign(env)), q = new URL(request.url).searchParams;
    if (!q.has("from")) return reply(request, v, 200, 60);
    const from = safeInt(q.get("from"), 1, 99999), to = safeInt(q.get("to"), 1, 99999); if (from === null || to === null || to < from) return reply(request, { error: "bad_days" }, 400); /* 0.17.17: whole days (EVE time), counted from 1970 */
    const old = from <= Math.floor(Date.now() / 86400000) - OURS_DAYS ? await cached("campaign-old", 600000, () => oldDays(db, v.corp)) : [], had = new Set(old.map((x) => x[0])), l = [...old, ...(days || []).filter((x) => !had.has(x[0]))]; /* another copy may have moved a day that this one still holds */ return reply(request, { at: v.at, corp: v.corp, first: l.length ? Math.min(...l.map((x) => x[0])) : 0, rows: addUp(l.filter((x) => x[0] >= from && x[0] <= to).map((x) => ({ loss: x[1], ship: x[2], mine: x[3], n: x[4], isk: x[5] })), (x) => [0, x.loss, x.ship, x.mine]) }, 200, 60);
  }
  if (path === "/api/v1/ours/kills") {
    const l = await killList(env, db, new URL(request.url).searchParams); if (!l) return reply(request, { error: "bad_list" }, 400);
    const kl = [...memo.keys()].filter((k) => k.startsWith("ourskills:")); if (kl.length > 15 && !fresh(l.key, 300000)) memo.delete(kl[0]); /* they are large */
    let text; try { text = await cached(l.key, 300000, () => l.make(() => busyList(request))); } catch (e) { if (!e.busy) throw e; return reply(request, { error: "busy", retry: e.busy }, 429); }
    return new Response(text, { status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=300", ...cors(request) } });
  }
  if (path === "/api/v1/ours/full") { /* 0.17.1: full kills (all attackers) between from and to (seconds; at most 12 h, last 90 days) */
    const q = new URL(request.url).searchParams, now = Math.floor(Date.now() / 1000);
    let from = safeInt(q.get("from"), 0, now + 3600), to = safeInt(q.get("to"), 0, now + 3600);
    if (from === null || to === null || !(to > from) || to - from > 12 * 3600 || from < now - OURS_DAYS * 86400) return reply(request, { error: "bad_window", max: "12 hours, last 90 days" }, 400);
    from -= from % 60; to += (60 - to % 60) % 60;
    const k = "oursfull:" + from + ":" + to;
    if (!fresh(k, 300000) && busy(request)) return reply(request, { error: "busy", retry: 60 }, 429);
    const body = await cached(k, 300000, async () => {
      const rows = spent(await db.prepare("SELECT data FROM our_kill WHERE t>=? AND t<=? ORDER BY t LIMIT 2000").bind(from, to).all());
      return '{"from":' + from + ',"to":' + to + ',"alliance":' + (await trackAlliance(db)) + ',"kills":[' + rows.map((r) => r.data).join(",") + "]}"; /* no JSON.parse: cheap on CPU */
    });
    return new Response(body, { status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=300", ...cors(request) } });
  }
  if (path === "/api/v1/kills") { /* 0.17.0 (M17 after-action): public kills in a window of up to 6 h within the 7-day store.
       Windows are rounded to 10 minutes and cached 2 min; at most 30 uncached windows per 10 minutes per server copy (D1 reads). */
    const q = new URL(request.url).searchParams, nowMin = Math.floor(Date.now() / 60000);
    let to = Math.min(+q.get("to") || nowMin + 1, nowMin + 1), from = +q.get("from") || to - 60; /* 0.17.2: "to" is exclusive, so +1 keeps the current minute */
    to = Math.ceil(to / 10) * 10; from = Math.floor(from / 10) * 10;
    if (!(to > from) || to - from > 360 || from < nowMin - 7 * 1440) return reply(request, { error: "bad_window", max: "6 hours, last 7 days" }, 400);
    const k = "kills:" + from + ":" + to;
    if (!fresh(k, 120000) && busy(request)) return reply(request, { error: "busy", retry: 60 }, 429);
    return reply(request, await cached(k, 120000, async () => {
      const rows = spent(await db.prepare("SELECT data FROM kill_min WHERE minute>=? AND minute<? ORDER BY minute").bind(from, to).all());
      const kills = []; for (const r of rows) { try { for (const x of JSON.parse(r.data)) if (kills.length < 3000) kills.push(x); } catch (_) { /* skip */ } }
      return { from, to, kills, format: "[id, timeSec, system, victimChar, victimShip, iskMillions, attackerCount, [attacker chars], [sides], primaryOrg, victimCorp, victimAlliance, [attacker ship types], [attacker corps]]" };
    }), 200, 120);
  }
  return reply(request, { error: "not_found" }, 404);
}
