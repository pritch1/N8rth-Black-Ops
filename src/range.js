/* offers: rpEl, renderLegend, renderPanel, refreshRange, setOrigin, setPick, pickAt, viewPads, shipClassOf, shipFollow, renderShipFollow, bindRange */
/* range: jump range maths and the Range panel (M2) */
const rpEl = {
  panel: $('rangePanel'), head: $('rpHead'), body: $('rpBody'), sum: $('rpSum'), origin: $('origin'), pick: $('pickBtn'), ship: $('shipSel'),
  jdc: $('jdc'), jdcOut: $('jdcOut'), big: $('rangeBig'), hide: $('hideOut'), all: $('allCls'), count: $('rpCount'), sub: $('rpSub'),
  tools: $('rpTools'), filter: $('rpFilter'), zoom: $('rpZoom'), list: $('rpList'), more: $('rpMore'), legend: $('legend'),
};
let rpShown = 15;

/* ---- maths: true 3D distance from the origin; high-sec is never a destination ---- */
function computeRange() {
  const o = RG.origin, ship = SHIPS[RG.ship];
  RG.range = rangeOf(ship.base, RG.jdc);
  RG.inR.fill(0); RG.hollow.fill(0); RG.tier.fill(-1); RG.list.length = 0; RG.count = 0; RG.highCount = 0;
  if (o < 0) { RG.vis.fill(1); return; }
  const ox = tX[o], oy = tY[o], oz = tZ[o], lim = RG.range + 1e-9;
  const maxLim = rangeOf(GROUPS[GROUPS.length - 1].base, RG.jdc) + 1e-9;
  const gr = GROUPS.map((g) => rangeOf(g.base, RG.jdc) + 1e-9);
  for (let i = 0; i < N; i++) {
    if (i === o) { RG.dist[i] = 0; continue; }
    const dx = tX[i] - ox, dy = tY[i] - oy, dz = tZ[i] - oz, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    RG.dist[i] = d;
    if (d <= lim) { if (sHigh[i]) { RG.hollow[i] = 1; RG.highCount++; } else { RG.inR[i] = 1; RG.list.push(i); RG.count++; } }
    if (RG.all && !sHigh[i] && d <= maxLim) { for (let g = 0; g < gr.length; g++) if (d <= gr[g]) { RG.tier[i] = g; break; } }
  }
  RG.list.sort((a, b) => RG.dist[a] - RG.dist[b] || a - b);
  if (RG.hideOut) { for (let i = 0; i < N; i++) RG.vis[i] = (i === o || RG.inR[i] || RG.hollow[i] || RG.tier[i] >= 0) ? 1 : 0; }
  else RG.vis.fill(1);
}

