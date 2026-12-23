/* offers: SDB, FL, parseScan, fleetCalc, renderFleet, fleetRead, bindFleet */
/* fleet: d-scan reader, bridge and conduit fuel (M7).
   Bridge (per passenger, by mass): fuel = massKg x massFactor x fuelPerLy x (1 - 0.1 x JFC) x ly. Black Ops factor 1.35e-7, Titan 1e-9.
   Conduit (flat per jump, whatever the mass or the skills): ly x fuel per ly, one conduit per 30 passengers (editable).
   Black Ops 1,000 per ly, Carrier/Supercarrier 3,000 per ly (EVE University). Until 0.17.79 Jump Fuel Conservation was taken off it.
   0.17.80: Black Ops in the list jump on their own drive (ly x 700 x JFC): they are never passengers of the bridge (that counted 56,000 each). */
const SDB = (() => { const d = JSON.parse($('nbo-ships').textContent), by = new Map(), id = new Map(); for (const s of d.ships) { by.set(s[1].toLowerCase(), s); id.set(s[0], s); } return { groups: d.groups, by, id }; })();
const FMODES = [
  { id: 'bobridge', name: 'Black Ops bridge (fuel by mass)', ship: 0, bit: 2, factor: 1.35e-7, flat: 0 },
  { id: 'titan', name: 'Titan bridge (fuel by mass)', ship: 4, bit: 1, factor: 1e-9, flat: 0 },
  { id: 'boconduit', name: 'Black Ops conduit (flat per jump)', ship: 0, bit: 4, factor: 0, flat: 1000 },
  { id: 'carconduit', name: 'Carrier / Supercarrier conduit (flat per jump)', ship: 1, bit: 8, factor: 0, flat: 3000 },
];
const FL = { mode: 'bobridge', portal: true, dist: 'max', cap: 30, flat: {}, rows: null, ignored: 0, lines: 0 }; /* rows: [{s, n}] from the last read */
const flEl = { esi: $('flEsi'), text: $('dscan'), read: $('dsRead'), clear: $('dsClear'), mode: $('flMode'), portal: $('flPortal'), dist: $('flDist'), flat: $('flFlat'), flatL: $('flFlatL'), cap: $('flCap'), out: $('flOut') };
const fmode = () => FMODES.find((m) => m.id === FL.mode) || FMODES[0];
const flatOf = (m) => (FL.flat[m.id] > 0 ? FL.flat[m.id] : m.flat);

/* ---------- reading the paste ---------- */
function parseScan(text) {
  const cnt = new Map(); let ignored = 0, lines = 0;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue;
    lines++;
    let n = 1, ship = null;
    const f = line.split('\t').map((x) => x.trim());
    if (f.length >= 2) { /* d-scan: id, name, type, distance */
      if (/^\d+$/.test(f[0]) && SDB.id.has(+f[0])) ship = SDB.id.get(+f[0]);
      for (let k = 1; k < f.length && !ship; k++) ship = SDB.by.get(f[k].toLowerCase()) || null;
    } else {
      let m = /^(\d+)\s*[x×]\s*(.+)$/i.exec(line), t = line;
      if (m) { n = +m[1]; t = m[2]; } else if ((m = /^(.+?)\s*[x×]\s*(\d+)$/i.exec(line))) { n = +m[2]; t = m[1]; }
      ship = SDB.by.get(t.trim().toLowerCase()) || null;
    }
    if (!ship) { ignored++; continue; }
    cnt.set(ship, (cnt.get(ship) || 0) + n);
  }
  return { rows: [...cnt].map(([s, n]) => ({ s, n })).sort((a, b) => b.n - a.n || a.s[1].localeCompare(b.s[1])), ignored, lines };
}

