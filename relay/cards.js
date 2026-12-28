/* The "__cards" store: the small page and picture Discord shows for a report link. */
import { isOwner } from "../server/access.js";
import { askerOf } from "../server/asker.js";
import { sha256 } from "../server/eve.js";
import { pilotOf } from "./login.js";
import { cardAllowed, esiNames, realSys } from "./names.js";
import { SITE, b64d, esc, json, nothing, okInt, passOn, reportPage } from "./site.js";

export const CARD_KEEP_MS = 90 * 86400000, CARD_TOTAL = 5000, CARD_IP_10 = 20, CARD_IP_DAY = 50, CARD_DAY_ALL = 3000; /* 0.17.12 */
export const CARD_IMG_MAX = 350000, CARD_IMG_TOTAL = 1500, CARD_IMG_DAY_ALL = 300, CARD_IMG_IP_DAY = 5; /* 0.17.16 (S1 option B): 5 new pictures a day per address */ /* 0.17.12: card pictures (JPEG 1200x630 drawn by the report page) */

/* ---------- 0.17.12: Discord link cards for battle reports ---------- */
/* The same headline and number format as the report page, so the card and the page agree. */
export const CARD_PUN = { win: (m) => ['We took ' + m, m + ': came, saw, bridged', 'Bridge over troubled ' + m, 'Black Ops at ' + m + ', no returns', m + ' got the Northern treatment', 'Dark night at ' + m + ' (ours)'], big: (m) => ['A massacre at ' + m, m + ' will be needing a new paint job', 'Closed for repairs: ' + m, 'Nothing but wrecks at ' + m], brawl: (m) => ['A brawl at ' + m, 'Handbags at dawn in ' + m, m + ': it got spicy'], bad: (m) => ['Rough night at ' + m, m + ' did not go to plan', 'We do not talk about ' + m, 'Lessons were learned at ' + m], quiet: (m) => ['Quiet at ' + m, 'Nothing to see at ' + m + ' (that is the point)'] };
export const cardHue = (t) => { let h = 0; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
export const cardIsk = (m) => (m >= 1000 ? (m / 1000).toFixed(2) + 'b' : Math.round(m) + 'm');
export function cardSrc(t) { /* where the card sends a reader: only the three report link kinds, nothing else */
  /* 0.17.15: also roam=<start>-<end>-<pilot ids> (Follow me). May end with &all=1 (kill-window links only: kills without us added) and &s=<group>:<A|B|C>,... (sides moved by hand, up to 60). 0.17.32: and &corp=1 (our corporation alone) */
  const m = /^(rep|zk|br|roam)=([^&]+)(&all=1)?(&s=\d{5,12}:[ABC](?:,\d{5,12}:[ABC]){0,59})?(&corp=1)?$/.exec(String(t || "")); if (!m) return null;
  const ok = m[1] === "rep" ? /^[A-Za-z0-9_-]{16}$/ : m[1] === "zk" ? /^(k\d{3,12}|3\d{7}-\d{12})$/ : m[1] === "roam" ? /^\d{9,11}-\d{9,11}-\d{6,12}(\.\d{6,12}){0,59}$/ : /^\d{9,11}-\d{9,11}-[\d.]{0,400}$/;
  if (m[3] && m[1] !== "br") return null;
  return ok.test(m[2]) ? m[1] + "=" + m[2] + (m[3] || "") + (m[4] || "") + (m[5] || "") : null;
}
export function cleanCard(b) {
  if (!b || typeof b !== "object") return null;
  const src = cardSrc(b.src), num = (x, hi) => (Number.isFinite(+x) && +x >= 0 && +x <= hi ? Math.round(+x * 100) / 100 : null);
  const sys = Array.isArray(b.sys) ? [...new Set(b.sys.filter(realSys).map(Number))].slice(0, 4) : []; /* 0.17.13: real systems only */
  const t0 = +b.t0, k = num(b.k, 1e9), l = num(b.l, 1e9);
  if (!src || !sys.length || !okInt(t0, 1041379200, Math.floor(Date.now() / 1000) + 86400) || k === null || l === null) return null;
  const nk = okInt(b.nk, 0, 5000) ? +b.nk : 0, nl = okInt(b.nl, 0, 5000) ? +b.nl : 0, nd = okInt(b.nd, 0, 10000) ? Math.max(+b.nd, nk + nl) : nk + nl;
  let best = null; if (b.best) { if (!okInt(b.best.type, 1, 999999) || num(b.best.isk, 1e9) === null) return null; best = { type: +b.best.type, isk: num(b.best.isk, 1e9) }; } /* 0.17.13: a bad ship number is refused, not dropped */
  return { src, sys, t0, k, l, nk, nl, nd, best, ...(best && b.loss === true ? { loss: true } : {}) }; /* 0.17.16: best is our biggest loss */
}
export async function card(request, env, fetcher) {
  const q = new URL(request.url).searchParams, del = q.get("del") || "";
  if (request.method === "GET" || del) { /* 0.17.16 (S1): the page Admin lists card pictures and deletes one */
    const who = await pilotOf(request, env, fetcher).catch(() => null); /* works without a login too */
    if (!isOwner(who, env) || (del && request.method !== "POST")) return nothing(request);
    const r = await env.ROOMS.get(env.ROOMS.idFromName("__cards")).fetch(new Request("https://room/" + (del ? "card-del?id=" + encodeURIComponent(del) : "card-list")));
    return passOn(request, r);
  }
  if (request.method !== "POST") return nothing(request);
  const LIM = 2000 + Math.ceil(CARD_IMG_MAX * 4 / 3) + 100;
  if (+(request.headers.get("Content-Length") || 0) > LIM) return json(request, { error: "too_big" }, 413);
  const text = await request.text(); if (text.length > LIM) return json(request, { error: "too_big" }, 413);
  let c, raw = null; try { raw = JSON.parse(text); c = cleanCard(raw); } catch (_) { c = null; }
  if (!c) return json(request, { error: "bad_card" }, 400);
  const ip = await sha256("nbo-card:" + askerOf(request));
  if (!cardAllowed(ip, Date.now())) return json(request, { error: "slow_down" }, 429); /* 0.17.13: counted before EVE is asked */
  let nm; try { nm = await esiNames([...c.sys, ...(c.best ? [c.best.type] : [])], fetcher); } catch (e) { return e && e.bad ? json(request, { error: "bad_card" }, 400) : e && e.busy ? json(request, { error: "slow_down" }, 429) : json(request, { error: "eve_unreachable" }, 503); }
  const sysN = c.sys.map((i) => nm(i)).filter((x) => x && x.cat === "solar_system").map((x) => x.name);
  if (sysN.length !== c.sys.length) return json(request, { error: "bad_card" }, 400);
  const ship = c.best ? nm(c.best.type) : null; if (c.best && !(ship && ship.cat === "inventory_type")) return json(request, { error: "bad_card" }, 400);
  const out = { ...c, sysN, shipN: ship ? ship.name : "" }, img = cardJpeg(raw && raw.img);
  const r = await env.ROOMS.get(env.ROOMS.idFromName("__cards")).fetch(new Request("https://room/card-put", { method: "POST", headers: { "Content-Type": "application/json", "X-NBO-Card-Ip": ip }, body: JSON.stringify({ card: out, img: img ? raw.img : "" }) })); /* the checked base64 as sent */
  const j = await r.json(); if (j && j.id) j.url = (SITE.cards || new URL(request.url).origin) + "/b/" + j.id; /* 0.17.33: links in Discord carry our own address */
  return json(request, j, r.status);
}
export function cardJpeg(t) { /* a 1200x630 baseline or progressive JPEG, whole, up to CARD_IMG_MAX bytes; anything else gives null */
  if (typeof t !== "string" || !t || t.length > Math.ceil(CARD_IMG_MAX * 4 / 3) + 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(t)) return null;
  let u; try { u = b64d(t); } catch (_) { return null; }
  if (u.length < 200 || u.length > CARD_IMG_MAX || u[0] !== 0xff || u[1] !== 0xd8 || u[u.length - 2] !== 0xff || u[u.length - 1] !== 0xd9) return null;
  for (let i = 2; i + 9 < u.length;) {
    if (u[i] !== 0xff) return null;
    const m = u[i + 1], len = (u[i + 2] << 8) | u[i + 3];
    if (m === 0xc0 || m === 0xc1 || m === 0xc2) { const h = (u[i + 5] << 8) | u[i + 6], w = (u[i + 7] << 8) | u[i + 8]; return w === 1200 && h === 630 ? u : null; }
    if (m === 0xd9 || m === 0xda) return null; i += 2 + len;
  }
  return null;
}
export function cardHtml(c, self, id) {
  const ms = c.sysN[0], eff = c.k + c.l > 0 ? Math.round(100 * c.k / (c.k + c.l)) : 0;
  const kind = !c.nd ? "quiet" : !c.nk ? "bad" : eff >= 75 ? "big" : eff >= 55 ? "win" : eff >= 45 ? "brawl" : "bad", list = CARD_PUN[kind](ms);
  const head = list[cardHue(ms + c.t0) * 7 % list.length], d = new Date(c.t0 * 1000).toISOString();
  const pl = (n, w) => n + " " + w + (n === 1 ? "" : "s");
  const desc = ["Destroyed " + cardIsk(c.k) + " · Lost " + cardIsk(c.l) + " · " + eff + "% ISK win rate",
    c.best && c.shipN ? (c.loss ? "Lossmail of the night: " : "Kill of the night: ") + c.shipN + " (" + cardIsk(c.best.isk) + ")" : "",
    pl(c.nk, "kill") + ", " + c.nl + (c.nl === 1 ? " loss" : " losses") + " · " + c.sysN.join(" → ") + " · " + d.slice(0, 10) + " " + d.slice(11, 16) + " EVE"].filter(Boolean).join("\n");
  const go = reportPage() + "?" + (/^rep=[A-Za-z0-9_-]{16}$/.test(c.src) ? c.src : "r=" + id), pic = !!c.img, img = pic ? self + ".jpg" : c.best ? "https://images.evetech.net/types/" + c.best.type + "/render?size=512" : "https://images.evetech.net/corporations/98335809/logo?size=256";
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>' + esc(head) + ' · NØRTH-BLACK-OPS</title>' +
    '<meta property="og:site_name" content="NØRTH-BLACK-OPS battle report"><meta property="og:type" content="website">' +
    '<meta property="og:title" content="' + esc(head) + '">' + (pic ? '' : '<meta property="og:description" content="' + esc(desc) + '">') + /* with the picture, the numbers are in it */
    '<meta property="og:url" content="' + esc(self) + '"><meta property="og:image" content="' + esc(img) + '">' +
    (pic ? '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:type" content="image/jpeg"><meta name="twitter:card" content="summary_large_image">' : c.best ? '<meta property="og:image:width" content="512"><meta property="og:image:height" content="512"><meta name="twitter:card" content="summary_large_image">' : '<meta name="twitter:card" content="summary">') +
    '<meta name="theme-color" content="' + (eff >= 55 ? "#4fd1e8" : eff >= 45 ? "#ffb454" : "#ff5d5d") + '">' +
    '<meta http-equiv="refresh" content="0;url=' + esc(go) + '"><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
    '<body style="background:#05080d;color:#e8f6fa;font:16px system-ui,sans-serif;padding:24px"><p>Opening the battle report… <a style="color:#4fd1e8" href="' + esc(go) + '">Open it</a></p></body></html>';
}
export async function cardImage(request, env, id) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("", { status: 405 });
  const r = await env.ROOMS.get(env.ROOMS.idFromName("__cards")).fetch(new Request("https://room/card-img?id=" + id));
  if (r.status !== 200) return new Response("", { status: 404, headers: { "Cache-Control": "no-store" } });
  const u = b64d((await r.json()).img);
  return new Response(request.method === "HEAD" ? null : u, { status: 200, headers: { "Content-Type": "image/jpeg", "Content-Length": String(u.length), "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" } });
}
export async function cardPage(request, env, id) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("", { status: 405 });
  const r = await env.ROOMS.get(env.ROOMS.idFromName("__cards")).fetch(new Request("https://room/card-get?id=" + id));
  const H = { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; img-src https:; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'", "X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
  if (r.status !== 200) return new Response('<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Report link expired · NØRTH-BLACK-OPS</title></head><body><p>This battle report link has expired or does not exist. <a href="' + reportPage() + '">Open the report page</a></p></body></html>', { status: 404, headers: { ...H, "Cache-Control": "no-store" } });
  const c = await r.json(), self = new URL(request.url).origin + "/b/" + id;
  return new Response(request.method === "HEAD" ? null : cardHtml(c, self, id), { status: 200, headers: { ...H, "Cache-Control": "public, max-age=3600" } });
}

