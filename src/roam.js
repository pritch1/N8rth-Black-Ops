/* offers: RO, RO_VIEWS, RO_SUB, RO_KEY, roCfg, roShow, roGone, roAnim, roNeed, roStart, roLoad, roAsk, RO_BUSY, roChars, roChar, roWhere, roWalk, roFar, roByHole, roAway, roVal, roHeat, roKillsAt, roMins, roNum, roIsk, roAge, roFeed, roCapsAt */
/* roam: the ROAM view of the map (0.17.114), for a pilot alone or in a small gang: where people are, where they die, where they rat, and who bites with a capital.
   It takes the place of the Black Ops drawing on the same canvas while RO.on; the camera (M) is shared. This file: what is known and what each system is worth in the
   view that is on. Drawing: roamdraw.js. The panel: roampan.js. Capital pilots: roamcap.js. The small window: roamwin.js.
   Everything comes from our server (worker/): /recent every kill of the last 70 minutes, /hours EVE's hourly numbers, /capitals for Hunters, FCs and Admins. */
const RO_VIEWS = { hunt: 'Hunting', war: 'Battles', live: 'Kills', npc: 'NPC kills', jumps: 'Jumps', bomb: 'Smartbombs', caps: 'Capitals' };
const RO_SUB = { bomb: [['1', '1 hour'], ['6', '6 hours'], ['24', '24 hours']], war: [['3', '3 hours'], ['12', '12 hours'], ['24', '24 hours']], live: [['5', '5 min'], ['15', '15 min'], ['60', '1 hour']], npc: [['1', 'Last hour'], ['d', 'Up or down']] };
const RO_KEY = { hunt: 'NPC kills, and nobody died there. ▲ rising ▼ falling. Blue: a busy way out of high-sec', war: 'Battles: what was lost, and when it started. White and pulsing: still going on', bomb: 'Gates where smartbombs killed pilots, and how long ago the last one', live: 'Kills by pilots, and how long ago the last one was', npc: 'NPC kills in the last hour: who is ratting', jumps: 'Ships through the gates in the last hour', caps: 'Where pilots in capitals killed somebody, 30 days, and how many such pilots' };
const RO = {
  on: false, back: null, bound: false, sel: -1, who: 0, pip: null, held: false,
  look: false, anim: false,
  cfg: { v: 'hunt', war: '24', bomb: '6', sort: 'isk', live: '60', npc: '1', near: 10, feed: '20', side: true, hub: 31000005, bait: -1, reach: 'all' },
  k: [], kAt: 0, kErr: '', kTry: 0, at: new Map(),                          /* kills of the last 70 minutes, newest first; by system */
  hAt: 0, hTry: 0, hErr: '', j: null, npc: null, dead: null, up: null,      /* EVE's last hour by system; up = change of NPC kills against the hour before, null = not known */
  rows: new Map(), cTry: 0, cAt: 0, may: null, marks: new Map(),            /* capital kills by kill and pilot; may: false = the server says this pilot may not see them */
  wars: [], wAt: 0, wTry: 0, wErr: '',                           /* battles of two days, as the server found them */
  t: 0, dist: null, holes: null, later: false, sig: '', last: -1, edge: null,
};
const RO_LIVE_MS = 30000, RO_CAP_MS = 120000, RO_BUSY = 150, RO_RATS = 40; /* RO_BUSY: jumps an hour that make high-sec beside low or null worth a look */
const roCapKind = { Carrier: 1, Dreadnought: 1, 'Lancer Dreadnought': 1, 'Force Auxiliary': 1, Supercarrier: 2, Titan: 3 };
const roCapGroup = (type) => { const s = SDB.id.get(type); return (s && roCapKind[SDB.groups[s[3]]]) || 0; };
function roCfg(o) { Object.assign(RO.cfg, o); store.set('nbo.roam', JSON.stringify(RO.cfg)); }