/* ---------- maths ---------- */
function fleetDist(m) {
  const max = rangeOf(SHIPS[m.ship].base, RG.jdc);
  if (FL.dist === 'route' && TG.res && TG.res.legs.length) { const k = TG.res.legs.findIndex((_, j) => !(TG.res.ans && TG.res.ans[j])); if (k >= 0) return { ly: TG.res.legs[k], src: 'first jump of your route' }; }
  return { ly: max, src: FL.dist === 'route' ? 'maximum range (no route yet)' : 'maximum range' };
}
const isBlops = (s) => SDB.groups[s[3]] === 'Black Ops', isT3 = (s) => SDB.groups[s[3]] === 'Strategic Cruiser';
function fleetCalc(rows, m, ly) {
  const jfc = 1 - 0.1 * FU.jfc, per = perLyOf(m.ship), blops = m.bit === 2 || m.bit === 4, out = { rows: [], ok: 0, bad: 0, self: 0, fuel: 0, conduits: 0, units: 0, selfUnits: 0 };
  for (const r of rows) {
    if (blops && isBlops(r.s)) { const each = ly * per * jfc; out.rows.push({ s: r.s, n: r.n, ok: true, self: true, each, sub: each * r.n, flag: 'jumps itself' }); out.self += r.n; out.selfUnits += r.n * Math.ceil(each - 1e-9); continue; }
    const ok = (r.s[4] & m.bit) !== 0;
    const alt = (r.s[4] & 12) !== 0; /* can use some conduit */
    const each = ok && m.factor ? r.s[2] * m.factor * per * jfc * ly : 0;
    out.rows.push({ s: r.s, n: r.n, ok, each, sub: each * r.n, flag: ok ? (blops && isT3(r.s) ? 'with Covert Reconfiguration' : '') : m.flat ? 'Cannot use this conduit' : alt ? 'Needs a conduit' : 'Cannot be bridged' });
    if (ok) { out.ok += r.n; out.fuel += each * r.n; } else out.bad += r.n;
  }
  if (m.flat) { /* a Black Ops that opens a conduit goes with it, and the other Black Ops can ride along like any passenger (CCP, June 2021): c conduits move c openers + c x 30. Without enough Black Ops in the list, others open them */
    const all = out.ok + out.self; while (Math.min(out.conduits, out.self) + out.conduits * FL.cap < all) out.conduits++;
    if (out.self) { for (const r of out.rows) if (r.self) { r.each = r.sub = 0; r.flag = 'opens or rides a conduit'; } out.ok = all; out.self = out.selfUnits = 0; } out.fuel = out.conduits * ly * flatOf(m); }
  out.units = Math.ceil(out.fuel - 1e-9);
  return out;
}

