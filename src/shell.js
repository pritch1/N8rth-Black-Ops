/* offers: UI, PINS, readJson, el, btn, TITLES, renderTabs, showSub, setPanelOpen, openTool, renderTools, closeTool, closeTop, onMapClick, ACT, loadActivity, hereSys, hudSys, select, openSystem, renderSystem, drawPins, ctxOpen, closeCtx, openCtx, renderHud, renderShell, bindShell */
/* shell: tabs, map tools, layers, HUD, System panel, pins, right-click menu (M6) */
const ICON = {
  roam: '<circle cx="12" cy="12" r="8.500"/><path d="M12 1.800v5M12 17.200v5M1.800 12h5M17.200 12h5"/><circle cx="12" cy="12" r="2" fill="currentColor"/>',
  wh: '<circle cx="12" cy="12" r="9.500"/><path d="M12 6.500a5.500 5.500 0 1 1-5.500 5.500"/><circle cx="12" cy="12" r="1.800" fill="currentColor"/>',
  layers: '<path d="M3 6l6-2.5 6 2.5 6-2.5v14.5L15 20.5 9 18l-6 2.5z"/><path d="M9 3.5V18M15 6v14.5"/>',
  kills: '<path d="M12 3c-4.7 0-8 3.2-8 7.4 0 2.6 1.3 4.6 3.2 5.8V20h9.6v-3.8c1.9-1.2 3.2-3.2 3.2-5.8C20 6.2 16.7 3 12 3z"/><circle cx="9" cy="11" r="1.7"/><circle cx="15" cy="11" r="1.7"/><path d="M10.6 20v-2.4M13.4 20v-2.4"/>',
  system: '<g transform="rotate(-24 12 12)"><path d="M12 12c1.2-2.6 5.4-2.4 6.6.2 1.4 3-1.8 5.8-6.2 5.8C6.600 18 2 15.500 2 12M12 12c-1.200 2.600-5.400 2.400-6.600-.200C4 8.800 7.200 6 11.600 6 17.400 6 22 8.500 22 12"/><circle cx="12" cy="12" r="1.700" fill="currentColor"/></g><path d="M19.500 3.600v2M18.500 4.600h2M4.500 18.800v1.600M3.700 19.600h1.600" stroke-width="1.300"/>',
  pin: '<path d="M12 21.500s7-6.400 7-11.700A7 7 0 0 0 5 9.800c0 5.300 7 11.700 7 11.700z"/><circle cx="12" cy="9.800" r="2.500"/>',
  settings: '<circle cx="12" cy="12" r="3.200"/><path d="M12 2.800l1.200 2.900 3-1.100 1 3.100 3.100 1-1.100 3 2.900 1.200-2.900 1.200 1.100 3-3.100 1-1 3.100-3-1.100-1.200 2.900-1.200-2.900-3 1.100-1-3.100-3.100-1 1.100-3L1.900 12.900l2.900-1.200-1.100-3 3.100-1 1-3.100 3 1.100z" transform="translate(0 -.9)"/>',
};
/* 0.17.117: Map, WH, Roam first, in that order (the owner's). 0.17.114: Roam is a view of the map, not a window. 0.17.81: five tools, with WH six (they were eight; 2D/3D, Layers and Links are one window, "Me" is the round portrait button). Each closes when pressed again */
const TOOLS = [['layers', 'Map'], ['wh', 'WH'], ['roam', 'Roam'], ['kills', 'Kills'], ['system', 'System'], ['pin', 'Pins'], ['settings', 'Settings']];
const UI = { open: new Set(), tab: 'blops', sub: 'range', sel: -1, sys: -1 };
const PINS = [];
const toolEl = {};
const readJson = (k) => { try { return JSON.parse(store.get(k) || 'null'); } catch (_) { return null; } };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };

/* ---------- tabs ---------- */
const TITLES = { range: 'Jump range', route: 'Jump route', fleet: 'Fleet', intel: 'Intel', hunters: 'Hunters', pulse: 'Pulse', roam: 'Roam' };
function renderTabs() {
  const page = UI.tab === 'blops' ? UI.sub : UI.tab;
  for (const b of $('tabs').children) b.setAttribute('aria-pressed', String(b.dataset.tab === UI.tab));
  for (const b of $('subtabs').children) b.setAttribute('aria-pressed', String(b.dataset.sub === UI.sub));
  $('subtabs').hidden = UI.tab !== 'blops';
  for (const p of rpEl.body.querySelectorAll('[data-page]')) p.hidden = p.dataset.page !== page;
  $('rpTitle').textContent = TITLES[page];
  rpEl.sum.hidden = UI.tab !== 'blops';
  if ((page === 'fleet' || page === 'intel') && typeof OP !== 'undefined' && OP.bound) renderOps(); /* M17 */
}
function showSub(sub) { if (RO.on) roShow(false); UI.tab = 'blops'; UI.sub = sub; renderTabs(); }
function setPanelOpen(open) { rpEl.body.hidden = !open; rpEl.head.setAttribute('aria-expanded', String(open)); invalidateFx(); }

