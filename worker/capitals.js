/* Pilots who kill with a capital ship: who, where, when, in what, and what they went for. Public killmails only. Read by Hunters, FCs and Admins (ability "capitals").
   One row of text per day (EVE time), added to as the kills come in: 30 days are 30 rows to read, and no reading of the kill store is needed. */
export const CAP_GANG = 15, CAP_DAYS = 90, CAP_MOST = 5000; /* a fleet of capitals says nothing about whom one pilot would take on; days kept; kills a day at most */
/* carriers, dreadnoughts (lancers too), force auxiliaries, supercarriers, titans: the same as in data/ships.json (the worker test compares them) */
export const CAPS = new Set([671, 3514, 3764, 11567, 19720, 19722, 19724, 19726, 22852, 23757, 23773, 23911, 23913, 23915, 23917, 23919, 24483, 37604, 37605, 37606, 37607, 42124, 42125, 42126, 42241, 42242, 42243, 45645, 45647, 45649,
  52907, 73787, 73790, 73792, 73793, 77281, 77283, 77284, 77288, 78576, 87381]);
/* the same kinds flown by nobody: EVE's groups of non-player ships with Dreadnought, Carrier or Titan in the name (EVE's own data, 30 Dec 2026) */
export const NPC_CAPS = new Set([27717, 27719, 27720, 27721, 36848, 37461, 37462, 37463, 37464, 37465, 37466, 37467, 37468, 37470, 37471, 40637, 40671, 40729, 41396, 41397, 41398, 41399, 41400, 41401, 45470, 45471, 45472, 45474, 46653, 46654,
  47180, 47181, 60942, 60943, 61292, 63154, 64346, 77019, 77183, 77184, 77185, 87232, 87243, 87244, 87245, 88154, 88613]);
const PODS = new Set([670, 33328]);
/* [kill, time (s), system, pilot (0 = no player), his ship, ship lost, worth in millions, pilots on the kill, his corporation, his alliance] */
export function capRows(doc, own = {}) { /* own = { corp, ally }: our own pilots are left out */
  const k = doc && (doc.killmail || doc.esi || doc); if (!k || !k.killmail_id || !k.killmail_time || !k.solar_system_id) return [];
  const v = k.victim || {}, z = doc.zkb || k.zkb || {}, A = Array.isArray(k.attackers) ? k.attackers : [], P = A.filter((a) => a.character_id), lost = +v.ship_type_id || 0;
  if (!v.character_id || !lost || PODS.has(lost)) return []; /* a structure, or a pod: the ship before it says it all */
  const row = (c, x) => [+k.killmail_id, Math.floor(Date.parse(k.killmail_time) / 1000), +k.solar_system_id, c, +x.ship_type_id, lost, Math.round((+z.totalValue || 0) / 1e5) / 10, P.length, c ? +x.corporation_id || 0 : 0, c ? +x.alliance_id || 0 : 0];
  const ours = (x) => (own.corp && +x.corporation_id === own.corp) || (own.ally && +x.alliance_id === own.ally), npc = A.find((a) => !a.character_id && NPC_CAPS.has(+a.ship_type_id));
  return [...(P.length <= CAP_GANG ? P.filter((a) => CAPS.has(+a.ship_type_id) && !ours(a)).map((a) => row(+a.character_id, a)) : []), ...(npc ? [row(0, npc)] : [])];
}
export function capStmt(db, rows, now) { /* one statement, however many days */
  const days = new Map(), first = Math.floor(now / 86400000) - CAP_DAYS;
  for (const r of rows) { const d = Math.floor(r[1] / 86400); if (d > first && r[1] < now / 1000 + 3600) days.set(d, [...(days.get(d) || []), r]); }
  if (!days.size) return null;
  return db.prepare("INSERT INTO cap_day(day,n,data) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]') FROM json_each(?) WHERE true " +
    "ON CONFLICT(day) DO UPDATE SET n=n+excluded.n,data=substr(data,1,length(data)-1)||','||substr(excluded.data,2) WHERE cap_day.n<" + CAP_MOST).bind(JSON.stringify([...days].map(([d, l]) => [d, l.length, l])));
}
export async function capitals(db, days) { /* as text: nothing is taken apart here */
  const from = Math.floor(Date.now() / 86400000) - days + 1, l = (await db.prepare("SELECT data FROM cap_day WHERE day>=? ORDER BY day").bind(from).all()).results || [];
  return '{"at":' + Date.now() + ',"days":' + days + ',"rows":[' + l.map((r) => r.data.slice(1, -1)).filter(Boolean).join(",") + "]}";
}