/* ---------- display ---------- */
const f2 = (v) => v.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function renderFleet() {
  const m = fmode(), o = flEl.out;
  o.textContent = '';
  flEl.mode.value = m.id; flEl.portal.checked = FL.portal; flEl.dist.value = FL.dist; flEl.cap.value = String(FL.cap);
  flEl.flat.value = String(flatOf(m)); flEl.cap.disabled = m.id === 'titan'; flEl.flatL.textContent = m.flat ? 'Conduit fuel per ly' : 'Fuel per ly (bridging ship)';
  if (!m.flat) flEl.flat.value = String(perLyOf(m.ship));
  const add = (cls, text) => { const d = el('div', cls, text); o.append(d); return d; };
  if (!FL.rows) { add('sub', 'Paste a d-scan or a list and press "Read it".'); return; }
  if (!FL.rows.length) { add('warn', 'No ships found in that text' + (FL.lines ? ' (' + FL.lines + ' line' + (FL.lines === 1 ? '' : 's') + ' read).' : '.')); return; }
  const d = fleetDist(m);
  if (!m.flat && !FL.portal) add('sub', 'Fuel check only: this is what the bridger would burn. Tick "I am the bridger" if you are opening the bridge.');
  const c = fleetCalc(FL.rows, m, d.ly), price = isoPrice(), cost = (u) => u.toLocaleString('en-GB') + ' ' + ISOTOPES[FU.iso].name + (price ? ' ≈ ' + fmtIsk(u * price) + ' ISK' : ''), many = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  add('sub', SHIPS[m.ship].name + ' · ' + d.ly.toFixed(2) + ' ly (' + d.src + ') · Jump Fuel Conservation ' + JDC_ROMAN[FU.jfc] + (price ? '' : ' · no isotope price yet'));
  const line = (label, u, best) => { const t = add('tot' + (best ? ' best' : '')); t.append(el('b', '', label), document.createTextNode(cost(u))); if (best) t.append(el('span', 'bst', 'cheapest')); };
  const conduits = (x) => many(x.ok, 'ship') + (x.ok === 1 ? ' needs ' : ' need ') + many(x.conduits, 'conduit') + ' (' + FL.cap + ' each). Fuel: ';
  if (m.id === 'bobridge' || m.id === 'boconduit') { /* both ways side by side, so nobody has to switch to compare */
    const br = m.flat ? fleetCalc(FL.rows, FMODES[0], d.ly) : c, co = m.flat ? c : fleetCalc(FL.rows, FMODES[2], d.ly);
    const alone = br.units + br.selfUnits, conduitBest = co.units <= alone;
    if (co.ok) line('Conduit: ' + conduits(co), co.units, conduitBest); else add('warn', 'None of these ships can take a Black Ops bridge or conduit.');
    if (br.ok) line('Bridge: ' + many(br.ok, 'ship') + ' can be bridged. Fuel: ', br.units, !conduitBest && !br.self);
    if (br.self) line(br.self + ' Black Ops ' + (br.self === 1 ? 'jumps itself: ' : 'jump themselves: '), br.selfUnits, !conduitBest && !br.ok);
    if (br.ok && br.self) line('Bridge and own jumps together: ', alone, !conduitBest);
  } else line(m.flat ? conduits(c) : many(c.ok, 'ship') + ' can be bridged. Fuel: ', c.units);
  const t = el('table'), hr = el('tr');
  for (const h of ['Ship', 'No.', m.flat ? 'Mass' : 'Each', m.flat ? '' : 'Total']) hr.append(el('th', '', h));
  t.append(hr);
  for (const r of c.rows) {
    const tr = el('tr'), nm = el('td', '', r.s[1]);
    if (r.flag) nm.append(el('span', 'flag' + (r.ok ? ' okf' : ''), r.flag));
    const fuel = !m.flat;
    tr.append(nm, el('td', '', String(r.n)), el('td', '', !fuel ? (r.s[2] / 1e6).toFixed(2) + 'M kg' : r.ok ? f2(r.each) : '—'), el('td', '', !fuel || !r.ok ? '' : f2(r.sub)));
    t.append(tr);
  }
  o.append(t);
  if (c.bad) add('warn', c.bad + ' ship' + (c.bad === 1 ? '' : 's') + ' cannot go this way (marked above) and ' + (c.bad === 1 ? 'is' : 'are') + ' not in the fuel total.');
  if (FL.ignored) add('sub', FL.ignored + ' line' + (FL.ignored === 1 ? '' : 's') + ' were not ships and ' + (FL.ignored === 1 ? 'was' : 'were') + ' ignored.');
  if (m.id === 'titan') add('sub', 'Titan fuel per ly (3,000) is an assumption. Strontium for the portal is not included.');
}
/* ---------- M15: fleet composition from EVE (Fleet permission). EVE gives the member list to the fleet boss only. ---------- */
const FLE = { busy: false };
async function fleetRead() {
  const say = (t) => { $('flEsiMsg').textContent = t; };
  if (FLE.busy) return;
  if (LG.state !== 'in') { say('Log in with EVE first (with the Fleet permission).'); return; }
  if (!LG.hasFleet) { say('This login has no Fleet permission: log out and in again (and check it is ticked on your EVE app).'); return; }
  FLE.busy = true; flEl.esi.disabled = true; say('Asking EVE for your fleet…');
  try {
    const f = await esiAuth('/characters/' + LG.id + '/fleet');
    if (f.status === 404) { say('EVE says you are not in a fleet.'); return; }
    if (f.status === 403) { say('EVE refused (403): this login does not have the Fleet permission.'); return; }
    if (f.status !== 200 || !f.json || !f.json.fleet_id) { say('EVE could not answer (HTTP ' + f.status + '). Try again in a minute.'); return; }
    const m = await esiAuth('/fleets/' + f.json.fleet_id + '/members');
    if (m.status === 403 || m.status === 404) { say('EVE gives the member list only to the fleet boss. Ask the boss to press this button (or make you boss), or paste a d-scan above.'); return; }
    if (m.status !== 200 || !Array.isArray(m.json)) { say('EVE could not send the member list (HTTP ' + m.status + '). Try again in a minute.'); return; }
    const by = new Map(), sys = new Map();
    for (const x of m.json) { by.set(+x.ship_type_id, (by.get(+x.ship_type_id) || 0) + 1); sys.set(+x.solar_system_id, (sys.get(+x.solar_system_id) || 0) + 1); }
    flEl.text.value = [...by].sort((a, b) => b[1] - a[1]).map(([t, n]) => n + ' x ' + (SDB.id.has(t) ? SDB.id.get(t)[1] : 'type ' + t)).join('\n');
    const r = parseScan(flEl.text.value); FL.rows = r.rows; FL.ignored = r.ignored; FL.lines = r.lines; renderFleet();
    const where = [...sys].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, n]) => { const i = idById.get(id); return n + ' in ' + (i === undefined ? 'system ' + id : sName[i]); });
    say('Read ' + m.json.length + ' pilot' + (m.json.length === 1 ? '' : 's') + ' from your fleet at ' + new Date().toTimeString().slice(0, 5) + ' (' + where.join(', ') + (sys.size > 3 ? ', …' : '') + '). The ship list above is editable.');
  } catch (e) { say('Could not reach EVE (ESI): ' + (e && e.message || e) + '.'); }
  finally { FLE.busy = false; flEl.esi.disabled = false; }
}
function saveFleet() { store.set('nbo.fleet', JSON.stringify({ mode: FL.mode, portal: FL.portal, dist: FL.dist, cap: FL.cap, flat: FL.flat })); }
function bindFleet() {
  const o = readJson('nbo.fleet');
  if (o) {
    if (FMODES.some((m) => m.id === o.mode)) FL.mode = o.mode;
    if (typeof o.portal === 'boolean') FL.portal = o.portal;
    if (o.dist === 'max' || o.dist === 'route') FL.dist = o.dist;
    if (Number.isInteger(o.cap) && o.cap > 0) FL.cap = o.cap;
    if (o.flat && typeof o.flat === 'object') for (const m of FMODES) if (+o.flat[m.id] > 0) FL.flat[m.id] = +o.flat[m.id];
  }
  for (const m of FMODES) { const op = document.createElement('option'); op.value = m.id; op.textContent = m.name; flEl.mode.append(op); }
  const changed = () => { saveFleet(); renderFleet(); };
  flEl.read.addEventListener('click', () => {
    const r = parseScan(flEl.text.value); FL.rows = r.rows; FL.ignored = r.ignored; FL.lines = r.lines; renderFleet();
    if (!r.rows.length) flash(flEl.text.value.trim() ? 'No ships found in that text' : 'Paste a d-scan first');
  });
  flEl.clear.addEventListener('click', () => { flEl.text.value = ''; FL.rows = null; $('flEsiMsg').textContent = ''; renderFleet(); });
  flEl.esi.addEventListener('click', fleetRead);
  flEl.mode.addEventListener('change', () => { FL.mode = flEl.mode.value; changed(); });
  flEl.portal.addEventListener('change', () => { FL.portal = flEl.portal.checked; changed(); });
  flEl.dist.addEventListener('change', () => { FL.dist = flEl.dist.value; changed(); });
  const num = (t) => { const v = parseFloat(String(t).replace(/[,\s]/g, '')); return Number.isFinite(v) && v > 0 ? v : NaN; };
  flEl.cap.addEventListener('change', () => { const v = num(flEl.cap.value); if (Number.isNaN(v) || !Number.isInteger(v)) { flash('Type a whole number, for example 30'); renderFleet(); return; } FL.cap = v; changed(); });
  flEl.flat.addEventListener('change', () => {
    const m = fmode(), v = num(flEl.flat.value);
    if (Number.isNaN(v)) { flash('Type fuel per light year as a number, for example 1000'); renderFleet(); return; }
    if (m.flat) { if (v === m.flat) delete FL.flat[m.id]; else FL.flat[m.id] = v; changed(); }
    else { FU.per[SHIPS[m.ship].id] = v === FUEL_DEFAULT[SHIPS[m.ship].id] ? undefined : v; if (FU.per[SHIPS[m.ship].id] === undefined) delete FU.per[SHIPS[m.ship].id]; saveFuel(); renderPanel(); saveFleet(); }
  });
  renderFleet();
}
