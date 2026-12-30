/* offers: renderWh, whClosed, whPick, whOpen, bindWhWin */
/* whwin: the Wormholes window (0.17.112), behind the WH button: which map, the open holes near you and how they look, the system you picked, finding systems. */
const WW = { ship: false, close: false, fx: false, find: false, own: {} };
const whTag = (c) => { const t = el('span', 'whc', c); t.style.setProperty('--c', WH_COL[c]); return t; };
const fold = (title, key, ...kids) => { const d = el('details', 'card'), b = el('div', 'fb'); d.open = !!WW[key]; b.append(...kids); d.append(el('summary', '', title), b); d.addEventListener('toggle', () => { WW[key] = d.open; }); return d; };
const sec = (i) => { const s = el('i', 'whs', secText(sSec[i])); s.style.color = SEC_COLORS[sBand[i]]; return s; };
const opt = (v, t) => { const o = el('option', '', t); o.value = v; return o; };
const mkg = (n) => Math.round(n).toLocaleString('en') + 'm kg';

/* ---------- picking ---------- */
const whTab = () => (WH.on ? 'j' : hoLed() || 'map');
const camNow = () => ({ cx: M.cx, cy: M.cy, scale: M.scale, fitted: M.fitted });
const camTo = (c) => { finishAnims(); if (!c || c.fitted) fitView(true); else { M.fitted = false; animateTo(c, 500); } };
function whLed(id, hub) { /* New Eden with the ways out of Thera or Turnur: id is it, or one of them. Map brings back the view you had before */
  const was = whTab(), cam = was === 'map' ? camNow() : WH.cam || (WH.on ? WH.back : null); whShow(false); WH.cam = cam; WH.sel = id;
  hideTip(); clearMarker(); openTool('wh'); renderWh(); $('wins').scrollTop = $('whBody').scrollTop = 0; if (was !== hub) hoFit(hub); invalidate();
}
function whClosed() { renderWh(); if (innerWidth <= 700 && hoLed()) hoFit(hoLed()); } /* a phone: the lines get the room the window took */
function whMap() { WH.roam = false; if (whTab() === 'map') { WH.sel = 0; renderWh(); return; } const cam = WH.cam; whShow(false); WH.sel = 0; WH.cam = null; if (cam) camTo(cam); renderWh(); invalidate(); }
function whPick(id, still) { /* a system of either map: its card, and the map that has it */
  const j = WH.byId.has(id), o = !j && hoAt(id)[0]; if (o) { whLed(id, HUBS[id] ? +id : o.hub); return; }
  if (!j) { whShow(false); openTool('wh'); focusSystem(idById.get(id), true); return; }
  WH.sel = id; whShow(true, () => { WH.sel = id; openTool('wh'); renderWh(); $('wins').scrollTop = $('whBody').scrollTop = 0; if (!still || !whInView(id)) whFocus(id, still ? M.scale : 0); invalidate(); });
}
function whOpen(id) { whShow(true, () => { WH.sel = id; openTool('wh'); renderWh(); $('wins').scrollTop = 0; whFocus(id, 48); }); }

