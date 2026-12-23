/* offers: UI, PINS, readJson, el, btn, TITLES, renderTabs, showSub, setPanelOpen, openTool, closeOnce, onMapClick, ACT, loadActivity, hereSys, hudSys, select, openSystem, renderSystem, drawPins, ctxOpen, closeCtx, openCtx, renderShell, bindShell */
/* shell: tabs, map tools (TOGGLE / STAY / ONCE), layers, HUD, System panel, pins, right-click menu (M6) */
const ICON = {
  me: '<circle cx="12" cy="12" r="4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  view: '<path d="M12 3 21 8v8l-9 5-9-5V8z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  layers: '<path d="M12 4 21 9l-9 5-9-5z"/><path d="M3 14l9 5 9-5"/>',
  kills: '<circle cx="12" cy="12" r="7"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6"/>',
  system: '<circle cx="12" cy="12" r="3.5"/><ellipse cx="12" cy="12" rx="10" ry="4.5" transform="rotate(-25 12 12)"/>',
  links: '<path d="M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5"/>',
  pin: '<path d="m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.9l-5.4 2.9 1.1-6.1L3.2 9.4l6.1-.8z"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
};
const TOOLS = [['me', 'Me', 'once'], ['view', '2D/3D', 'toggle'], ['layers', 'Layers', 'toggle'], ['kills', 'Kills', 'toggle'],
  ['system', 'System', 'stay'], ['links', 'Links', 'toggle'], ['pin', 'Pin', 'toggle'], ['settings', 'Settings', 'toggle']];
const MODES = ['toggle', 'stay', 'once'];
const MODE_HELP = { toggle: 'closes when you click the tool again', stay: 'stays open until you press its X', once: 'closes on the next map click or Esc' };
const UI = { modes: {}, open: new Set(), tab: 'blops', sub: 'range', sel: -1, sys: -1 };
for (const t of TOOLS) UI.modes[t[0]] = t[2];
const PINS = [];
const toolEl = {};
const readJson = (k) => { try { return JSON.parse(store.get(k) || 'null'); } catch (_) { return null; } };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };

/* ---------- tabs ---------- */
const TITLES = { range: 'Jump range', route: 'Jump route', fleet: 'Fleet', intel: 'Intel', hunters: 'Hunters', pulse: 'Pulse' };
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
function showSub(sub) { UI.tab = 'blops'; UI.sub = sub; renderTabs(); }
function setPanelOpen(open) { rpEl.body.hidden = !open; rpEl.head.setAttribute('aria-expanded', String(open)); invalidateFx(); }

/* ---------- tools ---------- */
function renderTools() {
  for (const [id, label] of TOOLS) {
    const t = toolEl[id], m = UI.modes[id], on = UI.open.has(id);
    t.box.classList.toggle('open', on);
    t.main.setAttribute('aria-expanded', String(on));
    t.badge.textContent = m.toUpperCase();
    t.badge.title = label + ' ' + MODE_HELP[m] + '. Click to change.';
    t.badge.setAttribute('aria-label', label + ' mode: ' + m + '. Click to change.');
    $('win-' + id).hidden = !on;
  }
}
function openTool(id) {
  UI.open.add(id);
  if (innerWidth <= 700) { setPanelOpen(false); for (const x of [...UI.open]) if (x !== id) UI.open.delete(x); } /* 0.17.80: on a phone one thing at a time */
  $('wins').append($('win-' + id)); /* newest at the bottom of the stack */
  renderTools(); renderShell();
  if (id === 'settings') { if (OP.bound) renderOps(); statusCheck(false); if (LG.state === 'in' && !SH.loaded) { SH.gen = -1; shLoad(); } } /* 0.17.16: retry the alliance load (Admin parts) */ /* M16: server status, only when Settings opens */
  $('win-' + id).scrollIntoView({ block: 'nearest' });
}
function closeTool(id) { UI.open.delete(id); renderTools(); }
function pressTool(id) {
  if (UI.open.has(id) && UI.modes[id] !== 'stay') { closeTool(id); return; }
  if (id === 'system') UI.sys = hudSys();
  openTool(id);
  if (id === 'me' && LG.state === 'in') locateMe();
}
function cycleMode(id) {
  UI.modes[id] = MODES[(MODES.indexOf(UI.modes[id]) + 1) % MODES.length];
  store.set('nbo.tools', JSON.stringify(UI.modes));
  renderTools();
  flash(TOOLS.find((t) => t[0] === id)[1] + ': ' + UI.modes[id].toUpperCase() + ', ' + MODE_HELP[UI.modes[id]]);
}
function closeOnce() { for (const id of [...UI.open]) if (UI.modes[id] === 'once') closeTool(id); }
function onMapClick() { closeCtx(); closeOnce(); }

