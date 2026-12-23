/* offers: PU_SHAPE, PU, puRecord, puPredict, puArea, puRatting, puThird, ansiSplitLine, ansiCut, parseAnsi, findExact, puEdgeFlow, puBubbleArea, puBubbleSys, renderPulse, drawPulse, puStart, bindPulse */
/* pulse: PULSE activity analytics (M13, brief Part 7 + Part 11). Heuristics, labelled as such; predictions are never certain.
   History: each UTC hour while the page is open (after PULSE was opened once) the hourly ESI kills/jumps of every non-high-sec system with
   activity are added to per-system, per-hour sums in this browser (one shared sample counter per hour). Our server's hourly history
   (busiest 150 systems per hour, 7 days) is added as a second source. With no samples for an hour the ASSUMED daily shape is used, and
   the page says so.
   Prediction for hour h = w x measured average + (1 - w) x (current value x shape(h) / shape(now)),  w = n / (n + 2).
   Bubble camp: per gate, flow = system jumps shared out by neighbour weights (jumps + 1)^0.7, both ends averaged; Ansiblex: the gates
   of a bridge's end systems x1.3 (exit funnels), gates on the stargate path the bridge skips x0.7; best 3-hour window; set up 30 min
   before; high-sec ends excluded; of the two ends, the one with less recent hostile activity is suggested. */
const PU_SHAPE = [0.70, 0.62, 0.55, 0.48, 0.42, 0.36, 0.34, 0.36, 0.42, 0.50, 0.58, 0.64, 0.70, 0.75, 0.80, 0.86, 0.92, 0.97, 1.00, 1.00, 0.98, 0.92, 0.85, 0.78]; /* ASSUMED (UTC): peak 18-20, trough 05-08 */
const PU_F = { npc: 0, ship: 1, pod: 2, jumps: 3 };
const PU = {
  cfg: { auto: false, area: 'near', ansi: '', view: 'sys' }, metric: 0,
  n: new Uint16Array(24), sums: new Map(), last: 0, /* local history: sysIdx -> Float64Array(96) = 24 hours x [npc, ship, pod, jumps] */
  timer: 0, started: false, sys: -1, bubble: null, ansi: [], err: '',
};
const puNow = () => Date.now();

/* ---------- storage ---------- */
function savePulse() {
  const s = {};
  for (const [i, a] of PU.sums) { let any = false; for (let k = 0; k < 96; k++) if (a[k]) { any = true; break; } if (any) s[DATA.systems[i][0]] = Array.from(a, (v) => Math.round(v)); }
  store.set('nbo.pulse', JSON.stringify({ v: 1, n: Array.from(PU.n), last: PU.last, s }));
  store.set('nbo.pulsecfg', JSON.stringify(PU.cfg));
}
function loadPulse() {
  const c = readJson('nbo.pulsecfg');
  if (c && typeof c === 'object') { PU.cfg.auto = !!c.auto; if (['near', 'region', 'all'].includes(c.area)) PU.cfg.area = c.area; if (PU_VIEWS.includes(c.view)) PU.cfg.view = c.view; if (typeof c.ansi === 'string') PU.cfg.ansi = ansiCut(c.ansi); }
  const o = readJson('nbo.pulse');
  if (o && o.v === 1 && Array.isArray(o.n) && o.n.length === 24) {
    for (let h = 0; h < 24; h++) PU.n[h] = Math.max(0, Math.min(65535, +o.n[h] || 0));
    PU.last = +o.last || 0;
    if (o.s && typeof o.s === 'object') for (const id in o.s) { const i = idById.get(+id), a = o.s[id]; if (i !== undefined && Array.isArray(a) && a.length === 96) PU.sums.set(i, Float64Array.from(a, (v) => Math.max(0, +v || 0))); }
  }
  parseAnsi();
}