/* ---------- one hole: what fits, how long, how much, how to close it ---------- */
const STAGES = { fresh: 'Fresh', half: 'Under half', crit: 'Critical' }, USUAL = { medium: [10, 60, 'a Gnosis with a 100MN prop'], large: [200, 300, 'the usual rolling battleship: Higgs rig, 100MN prop'] };
function holeBox(h, live) {
  const [n, to, jump, all, life, refill] = h, [t, c] = live ? HUBS[live.hub] : holeTo(to), d = el('div', 'hole'), kinds = WH.data.ships.filter((s) => s[1] <= jump), facts = el('dl', 'facts');
  const row = (k, v, cl) => facts.append(el('dt', '', k), el('dd', cl || '', v)), safe = (m) => Math.max(1, Math.ceil(all * 0.9 / m) - 1), blops = WH.data.ships.find((s) => s[0] === 'Black Ops')[1];
  d.style.setProperty('--c', c); d.append(el('b', '', t), el('i', '', n));
  if (live) row('Time left', holeLeft(live.end), live.end - Date.now() < 3600000 ? 'no' : '');
  if (jump) row('Biggest ship', jump >= 1310 ? 'Capitals' : jump >= 960 ? 'Freighters, Rorqual' : jump >= 160 ? 'Battleships, Orca' : jump >= 20 ? 'Battlecruisers' : 'Destroyers');
  if (jump) row('Black Ops', jump < blops ? 'Too heavy' : all ? 'Fit, ' + safe(blops) + ' jumps safely' : 'Fit', jump < blops ? 'no' : 'ok');
  if (!all) { row('Type', 'not reported'); d.append(facts); return d; }
  row('Stays open', life + ' h'); row('One jump', 'up to ' + mkg(jump)); row('In all', mkg(all) + (refill ? ', refills' : ' ± 10%')); d.append(facts);
  const ul = el('dl', 'facts ships'), notes = [el('p', 'sub', (refill ? '' : 'Jumps, in or out, before a fresh hole could shut. ') + 'Bare hulls: plates add weight, a running 100MN prop adds 50m.')];
  for (const [k, m] of kinds) ul.append(el('dt', '', k + (k === 'Supercarriers' ? ' *' : '')), el('dd', '', refill ? 'fits' : (safe(m) > 99 ? 'over 99' : safe(m)) + (safe(m) === 1 ? ' jump' : ' jumps')));
  if (jump >= 1600) notes.push(el('p', 'sub', '* By weight; not checked in the game.'));
  d.append(fold('Ships that fit', 'ship', ul, ...notes)); if (refill) { d.append(fold('Close this hole', 'close', el('p', 'sub', 'Not by weight: only ' + mkg(jump) + ' fits at a time and it refills itself. Wait it out, at most ' + life + ' h.'))); return d; }
  const kind = jump < 200 ? 'medium' : 'large', st = WW.own[kind] || (WW.own[kind] = { stage: 'fresh', c: USUAL[kind][0], h: USUAL[kind][1] }), seg = el('div', 'seg'), res = el('div', 'rplan'), wts = el('div', 'row wts');
  const upd = () => {
    for (const b of seg.children) b.setAttribute('aria-pressed', String(b.dataset.s === st.stage));
    const p = holePlan(h, st.stage, st.c, st.h), ol = el('ol'); res.textContent = ''; wts.hidden = st.stage === 'crit';
    if (p.bad) { res.append(el('p', 'no', p.bad)); return; }
    const q = el('p', '', 'Still needed: '); q.append(el('b', '', p.need + ' kg')); for (const s of p.steps) ol.append(el('li', '', s));
    res.append(q, ol, el('p', 'sub', (p.most ? 'At most ' : 'Up to ') + p.trips + (p.trips === 1 ? ' round trip.' : ' round trips, about ' + (p.trips - 1) * 5 + ' min for one pilot (EVE: 5 min before you can go the same way again).')));
  };
  for (const s in STAGES) { const b = btn('', STAGES[s], () => { st.stage = s; upd(); }); b.dataset.s = s; seg.append(b); }
  for (const [k, l] of [['c', 'Prop off'], ['h', 'Prop on']]) { const f = el('label', 'grow', l), i = el('input'); i.type = 'number'; i.min = 1; i.inputMode = 'numeric'; i.value = st[k]; i.addEventListener('input', () => { st[k] = +i.value; upd(); }); f.append(i); wts.append(f); }
  upd(); d.append(fold('Close this hole', 'close', seg, wts, el('p', 'sub', 'Your ship in million kg. To start with: ' + USUAL[kind][2] + '.'), res, el('p', 'sub', 'Worked out, not tried in the game. It assumes nobody else has used the hole. Always carry probes.'))); return d;
}

