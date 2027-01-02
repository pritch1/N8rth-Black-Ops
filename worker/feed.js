/* The live kill feed (zKillboard R2Z2), read every minute: one compact row per minute, and our own kills in full. */
import { bombRow, bombStmt } from "./bombs.js";
import { capRows, capStmt } from "./capitals.js";
import { USER_AGENT } from "./site.js";
import { KEEP_MIN, OURS_DAYS, stateGet, stateSet, stateStmt } from "./store.js";

export const TRACK_CORP = 98335809;       /* The Northerners; "ours" = its alliance (WOMP). Override with the TRACK_CORP variable. */
export const MAX_PACKETS = 30;            /* R2Z2 packets per cron run */
export const GAP_MS = 150;                /* 0.17.22: rest between two reads, so never more than 7 a second (zKillboard allows 15 for one address) */
export const READ_MS = 8000, RUN_MS = 40000; /* 0.17.22: one read, and all of a run: done before the next minute starts, or two runs would store the same kills */
export const OLD_S = 86400, PILE = 10, STEP = 100; /* 0.17.22: a pile = 10 kills in a row over a day old, and those 33, 67 and 100 further on too */
export const NIGHT = [1, 6];              /* 0.17.22: hours in EVE time in which what was set aside is read */
export const isNight = (now) => { const h = new Date(now).getUTCHours(); return h >= NIGHT[0] && h < NIGHT[1]; };
export const ASIDE_MAX = 40, ASIDE_KEEP = 30 * 3600000; /* ranges kept at most; zKillboard keeps a file for a day or a little longer */
export const MAX_ATT = 20;                /* attacker character ids kept per kill */

/* ---------- R2Z2 live feed -> one compact row per minute ---------- */
export async function r2z2(url) {
  const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(READ_MS) });
  if (r.status === 404) return null;
  if (r.status === 429 || r.status === 403) { const e = new Error("R2Z2 " + r.status); e.slow = true; e.wait = Math.min(3600, Math.max(0, +r.headers.get("Retry-After") || 0)); throw e; }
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
/* full kill for battle reports: { id, t (s), s, isk, h, v: [char, corp, alliance, ship, damage], a: [[char, corp, alliance, ship, damage, finalBlow]], n } */
export const OURS_ATT = 500; /* at most 500 attackers stored per kill; n is the true number */
/* of a fight with more: those of our corporation first, the final blow, then the most damage */
export const pickAtt = (corp, most) => (A) => (A.length <= most ? A : A.map((x, i) => [+x.corporation_id === corp ? 0 : x.final_blow ? 1 : 2, -(+x.damage_done || 0), i, x]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).slice(0, most).map((x) => x[3]));
export function fullKill(doc, pick) { /* pick: which attackers, when not simply the first 500 */
  const k = doc && (doc.killmail || doc.esi || doc); if (!k || !k.killmail_id || !k.killmail_time || !k.solar_system_id) return null;
  const v = k.victim || {}, z = doc.zkb || k.zkb || {}, att = Array.isArray(k.attackers) ? k.attackers : [];
  return { id: +k.killmail_id, t: Math.floor(Date.parse(k.killmail_time) / 1000), s: +k.solar_system_id, isk: Math.round(+z.totalValue || 0), h: String(z.hash || doc.hash || "").slice(0, 64),
    v: [+v.character_id || 0, +v.corporation_id || 0, +v.alliance_id || 0, +v.ship_type_id || 0, +v.damage_taken || 0],
    a: (pick ? pick(att) : att.slice(0, OURS_ATT)).map((x) => [+x.character_id || 0, +x.corporation_id || 0, +x.alliance_id || 0, +x.ship_type_id || 0, +x.damage_done || 0, x.final_blow ? 1 : 0]), n: att.length };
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
    +v.corporation_id || 0, +v.alliance_id || 0, [...ships], [...corps], /^[0-9a-f]{40}$/.test(z.hash) ? z.hash : ""]; /* 0.17.26: the hash, with which EVE gives out the whole killmail */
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
/* 0.17.22: ranges of old killmails somebody uploaded all at once: [{ from, to, at }]. Set aside, read at night. */
export async function asideGet(db) {
  try { return [].concat(JSON.parse(await stateGet(db, "r2z2_backlog") || "[]")).filter((x) => x && x.from > 0 && x.to >= x.from); } catch (_) { return []; }
}
const rest = (ms) => new Promise((ok) => setTimeout(ok, ms));
const ageOf = (doc, now) => { const k = doc && (doc.killmail || doc.esi || doc), t = k ? Date.parse(k.killmail_time) : NaN; return t > 0 ? now / 1000 - t / 1000 : 0; };
/* One run: the live kills first. A run never makes more than MAX_PACKETS reads, all sorts together, with a rest between them.
   Told to slow down half-way: what was read is kept, and the answer has "slow" (the error), so the timer can wait. */