/* ---------- tools ---------- */
function renderTools() {
  for (const [id] of TOOLS) {
    const t = toolEl[id], on = id === 'roam' ? RO.on : UI.open.has(id);
    t.box.classList.toggle('open', on);
    t.main.setAttribute('aria-expanded', String(on));
    if (id !== 'roam') $('win-' + id).hidden = !on;
  }
}
function openTool(id) {
  if (id === 'wh' && RO.on) roShow(false);
  UI.open.add(id);
  if (innerWidth <= 700) { setPanelOpen(false); for (const x of [...UI.open]) if (x !== id) UI.open.delete(x); } /* 0.17.80: on a phone one thing at a time */
  $('wins').append($('win-' + id)); /* newest at the bottom of the stack */
  renderTools(); renderShell();
  if (id === 'wh') { hoStart(); renderWh(); }
  if (id === 'settings') { if (OP.bound) renderOps(); statusCheck(false); if (LG.state === 'in' && !SH.loaded) { SH.gen = -1; shLoad(); } } /* 0.17.16: retry the alliance load (Admin parts) */ /* M16: server status, only when Settings opens */
  $('win-' + id).scrollIntoView({ block: 'nearest' });
}
function closeTool(id) { UI.open.delete(id); renderTools(); if (id === 'wh') whClosed(); }
function pressTool(id) {
  if (id === 'roam') { if (!RO.on && LG.state !== 'in') { flash('Log in first: the Roam view shows what is around you.'); return; } roShow(!RO.on); return; }
  if (UI.open.has(id)) { closeTool(id); return; }
  if (id === 'system') UI.sys = UI.sel >= 0 ? UI.sel : hudSys(); /* 0.17.98: the system you tapped comes first */
  openTool(id);
}
function closeTop() { const id = [...UI.open].pop(); if (id) closeTool(id); } /* Esc: the window opened last */
function onMapClick() { closeCtx(); }

/* ---------- system activity (public ESI, no login; covers the last hour) ---------- */
const ACT = { jumps: null, kills: null, at: 0, tried: 0, busy: null, failed: false };
function loadActivity() { /* whoever asks while it is being read waits for the same answer */
  const now = Date.now();
  if (ACT.busy) return ACT.busy;
  if ((ACT.at && now - ACT.at < 3600000) || (ACT.tried && now - ACT.tried < 300000)) return Promise.resolve();
  ACT.tried = now;
  return (ACT.busy = readActivity());
}
async function readActivity() {
  const q = '?compatibility_date=' + CONFIG.esiDate + '&user_agent=' + enc('NORTH-BLACK-OPS/' + VERSION + ' (unofficial fan tool)');
  const get = async (p) => {
    const opt = { headers: { Accept: 'application/json' } };
    let r = await fetch(ESI_BASE + '/universe/' + p + q, opt);
    if (r.status === 404) r = await fetch(ESI_BASE + '/latest/universe/' + p + '/', opt); /* older route, as for location */
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return new Map((await r.json()).map((x) => [x.system_id, x]));
  };
  try {
    const [j, k] = await Promise.all([get('system_jumps'), get('system_kills')]);
    ACT.jumps = j; ACT.kills = k; ACT.at = Date.now(); ACT.failed = false;
  } catch (_) { ACT.failed = true; }
  ACT.busy = null; /* before drawing: the panel says "loading" while this is set */
  renderShell();
}
function activityOf(i) { /* a system that is not in ESI's list had none */
  if (!ACT.at) return null;
  const id = DATA.systems[i][0], k = ACT.kills.get(id) || {}, j = ACT.jumps.get(id) || {};
  return { jumps: +j.ship_jumps || 0, ship: +k.ship_kills || 0 };
}