/* ---- panel ---- */
function filteredList() {
  const q = rpEl.filter.value.trim().toLowerCase();
  if (!q) return RG.list;
  return RG.list.filter((i) => sName[i].toLowerCase().includes(q) || REGIONS[sReg[i]].toLowerCase().includes(q));
}
function renderList() {
  const l = rpEl.list, f = filteredList();
  l.textContent = '';
  const frag = document.createDocumentFragment();
  for (const i of f.slice(0, rpShown)) {
    const li = document.createElement('li'), b = document.createElement('button');
    b.type = 'button'; b.className = 'rw'; b.dataset.i = i;
    const n = document.createElement('span'), sc = document.createElement('span'), ds = document.createElement('span'), rg = document.createElement('span');
    n.className = 'n'; n.textContent = sName[i];
    sc.className = 'sc'; sc.textContent = secText(sSec[i]); sc.style.color = SEC_COLORS[sBand[i]];
    ds.className = 'ds'; ds.textContent = RG.dist[i].toFixed(2) + ' ly';
    rg.className = 'rg'; rg.textContent = REGIONS[sReg[i]];
    const fu = document.createElement('span'); fu.className = 'fu'; fu.textContent = fuelShort(RG.dist[i]);
    const w = dangerOf(i); if (w) { fu.className = 'fu dgr'; fu.textContent = FLAG_NAME[w.type]; b.title = w.text; } /* 0.17.98: danger before fuel */
    b.append(n, sc, ds, rg, fu); li.append(b); frag.append(li);
  }
  l.append(frag);
  const left = f.length - rpShown;
  rpEl.more.hidden = left <= 0;
  if (left > 0) rpEl.more.textContent = 'Show more (' + left + ' left)';
  return f.length;
}
function renderLegend() {
  const items = [];
  items.push('<div class="li"><i class="sw g"></i>In range: you can jump here</div>');
  items.push('<div class="li"><i class="sw h"></i>High-sec in range: cannot jump (no cyno)</div>');
  items.push('<div class="li"><i class="sw o"></i>Your origin</div>');
  if (RG.hideOut && RG.origin >= 0) items.push('<div class="li"><i class="sw gr"></i>Grey: out of range</div>');
  if (RG.all) for (const g of GROUPS) items.push('<div class="li"><i class="sw" style="background:radial-gradient(circle,' + g.col + ' 0,' + g.col + '99 45%,transparent 72%)"></i>' + g.name + ' · ' + rangeOf(g.base, RG.jdc).toFixed(1) + ' ly</div>');
  if (TG.t >= 0) {
    items.push('<div class="li"><i class="sw t"></i>Target</div>');
    if (RG.origin >= 0) items.push(plShown() ? '<div class="li"><i class="sw p" style="background:#5ef0c8"></i>Safe route: landings coloured by tier (blue harbour, green quiet, amber foreign) · pink diamond: midpoint · violet: staging</div>' : '<div class="li"><i class="sw p"></i>Jump path (numbered landings) · pink diamond: midpoint · violet: staging</div>');
  }
  if (M.mode === '3d') items.push('<div class="li"><i class="sw d"></i>Dashed circle: range edge seen from above (height not shown)</div>');
  else items.push('<div class="li">2D schematic: glows show range, distances on screen are not to scale</div>');
  rpEl.legend.innerHTML = items.join('');
}
function renderPanel() {
  const ship = SHIPS[RG.ship];
  rpEl.sum.textContent = ship.name + ' · ' + RG.range.toFixed(1) + ' ly';
  rpEl.big.textContent = RG.range.toFixed(1) + ' ly';
  rpEl.jdcOut.textContent = JDC_ROMAN[RG.jdc] + (RG.jdc ? ' (+' + RG.jdc * 20 + '%)' : ' (no bonus)');
  const has = RG.origin >= 0;
  rpEl.tools.hidden = !has; rpEl.zoom.hidden = !has;
  rpEl.count.dataset.n = has ? RG.count : '';
  if (!has) {
    rpEl.count.textContent = 'Set an origin to see where you can jump.';
    rpEl.sub.textContent = 'Search above, or press "Pick on map" and click a system.';
    rpEl.list.textContent = ''; rpEl.more.hidden = true;
  } else {
    const shown = renderList(), q = rpEl.filter.value.trim();
    rpEl.count.innerHTML = '<b>' + RG.count.toLocaleString('en-GB') + '</b> system' + (RG.count === 1 ? '' : 's') + ' in range' + ((d) => d ? ' · <span class="dgr">' + d + ' with a camp or gang</span>' : '')(RG.list.filter((i) => dangerOf(i)).length);
    rpEl.sub.textContent = (RG.highCount ? RG.highCount + ' high-sec in range (cannot jump)' : 'No high-sec in range') + (q ? ' · ' + shown + ' match "' + q + '"' : '');
  }
  renderLegend();
  renderFuel();
  renderTarget();
  renderPlan();
  renderGates();
  renderShell();
  renderFleet();
  if (has) ensurePrices();
}
function refreshRange() { computeRange(); computeTarget(); renderPanel(); invalidate(); if (IN.started) intelChanged(); }

