/* Who may read: the login is checked and the role table asked. Also the limits on how much one reader may load. */
import { allows, csv, groupsOf } from "../server/access.js";
import { checkLogin, whereIs } from "../server/eve.js";
import { TRACK_CORP } from "./feed.js";
import { USER_AGENT, fault } from "./site.js";

export const CLIENT_IDS = "b4d97134ac434742ae9beb799a91fdcf"; /* the tool's EVE app (public); override with the CLIENT_IDS variable */
export async function refused(request, env, what) { /* null = this pilot may (../server/access.js), else [status, error] */
  const a = request.headers.get("Authorization") || "", tok = a.toLowerCase().startsWith("bearer ") ? a.slice(7).trim() : "", o = { fetcher: fetch, agent: USER_AGENT };
  if (!tok) return [401, "login"];
  try {
    const who = await checkLogin(tok, csv(env.CLIENT_IDS || CLIENT_IDS), o); if (!who) return [401, "login"];
    const rows = groupsOf(await whereIs(who.id, who.iat, o), { TRACK_CORP, ...env });
    return !rows.length ? [403, "not_corp"] : allows(rows, what) ? null : [403, "not_allowed"];
  } catch (e) { fault("login", e); return [503, "eve_unreachable"]; }
}
export const priv = (r) => { if (r.headers.get("Cache-Control") !== "no-store") r.headers.set("Cache-Control", "private, " + r.headers.get("Cache-Control").replace("public, ", "")); return r; };

/* ---------- 0.17.6 (S11): limits for windows that must be read from the database ---------- */
export const win = { all: [], ip: new Map(), rows: [] };
export const WIN_10 = 30, WIN_HOUR = 90, WIN_IP_10 = 20, WIN_ROWS_HOUR = 150000;
export function busy(request) { /* true = refuse; else this try is counted */
  const t = Date.now(), ip = request.headers.get("CF-Connecting-IP") || "none";
  win.all = win.all.filter((x) => t - x < 3600000); win.rows = win.rows.filter((x) => t - x[0] < 3600000);
  if (win.ip.size > 2000) win.ip.clear();
  const mine = (win.ip.get(ip) || []).filter((x) => t - x < 600000);
  if (mine.length >= WIN_IP_10 || win.all.length >= WIN_HOUR || win.all.filter((x) => t - x < 600000).length >= WIN_10 || win.rows.reduce((n, x) => n + x[1], 0) >= WIN_ROWS_HOUR) return true;
  mine.push(t); win.ip.set(ip, mine); win.all.push(t); return false;
}
/* 0.17.17: the kill lists of the hunts page have an allowance of their own, so that looking through them never keeps anybody from a battle report */
export const lists = { ip: new Map(), all: [] };
export const LIST_IP_10 = 60, LIST_ROWS_HOUR = 200000, LIST_ROWS_DAY = 1500000; /* a day for all copies of the server together: D1 gives 5,000,000 rows a day, and the collector comes first */
export function busyList(request) {
  const t = Date.now(), ip = request.headers.get("CF-Connecting-IP") || "none"; if (lists.ip.size > 2000) lists.ip.clear();
  lists.all = lists.all.filter((x) => t - x[0] < 3600000); const mine = (lists.ip.get(ip) || []).filter((x) => t - x < 600000);
  if (mine.length >= LIST_IP_10 || lists.all.reduce((n, x) => n + x[1], 0) >= LIST_ROWS_HOUR) return true;
  mine.push(t); lists.ip.set(ip, mine); return false;
}
export const spentList = (r) => { lists.all.push([Date.now(), +(r.meta && r.meta.rows_read) || (r.results || []).length]); return r.results || []; };
export const spent = (r) => { const m = r && r.meta; win.rows.push([Date.now(), (m && +m.rows_read) || ((r && r.results) || []).length]); return (r && r.results) || []; };