/* ---------- HUD and System panel ---------- */
const hereSys = () => (LG.state === 'in' && LG.loc.sys >= 0 ? LG.loc.sys : -1);
const hudSys = () => (hereSys() >= 0 ? hereSys() : UI.sel);
function select(i) { UI.sel = i; UI.sys = i; renderShell(); }
function renderHud() {
  const h = $('hud'), i = hudSys(), w0 = whHere();
  h.textContent = '';
  if (w0) { const c = el('span', 'whc', w0.cls); c.style.setProperty('--c', WH_COL[w0.cls]); h.append(el('span', 'l', 'You are in'), el('b', '', w0.n), c, el('span', '', w0.fx || 'No effect')); h.title = 'Click for what is known of this system'; return; }
  if (i < 0) { h.append(el('span', 'l', 'No system'), el('span', '', 'Click one on the map')); h.title = 'Open the System panel'; return; }
  if (hereSys() >= 0) loadActivity();
  const a = activityOf(i), sec = el('span', 's', secText(sSec[i]));
  sec.style.color = SEC_COLORS[sBand[i]];
  h.append(el('span', 'l', hereSys() >= 0 ? 'You are in' : 'Selected'), el('b', '', sName[i]), sec,
    el('span', '', 'Kills ' + (a ? a.ship : '—')), el('span', '', 'Jumps ' + (a ? a.jumps : '—')));
  const w = dangerOf(i); if (w) h.append(el('span', 'dgr', FLAG_NAME[w.type])); /* 0.17.98 */
  h.title = w ? FLAG_NAME[w.type] + ' (' + w.src + '): ' + w.text + '. Click for the System panel.' : a ? 'Ship kills and jumps in the last hour. Click for the System panel.' : 'Click for the System panel' + (ACT.failed ? ' (kills and jumps could not be loaded).' : ' and to load kills and jumps.');
}
function openSystem(i) { UI.sys = i; openTool('system'); }
function renderSystem() {
  const box = $('sysBody'), i = UI.sys >= 0 ? UI.sys : hudSys();
  box.textContent = '';
  if (i < 0) { box.append(el('p', 'soon', 'Click a system on the map, or search for one.')); return; }
  loadActivity();
  const head = el('div'), sec = el('div', '', 'Security ' + secText(sSec[i]) + ' · ' + secClass(sSec[i]));
  sec.style.color = SEC_COLORS[sBand[i]];
  head.append(el('div', 'sysn', sName[i]), el('div', 'ago', REGIONS[sReg[i]]), sec);
  box.append(head);
  const kv = (k, v) => { const d = el('div', 'kv'); d.append(el('span', '', k), el('b', '', v)); box.append(d); };
  if (RG.origin >= 0 && RG.origin !== i) {
    kv('From origin', tdist(RG.origin, i).toFixed(2) + ' ly');
    kv(SHIPS[RG.ship].name, sHigh[i] ? 'high-sec, cannot jump' : RG.inR[i] ? 'in range · ' + fuelShort(RG.dist[i]) : 'out of range');
  }
  const a = activityOf(i);
  if (a) { kv('Jumps, last hour', String(a.jumps)); kv('Ship kills, last hour', String(a.ship)); }
  else kv('Kills and jumps', ACT.failed && !ACT.busy ? 'could not be loaded' : 'loading…');
  intelRows(i, kv); foeRows(i, kv); hoRows(i, kv);
  kbSystem(i, box, kv); /* M11 */
  const row = el('div', 'row');
  for (const [label, fn] of actions(i)) if (label !== 'Inspect') row.append(btn('btn sm', label, fn));
  box.append(row);
}
/* the same actions for the right-click menu and the System panel */
function actions(i) {
  const a = [['Inspect', () => openSystem(i)], [PINS.includes(i) ? 'Unpin' : 'Pin', () => togglePin(i)]];
  if (RG.origin !== i) a.push(['Set origin', () => { setOrigin(i, 'pick'); invalidateFx(); flash('Origin: ' + sName[i]); }],
    [TG.t === i ? 'Clear target' : 'Set target', () => { setTarget(TG.t === i ? -1 : i, 'card'); invalidateFx(); }]);
  if (hoLine(DATA.systems[i][0])) a.push(['Where the hole leads', () => whPick(DATA.systems[i][0])]);
  a.push(...intelActions(i), ...foeActions(i), ['Centre', () => focusSystem(i)]);
  return a;
}

/* ---------- pins ---------- */
function savePins() { store.set('nbo.pins', JSON.stringify(PINS.map((i) => DATA.systems[i][0]))); }
function togglePin(i) {
  const k = PINS.indexOf(i);
  if (k >= 0) PINS.splice(k, 1); else PINS.push(i);
  savePins(); renderPins(); renderShell(); invalidateFx();
  flash((k >= 0 ? 'Unpinned ' : 'Pinned ') + sName[i]);
}
function renderPins() {
  const ul = $('pins');
  ul.textContent = '';
  for (const i of PINS) {
    const li = el('li'), name = btn('pn', '★ ' + sName[i], () => focusSystem(i)), x = btn('px', '✕', () => togglePin(i));
    name.title = 'Centre on ' + sName[i]; x.setAttribute('aria-label', 'Unpin ' + sName[i]);
    li.append(name, x); ul.append(li);
  }
}
function renderPinWin() {
  const box = $('pinBody'), i = UI.sel;
  box.textContent = '';
  if (i >= 0 && !PINS.includes(i)) box.append(btn('btn sm', 'Pin ' + sName[i], () => togglePin(i)));
  box.append(el('p', 'soon', PINS.length ? PINS.length + ' pinned. They show as stars on the map and as chips you can click.' : 'No pins yet. Click a system, then press Pin here, or right-click a system.'));
}
function drawPins() {
  if (!PINS.length || !LY.pins) return;
  const r = Math.min(7, 1 + M.scale * 0.05);
  for (const i of PINS) {
    const x = toScreenX(curX[i]), y = toScreenY(curY[i]) - r - 9;
    if (x < -12 || x > M.W + 12 || y < -12 || y > M.H + 12) continue;
    fxc.beginPath();
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, d = k % 2 ? 3 : 7; fxc.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); }
    fxc.closePath(); fxc.lineWidth = 2.5; fxc.strokeStyle = 'rgba(7,11,18,0.9)'; fxc.stroke(); fxc.fillStyle = '#ffd24a'; fxc.fill();
  }
}

