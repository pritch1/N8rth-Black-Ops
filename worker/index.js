/* NØRTH-BLACK-OPS intel collector (Cloudflare Worker + D1). Alpha. Unofficial fan tool. Not affiliated with CCP hf.
   Designed for the Cloudflare FREE plan: 5M D1 rows read/day, 100k rows written/day, 10 ms CPU per run.
   Budget (approx.): writes ~4.5k/day, reads ~40k/day from cron + 1 row per API call (cached 30 s per isolate).
   The old tables (killmails, archive_queue, esi_snapshots) are left untouched and are never queried.
   0.16.0 (M16): the collector counts its own D1 rows read/written per UTC day ("usage:YYYY-MM-DD", one upsert per run) and the
   summary shows them for the page's server status panel; report token compared in constant time; 500s no longer echo errors.
   0.17.1 (M17 battle reports): every kill where OUR alliance (the alliance of corporation TRACK_CORP, looked up at EVE every hour) is
   killer or victim is kept IN FULL (all attackers) for 90 days in table our_kill. /api/v1/ours lists them (for the page's "Our fights"),
   /api/v1/ours/full returns the full kills of a window (battle report + replay). Public killmail data only.
   0.17.6 (O-11): CORPORATION ONLY. Every read needs the EVE login of a pilot in MEMBER_CORPS (default TRACK_CORP), except /health,
   /api/v1/reports (its own token) and /api/v1/ours/full, which battle report links use: those stay open to anyone with the link and
   show public killmails only. 401 login = no valid login, 403 not_corp = another corporation. The login is checked here with CCP's
   keys and is never stored. The corporation is asked again every 30 minutes and for every renewed login.
   0.17.7: watches the feed for pilots the relay lists (private binding ROOMS to its class Room); see watchIds(). Nothing about them is kept here.
   0.17.8: also sends the killmail number and, for kills with at most 60 attackers, who else was on it.
   0.17.6 (O-2, S11): windows not in memory are limited per address (20 in 10 min), per server copy (30 in 10 min, 90 an hour) and by
   the rows they really read (150,000 an hour), so nobody can use up the day's database allowance. */
import { groupsOf, allows, csv } from "../server/access.js"; /* who may do what: one table for both servers */
const VERSION = "0.17.10";
const SCHEMA = "3";
const TRACK_CORP = 98335809;       /* The Northerners; "ours" = its alliance (WOMP). Override with the TRACK_CORP variable. */
const OURS_DAYS = 90, OURS_ATT = 500; /* keep our kills 90 days; at most 500 attackers stored per kill */
const USER_AGENT = "NORTH-BLACK-OPS-collector/" + VERSION + " (+https://github.com/pritch1/N8rth-Black-Ops)";
const LIVE_PAGE = "https://pritch1.github.io/N8rth-Black-Ops/"; let siteOrigin = new URL(LIVE_PAGE).origin; /* 0.17.9: the one page that may read; the test copy sets PAGE_URL */
function useSite(env) { siteOrigin = new URL((env && env.PAGE_URL) || LIVE_PAGE).origin; }
const KEEP_MIN = 7 * 24 * 60;      /* keep 7 days of per-minute kill batches */
const INTEL_WINDOW_MIN = 60;       /* camps / fights / gangs look at the last hour (brief: camp = last hour) */
const MAX_PACKETS = 30;            /* R2Z2 packets per cron run */
const MAX_ATT = 20;                /* attacker character ids kept per kill */

