/* Who is asking, for both servers: the EVE login (a signed token) is checked with CCP's public keys, the corporation and alliance are asked
   at EVE. Tokens are never stored: only a hash is remembered for a few minutes. `o` = { fetcher, agent }: how to call EVE, and as whom. */
const JWKS_URL = "https://login.eveonline.com/oauth/jwks", ISSUERS = ["login.eveonline.com", "https://login.eveonline.com"];
export const CORP_MS = 30 * 60000; /* the corporation is asked again this often, and for every login issued after the last answer */
const CORP_GRACE_MS = 2 * 3600000, CORP_RETRY_MS = 15000; /* longest use of an old answer while EVE is down; pause after a failed look-up */
export const b64uBytes = (t) => { t = t.replace(/-/g, "+").replace(/_/g, "/"); while (t.length % 4) t += "="; return Uint8Array.from(atob(t), (c) => c.charCodeAt(0)); };
export const b64uJson = (t) => JSON.parse(new TextDecoder().decode(b64uBytes(t)));
export async function sha256(text) { return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].map((x) => x.toString(16).padStart(2, "0")).join(""); }

let jwks = null, jwksAt = 0, corpFailAt = 0;
const keyCache = new Map(), idCache = new Map();
export const whereCache = new Map(); /* tests look in here */
async function getKey(kid, o) { /* null = CCP has no such key. An unknown key ID makes CCP's keys load again at most once a minute */
  const unknown = !!jwks && !jwks.keys.some((k) => k.kid === kid);
  if (!jwks || Date.now() - jwksAt > 3600000 || (unknown && Date.now() - jwksAt > 60000)) {
    const { fetcher, agent } = o, r = await fetcher(JWKS_URL, { headers: { Accept: "application/json", "User-Agent": agent } }); /* never o.fetcher(...): Cloudflare refuses its own fetch when it is called as part of an object */
    if (!r.ok) throw new Error("jwks " + r.status);
    jwks = await r.json(); jwksAt = Date.now(); keyCache.clear();
  }
  if (keyCache.has(kid)) return keyCache.get(kid);
  const jwk = jwks.keys.find((k) => k.kid === kid && k.kty === "RSA"); if (!jwk) return null;
  const key = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  keyCache.set(kid, key); return key;
}
/* { id, name, iat (ms, when EVE issued it) }, or null when it is no valid login of one of our EVE apps. Throws when CCP's keys cannot be read */
export async function checkLogin(token, apps, o) {
  const parts = String(token || "").split("."); if (parts.length !== 3 || token.length > 4096) return null;
  const h = await sha256(token), hit = idCache.get(h); if (hit && hit.exp > Date.now()) return hit.who;
  let head, body, sig; try { head = b64uJson(parts[0]); body = b64uJson(parts[1]); sig = b64uBytes(parts[2]); } catch (_) { return null; }
  if (!head || !body || head.alg !== "RS256" || !head.kid) return null;
  const key = await getKey(head.kid, o);
  if (!key || !(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig, new TextEncoder().encode(parts[0] + "." + parts[1])))) return null;
  const aud = [].concat(body.aud || []);
  if (!ISSUERS.includes(body.iss) || !aud.includes("EVE Online") || !(+body.exp > Date.now() / 1000 - 30) || !aud.some((a) => apps.includes(String(a).toLowerCase()))) return null;
  const m = /^CHARACTER:EVE:(\d+)$/.exec(String(body.sub || "")); if (!m) return null;
  const who = { id: +m[1], name: String(body.name || "Pilot").slice(0, 40), iat: (+body.iat || 0) * 1000 };
  idCache.set(h, { who, exp: Math.min(+body.exp * 1000, Date.now() + 600000) }); if (idCache.size > 500) idCache.delete(idCache.keys().next().value);
  return who;
}
/* { corp, alliance }, from EVE's public list. Throws when EVE does not answer and there is no recent answer */
export async function whereIs(id, since, o) {
  const c = whereCache.get(id), now = Date.now();
  if (c && now - c.at < CORP_MS && c.at >= since) return c.v;
  try {
    if (now - corpFailAt < CORP_RETRY_MS) throw new Error("esi paused");
    let row = null;
    try {
      const { fetcher, agent } = o, r = await fetcher("https://esi.evetech.net/latest/characters/affiliation/", { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": agent }, body: JSON.stringify([id]) });
      if (!r.ok) throw new Error("esi " + r.status);
      row = (await r.json()).find((x) => +x.character_id === id);
      if (!row || !(+row.corporation_id > 0)) throw new Error("esi: no corporation");
    } catch (e) { corpFailAt = now; throw e; }
    const v = { corp: +row.corporation_id, alliance: +row.alliance_id || 0 };
    whereCache.delete(id); whereCache.set(id, { at: now, v }); if (whereCache.size > 2000) whereCache.delete(whereCache.keys().next().value);
    return v;
  } catch (e) { if (c && now - c.at < CORP_GRACE_MS) return c.v; throw e; }
}
