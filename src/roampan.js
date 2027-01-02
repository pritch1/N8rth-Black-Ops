/* offers: roAll, roPanel, roPick, roTap, roTip, roHead, roSeg, roNums, roSize, roSysName, roAwayShort, roNames, bindRoam */
/* roampan: the panels of the ROAM view (0.17.114): the bar over the map, the panel on the left (you or the system you picked, the next gates, what is hot near you, capital
   pilots) and the list on the right (kills as they come in, the open Thera and Turnur holes). */
const roHead = (a, b) => { const e = el('p', 'rhd', a); if (b) e.append(el('span', '', b)); return e; };
function roSeg(list, cur, fn) { const s = el('div', 'rgs'); for (const [k, t, col] of list) { const b = btn('', t, () => fn(k)); b.setAttribute('aria-pressed', String(String(k) === String(cur))); if (col) b.style.color = col; s.append(b); } return s; }
const roNums = (l) => { const n = el('div', 'rnum'); for (const [v, t, x] of l) { const d = el('div'), b = el('b', '', String(v)); if (x) b.append(x); d.append(b, el('span', '', t)); n.append(d); } return n; };
const roSize = (n) => el('span', 'rtag' + (!n ? ' npc' : n < 6 ? ' solo' : n < 16 ? '' : ' big'), !n ? 'NPC' : n === 1 ? 'Solo' : n + ' pilots');
const roSecEl = (i) => { const s = el('i', '', secText(sSec[i])); s.style.color = SEC_COLORS[sBand[i]]; return s; };
const RO_CAPS = ['capital', 'supercarrier', 'titan'];
function roCapTag(m) { const s = el('span', 'rcap' + (m.pilot ? '' : ' npc')), i = el('img'); s.title = (m.pilot ? 'A pilot in a ' + RO_CAPS[m.big - 1] : 'An NPC capital') + ' killed somebody here, ' + roAge(roMins(m.t)) + (roMins(m.t) < 1 ? '' : ' ago'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', s.title); i.src = 'art/c' + RO_CAPS[m.big - 1] + '.png'; i.alt = ''; s.append(i); return s; }
function roSysName(i) { const b = btn('', sName[i], (e) => { e.stopPropagation(); roPick(i); }), m = roCapsAt(i), w = dangerOf(i), l = [b, roSecEl(i)]; if (m) l.push(roCapTag(m)); { const b = roBombTag(i); if (b) l.push(b); } if (w) { const d = el('span', 'rflag', FLAG_NAME[w.type]); d.title = w.text; l.push(d); } return l; }
const roUp = (i) => { const d = RO.up ? RO.up[i] : 0; return RO.up ? el('i', d > 9 ? 'up' : d < -9 ? 'dn' : 'q', d > 9 ? '▲' + roNum(d) : d < -9 ? '▼' + roNum(-d) : '=') : ''; };
const roLast = (i) => { const l = roKillsAt(i); return l.length ? roAge(roMins(l[0].t)) : '–'; };
const roAwayShort = (i) => { const d = roFar(i); return d < 0 ? '–' : d + (roByHole(i) ? ' w' : ''); };
function roTable(list, away) { /* systems with their numbers. away: how far, for a list of places; without: the next gates, with the hour's kills */
  const t = el('table', 'rgt'), h = t.createTHead().insertRow(), body = t.createTBody(); for (const x of ['System', ...(away ? ['Away'] : []), 'Jumps', 'NPC kills', ...(away ? ['Last'] : ['Kills', 'Last'])]) { const c = el('th', '', x); c.scope = 'col'; if (x === 'Last') c.title = 'The last kill by pilots'; h.append(c); }
  const cell = (r, text, cls) => { const c = r.insertCell(); c.textContent = text; if (cls) c.className = cls; return c; };
  for (const i of list) {
    const r = body.insertRow(), hot = roKillsAt(i).length > 0, dead = Math.max(RO.dead ? RO.dead[i] : 0, roKillsAt(i).length); r.addEventListener('click', () => roPick(i)); r.insertCell().append(...roSysName(i));
    if (away) cell(r, roAwayShort(i)).title = roAway(i); cell(r, RO.j ? roNum(RO.j[i]) : '–'); cell(r, RO.npc ? roNum(RO.npc[i]) : '–').append(roUp(i));
    if (!away) cell(r, String(dead), dead ? 'hot' : 'q'); cell(r, roLast(i).replace(' min', 'm'), hot ? 'hot' : 'q');
  }
  return t;
}
/* ---------- kills as a list ---------- */
function roKills(list, sys) {
  const u = el('ul', 'rkl');
  for (const k of list) {
    const who = k.who ? roPilot(k.who) : null, b = btn(roMins(k.t) < 2 ? 'new' : '', undefined, () => (who ? roPickPilot(k.who) : roPick(k.i))), w = el('span', 'w');
    if (sys) w.append(sName[k.i] + (roAway(k.i) ? ', ' + roAway(k.i) : '') + '. ');
    const big = [...(k.who && k.caps.length === 1 ? [kbName(k.who, 'A pilot') + ' in a ' + kbName(k.caps[0])] : k.caps.map((c) => kbName(c))), ...(k.npc ? [kbName(k.npc) + ' (NPC)'] : [])];
    if (big.length) w.append(el('b', k.caps.length ? 'cp' : 'cn', big.join(', '))); if (k.by.length) w.append((big.length ? ', ' : 'By ') + k.by.map((s) => kbName(s)).join(', '));
    b.append(el('span', 'a', roAge(roMins(k.t))), el('span', 's', kbName(k.ship, 'Structure') + (k.isk >= 1 ? ', ' + roIsk(k.isk) : '')), roSize(k.n), w); const li = el('li'); li.append(b); u.append(li);
  }
  return u;
}

/* ---------- the panel on the left ---------- */
const RP = { hist: new Map(), open: false };
function roHist(i) { /* 48 hours of one system, asked for when the fold is open */
  const id = DATA.systems[i][0], h = RP.hist.get(id); if (h && (h.busy || Date.now() - h.at < 1200000)) return h;
  const n = { busy: true, at: Date.now(), l: h ? h.l : null }; RP.hist.set(id, n); if (RP.hist.size > 60) RP.hist.delete(RP.hist.keys().next().value);
  roAsk('hours?sys=' + id).then((j) => { n.l = Array.isArray(j.hours) ? j.hours : []; }).catch(() => { n.err = true; n.at = Date.now() - 1140000; }).then(() => { n.busy = false; if (RO.on) roPanel(); });
  return n;
}
function roGraph(name, a) {
  const m = Math.max(...a, 1), f = el('figure'), c = el('figcaption', '', name), g = el('div', 'rhrs'); c.append(el('b', '', 'most ' + roNum(Math.max(...a, 0)))); g.setAttribute('role', 'img'); g.setAttribute('aria-label', name + ', last ' + a.length + ' hours, most ' + Math.max(...a, 0) + ', now ' + (a[a.length - 1] || 0));
  a.forEach((v, k) => { const b = el('i', k === a.length - 1 ? 'nw' : k < a.length - 24 ? 'old' : ''); b.style.height = 1 + v / m * 38 + 'px'; b.title = roNum(v) + ', ' + (a.length - 1 - k ? (a.length - 1 - k) + ' h ago' : 'last hour'); g.append(b); }); f.append(c, g); return f;
}
function roCard(i, here) {
  const h = el('div', 'rl'), k = roKillsAt(i), w = dangerOf(i); h.append(el('b', '', sName[i]), roSecEl(i), el('span', '', REGIONS[sReg[i]]), el('span', 'here', here ? 'You are here' : roAway(i)));
  const o = [h, roNums([[RO.j ? roNum(RO.j[i]) : '–', 'jumps'], [RO.npc ? roNum(RO.npc[i]) : '–', 'NPC kills', roUp(i)], [Math.max(k.length, RO.dead ? RO.dead[i] : 0), k.length ? 'last ' + roAge(roMins(k[0].t)) : 'kills']])];
  if (w) o.push(el('p', 'rwarn', FLAG_NAME[w.type] + ': ' + w.text)); return o;
}
async function roDest(i) { /* the autopilot of the character this panel follows */
  const c = roChar(); if (!c || !c.alt) { setWaypoint(i); return; }
  if (!(c.alt.scopes || []).includes('esi-ui.write_waypoint.v1')) { flash(c.name + '\'s login has no Waypoints permission.'); return; }
  try { const r = await fetch(ESI_BASE + '/ui/autopilot/waypoint?compatibility_date=' + CONFIG.esiDate + '&add_to_beginning=false&clear_other_waypoints=true&destination_id=' + DATA.systems[i][0], { method: 'POST', headers: { Authorization: 'Bearer ' + await altToken(c.alt, false) } }); flash(r.ok ? 'Destination of ' + c.name + ': ' + sName[i] : 'EVE refused the waypoint (HTTP ' + r.status + ').'); } catch (_) { flash('Could not reach EVE (ESI) to set the waypoint.'); }
}
function roOld() { /* says so when the numbers stand still */
  const l = [], n = RO.k[0]; if (RO.kErr && !RO.kAt) l.push('The kills could not be loaded (' + RO.kErr + ').'); else if (RO.kAt && (!n || roMins(n.t) > 20)) l.push('No kill has come in for ' + (n ? roAge(roMins(n.t)) : 'over an hour') + ': the kill feed seems to stand still.');
  if (RO.hErr && !RO.hAt) l.push('EVE\'s hourly numbers could not be loaded (' + RO.hErr + ').'); else if (RO.hAt && Date.now() - RO.hAt > 7800000) l.push('Jumps and NPC kills are ' + roAge(roMins(RO.hAt / 1000)) + ' old.'); return l;
}
function roBody() {
  const c = RO.cfg, o = [], chars = roChars(), me = roWhere(), pick = RO.sel >= 0 && RO.sel !== me ? RO.sel : -1, show = pick >= 0 ? pick : me;
  for (const t of roOld()) o.push(el('p', 'rwarn', t));
  if (RO.look) return o.concat(plPage());
  if (chars.length > 1) { const s = el('div', 'rgs chars'); for (const x of chars) { const b = btn('', undefined, () => { RO.who = x.id; RO.sel = -1; RC.sel = 0; roWalk(); roAll(); roGoMe(M.scale < 24 ? 0 : M.scale); invalidate(); }); b.append(el('b', '', x.name), el('span', '', x.sys >= 0 ? sName[x.sys] : x.wh || 'not known')); b.setAttribute('aria-pressed', String(x.id === roChar().id)); s.append(b); } o.push(s); }
  if (c.v === 'war' && pick < 0) return o.concat(roWarList());
  if (c.v === 'bomb' && pick < 0) return o.concat(roBombList());
  if (c.v === 'caps' && pick < 0) return o.concat(roPilot(RC.sel) ? roPilotCard(roPilot(RC.sel)) : roPilotList());
  const two = el('div', 'rtwo'), mini = roPipCan() ? btn('btn', RO.pip ? 'Close small window' : 'Small window', () => roPipOpen()) : null;
  if (pick >= 0) { o.push(...roCard(pick)); two.append(btn('btn pri', 'Set destination', () => roDest(pick)), btn('btn', 'Close', () => { RO.sel = -1; roAll(); invalidate(); })); o.push(two); }
  else if (me >= 0) { o.push(...roCard(me, true), ...roBombWarn(me)); if (mini) { two.append(mini); o.push(two); } o.push(roHead('Next gates')); if (!ADJ.s) buildAdj(); o.push(roTable([...ADJ.l.slice(ADJ.s[me], ADJ.s[me + 1])], false)); }
  else { const w = roChar() && roChar().wh; o.push(el('p', 'sub', w ? 'You are in ' + w + ': there are no gates from here. The numbers of New Eden are on the map.' : 'Waiting for your location from EVE. Press a system on the map to see it here.')); if (mini) { two.append(mini); o.push(two); } }
  if (show >= 0) {
    { const b = roBombsAt(show, 24); if (b.length) o.push(roHead('Smartbombs on a gate here, 24 hours'), ...b.slice(0, 3).map(roBombCard)); }
    const wars = roWarsAt(show, 24); if (wars.length) o.push(roHead(wars.length > 1 ? 'Battles here, 24 hours' : 'Battle here, 24 hours'), ...wars.slice(0, 4).map(roWarCard));
    const m = roCapsAt(show), here = roBitesHere(show); if (m) o.push(roHead('Capitals here, last 6 hours'), roKills(m.l.slice(0, 5), false));
    for (const h of HO.l.filter((x) => x.id === DATA.systems[show][0])) { const d = el('div', 'rhl'); d.style.setProperty('--c', HUBS[h.hub][1]); d.append(el('b', '', 'Open hole to ' + HUBS[h.hub][0]), el('span', '', [h.sig, holeSize(h.h), holeLeft(h.end) + ' left'].filter(Boolean).join(', '))); o.push(d); }
    if (here.length) { const u = el('ul', 'rkl'); for (const p of here.slice(0, 5)) u.append(roPilotRow(p, roSays(p) + roSeen(p))); o.push(roHead('Capital pilots who bit here'), u); }
    const d = el('details', 'rfold'), s = el('summary', '', 'When is it busy here? 48 hours'); d.open = RP.open; d.append(s); d.addEventListener('toggle', () => { if (RP.open !== d.open) { RP.open = d.open; roPanel(); } });
    if (RP.open) { const h = roHist(show), g = el('div', 'rgr'); if (h.l && h.l.length) g.append(roGraph('NPC kills', h.l.map((x) => x[2])), roGraph('Jumps', h.l.map((x) => x[1])), roGraph('Ships and pods killed', h.l.map((x) => x[3]))); else g.append(el('p', 'sub', h.busy ? 'Loading…' : h.err ? 'Could not be loaded. It is tried again in a minute.' : 'No numbers yet.')); d.append(g); } o.push(d);
  }
  if (RO.dist || RO.holes) {
    const hot = []; for (let i = 0; i < N; i++) { const a = roFar(i); if (a < 0 || a > c.near) continue; const v = roVal(i); if (v && !(v[3] && c.v === 'hunt')) hot.push([i, v]); }
    if (c.v !== 'war') hot.sort((a, b) => (c.v === 'live' ? a[1][2] - b[1][2] : b[1][0] - a[1][0])); if (c.v !== 'war') o.push(roHead(RO_VIEWS[c.v] + ' near you'), roSeg([[5, '5 jumps'], [10, '10 jumps'], [15, '15 jumps']], c.near, (k) => { roCfg({ near: k }); roPanel(); }), hot.length ? roTable(hot.slice(0, 7).map((x) => x[0]), true) : el('p', 'sub', RO.npc || c.v === 'live' ? 'Nothing within ' + c.near + ' jumps in this view.' : 'Loading…'));
    const edge = []; if (RO.j) for (let i = 0; i < N; i++) if (RO.edge[i] && RO.j[i] >= RO_BUSY && roFar(i) >= 0 && roFar(i) <= c.near) edge.push(i); if (edge.length) o.push(roHead('Busy ways out of high-sec', RO_BUSY + ' jumps or more'), roTable(edge.sort((a, b) => RO.j[b] - RO.j[a]).slice(0, 4), true));
    if (HO.l.length) o.push(el('p', 'sub', 'w = by wormhole, through Thera or Turnur.'));
  }
  o.push(el('p', 'sub', (RO.hAt ? 'Jumps and NPC kills: EVE\'s numbers of ' + new Date(RO.hAt).toISOString().slice(11, 16) + ' for the hour before. ' : '') + 'Kills come in 2 to 4 minutes after they happen.')); return o;
}
/* new content without losing the place, the keyboard focus or a press that is under way */
function roSwap(box, nodes) {
  if (RO.held) { RO.later = true; return; } const top = box.scrollTop, tabs = box.querySelector('.pltabs'), ty = tabs ? tabs.scrollTop : 0, a = document.activeElement, all = () => [...box.querySelectorAll('button,summary,select,a')], n = a && box.contains(a) ? all().indexOf(a) : -1;
  box.replaceChildren(...nodes); box.scrollTop = top; if (ty && box.querySelector('.pltabs')) box.querySelector('.pltabs').scrollTop = ty; if (n >= 0) { const b = all()[n]; if (b && b.textContent.slice(0, 12) === a.textContent.slice(0, 12)) b.focus({ preventScroll: true }); }
}
function roPanel() { if (!RO.on) return; const b = $('roBody'), a = document.activeElement; if (a && a.id === 'roPaste' && b.contains(a) && a.value) return; const s = rpEl.body.scrollTop; roSwap(b, roBody()); rpEl.body.scrollTop = s; }

/* ---------- the bar over the map, and the list on the right ---------- */
function roBar() {
  const c = RO.cfg, set = (o) => { roCfg(o); RO.look = false; RO.sel = o.v ? -1 : RO.sel; if (o.v && o.v !== 'caps') RC.sel = 0; if (o.v) hideTip(); roAll(); invalidate(); }, may = Object.entries(RO_VIEWS).filter(([k]) => k !== 'caps' || RO.may);
  const l = [roSeg(innerWidth > 700 ? may : may.map(([k, t]) => [k, { hunt: 'Hunt', npc: 'NPC', bomb: 'Bombs', caps: 'Caps' }[k] || t]), RO.look ? '' : c.v, (v) => set({ v }))]; l[0].id = 'roV'; l[0].setAttribute('aria-label', 'What the map shows');
  if (RO_SUB[c.v]) l.push(roSeg(RO_SUB[c.v], c[c.v], (k) => set({ [c.v]: k })));
  l.push(roSeg([['1', innerWidth <= 1400 ? 'Pilots' : 'Pilot look-up']], RO.look ? '1' : '', () => { RO.look = !RO.look; setPanelOpen(true); if (RO.look && innerWidth <= 700) roCfg({ side: false }); hideTip(); roAll(); rpEl.body.scrollTop = 0; })); /* 0.17.117 */
  l.push(roSeg([['1', innerWidth <= 1400 ? 'Live' : 'Live and Thera']], c.side ? '1' : '', () => { roCfg({ side: !c.side }); roAll(); invalidate(); })); for (const x of l) x.setAttribute('role', 'group'); roSwap($('roViews'), l); $('roKey').textContent = RO_KEY[c.v];
}
const roMass = (h) => (h[2] ? holeSize(h).replace(' and smaller', '') : 'size not known');
let near5 = { sig: '', m: new Map() };
function roSide() {
  const c = RO.cfg, a = $('roSide'); a.hidden = !RO.on || !c.side; if (a.hidden) return;
  $('roClock').textContent = new Date().toISOString().slice(11, 16);
  roSwap($('roFeedSeg'), [roSeg([['10', '10 jumps'], ['20', '20 jumps'], ['all', 'All'], ['cap', 'Capitals']], c.feed, (k) => { roCfg({ feed: k }); $('roFeed').scrollTop = 0; roSide(); })]);
  const l = roFeed(); roSwap($('roFeed'), [l.length ? roKills(l, true) : el('p', 'sub', !RO.kAt ? (RO.kErr ? 'The kills could not be loaded.' : 'Loading…') : c.feed === 'cap' ? 'No capital killed anybody in the last ' + (RO.may ? '6 hours.' : 'hour.') : c.feed === 'all' ? 'Nobody died in the last hour.' : roWhere() < 0 && !RO.holes ? 'Your location is not known: press All.' : 'Nobody died within ' + c.feed + ' jumps in the last hour.')]);
  const o = [roSeg([31000005, 30002086].map((id) => [id, HUBS[id]]).map(([id, h]) => [id, h[0] + ' ' + HO.l.filter((x) => x.hub === +id).length, h[1]]), c.hub, (k) => { roCfg({ hub: +k }); roSide(); })], mine = HO.l.filter((x) => x.hub === +c.hub).map((x) => ({ x, i: idById.get(x.id) })), known = mine.filter((q) => q.i !== undefined), gate = (i) => (RO.dist ? RO.dist[i] : -1);
  if (!HO.at) o.push(el('p', 'sub', HO.err || 'Loading the open holes…'));
  else {
    const way = known.filter((q) => gate(q.i) >= 0).sort((p, q) => gate(p.i) - gate(q.i))[0], sig = HO.l.map((x) => x.id).join() + RO.kAt + RO.hAt; if (near5.sig !== sig) near5 = { sig, m: new Map() };
    if (way) { const b = btn('rhl', undefined, () => roPick(way.i)); b.style.setProperty('--c', HUBS[c.hub][1]); b.append(el('b', '', 'Your way in: ' + sName[way.i] + ', ' + (gate(way.i) ? jumpsWord(gate(way.i)) : 'here')), el('span', '', [way.x.sig, roMass(way.x.h), holeLeft(way.x.end) + ' left'].filter(Boolean).join(', '))); o.push(b); }
    const around = (i) => { let v = near5.m.get(i); if (!v) { const d = gateHops(i); v = { k: 0, n: 0, m: null }; for (let s = 0; s < N; s++) if (d[s] >= 0 && d[s] <= 5 && !sHigh[s]) { v.k += roKillsAt(s).length; v.n += RO.npc ? RO.npc[s] : 0; const m = roCapsAt(s); if (m && (!v.m || (m.pilot && !v.m.pilot))) v.m = m; } near5.m.set(i, v); } return v; };
    const outs = known.filter((q) => q !== way && (!sHigh[q.i] || RO.edge[q.i])).map((q) => ({ ...q, v: around(q.i) })).sort((p, q) => q.v.k * 60 + q.v.n / 8 - p.v.k * 60 - p.v.n / 8), t = el('table', 'rgt'), h = t.createTHead().insertRow(), body = t.createTBody();
    for (const x of ['Out at', 'Kills', 'NPC kills', 'Left']) { const th = el('th', '', x); th.scope = 'col'; h.append(th); }
    for (const q of outs) { const r = body.insertRow(), f = r.insertCell(), k = r.insertCell(); f.append(btn('', sName[q.i], (e) => { e.stopPropagation(); roPick(q.i); }), roSecEl(q.i)); if (q.v.m) f.append(roCapTag(q.v.m)); f.append(el('small', '', REGIONS[sReg[q.i]])); k.textContent = String(q.v.k); k.className = q.v.k ? 'hot' : 'q'; r.insertCell().textContent = roNum(q.v.n); r.insertCell().textContent = holeLeft(way ? Math.min(way.x.end, q.x.end) : q.x.end).replace(/ h .*/, ' h'); r.addEventListener('click', () => roPick(q.i)); }
    if (outs.length) o.push(el('p', 'sub', 'Where it takes you, busiest first. Numbers: 5 jumps around the way out.'), t); else o.push(el('p', 'sub', 'No way out in low or null right now.'));
    const deep = known.length - outs.length - (way ? 1 : 0); o.push(el('p', 'sub', (deep ? deep + ' more come out deep in high-sec. ' : '') + 'Holes from EVE-Scout (Signal Cartel).'));
  }
  roSwap($('roHoles'), o);
}
function roAll() { $('roViews').hidden = $('roKey').hidden = !RO.on; if (RO.on) { roBar(); roPanel(); } roSide(); roPipDraw(); }
function roNames() { if (RO.on || RO.pip) { roPanel(); roSide(); if (RT.i >= 0 && RT.i === M.hover && !$('tip').hidden) { M.hover = -1; roTip(RT.i, RT.p); } } } /* names have come from EVE */

/* ---------- presses ---------- */
function roPick(i) { RO.look = false; RO.sel = i; RC.sel = RO.cfg.v === 'caps' ? RC.sel : 0; setPanelOpen(true); hideTip(); roAll(); rpEl.body.scrollTop = 0; roFocus(i); invalidate(); }
function roTap(i) { hideTip(); if (i < 0) return; RO.look = false; select(i); RO.sel = i === roWhere() ? -1 : i; setPanelOpen(true); roAll(); rpEl.body.scrollTop = 0; invalidate(); }
const RT = { i: -1, p: null };
function roTipWho(i) { /* 0.17.117: what each sign on the system stands for, and the pilots behind it */
  const l = [], ago = (t) => roAge(roMins(t)) + (roMins(t) < 1 ? '' : ' ago'), m = roCapsAt(i), mine = roChars().filter((c) => c.sys === i && c.id !== LG.id).map((c) => c.name); if (mine.length) l.push('Yours: ' + mine.join(', '));
  for (const c of roBombNow(i)) l.push(roBombTip(c));
  if (m) { const seen = new Set(); for (const x of m.l) { const who = x.who ? kbName(x.who, 'Pilot…') : x.npc ? '' : 'A pilot', ship = x.caps.length ? kbName(x.caps[0], 'capital') : x.npc ? kbName(x.npc, 'capital') + ' (NPC)' : 'capital', k = x.who || ship; if (seen.has(k)) continue; seen.add(k); if (seen.size > 4) { l.push('and more'); break; } l.push((who ? who + ' in a ' : '') + ship + ', ' + ago(x.t)); } }
  for (const w of roWarsAt(i, 24).slice(0, 2)) if (w.on || RO.cfg.v === 'war') l.push('Battle, ' + roIsk(w.isk) + ', started ' + ago(w.a) + (w.on ? ', still going on' : ''));
  for (const h of HO.l.filter((x) => x.id === DATA.systems[i][0])) l.push('Hole to ' + HUBS[h.hub][0] + ', ' + holeLeft(h.end) + ' left'); return l;
}
function roTip(i, p) { /* under the mouse */
  RT.i = i; RT.p = p; if (i === M.hover) return; M.hover = i; stage.classList.toggle('over', i >= 0); if (i < 0) { hideTip(); invalidateFx(); return; }
  const k = roKillsAt(i), d = roAway(i); showTipText(sName[i], REGIONS[sReg[i]] + ' · ' + secText(sSec[i]) + (d ? ' · ' + d : ''), [[RO.j ? roNum(RO.j[i]) + ' jumps, ' + roNum(RO.npc[i]) + ' NPC kills' : '', k.length ? k.length + (k.length === 1 ? ' kill, ' : ' kills, last ') + roAge(roMins(k[0].t)) : ''].filter(Boolean).join(' · '), ...roTipWho(i)].filter(Boolean).join('\n'), p.x, p.y); invalidateFx();
}
function bindRoam() {
  const c = readJson('nbo.roam'); if (c && typeof c === 'object') { const has = (v, l, d) => (l.includes(v) ? v : d), f = RO.cfg; RO.cfg = { v: has(c.v, Object.keys(RO_VIEWS), 'hunt'), war: has(c.war, ['3', '12', '24'], '24'), bomb: has(c.bomb, ['1', '6', '24'], '6'), sort: has(c.sort, ['isk', 'new', 'near'], 'isk'), live: has(c.live, ['5', '15', '60'], '60'), npc: has(c.npc, ['1', 'd'], '1'), near: has(c.near, [5, 10, 15], 10), feed: has(c.feed, ['10', '20', 'all', 'cap'], '20'), side: c.side === undefined ? f.side : !!c.side, hub: has(c.hub, [31000005, 30002086], 31000005), bait: has(c.bait, [-1, 0, 1, 2, 3, 4, 5, 6, 7], -1), reach: has(c.reach, ['10', '20', 'all'], 'all') }; } else if (innerWidth <= 1180) RO.cfg.side = false;
  if (RO.cfg.v === 'caps') RO.cfg.v = 'hunt'; /* shown once the server has said yes */
  for (const id of ['roBody', 'roSide', 'roViews']) $(id).addEventListener('pointerdown', () => { RO.held = true; });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (RO.held) setTimeout(() => { RO.held = false; if (RO.later) { RO.later = false; roAll(); } }, 60); }, true);
  $('roSideX').addEventListener('click', () => { roCfg({ side: false }); roAll(); invalidate(); });
}