function cors(request) {
  return { "Access-Control-Allow-Origin": siteOrigin, /* 0.17.5: no localhost, the same rule as the relay (S9) */
     "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "Content-Type,Authorization", "Access-Control-Max-Age": "86400", "Vary": "Origin" };
}
function reply(request, data, status = 200, maxAge = 0) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": maxAge ? "public, max-age=" + maxAge : "no-store", ...cors(request) } });
}
const safeInt = (v, a, b) => { const n = Number(v); return Number.isInteger(n) && n >= a && n <= b ? n : null; };
async function stateGet(db, key) { const r = await db.prepare("SELECT value FROM collector_state WHERE key=?").bind(key).first(); return r ? r.value : null; }
function stateStmt(db, key, value) { return db.prepare("INSERT INTO collector_state(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at WHERE collector_state.value IS NOT excluded.value").bind(key, String(value), Date.now()); }
async function stateSet(db, key, value) { await stateStmt(db, key, value).run(); }

/* ---------- schema (run once; cheap, touches no old rows) ---------- */
async function migrate(db) {
  const was = await stateGet(db, "schema");
  if (was === SCHEMA) return false;
  const ours = [db.prepare("CREATE TABLE IF NOT EXISTS our_kill (id INTEGER PRIMARY KEY, t INTEGER NOT NULL, sys INTEGER NOT NULL, isk REAL NOT NULL, loss INTEGER NOT NULL, data TEXT NOT NULL)"),
    db.prepare("CREATE INDEX IF NOT EXISTS our_kill_t ON our_kill(t)")];
  if (was === "2") { await db.batch([...ours, stateStmt(db, "schema", SCHEMA)]); return true; } /* 0.17.1: add our_kill only (keep the R2Z2 position) */
  await db.batch([...ours,
    db.prepare("CREATE TABLE IF NOT EXISTS kill_min (minute INTEGER PRIMARY KEY, n INTEGER NOT NULL, data TEXT NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS intel_reports (id TEXT PRIMARY KEY, type TEXT, system_id INTEGER, system_name TEXT, source TEXT, confidence TEXT, notes TEXT, created_at INTEGER, expires_at INTEGER, visibility TEXT)"),
    db.prepare("DELETE FROM collector_state WHERE key IN ('r2z2_sequence','archive_next_date','archive_backoff_until')"), /* restart R2Z2 at the live edge; old archive back-fill is off */
    stateStmt(db, "schema", SCHEMA),
  ]);
  return true;
}

/* ---------- R2Z2 live feed -> one compact row per minute ---------- */
async function r2z2(url) {
  const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": USER_AGENT } });
  if (r.status === 404) return null;
  if (r.status === 429) { const e = new Error("R2Z2 429"); e.slow = true; throw e; }
  if (!r.ok) throw new Error("R2Z2 HTTP " + r.status);
  return r.json();
}
/* 0.17.1: our alliance (the alliance of TRACK_CORP), cached 10 minutes per server copy; looked up at EVE once an hour */
let trackMemo = { at: 0, v: 0 };
async function trackAlliance(db) {
  if (Date.now() - trackMemo.at < 600000) return trackMemo.v;
  const v = Number(await stateGet(db, "track_alliance") || 0); trackMemo = { at: Date.now(), v }; return v;
}
async function refreshTrack(db, env) {
  const corp = Number((env && env.TRACK_CORP) || TRACK_CORP);
  const r = await fetch("https://esi.evetech.net/latest/corporations/" + corp + "/", { headers: { Accept: "application/json", "User-Agent": USER_AGENT } });
  if (!r.ok) return null;
  const a = +(await r.json()).alliance_id || 0; await stateSet(db, "track_alliance", a); trackMemo = { at: Date.now(), v: a }; return a;
}
/* full kill for battle reports: { id, t (s), s, isk, h, v: [char, corp, alliance, ship, damage], a: [[char, corp, alliance, ship, damage, finalBlow]] } */
function fullKill(doc) {
  const k = doc && (doc.killmail || doc.esi || doc); if (!k || !k.killmail_id || !k.killmail_time || !k.solar_system_id) return null;
  const v = k.victim || {}, z = doc.zkb || k.zkb || {}, att = Array.isArray(k.attackers) ? k.attackers : [];
  return { id: +k.killmail_id, t: Math.floor(Date.parse(k.killmail_time) / 1000), s: +k.solar_system_id, isk: Math.round(+z.totalValue || 0), h: String(z.hash || doc.hash || "").slice(0, 64),
    v: [+v.character_id || 0, +v.corporation_id || 0, +v.alliance_id || 0, +v.ship_type_id || 0, +v.damage_taken || 0],
    a: att.slice(0, OURS_ATT).map((x) => [+x.character_id || 0, +x.corporation_id || 0, +x.alliance_id || 0, +x.ship_type_id || 0, +x.damage_done || 0, x.final_blow ? 1 : 0]), n: att.length };
}
/* compact kill: [id, timeSec, system, victimChar, victimShip, iskMillions, attackerCount, [attacker chars], [sides], primaryOrg,
                  victimCorp, victimAlliance, [attacker ship types], [attacker corps]]  (the last four added in 0.11.0 for the Kills window) */
