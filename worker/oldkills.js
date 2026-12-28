/* Our corporation's kills from before: read at zKillboard at night, one page (200 kills) a minute, from this month back to the month the corporation was founded.
   The relay reads the page and makes it small (relay/oldkills.js); the database takes it apart, so this server computes next to nothing. */
import { TRACK_CORP } from "./feed.js";
import { stateGet, stateStmt, usageKey } from "./store.js";

export const OLD_FIRST = [2014, 8];       /* The Northerners were founded on 10 August 2014 */
export const OLD_SIZE = 380000000;        /* bytes: the free database holds 500 MB; stop well before, and leave it to the owner */
export const OLD_WRITES = 60000;          /* rows written today, by this server: 200 kills are 400 rows with the index, and the free plan stops at 100,000 a day, also for the live feed */
export const OLD_PAGES = 100;             /* zKillboard's own limit for one question */
/* state row "old-kills": { y, m, p: the page to read next; n kills added; seen; thin; by: { "2026-12": seen }; bad: failed tries in a row; own: those of them this page is to blame for; wait: not before; why;
   trying: set while a page is on its way (still set at the next run = that run was stopped by Cloudflare); skipped: pages given up after three nights; empty: months without a kill; full: months with more than can be asked; done } */
const SITE = /^(http_(403|429)|relay|no_whole_kills|bad_page)/; /* faults that are not about this one page */
export async function oldKills(db, env, o = {}) {
  const now = o.now || Date.now(), corp = Number((env && env.TRACK_CORP) || TRACK_CORP), d = new Date(now); let S = null;
  try { S = JSON.parse(await stateGet(db, "old-kills") || "null"); } catch (_) { /* start again: a kill is never stored twice */ }
  if (!S || S.corp !== corp || !(S.y > 2000)) S = { corp, y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, p: 1, n: 0, seen: 0, thin: 0, by: {}, skipped: [], empty: [], full: [], trying: 0, bad: 0, wait: 0, why: "", done: false };
  if (S.done || now < S.wait || !(env && env.ROOMS)) return S;
  const used = JSON.parse(await stateGet(db, usageKey(now)) || "null"); if (used && used.w > OLD_WRITES) return S; /* tomorrow again */
  const save = (more = []) => db.batch([...more, stateStmt(db, "old-kills", JSON.stringify(S))]);
  const next = (n) => { if (n && S.p < OLD_PAGES) { S.p++; return; } S.p = 1; S.m--; if (!S.m) { S.m = 12; S.y--; } if (S.y < OLD_FIRST[0] || (S.y === OLD_FIRST[0] && S.m < OLD_FIRST[1])) S.done = true; }, key = S.y + "-" + String(S.m).padStart(2, "0");
  const failed = async (why, wait = 0) => { /* told off: an hour; five failures in a row: the next night; the page itself is at fault on the third night: noted, and on */
    S.why = why; S.trying = 0; S.bad++; S.wait = now + Math.max(wait * 1000, (/^http_(403|429)/.test(why) ? 60 : S.bad < 5 ? 5 : 720) * 60000);
    if (!SITE.test(why)) S.own = (S.own || 0) + 1;
    if (S.own >= 7) { S.skipped.push(key + "/" + S.p); S.bad = 0; S.own = 0; S.wait = now + 5 * 60000; next(1); }
    await save(); return S;
  };
  if (S.trying) return failed("stopped");
  S.trying = 1; await save();
  let lines; try { const r = await env.ROOMS.get(env.ROOMS.idFromName("__old")).fetch("https://room/old-page?corp=" + corp + "&y=" + S.y + "&m=" + S.m + "&p=" + S.p); if (!r.ok) return failed("relay_" + r.status); lines = (await r.text()).split("\n"); } catch (_) { return failed("relay"); }
  let H = null; try { H = JSON.parse(lines[0]); } catch (_) { /* below */ }
  if (!H || !H.ok) return failed((H && H.why) || "relay_answer", (H && H.wait) || 0);
  if (H.n && H.thin === H.n) return failed("no_whole_kills"); /* zKillboard answers in another shape than we know: nothing is skipped */
  const was = JSON.stringify(S);
  S.seen += H.n; S.thin += H.thin; if (H.n) S.by[key] = (S.by[key] || 0) + H.n; else if (S.p === 1) S.empty.push(key); S.trying = 0; S.bad = 0; S.own = 0; S.wait = 0; S.why = "";
  if (H.n && S.p >= OLD_PAGES) { S.full.push(key); next(0); } else next(H.n);
  const put = lines.slice(1).filter(Boolean).map((t) => db.prepare("INSERT OR IGNORE INTO our_kill(id,t,sys,isk,loss,data) SELECT json_extract(value,'$.id'),json_extract(value,'$.t'),json_extract(value,'$.s'),json_extract(value,'$.isk'),json_extract(value,'$.v[1]')=?2,value FROM json_each(?1)").bind(t, corp));
  if (!put.length) { await save(); return S; }
  let rs; try { rs = await db.batch([...put, stateStmt(db, "old-kills", JSON.stringify(S))]); } catch (e) { S = JSON.parse(was); return failed("database"); } /* all of it or nothing */
  const added = (rs || []).slice(0, put.length).reduce((x, r) => x + ((r && r.meta && +r.meta.changes) || 0), 0), size = Math.max(0, ...(rs || []).map((r) => (r && r.meta && +r.meta.size_after) || 0));
  S.n += added; if (size > OLD_SIZE) { S.done = true; S.why = "database_full"; } S.size = size; await save(); return S;
}
