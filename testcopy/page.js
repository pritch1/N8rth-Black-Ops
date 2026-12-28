/* The test copy's page (Cloudflare Worker north-black-ops-dev). It serves the built files of a branch exactly as they are on GitHub and only
   swaps the server addresses and the EVE app on the way out, so what is tested is what goes live. The swapped texts stand in data blocks and
   in the security policy, never inside the page's script (its hash would no longer fit): test_page.mjs checks that on every build.
   Variables: BRANCH (default dev), CLIENT_ID = the test copy's own EVE app (public). Without it nobody can log in here. */
const REPO = "https://raw.githubusercontent.com/pritch1/N8rth-Black-Ops/";
const TYPES = { html: "text/html; charset=utf-8", js: "application/javascript", json: "application/json", webmanifest: "application/manifest+json", jpg: "image/jpeg", png: "image/png", woff2: "font/woff2", webp: "image/webp" };
export const SWAP = [["go.northblackops.com", "go-test.northblackops.com"], ["intel.northblackops.com", "intel-test.northblackops.com"]];
/* 0.17.109: the same as the live page gets from Cloudflare: no other site may show our page inside its own, and no guessing what a file is */
export const SAFE = { "Content-Security-Policy": "frame-ancestors 'none'", "X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff" };
export const LIVE_APP = "b4d97134ac434742ae9beb799a91fdcf";
const BADGE = '<div style="position:fixed;left:50%;top:2px;transform:translateX(-50%);z-index:99999;pointer-events:none;padding:1px 8px;border-radius:6px;background:#b3261e;color:#fff;font:700 11px/16px sans-serif;letter-spacing:.08em">TEST COPY</div>';
export function testText(text, ext, clientId) {
  for (const [live, test] of SWAP) text = text.split(live).join(test);
  text = text.split(LIVE_APP).join(clientId || "");
  if (ext === "html") text = text.replace("<title>", "<title>TEST: ").replace(/<body[^>]*>/, (b) => b + BADGE);
  return text;
}
export default {
  async fetch(request, env) {
    const p = decodeURIComponent(new URL(request.url).pathname).replace(/^\/+/, "") || "index.html", ext = (p.split(".").pop() || "").toLowerCase();
    if (!/^([A-Za-z0-9_-]+\.[a-z0-9]+|data\/[a-z]+\.json|art\/[a-z0-9]+\.(png|woff2|webp))$/.test(p) || !TYPES[ext]) return new Response("Not found", { status: 404 }); /* the page's own files only */
    const branch = /^[A-Za-z0-9._\/-]+$/.test(env.BRANCH || "") ? env.BRANCH : "dev";
    const r = await fetch(REPO + branch + "/" + p, { cf: { cacheTtl: 30, cacheEverything: true } });
    if (!r.ok) return new Response("Not found", { status: 404 });
    const h = { "Content-Type": TYPES[ext], "Cache-Control": "no-cache", "X-Robots-Tag": "noindex", "X-NBO-Branch": branch, ...SAFE };
    return new Response(ext === "html" || ext === "json" ? testText(await r.text(), ext, env.CLIENT_ID) : r.body, { status: 200, headers: h });
  },
};