/* ---------- open holes ---------- */
function holeRow(id, text, right) { const b = btn('ifl', undefined, () => whPick(id)), t = el('span', 'iflt'), j = WH.byId.get(id); t.append(el('b', '', whName(id)), j ? whTag(j.cls) : sec(idById.get(id)), el('em', '', right || '')); b.append(t, el('span', '', text)); return b; }
let jita = null; const toJita = (id) => { const i = idById.get(id); if (i === undefined) return -1; if (!jita) jita = gateHops(nameIdx.get('jita')); return jita[i]; };
function exits(list, via) { /* the ways out of Thera or Turnur, nearest to Jita first */
  const far = (id) => { const n = toJita(id); return n < 0 ? 999 : n; };
  return list.sort((a, b) => far(a.id) - far(b.id)).map((o) => holeRow(o.id, (o.hs ? o.hs + ' in ' + HUBS[o.hub][0] + ' · ' : '') + holeSize(via && via.h[2] < o.h[2] ? via.h : o.h) + ' · ' + holeLeft(via ? Math.min(via.end, o.end) : o.end) + ' left', toJita(o.id) >= 0 ? 'Jita ' + toJita(o.id) : ''));
}
const upTo = (h) => 'up to ' + holeSize(h).replace(/ and smaller|frigates and /, '');
function hubCard(id, box) { /* Thera or Turnur on New Eden: every way out, nearest to you first */
  const l = hoAt(id), h = el('div', 'whn'), i = idById.get(id), far = (n) => (n < 0 ? 999 : n), kn = l.filter((o) => !WH.byId.has(o.id)).sort((a, b) => far(hoAway(a.id)) - far(hoAway(b.id)) || far(toJita(a.id)) - far(toJita(b.id))), wh = l.filter((o) => WH.byId.has(o.id));
  h.append(el('b', '', HUBS[id][0])); if (i !== undefined) h.append(sec(i)); h.append(el('em', '', l.length + (l.length === 1 ? ' hole' : ' holes') + ' open now')); h.firstChild.style.color = HUBS[id][1];
  box.append(h, el('p', 'sub', i === undefined ? 'Not a place in New Eden: on the map it stands in an empty spot.' : REGIONS[sReg[i]] + (hoAway(id) > 0 ? ' · ' + jumpsWord(hoAway(id)) + ' from you' : '')));
  for (const o of kn) { const a = hoAway(o.id), n = toJita(o.id); box.append(holeRow(o.id, REGIONS[sReg[idById.get(o.id)]] + ' · ' + holeLeft(o.end) + ' left' + (n >= 0 ? ' · Jita ' + n : '') + ' · ' + upTo(o.h), a >= 0 ? (a ? jumpsWord(a) : 'here') : '')); }
  if (wh.length) box.append(el('h3', 'whh', 'Into wormhole space'), ...wh.map((o) => holeRow(o.id, holeLeft(o.end) + ' left · ' + upTo(o.h))));
}
function openHere(id, box) {
  const l = hoAt(id); if (!l.length) return;
  if (HUBS[id]) { box.append(el('h3', 'whh', l.length + (l.length === 1 ? ' hole' : ' holes') + ' open now'), ...exits(l.slice())); return; }
  for (const o of l) { const on = HO.l.filter((e) => e.hub === o.hub && e !== o); box.append(el('h3', 'whh', 'Open now' + (o.sig ? ': scan down ' + o.sig : '')), holeBox(o.h, o)); if (on.length) box.append(el('h3', 'whh', HUBS[o.hub][0] + ' leads on to'), ...exits(on, o)); }
}
function listHoles(box) {
  const from = hoAway(30000142) >= 0 || hereSys() >= 0 || RG.origin >= 0, seen = [...new Set(HO.l.map((o) => o.id))].filter((id) => !WH.byId.has(id)).map((id) => [hoAway(id), id]).sort((a, b) => a[0] - b[0]), near = seen.filter(([a]) => a >= 0 && a <= WH.cfg.near), me = whHere();
  if (HO.at || HO.l.length) {
    const s = el('select'), f = el('div', 'fld'), l = el('label', '', hereSys() < 0 && RG.origin >= 0 && !me ? 'Jumps from your origin' : 'Jumps from you'); s.id = 'whNear'; l.htmlFor = 'whNear'; for (const n of [5, 10, 15, 20]) s.append(opt(n, 'Within ' + n + ' jumps')); s.value = String(WH.cfg.near); s.addEventListener('change', () => { whCfg({ near: +s.value }); renderWh(); invalidateFx(); }); f.append(l, s); box.append(f);
    if (me) box.append(el('p', 'sub', 'You are in a wormhole: there are no gate jumps to count.')); else if (!from) box.append(el('p', 'sub', 'Log your location in, or set an origin, to see what is near.'));
    else if (!near.length) { const x = seen.find(([a]) => a >= 0); box.append(el('p', 'sub', x ? 'None. The nearest is ' + whName(x[1]) + ', ' + jumpsWord(x[0]) + ' away.' : 'None open right now.')); }
    for (const [a, id] of near) { const o = hoAt(id)[0] || {}; box.append(HUBS[id] ? holeRow(id, hoLine(id), a ? jumpsWord(a) : 'here') : holeRow(id, 'To ' + HUBS[o.hub][0] + ' · ' + holeSize(o.h) + ' · ' + holeLeft(o.end) + ' left', a ? jumpsWord(a) : 'here')); }
  }
  ageLine(box);
}
function ageLine(box) {
  const age = HO.at ? Math.max(0, Math.round((Date.now() - HO.at) / 60000)) : -1;
  box.append(el('p', 'sub' + (HO.err || age > 20 ? ' warnl' : ''), (HO.err && (LG.state === 'in' ? HO.err + ' ' : '')) + (LG.state !== 'in' ? 'Log in to see the open holes.' : age < 0 ? (HO.err ? '' : 'Reading the list…') : 'Found by EVE-Scout (Signal Cartel). List of ' + (age < 1 ? 'just now' : age + ' min ago') + '. A hole somebody closed early can still be on it.')));
}

