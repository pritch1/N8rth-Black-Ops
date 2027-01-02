/* Smartbombs: pilots who kill others with them, and where (0.17.28). A killmail names the weapon of every attacker and the spot where the victim died; zKillboard adds what
   lies nearest to that spot, which at a gate camp is the gate. The page asks EVE where that gate is and measures. Public killmails only; our own pilots are left out.
   One row of text with the last two days, read and written only when such a kill comes in: a few hundred a day. */
import { stateGet, stateStmt } from "./store.js";

export const BOMB_KEEP = 172800, BOMB_MOST = 1500, BOMB_PILOTS = 10; /* seconds and kills kept; pilots named per kill */
/* EVE's item group "Smart Bomb" (72), from EVE's own data, 2 Jan 2027 */
export const SMART = new Set([
  1547, 1549, 1551, 1553, 1557, 1559, 1563, 1565, 3897, 3899, 3901, 3903, 3907, 3909, 3913, 3915, 3937, 3939, 3941, 3943, 3947, 3949, 3953, 3955, 3977, 3979, 3981, 3983, 3987, 3989, 3993, 3995, 9668, 9670, 9678, 9680, 9702, 9706,
  9728, 9734, 9744, 9750, 9762, 9772, 9784, 9790, 9800, 9808, 14188, 14190, 14192, 14194, 14196, 14198, 14200, 14202, 14204, 14206, 14208, 14210, 14212, 14214, 14218, 14220, 14222, 14224, 14226, 14228, 14544, 14546, 14548, 14550,
  14692, 14694, 14696, 14698, 14784, 14786, 14788, 14790, 14792, 14794, 14796, 14798, 15152, 15154, 15156, 15158, 15405, 15925, 15927, 15929, 15931, 15933, 15935, 15937, 15939, 15941, 15943, 15945, 15947, 15949, 15951, 15953,
  15955, 15957, 15959, 15961, 15963, 21532, 21534, 21536, 21538, 23864, 23866, 23868, 28545, 28550, 28557, 84434, 84435, 84436, 84437, 84438, 84439, 84440, 84441, 84442, 84443, 84444, 84445, 84495, 84496, 84497, 84498, 84499,
  84500, 84740]);
const num = (v) => (Number.isFinite(+v) ? Math.round(+v) : 0);
/* [kill, time (s), system, what is nearest (a gate is 50000000 to 59999999), x, y, z of the victim (m), victim, his ship, worth in millions, pilots on the kill, [[pilot, ship, corporation, alliance], ...]] */
export function bombRow(doc, own = {}) { /* own = { corp, ally } */
  const k = doc && (doc.killmail || doc.esi || doc); if (!k || !k.killmail_id || !k.killmail_time || !k.solar_system_id) return null;
  const v = k.victim || {}, z = doc.zkb || k.zkb || {}, p = v.position || {}, A = Array.isArray(k.attackers) ? k.attackers : []; if (!v.character_id) return null;
  const by = A.filter((a) => a.character_id && SMART.has(+a.weapon_type_id) && !((own.corp && +a.corporation_id === own.corp) || (own.ally && +a.alliance_id === own.ally))); if (!by.length) return null;
  return [+k.killmail_id, Math.floor(Date.parse(k.killmail_time) / 1000), +k.solar_system_id, num(z.locationID), num(p.x), num(p.y), num(p.z), +v.character_id, +v.ship_type_id || 0, Math.round((+z.totalValue || 0) / 1e5) / 10,
    A.filter((a) => a.character_id).length, by.slice(0, BOMB_PILOTS).map((a) => [+a.character_id, +a.ship_type_id || 0, +a.corporation_id || 0, +a.alliance_id || 0])];
}
export async function bombStmt(db, rows, now) { /* the row with these added; null = nothing to write */
  const cut = now / 1000 - BOMB_KEEP; rows = rows.filter((r) => r[1] > cut && r[1] < now / 1000 + 3600); if (!rows.length) return null;
  let was = []; try { was = JSON.parse(await stateGet(db, "bombs") || "[]"); } catch (_) { /* start again */ } if (!Array.isArray(was)) was = [];
  const had = new Set(was.map((r) => r[0])), all = [...was, ...rows.filter((r) => !had.has(r[0]) && had.add(r[0]))].filter((r) => r[1] > cut).sort((a, b) => b[1] - a[1]).slice(0, BOMB_MOST);
  return stateStmt(db, "bombs", JSON.stringify(all));
}
