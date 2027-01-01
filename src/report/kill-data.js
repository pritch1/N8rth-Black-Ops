/* Killmails and names from our server and EVE, and which group is on which side. */
const gOf = (corp, alli) => alli || (corp >= 2000000 ? corp : 0); /* NPC corporations are not a side */
const shipOf = (id) => SH.byId.get(+id) || null;
const shipName = (id, names) => { const s = shipOf(id); return s ? s.name : (names && names.get(+id)) || 'Ship ' + id; };
const shipCls = (id) => { const s = shipOf(id); return s ? s.group : ''; };
async function serverWindow(from, to) { /* our kills between from and to (seconds); the server gives at most 12 hours at a time */
  const u = (CFG.intelUrl || '').replace(/\/$/, ''); if (!u) throw new Error('no intel server is set');
  const read = async (a, b) => { const j = await jget(u + '/api/v1/ours/full?from=' + a + '&to=' + b); return { alliance: +j.alliance || 0, kills: Array.isArray(j.kills) ? j.kills : [] }; }, cut = to - 12 * 3600;
  const w = await read(Math.max(from, cut), to); if (from >= cut) return w;
  const seen = new Set(w.kills.map((k) => +k.id)); try { w.kills = (await read(from, cut)).kills.filter((k) => !seen.has(+k.id)).concat(w.kills); } catch (_) { /* the big part is here; only its first minutes are missing */ } return w; /* 0.17.78: a full 12 hours plus its minute on either side */
}
async function feedKills(sys, from, to, known) { /* 0.17.115: kills without us, out of our server's feed of every kill: it has their numbers and hashes for 7 days, EVE gives the rest. whole = nothing is missing */
  const u = (CFG.intelUrl || '').replace(/\/$/, ''); if (!u || to - from > 21600) return { list: [], whole: false };
  const j = await jget(u + '/api/v1/battle?sys=' + sys.join('.') + '&from=' + from + '&to=' + to), want = (Array.isArray(j.kills) ? j.kills : []).filter((k) => Array.isArray(k) && !known.has(+k[0]));
  const list = await esiKills(want.slice(0, 500).map((k) => [+k[0], String(k[1]), +k[2] || 0, null, 0])); return { list, whole: list.length > 0 && !(+j.without > 0) && list.length >= want.length * 0.9 };
}
function droppedItems(items, out) { for (const x of Array.isArray(items) ? items : []) { if (+x.quantity_dropped > 0 && x.singleton !== 2) out.set(+x.item_type_id, (out.get(+x.item_type_id) || 0) + +x.quantity_dropped); droppedItems(x.items, out); } return out; }
/* 0.17.29: what was fitted (slots 11-34, rigs 92-99, subsystems 125-132), dropped or not, for the Modules tile */
const fittedItems = (items) => (Array.isArray(items) ? items : []).filter((x) => x.singleton !== 2 && ((x.flag >= 11 && x.flag <= 34) || (x.flag >= 92 && x.flag <= 99) || (x.flag >= 125 && x.flag <= 132))).map((x) => [+x.item_type_id, (+x.quantity_dropped || 0) + (+x.quantity_destroyed || 0), x.flag, +x.quantity_dropped || 0]); /* [type, how many, slot, how many dropped] */
function fromEsi(k, hash, iskV, dropV, fitV) { const v = k.victim || {}, att = Array.isArray(k.attackers) ? k.attackers : [];
  return { id: +k.killmail_id, t: Math.floor(Date.parse(k.killmail_time) / 1000), s: +k.solar_system_id, isk: Math.round(+iskV || 0), h: String(hash || ''), drop: dropV === undefined || dropV === null ? null : +dropV, fit: +fitV || 0, it: [...droppedItems(v.items, new Map())], imp: (Array.isArray(v.items) ? v.items : []).filter((x) => x.flag === 89).map((x) => [+x.item_type_id, (+x.quantity_dropped || 0) + (+x.quantity_destroyed || 0)]), fi: fittedItems(v.items),
    v: [+v.character_id || 0, +v.corporation_id || 0, +v.alliance_id || 0, +v.ship_type_id || 0, +v.damage_taken || 0],
    a: att.slice(0, 500).map((x) => [+x.character_id || 0, +x.corporation_id || 0, +x.alliance_id || 0, +x.ship_type_id || 0, +x.damage_done || 0, x.final_blow ? 1 : 0]), n: att.length }; }
