/* offers: TG, tgEl, tdist, ADJ, buildAdj, gateHops, pickGoal, sortStage, computeTarget, setTarget, setPickTarget, pickTargetAt, fitToTarget, tgMk, ly1, ly2, legFuel, fuelTotalText, jumpsWord, gatesWord, renderTarget, fxText, diamond, drawTarget, bindTarget */
/* target: target system, midpoint, ranked staging systems and a multi-hop jump path (M5).
   All distances are TRUE 3D distances (never the 2D schematic). High-sec can never be a landing. Legs are never longer than the range
   of the chosen ship class and Jump Drive Calibration level. Gate counts come from the stargate map (breadth-first search). */
const TG = {
  t: -1,            /* target system index, -1 = none */
  sort: 'total',    /* staging order: 'total' (origin > staging > target, shortest first) or 'close' (nearest the target first) */
  shown: 8,         /* staging rows shown */
  pick: false,      /* "Pick on map" for the target is active */
  res: null,        /* last result, see computeTarget() */
  gh: null, ghFor: -1, /* gate jumps from the target to every system */
};
const tgEl = { box: $('tgtBox'), input: $('target'), pick: $('tgtPick'), clear: $('tgtClear'), out: $('tgtOut') };
const TG_COL = '#ff5d8f', TG_PATH = '#ffe08a', TG_STAGE = '#b48cff', TG_MID = '#ff9ad0';

/* true distance in ly between two systems */
function tdist(a, b) { const dx = tX[a] - tX[b], dy = tY[a] - tY[b], dz = tZ[a] - tZ[b]; return Math.sqrt(dx * dx + dy * dy + dz * dz); }

/* ---------- stargate jumps from one system to all others (breadth-first search) ---------- */
const ADJ = { s: null, l: null }; /* gates of system i: l[s[i]] to l[s[i + 1] - 1]; filled by buildAdj() at the first use */
function buildAdj() {
  ADJ.s = new Int32Array(N + 1);
  for (let k = 0; k < G; k++) { ADJ.s[gA[k] + 1]++; ADJ.s[gB[k] + 1]++; }
  for (let i = 0; i < N; i++) ADJ.s[i + 1] += ADJ.s[i];
  ADJ.l = new Int32Array(2 * G);
  const f = ADJ.s.slice(0, N);
  for (let k = 0; k < G; k++) { ADJ.l[f[gA[k]]++] = gB[k]; ADJ.l[f[gB[k]]++] = gA[k]; }
}
function gateHops(src) {
  if (!ADJ.s) buildAdj();
  const h = new Int16Array(N).fill(-1), q = new Int32Array(N);
  let a = 0, b = 0; h[src] = 0; q[b++] = src;
  while (a < b) { const u = q[a++]; for (let e = ADJ.s[u]; e < ADJ.s[u + 1]; e++) { const v = ADJ.l[e]; if (h[v] < 0) { h[v] = h[u] + 1; q[b++] = v; } } }
  return h;
}

/* ---------- multi-hop jump path: fewest jumps first, then the shortest total distance among those ----------
   Layer by layer (breadth-first). Every landing must be a system you can jump into (not high-sec). The start may be anywhere. */
function jumpPath(o, goal, lim) {
  if (o === goal) return [o];
  const layer = new Int16Array(N).fill(-1), cost = new Float64Array(N), prev = new Int32Array(N).fill(-1), lim2 = lim * lim;
  layer[o] = 0;
  let frontier = [o], rest = [];
  for (let i = 0; i < N; i++) if (i !== o && !sHigh[i]) rest.push(i);
  let k = 0;
  while (frontier.length && layer[goal] < 0) {
    const next = [], keep = [];
    for (const v of rest) {
      const vx = tX[v], vy = tY[v], vz = tZ[v];
      let best = Infinity, bu = -1;
      for (const u of frontier) {
        const dx = tX[u] - vx; if (dx > lim || dx < -lim) continue;
        const dy = tY[u] - vy; if (dy > lim || dy < -lim) continue;
        const dz = tZ[u] - vz, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > lim2) continue;
        const c = cost[u] + Math.sqrt(d2);
        if (c < best) { best = c; bu = u; }
      }
      if (bu >= 0) { cost[v] = best; prev[v] = bu; next.push(v); } else keep.push(v);
    }
    k++;
    for (const v of next) layer[v] = k;
    rest = keep; frontier = next;
  }
  if (layer[goal] < 0) return null;
  const path = [];
  for (let v = goal; v >= 0; v = prev[v]) path.push(v);
  return path.reverse();
}

