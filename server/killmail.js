/* One killmail as we keep it, for both servers: { id, t (s), s, isk, h, v: [char, corp, alliance, ship, damage], a: [[char, corp, alliance, ship, damage, finalBlow]], n } */
export const OURS_ATT = 500; /* at most 500 attackers stored per kill; n is the true number */
export function fullKill(doc, pick) { /* pick: which attackers, when not simply the first 500 */
  const k = doc && (doc.killmail || doc.esi || doc); if (!k || !k.killmail_id || !k.killmail_time || !k.solar_system_id) return null;
  const v = k.victim || {}, z = doc.zkb || k.zkb || {}, att = Array.isArray(k.attackers) ? k.attackers : [];
  return { id: +k.killmail_id, t: Math.floor(Date.parse(k.killmail_time) / 1000), s: +k.solar_system_id, isk: Math.round(+z.totalValue || 0), h: String(z.hash || doc.hash || "").slice(0, 64),
    v: [+v.character_id || 0, +v.corporation_id || 0, +v.alliance_id || 0, +v.ship_type_id || 0, +v.damage_taken || 0],
    a: (pick ? pick(att) : att.slice(0, OURS_ATT)).map((x) => [+x.character_id || 0, +x.corporation_id || 0, +x.alliance_id || 0, +x.ship_type_id || 0, +x.damage_done || 0, x.final_blow ? 1 : 0]), n: att.length };
}
