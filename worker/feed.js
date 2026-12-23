/* The live kill feed (zKillboard R2Z2), read every minute: one compact row per minute, and our own kills in full. */
import { USER_AGENT } from "./site.js";
import { OURS_ATT, stateGet, stateSet, stateStmt } from "./store.js";

export const TRACK_CORP = 98335809;       /* The Northerners; "ours" = its alliance (WOMP). Override with the TRACK_CORP variable. */
export const MAX_PACKETS = 30;            /* R2Z2 packets per cron run */
export const MAX_ATT = 20;                /* attacker character ids kept per kill */

/* ---------- R2Z2 live feed -> one compact row per minute ---------- */
export async function r2z2(url) {
  const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": USER_AGENT } });
  if (r.status === 404) return null;
  if (r.status === 429) { const e = new Error("R2Z2 429"); e.slow = true; throw e; }
  if (!r.ok) throw new Error("R2Z2 HTTP " + r.status);
  return r.json();
}
/* 0.17.1: our alliance (the alliance of TRACK_CORP), cached 10 minutes per server copy; looked up at EVE once an hour */
export let trackMemo = { at: 0, v: 0 };
export async function trackAlliance(db) {
  if (Date.now() - trackMemo.at < 600000) return trackMemo.v;
  const v = Number(await stateGet(db, "track_alliance") || 0); trackMemo = { at: Date.now(), v }; return v;
}
export async function refreshTrack(db, env) {
  const corp = Number((env && env.TRACK_CORP) || TRACK_CORP);
  const r = await fetch("https://esi.evetech.net/latest/corporations/" + corp + "/", { headers: { Accept: "application/json", "User-Agent": USER_AGENT } });
  if (!r.ok) return null;
  const a = +(await r.json()).alliance_id || 0; await stateSet(db, "track_alliance", a); trackMemo = { at: Date.now(), v: a }; return a;
}
/* full kill for battle reports: { id, t (s), s, isk, h, v: [char, corp, alliance, ship, damage], a: [[char, corp, alliance, ship, damage, finalBlow]] } */
export function fullKill(doc) {
  const k = doc && (doc.killmail || doc.esi || doc); if (!k || !k.killmail_id || !k.killmail_time || !k.solar_system_id) return null;
  const v = k.victim || {}, z = doc.zkb || k.zkb || {}, att = Array.isArray(k.attackers) ? k.attackers : [];
  return { id: +k.killmail_id, t: Math.floor(Date.parse(k.killmail_time) / 1000), s: +k.solar_system_id, isk: Math.round(+z.totalValue || 0), h: String(z.hash || doc.hash || "").slice(0, 64),
    v: [+v.character_id || 0, +v.corporation_id || 0, +v.alliance_id || 0, +v.ship_type_id || 0, +v.damage_taken || 0],
    a: att.slice(0, OURS_ATT).map((x) => [+x.character_id || 0, +x.corporation_id || 0, +x.alliance_id || 0, +x.ship_type_id || 0, +x.damage_done || 0, x.final_blow ? 1 : 0]), n: att.length };
}
/* compact kill: [id, timeSec, system, victimChar, victimShip, iskMillions, attackerCount, [attacker chars], [sides], primaryOrg,
                  victimCorp, victimAlliance, [attacker ship types], [attacker corps]]  (the last four added in 0.11.0 for the Kills window) */
export function compact(doc) {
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
export async function watchIds(env) {
  try { const r = await env.ROOMS.get(env.ROOMS.idFromName("__locator")).fetch("https://room/loc-ids"); return new Set((await r.json()).ids || []); } catch (_) { return new Set(); }
}
export function watchHits(doc, ids) {
  const k = doc && (doc.killmail || doc.esi || doc); if (!ids.size || !k || !k.killmail_time) return [];
  const v = k.victim || {}, o = (x, lost) => ({ t: Math.floor(Date.parse(k.killmail_time) / 1000), s: +k.solar_system_id, c: +x.character_id, ship: +x.ship_type_id || 0, lost, k: +k.killmail_id || 0, ...(lost || !gang.length ? {} : { m: gang.filter((c) => c !== +x.character_id) }) }), A = Array.isArray(k.attackers) ? k.attackers : [], gang = A.length <= 60 ? A.map((a) => +a.character_id || 0).filter(Boolean) : [];
  return [...(ids.has(+v.character_id) ? [o(v, 1)] : []), ...A.filter((a) => ids.has(+a.character_id)).map((a) => o(a, 0))];
}
export async function watchSend(env, hits) { /* two tries */
  for (let i = 0; i < 2 && hits.length; i++) { try { const r = await env.ROOMS.get(env.ROOMS.idFromName("__locator")).fetch("https://room/loc-hits", { method: "POST", body: JSON.stringify({ hits }) }); if (r.ok) return true; } catch (_) { /* once more */ } }
  return !hits.length;
}
export async function collect(db, minute, env) {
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
