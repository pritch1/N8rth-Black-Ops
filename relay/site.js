/* Settings and small helpers every part of the relay uses: which page it serves, answers, checks of numbers and text. */
export const VERSION = "0.17.33";
/* 0.17.22: the page this relay serves and the intel server beside it. The live relay uses these defaults; the test copy sets PAGE_URL and INTEL_URL. */
export const SITE = { page: "https://northblackops.com/", intel: "https://north-black-ops-intel.northblackops.workers.dev", cards: "https://go.northblackops.com", also: ["https://pritch1.github.io"] }; /* 0.17.33: our own address. cards: where the links for Discord live (this same relay); also: the address of before, for pages that are still open there */
export const LIVE = { ...SITE };
export function useSite(env) { SITE.page = (env && env.PAGE_URL) || LIVE.page; SITE.cards = env && env.PAGE_URL ? env.CARD_URL || "" : LIVE.cards; SITE.also = env && env.PAGE_URL ? String(env.PAGE_ALSO || "").split(",").filter(Boolean) : LIVE.also; SITE.intel = ((env && env.INTEL_URL) || LIVE.intel).replace(/\/$/, ""); }
export const siteOrigin = () => new URL(SITE.page).origin, reportPage = () => new URL("report.html", SITE.page).href;
export const ESI = "https://esi.evetech.net/latest";
export const UA = "NORTH-BLACK-OPS-relay/" + VERSION + " (+https://github.com/pritch1/N8rth-Black-Ops)";
export const STALE_MS = 75000;            /* a pilot who has not reported for 75 s is shown greyed as "not reporting" (never removed) */
export const chosen = (x) => (x === "trouble" ? "trouble" : "fleet"); /* 0.17.19: what a pilot may choose; Hunter is only ever given */
export const FLEET_PILOTS = 300, FLEET_SYS = 300, FLEET_SHIPS = 8, FLEET_SAVE_MS = 120000, FLEET_JUMPS = 12; /* 0.17.11 */
export const DAY_MS = 86400000;
export const HOME_ROOM = "n8rth"; /* 0.17.10 */

export function cors(request) {
  /* only our own page; 0.17.16 (S9): no test addresses */
  return { "Access-Control-Allow-Origin": SITE.also.includes(request.headers.get("Origin")) ? request.headers.get("Origin") : siteOrigin(), "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Room-Key", "Access-Control-Max-Age": "86400", "Vary": "Origin" };
}
export const originOk = (request) => { const o = request.headers.get("Origin"); return !o || o === siteOrigin() || SITE.also.includes(o); };
export function json(request, data, status = 200) { return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors(request) } }); }
export const fault = (where, e) => console.error("nbo-relay " + where + ": " + String((e && e.name) || "") + " " + String((e && e.message) || e).slice(0, 200)); /* for Cloudflare's log. Only the error itself: never a request, a token or a name */
export const nothing = (request) => json(request, { error: "not_found" }, 404);
export const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/* ---------- 0.17.4: saved battle reports ---------- */
export const okSys = (x) => Number.isSafeInteger(+x) && +x >= 30000000 && +x < 33000000;
export const okInt = (x, lo, hi) => Number.isSafeInteger(+x) && +x >= lo && +x <= hi;
export const plain = (t, n) => String(t || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, n);

/* ---------- 0.17.9: fleet keys, encrypted at rest ---------- */
export const b64e = (u8) => btoa(String.fromCharCode(...u8));
export const b64d = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
export async function bodyOf(request, max) { /* the text sent along ("" for GET), null when it is too big */
  if (+(request.headers.get("Content-Length") || 0) > max) return null; /* refused before it is read */
  const t = request.method === "POST" ? await request.text() : ""; return t.length > max ? null : t;
}
export const tooBig = (request) => json(request, { error: "too_big" }, 413);
/* our kills between two times (seconds), whole, from the intel server; null = no answer. 0.17.30: over the private link INTEL. Cloudflare refuses one
   of our workers asking another at its public address (404, "error code: 1042"), so until then no automatic fleet report could be saved */
export async function intelKills(env, from, to) {
  const u = SITE.intel + "/api/v1/ours/full?from=" + from + "&to=" + to, o = { headers: { Accept: "application/json", "User-Agent": UA } };
  try { const r = await (env && env.INTEL ? env.INTEL.fetch(u, o) : fetch(u, o)); if (r.ok) { const j = await r.json(); if (j && Array.isArray(j.kills)) return j.kills; } } catch (_) { /* asked again later */ }
  return null;
}
export const passOn = (request, r) => new Response(r.body, { status: r.status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors(request) } }); /* a store's or room's answer, readable by our page */