/* ---------- recording: one sample per UTC hour ---------- */
const hourOfAct = () => Math.floor((ACT.at - 1800000) / 3600000); /* ESI numbers cover the hour before they were read */
function puRecord() {
  if (!ACT.at || !ACT.kills) return false;
  const stamp = hourOfAct(); if (stamp <= PU.last) return false;
  const h = ((stamp % 24) + 24) % 24;
  const add = (id, f, v) => { const i = idById.get(id); if (i === undefined || sHigh[i] || !v) return; let a = PU.sums.get(i); if (!a) PU.sums.set(i, a = new Float64Array(96)); a[h * 4 + f] += v; };
  for (const [id, k] of ACT.kills) { add(id, 0, +k.npc_kills || 0); add(id, 1, +k.ship_kills || 0); add(id, 2, +k.pod_kills || 0); }
  for (const [id, j] of ACT.jumps) add(id, 3, +j.ship_jumps || 0);
  PU.n[h] = Math.min(65535, PU.n[h] + 1); PU.last = stamp;
  savePulse();
  return true;
}
/* server history (busiest 150 systems per hour): per hour-of-day sample counts and sums, kept separately */
function puServer() {
  const H = KB.hist; if (!Array.isArray(H) || !H.length) return null;
  if (PU.srvFor === H) return PU.srv;
  const n = new Uint16Array(24), sums = new Map();
  for (const row of H) {
    const h = +String(row.hour).slice(11, 13); if (!(h >= 0 && h < 24)) continue; n[h]++;
    const add = (id, f, v) => { const i = idById.get(+id); if (i === undefined || sHigh[i] || !v) return; let a = sums.get(i); if (!a) sums.set(i, a = new Float64Array(96)); a[h * 4 + f] += v; };
    for (const k of row.kills || []) { add(k[0], 0, +k[1] || 0); add(k[0], 1, +k[2] || 0); add(k[0], 2, +k[3] || 0); }
    for (const j of row.jumps || []) add(j[0], 3, +j[1] || 0);
  }
  PU.srv = { n, sums }; PU.srvFor = H;
  return PU.srv;
}

/* ---------- prediction ---------- */
function puCurrent(i, f) {
  if (!ACT.at) return 0;
  const id = DATA.systems[i][0];
  if (f === 3) { const j = ACT.jumps.get(id); return j ? +j.ship_jumps || 0 : 0; }
  const k = ACT.kills.get(id); return k ? +(f === 0 ? k.npc_kills : f === 1 ? k.ship_kills : k.pod_kills) || 0 : 0;
}
/* { v, n (samples), assumed (no samples for that hour) } */
function puPredict(i, f, h) {
  const srv = puServer(), a = PU.sums.get(i), b = srv && srv.sums.get(i);
  const n = PU.n[h] + (srv ? srv.n[h] : 0);
  const sum = (a ? a[h * 4 + f] : 0) + (b ? b[h * 4 + f] : 0);
  const nowH = ACT.at ? ((hourOfAct() % 24) + 24) % 24 : new Date().getUTCHours();
  const base = puCurrent(i, f) * PU_SHAPE[h] / PU_SHAPE[nowH];
  if (!n) return { v: base, n: 0, assumed: true };
  const w = n / (n + 2);
  return { v: w * (sum / n) + (1 - w) * base, n, assumed: false };
}
function puTotals() { const srv = puServer(); let local = 0, server = 0; for (let h = 0; h < 24; h++) { local += PU.n[h]; server += srv ? srv.n[h] : 0; } return { local, server }; }
function puSrcText(n) {
  const t = puTotals();
  if (!t.local && !t.server) return 'No history yet: ASSUMED daily shape (peak 18-20 UTC) scaled from the current hour. Estimates only.';
  return 'Source: ' + [t.local ? t.local + ' hourly samples recorded in this browser' : '', t.server ? t.server + ' from our server (busiest 150 systems per hour)' : ''].filter(Boolean).join(' + ') + (n !== undefined ? ' · ' + n + ' sample' + (n === 1 ? '' : 's') + ' for this hour' : '') + '. Estimates only.';
}

/* ---------- area (same choice as the Kills window) ---------- */
function puArea() {
  const f = hereSys() >= 0 ? hereSys() : RG.origin, mode = PU.cfg.area;
  if (f < 0 || mode === 'all') return { f, set: null, label: mode === 'all' ? 'everywhere' : 'everywhere (no location or origin set)' };
  const set = new Uint8Array(N);
  if (mode === 'region') { for (let i = 0; i < N; i++) if (sReg[i] === sReg[f]) set[i] = 1; return { f, set, label: REGIONS[sReg[f]] }; }
  const h = gateHops(f); for (let i = 0; i < N; i++) if (h[i] >= 0 && h[i] <= 10) set[i] = 1;
  return { f, set, label: 'within 10 jumps of ' + sName[f] };
}
const puIn = (A, i) => !sHigh[i] && (!A.set || A.set[i]);