export async function collect(db, minute, env, o = {}) {
  const begun = Date.now(), corp = Number((env && env.TRACK_CORP) || TRACK_CORP), runMs = o.runMs ?? RUN_MS, now = o.now || begun, gap = o.gap ?? GAP_MS;
  let seq = Number(await stateGet(db, "r2z2_sequence")), asks = 0, slow = null;
  const ask = async (n) => { /* a killmail, null = not there, undefined = stop */
    if (slow || asks >= MAX_PACKETS || Date.now() - begun > runMs) return undefined;
    if (asks++) await rest(gap);
    try { return await r2z2("https://r2z2.zkillboard.com/ephemeral/" + n + ".json"); } catch (e) { slow = e; return undefined; } /* any fault: keep what was read */
  };
  if (!seq) {
    const p = await r2z2("https://r2z2.zkillboard.com/ephemeral/sequence.json");
    if (!p || !Number.isSafeInteger(+p.sequence)) throw new Error("R2Z2 sequence pointer unavailable");
    seq = +p.sequence - 5; asks++;
  }
  const kills = [], late = [], ours = [], caps = [], bombs = [], hits = [], ally = await trackAlliance(db), ids = env && env.ROOMS ? await watchIds(env) : new Set();
  const take = (doc, to) => {
    const c = compact(doc); if (c) to.push(c);
    hits.push(...watchHits(doc, ids)); caps.push(...capRows(doc, { corp, ally })); /* 0.17.25 */ const b = bombRow(doc, { corp, ally }); if (b) bombs.push(b); /* 0.17.28 */
    if (c) { const f = fullKill(doc, pickAtt(corp, OURS_ATT)), own = f && (f.v[1] === corp || f.a.some((x) => x[1] === corp)); if (own || (f && ally && f.t > now / 1000 - OURS_DAYS * 86400 && (f.v[2] === ally || f.a.some((x) => x[2] === ally)))) ours.push(f); } /* 0.17.1. 0.17.23: our corporation's of any age, from any alliance */
  };
  let aside = await asideGet(db), read = 0, back = 0, old = 0, edge = false, moved = false;
  for (;;) {
    const doc = await ask(seq + 1);
    if (doc === undefined) break;
    if (!doc) { edge = true; break; }
    const was = ageOf(doc, now) > OLD_S; seq++; read++; take(doc, was ? late : kills);
    old = was ? old + 1 : 0;
    if (old >= PILE && aside.length < ASIDE_MAX) { /* how far does it go? Look 100 further on, and again, until a new kill or the end */
      let far = seq;
      for (;;) { /* three looks for each hundred: one old kill by chance is no pile */
        let all = true; for (const x of [STEP, 67, 33]) { const d = await ask(far + x); if (!d || !(ageOf(d, now) > OLD_S)) { all = false; break; } }
        if (!all) break; far += STEP;
      }
      old = 0;
      if (far > seq) { const last = aside[aside.length - 1]; if (last && last.to === seq) last.to = far; else aside.push({ from: seq + 1, to: far, at: now }); seq = far; moved = true; }
    }
  }
  if (edge && isNight(now) && aside.length) { /* nothing new is waiting, and it is night */
    const n0 = aside.length; aside = aside.filter((x) => now - x.at < ASIDE_KEEP); if (aside.length < n0) moved = true;
    while (aside.length) {
      const doc = await ask(aside[0].from);
      if (doc === undefined) { /* a file that cannot be read: to the end of the list, so that it does not hold up the others (the site itself works: it just answered) */
        if (slow && !slow.slow && aside.length < ASIDE_MAX / 2) { const x = aside[0], bad = { from: x.from, to: x.from, at: x.at }; if (++x.from > x.to) aside.shift(); aside.push(bad); moved = true; }
        break;
      }
      if (doc) { back++; take(doc, late); }
      moved = true; if (++aside[0].from > aside[0].to) aside.shift();
    }
  }
  const stmts = [stateStmt(db, "r2z2_sequence", seq)];
  if (moved) stmts.push(stateStmt(db, "r2z2_backlog", JSON.stringify(aside)));
  for (const f of ours) stmts.push(db.prepare("INSERT OR IGNORE INTO our_kill(id,t,sys,isk,loss,data) VALUES(?,?,?,?,?,?)").bind(f.id, f.t, f.s, f.isk, (ally && f.v[2] === ally) || f.v[1] === corp ? 1 : 0, JSON.stringify(f)));
  if (kills.length) stmts.push(db.prepare("INSERT INTO kill_min(minute,n,data) VALUES(?,?,?) ON CONFLICT(minute) DO UPDATE SET n=excluded.n,data=excluded.data").bind(minute, kills.length, JSON.stringify(kills)));
  for (const c of late) { /* over a day old, or read at night: into the minute it happened, where the lists look for it; older than those lists go: not kept */
    const m = Math.floor(c[1] / 60); if (m <= minute - KEEP_MIN || m > minute) continue;
    stmts.push(db.prepare("INSERT INTO kill_min(minute,n,data) VALUES(?1,1,json_array(json(?2))) ON CONFLICT(minute) DO UPDATE SET n=n+1,data=json_insert(CASE WHEN json_valid(data) THEN data ELSE '[]' END,'$[#]',json(?2))").bind(m, JSON.stringify(c)));
  }
  const cap = capStmt(db, caps, now); if (cap) stmts.push(cap); const bomb = bombs.length ? await bombStmt(db, bombs, now) : null; if (bomb) stmts.push(bomb);
  if (minute % 15 === 0) stmts.push(stateStmt(db, "r2z2_status", JSON.stringify({ at: Date.now(), read, stored: kills.length, sequence: seq, aside: aside.reduce((n, x) => n + x.to - x.from + 1, 0) })));
  await db.batch(stmts);
  if (hits.length) await watchSend(env, hits);
  return { read, stored: kills.length, ours: ours.length, sequence: seq, asks, back, aside, edge, slow };
}