/* a high-sec target cannot be jumped into: land in the low/null-sec system with the fewest stargate jumps to it (then nearest in ly) */
function pickGoal(t, gh) {
  if (!sHigh[t]) return t;
  let best = -1, bh = 1e9, bd = 1e9;
  for (let i = 0; i < N; i++) {
    if (sHigh[i] || gh[i] < 0) continue;
    const d = tdist(i, t);
    if (gh[i] < bh || (gh[i] === bh && d < bd)) { best = i; bh = gh[i]; bd = d; }
  }
  return best;
}

/* ---------- result ----------
   status: none (no target) | noOrigin | here | direct | multi | high | cut
   res = { t, o, D, status, goal, path[], legs[], stage[{i,leg,rem,total,gates}], gates } */
function sortStage(res) {
  const by = TG.sort === 'close'
    ? (a, b) => a.rem - b.rem || a.total - b.total || a.i - b.i
    : (a, b) => a.total - b.total || a.rem - b.rem || a.i - b.i;
  res.stage.sort(by);
}
function computeTarget() { computeTarget0(); computePlan(); computeGates(); }
/* M15: with Ansiblex bridges (and a hull that may use them): fewest jump-drive jumps, then shortest ly; a bridge hop counts a quarter jump */
let ZERO_PEN = null;
function jumpPathAx(o, goal, lim, ax) { if (!ZERO_PEN) ZERO_PEN = new Float64Array(N); return plDijkstra(o, goal, plAdj(lim), 1000, ZERO_PEN, (v) => !!sHigh[v], ax); }
function computeTarget0() {
  const t = TG.t, o = RG.origin;
  TG.res = null;
  if (t < 0) return;
  if (TG.ghFor !== t) { TG.gh = gateHops(t); TG.ghFor = t; }
  const res = { t, o, D: 0, status: 'noOrigin', goal: -1, path: [], legs: [], ans: [], hops: 0, stage: [], gates: 0 };
  TG.res = res;
  if (o < 0) return;
  if (o === t) { res.status = 'here'; return; }
  const D = tdist(o, t), lim = RG.range + 1e-9, gh = TG.gh;
  res.D = D;
  if (!sHigh[t] && D <= lim) { res.status = 'direct'; res.goal = t; res.path = [o, t]; res.legs = [D]; res.ans = [false]; return; }
  res.goal = pickGoal(t, gh);
  res.gates = res.goal >= 0 && gh[res.goal] >= 0 ? gh[res.goal] : 0;
  const ax = ansiForJump();
  const path = res.goal >= 0 ? (ax ? jumpPathAx(o, res.goal, lim, ax) : jumpPath(o, res.goal, lim)) : null;
  if (!path) { res.status = 'cut'; res.goal = -1; } else {
    res.path = path; res.status = sHigh[t] ? 'high' : 'multi';
    for (let k = 0; k + 1 < path.length; k++) { res.legs.push(tdist(path[k], path[k + 1])); res.ans.push(!!(path.ans && path.ans[k])); }
    res.hops = res.ans.filter(Boolean).length;
  }
  /* staging: systems you can jump to now that bring you closer to the target */
  for (const v of RG.list) {
    if (v === t) continue;
    const rem = tdist(v, t);
    if (rem < D - 1e-9) res.stage.push({ i: v, leg: RG.dist[v], rem, total: RG.dist[v] + rem, gates: gh[v] });
  }
  sortStage(res);
}