/* ---------- ratting hotspots: high NPC kills, discounted when ships die ---------- */
function puRatting(A, limit = 10) { /* v0.15.1: blue space (your alliance's and blue alliances' sov) is left out: those ratters are friends */
  const out = [], blues = blueAlliances();
  PU.ratBlue = 0;
  for (let i = 0; i < N; i++) {
    if (!puIn(A, i)) continue;
    const sa = sovOf(i); if (sa && blues.has(sa)) { if (puCurrent(i, 0)) PU.ratBlue++; continue; }
    const npc = puCurrent(i, 0), dead = puCurrent(i, 1) + puCurrent(i, 2);
    const hist = PU.sums.get(i) || (puServer() && puServer().sums.get(i));
    if (!npc && !hist) continue;
    let best = -1, bv = -1, bn = 0, ba = true;
    for (let h = 0; h < 24; h++) { const p = puPredict(i, 0, h); if (p.v > bv) { bv = p.v; best = h; bn = p.n; ba = p.assumed; } }
    const score = (npc || bv) / (1 + 0.5 * dead);
    if (score > 0) out.push({ i, npc, dead, score, best, bv, n: bn, assumed: ba });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

/* ---------- third-party opportunities: small/mid fights, 2+ sides, last 30 min (live) or hourly hint ---------- */
function puThird(A) {
  const out = [], seen = new Set(), now = puNow();
  const live = new Map();
  for (const r of KB.kills.values()) {
    if (now - r.t > 1800000 || !puIn(A, r.s)) continue;
    const g = live.get(r.s) || { n: 0, sides: new Set(), last: 0 }; g.n++; g.last = Math.max(g.last, r.t);
    for (const x of r.sides) g.sides.add(x); if (r.va || r.vco) g.sides.add(r.va || r.vco); live.set(r.s, g);
  }
  for (const [s, g] of live) if (g.n >= 2 && g.n <= 30 && g.sides.size >= 2) { out.push({ i: s, src: 'live feed', text: g.n + ' kills, ' + g.sides.size + ' sides, last ' + agoText(g.last) }); seen.add(s); }
  const d = IN.feed.data;
  if (d && IN.feed.at && now - IN.feed.at < 15 * 60000) for (const x of d.fights || []) { const i = idById.get(+x.systemId); if (i === undefined || seen.has(i) || !puIn(A, i) || x.killmails > 30) continue; out.push({ i, src: 'live feed', text: (x.phase || '').toLowerCase() + ' fight: ' + x.killmails + ' kills, ' + x.pilots + ' pilots' }); seen.add(i); }
  if (!out.length && ACT.at) for (let i = 0; i < N; i++) {
    if (!puIn(A, i)) continue;
    const ships = puCurrent(i, 1); if (ships >= 3 && ships <= 20) out.push({ i, src: 'ESI hourly hint (sides unknown)', text: ships + ' ships, ' + puCurrent(i, 2) + ' pods last hour' });
  }
  return out.sort((a, b) => (a.src === b.src ? 0 : a.src === 'live feed' ? -1 : 1)).slice(0, 10);
}

/* ---------- Ansiblex: lines "A » B" (also ">", "->", "<->", "—", "-") ----------
   v0.15.1: null-sec names contain "-" (1DQ1-A), so a plain "-" no longer splits first: try » <-> -> > — first, then every "-" until
   both sides are real systems. Text after " - " on the right (the bridge's own name, as EVE shows it) is ignored. */
function ansiSplitLine(line) {
  const ok = (x, y) => { const a = findExact(x.trim()), b = findExact(y.trim().replace(/\s+-\s+.*$/, '')); return a >= 0 && b >= 0 && a !== b ? [a, b] : null; };
  for (const sep of ['»', '<->', '->', '>', '—']) { const k = line.indexOf(sep); if (k > 0) { const r = ok(line.slice(0, k), line.slice(k + sep.length)); if (r) return r; } }
  for (let k = line.indexOf('-'); k > 0; k = line.indexOf('-', k + 1)) { const r = ok(line.slice(0, k), line.slice(k + 1)); if (r) return r; }
  return null;
}
const ANSI_MAX = 8000; /* letters; the server keeps as many */
function ansiCut(t) { t = String(t); if (t.length <= ANSI_MAX) return t; const out = []; let n = -1; for (const l of t.split(/\r?\n/)) if (n + 1 + l.length <= ANSI_MAX) { out.push(l); n += 1 + l.length; } return out.join('\n'); } /* whole lines only: half a line is another bridge, or none */
function parseAnsi() {
  PU.ansi = []; const bad = [];
  const seen = new Set(); /* v0.17.2: this browser's bridges + the alliance list (shared.js) */
  for (const raw of (String(PU.cfg.ansi || '') + '\n' + shAnsiText()).split(/\n+/)) {
    const line = raw.trim(); if (!line) continue;
    const p = ansiSplitLine(line);
    if (p && foeHas(p[0], p[1])) continue; /* marked as enemy: never ours, never in a route */
    if (p) { const k = Math.min(p[0], p[1]) + ':' + Math.max(p[0], p[1]); if (!seen.has(k)) { seen.add(k); PU.ansi.push(p); } } else bad.push(line);
  }
  PU.ansiBad = bad;
  PU.ansiEdge = null;
  if (PU.bound) ansiChanged(); /* M15: routes use the bridges */
  shChanged(); /* v0.17.2: the Admin's changes are saved for the alliance */
}
function findExact(t) { const i = nameIdx.get(String(t).trim().toLowerCase()); return i === undefined ? -1 : i; }
function ansiFactors() { /* edge key "a:b" (a<b) -> factor */
  if (PU.ansiEdge) return PU.ansiEdge;
  const m = new Map(), key = (a, b) => (a < b ? a + ':' + b : b + ':' + a);
  if (!ADJ.s) buildAdj();
  for (const [a, b] of PU.ansi.concat(FOE.all.map((f) => [f.a, f.b]))) { /* the enemy's bridges move the enemy's traffic too */
    const p = gatePath(a, b);
    if (p) for (let k = 1; k < p.length; k++) m.set(key(p[k - 1], p[k]), (m.get(key(p[k - 1], p[k])) || 1) * 0.7); /* gates parallel to the bridge */
    for (const s of [a, b]) for (let e = ADJ.s[s]; e < ADJ.s[s + 1]; e++) { const k = key(s, ADJ.l[e]); m.set(k, (m.get(k) || 1) * 1.3); } /* exit funnels */
  }
  return (PU.ansiEdge = m);
}

/* ---------- bubble camp ---------- */
function puJumpsAt(i, h, memo) { const k = i * 24 + h; if (memo.has(k)) return memo.get(k); const v = puPredict(i, 3, h).v; memo.set(k, v); return v; }
function puEdgeFlow(u, v, h, memo) {
  const share = (x, y) => { let sum = 0, wy = 0; for (let e = ADJ.s[x]; e < ADJ.s[x + 1]; e++) { const z = ADJ.l[e], w = Math.pow(puJumpsAt(z, h, memo) + 1, 0.7); sum += w; if (z === y) wy = w; } return sum ? puJumpsAt(x, h, memo) * wy / sum : 0; };
  const f = (share(u, v) + share(v, u)) / 2, af = ansiFactors().get(u < v ? u + ':' + v : v + ':' + u) || 1;
  return f * af;
}
/* best 3-hour window for one gate: { u, v, start, flow, n, assumed, end, hot } */
function puGate(u, v, memo) {
  const per = []; for (let h = 0; h < 24; h++) per.push(puEdgeFlow(u, v, h, memo));
  let start = 0, best = -1;
  for (let h = 0; h < 24; h++) { const w = per[h] + per[(h + 1) % 24] + per[(h + 2) % 24]; if (w > best) { best = w; start = h; } }
  const p = puPredict(u, 3, start), hostile = (x) => puCurrent(x, 1) + puCurrent(x, 2);
  const ends = [u, v].filter((x) => !sHigh[x]).sort((a, b) => hostile(a) - hostile(b));
  return { u, v, start, flow: best / 3, per, n: p.n, assumed: p.assumed, end: ends[0], other: ends[1] === undefined ? -1 : ends[1], hot: ends.map(hostile) };
}
function puBubbleArea(A, limit = 5) {
  if (!ADJ.s) buildAdj();
  const memo = new Map(), out = [];
  for (let u = 0; u < N; u++) {
    if (!(!A.set || A.set[u])) continue;
    for (let e = ADJ.s[u]; e < ADJ.s[u + 1]; e++) { const v = ADJ.l[e]; if (v < u && (!A.set || A.set[v])) continue; if (sHigh[u] && sHigh[v]) continue; out.push(puGate(u, v, memo)); }
  }
  return out.sort((a, b) => b.flow - a.flow).slice(0, limit);
}
function puBubbleSys(i) {
  if (!ADJ.s) buildAdj();
  const memo = new Map(), out = [];
  for (let e = ADJ.s[i]; e < ADJ.s[i + 1]; e++) out.push(puGate(i, ADJ.l[e], memo));
  return out.sort((a, b) => b.flow - a.flow);
}
const hh = (h) => String(((h % 24) + 24) % 24).padStart(2, '0') + ':00';
const localH = (h) => { const d = new Date(); d.setUTCHours(h, 0, 0, 0); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };

/* ---------- charts: 24 bars, UTC and local axes ---------- */
function puBars(vals, title, note) {
  const wrap = el('div', 'hbar pbar'), max = Math.max(1e-9, ...vals);
  wrap.append(el('div', 'kbh', title));
  const bars = el('div', 'bars');
  vals.forEach((c, h) => { const b = el('i'); b.style.height = Math.round(3 + 40 * c / max) + 'px'; b.title = hh(h) + ' EVE' + puLocal(h) + ' · ' + (Math.round(c * 10) / 10); if (c === max && c > 0) b.className = 'pk'; bars.append(b); });
  const ax = el('div', 'ax'), axl = el('div', 'ax loc');
  const same = localH(0) === hh(0);
  for (const h of [0, 6, 12, 18, 23]) { ax.append(el('span', '', hh(h).slice(0, 2))); axl.append(el('span', '', localH(h).slice(0, 2))); }
  wrap.append(bars, ax); if (!same) wrap.append(axl); wrap.append(el('div', 'sub', (same ? 'EVE time. ' : 'Top: EVE time, below: yours. ') + note));
  return wrap;
}

/* ---------- panel ----------
   0.17.81: one question at a time instead of one long page. System: how busy is this system, when, and which gate to camp. Hunting: where to go.
   Camps: where they sit now and the busiest gates. Every view starts with its answer; how sure it is sits folded at the bottom. */
const PU_VIEWS = ['sys', 'hunt', 'camp'], PU_M = [['Ratting', 'NPCs killed an hour'], ['Moving', 'jumps an hour'], ['Lost', 'ships and pods an hour']];
const puHops = () => { const f = hereSys() >= 0 ? hereSys() : RG.origin; return f >= 0 ? gateHops(f) : null; };
const puLocal = (h) => (localH(h) === hh(h) ? '' : ' (' + localH(h) + ' your time)');
function puRow(box, i, main, tag, sub, data) {
  const b = el('button', 'kbr pur'); b.type = 'button'; if (i >= 0) b.dataset.i = i; if (data) Object.assign(b.dataset, data);
  const t = el('div', 'purt'); t.append(el('b', '', main)); if (tag) t.append(el('em', '', tag)); b.append(t); if (sub) b.append(el('span', '', sub)); box.append(b); return b;
}
const puAway = (hops, i) => (hops && hops[i] >= 0 ? (hops[i] === 0 ? 'here' : hops[i] + ' jump' + (hops[i] === 1 ? '' : 's')) : '');
function puGateRow(box, g) {
  const setup = hh((g.start + 23) % 24).slice(0, 3) + '30';
  puRow(box, g.end, sName[g.u] + ' ⇄ ' + sName[g.v], '~' + Math.round(g.flow) + ' ships/h', hh(g.start) + '–' + hh(g.start + 3) + ' EVE' + puLocal(g.start) + ' · set up from ' + setup + ' EVE · ' + (g.end >= 0 ? 'bubble on the ' + sName[g.end] + ' side' : 'both ends are high-sec: no bubbles'), { gate: g.u + ':' + g.v });
}
function puSysView(box, sys) {
  if (sys < 0) { box.append(el('p', 'soon', 'Tap a system on the map, or search above.')); return; }
  const head = el('div', 'puh'), sec = el('span', '', secText(sSec[sys]) + ' · ' + REGIONS[sReg[sys]]); head.append(el('b', '', sName[sys]), sec); box.append(head);
  const day = [0, 1, 2].map(() => []); let n = 0;
  for (let h = 0; h < 24; h++) { const a = puPredict(sys, 0, h), k = puPredict(sys, 1, h); day[0].push(a.v); day[1].push(puPredict(sys, 3, h).v); day[2].push(k.v + puPredict(sys, 2, h).v); n += a.n; }
  const now = [puCurrent(sys, 0), puCurrent(sys, 3), puCurrent(sys, 1) + puCurrent(sys, 2)], tiles = el('div', 'putiles'); tiles.id = 'puTiles';
  PU_M.forEach(([name, unit], k) => { const best = day[k].indexOf(Math.max(...day[k])), b = el('button', 'putile'); b.type = 'button'; b.dataset.pm = k; b.setAttribute('aria-pressed', String(k === PU.metric)); b.title = unit;
    b.append(el('span', '', name), el('b', '', ACT.at ? String(Math.round(now[k])) : '–'), el('small', '', day[k][best] > 0 ? 'busiest ' + hh(best) : ACT.at || n ? 'quiet' : 'no data')); tiles.append(b); });
  box.append(tiles);
  const act = el('div', 'kbb'); act.id = 'puAct'; act.append(puBars(day[PU.metric], PU_M[PU.metric][0] + ' through the day', n >= 24 ? 'From ' + Math.floor(n / 24) + ' recorded day' + (n < 48 ? '' : 's') + '.' : n ? 'Few hours recorded yet, the rest is assumed.' : 'No history here yet: ASSUMED daily shape.')); box.append(act);
  const bb = el('div', 'kbb'); bb.id = 'puBubble'; const G = sHigh[sys] ? [] : puBubbleSys(sys);
  if (G.length && (ACT.at || n)) { box.append(el('h3', 'sh', 'Best gate to camp')); puGateRow(bb, G[0]); if (G.length > 1) { const d = el('details'), l = el('div', 'kbb'); d.open = !!PU.more; d.addEventListener('toggle', () => { PU.more = d.open; }); d.append(el('summary', '', 'Other gates (' + (G.length - 1) + ')'), l); for (const g of G.slice(1, 6)) puGateRow(l, g); bb.append(d); } }
  box.append(bb);
  const row = el('div', 'row'); row.append(btn('btn sm', 'Everything about ' + sName[sys], () => openSystem(sys))); box.append(row);
}
function puHuntView(box, A) {
  const hops = puHops(), R = puRatting(A), rat = el('div', 'kbb'), th = el('div', 'kbb'), T3 = puThird(A); rat.id = 'puRat'; th.id = 'puThird';
  box.append(el('h3', 'sh', 'Ratters now'));
  if (!IN.sov) { loadSov(); rat.append(el('div', 'sub', 'Loading who owns what, to leave blue space out…')); }
  else if (!blueAlliances().size) rat.append(el('div', 'sub warnl', 'No blues known, so friends are not left out.'));
  if (!R.length) rat.append(el('p', 'soon', ACT.at ? 'Nobody is ratting outside blue space here.' : 'Waiting for EVE.'));
  R.forEach((r, k) => { if (k < 6 || PU.allRat) puRow(rat, r.i, sName[r.i], r.npc + ' NPCs', [puAway(hops, r.i), 'busiest ' + hh(r.best) + ' EVE' + puLocal(r.best), r.dead ? r.dead + ' lost there' : ''].filter(Boolean).join(' · ')); });
  if (R.length > 6 && !PU.allRat) rat.append(btn('btn sm', 'Show all ' + R.length, () => { PU.allRat = true; renderPulse(); }));
  if (PU.ratBlue) rat.append(el('div', 'sub', PU.ratBlue + ' blue system' + (PU.ratBlue === 1 ? '' : 's') + ' left out.'));
  box.append(rat, el('h3', 'sh', 'Fights to join'));
  if (!T3.length) th.append(el('p', 'soon', 'None right now.'));
  for (const x of T3) puRow(th, x.i, sName[x.i], puAway(hops, x.i), x.text);
  box.append(th);
}
function puCampView(box, A) {
  const hops = puHops(), cp = el('div', 'kbb'), bb = el('div', 'kbb'); cp.id = 'puCamps'; bb.id = 'puGates'; let n = 0;
  box.append(el('h3', 'sh', 'Camped now'));
  for (const [i, l] of IN.flags) { const c = l.find((f) => f.type === 'camp'); if (!c || !(!A.set || A.set[i])) continue; puRow(cp, i, sName[i], puAway(hops, i), c.text); if (++n >= 10) break; }
  if (!n) cp.append(el('p', 'soon', IN.started ? 'No camps seen here. No kills does not mean safe.' : 'Loading…'));
  box.append(cp, el('h3', 'sh', 'Busiest gates, for your own camp'));
  for (const g of puBubbleArea(A)) puGateRow(bb, g);
  box.append(bb);
}
function renderPulse() {
  const box = $('puBody'); if (!box || !PU.started) return;
  box.textContent = '';
  const A = puArea(), t = puTotals(), v = PU.cfg.view;
  for (const b of $('puSeg').children) b.setAttribute('aria-pressed', String(b.dataset.pv === v));
  $('puSysRow').hidden = v !== 'sys'; $('puAreaRow').hidden = v === 'sys'; $('puArea').value = PU.cfg.area;
  if (ACT.failed) box.append(el('div', 'sub warnl', 'EVE\'s hourly numbers could not be loaded.'));
  if (v === 'hunt') puHuntView(box, A); else if (v === 'camp') puCampView(box, A);
  else puSysView(box, PU.sys >= 0 ? PU.sys : hudSys() >= 0 ? hudSys() : A.f);
  const d = el('details', 'puhow'), st = el('div', 'sub'); st.id = 'puStat'; d.open = !!PU.how; d.addEventListener('toggle', () => { PU.how = d.open; });
  st.textContent = 'Area: ' + A.label + '. ' + puSrcText() + (t.local || t.server ? '' : ' One sample is recorded each hour while the page is open.') + ' Gate numbers are shared out from system jumps: a guess, not a count.' + (PU.ansi.length ? ' ' + PU.ansi.length + ' Ansiblex bridge' + (PU.ansi.length === 1 ? '' : 's') + ' counted.' : '');
  d.append(el('summary', '', t.local || t.server ? 'Estimates, from recorded hours' : 'Estimates, assumed daily shape'), st); box.append(d);
}

/* ---------- map: Ansiblex lines, the chosen bubble gate ---------- */
function drawPulse() {
  if (LY.ansiblex && PU.ansi.length) { /* v0.15.1: easier to see: dark edge, violet line, a small diamond at each end */
    fxc.save();
    for (const [a, b] of PU.ansi) {
      const x1 = toScreenX(curX[a]), y1 = toScreenY(curY[a]), x2 = toScreenX(curX[b]), y2 = toScreenY(curY[b]);
      fxc.beginPath(); fxc.moveTo(x1, y1); fxc.lineTo(x2, y2);
      fxc.setLineDash([]); fxc.strokeStyle = 'rgba(7,11,18,0.8)'; fxc.lineWidth = 4.5; fxc.stroke();
      fxc.setLineDash([7, 4]); fxc.strokeStyle = 'rgba(199,146,234,0.95)'; fxc.lineWidth = 2.2; fxc.stroke();
      fxc.setLineDash([]); fxc.fillStyle = 'rgba(199,146,234,0.95)';
      for (const [x, y] of [[x1, y1], [x2, y2]]) { fxc.beginPath(); fxc.moveTo(x, y - 4.5); fxc.lineTo(x + 4.5, y); fxc.lineTo(x, y + 4.5); fxc.lineTo(x - 4.5, y); fxc.closePath(); fxc.fill(); }
    }
    fxc.restore();
  }
  if (PU.bubble && UI.tab === 'pulse') {
    const [u, v] = PU.bubble, x1 = toScreenX(curX[u]), y1 = toScreenY(curY[u]), x2 = toScreenX(curX[v]), y2 = toScreenY(curY[v]);
    fxc.beginPath(); fxc.moveTo(x1, y1); fxc.lineTo(x2, y2); fxc.strokeStyle = 'rgba(255,224,138,0.95)'; fxc.lineWidth = 4; fxc.stroke();
  }
}

/* ---------- start / tick / wiring ---------- */
async function puTick() {
  await loadActivity();
  if (puRecord() && UI.tab === 'pulse') renderPulse();
}
function puStart() {
  if (!PU.started) {
    PU.started = true;
    if (!PU.cfg.auto) { PU.cfg.auto = true; store.set('nbo.pulsecfg', JSON.stringify(PU.cfg)); }
    PU.timer = setInterval(puTick, 600000);
  }
  if (!IN.started) startIntel(false); /* camps, blue space and the live feed come from there */
  puTick().then(renderPulse);
  loadHistory().then(() => { if (UI.tab === 'pulse') renderPulse(); }); /* 0.17.73: shown when it arrives, however slow the connection */
  setTimeout(renderPulse, 50);
}
function bindPulse() {
  loadPulse();
  PU.bound = true; if (PU.ansi.length) ansiChanged(); /* M15: routes computed before the bridges were loaded */
  $('tabs').addEventListener('click', (e) => { if (e.target.closest('[data-tab="pulse"]')) puStart(); });
  $('puArea').addEventListener('change', () => { PU.cfg.area = $('puArea').value; store.set('nbo.pulsecfg', JSON.stringify(PU.cfg)); renderPulse(); });
  const pick = () => { const i = findSystem($('puSys').value); if (i < 0) { flash('No system found'); return; } PU.sys = i; renderPulse(); };
  $('puSys').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); pick(); } });
  $('puSysGo').addEventListener('click', pick); $('puSys').addEventListener('input', (e) => { if (e.inputType === 'insertReplacementText') pick(); });
  $('puAnsi').value = PU.cfg.ansi;
  $('lkAnsi').addEventListener('click', () => { if (innerWidth <= 700) closeTop(); UI.tab = 'pulse'; setPanelOpen(true); renderTabs(); puStart(); const d = $('puAnsi').closest('details'); d.open = true; $('puAnsi').focus(); });
  $('puAnsiSave').addEventListener('click', () => {
    PU.cfg.ansi = ansiCut($('puAnsi').value); const lost = PU.cfg.ansi.length < $('puAnsi').value.trimEnd().length; parseAnsi(); store.set('nbo.pulsecfg', JSON.stringify(PU.cfg));
    $('puAnsiMsg').textContent = PU.ansi.length + ' bridge' + (PU.ansi.length === 1 ? '' : 's') + ' saved' + (PU.ansiBad.length ? '; not understood: ' + PU.ansiBad.slice(0, 3).join(' | ') : '') + '.' + (lost ? ' The list is full: the last lines did not fit.' : '');
    renderPulse(); invalidateFx();
  });
  $('puSeg').addEventListener('click', (e) => { const b = e.target.closest('[data-pv]'); if (!b) return; PU.cfg.view = b.dataset.pv; store.set('nbo.pulsecfg', JSON.stringify(PU.cfg)); renderPulse(); });
  $('puBody').addEventListener('click', (e) => {
    const m = e.target.closest('[data-pm]'); if (m) { PU.metric = +m.dataset.pm; renderPulse(); const f = document.querySelector('[data-pm="' + PU.metric + '"]'); if (f) f.focus({ preventScroll: true }); return; }
    const b = e.target.closest('.kbr'); if (!b) return;
    if (b.dataset.gate) { PU.bubble = b.dataset.gate.split(':').map(Number); invalidateFx(); }
    if (b.dataset.i !== undefined && +b.dataset.i >= 0) focusSystem(+b.dataset.i);
  });
  if (PU.cfg.auto) { PU.started = true; PU.timer = setInterval(puTick, 600000); setTimeout(puTick, 3000); } /* keeps recording on later visits */
}