/* ---------- right-click (or long-press) menu ---------- */
const ctxOpen = () => !$('ctx').hidden;
function closeCtx() { $('ctx').hidden = true; }
function openCtx(i, x, y) {
  const m = $('ctx');
  hideTip(); M.hover = -1; invalidateFx();
  m.textContent = '';
  m.append(el('div', 'ct', sName[i]));
  for (const [label, fn] of actions(i)) {
    const b = btn('', label, () => { closeCtx(); select(i); fn(); });
    b.setAttribute('role', 'menuitem'); m.append(b);
  }
  m.hidden = false;
  m.style.left = clamp(x + 4, 6, Math.max(6, M.W - m.offsetWidth - 6)) + 'px';
  m.style.top = clamp(y + 4, 6, Math.max(6, M.H - m.offsetHeight - 6)) + 'px';
}

/* ---------- everything that shows live data ---------- */
function renderShell() {
  renderHud();
  $('routeFrom').textContent = RG.origin >= 0 ? 'From ' + sName[RG.origin] + ' · ' + SHIPS[RG.ship].name + ' ' + RG.range.toFixed(1) + ' ly' : 'No origin set yet';
  if (UI.open.has('system')) renderSystem();
  if (UI.open.has('pin')) renderPinWin();
  if (UI.open.has('kills')) renderKills(); /* M11 */
  if (UI.tab === 'pulse' && PU.started && PU.lastSel !== hudSys()) { PU.lastSel = hudSys(); if (PU.sys < 0) renderPulse(); } /* M13: follows the selected system */
}

function bindShell() {
  const layers = readJson('nbo.layers'), pins = readJson('nbo.pins');
  if (layers) for (const k in LY) if (typeof layers[k] === 'boolean') LY[k] = layers[k];
  if (Array.isArray(pins)) for (const id of pins) { const i = idById.get(id); if (i !== undefined && !PINS.includes(i)) PINS.push(i); }

  for (const [id, label] of TOOLS) {
    const box = el('div', 'tool'), main = btn('tb', undefined, () => pressTool(id));
    box.dataset.tool = id;
    main.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICON[id] + '</svg>';
    main.append(el('span', '', label));
    box.append(main); $('tools').append(box);
    toolEl[id] = { box, main };
    if (id !== 'roam') $('win-' + id).querySelector('.wx').addEventListener('click', () => closeTool(id));
  }
  for (const c of document.querySelectorAll('[data-layer]')) {
    c.checked = LY[c.dataset.layer];
    c.addEventListener('change', () => { LY[c.dataset.layer] = c.checked; for (const x of document.querySelectorAll('[data-layer="' + c.dataset.layer + '"]')) x.checked = c.checked; store.set('nbo.layers', JSON.stringify(LY)); invalidate(); });
  }
  $('tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (!b) return; if (RO.on) roShow(false); const same = UI.tab === b.dataset.tab && !rpEl.body.hidden; UI.tab = b.dataset.tab; setPanelOpen(!same); renderTabs(); }); /* 0.17.81: the same button folds the panel away again */
  $('subtabs').addEventListener('click', (e) => { const b = e.target.closest('[data-sub]'); if (!b) return; const same = UI.sub === b.dataset.sub && !rpEl.body.hidden; setPanelOpen(!same); showSub(b.dataset.sub); });
  $('routeEdit').addEventListener('click', () => showSub('range'));
  $('hud').addEventListener('click', () => { if (whHere()) locateMe(); else if (UI.open.has('system')) closeTool('system'); else openSystem(hudSys()); });
  document.addEventListener('pointerdown', (e) => { if (ctxOpen() && !$('ctx').contains(e.target)) closeCtx(); });
  renderTabs(); renderTools(); renderPins(); renderShell();
}
