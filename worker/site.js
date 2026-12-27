/* Settings and small helpers: which page may read, answers, checks of numbers. */
export const VERSION = "0.17.18";
export const USER_AGENT = "NORTH-BLACK-OPS-collector/" + VERSION + " (+https://github.com/pritch1/N8rth-Black-Ops)";
export const fault = (where, e) => console.error("nbo-intel " + where + ": " + String((e && e.name) || "") + " " + String((e && e.message) || e).slice(0, 200)); /* for Cloudflare's log. Only the error itself: never a request or a token */
export const LIVE_PAGE = "https://northblackops.com/", LIVE_ALSO = ["https://pritch1.github.io"]; let siteOrigin = new URL(LIVE_PAGE).origin, also = LIVE_ALSO; /* also: the address of before, for pages that are still open there */ /* 0.17.9: the one page that may read; the test copy sets PAGE_URL */
export function useSite(env) { siteOrigin = new URL((env && env.PAGE_URL) || LIVE_PAGE).origin; also = env && env.PAGE_URL ? String(env.PAGE_ALSO || "").split(",").filter(Boolean) : LIVE_ALSO; }

export function cors(request) {
  return { "Access-Control-Allow-Origin": also.includes(request.headers.get("Origin")) ? request.headers.get("Origin") : siteOrigin, /* 0.17.5: no localhost, the same rule as the relay (S9) */
     "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "Content-Type,Authorization", "Access-Control-Max-Age": "86400", "Vary": "Origin" };
}
export function reply(request, data, status = 200, maxAge = 0) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": maxAge ? "public, max-age=" + maxAge : "no-store", ...cors(request) } });
}
export const safeInt = (v, a, b) => { const n = Number(v); return Number.isInteger(n) && n >= a && n <= b ? n : null; };