/* ---------- a wormhole system, your way in, finding systems ---------- */
const POWER = { C1: 0, C2: 1, C3: 2, C4: 3, C5: 4, C6: 5, C13: 5, Drifter: 1 };
function sysCard(p, box) {
  const h = el('div', 'whn'), out = (t, u) => { const a = el('a', 'btn sm', t); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; }, r = el('div', 'row');
  h.append(el('b', '', p.n)); if (p.cls !== p.n) h.append(whTag(p.cls)); if (p === whHere()) h.append(el('em', '', 'You are here')); box.append(h, el('p', 'sub', p.reg + (p.fx ? '' : ' · no effect'))); openHere(p.id, box);
  box.append(el('h3', 'whh', p.st.length > 1 ? 'Always has holes to' : 'Always has a hole to'), ...p.st.map((x) => holeBox(x)));
  if (p.unsure) box.append(el('p', 'sub warnl', 'Not certain: two sources differ on the holes here.'));
  if (p.fx) { const l = el('dl', 'facts'); for (const [n, good, v] of WH.data.fx[p.fx]) l.append(el('dt', '', n), el('dd', good ? 'ok' : 'no', v[POWER[p.cls]])); box.append(fold(p.fx, 'fx', l)); }
  r.append(btn('btn sm', 'Centre', () => whFocus(p.id, 48)), out('zKillboard', 'https://zkillboard.com/system/' + p.id + '/'), out('Anoikis', 'https://anoik.is/systems/' + p.n)); box.append(r);
}
function wayIn(box) {
  if (WH.trail.length < 2) return; const ul = el('ol', 'whway');
  WH.trail.slice().reverse().forEach((id, k) => { const li = el('li'), b = btn('', undefined, () => whPick(id)), j = WH.byId.get(id); b.append(el('b', '', whName(id)), j ? whTag(j.cls) : sec(idById.get(id))); if (!k) b.append(el('em', '', 'You are here')); li.append(b); ul.append(li); });
  box.append(el('h3', 'whh', 'Your way in, newest first'), ul, el('p', 'sub', 'Kept in this browser only. EVE does not say which hole you took.'), btn('btn sm', 'Clear', () => { WH.trail = []; store.del('nbo.whtrail'); renderWh(); invalidate(); }));
}
function finder() {
  const chips = el('div', 'whchips'), n = el('div', 'cnt'), F = WH.f, clear = btn('btn sm', 'Clear', () => { F.cls.clear(); F.fx = F.to = ''; to.lastChild.value = fx.lastChild.value = ''; upd(); });
  const pickOne = (id, label, list, key) => { const f = el('div', 'fld'), l = el('label', '', label), s = el('select'); l.htmlFor = s.id = id; for (const [v, t] of list) s.append(opt(v, t)); s.value = F[key]; s.addEventListener('change', () => { F[key] = s.value; upd(); }); f.append(l, s); return f; };
  const to = pickOne('whTo', 'Always leads to', [['', 'Anywhere'], ['hs', 'High-sec'], ['ls', 'Low-sec'], ['ns', 'Null-sec'], ...['C1', 'C2', 'C3', 'C4', 'C5', 'C6'].map((c) => [c.toLowerCase(), c])], 'to'), fx = pickOne('whFx', 'Effect', [['', 'Any'], ['-', 'No effect'], ...WH.data.effects.map((e) => [e, e])], 'fx');
  const upd = () => { for (const b of chips.children) b.setAttribute('aria-pressed', String(F.cls.has(b.textContent))); const on = F.cls.size || F.fx || F.to, k = WH.sys.filter((p) => (!F.cls.size || F.cls.has(p.cls)) && (!F.fx || (F.fx === '-' ? !p.fx : p.fx === F.fx)) && (!F.to || p.st.some((h) => h[1] === F.to))).length; n.textContent = ''; n.append(el('b', '', k.toLocaleString('en')), on ? ' match, the rest are grey' : ' systems'); clear.hidden = !on; invalidate(); };
  for (const c in WH_COL) { const b = btn('', c, () => { if (!F.cls.delete(c)) F.cls.add(c); upd(); }); b.style.setProperty('--c', WH_COL[c]); chips.append(b); }
  upd(); return [chips, to, fx, n, clear];
}