/* ---------- on and off ---------- */
function roShow(on) {
  if (RO.on === on) return;
  if (on && WH.on) whShow(false);
  finishAnims(); hideTip(); closeCtx(); clearMarker(); M.hover = -1; WH.sel = 0;
  RO.on = on; $('wrap').classList.toggle('roam', on);
  if (on) {
    for (const x of [...UI.open]) closeTool(x);
    RO.back = { cx: M.cx, cy: M.cy, scale: M.scale, fitted: M.fitted, tab: UI.tab, open: !rpEl.body.hidden };
    UI.tab = 'roam'; setPanelOpen(true); RO.sel = -1; RO.edge = RO.edge || roEdges(); roWalk(); roStart(); roAll(); if (!roGoMe(0)) fitView(true);
  } else {
    if (UI.tab === 'roam') UI.tab = RO.back.tab === 'roam' ? 'blops' : RO.back.tab;
    setPanelOpen(RO.back.open && innerWidth > 700); roAll();
    if (RO.back.fitted) fitView(false); else { M.cx = RO.back.cx; M.cy = RO.back.cy; M.scale = RO.back.scale; M.fitted = false; }
  }
  if (!REDUCED && cMain.animate) for (const c of [cMain, cFx]) c.animate([{ opacity: 0 }, { opacity: 1 }], 320);
  renderTabs(); renderTools(); renderShell(); updateModeUi(); invalidate();
}
function roGone() { roShow(false); roPipClose(); clearTimeout(RO.t); RO.t = 0; Object.assign(RO, { k: [], kAt: 0, kTry: 0, kErr: '', hAt: 0, hTry: 0, hErr: '', j: null, npc: null, dead: null, up: null, cTry: 0, cAt: 0, may: null, who: 0, dist: null, holes: null }); RO.at = new Map(); RO.rows = new Map(); RO.marks = new Map(); Object.assign(RO, { wars: [], wAt: 0, wTry: 0, wErr: '', look: false }); Object.assign(RB, { raw: [], l: [], at: 0, t: 0, err: '', off: 0 }); clearTimeout(PK.t); PK.sel = 0; PK.q = ''; PK.extra.clear(); PK.rec.clear(); OP.local = null; roCapBuild(); } /* logged out: nothing of it stays */
const roAnim = () => RO.on && RO.anim && !REDUCED; /* 0.17.117: something pulses: a battle that goes on, a smartbomber on a gate */
const roNeed = () => (RO.on || !!RO.pip) && LG.state === 'in' && !loggedOut();
/* high-sec that touches low or null: the only high-sec that says anything here */
function roEdges() { const e = new Uint8Array(N); for (let k = 0; k < G; k++) { const a = gA[k], b = gB[k]; if (sHigh[a] && !sHigh[b]) e[a] = 1; if (sHigh[b] && !sHigh[a]) e[b] = 1; } return e; }