/* ---------- system activity (public ESI, no login; covers the last hour) ---------- */
const ACT = { jumps: null, kills: null, at: 0, tried: 0, busy: false, failed: false };
async function loadActivity() {
  const now = Date.now();
  if (ACT.busy || (ACT.at && now - ACT.at < 3600000) || (ACT.tried && now - ACT.tried < 300000)) return;
  ACT.busy = true; ACT.tried = now;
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
  ACT.busy = false;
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
  const h = $('hud'), i = hudSys();
  h.textContent = '';
  if (i < 0) { h.append(el('span', 'l', 'No system'), el('span', '', 'Click one on the map')); h.title = 'Open the System panel'; return; }
  if (hereSys() >= 0) loadActivity();
  const a = activityOf(i), sec = el('span', 's', secText(sSec[i]));
  sec.style.color = SEC_COLORS[sBand[i]];
  h.append(el('span', 'l', hereSys() >= 0 ? 'You are in' : 'Selected'), el('b', '', sName[i]), sec,
    el('span', '', 'Kills ' + (a ? a.ship : '—')), el('span', '', 'Jumps ' + (a ? a.jumps : '—')));
  h.title = a ? 'Ship kills and jumps in the last hour. Click for the System panel.' : 'Click for the System panel' + (ACT.failed ? ' (kills and jumps could not be loaded).' : ' and to load kills and jumps.');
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
  intelRows(i, kv);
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
  a.push(...intelActions(i), ['Centre', () => focusSystem(i)]);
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
  if (UI.open.has('me')) {
    const inn = LG.state === 'in';
    $('meTxt').textContent = inn ? LG.name + ': ' + whereText() : 'Log in with EVE to see where you are.';
    $('meFollowRow').hidden = !inn; $('meGo').hidden = !inn; $('meLogin').hidden = inn; $('meFollow').checked = LG.follow;
  }
}

function bindShell() {
  const modes = readJson('nbo.tools'), layers = readJson('nbo.layers'), pins = readJson('nbo.pins');
  if (modes) for (const k in UI.modes) if (MODES.includes(modes[k])) UI.modes[k] = modes[k];
  if (layers) for (const k in LY) if (typeof layers[k] === 'boolean') LY[k] = layers[k];
  if (Array.isArray(pins)) for (const id of pins) { const i = idById.get(id); if (i !== undefined && !PINS.includes(i)) PINS.push(i); }

  for (const [id, label] of TOOLS) {
    const box = el('div', 'tool'), main = btn('tb', undefined, () => pressTool(id)), badge = btn('md', '', () => cycleMode(id));
    box.dataset.tool = id;
    main.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICON[id] + '</svg>';
    main.append(el('span', '', label));
    box.append(main, badge); $('tools').append(box);
    toolEl[id] = { box, main, badge };
    $('win-' + id).querySelector('.wx').addEventListener('click', () => closeTool(id));
  }
  for (const c of document.querySelectorAll('[data-layer]')) {
    c.checked = LY[c.dataset.layer];
    c.addEventListener('change', () => { LY[c.dataset.layer] = c.checked; for (const x of document.querySelectorAll('[data-layer="' + c.dataset.layer + '"]')) x.checked = c.checked; store.set('nbo.layers', JSON.stringify(LY)); invalidate(); });
  }
  $('tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) { UI.tab = b.dataset.tab; setPanelOpen(true); renderTabs(); } });
  $('subtabs').addEventListener('click', (e) => { const b = e.target.closest('[data-sub]'); if (b) { setPanelOpen(true); showSub(b.dataset.sub); } });
  $('routeEdit').addEventListener('click', () => showSub('range'));
  $('hud').addEventListener('click', () => { if (UI.open.has('system') && UI.modes.system !== 'stay') closeTool('system'); else openSystem(hudSys()); });
  $('meGo').addEventListener('click', locateMe);
  $('meLogin').addEventListener('click', openAcct);
  $('meFollow').addEventListener('change', () => setFollow($('meFollow').checked, false));
  document.addEventListener('pointerdown', (e) => { if (ctxOpen() && !$('ctx').contains(e.target)) closeCtx(); });
  renderTabs(); renderTools(); renderPins(); renderShell();
}
