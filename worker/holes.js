/* Open Thera and Turnur holes, from EVE-Scout's public list (Signal Cartel's scouts). Read only when a pilot's map asks and ours is 5 minutes old, which is how long
   EVE-Scout itself keeps an answer: one reader for the whole corporation, and no pilot's address goes there. Only numbers and short codes are kept, never their words. */
import { USER_AGENT, fault } from "./site.js";
import { stateGet, stateSet } from "./store.js";

export const HOLES_URL = "https://api.eve-scout.com/v2/public/signatures", HOLES_MS = 300000, HOLES_RETRY = 60000;
const HUBS = [31000005, 30002086], SIZE = { small: "s", medium: "m", large: "l", xlarge: "x", capital: "c" };
const code = (v, form) => (typeof v === "string" && form.test(v) ? v : "");
/* each: [hub (Thera or Turnur), hole type, signature in the hub, the system at the other end, signature there, when it closes (ms), size s m l x c] */
export function readHoles(list, now) {
  if (!Array.isArray(list)) throw new Error("not a list");
  const out = [];
  for (const h of list.slice(0, 500)) {
    if (!h || typeof h !== "object" || h.signature_type !== "wormhole") continue;
    const hub = Number(h.out_system_id), sys = Number(h.in_system_id), end = Date.parse(h.expires_at);
    if (!HUBS.includes(hub) || !Number.isInteger(sys) || sys < 30000000 || sys >= 32000000 || sys === hub || !(end > now) || end > now + 4 * 86400000) continue; /* the far side is not known yet, or it is closed */
    out.push([hub, code(h.wh_type, /^[A-Z]\d{3}$/), code(h.out_signature, /^[A-Z]{3}-\d{3}$/), sys, code(h.in_signature, /^[A-Z]{3}-\d{3}$/), end, SIZE[h.max_ship_size] || ""]);
  }
  return out;
}
export async function holes(env) { /* { at: when EVE-Scout was read, holes }; at 0 = never. When it cannot be read the last list stays, with its own time, and it is tried again a minute later */
  const db = env.DB, now = Date.now(), had = JSON.parse(await stateGet(db, "holes") || "null") || { at: 0, holes: [] };
  if (now - had.at < HOLES_MS || now - (had.tried || 0) < HOLES_RETRY) return tidy(had, now);
  let v;
  try {
    const r = await fetch(HOLES_URL, { headers: { Accept: "application/json", "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error("HTTP " + r.status);
    const text = await r.text(); if (text.length > 1000000) throw new Error("too long");
    v = { at: now, holes: readHoles(JSON.parse(text), now) };
  } catch (e) { fault("holes", e); v = { ...had, tried: now }; }
  try { await stateSet(db, "holes", JSON.stringify(v)); } catch (e) { fault("holes", e); } /* no writes left today: this copy of the server still remembers it for a minute */
  return tidy(v, now);
}
const tidy = (v, now) => ({ at: v.at, holes: v.holes.filter((h) => h[5] > now) });