/* ---- origin ---- */
function setOrigin(i, how) {
  if (tipOpen()) hideTip();
  if (how !== 'follow' && LG.follow && LG.state === 'in') setFollow(false, true); /* choosing your own origin stops "follow my location" */
  if (how !== 'follow' && RF.id) { RF.id = 0; renderRangeFrom(); } /* 0.17.7: ... and "Range from" an extra character */
  RG.origin = i; rpEl.origin.value = i >= 0 ? sName[i] : '';
  if (RG.pick) setPick(false);
  rpShown = 15; refreshRange(); renderRangeFrom();
  if (i >= 0 && how === 'search') fitToRange();
}
function setPick(on) {
  RG.pick = on; rpEl.pick.setAttribute('aria-pressed', String(on));
  if (on && TG.pick) { TG.pick = false; tgEl.pick.setAttribute('aria-pressed', 'false'); }
  stage.classList.toggle('pick', on);
  if (on) { hideTip(); flash('Click a system on the map to make it your origin'); }
}
function pickAt(i) { if (i >= 0) setOrigin(i, 'pick'); else flash('Click right on a system to set it as origin'); }
/* how much of the map the open Range panel covers: left side on a laptop, bottom on a phone */
function viewPads() {
  const phone = window.innerWidth <= 700, pr = rpEl.panel.getBoundingClientRect(), sr = stage.getBoundingClientRect(), open = !rpEl.body.hidden;
  return { padL: !phone && open ? pr.right - sr.left + 12 : 0, padB: phone && open ? sr.bottom - pr.top + 8 : 0 };
}
function fitToRange() {
  const o = RG.origin; if (o < 0) return;
  if (WH.on) whShow(false);
  finishAnims();
  let a = curX[o], b = a, c = curY[o], d = c;
  const add = (i) => { if (curX[i] < a) a = curX[i]; if (curX[i] > b) b = curX[i]; if (curY[i] < c) c = curY[i]; if (curY[i] > d) d = curY[i]; };
  for (const i of RG.list) add(i);
  for (let i = 0; i < N; i++) if (RG.hollow[i]) add(i);
  if (M.mode === '3d') { const R0 = RG.range; a = Math.min(a, curX[o] - R0); b = Math.max(b, curX[o] + R0); c = Math.min(c, curY[o] - R0); d = Math.max(d, curY[o] + R0); } /* show the whole circle */
  const { padL, padB } = viewPads(), pad = 56;
  const w = Math.max(b - a, 1), h = Math.max(d - c, 1);
  const sc = clamp(Math.min((M.W - padL - 2 * pad) / w, (M.H - padB - 2 * pad) / h), M.minScale, 120);
  M.fitted = false;
  animateTo({ cx: (a + b) / 2 - padL / (2 * sc), cy: (c + d) / 2 - padB / (2 * sc), scale: sc }, 650);
}

/* ---- M15: ship class follows the ship you fly (Ship type permission) ---- */
const CLASS_OF_GROUP = { 'Black Ops': 'blops', Carrier: 'carrier', Dreadnought: 'dread', Supercarrier: 'super', Titan: 'titan', 'Force Auxiliary': 'fax', 'Jump Freighter': 'jf' };
function shipClassOf(typeId) { /* { name, group, idx (-1 = no jump class here) } */
  const s = SDB.id.get(typeId);
  if (!s) return { name: 'ship type ' + typeId, group: '', idx: -1 };
  const g = SDB.groups[s[3]] || '', id = CLASS_OF_GROUP[g];
  return { name: s[1], group: g, idx: id ? SHIPS.findIndex((x) => x.id === id) : -1 };
}
function shipFollow(auto) {
  const alt = rfAlt(), ship = alt ? alt.ship : LG.ship; /* 0.17.7: the character chosen in "Range from" */
  if (RG.followShip && LG.state === 'in' && ship) {
    const c = shipClassOf(ship);
    if (c.idx >= 0 && c.idx !== RG.ship) {
      RG.ship = c.idx; rpEl.ship.value = c.idx; rpShown = 15; refreshRange();
      if (auto) flash('Ship class: ' + SHIPS[c.idx].name + ' (' + (alt ? alt.name + ' flies' : 'you fly') + ' a ' + c.name + ')');
    }
  }
  renderShipFollow();
}
function renderShipFollow() {
  const inn = LG.state === 'in', row = $('shipFollowRow'), now = $('shipNow');
  row.hidden = !inn; now.hidden = !inn; $('shipFollowChk').checked = RG.followShip;
  if (!inn) return;
  if (!LG.at) { now.textContent = ''; now.hidden = true; return; }
  const alt = rfAlt();
  if (alt) { /* 0.17.7 */
    if (alt.scopes && !alt.scopes.includes(SCOPE_SHIP)) { now.textContent = alt.name + ' was added without the Ship type permission: remove and add the character again.'; return; }
    if (!alt.ship) { now.textContent = 'Reading ' + alt.name + '\'s ship from EVE…'; return; }
    const c = shipClassOf(alt.ship);
    now.textContent = alt.name + ' flies a ' + c.name + (c.group ? ' (' + c.group + ')' : '') + '. ' + (c.idx < 0 ? 'No jump drive: the class is left as you set it.' : RG.followShip ? 'The class follows it.' : 'Tick "Follow the ship I fly" to use its class.');
    return;
  }
  if (!LG.hasShip) { now.textContent = 'To follow the ship you fly, this login needs the Ship type permission: log out and in again.'; return; }
  if (!LG.ship) { now.textContent = 'Reading your ship from EVE…'; return; }
  const c = shipClassOf(LG.ship);
  now.textContent = 'You fly a ' + c.name + (c.group ? ' (' + c.group + ')' : '') + '. ' +
    (c.group === 'Lancer Dreadnought' ? 'Lancer range (base 4.0 ly) is not a class here; the class is left as you set it.' : c.idx < 0 ? 'No jump drive: the class is left as you set it.' : RG.followShip ? 'The class follows it.' : 'Tick "Follow the ship I fly" to use its class.');
}