/* killmails from EVE, read a few at a time. evLate counts reads left unanswered in groups where ALL were: from 3 on no more are asked for this report,
   instead of waiting for each. One slow kill among answered ones never stops the rest. evMiss = kills EVE did not give: the report says so */
let evLate = 0; const evMiss = new Set();
async function killmails(list) { /* [[id, hash]] -> EVE's killmails in the same order, null where there is none */
  if (evLate >= 3) { for (const [id] of list) evMiss.add(+id); return list.map(() => null); }
  let late = 0, asked = 0;
  const out = await Promise.all(list.map(([id, h]) => { if (!h) return null; asked++; return jget(ESI + '/killmails/' + (+id) + '/' + encodeURIComponent(h) + '/').then((d) => { evMiss.delete(+id); return d; }, (e) => { evMiss.add(+id); if (e.late) late++; return null; }); }));
  evLate = asked && late === asked ? evLate + late : 0; return out;
}
async function esiKills(list) { const out = [];
  for (let k = 0; k < list.length; k += 5) { const part = list.slice(k, k + 5), got = await killmails(part); got.forEach((d, i) => { const [, h, v, dr, ft] = part[i], x = d && fromEsi(d, h, v, dr, ft); if (x && x.id && x.t) out.push(x); }); if (list.length > 10) prog('Reading kills from EVE…', 0.04 + 0.08 * Math.min(1, (k + 5) / list.length), [Math.min(list.length, k + 5) + ' of ' + list.length, 'kills read']); }
  return out; }
async function esiNames(ids) { const out = new Map(); ids = [...new Set(ids.map(Number))].filter((x) => x > 0).slice(0, 3000);
  const go = async (arr, depth, retry) => { if (!arr.length) return; try { const l = await timed(ESI + '/universe/names/', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(arr) }, (r) => (r.ok ? r.json() : r.status === 404 || r.status === 400 ? null : false)); if (l === false) { if (retry) return; await new Promise((z) => setTimeout(z, 2000)); return go(arr, depth, true); } if (l) { for (const x of l) out.set(+x.id, x.name); return; } } catch (_) { return; } /* only "one of these does not exist" is worth halving the list; a server error gets one more try, as EVE counts every failed request */
    if (arr.length > 1 && depth < 6) { const m = arr.length >> 1; await go(arr.slice(0, m), depth + 1); await go(arr.slice(m), depth + 1); } };
  for (let i = 0; i < ids.length; i += 1000) await go(ids.slice(i, i + 1000), 0);
  return out; }
function sidesOf(kills, ours) { /* who is "us", "enemy", "third party": from who shot whom (the main page's rule; blue standings are not known here) */
  const side = new Map(), fA = new Map(), eA = new Map(), fB = new Map(), all = new Set(), isA = (g) => g === ours, inc = (m, g) => m.set(g, (m.get(g) || 0) + 1);
  for (const k of kills) { const vg = gOf(k.v[1], k.v[2]), ag = [...new Set(k.a.map((x) => gOf(x[1], x[2])).filter(Boolean))]; if (vg) all.add(vg); for (const g of ag) all.add(g);
    const aHasA = ag.some(isA); if (vg && isA(vg)) for (const g of ag) if (!isA(g)) inc(eA, g); if (aHasA) { if (vg && !isA(vg)) inc(eA, vg); for (const g of ag) if (!isA(g)) inc(fA, g); } }
  for (const g of all) { if (isA(g)) side.set(g, 'A'); else if ((eA.get(g) || 0) > (fA.get(g) || 0)) side.set(g, 'B'); else if ((fA.get(g) || 0) > (eA.get(g) || 0)) side.set(g, 'A'); }
  for (const k of kills) { const ag = [...new Set(k.a.map((x) => gOf(x[1], x[2])).filter(Boolean))]; if (ag.some((g) => side.get(g) === 'B')) for (const g of ag) if (!side.has(g)) inc(fB, g); }
  for (const g of all) if (!side.has(g)) side.set(g, (fB.get(g) || 0) > 0 ? 'B' : 'C');
  return side; }

