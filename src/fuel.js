/* offers: ISOTOPES, FUEL_DEFAULT, FU, perLyOf, fuelRaw, fuelUnits, isoPrice, fmtIsk, fuelText, fuelShort, saveFuel, ensurePrices, renderFuel, bindFuel */
/* fuel: isotope fuel and ISK per jump (M4).
   units = ly x fuelPerLy x (1 - 0.10 x Jump Fuel Conservation level), and for Jump Freighters also x (1 - 0.10 x Jump Freighters level).
   Shown rounded UP to whole units. Fuel per ly (brief Part 10): Black Ops 700, Carrier/Dread/Super/FAX 3000, Jump Freighter 10000,
   Titan 3000 (ASSUMED, check in game). Titan strontium for portals is not modelled. */
const ISOTOPES = [
  { id: 16274, name: 'Helium Isotopes' }, { id: 17888, name: 'Nitrogen Isotopes' }, { id: 17887, name: 'Oxygen Isotopes' }, { id: 17889, name: 'Hydrogen Isotopes' },
];
const FUEL_DEFAULT = { blops: 700, carrier: 3000, dread: 3000, super: 3000, titan: 3000, fax: 3000, jf: 10000 };
const PRICE_TTL = 6 * 3600 * 1000;
const FU = { jfc: 5, jfs: 5, iso: 0, per: {}, manual: {}, esi: {}, esiAt: 0, state: 'none', tryAt: 0, why: '' }; /* state: none | loading | ok | fail */
const fuEl = {
  max: $('fuelMax'), box: $('fuelBox'), jfc: $('jfcSel'), jfs: $('jfsSel'), jfsRow: $('jfsRow'), iso: $('isoSel'), price: $('priceIn'), priceEsi: $('priceEsi'),
  priceNote: $('priceNote'), per: $('perLy'), perShip: $('perLyShip'), perReset: $('perLyReset'), perNote: $('perLyNote'), refresh: $('priceRefresh'),
};

/* ---------- maths ---------- */
const perLyOf = (si) => { const v = FU.per[SHIPS[si].id]; return v > 0 ? v : FUEL_DEFAULT[SHIPS[si].id]; };
function fuelRaw(ly, si) {
  if (si === undefined) si = RG.ship;
  const sh = SHIPS[si];
  return ly * perLyOf(si) * (1 - 0.1 * FU.jfc) * (sh.id === 'jf' ? 1 - 0.1 * FU.jfs : 1);
}
const fuelUnits = (ly, si) => Math.ceil(fuelRaw(ly, si) - 1e-9);
function isoPrice() { const id = ISOTOPES[FU.iso].id; return FU.manual[id] > 0 ? FU.manual[id] : FU.esi[id] > 0 ? FU.esi[id] : 0; }
function fmtIsk(v) {
  if (v >= 1e9) return (v / 1e9).toFixed(2) + 'B';
  if (v >= 1e6) return (v / 1e6).toFixed(2) + 'M';
  if (v >= 1e3) return (v / 1e3).toFixed(1) + 'k';
  return Math.round(v).toString();
}
function fuelText(ly) { /* 605 Helium Isotopes ≈ 0.31M ISK */
  const u = fuelUnits(ly), p = isoPrice();
  return u.toLocaleString('en-GB') + ' ' + ISOTOPES[FU.iso].name + (p ? ' ≈ ' + fmtIsk(u * p) + ' ISK' : '');
}
function fuelShort(ly) {
  const u = fuelUnits(ly), p = isoPrice();
  return u.toLocaleString('en-GB') + ' units' + (p ? ' · ' + fmtIsk(u * p) + ' ISK' : '');
}

/* ---------- settings kept in this browser ---------- */
function cleanMap(m) {
  const o = {};
  if (m && typeof m === 'object') for (const k of Object.keys(m)) if (Number.isFinite(+m[k]) && +m[k] > 0) o[k] = +m[k];
  return o;
}
function loadFuel() {
  let o = {};
  try { o = JSON.parse(store.get('nbo.fuel') || '{}') || {}; } catch (_) { o = {}; }
  const lvl = (v, d) => (Number.isInteger(v) && v >= 0 && v <= 5 ? v : d);
  FU.jfc = lvl(o.jfc, 5); FU.jfs = lvl(o.jfs, 5);
  FU.iso = Number.isInteger(o.iso) && o.iso >= 0 && o.iso < ISOTOPES.length ? o.iso : 0;
  FU.per = cleanMap(o.per); FU.manual = cleanMap(o.manual); FU.esi = cleanMap(o.esi); FU.esiAt = +o.esiAt || 0;
  if (Object.keys(FU.esi).length) FU.state = 'ok';
}
function saveFuel() { store.set('nbo.fuel', JSON.stringify({ jfc: FU.jfc, jfs: FU.jfs, iso: FU.iso, per: FU.per, manual: FU.manual, esi: FU.esi, esiAt: FU.esiAt })); }