function compact(doc) {
  const k = doc && (doc.killmail || doc.esi || doc); /* 0.16.4: R2Z2 now sends the killmail as "esi" (was "killmail") */
  if (!k || !k.killmail_id || !k.killmail_time || !k.solar_system_id) return null;
  const att = Array.isArray(k.attackers) ? k.attackers : [], v = k.victim || {}, z = doc.zkb || k.zkb || {};
  const chars = [], sides = new Set(), org = new Map(), ships = new Set(), corps = new Set();
  for (const a of att) {
    if (a.ship_type_id && ships.size < 10) ships.add(+a.ship_type_id);
    if (a.corporation_id && corps.size < 8) corps.add(+a.corporation_id);
    if (a.character_id && chars.length < MAX_ATT) chars.push(+a.character_id);
    const s = +(a.alliance_id || a.corporation_id || a.faction_id || 0); if (s) sides.add(s);
    const o = +(a.alliance_id || a.corporation_id || 0); if (o) org.set(o, (org.get(o) || 0) + 1);
  }
  const vs = +(v.alliance_id || v.corporation_id || 0); if (vs) sides.add(vs);
  const prim = [...org.entries()].sort((a, b) => b[1] - a[1])[0];
  return [+k.killmail_id, Math.floor(Date.parse(k.killmail_time) / 1000), +k.solar_system_id, +v.character_id || 0, +v.ship_type_id || 0,
    Math.round((+z.totalValue || 0) / 1e4) / 100, att.length, chars, [...sides].slice(0, 8), prim ? prim[0] : 0,
    +v.corporation_id || 0, +v.alliance_id || 0, [...ships], [...corps]];
}
/* 0.17.7: a private binding (env.ROOMS) to the relay's store. It says which pilots to look out for; killmails with one of them on it are sent there.
   The list is asked for each minute and never written to this database. No binding, or the relay not answering: the feed runs on without it. */
