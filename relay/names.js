/* Names of systems and ships from EVE, with limits so that nobody can make us ask EVE too often. */
import { ESI, UA, okInt, plain } from "./site.js";

export const nameCache = new Map();
export async function esiNames(ids, fetcher) { /* system and ship names from EVE, cached */
  const want = ids.filter((i) => !nameCache.has(i));
  if (want.some((i) => badIds.has(i))) throw Object.assign(new Error("bad id"), { bad: true }); /* 0.17.13: EVE already said no */
  if (want.length) {
    if (!esiBudget(Date.now())) throw Object.assign(new Error("busy"), { busy: true });
    const r = await fetcher(ESI + "/universe/names/?datasource=tranquility", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": UA }, body: JSON.stringify(want) });
    if (r.status === 404) { for (const i of want) badIds.add(i); while (badIds.size > 5000) badIds.delete(badIds.values().next().value); throw Object.assign(new Error("bad id"), { bad: true }); } /* some ID does not exist */
    if (!r.ok) throw new Error("esi " + r.status);
    for (const x of await r.json()) if (x && okInt(x.id, 1, 2147483647)) nameCache.set(+x.id, { name: plain(x.name, 60), cat: String(x.category || "") });
    while (nameCache.size > 5000) nameCache.delete(nameCache.keys().next().value);
  }
  return (id) => nameCache.get(id) || null;
}

/* 0.17.13 (security review S2): a card is only looked up at EVE for REAL systems, never for made-up numbers, and only within the
   address limit, counted BEFORE EVE is asked. EVE blocks a server that makes too many failed requests, which would stop room logins.
   Known space from the map's own system list (ranges, offset from 30000000), plus wormhole space. */
export const CARD_SYS = "1-5333,10141,11392,11407,11672,12505,12547,12715,13410,13489,14971,15042,15305,20141,21392,21407,21672,22505,22547,22715,23410,23489,24971,25042,25305,30141,31392,31407,31672,32505,32547,32715,33410,33489,34971,35042,35305,40141,41392,41407,41672,42505,42547,42715,43410,43489,44971,45042,45305-49,100000,1000001-2604".split(",").map((t) => { const [a, n] = t.split("-").map(Number); return [30000000 + a, 30000000 + a + (n || 0)]; });
export const realSys = (x) => { const v = +x; return Number.isSafeInteger(v) && CARD_SYS.some(([a, b]) => v >= a && v <= b); };
export const CARD_TRY_10 = 30, CARD_ESI_MIN = 30; /* per server copy: tries per address per 10 min (failed ones too); EVE name look-ups per minute */
export const cardTries = new Map(), cardEsi = [], badIds = new Set();
export function cardAllowed(ip, now) { /* false = slow down; counts this try */
  const l = (cardTries.get(ip) || []).filter((t) => now - t < 600000);
  if (l.length >= CARD_TRY_10) { cardTries.set(ip, l); return false; }
  l.push(now); cardTries.set(ip, l); if (cardTries.size > 2000) cardTries.delete(cardTries.keys().next().value);
  return true;
}
export function esiBudget(now) { while (cardEsi.length && now - cardEsi[0] > 60000) cardEsi.shift(); if (cardEsi.length >= CARD_ESI_MIN) return false; cardEsi.push(now); return true; }
