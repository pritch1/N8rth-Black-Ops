/* Turning the kills read into the fight the page shows (again when a group changes side). */
/* 0.17.71: everything that depends on which side a group is on. Nothing is read again except names not yet known. */
async function build(got) {
  const { kind, arg, roamIds, neutral, brArg, raw: all, t0, t1, fleet: fleetAll, sysIds, ours, meta, notes, price, calc, loot } = got; /* all taken now: the loot can come in while the names are read */
  const side = sidesOf(all, ours), autoSide = new Map(side), sideAll = (c, a) => side.get(gOf(c, a)) || 'C';
  const sOv = new URLSearchParams(Q).get('s'); /* 0.17.45: &s=<group id>:<A|B|C>,... moves a group to Us / Them / Third */
  if (sOv) for (const p of sOv.split(',').slice(0, 60)) { const m = /^(\d{5,12}):([ABC])$/.exec(p); if (m && side.has(+m[1])) side.set(+m[1], m[2]); }
  /* 0.17.104: our corporation alone (The hunt) */
  const cut = kind === 'roam' || neutral ? { can: false } : corpCut(all, sideAll), corp = cut.can && corpWant(), /* taken now, before anything is waited for */ raw = corp ? cut.kills : all, fleet = corp && fleetAll ? await corpPilots(fleetAll, all) : fleetAll;
  const sideOf = corp ? (c, a) => { const s = sideAll(c, a); return +c === OURCORP ? 'A' : s === 'A' ? 'C' : s; } : sideAll, gK = (c, a) => (corp && +c === OURCORP ? OURCORP : gOf(c, a)), sideG = (g, m) => (!corp ? m.get(g) : g === OURCORP ? 'A' : m.get(g) === 'A' ? 'C' : m.get(g)) || 'C';
  /* systems in the order they first saw a kill, then the fleet's other systems */
  const sysOrder = []; for (const k of raw) if (!sysOrder.includes(+k.s)) sysOrder.push(+k.s); for (const s of (fleet ? fleet.sys || [] : corp ? [] : sysIds)) if (!sysOrder.includes(+s)) sysOrder.push(+s);
  /* who needs a name */
  const need = new Set(sysOrder), grab = (id) => { if (id) need.add(+id); }; if (roamIds) for (const id of roamIds) grab(id);
  for (const k of raw) { grab(k.v[0]); grab(k.v[1]); grab(k.v[2]); grab(k.v[3]); let top = null, fb = null; for (const x of k.a) { grab(x[3]); const ours_ = sideOf(x[1], x[2]) === 'A'; if (ours_ || !top || x[4] > top[4]) { if (ours_) grab(x[0]); else top = x; } if (x[5]) fb = x; } if (top) grab(top[0]); if (fb) grab(fb[0]); }
  for (const k of raw) { let b = null; for (const x of k.a) if (!b || x[4] > b[4]) b = x; if (b) grab(b[0]); }
  for (const k of raw) for (const x of [k.v, ...k.a]) { const g = gK(x[1], x[2]); if (g) grab(g); } /* 0.17.45: names for the groups (alliance, else corporation) */
  for (const k of raw) if (k.best) grab(k.best.id);
  const names = await namesFor([...need]);
  const nm = (id, pre) => names.get(+id) || (id ? pre + ' ' + id : '?');
  const sysName = (s) => names.get(+s) || 'System ' + s;
  const T0 = fleet ? t0 : raw.length ? raw[0].t - 60 : t0;
  const end = Math.max(2, ((fleet ? t1 : raw.length ? raw[raw.length - 1].t + 60 : t1) - T0) / 60);
  const sIdx = new Map(sysOrder.map((s, i) => [s, i]));
  const K = raw.map((k, i) => {
    const vs = sideOf(k.v[1], k.v[2]), at = k.a.filter((x) => x[0] || x[3]).map((x) => { const sd = sideOf(x[1], x[2]); return { id: x[0], sid: x[3], ship: shipName(x[3], names), cls: shipCls(x[3]), dmg: x[4] || 0, fbf: !!x[5], foe: sd !== 'A', side: sd, n: x[0] ? nm(x[0], 'Pilot') : 'NPC', corp: x[1], alli: x[2] }; });
    const humans = at.filter((x) => x.id), top = humans.slice().sort((a, b) => b.dmg - a.dmg)[0] || null, fbx = humans.find((x) => x.fbf) || top;
    return { i, id: k.id, t: (k.t - T0) / 60, s: sIdx.get(+k.s), v: vs, ship: shipName(k.v[3], names), sid: k.v[3], cls: shipCls(k.v[3]), isk: (+k.isk || 0) / 1e6, cyno: (k.fi || []).some((x) => CYNO_MODS.includes(x[0])), covert: !!((SH.byId.get(+k.v[3]) || {}).flags & 6) || (k.fi || []).some((x) => x[0] === COVERT_CLOAK), us: (k.all || k.a).some((x) => sideOf(x[1], x[2]) === 'A'), imp: (k.imp || []).reduce((t, [id, q]) => t + (price.get(id) || 0) * q, 0) / 1e6, drop: typeof k.drop === 'number' ? k.drop / 1e6 : null, fit: (k.fit || 0) / 1e6, fi: k.fi || [], bi: k.best ? { id: k.best.id, qty: k.best.qty, name: nm(k.best.id, 'Item'), isk: k.best.p / 1e6 } : null, hull: (price.get(k.v[3]) || 0) / 1e6, cid: k.v[1], aid: k.v[2], cn: k.v[1] ? nm(k.v[1], 'Corp') : '', an: k.v[2] ? nm(k.v[2], 'Alliance') : '', vid: k.v[0], vn: k.v[0] ? nm(k.v[0], 'Pilot') : 'Unmanned', corp: [k.v[1] ? nm(k.v[1], 'Corp') : '', k.v[2] ? nm(k.v[2], 'Alliance') : ''].filter(Boolean).join(' · '), at: humans, top, fbx, tdmg: at.reduce((t, x) => t + x.dmg, 0), n: k.n };
  });
  /* 0.17.45: the groups (alliance, else corporation): side, pilots seen with their ship, ships lost, first seen */
  const GM = new Map(), gget = (g) => { let e = GM.get(g); if (!e) GM.set(g, e = { id: g, name: nm(g, 'Group'), side: sideG(g, side), auto: sideG(g, autoSide), pil: new Map(), lost: 0, n: 0, first: 1e9 }); return e; };
  for (const k of K) { const vg = gK(k.cid, k.aid); if (vg) { const e = gget(vg); e.lost++; e.n++; e.first = Math.min(e.first, k.t); if (k.vid) e.pil.set(k.vid, k.sid); } for (const x of k.at) { const g = gK(x.corp, x.alli); if (!g) continue; const e = gget(g); e.n++; e.first = Math.min(e.first, k.t); if (x.id && (x.sid || !e.pil.has(x.id))) e.pil.set(x.id, x.sid || 0); } }
  const GL = [...GM.values()].sort((a, b) => b.n - a.n);
  const head = new Map(); for (const k of raw) for (const x of [k.v, ...(k.all || k.a)]) { const g = gK(x[1], x[2]); if (g && x[0]) { if (!head.has(g)) head.set(g, new Set()); head.get(g).add(x[0]); } } /* everybody on the killmails, also of kills cut to 40 names */
  for (const g of GL) g.seen = (head.get(g.id) || g.pil).size;
  /* our pilots: damage, final blows, kills (on kills where the victim is not ours) */
  const st = new Map();
  for (const k of K) if (k.v !== 'A') for (const x of k.at) if (!x.foe) { const e = st.get(x.id) || { id: x.id, n: x.n, dmg: 0, fb: 0, kills: 0, ships: new Map() }; e.dmg += x.dmg; e.kills++; if (x === k.fbx) e.fb++; e.ships.set(x.sid, (e.ships.get(x.sid) || 0) + 1); st.set(x.id, e); }
  const death = new Map(); for (const k of K) if (k.vid && k.v === 'A' && !death.has(k.vid)) death.set(k.vid, k);
  let P = [];
  const prim = (e) => [...e.ships].sort((a, b) => b[1] - a[1])[0][0];
  if (fleet) {
    P = fleet.pilots.map((p) => { const d = death.get(p.id), e = st.get(p.id), sid = d ? d.sid : (p.ships && p.ships[0]) || (e ? prim(e) : 0);
      return { id: p.id, n: p.name || nm(p.id, 'Pilot'), sid, ship: sid ? shipName(sid, names) : 'no ship type', cls: shipCls(sid), j: clamp((p.first / 1000 - T0) / 60, 0, end), l: clamp((p.last / 1000 - T0) / 60, 0, end), d: d ? d.t : null, dmg: e ? e.dmg : 0, fb: e ? e.fb : 0, kills: e ? e.kills : 0 }; });
    /* 0.17.37: our pilots on the killmails who are not in the fleet record (another fleet, no tool open, e.g. dreads) count too:
       from their first to their last killmail */
    const have = new Set(P.map((p) => p.id)), span = new Map(), mark = (id, t) => { if (!id || have.has(id)) return; const s = span.get(id) || [t, t]; s[0] = Math.min(s[0], t); s[1] = Math.max(s[1], t); span.set(id, s); };
    for (const k of K) { if (k.v === 'A') mark(k.vid, k.t); else for (const x of k.at) if (!x.foe) mark(x.id, k.t); }
    for (const [id, [a, b]] of span) { const e = st.get(id), d = death.get(id), sid = d ? d.sid : e ? prim(e) : 0;
      P.push({ id, n: nm(id, 'Pilot'), sid, ship: sid ? shipName(sid, names) : '?', cls: shipCls(sid), j: clamp(a - 1, 0, end), l: clamp(b + 1, 0, end), d: d ? d.t : null, dmg: e ? e.dmg : 0, fb: e ? e.fb : 0, kills: e ? e.kills : 0, km: true }); }
  } else {
    const ids = new Set([...st.keys(), ...death.keys()].filter((id) => id));
    P = [...ids].map((id) => { const e = st.get(id), d = death.get(id), sid = d ? d.sid : e ? prim(e) : 0; return { id, n: nm(id, 'Pilot'), sid, ship: sid ? shipName(sid, names) : '?', cls: shipCls(sid), j: 0, l: end, d: d ? d.t : null, dmg: e ? e.dmg : 0, fb: e ? e.fb : 0, kills: e ? e.kills : 0 }; });
  }
  const bo = P.filter((p) => p.cls === 'Black Ops' && !p.km); /* landing time from the fleet record only */
  let arrive = bo.length ? Math.max(0, Math.min(...bo.map((p) => p.j))) : null, arriveReal = false, arriveBy = '', arriveThere = false;
  { /* 0.17.22: real landing time from EVE's last jump (fatigue read) of fleet pilots: the first jump into the first kill's system,
       up to 2 hours before it; if none went there, the last jump before the first kill */
    const fk = K.find((k) => k.v === 'B');
    const jumps = fleet && fk ? fleet.pilots.flatMap((p) => (Array.isArray(p.jumps) ? p.jumps : []).map((x) => ({ t: (+x[0] / 1000 - T0) / 60, sys: +x[1], n: p.name || nm(p.id, 'Pilot') }))).filter((x) => x.t <= fk.t + 0.05 && x.t >= fk.t - 120) : [];
    if (jumps.length) {
      const there = jumps.filter((x) => x.sys === sysOrder[fk.s]).sort((a, b) => a.t - b.t), pickJ = there.length ? there[0] : jumps.sort((a, b) => b.t - a.t)[0];
      arrive = clamp(pickJ.t, 0, end); arriveReal = true; arriveBy = pickJ.n; arriveThere = there.length > 0;
    }
  }
  const route = sysOrder.map((s, i) => { const f = K.find((k) => k.s === i); return [f ? f.t : null, i, f ? 'first kill' : 'fleet only']; });
  const link = kind === 'rep' ? 'index.html?map=1&rep=' + encodeURIComponent(arg) : 'index.html?map=1&br=' + encodeURIComponent(brArg || arg);
  return { demo: false, canCorp: cut.can, corpView: corp, lite: LITE, loot: !!loot, G: GL, cut: raw.some((k) => k.all), seenA: new Set([...P.map((p) => p.id), ...GL.filter((g) => g.side === 'A').flatMap((g) => [...(head.get(g.id) || [])])]).size, seenB: new Set(GL.filter((g) => g.side === 'B').flatMap((g) => [...(head.get(g.id) || [])])).size, T0, sys: sysOrder.map(sysName), sysIds: sysOrder, route, P, K, end, fleet: !!fleet, fleetRec: fleet, arrive, arriveReal, arriveBy, arriveThere, fuelIsk: null, fuelUnits: null, nights: null, dropsKnown: K.length > 0 && K.every((k) => k.drop !== null), ours, calc, repId: kind === 'rep' ? arg : '', meta, notes: notes.filter(Boolean), link, kind, neutral, win: [t0, t1], oursName: names.get(ours) || '', roam: roamIds ? roamIds.map((id) => ({ id, name: names.get(id) || '' })).filter((p) => raw.some((k) => +k.v[0] === p.id || k.a.some((x) => +x[0] === p.id))) : null };
}

