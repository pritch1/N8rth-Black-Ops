/* The "__links" store: short codes that stand for a report link, so the address says nothing about the fight. */
import { askerOf } from "../server/asker.js";
import { sha256 } from "../server/eve.js";
import { cardSrc } from "./cards.js";
import { DAY_MS, json, nothing } from "./site.js";

export const LINK_KEEP_MS = 90 * 86400000, LINK_TOTAL = 20000, LINK_IP_10 = 40, LINK_IP_DAY = 100, LINK_DAY_ALL = 2000; /* 0.17.17 */
/* ---------- 0.17.17: private report links ---------- */
export async function linkMake(request, env) { /* { src: "br=..." } -> { ok, id }: the page then uses ?r=<id> */
  if (request.method !== "POST") return nothing(request);
  if (+(request.headers.get("Content-Length") || 0) > 3000) return json(request, { error: "too_big" }, 413);
  const text = await request.text(); if (text.length > 3000) return json(request, { error: "too_big" }, 413);
  let src = null; try { src = cardSrc(JSON.parse(text).src); } catch (_) { src = null; }
  if (!src) return json(request, { error: "bad_link" }, 400);
  const ip = await sha256("nbo-link:" + askerOf(request));
  const r = await env.ROOMS.get(env.ROOMS.idFromName("__links")).fetch(new Request("https://room/link-put", { method: "POST", headers: { "Content-Type": "application/json", "X-NBO-Link-Ip": ip }, body: JSON.stringify({ src }) }));
  return json(request, await r.json(), r.status);
}
export async function linkRead(request, env, id) { /* a 10-character link code, or the 16-character ID of a Discord card */
  if (request.method !== "GET") return nothing(request);
  const isCard = id.length === 16, r = await env.ROOMS.get(env.ROOMS.idFromName(isCard ? "__cards" : "__links")).fetch(new Request("https://room/" + (isCard ? "card-get" : "link-get") + "?id=" + id));
  if (r.status !== 200) return nothing(request);
  const src = cardSrc((await r.json()).src);
  return src ? json(request, { ok: true, src }) : nothing(request);
}

export const LinkStore = (Base) => class extends Base {
  async links(request, path) { /* 0.17.17: the "__links" store; only reached through linkMake() and linkRead() above */
    const now = Date.now(), st = this.state.storage;
    if (path === "link-get") {
      const id = new URL(request.url).searchParams.get("id") || "", o = /^[A-Za-z0-9]{10}$/.test(id) ? await st.get("l:" + id) : null;
      return o && now - o.at <= LINK_KEEP_MS ? this.out({ src: o.src }) : this.out({ error: "not_found" }, 404);
    }
    let src = ""; try { src = String(JSON.parse(await request.text()).src || ""); } catch (_) { src = ""; }
    if (!src) return this.out({ error: "bad_body" }, 400);
    if (!this.linkSalt) {
      this.linkSalt = await st.get("salt");
      if (!this.linkSalt) { this.linkSalt = [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, "0")).join(""); await st.put("salt", this.linkSalt); }
    }
    const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789", h = await sha256(this.linkSalt + ":" + src);
    let id = ""; for (let i = 0; i < 10; i++) id += A[parseInt(h.slice(i * 4, i * 4 + 4), 16) % 62];
    const old = await st.get("l:" + id);
    if (old && now - old.at <= LINK_KEEP_MS) {
      if (old.src !== src) return this.out({ error: "try_later" }, 503); /* two links, one code: practically impossible, never show the wrong fight */
      if (now - old.at > DAY_MS) await st.put("l:" + id, { src, at: now }); /* still in use: 90 days from now */
      return this.out({ ok: true, id });
    }
    const ip = request.headers.get("X-NBO-Link-Ip") || "none", rl = (this.linkRate = this.linkRate || new Map());
    const hits = (rl.get(ip) || []).filter((t) => now - t < DAY_MS), day = Math.floor(now / DAY_MS);
    let meta = (await st.get("meta")) || { day, n: 0, swept: 0 }; if (meta.day !== day) meta = { ...meta, day, n: 0 };
    if (hits.filter((t) => now - t < 600000).length >= LINK_IP_10 || hits.length >= LINK_IP_DAY || meta.n >= LINK_DAY_ALL) return this.out({ error: "slow_down" }, 429);
    hits.push(now); rl.set(ip, hits); if (rl.size > 2000) rl.delete(rl.keys().next().value);
    if (now - meta.swept > DAY_MS) { await this.sweepLinks(now); meta.swept = now; }
    meta.n++; await st.put("l:" + id, { src, at: now }); await st.put("meta", meta);
    return this.out({ ok: true, id });
  }
  async sweepLinks(now) { /* at most once a day: forget links older than 90 days, then the oldest above LINK_TOTAL */
    const st = this.state.storage, live = []; let after = "";
    for (;;) {
      const page = await st.list({ prefix: "l:", limit: 1000, ...(after ? { startAfter: after } : {}) });
      for (const [k, o] of page) { after = k; if (now - o.at > LINK_KEEP_MS) await st.delete(k); else live.push([k, o.at]); }
      if (page.size < 1000) break;
    }
    live.sort((a, b) => a[1] - b[1]); for (const [k] of live.slice(0, Math.max(0, live.length - LINK_TOTAL))) await st.delete(k);
  }
};