/* ---------- set / clear ---------- */
function setTarget(i, how) {
  if (tipOpen()) hideTip();
  if (TG.pick) setPickTarget(false);
  if (i >= 0 && i === RG.origin) { flash('That is your origin. Pick a different system as the target.'); tgEl.input.value = TG.t >= 0 ? sName[TG.t] : ''; renderTarget(); return; }
  TG.t = i; TG.shown = 8;
  if (i >= 0 && (how === 'card' || how === 'pick')) showSub('route');
  computeTarget(); renderPanel(); invalidateFx();
  if (i >= 0 && how !== 'quiet') { fitToTarget(); if (how === 'card' || how === 'pick') flash('Target: ' + sName[i] + (rpEl.body.hidden ? '. Open the panel to see the route.' : '')); }
  if (i < 0 && how === 'card') flash('Target cleared');
  if (i >= 0 && IN.started) checkAlerts(); /* 0.17.99: a camp already known as "in range" may now lie on your route */
}
function setPickTarget(on) {
  TG.pick = on; tgEl.pick.setAttribute('aria-pressed', String(on));
  if (on && RG.pick) setPick(false);
  stage.classList.toggle('pick', !!(on || RG.pick));
  if (on) { hideTip(); flash('Click a system on the map to make it your target'); }
}
function pickTargetAt(i) { if (i >= 0) setTarget(i, 'pick'); else flash('Click right on a system to set it as target'); }

/* zoom so the origin, the target and the whole path are in view */
function fitToTarget() {
  const t = TG.t, res = TG.res;
  if (t < 0) return;
  if (RG.origin < 0) { focusSystem(t, true); return; } /* the panel says what is missing */
  finishAnims();
  const pts = [t, RG.origin]; if (res) for (const p of res.path) pts.push(p); if (gtShown()) for (const p of GT.res.path) pts.push(p); /* M15: the open gate route too */
  let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
  for (const i of pts) { if (curX[i] < a) a = curX[i]; if (curX[i] > b) b = curX[i]; if (curY[i] < c) c = curY[i]; if (curY[i] > d) d = curY[i]; }
  const { padL, padB } = viewPads(), pad = 70;
  const w = Math.max(b - a, 1), h = Math.max(d - c, 1);
  const sc = clamp(Math.min((M.W - padL - 2 * pad) / w, (M.H - padB - 2 * pad) / h), M.minScale, 120);
  M.fitted = false; M.marker = -1; pulses.length = 0;
  animateTo({ cx: (a + b) / 2 - padL / (2 * sc), cy: (c + d) / 2 - padB / (2 * sc), scale: sc }, 650);
}

