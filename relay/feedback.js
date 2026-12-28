/* The "__feedback" store: notes from pilots. */
import { isOwner } from "../server/access.js";
import { askerOf } from "../server/asker.js";
import { sha256 } from "../server/eve.js";
import { pilotOf } from "./login.js";
import { repId } from "./reports.js";
import { bodyOf, nothing, okInt, passOn, plain, tooBig } from "./site.js";

export const FB_KEEP_MS = 90 * 86400000, FB_TOTAL = 300, FB_DAY_ALL = 100, FB_IP_10 = 3, FB_IP_DAY = 20, FB_TEXT = 1000; /* 0.17.7 */

/* ---------- 0.17.7: pilot feedback ---------- */
export async function feedback(request, env, fetcher) {
  const who = await pilotOf(request, env, fetcher).catch(() => null); /* works without a login too */
  const admin = isOwner(who, env);
  const q = new URL(request.url).searchParams, del = q.get("del") || "";
  if (request.method === "GET" || del) { if (!admin) return nothing(request); }
  else if (request.method !== "POST") return nothing(request);
  const body = await bodyOf(request, 4000); if (body === null) return tooBig(request);
  const ip = await sha256("nbo-fb:" + askerOf(request));
  const path = request.method === "GET" ? "fb-list" : del ? "fb-del?id=" + encodeURIComponent(del) : "fb-add";
  const stub = env.ROOMS.get(env.ROOMS.idFromName("__feedback"));
  const r = await stub.fetch(new Request("https://room/" + path, { method: request.method, headers: { "Content-Type": "application/json", "X-NBO-Fb-Who": who ? JSON.stringify(who) : "", "X-NBO-Fb-Ip": ip }, body: request.method === "POST" ? body : undefined }));
  return passOn(request, r);
}

export const FeedbackStore = (Base) => class extends Base {
  async feedback(request, path) { /* 0.17.7: the "__feedback" store; only reached through feedback() above */
    const now = Date.now(), url = new URL(request.url);
    const all = (await this.state.storage.get("fbidx")) || [], fresh = all.filter(([, at]) => now - at <= FB_KEEP_MS);
    if (path === "fb-add") for (const [x, at] of all) if (now - at > FB_KEEP_MS) await this.state.storage.delete("fb:" + x); /* forgotten after 90 days */
    if (path === "fb-list") {
      const notes = [];
      for (const [id] of fresh.slice().reverse()) { const n = await this.state.storage.get("fb:" + id); if (n) notes.push({ id, ...n }); }
      return this.out({ ok: true, notes });
    }
    if (path === "fb-del") {
      const id = url.searchParams.get("id") || "";
      if (!/^[A-Za-z0-9_-]{16}$/.test(id) || !fresh.some(([x]) => x === id)) return this.out({ error: "not_found" }, 404);
      await this.state.storage.delete("fb:" + id); await this.state.storage.put("fbidx", fresh.filter(([x]) => x !== id));
      return this.out({ ok: true });
    }
    let b; try { b = JSON.parse(await request.text() || "{}"); } catch (_) { return this.out({ error: "bad_body" }, 400); }
    const text = String((b && b.text) || "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").trim().slice(0, FB_TEXT);
    if (text.length < 2) return this.out({ error: "empty" }, 400);
    const ip = request.headers.get("X-NBO-Fb-Ip") || "none", rl = (this.fbRate = this.fbRate || new Map());
    const hits = (rl.get(ip) || []).filter((t) => now - t < 86400000);
    let who = null; try { who = JSON.parse(request.headers.get("X-NBO-Fb-Who") || "null"); } catch (_) { who = null; }
    const anon = !who, day = fresh.filter((e) => e[2] && now - e[1] < 86400000).length; /* 0.17.16 (S12): the day limit counts notes without a name only */
    if (hits.filter((t) => now - t < 600000).length >= FB_IP_10 || hits.length >= FB_IP_DAY || (anon && day >= FB_DAY_ALL)) return this.out({ error: "slow_down" }, 429);
    hits.push(now); rl.set(ip, hits); if (rl.size > 2000) rl.delete(rl.keys().next().value);
    const note = { at: now, text, page: plain(b.page, 20), ver: /^\d+\.\d+\.\d+$/.test(String(b.ver || "")) ? String(b.ver) : "", name: who ? plain(who.name, 40) : "", cid: who && okInt(who.id, 1, 2147483647) ? +who.id : 0 };
    const id = repId(), idx = fresh;
    while (idx.length >= FB_TOTAL) { let j = idx.findIndex((e) => e[2]); if (j < 0) j = 0; const [old] = idx.splice(j, 1)[0]; await this.state.storage.delete("fb:" + old); } /* 0.17.16 (S12): notes without a name go first */
    idx.push(anon ? [id, now, 1] : [id, now]);
    await this.state.storage.put("fb:" + id, note); await this.state.storage.put("fbidx", idx);
    return this.out({ ok: true });
  }
};
