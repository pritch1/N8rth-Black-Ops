/* offers: KB, kbPut, kbFromDoc, kbFromSummary, kbTick, kbStart, kbName, iskText, agoText, kbArea, kbTiles, kbZk, zkLine, renderKills, loadMe, hoursBars, openStats, loadHistory, kbSystem, drawKills, bindKills */
/* kills: kill-board overlay, Kills window (Overview tiles, Corp & Alliance, Local intel, Me), System panel extras, My stats (M11).
   Sources: hourly ESI kills/jumps (always), live killmails from our Cloudflare server (/api/v1/summary) or zKillboard R2Z2 read directly
   (when the Intel live feed runs), the server's hourly history (/api/v1/history: busiest 150 systems each hour), and best-effort
   zKillboard stats (browser access untested). Killmails seen are kept for this session only (24 h, newest 3000). */
const KB_TILES = [['active', 'Most active system'], ['ratting', 'Ratting hotspot'], ['gate', 'Busiest gate'], ['pod', 'Pod alley'], ['danger', 'Danger index'],
  ['biggest', 'Biggest kill'], ['isk', 'ISK destroyed'], ['caps', 'Capitals seen'], ['quiet', 'Quietest neighbour']];
const KB_CAPS = new Set(['Carrier', 'Dreadnought', 'Force Auxiliary', 'Supercarrier', 'Titan', 'Lancer Dreadnought']);
const KB = {
  cfg: { tab: 'overview', area: 'near', off: [] },
  kills: new Map(), at: 0, src: '', err: '', busy: false, timer: 0,
  names: new Map(), nameQ: new Set(), nameT: 0,
  hist: null, histAt: 0, histTried: 0, histErr: false,
  zk: new Map(),                 /* 'allianceID:123' -> { at, data | null, err } */
  me: { at: 0, info: null, mails: null, err: '', busy: false, open: false },
};
const kbOn = (id) => !KB.cfg.off.includes(id);

