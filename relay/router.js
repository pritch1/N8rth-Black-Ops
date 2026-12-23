/* Every address the relay answers: checks who is asking, then hands the request to a store or a room. */
import { sha256 } from "../server/eve.js";
import { card, cardImage, cardPage } from "./cards.js";
import { feedback } from "./feedback.js";
import { linkMake, linkRead } from "./links.js";
import { locator } from "./locator.js";
import { signedIn } from "./login.js";
import { REP_MAX_BYTES } from "./reports.js";
import { roles } from "./roles.js";
import { shared } from "./shared.js";
import { VERSION, bodyOf, cors, json, nothing, originOk, passOn, tooBig, useSite } from "./site.js";

/* ---------- Worker: checks the login, then hands the request to the room ---------- */
export async function handle(request, env, fetcher = fetch) {
  useSite(env);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(request) });
  const url = new URL(request.url);
  if (url.pathname === "/health") return json(request, { ok: true, service: "nbo-relay", version: VERSION });
  const bp = /^\/b\/([A-Za-z0-9_-]{16})$/.exec(url.pathname); /* 0.17.12: the Discord link card, open to any reader (Discord has no Origin) */
  if (bp) return cardPage(request, env, bp[1]);
  const bi = /^\/b\/([A-Za-z0-9_-]{16})\.jpg$/.exec(url.pathname); /* 0.17.12: the card's picture */
  if (bi) return cardImage(request, env, bi[1]);
  if (!originOk(request)) return json(request, { error: "forbidden" }, 403);
  if (url.pathname === "/card") return card(request, env, fetcher);
  if (url.pathname === "/link") return linkMake(request, env); /* 0.17.17 */
  const lp = /^\/link\/([A-Za-z0-9]{10}|[A-Za-z0-9_-]{16})$/.exec(url.pathname); if (lp) return linkRead(request, env, lp[1]);
  if (url.pathname === "/shared") return shared(request, env, fetcher);
  if (url.pathname === "/roles") return roles(request, env, fetcher); /* 0.17.19 */
  if (url.pathname === "/loc") return locator(request, env, fetcher); /* 0.17.20 */
  if (url.pathname === "/feedback") return feedback(request, env, fetcher);
  const rp = /^\/rep\/([A-Za-z0-9_-]{16})$/.exec(url.pathname); /* 0.17.4: a saved battle report, readable by anyone with the link */
  if (rp) {
    if (request.method !== "GET") return nothing(request);
    const r = await env.ROOMS.get(env.ROOMS.idFromName("__reports")).fetch(new Request("https://room/rep-get?id=" + rp[1]));
    return new Response(r.body, { status: r.status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": r.status === 200 ? "public, max-age=300" : "no-store", ...cors(request) } });
  }
  const m = /^\/r\/([a-z0-9-]{3,40})\/(report|roster|sync|leave|create|admin|me|op|alert|fleet|fleetkey|rep|wait)$/.exec(url.pathname);
  if (!m) return nothing(request);
  const { who, stop, left } = await signedIn(request, env, fetcher);
  if (left) { /* 0.17.18: no longer in the corporation: off the roster at once, and no fleet key is kept */
    try { await env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(new Request("https://room/gone", { method: "POST", headers: { "X-NBO-Who": JSON.stringify(left) } })); } catch (_) { /* the refusal stands anyway */ }
  }
  if (stop) return stop;
  const raw = request.headers.get("X-Room-Key") || "", key = raw.length >= 8 && raw.length <= 100 ? raw : ""; /* 0.16.0: same rule as the page */
  const maxBody = m[2] === "rep" ? REP_MAX_BYTES : m[2] === "fleet" ? 32000 : 4000; /* 0.17.8: fleet list of up to 300 */ /* 0.17.4: a saved report may be larger */
  const stub = env.ROOMS.get(env.ROOMS.idFromName(m[1]));
  const body = await bodyOf(request, maxBody); if (body === null) return tooBig(request);
  const inner = new Request("https://room/" + m[2] + url.search, { method: request.method, headers: { "Content-Type": "application/json", "X-NBO-Who": JSON.stringify(who), "X-NBO-KeyHash": key ? await sha256("nbo-room:" + m[1] + ":" + key) : "", "X-NBO-Room": m[1] }, body: request.method === "POST" ? body : undefined });
  const r = await stub.fetch(inner);
  return passOn(request, r);
}