async function watchIds(env) {
  try { const r = await env.ROOMS.get(env.ROOMS.idFromName("__locator")).fetch("https://room/loc-ids"); return new Set((await r.json()).ids || []); } catch (_) { return new Set(); }
}
function watchHits(doc, ids) {
  const k = doc && (doc.killmail || doc.esi || doc); if (!ids.size || !k || !k.killmail_time) return [];
  const v = k.victim || {}, o = (x, lost) => ({ t: Math.floor(Date.parse(k.killmail_time) / 1000), s: +k.solar_system_id, c: +x.character_id, ship: +x.ship_type_id || 0, lost, k: +k.killmail_id || 0, ...(lost || !gang.length ? {} : { m: gang.filter((c) => c !== +x.character_id) }) }), A = Array.isArray(k.attackers) ? k.attackers : [], gang = A.length <= 60 ? A.map((a) => +a.character_id || 0).filter(Boolean) : [];
  return [...(ids.has(+v.character_id) ? [o(v, 1)] : []), ...A.filter((a) => ids.has(+a.character_id)).map((a) => o(a, 0))];
}
async function watchSend(env, hits) { /* two tries */
  for (let i = 0; i < 2 && hits.length; i++) { try { const r = await env.ROOMS.get(env.ROOMS.idFromName("__locator")).fetch("https://room/loc-hits", { method: "POST", body: JSON.stringify({ hits }) }); if (r.ok) return true; } catch (_) { /* once more */ } }
  return !hits.length;
}
async function collect(db, minute, env) {
  let seq = Number(await stateGet(db, "r2z2_sequence"));
  if (!seq) {
    const p = await r2z2("https://r2z2.zkillboard.com/ephemeral/sequence.json");
    if (!p || !Number.isSafeInteger(+p.sequence)) throw new Error("R2Z2 sequence pointer unavailable");
    seq = +p.sequence - 5;
  }
  const kills = [], ours = [], hits = [], ally = await trackAlliance(db), ids = env && env.ROOMS ? await watchIds(env) : new Set();
  let read = 0;
  for (let i = 0; i < MAX_PACKETS; i++) {
    const doc = await r2z2("https://r2z2.zkillboard.com/ephemeral/" + (seq + 1) + ".json");
    if (!doc) break;
    seq++; read++;
    const c = compact(doc); if (c) kills.push(c);
    hits.push(...watchHits(doc, ids));
    if (c && ally) { const f = fullKill(doc); if (f && (f.v[2] === ally || f.a.some((x) => x[2] === ally))) ours.push(f); } /* 0.17.1 */
  }
  const stmts = [stateStmt(db, "r2z2_sequence", seq)];
  for (const f of ours) stmts.push(db.prepare("INSERT OR IGNORE INTO our_kill(id,t,sys,isk,loss,data) VALUES(?,?,?,?,?,?)").bind(f.id, f.t, f.s, f.isk, f.v[2] === ally ? 1 : 0, JSON.stringify(f)));
  if (kills.length) stmts.push(db.prepare("INSERT INTO kill_min(minute,n,data) VALUES(?,?,?) ON CONFLICT(minute) DO UPDATE SET n=excluded.n,data=excluded.data").bind(minute, kills.length, JSON.stringify(kills)));
  if (minute % 15 === 0) stmts.push(stateStmt(db, "r2z2_status", JSON.stringify({ at: Date.now(), read, stored: kills.length, sequence: seq })));
  await db.batch(stmts);
  if (hits.length) await watchSend(env, hits);
  return { read, stored: kills.length, ours: ours.length, sequence: seq };
}

