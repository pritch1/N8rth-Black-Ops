/* Who may read: the login is checked and the role table asked. Also the limits on how much one reader may load. */
import { allows, csv, givenRoles, groupsOf } from "../server/access.js";
import { askerOf } from "../server/asker.js";
import { checkLogin, whereIs } from "../server/eve.js";
import { TRACK_CORP } from "./feed.js";
import { USER_AGENT, fault } from "./site.js";

export const CLIENT_IDS = "b4d97134ac434742ae9beb799a91fdcf"; /* the tool's EVE app (public); override with the CLIENT_IDS variable */
export async function refused(request, env, what) { return (await allowed(request, env, what)).no || null; } /* null = this pilot may, else [status, error] */
export async function allowed(request, env, what) { /* { who } = this pilot may (../server/access.js), or { no: [status, error] } */
  const a = request.headers.get("Authorization") || "", tok = a.toLowerCase().startsWith("bearer ") ? a.slice(7).trim() : "", o = { fetcher: fetch, agent: USER_AGENT };
  if (!tok) return { no: [401, "login"] };
  try {
    const who = await checkLogin(tok, csv(env.CLIENT_IDS || CLIENT_IDS), o); if (!who) return { no: [401, "login"] };
    const rows = groupsOf(await whereIs(who.id, who.iat, o), { TRACK_CORP, ...env });
    if (rows.length && !allows(rows, what)) rows.push(...await given(who.id, env)); /* 0.17.25: only what flying with us does not give is asked of the room that keeps the roles */
    return !rows.length ? { no: [403, "not_corp"] } : allows(rows, what) ? { who } : { no: [403, "not_allowed"] };
  } catch (e) { fault("login", e); return { no: [503, "eve_unreachable"] }; }
}
/* 0.17.25: the roles somebody was given (Hunter, FC, Admin), and the owner. Room N8RTH on the relay keeps them; it is asked through the private link ROOMS, at most every 20 seconds.
   No answer: the last one counts for five minutes. After that, or without the link, nobody has a role. */
export const roleMemo = { at: 0, v: null }; const ROLE_MS = 20000, ROLE_GRACE = 300000;
async function given(id, env) {
  if (Date.now() - roleMemo.at >= ROLE_MS) try {
    const r = await env.ROOMS.get(env.ROOMS.idFromName("n8rth")).fetch(new Request("https://room/role-snap", { signal: AbortSignal.timeout(5000) })); if (!r.ok) throw new Error("HTTP " + r.status);
    roleMemo.v = await r.json(); roleMemo.at = Date.now();
  } catch (e) { fault("roles", e); if (Date.now() - roleMemo.at >= ROLE_GRACE) roleMemo.v = null; }
  const l = roleMemo.v; return !l ? [] : [...givenRoles(id, l), ...((l.owners || []).includes(id) ? ["owner"] : [])];
}
export const priv = (r) => { if (r.headers.get("Cache-Control") !== "no-store") r.headers.set("Cache-Control", "private, " + r.headers.get("Cache-Control").replace("public, ", "")); return r; };

/* ---------- 0.17.6 (S11): limits for windows that must be read from the database ---------- */
export const win = { all: [], ip: new Map(), rows: [] };
export const WIN_10 = 30, WIN_HOUR = 90, WIN_IP_10 = 20, WIN_ROWS_HOUR = 150000;
export function busy(request) { /* true = refuse; else this try is counted */
  const t = Date.now(), ip = askerOf(request);
  win.all = win.all.filter((x) => t - x < 3600000); win.rows = win.rows.filter((x) => t - x[0] < 3600000);
  if (win.ip.size > 2000) win.ip.clear();
  const mine = (win.ip.get(ip) || []).filter((x) => t - x < 600000);
  if (mine.length >= WIN_IP_10 || win.all.length >= WIN_HOUR || win.all.filter((x) => t - x < 600000).length >= WIN_10 || win.rows.reduce((n, x) => n + x[1], 0) >= WIN_ROWS_HOUR) return true;
  mine.push(t); win.ip.set(ip, mine); win.all.push(t); return false;
}
/* 0.17.17: the kill lists of the hunts page have an allowance of their own, so that looking through them never keeps anybody from a battle report */
export const lists = { ip: new Map(), all: [] };
export const LIST_IP_10 = 60, LIST_ROWS_HOUR = 500000, LIST_GUESS = 30000, LIST_ROWS_DAY = 1500000; /* a day for all copies of the server together: D1 gives 5,000,000 rows a day, and the collector comes first */
export function busyList(request) { /* null = refuse; else the booking: a list counts as LIST_GUESS rows until it is known how many it was, so that many at the same moment cannot slip past */
  const t = Date.now(), ip = askerOf(request); if (lists.ip.size > 2000) lists.ip.clear();
  lists.all = lists.all.filter((x) => t - x[0] < 3600000); const mine = (lists.ip.get(ip) || []).filter((x) => t - x < 600000);
  if (mine.length >= LIST_IP_10 || lists.all.reduce((n, x) => n + x[1], 0) >= LIST_ROWS_HOUR) return null;
  mine.push(t); lists.ip.set(ip, mine); const b = [t, LIST_GUESS]; lists.all.push(b); return b;
}
export async function listRows(db, add) { /* adds to today's count, in one step in the database, and says what it is now */
  const day = String(Math.floor(Date.now() / 86400000)), r = await db.prepare("INSERT INTO collector_state(key,value,updated_at) VALUES('list-rows',?,?) ON CONFLICT(key) DO UPDATE SET value=CASE WHEN substr(value,1,?)=? THEN ?||(CAST(substr(value,?) AS INTEGER)+CAST(? AS INTEGER)) ELSE excluded.value END,updated_at=excluded.updated_at RETURNING value")
    .bind(day + ":" + Math.max(0, add), Date.now(), day.length + 1, day + ":", day + ":", day.length + 2, add).first(); return r ? Number(String(r.value).split(":")[1]) : 0;
}
export const spent = (r) => { const m = r && r.meta; win.rows.push([Date.now(), (m && +m.rows_read) || ((r && r.results) || []).length]); return (r && r.results) || []; };