export const CardStore = (Base) => class extends Base {
  async cards(request, path) { /* 0.17.12: the "__cards" store; only reached through card() and cardPage() above */
    const now = Date.now();
    if (path === "card-get") {
      const id = new URL(request.url).searchParams.get("id") || "";
      const c = /^[A-Za-z0-9_-]{16}$/.test(id) ? await this.state.storage.get("card:" + id) : null;
      if (!c || now - c.at > CARD_KEEP_MS) return this.out({ error: "not_found" }, 404);
      return this.out(c);
    }
    if (path === "card-img") {
      const id = new URL(request.url).searchParams.get("id") || "", c = /^[A-Za-z0-9_-]{16}$/.test(id) ? await this.state.storage.get("card:" + id) : null;
      const img = c && c.img && now - c.at <= CARD_KEEP_MS ? await this.state.storage.get("img:" + id) : null;
      return img ? this.out({ img }) : this.out({ error: "not_found" }, 404);
    }
    if (path === "card-list") { /* 0.17.16: newest 100 cards with a picture, for the page Admin */
      const ii = ((await this.state.storage.get("iidx")) || []).filter(([, at]) => now - at <= CARD_KEEP_MS).slice(-100).reverse(), cards = [];
      for (const [x, at] of ii) { const o = await this.state.storage.get("card:" + x); if (o && o.img) cards.push({ id: x, at, src: o.src, sysN: o.sysN, shipN: o.shipN, k: o.k, l: o.l, loss: !!o.loss }); }
      return this.out({ ok: true, cards });
    }
    if (path === "card-del") { /* the picture goes; the card stays and shows the ship picture */
      const id = new URL(request.url).searchParams.get("id") || "", o = /^[A-Za-z0-9_-]{16}$/.test(id) ? await this.state.storage.get("card:" + id) : null;
      if (!o || !o.img) return this.out({ error: "not_found" }, 404);
      o.img = false; await this.state.storage.put("card:" + id, o); await this.state.storage.delete("img:" + id);
      await this.state.storage.put("iidx", ((await this.state.storage.get("iidx")) || []).filter(([x]) => x !== id));
      return this.out({ ok: true });
    }
    let c, pic; try { const b = JSON.parse(await request.text()); c = b.card; pic = typeof b.img === "string" && b.img ? b.img : ""; } catch (_) { return this.out({ error: "bad_body" }, 400); }
    if (!c || typeof c !== "object") return this.out({ error: "bad_body" }, 400);
    delete c.at; delete c.img; const id = (await sha256("nbo-card:" + JSON.stringify(c))).slice(0, 16); /* the same numbers give the same card */
    const ip = request.headers.get("X-NBO-Card-Ip") || "none", pr = (this.picRate = this.picRate || new Map());
    const addImg = async (card) => { /* keep at most CARD_IMG_TOTAL pictures and CARD_IMG_DAY_ALL new ones a day; a card without one shows the ship */
      if (!pic) return card;
      const ph = (pr.get(ip) || []).filter((t) => now - t < 86400000); if (ph.length >= CARD_IMG_IP_DAY) return card; /* 0.17.16 (S1) */
      ph.push(now); pr.set(ip, ph); if (pr.size > 2000) pr.delete(pr.keys().next().value);
      const ii = (await this.state.storage.get("iidx")) || [], live = []; for (const [x, at] of ii) { if (now - at <= CARD_KEEP_MS && x !== id) live.push([x, at]); }
      if (live.filter(([, at]) => now - at < 86400000).length >= CARD_IMG_DAY_ALL) return card;
      while (live.length >= CARD_IMG_TOTAL) { const [x] = live.shift(); await this.state.storage.delete("img:" + x); const o = await this.state.storage.get("card:" + x); if (o) { o.img = false; await this.state.storage.put("card:" + x, o); } }
      live.push([id, now]); await this.state.storage.put("img:" + id, pic); await this.state.storage.put("iidx", live);
      return { ...card, img: true };
    };
    const old = await this.state.storage.get("card:" + id);
    if (old && now - old.at <= CARD_KEEP_MS) { if (!old.img && pic) await this.state.storage.put("card:" + id, await addImg(old)); return this.out({ ok: true, id }); }
    const rl = (this.cardRate = this.cardRate || new Map());
    const all = (await this.state.storage.get("cidx")) || [], idx = all.filter(([, at]) => now - at <= CARD_KEEP_MS);
    for (const [x, at] of all) if (now - at > CARD_KEEP_MS) { await this.state.storage.delete("card:" + x); await this.state.storage.delete("img:" + x); } /* forgotten after 90 days */
    const hits = (rl.get(ip) || []).filter((t) => now - t < 86400000), day = idx.filter(([, at]) => now - at < 86400000).length;
    if (hits.filter((t) => now - t < 600000).length >= CARD_IP_10 || hits.length >= CARD_IP_DAY || day >= CARD_DAY_ALL) return this.out({ error: "slow_down" }, 429);
    hits.push(now); rl.set(ip, hits); if (rl.size > 2000) rl.delete(rl.keys().next().value);
    while (idx.length >= CARD_TOTAL) { /* 0.17.16 (S5): cards of saved reports (rep=) go last */
      let j = idx.findIndex((e) => !e[2]); if (j < 0) j = 0; const [x] = idx.splice(j, 1)[0];
      await this.state.storage.delete("card:" + x); await this.state.storage.delete("img:" + x); }
    idx.push(/^rep=/.test(String(c.src)) ? [id, now, 1] : [id, now]);
    await this.state.storage.put("card:" + id, await addImg({ ...c, at: now })); await this.state.storage.put("cidx", idx);
    return this.out({ ok: true, id });
  }
};