/* ---------- intel: built every 5 minutes from the last hour, cached as one row ---------- */
function buildIntel(rows, now) {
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
async function refreshIntel(db, minute) {
  const now = Date.now();
  const rows = (await db.prepare("SELECT data FROM kill_min WHERE minute>=? ORDER BY minute").bind(minute - INTEL_WINDOW_MIN).all()).results || [];
  const { intel, recent } = buildIntel(rows, now);
  const status = await stateGet(db, "r2z2_status"), esiAt = await stateGet(db, "esi_last_sample"), lastErr = await stateGet(db, "last_error"), use = await stateGet(db, usageKey(now));
  const summary = { ok: true, version: VERSION, generatedAt: now, killsLastHour: intel.killsAnalysed, collector: { r2z2: status ? JSON.parse(status) : null, esiSampledAt: esiAt ? +esiAt : null, lastError: lastErr || null,
    usageToday: use ? { day: new Date(now).toISOString().slice(0, 10), ...JSON.parse(use), freeReads: 5000000, freeWrites: 100000 } : null }, killmails: recent };
  await db.batch([stateStmt(db, "intel_cache", JSON.stringify(intel)), stateStmt(db, "summary_cache", JSON.stringify(summary))]);
}
async function prune(db, minute) {
  await db.prepare("DELETE FROM kill_min WHERE minute<?").bind(minute - KEEP_MIN).run();
  await db.prepare("DELETE FROM our_kill WHERE t<?").bind(Math.floor(Date.now() / 1000) - OURS_DAYS * 86400).run(); /* 0.17.1 */
  await db.prepare("DELETE FROM intel_reports WHERE expires_at<?").bind(Date.now() - 86400000).run();
  await db.prepare("DELETE FROM collector_state WHERE key>='usage:' AND key<?").bind(usageKey(Date.now() - 14 * 86400000)).run(); /* keep 14 days */
}

/* ---------- hourly ESI snapshot (kills, jumps, sov) for history ---------- */
async function collectEsi(db) {
  const last = Number(await stateGet(db, "esi_last_sample") || 0);
  if (last && Date.now() - last < 55 * 60000) return { skipped: true };
  const h = { Accept: "application/json", "User-Agent": USER_AGENT, "X-Compatibility-Date": "2025-12-16" }, base = "https://esi.evetech.net/latest";
  const get = (p, need) => fetch(base + p, { headers: h }).then((r) => { if (!r.ok) { if (need) throw new Error("ESI " + p + " HTTP " + r.status); return null; } return r.json(); });
  const [kills, jumps, sov, status] = await Promise.all([get("/universe/system_kills/", true), get("/universe/system_jumps/", true), get("/sovereignty/map/", false), get("/status/", false)]);
  const at = Date.now();
  const k = kills.map((x) => [+x.system_id, +x.npc_kills || 0, +x.ship_kills || 0, +x.pod_kills || 0]), j = jumps.map((x) => [+x.system_id, +x.ship_jumps || 0]), s = (sov || []).map((x) => [+x.system_id, +x.alliance_id || null]);
  const hour = new Date(at).toISOString().slice(0, 13);
  const top = { sampledAt: at, kills: [...k].sort((a, b) => (b[1] + b[2] + b[3]) - (a[1] + a[2] + a[3])).slice(0, 150), jumps: [...j].sort((a, b) => b[1] - a[1]).slice(0, 150) }; /* small: served by /api/v1/history */
  const stmts = [stateStmt(db, "esi_current_snapshot", JSON.stringify({ sampledAt: at, kills: k, jumps: j, sov: s })), stateStmt(db, "esi_history:" + hour, JSON.stringify(top)),
    stateStmt(db, "esi_full:" + hour, JSON.stringify({ sampledAt: at, kills: k, jumps: j })), /* every system, kept for M13 PULSE; not served yet */
    stateStmt(db, "esi_last_sample", at)];
  if (status) stmts.push(stateStmt(db, "eve_server_status", JSON.stringify({ sampledAt: at, status })));
  const cut = new Date(at - 14 * 86400000).toISOString().slice(0, 13); /* keep 14 days of both */
  stmts.push(db.prepare("DELETE FROM collector_state WHERE key>='esi_history:' AND key<?").bind("esi_history:" + cut), db.prepare("DELETE FROM collector_state WHERE key>='esi_full:' AND key<?").bind("esi_full:" + cut));
  await db.batch(stmts);
  return { sampledAt: at, systems: k.length };
}

/* ---------- 0.17.6: the corporation lock (same rules as relay/index.js 0.17.18) ---------- */
const CLIENT_IDS = "b4d97134ac434742ae9beb799a91fdcf"; /* the tool's EVE app (public); override with the CLIENT_IDS variable */
const JWKS_URL = "https://login.eveonline.com/oauth/jwks", ISSUERS = ["login.eveonline.com", "https://login.eveonline.com"];
const CORP_MS = 30 * 60000, CORP_GRACE_MS = 2 * 3600000, CORP_RETRY_MS = 15000;
const b64uBytes = (t) => { t = t.replace(/-/g, "+").replace(/_/g, "/"); while (t.length % 4) t += "="; return Uint8Array.from(atob(t), (c) => c.charCodeAt(0)); };
const b64uJson = (t) => JSON.parse(new TextDecoder().decode(b64uBytes(t)));
let jwks = null, jwksAt = 0, corpFailAt = 0;
const keyCache = new Map(), idCache = new Map(), corpCache = new Map();
async function getKey(kid) { /* an unknown key ID makes CCP's keys load again at most once a minute */
  const unknown = !!jwks && !jwks.keys.some((k) => k.kid === kid);
  if (!jwks || Date.now() - jwksAt > 3600000 || (unknown && Date.now() - jwksAt > 60000)) {
    const r = await fetch(JWKS_URL, { headers: { Accept: "application/json", "User-Agent": USER_AGENT } });
    if (!r.ok) throw new Error("jwks " + r.status);
    jwks = await r.json(); jwksAt = Date.now(); keyCache.clear();
  }
  if (keyCache.has(kid)) return keyCache.get(kid);
  const jwk = jwks.keys.find((k) => k.kid === kid && k.kty === "RSA"); if (!jwk) return null;
  const key = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  keyCache.set(kid, key); return key;
}
async function verifyLogin(token, env) { /* { id, iat } or null; throws when CCP's keys cannot be read */
  const parts = token.split("."); if (parts.length !== 3 || token.length > 4096) return null;
  const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)))].map((x) => x.toString(16).padStart(2, "0")).join("");
  const hit = idCache.get(h); if (hit && hit.exp > Date.now()) return hit.who;
  let head, body, sig; try { head = b64uJson(parts[0]); body = b64uJson(parts[1]); sig = b64uBytes(parts[2]); } catch (_) { return null; }
  if (!head || !body || head.alg !== "RS256" || !head.kid) return null;
  const key = await getKey(head.kid);
  if (!key || !(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig, new TextEncoder().encode(parts[0] + "." + parts[1])))) return null;
  const aud = [].concat(body.aud || []);
  if (!ISSUERS.includes(body.iss) || !aud.includes("EVE Online") || !(+body.exp > Date.now() / 1000 - 30) || !aud.some((a) => csv(env.CLIENT_IDS || CLIENT_IDS).includes(a))) return null;
  const m = /^CHARACTER:EVE:(\d+)$/.exec(String(body.sub || "")); if (!m) return null;
  const who = { id: +m[1], iat: (+body.iat || 0) * 1000 };
  idCache.set(h, { who, exp: Math.min(+body.exp * 1000, Date.now() + 600000) }); if (idCache.size > 500) idCache.delete(idCache.keys().next().value);
  return who;
}
async function whereOf(id, since) { /* { corp, alliance } from EVE */
  const c = corpCache.get(id), now = Date.now();
  if (c && now - c.at < CORP_MS && c.at >= since) return c.v;
  try {
    if (now - corpFailAt < CORP_RETRY_MS) throw new Error("esi paused");
    let v = null;
    try {
      const r = await fetch("https://esi.evetech.net/latest/characters/affiliation/", { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": USER_AGENT }, body: JSON.stringify([id]) });
      if (!r.ok) throw new Error("esi " + r.status);
      const row = (await r.json()).find((x) => +x.character_id === id); v = { corp: row ? +row.corporation_id || 0 : 0, alliance: row ? +row.alliance_id || 0 : 0 };
      if (!v.corp) throw new Error("esi: no corporation");
    } catch (e) { corpFailAt = now; throw e; }
    corpCache.delete(id); corpCache.set(id, { at: now, v }); if (corpCache.size > 2000) corpCache.delete(corpCache.keys().next().value);
    return v;
  } catch (e) { if (c && now - c.at < CORP_GRACE_MS) return c.v; throw e; }
}
async function refused(request, env, what) { /* null = this pilot may (server/access.js), else [status, error] */
  const a = request.headers.get("Authorization") || "", tok = a.toLowerCase().startsWith("bearer ") ? a.slice(7).trim() : "";
  if (!tok) return [401, "login"];
  try {
    const who = await verifyLogin(tok, env); if (!who) return [401, "login"];
    const rows = groupsOf(await whereOf(who.id, who.iat), { TRACK_CORP, ...env });
    return !rows.length ? [403, "not_corp"] : allows(rows, what) ? null : [403, "not_allowed"];
  } catch (_) { return [503, "eve_unreachable"]; }
}
const priv = (r) => { if (r.headers.get("Cache-Control") !== "no-store") r.headers.set("Cache-Control", "private, " + r.headers.get("Cache-Control").replace("public, ", "")); return r; };

/* ---------- 0.17.6 (S11): limits for windows that must be read from the database ---------- */
const win = { all: [], ip: new Map(), rows: [] };
const WIN_10 = 30, WIN_HOUR = 90, WIN_IP_10 = 20, WIN_ROWS_HOUR = 150000;
function busy(request) { /* true = refuse; else this try is counted */
  const t = Date.now(), ip = request.headers.get("CF-Connecting-IP") || "none";
  win.all = win.all.filter((x) => t - x < 3600000); win.rows = win.rows.filter((x) => t - x[0] < 3600000);
  if (win.ip.size > 2000) win.ip.clear();
  const mine = (win.ip.get(ip) || []).filter((x) => t - x < 600000);
  if (mine.length >= WIN_IP_10 || win.all.length >= WIN_HOUR || win.all.filter((x) => t - x < 600000).length >= WIN_10 || win.rows.reduce((n, x) => n + x[1], 0) >= WIN_ROWS_HOUR) return true;
  mine.push(t); win.ip.set(ip, mine); win.all.push(t); return false;
}
const spent = (r) => { const m = r && r.meta; win.rows.push([Date.now(), (m && +m.rows_read) || ((r && r.results) || []).length]); return (r && r.results) || []; };

/* ---------- API (each call reads at most one row, or the history rows; cached 30 s per isolate) ---------- */
const memo = new Map(), fresh = (key, ms) => { const m = memo.get(key); return !!m && Date.now() - m.at < ms; };
async function cached(key, ms, fn) { if (fresh(key, ms)) return memo.get(key).v; const v = await fn(); memo.delete(key); memo.set(key, { at: Date.now(), v }); if (memo.size > 60) memo.delete(memo.keys().next().value); return v; }
function sameText(a, b) { /* constant-time for equal lengths */ a = String(a); b = String(b); let d = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return d === 0; }
async function authorized(request, env) { const a = request.headers.get("Authorization") || ""; const t = a.toLowerCase().startsWith("bearer ") ? a.slice(7) : ""; return !!env.INTEL_REPORT_TOKEN && t.length > 0 && sameText(t, env.INTEL_REPORT_TOKEN); }
async function reportsApi(request, env) {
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
async function route(request, env) { /* 0.17.6: the corporation lock in front of everything but the open paths */
  useSite(env);
  const path = new URL(request.url).pathname;
  if (request.method === "OPTIONS" || path === "/api/v1/health" || path === "/api/v1/reports" || path === "/api/v1/ours/full") return route0(request, env);
  const no = await refused(request, env, path === "/api/v1/ours" ? "fights" : "intel");
  return no ? reply(request, { error: no[1] }, no[0]) : priv(await route0(request, env));
}
async function route0(request, env) {
  const path = new URL(request.url).pathname, db = env.DB;
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(request) });
  if (path === "/api/v1/health") return reply(request, { ok: true, version: VERSION, service: "nbo-intelligence", now: Date.now() });
  if (path === "/api/v1/reports") { const r = await reportsApi(request, env); return reply(request, r, r.error === "unauthorised" ? 401 : r.error ? 400 : 200); }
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
       0.17.3: corps = our corporations on that killmail (the victim's corp on a loss, plus the corps of our attackers), so the page
       can show one corporation's fights. Worked out by D1 (json_each), so no Worker CPU is spent reading the kills. */
    const days = safeInt(new URL(request.url).searchParams.get("days"), 1, 14) || 3, since = Math.floor(Date.now() / 1000) - days * 86400;
    return reply(request, await cached("ours:" + days, 300000, async () => {
      const ally = await trackAlliance(db);
      const rows = (await db.prepare("SELECT id,t,sys,isk,loss,CASE WHEN loss=1 THEN json_extract(data,'$.v[1]') END AS vc," +
        "(SELECT group_concat(c) FROM (SELECT DISTINCT json_extract(value,'$[1]') AS c FROM json_each(our_kill.data,'$.a') WHERE json_extract(value,'$[2]')=?)) AS ac " +
        "FROM our_kill WHERE t>=? ORDER BY t").bind(ally || 0, since).all()).results || [];
      const corps = (r) => [...new Set([r.vc, ...String(r.ac || "").split(",")].map(Number).filter((x) => x > 0))];
      return { days, alliance: ally, kills: rows.map((r) => [r.id, r.t, r.sys, r.isk, r.loss, corps(r)]) };
    }), 200, 300);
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

/* ---------- 0.16.0: count this collector's own D1 rows (D1 reports rows_read / rows_written per statement) ---------- */
function metered(db, u) {
  const add = (m) => { if (m) { u.r += +m.rows_read || 0; u.w += +m.rows_written || 0; } };
  const wrap = (st) => ({ raw: st, bind: (...a) => wrap(st.bind(...a)),
    first: async () => { const r = await st.all(); add(r && r.meta); return (r && r.results && r.results[0]) || null; },
    all: async () => { const r = await st.all(); add(r && r.meta); return r; },
    run: async () => { const r = await st.run(); add(r && r.meta); return r; } });
  return { prepare: (s) => wrap(db.prepare(s)), batch: async (list) => { const rs = await db.batch(list.map((x) => x.raw || x)); for (const r of rs || []) add(r && r.meta); return rs; } };
}
const usageKey = (t) => "usage:" + new Date(t).toISOString().slice(0, 10);
async function saveUsage(db, u) { /* one upsert per run; the upsert itself (about 1 read + 1 write) is counted too */
  await db.prepare("INSERT INTO collector_state(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=json_object('r',json_extract(value,'$.r')+?,'w',json_extract(value,'$.w')+?,'runs',json_extract(value,'$.runs')+1),updated_at=excluded.updated_at")
    .bind(usageKey(Date.now()), JSON.stringify({ r: u.r + 1, w: u.w + 1, runs: 1 }), Date.now(), u.r + 1, u.w + 1).run();
}
async function cron(env, cronText) {
  const u = { r: 0, w: 0 }, db = metered(env.DB, u), minute = Math.floor(Date.now() / 60000);
  try { await cron0(db, cronText, minute, env); }
  finally { try { await saveUsage(env.DB, u); } catch (_) { /* D1 unavailable */ } }
}
async function cron0(db, cronText, minute, env) {
  try {
    await migrate(db);
    if (cronText === "0 * * * *") { await collectEsi(db); await prune(db, minute); try { await refreshTrack(db, env); } catch (_) { /* EVE down: keep the last one */ } return; }
    if (!(await trackAlliance(db)) && minute % 10 === 0) { try { await refreshTrack(db, env); } catch (_) { /* later */ } } /* 0.17.1: first start */
    const slow = Number(await stateGet(db, "r2z2_pause_until") || 0);
    if (Date.now() >= slow) {
      try { await collect(db, minute, env); }
      catch (e) { if (e.slow) await stateSet(db, "r2z2_pause_until", Date.now() + 10 * 60000); throw e; }
    }
    if (minute % 5 === 0) await refreshIntel(db, minute);
  } catch (e) {
    try { await stateSet(db, "last_error", new Date().toISOString() + " " + String(e && e.message || e).slice(0, 300)); } catch (_) { /* D1 unavailable (e.g. daily limit): nothing else to do */ }
  }
}
export default {
  async fetch(request, env) { try { return await route(request, env); } catch (e) { return reply(request, { error: "internal_error" }, 500); } },
  async scheduled(controller, env, ctx) { ctx.waitUntil(cron(env, controller.cron)); },
};
