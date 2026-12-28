/* The report read aloud: recordings that were made outside this server are kept here (Workers KV) and played by anybody who has the report. */
import { askerOf } from "../server/asker.js";
import { cors, reply } from "./site.js";

/* In the store:  "v:<key>" = { jarvis: { m: made (ms), s: seconds, b: [[t, [[sentence, from s, to s], ...]], ...] }, ... }   t = minutes into the report
                  "s:<key>:<who>" = the mp3        "p:<sha256 of a pass>" = who may put recordings in, for a day at most (written by the lead, never by this server)
   <key> is made by the page from the number of every kill in the report and the side it is on. A recording holds nothing the public killmails do not say. It is
   never played over other facts than the ones it tells. A recording that nobody makes again goes away after KEEP_S. */
export const READERS = ["jarvis", "wednesday", "friday", "wizard", "correspondent"], KEEP_S = 200 * 86400, MAX_SOUND = 2000000, MAX_WORDS = 120000;
const KEY = /^[0-9a-f]{32}$/, asks = new Map(), ASKS_10 = 120; /* questions of one address in ten minutes, per server copy: a listener needs two or three */

export function tooMany(request) {
  const t = Date.now(), ip = askerOf(request); if (asks.size > 2000) asks.clear();
  const mine = (asks.get(ip) || []).filter((x) => t - x < 600000); if (mine.length >= ASKS_10) return true; mine.push(t); asks.set(ip, mine); return false;
}
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
async function mayPut(request, KV) { /* the pass itself is never stored, only its fingerprint, and Cloudflare forgets it after its time */
  const a = request.headers.get("Authorization") || "", t = a.toLowerCase().startsWith("bearer ") ? a.slice(7).trim() : "";
  return t.length >= 32 && !!(await KV.get("p:" + hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))));
}
/* only what a recording needs, and only as text and numbers */
export function clean(v) {
  const out = {}, num = (x, a, b) => typeof x === "number" && x >= a && x <= b;
  for (const who of READERS) { const r = v && v[who]; if (!r) continue;
    if (!num(r.m, 1, 1e14) || !num(r.s, 1, 600) || !Array.isArray(r.b) || !r.b.length || r.b.length > 60) return null;
    const b = []; for (const x of r.b) { if (!Array.isArray(x) || !num(x[0], -1, 1e6) || !Array.isArray(x[1]) || !x[1].length || x[1].length > 20) return null; const l = []; for (const y of x[1]) { if (!Array.isArray(y) || typeof y[0] !== "string" || y[0].length > 400 || !num(y[1], 0, 600) || !num(y[2], y[1], 600)) return null; l.push([y[0], y[1], y[2]]); } b.push([x[0], l]); }
    out[who] = { m: r.m, s: r.s, b }; }
  return Object.keys(out).length ? out : null;
}
function part(request, buf) { /* a phone asks for a sound in pieces; without a proper answer to that an iPhone plays nothing */
  const n = buf.byteLength, h = { "Content-Type": "audio/mpeg", "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=31536000, immutable", ...cors(request) }, r = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("Range") || "");
  if (!r || (!r[1] && !r[2])) return new Response(buf, { status: 200, headers: { ...h, "Content-Length": String(n) } });
  const a = r[1] ? +r[1] : Math.max(0, n - +r[2]), b = r[1] && r[2] ? Math.min(+r[2], n - 1) : n - 1;
  if (a >= n || b < a) return new Response(null, { status: 416, headers: { ...h, "Content-Range": "bytes */" + n } });
  return new Response(buf.slice(a, b + 1), { status: 206, headers: { ...h, "Content-Range": "bytes " + a + "-" + b + "/" + n, "Content-Length": String(b - a + 1) } });
}
export async function voice(request, env, path) {
  const KV = env.VOICE, [key, file = ""] = path.slice("/api/v1/voice/".length).split("/"), who = READERS.find((w) => file === w + ".mp3"), no = (e, s) => reply(request, { error: e }, s);
  if (!KEY.test(key) || (file && !who)) return no("not_found", 404);
  if (tooMany(request)) return no("busy", 429);
  if (!KV) return who ? no("not_found", 404) : reply(request, { voices: {} }, 200, 60); /* a server without the store: no recordings, no fault */
  if (request.method === "GET" && !who) return reply(request, { voices: (await KV.get("v:" + key, "json")) || {} }, 200, 60);
  if (request.method === "GET") { const s = await KV.get("s:" + key + ":" + who, "arrayBuffer"); return s ? part(request, s) : no("not_found", 404); }
  if (request.method !== "PUT") return no("method_not_allowed", 405);
  if (!await mayPut(request, KV)) return no("not_allowed", 403);
  const body = await request.arrayBuffer();
  if (who) { const b = new Uint8Array(body); if (b.length < 1000 || b.length > MAX_SOUND || !((b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0))) return no("bad_sound", 400); await KV.put("s:" + key + ":" + who, body, { expirationTtl: KEEP_S }); return reply(request, { ok: true, bytes: b.length }); }
  if (body.byteLength > MAX_WORDS) return no("too_long", 400);
  let v = null; try { v = clean(JSON.parse(new TextDecoder().decode(body))); } catch (_) { /* not JSON */ } if (!v) return no("bad_words", 400);
  v = { ...((await KV.get("v:" + key, "json")) || {}), ...v }; /* the other presenters of this report stay */ await KV.put("v:" + key, JSON.stringify(v), { expirationTtl: KEEP_S }); return reply(request, { ok: true, voices: Object.keys(v) });
}