/* ---------- the window ---------- */
function renderWh(soft) { /* soft: the minute's round; never under your hands */
  const tab = whTab(), open = UI.open.has('wh'); $('whK').setAttribute('aria-pressed', String(tab === 'map')); $('whJ').setAttribute('aria-pressed', String(WH.on)); $('whStyle').hidden = !LY.holes; $('whAuto').checked = WH.cfg.auto;
  for (const b of $('whTabs').querySelectorAll('[data-hub]')) { const id = +b.dataset.hub, n = hoAt(id).length; b.style.setProperty('--c', HUBS[id][1]); b.setAttribute('aria-pressed', String(tab === id)); b.textContent = HUBS[id][0]; if (n) b.append(el('b', '', String(n))); }
  $('win-wh').classList.toggle('led', typeof tab === 'number'); $('whAuto').parentNode.hidden = typeof tab === 'number';
  $('whBack').hidden = open || typeof tab !== 'number'; /* the window is closed, the lines are still there */
  for (const b of $('whStyle').querySelectorAll('[data-hs]')) b.setAttribute('aria-pressed', String(b.dataset.hs === WH.cfg.style));
  if (!open) return; const a = document.activeElement; if (soft && a && /^(INPUT|SELECT)$/.test(a.tagName) && $('whBody').contains(a)) return;
  const top = $('wins').scrollTop, in2 = $('whBody').scrollTop, box = $('whSel'), list = $('whList'), more = $('whMore'), p = WH.on && WH.byId.get(WH.sel), i = idById.get(WH.sel); for (const e of [box, list, more]) e.textContent = '';
  if (p) sysCard(p, box); else if (tab === WH.sel) { hubCard(tab, box); ageLine(box); } else if (typeof tab === 'number') { const h = el('div', 'whn'), n = hoAway(WH.sel); h.append(el('b', '', sName[i]), sec(i)); if (n >= 0) h.append(el('em', '', n ? jumpsWord(n) + ' away' : 'You are here')); box.append(h, el('p', 'sub', REGIONS[sReg[i]])); openHere(WH.sel, box); }
  else if (tab === 'map') listHoles(list);
  $('whLive').hidden = tab !== 'map'; if (WH.on || (whHere() && tab === 'map')) wayIn(more); if (WH.on) more.append(fold('Find systems', 'find', ...finder())); $('wins').scrollTop = top; $('whBody').scrollTop = in2;
}
function bindWhWin() {
  $('whK').addEventListener('click', whMap); $('whBack').addEventListener('click', whMap);
  $('whJ').addEventListener('click', () => { const h = whHere(), again = WH.on; WH.sel = 0; whShow(true, () => { if (h && !again) whPick(h.id); else { renderWh(); invalidate(); } }); });
  $('whTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-hub]'); if (!b) return; const id = +b.dataset.hub; if (hoAt(id).length) whLed(id, id); else flash(LG.state !== 'in' ? 'Log in to see the open holes.' : HO.at ? 'No open holes of ' + HUBS[id][0] + ' right now.' : 'Still reading the list of open holes.'); });
  $('whStyle').addEventListener('click', (e) => { const b = e.target.closest('[data-hs]'); if (!b) return; whCfg({ style: b.dataset.hs }); renderWh(); invalidateFx(); });
  $('whAuto').addEventListener('change', () => whCfg({ auto: $('whAuto').checked })); renderWh();
}