/* ---------- where you are: up to all your characters ---------- */
function roChars() { /* yourself first, then the characters you added under Hunters */
  return LG.state !== 'in' ? [] : [{ id: LG.id, name: LG.name, sys: hereSys(), wh: whHere() ? whHere().n : LG.loc.kind === 'wh' ? 'Wormhole' : '', ship: 0 }, ...HU.alts.map((a) => ({ id: a.id, name: a.name, sys: a.sys >= 0 ? a.sys : -1, wh: '', ship: a.ship || 0, alt: a }))];
}
const roChar = () => { const l = roChars(); return l.find((c) => c.id === RO.who) || l[0] || null; };
const roWhere = () => { const c = roChar(); return c ? c.sys : -1; };
const roSig = () => roChars().map((c) => c.id + ':' + c.sys + c.wh).join() + '|' + RO.who + '|' + HO.l.length;
/* gate jumps from a system, and with the open Thera and Turnur holes counted as one jump each */
function roSteps(from, holes) {
  if (!ADJ.s) buildAdj();
  const T = N, tur = idById.get(30002086), d = new Int16Array(N + 1).fill(-1), q = [from], out = new Map(); d[from] = 0;
  if (holes) for (const o of HO.l) { const i = idById.get(o.id), h = o.hub === 30002086 ? tur : T; if (i === undefined) continue; for (const [a, b] of [[i, h], [h, i]]) out.set(a, [...(out.get(a) || []), b]); }
  for (let n = 0; n < q.length; n++) {
    const u = q[n], see = (v) => { if (d[v] < 0) { d[v] = d[u] + 1; q.push(v); } };
    if (u < T) for (let e = ADJ.s[u]; e < ADJ.s[u + 1]; e++) see(ADJ.l[e]);
    if (holes) (out.get(u) || []).forEach(see);
  }
  return d;
}
function roWalk() { const s = roWhere(), t = LG.state === 'in' && LG.loc.id === 31000005 && !(roChar() || {}).alt ? N : s; RO.dist = s < 0 ? null : roSteps(s, false); RO.holes = t < 0 || !HO.l.length ? null : roSteps(t, true); RO.sig = roSig(); RO.last = s; }
const roFar = (i) => { const a = RO.dist ? RO.dist[i] : -1, b = RO.holes ? RO.holes[i] : -1; return a < 0 ? b : b < 0 ? a : Math.min(a, b); };
const roByHole = (i) => !!RO.holes && RO.holes[i] >= 0 && (!RO.dist || RO.dist[i] < 0 || RO.dist[i] - RO.holes[i] > 2);
const roAway = (i) => { const d = roFar(i); return d < 0 ? '' : d === 0 ? 'here' : jumpsWord(roByHole(i) ? RO.holes[i] : RO.dist ? RO.dist[i] : d) + (roByHole(i) ? ' by wormhole' : ''); };

/* ---------- words and numbers ---------- */
const roNum = (v) => (v >= 10000 ? Math.round(v / 1000) + 'k' : String(v)), roIsk = (m) => (m >= 1000 ? (m / 1000).toFixed(1) + 'b' : m >= 1 ? Math.round(m) + 'm' : '<1m');
const roMins = (t) => Math.max(0, Math.floor(Date.now() / 60000 - t / 60)), roAge = (m) => (m < 1 ? 'now' : m < 90 ? m + ' min' : m < 2880 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' d');