/* ---------- killmail store ---------- */
function kbPut(r) {
  if (!r || !r.id || r.s === undefined || r.s < 0) return;
  if (!KB.kills.has(r.id)) KB.kills.set(r.id, r);
}
function kbFromDoc(doc) { /* a full killmail (R2Z2 packet or ESI /killmails/{id}/{hash}) */
  const k = doc && (doc.killmail || doc.esi || doc); /* v0.16.4: R2Z2 now sends it as "esi" */ if (!k || !k.killmail_id) return null;
  const v = k.victim || {}, z = doc.zkb || k.zkb || {}, att = Array.isArray(k.attackers) ? k.attackers : [];
  const s = idById.get(+k.solar_system_id); if (s === undefined) return null;
  const uniq = (f, n) => [...new Set(att.map(f).filter(Boolean))].slice(0, n);
  return { id: +k.killmail_id, t: Date.parse(k.killmail_time) || Date.now(), s, vc: +v.character_id || 0, vco: +v.corporation_id || 0, va: +v.alliance_id || 0, vs: +v.ship_type_id || 0,
    isk: +z.totalValue || 0, n: att.length, ac: uniq((a) => +a.character_id || 0, 20), sides: uniq((a) => +(a.alliance_id || a.corporation_id || 0), 8),
    aco: uniq((a) => +a.corporation_id || 0, 8), as: uniq((a) => +a.ship_type_id || 0, 10) };
}
function kbFromSummary(x) { /* one entry of our server's /api/v1/summary killmails */
  const s = idById.get(+x.solar_system_id); if (s === undefined || !x.killmail_id) return null;
  const v = x.victim || {}, ints = (a) => (Array.isArray(a) ? a.map((n) => +n).filter((n) => Number.isSafeInteger(n) && n > 0) : []);
  const va = +v.alliance_id || 0, vco = +v.corporation_id || 0, vside = va || vco;
  return { id: +x.killmail_id, t: Date.parse(x.killmail_time) || 0, s, vc: +v.character_id || 0, vco, va, vs: +v.ship_type_id || 0, isk: +x.total_value || 0, n: +x.attacker_count || 0,
    ac: ints(x.attackers).slice(0, 20), sides: ints(x.sides).filter((y) => y !== vside).slice(0, 8), aco: ints(x.attacker_corps).slice(0, 8), as: ints(x.attacker_ships).slice(0, 10) };
}
function kbPrune() {
  const now = Date.now();
  for (const [id, r] of KB.kills) if (now - r.t > 24 * 3600000) KB.kills.delete(id);
  if (KB.kills.size > 3000) { const l = [...KB.kills.values()].sort((a, b) => b.t - a.t).slice(3000); for (const r of l) KB.kills.delete(r.id); }
}
const kbList = (maxAgeMin) => { const now = Date.now(), out = []; for (const r of KB.kills.values()) if (now - r.t <= maxAgeMin * 60000 && r.t <= now + 300000) out.push(r); return out; };
const kbNeeded = () => !loggedOut() && (UI.open.has('kills') || KB.me.open || (IN.started && (LY.kills || UI.open.has('system'))) || (OP.cfg.watch.length > 0 && OP.cfg.watchOn)); /* M17: watchlist. 0.17.99: nothing while logged out */
async function kbTick() {
  clearTimeout(KB.timer); KB.timer = 0;
  if (!kbNeeded()) return;
  const eager = OP.cfg.watch.length > 0 && OP.cfg.watchOn, open = UI.open.has('kills') || KB.me.open || UI.open.has('system');
  KB.timer = setTimeout(kbTick, eager ? 60000 : document.hidden ? 300000 : open ? 60000 : 120000); /* 0.17.98: only marks on the map: every two minutes; nobody looking: every five */
  if (KB.busy) return;
  KB.busy = true; KB.tried = Date.now();
  try {
    const u = inUrl(); if (!u) throw new Error('no server');
    const r = await fetch(u + '/api/v1/summary', { headers: await intelHead(), cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (!j || !Array.isArray(j.killmails)) throw new Error('no killmails');
    for (const x of j.killmails) kbPut(kbFromSummary(x));
    KB.at = Date.now(); KB.src = 'our server'; KB.err = '';
  } catch (e) {
    KB.err = String(e && e.message || e);
    if (IN.feed.mode === 'direct' && IN.feed.at) KB.src = 'zKillboard direct';
    else if (!KB.at) KB.src = '';
  }
  KB.busy = false; kbPrune(); kbChanged();
  if (UI.open.has('system') && (IN.started || KB.at)) loadHistory();
}
function kbChanged() { roNames(); opsOnKills(); renderBr(); renderBrWin(); if (UI.open.has('kills')) renderKills(); if (UI.open.has('system')) renderSystem(); if (KB.me.open) renderStats(); invalidateFx(); }
function kbStart(look) { /* look: a pilot is looking at it now, so nothing older than a minute */ if (!KB.busy && (!KB.timer || ((look || UI.open.has('kills') || KB.me.open) && Date.now() - (KB.tried || 0) > 60000))) kbTick(); } /* 0.17.99: since the last try, not the last answer: a server in trouble was asked without a pause */

/* ---------- names (characters, corporations, alliances, ship types) via ESI /universe/names ---------- */
function kbName(id, fallback) {
  if (!id) return fallback || '?';
  const t = SDB.id.get(id); if (t) return t[1];
  const n = KB.names.get(id); if (n) return n;
  if (!KB.nameQ.has(id)) { KB.nameQ.add(id); if (!KB.nameT) KB.nameT = setTimeout(kbFlushNames, 250); }
  return fallback || '#' + id;
}
async function kbFlushNames() {
  KB.nameT = 0;
  const ids = [...KB.nameQ].filter((i) => !KB.names.has(i)).slice(0, 900); KB.nameQ.clear();
  if (!ids.length) return;
  try {
    const j = await esiJson('/universe/names', { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(ids) });
    for (const x of j || []) if (x && x.id && x.name) KB.names.set(+x.id, String(x.name).slice(0, 60));
    kbChanged();
  } catch (_) { for (const i of ids) KB.names.set(i, '#' + i); }
}
const shipGroup = (typeId) => { const t = SDB.id.get(typeId); return t ? SDB.groups[t[3]] : ''; };
const isCap = (typeId) => KB_CAPS.has(shipGroup(typeId));
const iskText = (v) => (v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(0) + 'k' : String(Math.round(v))) + ' ISK';
const agoText = (t) => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 60 ? m + ' min ago' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min ago'; };

/* ---------- area: near me (10 gate jumps), my region, everywhere ---------- */
function kbFocus() { return hereSys() >= 0 ? hereSys() : RG.origin; }
function kbArea() {
  const f = kbFocus(), mode = KB.cfg.area;
  if (f < 0 || mode === 'all') return { f, set: null, label: mode === 'all' ? 'everywhere' : 'everywhere (no location or origin set)' };
  const set = new Uint8Array(N);
  if (mode === 'region') { for (let i = 0; i < N; i++) if (sReg[i] === sReg[f]) set[i] = 1; return { f, set, label: REGIONS[sReg[f]] }; }
  const h = gateHops(f); for (let i = 0; i < N; i++) if (h[i] >= 0 && h[i] <= 10) set[i] = 1;
  return { f, set, label: 'within 10 jumps of ' + sName[f] };
}

/* ---------- Overview tiles ---------- */
function kbTiles(A) {
  const inA = (i) => i !== undefined && i >= 0 && (!A.set || A.set[i]), T = {}, esi = !!ACT.at, live = kbList(60).filter((r) => inA(r.s)), feed = KB.at || (IN.feed.mode === 'direct' && IN.feed.at);
  const esiNA = ACT.failed ? 'ESI could not be loaded' : 'loading ESI…', liveNA = feed ? 'no killmails here in the last hour' : 'needs the live feed (our server or zKillboard)';
  let best = { active: null, ratting: null, gate: null, pod: null }, sumK = 0, nSys = 0;
  if (esi) {
    for (let i = 0; i < N; i++) {
      if (!inA(i)) continue;
      if (A.set) nSys++;
      const id = DATA.systems[i][0], k = ACT.kills.get(id), j = ACT.jumps.get(id);
      const ship = k ? +k.ship_kills || 0 : 0, pod = k ? +k.pod_kills || 0 : 0, npc = k ? +k.npc_kills || 0 : 0, jumps = j ? +j.ship_jumps || 0 : 0;
      sumK += ship + pod;
      if (ship + pod > 0 && (!best.active || ship + pod > best.active.v)) best.active = { i, v: ship + pod, sub: ship + ' ships, ' + pod + ' pods' };
      const rs = npc / (1 + ship);
      if (npc > 0 && (!best.ratting || rs > best.ratting.v)) best.ratting = { i, v: rs, sub: npc + ' NPCs killed' + (ship ? ', ' + ship + ' ships lost' : '') };
      if (jumps > 0 && (!best.gate || jumps > best.gate.v)) best.gate = { i, v: jumps, sub: jumps + ' jumps' };
      if (pod > 0 && (!best.pod || pod > best.pod.v)) best.pod = { i, v: pod, sub: pod + ' pods' };
    }
    if (!A.set) nSys = N;
  }
  const esiTile = (key, b, empty) => (esi ? (b ? { i: b.i, value: sName[b.i], sub: b.sub, src: 'ESI hourly' } : { value: '—', sub: empty, src: 'ESI hourly' }) : { value: '—', sub: esiNA, src: 'ESI hourly' });
  T.active = esiTile('active', best.active, 'no kills in the last hour');
  T.ratting = esiTile('ratting', best.ratting, 'no NPC kills in the last hour');
  T.gate = esiTile('gate', best.gate, 'no jumps recorded');
  T.pod = esiTile('pod', best.pod, 'no pods lost');
  if (esi) { const x = nSys ? sumK / nSys : 0, d = Math.round(100 * (1 - Math.exp(-x / 0.15))); T.danger = { value: d + ' / 100', sub: sumK + ' kills in ' + nSys + ' systems, last hour (heuristic)', src: 'ESI hourly', lvl: d >= 60 ? 'bad' : d >= 30 ? 'warn' : 'ok' }; }
  else T.danger = { value: '—', sub: esiNA, src: 'ESI hourly' };
  if (live.length) {
    const big = live.reduce((a, b) => (b.isk > a.isk ? b : a));
    T.biggest = { i: big.s, value: kbName(big.vs, 'a ship') + ' · ' + iskText(big.isk), sub: sName[big.s] + ', ' + agoText(big.t), src: 'live feed' };
    T.isk = { value: iskText(live.reduce((a, b) => a + b.isk, 0)), sub: live.length + ' killmail' + (live.length === 1 ? '' : 's') + ', last hour', src: 'live feed' };
    const caps = live.filter((r) => isCap(r.vs) || r.as.some(isCap));
    T.caps = caps.length ? { i: caps[0].s, value: String(caps.length), sub: 'latest ' + sName[caps.sort((a, b) => b.t - a.t)[0].s] + ', ' + agoText(caps[0].t), src: 'live feed' } : { value: '0', sub: 'none, last hour', src: 'live feed' };
  } else for (const k of ['biggest', 'isk', 'caps']) T[k] = { value: '—', sub: liveNA, src: 'live feed' };
  const f = A.f;
  if (f < 0) T.quiet = { value: '—', sub: 'set an origin or log in', src: 'ESI hourly' };
  else if (!esi) T.quiet = { value: '—', sub: esiNA, src: 'ESI hourly' };
  else {
    if (!ADJ.s) buildAdj();
    let q = null;
    for (let e = ADJ.s[f]; e < ADJ.s[f + 1]; e++) {
      const v = ADJ.l[e], id = DATA.systems[v][0], k = ACT.kills.get(id), j = ACT.jumps.get(id);
      const kills = k ? (+k.ship_kills || 0) + (+k.pod_kills || 0) : 0, jumps = j ? +j.ship_jumps || 0 : 0;
      if (!q || kills < q.k || (kills === q.k && jumps < q.j)) q = { i: v, k: kills, j: jumps };
    }
    T.quiet = q ? { i: q.i, value: sName[q.i], sub: q.k + ' kills, ' + q.j + ' jumps (next to ' + sName[f] + ')', src: 'ESI hourly' } : { value: '—', sub: sName[f] + ' has no gates', src: 'ESI hourly' };
  }
  return T;
}

/* ---------- Corp & Alliance, Local intel ---------- */
function kbOwn() { return IN.cfg.own && IN.cfg.own.char === LG.id ? IN.cfg.own : null; }
function kbSideIs(r, own) { return (own.alliance && r.sides.includes(own.alliance)) || r.aco.includes(own.corp); }
function kbLostBy(r, own) { return (own.alliance && r.va === own.alliance) || r.vco === own.corp; }
function kbZk(kind, id) { /* best effort: zKillboard stats from the browser (CORS untested) */
  const key = kind + ':' + id, z = KB.zk.get(key), now = Date.now();
  if (z && now - z.at < (z.data ? 900000 : 300000)) return z;
  const e = { at: now, data: z ? z.data : null, err: '', busy: true }; KB.zk.set(key, e);
  fetch('https://zkillboard.com/api/stats/' + kind + '/' + id + '/', { headers: { Accept: 'application/json' } })
    .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then((j) => { e.data = j && typeof j === 'object' ? j : null; if (!e.data) e.err = 'empty'; })
    .catch((x) => { e.err = String(x && x.message || x); })
    .finally(() => { e.busy = false; e.at = Date.now(); kbChanged(); });
  return e;
}
function zkLine(z) {
  if (!z || z.busy && !z.data) return 'zKillboard stats: loading…';
  if (!z.data) return 'zKillboard stats could not be read from the browser (experimental).';
  const d = z.data;
  return 'zKillboard (all time): ' + (+d.shipsDestroyed || 0).toLocaleString('en-GB') + ' kills, ' + (+d.shipsLost || 0).toLocaleString('en-GB') + ' losses, ' + iskText(+d.iskDestroyed || 0) + ' destroyed.';
}

/* ---------- Kills window ---------- */
const kbEl = () => ({ body: $('kbBody'), stat: $('kbStat') });
function kbRow(parent, i, main, sub) {
  const b = el('button', 'kbr'); b.type = 'button'; if (i >= 0) b.dataset.i = i;
  b.append(el('b', '', main)); if (sub) b.append(el('span', '', sub)); parent.append(b); return b;
}
/* 0.17.118: the tiles in three groups, each kind of thing its own colour (his pick of three mock-ups): red = people die, green = targets, blue = traffic, gold = ISK, pink = capitals as on the map */
const KB_GROUPS = [['dg', 'Danger', 'danger', ['active', 'pod', 'caps']], ['hn', 'Hunting', '', ['ratting', 'gate', 'quiet']], ['ik', 'ISK', 'isk', ['biggest']]];
const KB_LOOK = { active: ['Most active', 'M12 3c-4.7 0-8 3.2-8 7.4 0 2.6 1.3 4.6 3.2 5.8V20h9.6v-3.8c1.9-1.2 3.2-3.2 3.2-5.8C20 6.200 16.700 3 12 3zM9 11h.01M15 11h.01'], pod: ['Pod alley', 'M12 3c4 3 5 7 5 10s-2 6-5 8c-3-2-5-5-5-8s1-7 5-10zM12 10v4'], caps: ['Capitals', 'M12 2l3 7 6 4-6 2-3 7-3-7-6-2 6-4z'],
  ratting: ['Ratting', 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 1v6M12 17v6M1 12h6M17 12h6'], gate: ['Busiest gate', 'M5 21V9a7 7 0 0 1 14 0v12M9 21v-9a3 3 0 0 1 6 0v9'], quiet: ['Quietest', 'M20 14A8 8 0 1 1 10 4a6.500 6.500 0 0 0 10 10z'], biggest: ['Biggest kill', 'M12 3l2.700 5.800 6.300.700-4.700 4.300 1.300 6.200L12 16.900 6.400 20l1.300-6.200L3 9.500l6.300-.700z'] };
function kbIcon(d) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p); return s; }
function kbTip(id, t) { return KB_TILES.find((x) => x[0] === id)[1] + ': ' + t.value + ', ' + t.sub + ' (' + t.src + ')'; }
function kbGroups(T) {
  const out = [];
  for (const [cls, name, head, ids] of KB_GROUPS) {
    const on = ids.filter(kbOn), top = head && kbOn(head) ? T[head] : null; if (!on.length && !top) continue;
    const g = el('section', 'kg ' + cls), h = el('div', 'kgh'); h.append(el('h3', '', name)); g.append(h);
    if (top) { /* the number of the whole group stands in its heading */
      const v = el('b', 'kgv' + (top.lvl ? ' ' + top.lvl : ''), top.value + (head === 'isk' && top.value !== '—' ? ' destroyed' : '')); v.dataset.tile = head; v.title = kbTip(head, top); h.append(v);
      if (head === 'danger' && top.lvl) { const m = el('div', 'kgm ' + top.lvl), b = el('i'); b.style.width = clamp(parseInt(top.value, 10) || 0, 2, 100) + '%'; m.append(b); g.append(m); } g.append(el('p', 'kgs', top.sub));
    }
    if (on.length) { const r = el('div', 'kgt'); for (const id of on) { const t = T[id], b = el('button', 'tile k-' + id); b.type = 'button'; b.dataset.tile = id; if (t.i >= 0) b.dataset.i = t.i; b.title = kbTip(id, t); b.append(kbIcon(KB_LOOK[id][1]), el('span', 'tl', KB_LOOK[id][0]), el('b', '', t.value), el('span', 'ts', t.sub)); r.append(b); } g.append(r); }
    out.push(g);
  }
  if (out.length) out.push(el('p', 'sub', 'ISK, biggest kill and capitals come from the live kills, the rest from EVE\'s hourly numbers.')); return out;
}
function renderKills() {
  const { body, stat } = kbEl(); if (!body) return;
  for (const b of $('kbTabs').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.kt === KB.cfg.tab));
  $('kbArea').value = KB.cfg.area;
  body.textContent = '';
  loadActivity();
  const A = kbArea(), liveN = kbList(60).length;
  stat.textContent = 'Area: ' + A.label + '. ' + (KB.src ? 'Live killmails from ' + KB.src + ' (' + liveN + ' in the last hour).' : 'Live killmails: not available' + (KB.err ? ' (our server: ' + KB.err + ')' : '') + '; hourly ESI only.');
  $('kbTileSet').hidden = KB.cfg.tab !== 'overview'; $('kbArea').parentElement.hidden = KB.cfg.tab === 'me' || KB.cfg.tab === 'corp';
  if (KB.cfg.tab === 'overview') {
    const l = kbGroups(kbTiles(A)); body.append(...(l.length ? l : [el('p', 'soon', 'All tiles are switched off. Open "Tiles" below to switch some on.')]));
    const box = $('kbTileChk'); box.textContent = '';
    for (const [id, label] of KB_TILES) { const l = el('label', 'chk sm'), c = el('input'); c.type = 'checkbox'; c.checked = kbOn(id); c.dataset.tileOn = id; l.append(c, document.createTextNode(' ' + label)); box.append(l); }
    return;
  }
  if (KB.cfg.tab === 'me') { renderStatsInto(body); return; }
  const own = kbOwn();
  if (!own) { body.append(el('p', 'soon', LG.state === 'in' ? 'Finding your corporation and alliance…' : 'Log in with EVE to see your corporation and alliance.')); if (LG.state === 'in') { IN.ownFor = 0; loadOwn(); } return; }
  const all = kbList(24 * 60), ownName = own.alliance ? kbName(own.alliance) : kbName(own.corp);
  if (KB.cfg.tab === 'corp') {
    const kills = all.filter((r) => kbSideIs(r, own)), losses = all.filter((r) => kbLostBy(r, own));
    body.append(el('div', 'kbh', ownName + (own.alliance ? ' (alliance)' : ' (corporation)')));
    const kv = (k, v) => { const d = el('div', 'kv'); d.append(el('span', '', k), el('b', '', v)); body.append(d); };
    kv('Kills (this session)', kills.length + ' · ' + iskText(kills.reduce((a, r) => a + r.isk, 0)));
    kv('Losses (this session)', losses.length + ' · ' + iskText(losses.reduce((a, r) => a + r.isk, 0)));
    const by = new Map(); for (const r of kills.concat(losses)) by.set(r.s, (by.get(r.s) || 0) + 1);
    const top = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    body.append(el('div', 'kbh', 'Top systems'));
    if (top.length) for (const [s, n] of top) kbRow(body, s, sName[s], n + ' killmail' + (n === 1 ? '' : 's')); else body.append(el('p', 'soon', KB.src ? 'Nothing seen yet this session.' : 'Needs the live feed.'));
    body.append(el('div', 'sub', zkLine(kbZk(own.alliance ? 'allianceID' : 'corporationID', own.alliance || own.corp))));
    return;
  }
  /* local intel */
  const inA = (i) => !A.set || A.set[i], loc = all.filter((r) => inA(r.s) && Date.now() - r.t < 3 * 3600000), blues = blueAlliances();
  const against = loc.filter((r) => kbLostBy(r, own)).sort((a, b) => b.t - a.t).slice(0, 10);
  body.append(el('div', 'kbh', 'Kills against ' + ownName + ' near you (3 h)'));
  if (against.length) for (const r of against) kbRow(body, r.s, kbName(r.vs, 'a ship') + ' · ' + iskText(r.isk), sName[r.s] + ', ' + agoText(r.t) + (r.vc ? ', pilot ' + kbName(r.vc) : ''));
  else body.append(el('p', 'soon', KB.src ? 'None seen.' : 'Needs the live feed.'));
  const host = new Map();
  for (const r of loc) for (const s of r.sides) {
    if (s === own.alliance || s === own.corp || blues.has(s) || IN.cfg.blues.some((b) => b.id === s)) continue;
    const h = host.get(s) || { n: 0, last: 0, s: -1 }; h.n++; if (r.t > h.last) { h.last = r.t; h.s = r.s; } host.set(s, h);
  }
  body.append(el('div', 'kbh', 'Hostile groups active near you (3 h)'));
  const hl = [...host.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 8);
  if (hl.length) for (const [id, h] of hl) kbRow(body, h.s, kbName(id), h.n + ' kill' + (h.n === 1 ? '' : 's') + ', last in ' + sName[h.s] + ', ' + agoText(h.last));
  else body.append(el('p', 'soon', KB.src ? 'None seen.' : 'Needs the live feed.'));
}

/* ---------- My stats ---------- */
async function loadMe(force) {
  const M0 = KB.me;
  if (LG.state !== 'in' || !LG.id || M0.busy) return;
  if (!force && M0.at && Date.now() - M0.at < 900000 && M0.info && M0.info.id === LG.id) return;
  M0.busy = true; M0.err = '';
  try {
    const c = await esiJson('/characters/' + LG.id, { headers: { Accept: 'application/json' } });
    M0.info = { id: LG.id, corp: +c.corporation_id || 0, alliance: +c.alliance_id || 0, sec: Number.isFinite(+c.security_status) ? +c.security_status : null };
  } catch (_) { M0.err = 'Could not reach EVE (ESI) for your character.'; }
  if (LG.hasKm) {
    try {
      const ua = 'user_agent=' + enc('NORTH-BLACK-OPS/' + VERSION + ' (unofficial fan tool)');
      const url = ESI_BASE + '/characters/' + LG.id + '/killmails/recent?compatibility_date=' + CONFIG.esiDate + '&' + ua;
      const get = async (f) => fetch(url, { headers: { Authorization: 'Bearer ' + await ensureToken(f), Accept: 'application/json' }, cache: 'no-store' });
      let r = await get(false); if (r.status === 401) r = await get(true);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const refs = (await r.json()).slice(0, 30), out = [];
      for (let k = 0; k < refs.length; k += 5) {
        const part = await Promise.all(refs.slice(k, k + 5).map((x) => esiJson('/killmails/' + (+x.killmail_id) + '/' + encodeURIComponent(String(x.killmail_hash)), { headers: { Accept: 'application/json' } }).catch(() => null)));
        for (const d of part) { const rec = kbFromDoc(d); if (rec) { if (d.victim && d.victim.character_id === LG.id) rec.mine = 'loss'; else rec.mine = 'kill'; out.push(rec); } }
      }
      M0.mails = out;
    } catch (e) { M0.mails = null; M0.err = 'EVE did not give your killmails (' + (e && e.message || e) + '). Is ' + SCOPE_KM + ' ticked on the EVE app? Then log out and in again.'; }
  }
  M0.at = Date.now(); M0.busy = false; kbChanged();
}
function hoursBars(counts, note) {
  const wrap = el('div', 'hbar'), max = Math.max(1, ...counts);
  const bars = el('div', 'bars');
  counts.forEach((c, h) => { const b = el('i'); b.style.height = Math.round(4 + 40 * c / max) + 'px'; b.title = String(h).padStart(2, '0') + ':00 UTC · ' + c; if (c === max && c > 0) b.className = 'pk'; bars.append(b); });
  const ax = el('div', 'ax'); for (const h of [0, 6, 12, 18, 23]) ax.append(el('span', '', String(h).padStart(2, '0')));
  wrap.append(bars, ax, el('div', 'sub', note));
  return wrap;
}
function renderStatsInto(box) {
  box.textContent = '';
  if (LG.state !== 'in') { box.append(el('p', 'soon', 'Log in with EVE to see your stats.')); return; }
  loadMe(false);
  const M0 = KB.me, info = M0.info && M0.info.id === LG.id ? M0.info : null;
  const head = el('div', 'msh'), im = el('img'); im.alt = ''; im.width = 64; im.height = 64; im.referrerPolicy = 'no-referrer'; im.src = portraitUrl(LG.id, 64); im.srcset = portraitUrl(LG.id, 128) + ' 2x';
  const who = el('div'); who.append(el('b', '', LG.name));
  if (info) {
    who.append(el('div', 'sub', kbName(info.corp, 'corporation') + (info.alliance ? ' · ' + kbName(info.alliance, 'alliance') : '')));
    if (info.sec !== null) { const s = el('div', '', 'Security status ' + info.sec.toFixed(2)); s.style.color = info.sec < -5 ? '#ff6b6b' : info.sec < 0 ? '#ffb454' : '#7dffb0'; who.append(s); }
  } else who.append(el('div', 'sub', M0.err || 'loading…'));
  head.append(im, who); box.append(head);
  const kv = (k, v) => { const d = el('div', 'kv'); d.append(el('span', '', k), el('b', '', v)); box.append(d); };
  const ses = kbList(24 * 60), sk = ses.filter((r) => r.ac.includes(LG.id)), sl = ses.filter((r) => r.vc === LG.id);
  kv('This session (live feed)', sk.length + ' kills, ' + sl.length + ' losses');
  if (M0.mails) {
    const k = M0.mails.filter((r) => r.mine === 'kill'), l = M0.mails.filter((r) => r.mine === 'loss');
    kv('Recent killmails (EVE)', k.length + ' kills, ' + l.length + ' losses');
    if (k.concat(l).some((r) => r.isk)) kv('ISK', iskText(k.reduce((a, r) => a + r.isk, 0)) + ' killed · ' + iskText(l.reduce((a, r) => a + r.isk, 0)) + ' lost');
  } else if (!LG.hasKm) box.append(el('div', 'sub', 'This login has no Killmails permission: log out and in again to see your recent killmails.'));
  else if (M0.err) box.append(el('div', 'sub warnl', M0.err));
  const z = kbZk('characterID', LG.id);
  box.append(el('div', 'sub', zkLine(z)));
  const times = (M0.mails || []).concat(sk, sl).map((r) => r.t).filter(Boolean);
  const counts = new Array(24).fill(0); let src = '';
  if (times.length) { for (const t of times) counts[new Date(t).getUTCHours()]++; src = times.length + ' killmails (EVE recent + this session)'; }
  else if (z.data && z.data.activity) { for (let d = 0; d < 7; d++) { const day = z.data.activity[d] || z.data.activity[String(d)]; if (day) for (let h = 0; h < 24; h++) counts[h] += +(day[h] || day[String(h)] || 0); } src = 'zKillboard activity'; }
  box.append(el('div', 'kbh', 'Most active hours (UTC)'));
  if (src) box.append(hoursBars(counts, 'From ' + src + '. Your clock is UTC' + (new Date().getTimezoneOffset() ? (new Date().getTimezoneOffset() < 0 ? '+' : '-') + Math.abs(new Date().getTimezoneOffset() / 60) : '') + '.'));
  else box.append(el('p', 'soon', 'No killmails yet to show your active hours.'));
}
function renderStats() { if (KB.me.open) renderStatsInto($('statsBody')); }
function openStats() {
  KB.me.open = true; const w = $('win-stats'); w.hidden = false; $('wins').append(w); renderStats(); w.scrollIntoView({ block: 'nearest' }); kbStart();
}
function closeStats() { KB.me.open = false; $('win-stats').hidden = true; }

/* ---------- System panel extras ---------- */
async function loadHistory() {
  if (loggedOut()) return;
  const now = Date.now();
  if ((KB.histAt && now - KB.histAt < 1800000) || (KB.histTried && now - KB.histTried < 300000)) return;
  KB.histTried = now;
  try {
    const u = inUrl(); if (!u) throw new Error('no server');
    const r = await fetch(u + '/api/v1/history', { headers: await intelHead() });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json(); if (!j || !Array.isArray(j.history)) throw new Error('bad');
    KB.hist = j.history; KB.histAt = Date.now(); KB.histErr = false;
  } catch (_) { KB.histErr = true; }
  if (UI.open.has('system')) renderSystem();
}
function kbSystem(i, box, kv) {
  const live = IN.started || KB.at > 0; /* stay quiet until Intel or the Kills window was opened */
  if (live) { kbStart(); loadHistory(); }
  if (ACT.at) { const k = ACT.kills.get(DATA.systems[i][0]) || {}; kv('Pods, NPCs (last hour)', (+k.pod_kills || 0) + ' pods, ' + (+k.npc_kills || 0) + ' NPCs'); }
  const recent = kbList(60).filter((r) => r.s === i), pil = new Set();
  for (const r of recent) { if (r.vc) pil.add(r.vc); for (const c of r.ac) pil.add(c); }
  kv('Pilots seen (live, 1 h)', KB.src ? String(pil.size) : 'needs the live feed');
  if (!ADJ.s) buildAdj();
  if (ACT.at && ADJ.s[i + 1] > ADJ.s[i]) {
    box.append(el('div', 'kbh', 'Neighbours (last hour)'));
    const nb = el('div', 'nbl');
    for (let e = ADJ.s[i]; e < ADJ.s[i + 1]; e++) {
      const v = ADJ.l[e], id = DATA.systems[v][0], k = ACT.kills.get(id) || {}, j = ACT.jumps.get(id) || {}, kills = (+k.ship_kills || 0) + (+k.pod_kills || 0);
      const b = kbRow(nb, v, sName[v], kills + ' kills · ' + (+j.ship_jumps || 0) + ' jumps'); if (kills) b.classList.add('hot');
    }
    box.append(nb);
  }
  box.append(el('div', 'kbh', 'Active hours (UTC)'));
  if (KB.hist && KB.hist.length) {
    const id = DATA.systems[i][0], counts = new Array(24).fill(0); let seen = 0;
    for (const h of KB.hist) { const hr = +String(h.hour).slice(11, 13); const row = (h.kills || []).find((x) => x[0] === id); if (row) { counts[hr] += (+row[2] || 0) + (+row[3] || 0); seen++; } }
    box.append(seen ? hoursBars(counts, 'Ship + pod kills by hour from our server (' + KB.hist.length + ' hourly samples; only the busiest 150 systems are kept each hour).') : el('p', 'soon', 'Not among the busiest systems in the last ' + KB.hist.length + ' hourly samples.'));
  } else box.append(el('p', 'soon', !live ? 'Open the Kills window or BLOPS > Intel to load history and live kills.' : KB.histErr ? 'History could not be loaded from our server.' : 'Loading history…'));
  box.append(el('div', 'kbh', 'Last kills'));
  const last = kbList(24 * 60).filter((r) => r.s === i).sort((a, b) => b.t - a.t).slice(0, 5);
  if (last.length) for (const r of last) kbRow(box, -1, kbName(r.vs, 'a ship') + ' · ' + iskText(r.isk), agoText(r.t) + ' · ' + r.n + ' attacker' + (r.n === 1 ? '' : 's'));
  else box.append(el('p', 'soon', KB.src ? 'None seen this session.' : 'Needs the live feed.'));
}

/* ---------- kill-board overlay on the map: live kills of the last hour ---------- */
function drawKills() {
  if (!LY.kills) return;
  const now = Date.now();
  for (const r of KB.kills.values()) {
    const age = now - r.t; if (age > 3600000 || age < -300000) continue;
    const x = toScreenX(curX[r.s]), y = toScreenY(curY[r.s]); if (!onScreen(x, y)) continue;
    const a = 1 - Math.max(0, age) / 3600000, rad = 2.5 + Math.min(4, Math.log10(1 + r.isk / 1e7));
    fxc.beginPath(); fxc.arc(x, y, rad, 0, 6.2832); fxc.fillStyle = 'rgba(255,70,70,' + (0.25 + 0.6 * a).toFixed(3) + ')'; fxc.fill();
    if (age < 300000) ring(x, y, rad + 3, 'rgba(255,120,120,0.8)', 1.2);
  }
}

/* ---------- wiring ---------- */
function saveKb() { store.set('nbo.kills', JSON.stringify(KB.cfg)); }
function bindKills() {
  const o = readJson('nbo.kills');
  if (o && typeof o === 'object') {
    if (['overview', 'corp', 'local', 'me'].includes(o.tab)) KB.cfg.tab = o.tab;
    if (['near', 'region', 'all'].includes(o.area)) KB.cfg.area = o.area;
    if (Array.isArray(o.off)) KB.cfg.off = o.off.filter((x) => KB_TILES.some((t) => t[0] === x));
  }
  $('kbTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-kt]'); if (!b) return; KB.cfg.tab = b.dataset.kt; saveKb(); renderKills(); });
  $('kbArea').addEventListener('change', () => { KB.cfg.area = $('kbArea').value; saveKb(); renderKills(); });
  $('kbTileChk').addEventListener('change', (e) => {
    const c = e.target.closest('[data-tile-on]'); if (!c) return;
    const id = c.dataset.tileOn; KB.cfg.off = KB.cfg.off.filter((x) => x !== id); if (!c.checked) KB.cfg.off.push(id); saveKb(); renderKills();
  });
  const go = (e) => { const b = e.target.closest('[data-i]'); if (b) focusSystem(+b.dataset.i); };
  $('kbBody').addEventListener('click', go); $('sysBody').addEventListener('click', go); $('statsBody').addEventListener('click', go);
  $('win-stats').querySelector('.wx').addEventListener('click', closeStats);
  $('mePin').addEventListener('click', openStats);
  $('whoStats').addEventListener('click', () => { closeAcct(); openStats(); });
  /* the Kills tool: start the feed when it opens */
  new MutationObserver(() => { if (!$('win-kills').hidden) { renderKills(); kbStart(); } }).observe($('win-kills'), { attributes: true, attributeFilter: ['hidden'] });
  if (LY.kills && IN.started) kbStart();
}