/* ---------- panel ---------- */
function tgMk(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
const ly1 = (v) => v.toFixed(1), ly2 = (v) => v.toFixed(2);
function legFuel(legs, ans) { let u = 0; legs.forEach((d, k) => { if (!(ans && ans[k])) u += fuelUnits(d); }); const p = isoPrice(); return { u, p, isk: p ? u * p : 0 }; } /* M15: Ansiblex hops burn no fuel */
const fuelTotalText = (f) => f.u.toLocaleString('en-GB') + ' ' + ISOTOPES[FU.iso].name + (f.p ? ' ≈ ' + fmtIsk(f.isk) + ' ISK' : '');
const jumpsWord = (n) => n + ' jump' + (n === 1 ? '' : 's');
const gatesWord = (n) => n + ' gate jump' + (n === 1 ? '' : 's');

function renderTarget() {
  let out = tgEl.out; const t = TG.t, res = TG.res;
  tgEl.clear.hidden = t < 0;
  if (document.activeElement !== tgEl.input) tgEl.input.value = t >= 0 ? sName[t] : '';
  out.textContent = '';
  out.hidden = t < 0 || !res;
  if (t < 0 || !res) return;
  const head = tgMk('div', 'th');
  head.append(tgMk('b', '', sName[t]), tgMk('small', '', ' · ' + REGIONS[sReg[t]] + ' · ' + secText(sSec[t]) + (sHigh[t] ? ' (high-sec)' : '')));
  out.append(head);
  const st = (cls, text) => out.append(tgMk('div', cls, text));
  if (res.status === 'noOrigin') { st('tgs', 'Set an origin to see the route and staging systems.'); return; }
  if (res.status === 'here') { st('tgs', 'Your origin is the target. You are already here.'); return; }
  const D = res.D, over = D - RG.range;
  if (res.status === 'direct') st('tgs ok', 'In range: one jump of ' + ly2(D) + ' ly (limit ' + ly1(RG.range) + ' ly).');
  else if (res.status === 'multi') st('tgs', D.toFixed(2) + ' ly away, ' + ly2(Math.max(over, 0)) + ' ly out of range. ' + jumpsWord(res.legs.length - res.hops) + (res.hops ? ' + ' + hopsWord(res.hops) : '') + ' needed.');
  else if (res.status === 'high') st('tgs warn', 'High-sec: you cannot jump in. ' + (res.legs.length ? 'Land at ' + sName[res.goal] + ', then ' : 'Fly from ' + sName[res.goal] + ': ') + gatesWord(res.gates) + ' to ' + sName[t] + '.');
  else st('tgs warn', 'No jump route: with jumps of up to ' + ly1(RG.range) + ' ly this target is cut off from your origin. Try a longer-range ship or more Jump Drive Calibration.');
  st('tgm', 'Midpoint: ' + ly2(D / 2) + ' ly from each (marked on the map).');
  if (ansiNote()) st('sub', ansiNote());

  if (res.legs.length) {
    const tot = res.legs.reduce((x, y, k) => x + (res.ans[k] ? 0 : y), 0), f = legFuel(res.legs, res.ans);
    const line = jumpsWord(res.legs.length - res.hops) + (res.hops ? ' + ' + hopsWord(res.hops) : '') + ' · ' + ly2(tot) + ' ly', main = out;
    if (plShown()) { out = tgMk('details', 'tgfold'); out.append(tgMk('summary', '', 'Shortest route, ignores danger: ' + line)); main.append(out); } /* 0.17.98: the map draws the safe route, below */
    else out.append(tgMk('h3', '', 'Route · ' + line));
    st('tgf', 'Fuel: ' + fuelTotalText(f));
    if (res.hops) st('sub', 'Violet = Ansiblex hop: no fuel, no fatigue.');
    const ol = tgMk('ol', 'tgl lg');
    res.legs.forEach((d, k) => {
      const li = tgMk('li'), b = tgMk('button', 'rw'); b.type = 'button'; b.dataset.i = res.path[k + 1];
      const n = tgMk('span', 'n'); n.append(tgMk('span', 'k', String(k + 1)), document.createTextNode(sName[res.path[k]] + ' → ' + sName[res.path[k + 1]]));
      b.append(n, tgMk('span', 'ds', ly2(d) + ' ly'), tgMk('span', 'fu', res.ans[k] ? 'Ansiblex (no fuel)' : fuelShort(d)));
      li.append(b); ol.append(li);
    });
    out.append(ol); out = main;
  }
  if (res.stage.length) {
    /* v0.13.1: staging folds away (closed by default on a phone) so the jump route and safe route stay near the top */
    const det = tgMk('details', 'stg'), sum = tgMk('summary', '', 'Staging systems (' + res.stage.length + ')'); det.open = TG.stageOpen === undefined ? window.innerWidth > 700 && !plShown() : TG.stageOpen; /* 0.17.98: also folded while a safe route stands below it */
    sum.addEventListener('click', () => { TG.stageOpen = !det.open; }); det.append(sum);
    const host = out; out = det; host.append(det);
    const row = tgMk('div', 'row'), mkSort = (key, label) => { const b = tgMk('button', 'btn sm', label); b.type = 'button'; b.dataset.sort = key; b.setAttribute('aria-pressed', String(TG.sort === key)); return b; };
    row.append(mkSort('total', 'Total distance'), mkSort('close', 'Closest to target'));
    out.append(row);
    out.append(tgMk('div', 'sub', TG.sort === 'total' ? 'In range of you and nearer the target. Shortest origin > staging > target first.' : 'In range of you and nearer the target. Nearest the target first.'));
    const ol = tgMk('ol', 'tgl');
    res.stage.slice(0, TG.shown).forEach((s, k) => {
      const li = tgMk('li'), b = tgMk('button', 'rw'); b.type = 'button'; b.dataset.i = s.i;
      const n = tgMk('span', 'n'); n.append(tgMk('span', 'k', String(k + 1)), document.createTextNode(sName[s.i]));
      const sc = tgMk('span', 'sc', secText(sSec[s.i])); sc.style.color = SEC_COLORS[sBand[s.i]];
      b.append(n, sc, tgMk('span', 'ds', ly2(s.total) + ' ly'),
        tgMk('span', 'rg', ly2(s.leg) + ' + ' + ly2(s.rem) + ' ly · ' + (s.gates >= 0 ? gatesWord(s.gates) + ' to target' : 'no gate route')),
        tgMk('span', 'fu', fuelShort(s.leg)));
      li.append(b); ol.append(li);
    });
    out.append(ol);
    const left = res.stage.length - TG.shown;
    if (left > 0) { const m = tgMk('button', 'btn sm more', 'Show more (' + left + ' left)'); m.type = 'button'; m.dataset.more = '1'; out.append(m); }
  } else if (res.status === 'multi' || res.status === 'high' || res.status === 'cut') {
    out.append(tgMk('div', 'sub', 'No system in your range is closer to the target.'));
  }
}

/* ---------- map marks (FX layer) ---------- */
function fxText(text, x, y, col) {
  fxc.font = FONT; fxc.textBaseline = 'middle'; fxc.lineWidth = 3; fxc.lineJoin = 'round';
  fxc.strokeStyle = 'rgba(7,11,18,0.88)'; fxc.strokeText(text, x, y); fxc.fillStyle = col; fxc.fillText(text, x, y);
}
function diamond(x, y, rad, stroke, fill, w) {
  fxc.beginPath(); fxc.moveTo(x, y - rad); fxc.lineTo(x + rad, y); fxc.lineTo(x, y + rad); fxc.lineTo(x - rad, y); fxc.closePath();
  if (fill) { fxc.fillStyle = fill; fxc.fill(); }
  fxc.strokeStyle = stroke; fxc.lineWidth = w; fxc.stroke();
}
function drawTarget() {
  const t = TG.t; if (t < 0) return;
  const res = TG.res, o = RG.origin, r = Math.min(7, 1 + M.scale * 0.05);
  const tx = toScreenX(curX[t]), ty = toScreenY(curY[t]);
  const hasO = o >= 0 && o !== t, ox = hasO ? toScreenX(curX[o]) : 0, oy = hasO ? toScreenY(curY[o]) : 0;
  fxc.textAlign = 'left';
  if (hasO) { /* straight guide from origin to target */
    fxc.save(); fxc.setLineDash([2, 6]); fxc.beginPath(); fxc.moveTo(ox, oy); fxc.lineTo(tx, ty); fxc.strokeStyle = 'rgba(255,93,143,0.5)'; fxc.lineWidth = 1.4; fxc.stroke(); fxc.restore();
  }
  const pl = plShown(); /* M10: the safe route replaces the plain jump path on the map */
  if (res && res.path.length > 1 && !pl) { /* the jump path, one dashed leg per jump */
    for (let k = 1; k < res.path.length; k++) { /* M15: Ansiblex hops in violet */
      const a = res.path[k - 1], b = res.path[k], an = res.ans && res.ans[k - 1];
      fxc.save(); fxc.setLineDash(an ? [4, 4] : [8, 5]); fxc.beginPath(); fxc.moveTo(toScreenX(curX[a]), toScreenY(curY[a])); fxc.lineTo(toScreenX(curX[b]), toScreenY(curY[b]));
      fxc.strokeStyle = an ? ANSI_COL : 'rgba(255,224,138,0.95)'; fxc.lineWidth = 2.2; fxc.stroke(); fxc.restore();
    }
  }
  if (res && res.stage.length) { /* the best few staging systems */
    res.stage.slice(0, 5).forEach((s, k) => {
      const x = toScreenX(curX[s.i]), y = toScreenY(curY[s.i]);
      diamond(x, y, r + 5, TG_STAGE, 'rgba(180,140,255,0.18)', 1.7);
      fxText(String(k + 1), x + r + 8, y - r - 6, '#d6c2ff');
    });
  }
  if (res && res.path.length > 2 && !pl) { /* landings between origin and target: numbered */
    for (let k = 1; k < res.path.length - 1; k++) {
      const p = res.path[k], x = toScreenX(curX[p]), y = toScreenY(curY[p]), rr = Math.max(8, r + 5);
      fxc.beginPath(); fxc.arc(x, y, rr, 0, 6.2832); fxc.fillStyle = 'rgba(255,224,138,0.22)'; fxc.fill(); fxc.strokeStyle = TG_PATH; fxc.lineWidth = 1.8; fxc.stroke();
      fxc.textAlign = 'center'; fxText(String(k), x, y + 0.5, '#fff3c4'); fxc.textAlign = 'left';
      if (M.scale < LABEL_MIN) fxText(sName[p], x + rr + 4, y + rr + 3, TG_PATH); /* zoomed out: the map has no names, so write it here */
    }
  }
  if (hasO) { /* midpoint of origin and target (a straight line is a straight line in both views) */
    const mx = (ox + tx) / 2, my = (oy + ty) / 2;
    diamond(mx, my, 6, TG_MID, 'rgba(255,154,208,0.3)', 1.8);
    if (Math.hypot(tx - ox, ty - oy) > 110 && res && res.D) fxText('Midpoint · ' + ly1(res.D / 2) + ' ly', mx + 10, my, '#ffc6e2');
  }
  /* the target itself: ring with a cross, name beside it */
  ring(tx, ty, r + 6, TG_COL, 2);
  fxc.beginPath();
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { fxc.moveTo(tx + a * (r + 3), ty + b * (r + 3)); fxc.lineTo(tx + a * (r + 13), ty + b * (r + 13)); }
  fxc.strokeStyle = TG_COL; fxc.lineWidth = 2; fxc.stroke();
  fxText('TARGET · ' + sName[t], tx + r + 16, ty - r - 4, '#ff9fbd');
}

/* ---------- wiring ---------- */
function bindTarget() {
  const fromInput = () => {
    const txt = tgEl.input.value.trim();
    if (!txt) { setTarget(-1); return; }
    const i = findSystem(txt);
    if (i < 0) { flash('No system found for "' + txt + '"'); return; }
    setTarget(i, 'search'); tgEl.input.blur();
  };
  tgEl.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); fromInput(); } });
  tgEl.input.addEventListener('input', (e) => {
    if (e.inputType && e.inputType !== 'insertReplacementText') { if (!tgEl.input.value && TG.t >= 0) setTarget(-1); return; }
    const i = nameIdx.get(tgEl.input.value.trim().toLowerCase());
    if (i !== undefined) { setTarget(i, 'search'); tgEl.input.blur(); }
  });
  tgEl.pick.addEventListener('click', () => setPickTarget(!TG.pick));
  tgEl.clear.addEventListener('click', () => { setTarget(-1); });
  tgEl.out.addEventListener('click', (e) => {
    const rw = e.target.closest('.rw'), so = e.target.closest('[data-sort]'), mo = e.target.closest('[data-more]');
    if (rw) focusSystem(+rw.dataset.i);
    else if (so) { TG.sort = so.dataset.sort; TG.shown = 8; if (TG.res) sortStage(TG.res); renderTarget(); invalidateFx(); }
    else if (mo) { TG.shown += 25; renderTarget(); }
  });
  renderTarget();
}