/* ---------- reading ---------- */
async function roAsk(path) { const r = await fetch(CONFIG.intelUrl.replace(/\/$/, '') + '/api/v1/' + path, { headers: await intelHead(), cache: 'no-store' }); if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status }); return r.json(); }
function roTake(list) { /* rows of /recent: [id, time (s), system, victim, his ship, worth in millions, attackers, [pilots], [sides], main side, his corporation, his alliance, [ships], [corporations]] */
  const seen = new Set(), l = [];
  for (const k of list) {
    const i = Array.isArray(k) ? idById.get(+k[2]) : undefined; if (i === undefined || seen.has(k[0])) continue; seen.add(k[0]);
    const ships = (k[12] || []).map(Number), n = (k[7] || []).length, caps = ships.filter(roCapGroup);
    if (n) l.push({ id: +k[0], t: +k[1], i, ship: +k[4] || 0, isk: +k[5] || 0, n: n < 20 ? n : Math.max(20, +k[6] || 0), caps: k[3] ? caps : [], by: ships.filter((s) => SDB.id.has(s) && s !== 670 && s !== 33328 && !caps.includes(s)).slice(0, 3) }); /* n: pilots. By EVE's own ships alone: not a fight */
  }
  RO.k = l.sort((a, b) => b.t - a.t); RO.at = new Map(); for (const k of RO.k) { const a = RO.at.get(k.i); if (a) a.push(k); else RO.at.set(k.i, [k]); }
}
const roKillsAt = (i, min) => (RO.at.get(i) || []).filter((k) => roMins(k.t) < (min || 60));
function roHour(h) { /* the newest hour and the one before */
  const fill = (rows, n) => { const a = new Float64Array(N); for (const r of rows || []) { const i = idById.get(+r[0]); if (i !== undefined) a[i] = +r[n] || 0; } return a; };
  if (!h || !h.now || !Array.isArray(h.now.kills)) throw new Error('no hours');
  const was = h.was && h.now.sampledAt - h.was.sampledAt < 5400000 ? fill(h.was.kills, 1) : null; RO.hAt = h.now.sampledAt;
  RO.npc = fill(h.now.kills, 1); RO.j = fill(h.now.jumps, 1); RO.dead = fill(h.now.kills, 2); { const p = fill(h.now.kills, 3); for (let i = 0; i < N; i++) RO.dead[i] += p[i]; }
  RO.up = was ? RO.npc.map((v, i) => v - was[i]) : null;
}
async function roLoad() { /* what is due, side by side; one that fails does not hold up the others */
  const now = Date.now(), me = LG.id, due = [], same = () => LG.id === me && roNeed(); if (!CONFIG.intelUrl) return;
  if (now - RO.kTry >= RO_LIVE_MS - 2000) { RO.kTry = now; due.push(roAsk('recent').then((j) => { if (!same()) return; roTake(Array.isArray(j.kills) ? j.kills : []); RO.kAt = +j.at || now; RO.kErr = ''; }).catch((e) => { RO.kErr = String(e.message); })); }
  if (now - RO.wTry >= 118000) { RO.wTry = now; due.push(roAsk('battles').then((j) => { if (!same()) return; roWarTake(j); RO.wErr = ''; }).catch((e) => { RO.wErr = String(e.message); })); }
  if (now - RB.t >= 58000) { RB.t = now; due.push(roAsk('bombs').then((j) => { if (same()) roBombTake(j); }).catch((e) => { RB.err = String(e.message); })); }
  const old = now - RO.hAt > 3660000; /* a new hour is there; one that does not come (the server's hour was missed) is asked for more rarely */
  if (old && now - RO.hTry >= (RO.hAt && now - RO.hAt > 4500000 ? 600000 : 60000)) { RO.hTry = now; due.push(roAsk('hours').then((j) => { if (same()) { roHour(j); RO.hErr = ''; } }).catch((e) => { RO.hErr = String(e.message); })); }
  if (now - RO.cTry >= (RO.may === false ? 600000 : RO_CAP_MS) - 2000) { RO.cTry = now; due.push(roAsk('capitals?days=' + (RO.cAt && now - RO.cAt < 80000000 ? 2 : 30)).then((j) => { if (!same()) return; RO.may = true; RO.cAt = now; roCapTake(j.rows || []); }).catch((e) => { if (e.status === 403) { RO.may = false; RO.rows = new Map(); roCapBuild(); if (RO.cfg.v === 'caps') RO.cfg.v = 'hunt'; } })); }
  if (due.length) { await Promise.all(due); if (LG.id === me) { roMarks(); roAll(); invalidate(); } }
}
function roStart() { /* every 5 seconds: has somebody jumped? every 30: anything new? */
  clearTimeout(RO.t); RO.t = 0; if (!roNeed()) return;
  RO.t = setTimeout(roStart, 5000);
  if (roSig() !== RO.sig) { const had = RO.last; roWalk(); if (RO.on && RO.last >= 0 && had !== RO.last && RO.sel < 0) roGoMe(Math.max(M.scale, 24)); roAll(); invalidate(); }
  if (!document.hidden || RO.pip) { hoStart(); roLoad(); }
}