/* ---------- ESI average price (public, no login). Two route styles, like the location call. ---------- */
function ensurePrices() {
  if (FU.state === 'loading') return;
  if (FU.esiAt && Date.now() - FU.esiAt < PRICE_TTL && Object.keys(FU.esi).length) return;
  if (FU.state === 'fail' && Date.now() - FU.tryAt < 120000) return;
  fetchPrices();
}
async function fetchPrices() {
  FU.state = 'loading'; FU.tryAt = Date.now(); renderFuel();
  const ua = 'user_agent=' + enc('NORTH-BLACK-OPS/' + VERSION + ' (unofficial fan tool)');
  const urls = [ESI_BASE + '/markets/prices?compatibility_date=' + CONFIG.esiDate + '&' + ua, ESI_BASE + '/latest/markets/prices/?' + ua];
  try {
    let r = null;
    for (const u of urls) { r = await fetch(u, { headers: { Accept: 'application/json' } }); if (r.status !== 404) break; }
    if (!r.ok) throw new Error('ESI answered ' + r.status);
    const arr = await r.json(), want = new Set(ISOTOPES.map((x) => x.id)), got = {};
    for (const e of arr) if (e && want.has(e.type_id)) { const v = +(e.average_price > 0 ? e.average_price : e.adjusted_price); if (v > 0) got[e.type_id] = v; }
    if (!Object.keys(got).length) throw new Error('the reply had no isotope prices');
    FU.esi = got; FU.esiAt = Date.now(); FU.state = 'ok'; FU.why = ''; saveFuel();
  } catch (e) {
    FU.state = 'fail'; FU.why = e && e.message ? e.message : 'no connection';
    if (e instanceof TypeError) FU.why = 'could not reach ESI';
  }
  renderPanel();
}

/* ---------- Fuel and ISK box ---------- */
function renderFuel() {
  const ship = SHIPS[RG.ship], id = ISOTOPES[FU.iso].id, manual = FU.manual[id] > 0, esi = FU.esi[id];
  fuEl.jfsRow.hidden = ship.id !== 'jf';
  fuEl.jfc.value = FU.jfc; fuEl.jfs.value = FU.jfs; fuEl.iso.value = FU.iso;
  if (document.activeElement !== fuEl.price) fuEl.price.value = isoPrice() ? String(+isoPrice().toFixed(2)) : '';
  fuEl.priceEsi.hidden = !manual;
  let note;
  if (manual) note = 'Your own price' + (esi ? '. ESI average is ' + (+esi.toFixed(2)).toLocaleString('en-GB') + ' ISK' : '') + '.';
  else if (esi) note = 'ESI average price' + (FU.esiAt ? ', loaded ' + new Date(FU.esiAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '') + '.';
  else if (FU.state === 'loading') note = 'Loading the ESI average price…';
  else if (FU.state === 'fail') note = 'Could not load the ESI price (' + FU.why + '). Type a price by hand.';
  else note = 'No price yet. It loads when you set an origin, or type one.';
  if (manual && FU.state === 'loading') note += ' (Checking ESI…)';
  fuEl.priceNote.textContent = note;
  fuEl.perShip.textContent = ship.name;
  if (document.activeElement !== fuEl.per) fuEl.per.value = String(perLyOf(RG.ship));
  const custom = FU.per[ship.id] > 0 && FU.per[ship.id] !== FUEL_DEFAULT[ship.id];
  fuEl.perReset.hidden = !custom;
  fuEl.perNote.textContent = (custom ? 'Your value; standard is ' + FUEL_DEFAULT[ship.id].toLocaleString('en-GB') + '.' : 'Standard value.') + (ship.id === 'titan' ? ' Titan: 3,000 is an assumption, check it in the game.' : '');
  fuEl.max.textContent = 'Full jump (' + RG.range.toFixed(1) + ' ly): ' + fuelText(RG.range) + (isoPrice() ? '' : ' · no price yet');
}

function bindFuel() {
  loadFuel();
  const roman = (sel, withZero) => { for (let n = 0; n <= 5; n++) { const o = document.createElement('option'); o.value = n; o.textContent = n === 0 ? '0 (no bonus)' : JDC_ROMAN[n] + ' (−' + n * 10 + '% fuel)'; sel.append(o); } };
  roman(fuEl.jfc); roman(fuEl.jfs);
  ISOTOPES.forEach((x, k) => { const o = document.createElement('option'); o.value = k; o.textContent = x.name; fuEl.iso.append(o); });
  const changed = () => { saveFuel(); renderPanel(); };
  fuEl.jfc.addEventListener('change', () => { FU.jfc = +fuEl.jfc.value; changed(); });
  fuEl.jfs.addEventListener('change', () => { FU.jfs = +fuEl.jfs.value; changed(); });
  fuEl.iso.addEventListener('change', () => { FU.iso = +fuEl.iso.value; changed(); });
  const num = (t) => { const v = parseFloat(String(t).replace(/[,\s]/g, '')); return Number.isFinite(v) && v > 0 ? v : NaN; };
  fuEl.price.addEventListener('change', () => {
    const id = ISOTOPES[FU.iso].id, t = fuEl.price.value.trim();
    if (!t) delete FU.manual[id];
    else { const v = num(t); if (Number.isNaN(v)) { flash('Type the price as a number, for example 520'); fuEl.price.value = ''; renderFuel(); fuEl.price.value = isoPrice() ? String(+isoPrice().toFixed(2)) : ''; return; } FU.manual[id] = v; }
    changed();
  });
  fuEl.priceEsi.addEventListener('click', () => { delete FU.manual[ISOTOPES[FU.iso].id]; changed(); ensurePrices(); });
  fuEl.refresh.addEventListener('click', () => { FU.state = 'none'; FU.tryAt = 0; FU.esiAt = 0; fetchPrices(); });
  fuEl.per.addEventListener('change', () => {
    const id = SHIPS[RG.ship].id, v = num(fuEl.per.value);
    if (Number.isNaN(v)) { flash('Type fuel per light year as a number, for example 700'); renderFuel(); fuEl.per.value = String(perLyOf(RG.ship)); return; }
    if (Math.round(v) === FUEL_DEFAULT[id]) delete FU.per[id]; else FU.per[id] = v;
    changed();
  });
  fuEl.perReset.addEventListener('click', () => { delete FU.per[SHIPS[RG.ship].id]; changed(); });
}
