/* Reads one page of a corporation's old kills at zKillboard (200 of them) and makes them small, for the intel server (worker/oldkills.js), which stores them.
   It is done here because a room may compute for 30 seconds, and a run of the intel server for 10 milliseconds (Cloudflare's free plan). Nothing is kept here. */
import { fullKill } from "../server/killmail.js";
import { UA, okInt } from "./site.js";

export const OLD_ATT = 200;      /* attackers kept of an old kill: ours, the final blow, then the most damage; "n" is the true number */
export const OLD_PIECE = 900000; /* letters in one piece of the answer: the database takes 2 MB at most in one value */

export const pickAtt = (corp) => (A) => (A.length <= OLD_ATT ? A : A.map((x, i) => [+x.corporation_id === corp ? 0 : x.final_blow ? 1 : 2, -(+x.damage_done || 0), i, x]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).slice(0, OLD_ATT).map((x) => x[3]));

/* The killmails of a JSON list, one by one, while it comes in: a page of big fights is far too large to read in one go. */
export async function* each(body) {
  const dec = new TextDecoder(), rd = body.getReader(); let depth = 0, str = false, esc = false, kept = "", open = false, shut = false;
  for (;;) {
    const { done, value } = await rd.read(), s = done ? dec.decode() : dec.decode(value, { stream: true }); let from = open ? 0 : -1;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (str) { if (esc) esc = false; else if (c === 92) esc = true; else if (c === 34) str = false; continue; }
      if (c === 34) { if (!depth) throw new Error("no list"); str = true; } else if (c === 123 || c === 91) {
        if (!depth && c !== 91) throw new Error("no list"); depth++; if (depth === 2) { from = i; open = true; }
      } else if (c === 125 || c === 93) { depth--; if (depth === 1 && open) { const t = kept + s.slice(from, i + 1); kept = ""; open = false; from = -1; yield JSON.parse(t); } else if (!depth) shut = true; }
      else if (!depth && c > 32) throw new Error("no list"); /* a web page, a word */
    }
    if (open) kept += s.slice(from);
    if (done) break;
  }
  if (!shut) throw new Error("cut off");
}
/* The answer is text: the first line says how it went, every other line is a list of kills, ready for the database */
export async function oldPage(request) {
  const q = new URL(request.url).searchParams, corp = +q.get("corp"), y = +q.get("y"), m = +q.get("m"), p = +q.get("p"), say = (o, more = []) => new Response([JSON.stringify(o), ...more].join("\n"));
  if (!okInt(corp, 1, 2147483647) || !okInt(y, 2003, 2100) || !okInt(m, 1, 12) || !okInt(p, 1, 100)) return say({ why: "bad_page" });
  let r; try { r = await fetch("https://zkillboard.com/api/corporationID/" + corp + "/year/" + y + "/month/" + m + "/page/" + p + "/", { headers: { Accept: "application/json", "User-Agent": UA }, signal: AbortSignal.timeout(25000) }); } catch (_) { return say({ why: "no_answer" }); }
  if (!r.ok || !r.body) return say({ why: "http_" + r.status, wait: Math.max(0, +r.headers.get("Retry-After") || 0) });
  const pieces = []; let n = 0, thin = 0, now = [], size = 0;
  try {
    for await (const k of each(r.body)) {
      n++; const f = Array.isArray(k.attackers) || k.esi || k.killmail ? fullKill(k, pickAtt(corp)) : null;
      if (!f || !(f.t > 0) || !(f.v[1] === corp || f.a.some((x) => x[1] === corp))) { thin++; continue; } /* not a whole killmail, or not theirs */
      const t = JSON.stringify(f); if (size + t.length > OLD_PIECE && now.length) { pieces.push("[" + now.join() + "]"); now = []; size = 0; } now.push(t); size += t.length + 1;
    }
  } catch (e) { return say({ why: /no list|cut off/.test(e.message) ? e.message.replace(" ", "_") : "unreadable" }); }
  if (now.length) pieces.push("[" + now.join() + "]");
  return say({ ok: true, n, thin }, pieces);
}