/* ---------- what one system shows in the view that is on: [value for the heat, text, minutes or change, 1 = in blue], or null ---------- */
function roVal(i) {
  const edge = !!RO.edge[i], c = RO.cfg; if (sHigh[i] && !edge) return null;
  if (c.v === 'caps') return roCapVal(i);
  if (c.v === 'war') return roWarVal(i);
  if (c.v === 'bomb') return roBombVal(i);
  if (c.v === 'live') { const l = roKillsAt(i, +c.live); return l.length ? [l.length, l.length + ' · ' + roAge(roMins(l[0].t)), roMins(l[0].t)] : null; }
  if (!RO.npc) return null; const npc = RO.npc[i], up = RO.up ? RO.up[i] : 0, j = RO.j[i];
  if (c.v === 'jumps') return j ? [j, roNum(j)] : null;
  if (edge) return c.v === 'hunt' && j >= RO_BUSY ? [j, roNum(j) + ' jumps', 0, 1] : null;
  if (c.v === 'hunt') return npc < RO_RATS || RO.dead[i] || roKillsAt(i).length ? null : [npc * (up < 0 ? 0.55 : 1), roNum(npc) + (up > 9 ? ' ▲' : up < -9 ? ' ▼' : ''), up];
  if (c.npc === 'd') return RO.up && Math.abs(up) > 9 ? [Math.abs(up), (up > 0 ? '+' : '−') + roNum(Math.abs(up)), up, up < 0 ? 1 : 0] : null;
  return npc ? [npc, roNum(npc)] : null;
}
const RO_FULL = { war: 60000, hunt: 900, live: 6, npc: 900, jumps: 400, caps: 8, bomb: 10 }; /* what counts as full heat */
function roHeat(v) { const c = RO.cfg; if (c.v === 'bomb') return v[2] < 20 ? 1 : v[2] < 60 ? 0.72 : 0.42; if (c.v === 'live') return v[2] < 5 ? 1 : v[2] < 15 ? 0.72 : 0.42; return clamp(Math.sqrt(v[0] / (RO_FULL[c.v] * (c.v === 'npc' && c.npc === 'd' ? 0.5 : 1))), 0.06, 1); }

/* ---------- capitals that killed somebody in the last 6 hours: by system { t, pilot: a player's, big: 1 capital 2 super 3 titan, l } ---------- */
function roMarks() {
  roCapBuild(); roBombBuild(); /* the blues may have come in since */
  RO.marks = new Map(); const cut = Date.now() / 1000 - 21600, had = new Set();
  const put = (i, t, pilot, big, x) => { if (t < cut) return; const m = RO.marks.get(i) || { t: 0, pilot: false, big: 0, l: [] }; m.t = Math.max(m.t, t); m.pilot = m.pilot || pilot; m.big = Math.max(m.big, big); m.l.push(x); RO.marks.set(i, m); };
  for (const r of RO.rows.values()) { const i = idById.get(r[2]); if (i === undefined) continue; had.add(r[0]); put(i, r[1], r[3] > 0, r[3] ? roCapGroup(r[4]) || 1 : 1, { id: r[0], t: r[1], i, ship: r[5], isk: r[6], n: r[7], caps: r[3] ? [r[4]] : [], npc: r[3] ? 0 : r[4], who: r[3], by: [] }); }
  for (const k of RO.k) if (k.caps.length && !had.has(k.id)) put(k.i, k.t, true, Math.max(...k.caps.map(roCapGroup)), k);
  for (const m of RO.marks.values()) { const by = new Map(); for (const x of m.l) { const o = by.get(x.id); if (o) { o.caps = [...new Set([...o.caps, ...x.caps])]; o.npc = o.npc || x.npc; o.who = o.who || x.who; } else by.set(x.id, { ...x }); } m.l = [...by.values()].sort((a, b) => b.t - a.t); } /* one line per kill, however many capitals were on it */
}
const roCapsAt = (i) => RO.marks.get(i) || null;
function roFeed() { /* the list on the right */
  const f = RO.cfg.feed; if (f === 'cap') return [...RO.marks.values()].flatMap((m) => m.l).sort((a, b) => b.t - a.t).slice(0, 60);
  const caps = new Map([...RO.marks.values()].flatMap((m) => m.l).map((x) => [x.id, x]));
  return RO.k.filter((k) => roMins(k.t) < 60 && (!sHigh[k.i] || RO.edge[k.i]) && (f === 'all' || (roFar(k.i) >= 0 && roFar(k.i) <= +f))).slice(0, 60).map((k) => (caps.has(k.id) ? { ...k, who: caps.get(k.id).who, npc: caps.get(k.id).npc, caps: caps.get(k.id).caps } : k));
}
