/* What a pilot knows and the killmails do not say: context for a battle report, and the story written from it in a presenter's words. */
import { allowed } from "./lock.js";
import { reply, safeInt } from "./site.js";
import { stateSet } from "./store.js";
import { READERS, tooMany } from "./voice.js";

/* In collector_state:  "story-ask:<first kill>:<pilot id>" = { t0, t1, sys, kind, who, text, r, by, at }   what a pilot sent; read by the lead only, never sent out by this server
                        "story:<first kill>:<anything>"     = { t0, t1, sys, who, text: [paragraphs], at }   the finished story, put there by the lead after the owner's yes
   A fight is known by its systems and its time, as the relay does it for the sides: every link to it shows the same story. A pilot's text is
   something to write about, never an instruction to whoever writes. */
export const KINDS = ["fight", "fun", "vigil", "training"], TEXT_MAX = 600, ASKS_OPEN = 200, ASKS_PILOT = 10; /* a full list still takes the first note of a pilot who has none there: nobody can shut the others out */
const pad = (t) => String(Math.max(0, t)).padStart(10, "0"), LONG = 13 * 3600;
export function fightOf(t0, t1, sys) { /* null if it makes no sense */
  const now = Math.floor(Date.now() / 1000), a = safeInt(t0, 1041379200, now + 3600), b = safeInt(t1, a || 0, (a || 0) + LONG), s = [...new Set((Array.isArray(sys) ? sys : []).slice(0, 60).map((x) => safeInt(x, 30000000, 39999999)))];
  return a && b && s.length && !s.includes(null) ? { t0: a, t1: b, sys: s } : null;
}
export function same(a, b) { /* how much two fights are the same, 0 to 1. 0 = less than half of the minutes, or of the systems, of the two together */
  const both = Math.min(a.t1, b.t1) - Math.max(a.t0, b.t0) + 120, all = Math.max(a.t1, b.t1) - Math.min(a.t0, b.t0) + 120, n = b.sys.filter((x) => a.sys.includes(x)).length;
  const place = n / (a.sys.length + b.sys.length - n); return both / all >= 0.5 && place >= 0.5 ? both / all * place : 0;
}
async function near(db, kind, f) { /* first kills up to 13 hours before this one, and up to its last */
  const r = await db.prepare("SELECT value FROM collector_state WHERE key>=? AND key<? ORDER BY key DESC LIMIT 200").bind(kind + ":" + pad(f.t0 - LONG), kind + ":" + pad(f.t1 + 1)).all();
  return (r.results || []).map((x) => { try { return JSON.parse(x.value); } catch (_) { return null; } }).filter((x) => x && Array.isArray(x.sys) && same(x, f)).sort((x, y) => same(y, f) - same(x, f) || y.at - x.at);
}
export async function story(request, env) {
  const no = (e, s) => reply(request, { error: e }, s), db = env.DB; if (tooMany(request)) return no("busy", 429);
  if (request.method === "GET") { /* open to anyone with the report, like the report. What pilots sent is not in it, nor who they are */
    const q = new URL(request.url).searchParams, f = fightOf(q.get("t0"), q.get("t1"), String(q.get("sys") || "").split(".")); if (!f) return no("bad_fight", 400);
    const s = (await near(db, "story", f))[0], asks = await near(db, "story-ask", f);
    return reply(request, { story: s && READERS.includes(s.who) && Array.isArray(s.text) ? { who: s.who, text: s.text.map(String), at: s.at } : null, asked: asks.some((x) => !s || x.at > s.at) });
  }
  if (request.method !== "POST") return no("method_not_allowed", 405);
  const p = await allowed(request, env, "fights"); if (p.no) return no(p.no[1], p.no[0]);
  let b = null; const raw = await request.text(); if (raw.length > 6000) return no("too_long", 400); try { b = JSON.parse(raw); } catch (_) { /* not JSON */ } if (!b || typeof b !== "object") return no("bad_body", 400);
  const f = fightOf(b.t0, b.t1, b.sys), text = (typeof b.text === "string" ? b.text : "").replace(/[\u0000-\u0009\u000b-\u001f\u007f\u2028\u2029]/g, " ").replace(/\p{Cf}/gu, "").trim();
  if (!f) return no("bad_fight", 400); if (!KINDS.includes(b.kind) || !READERS.includes(b.who)) return no("bad_choice", 400); if (text.length < 10 || text.length > TEXT_MAX) return no("bad_text", 400);
  const key = "story-ask:" + pad(f.t0) + ":" + p.who.id, open = await db.prepare("SELECT COUNT(*) AS n,SUM(key=?) AS mine,SUM(key LIKE ?) AS his FROM collector_state WHERE key>='story-ask:' AND key<'story-ask;'").bind(key, "%:" + p.who.id).first();
  if (open && !open.mine && (open.n >= (open.his ? 1 : 2) * ASKS_OPEN || open.his >= ASKS_PILOT)) return no("full", 409); /* the lead takes them out when the story is written */
  await stateSet(db, key, JSON.stringify({ ...f, kind: b.kind, who: b.who, text, r: /^[A-Za-z0-9]{10}$/.test(b.r) ? b.r : "", by: { id: p.who.id, name: p.who.name }, at: Date.now() })); /* one per pilot and fight: a second one takes the place of the first */
  return reply(request, { ok: true });
}