function bindRange() {
  const mk = (s) => { const o = document.createElement('option'); o.value = SHIPS.indexOf(s); o.textContent = s.name + ' · base ' + s.base.toFixed(1) + ' ly'; return o; };
  const og = document.createElement('optgroup'); og.label = 'Optional';
  for (const s of SHIPS) (s.optional ? og : rpEl.ship).append(mk(s));
  rpEl.ship.append(og);
  rpEl.ship.value = RG.ship; rpEl.jdc.value = RG.jdc;

  $('rgFrom').addEventListener('change', (e) => rfSet(e.target.value)); /* 0.17.7 */
  rpEl.ship.addEventListener('change', () => {
    RG.ship = +rpEl.ship.value; rpShown = 15;
    if (RG.followShip && LG.state === 'in' && LG.hasShip && LG.ship) { RG.followShip = false; store.set('nbo.followship', '0'); flash('Follow the ship I fly is off: you chose a class yourself'); }
    refreshRange(); renderShipFollow();
  });
  RG.followShip = store.get('nbo.followship') !== '0';
  $('shipFollowChk').addEventListener('change', () => { RG.followShip = $('shipFollowChk').checked; store.set('nbo.followship', RG.followShip ? '1' : '0'); shipFollow(false); });
  rpEl.jdc.addEventListener('input', () => { RG.jdc = +rpEl.jdc.value; rpShown = 15; refreshRange(); });
  rpEl.hide.addEventListener('change', () => { RG.hideOut = rpEl.hide.checked; hideTip(); M.hover = -1; refreshRange(); });
  rpEl.all.addEventListener('change', () => { RG.all = rpEl.all.checked; refreshRange(); });
  rpEl.pick.addEventListener('click', () => setPick(!RG.pick));
  rpEl.zoom.addEventListener('click', fitToRange);
  rpEl.filter.addEventListener('input', () => { rpShown = 15; renderPanel(); });
  rpEl.more.addEventListener('click', () => { rpShown += 25; renderPanel(); });
  rpEl.list.addEventListener('click', (e) => { const b = e.target.closest('.rw'); if (b) focusSystem(+b.dataset.i); });
  rpEl.head.addEventListener('click', () => {
    setPanelOpen(rpEl.body.hidden);
  });
  const fromInput = () => {
    const t = rpEl.origin.value.trim();
    if (!t) { setOrigin(-1); return; }
    const i = findSystem(t);
    if (i < 0) { flash('No system found for "' + t + '"'); return; }
    setOrigin(i, 'search'); rpEl.origin.blur();
  };
  rpEl.origin.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); fromInput(); } });
  rpEl.origin.addEventListener('input', (e) => {
    if (e.inputType && e.inputType !== 'insertReplacementText') { if (!rpEl.origin.value && RG.origin >= 0) setOrigin(-1); return; }
    const i = nameIdx.get(rpEl.origin.value.trim().toLowerCase());
    if (i !== undefined) { setOrigin(i, 'search'); rpEl.origin.blur(); }
  });
  if (window.innerWidth <= 700) { rpEl.body.hidden = true; rpEl.head.setAttribute('aria-expanded', 'false'); }
  computeRange(); renderPanel();
}
