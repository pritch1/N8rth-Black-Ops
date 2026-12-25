/* offers: PL, NPC, plEl, plShip, plHull, plAdj, plContext, plClass, plDijkstra, plTiming, computePlan, plShown, renderPlan, drawPlan, replan, bindPlan */
/* plan: safe jump route planner (M10, brief Part 7 + Part 11).
   Destination = the Target (Route tab). Every landing gets a tier and a penalty (lower is safer):
     Harbour 0 (blue sov or pinned citadel; supers/titans need a Keepstar), NPC station 3 (Black Ops only), Quiet 8, Unknown 14, Foreign sov 22.
     Extra: any kill last hour +10, camp/gang +60, hunter zone +45.
     Never a landing: high-sec, avoid list, cyno jammer. Camp/gang and hunter zone (supers/titans excepted) are avoided too; if that leaves no route
     the planner allows them with the penalty and says so.
   Modes: Fastest = fewest jumps, then shortest ly. Balanced = Dijkstra with cost W + penalty per landing; W swept 6..800 until
   jumps <= fastest + extra jumps allowed. Harbours only = every landing before the destination must be a harbour.
   Timing: "jump when blue <= T" policies are simulated (Part 10 fatigue rules, 1 min per hop); the one with the earliest time to be fresh
   again (arrival + blue left above 10 min) is chosen, so blue stays low. All maths in true 3D ly. */
const PL = { mode: 'balanced', extra: 2, aim: 'low', res: null, ms: 0, adj: null, adjKey: '' };
const PL_W = [6, 10, 16, 26, 42, 70, 120, 300, 800];
const PL_TIER = {
  harbour: ['Harbour', 0, '#6fe0ff'], npc: ['NPC station', 3, '#9fc3dc'], friendly: ['Friendly, no Keepstar', 8, '#8fd3ff'], quiet: ['Quiet', 8, '#7dffb0'],
  unknown: ['Unknown', 14, '#c9d3dd'], foreign: ['Foreign sov', 22, '#ffb454'], avoid: ['Avoid', 0, '#ff5252'],
};
const PL_MODES = { harbour: 'Harbours only', balanced: 'Balanced', fastest: 'Fastest' };
const PL_COL = '#5ef0c8';
const NPC = new Uint8Array(N);
for (const id of DATA.npc || []) { const i = idById.get(id); if (i !== undefined) NPC[i] = 1; }
const plEl = { box: $('plBox'), mode: $('plMode'), extra: $('plExtra'), extraOut: $('plExtraOut'), out: $('plOut') };
const plShip = () => SHIPS[RG.ship].id;
const plHull = () => (plShip() === 'blops' ? 0.75 : plShip() === 'jf' ? 0.9 : 0);

/* ---------- jump graph for one range: every system -> every non-high-sec system within range (grid buckets, true 3D) ---------- */
function plAdj(lim) {
  const key = lim.toFixed(4);
  if (PL.adjKey === key) return PL.adj;
  const cell = lim, cx = new Int32Array(N), cy = new Int32Array(N), cz = new Int32Array(N), buckets = new Map();
  for (let i = 0; i < N; i++) {
    cx[i] = Math.floor(tX[i] / cell); cy[i] = Math.floor(tY[i] / cell); cz[i] = Math.floor(tZ[i] / cell);
    if (sHigh[i]) continue;
    const k = cx[i] + ',' + cy[i] + ',' + cz[i]; let b = buckets.get(k); if (!b) buckets.set(k, b = []); b.push(i);
  }
  const S = new Int32Array(N + 1), L = [], D = [], lim2 = lim * lim;
  for (let i = 0; i < N; i++) {
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const bk = buckets.get((cx[i] + a) + ',' + (cy[i] + b) + ',' + (cz[i] + c)); if (!bk) continue;
      for (const v of bk) { if (v === i) continue; const dx = tX[i] - tX[v], dy = tY[i] - tY[v], dz = tZ[i] - tZ[v], d2 = dx * dx + dy * dy + dz * dz; if (d2 <= lim2) { L.push(v); D.push(Math.sqrt(d2)); } }
    }
    S[i + 1] = L.length;
  }
  PL.adj = { S, L: Int32Array.from(L), D: Float32Array.from(D) }; PL.adjKey = key;
  return PL.adj;
}

/* ---------- landing classification ---------- */
function plContext() {
  const jam = new Set(), now = Date.now();
  for (const m of IN.cfg.marks) if (m.type === 'jammer') jam.add(m.i);
  return { avoid: new Set(IN.cfg.avoid), jam, big: plShip() === 'super' || plShip() === 'titan', blops: plShip() === 'blops', now };
}
function plClass(i, cx) { /* { k: tier key, pen, hard (never land), soft (avoid if possible), why[] } */
  const why = [];
  if (sHigh[i]) return { k: 'avoid', pen: 0, hard: true, soft: false, why: ['high-sec'] };
  let hard = false, soft = false, extra = 0;
  if (cx.avoid.has(i)) { hard = true; why.push('avoid list'); }
  if (cx.jam.has(i)) { hard = true; why.push('cyno jammer'); }
  const fl = IN.flags.get(i) || [];
  if (fl.some((f) => f.type === 'camp' || f.type === 'gang')) { soft = true; extra += 60; why.push(fl.some((f) => f.type === 'camp') ? 'gate camp' : 'gang'); }
  if (IN.zone[i]) { extra += 45; if (!cx.big) soft = true; why.push('hunter zone'); }
  const k1 = ACT.kills && ACT.at ? ACT.kills.get(DATA.systems[i][0]) : null, killed = k1 ? (+k1.ship_kills || 0) + (+k1.pod_kills || 0) : 0;
  if (killed && !soft) { extra += 10; why.push(killed + ' kill' + (killed === 1 ? '' : 's') + ' last hour'); }
  const h = harbourOf(i), a = sovOf(i);
  let k;
  if (h) k = cx.big && h !== 'K' ? 'friendly' : 'harbour';
  else if (cx.blops && NPC[i]) k = 'npc';
  else if (a && !blueAlliances().has(a)) k = 'foreign';
  else if (IN.sov && ACT.kills && ACT.at && !killed) k = 'quiet';
  else k = 'unknown';
  if (hard) k = 'avoid';
  return { k, pen: PL_TIER[k][1] + extra, hard, soft, why };
}

/* ---------- Dijkstra over the jump graph (binary heap) ----------
   cost(v) = W + penalty(v) + 0.001 x ly ; a landing that `bad(v)` rejects is skipped (the goal never is). */
function plDijkstra(o, goal, adj, W, pen, bad, ax) { /* M15: ax = Ansiblex hops (Map system -> [systems]); a hop costs W/4 + penalty, no ly */
  const dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N), via = ax ? new Uint8Array(N) : null;
  const hc = [], hv = [];
  const push = (c, v) => { let n = hc.length; hc.push(c); hv.push(v); while (n > 0) { const p = (n - 1) >> 1; if (hc[p] <= hc[n]) break; [hc[p], hc[n]] = [hc[n], hc[p]]; [hv[p], hv[n]] = [hv[n], hv[p]]; n = p; } };
  const pop = () => {
    const v = hv[0], c = hc[0], lc = hc.pop(), lv = hv.pop();
    if (hc.length) { hc[0] = lc; hv[0] = lv; let n = 0; for (;;) { const l = 2 * n + 1, r = l + 1; let m = n; if (l < hc.length && hc[l] < hc[m]) m = l; if (r < hc.length && hc[r] < hc[m]) m = r; if (m === n) break; [hc[m], hc[n]] = [hc[n], hc[m]]; [hv[m], hv[n]] = [hv[n], hv[m]]; n = m; } }
    return [c, v];
  };
  dist[o] = 0; push(0, o);
  while (hc.length) {
    const [c, u] = pop();
    if (done[u]) continue; done[u] = 1;
    if (u === goal) break;
    for (let e = adj.S[u]; e < adj.S[u + 1]; e++) {
      const v = adj.L[e]; if (done[v] || (v !== goal && bad(v))) continue;
      const nc = c + W + (v === goal ? 0 : pen[v]) + 0.001 * adj.D[e];
      if (nc < dist[v]) { dist[v] = nc; prev[v] = u; if (via) via[v] = 0; push(nc, v); }
    }
    if (ax) { const l = ax.get(u); if (l) for (const v of l) {
      if (done[v] || (v !== goal && bad(v))) continue;
      const nc = c + 0.25 * W + (v === goal ? 0 : pen[v]);
      if (nc < dist[v]) { dist[v] = nc; prev[v] = u; via[v] = 1; push(nc, v); }
    } }
  }
  if (dist[goal] === Infinity) return null;
  const path = []; for (let v = goal; v >= 0; v = prev[v]) path.push(v);
  path.reverse();
  if (ax) path.ans = path.slice(1).map((v) => via[v] === 1);
  return path;
}

/* ---------- timing optimiser ---------- */
/* v0.13.2: safe[k] = may you wait at the system you jump FROM on leg k (your start, a harbour, or an NPC station for Black Ops).
   Elsewhere you only wait for red to clear. 'fast' picks the earliest arrival; 'low' (default) the earliest time to be fresh again
   (arrival + blue above 10 min), so blue stays low, with the extra waiting done in safe stops. */
function plTiming(legs, hull, blue0, red0, safe, aim, ans) { /* M15: ans[k] = leg k is an Ansiblex hop: no fatigue, no wait (red assumed not to block), 1 min */
  const TH = [Infinity, 120, 90, 60, 45, 30, 20, 15, 10, 0];
  let best = null, quick = null;
  for (const T of TH) {
    let t = 0, blue = blue0, red = red0; const hops = [];
    legs.forEach((ly, k) => {
      const ok = !safe || safe[k] !== false;
      if (ans && ans[k]) { hops.push({ wait: 0, ly, blue, red, at: t, safe: ok, ansi: true }); blue = Math.max(0, blue - 1); red = Math.max(0, red - 1); t += 1; return; }
      const wait = Math.max(red, ok && blue > T ? blue - T : 0);
      t += wait; blue = Math.max(0, blue - wait);
      const a = fatigueAfter(blue, ly, hull);
      hops.push({ wait, ly, blue: a.blue, red: a.red, at: t, safe: ok });
      blue = Math.max(0, a.blue - 1); red = Math.max(0, a.red - 1); t += 1; /* 1 min per hop: align, jump, cyno */
    });
    const arrive = t, blueEnd = blue, fresh = arrive + Math.max(0, blueEnd - 10);
    const r = { T, hops, arrive, blueEnd, fresh, waits: hops.reduce((x, h) => x + h.wait, 0) };
    if (!best || fresh < best.fresh - 1e-9 || (Math.abs(fresh - best.fresh) < 1e-9 && arrive < best.arrive)) best = r;
    if (!quick || arrive < quick.arrive - 1e-9 || (Math.abs(arrive - quick.arrive) < 1e-9 && blueEnd < quick.blueEnd)) quick = r;
  }
  const pick = aim === 'fast' ? quick : best;
  pick.quick = quick; pick.low = best; pick.aim = aim === 'fast' ? 'fast' : 'low';
  return pick;
}
const plSafe = (res) => res.legs.map((_, k) => k === 0 || ['harbour', 'npc'].includes(res.cls[k - 1].k));

/* ---------- the plan ----------
   res = { status: none|noOrigin|here|ok|noHarbours|noHarbourRoute|cut, mode, path[], legs[], cls[], fastJumps, W, soft (passes flagged systems),
           over (more jumps than allowed), goal, gates, high, timing, ms } */
function computePlan() {
  const t0 = performance.now();
  PL.res = null;
  const t = TG.t, o = RG.origin;
  if (t < 0) return;
  const res = { status: 'noOrigin', mode: PL.mode, path: [], legs: [], cls: [], fastJumps: 0, W: 0, soft: 0, over: 0, goal: -1, gates: 0, high: !!sHigh[t], timing: null, ms: 0 };
  PL.res = res;
  if (o < 0) return;
  if (o === t) { res.status = 'here'; return; }
  if (TG.ghFor !== t) { TG.gh = gateHops(t); TG.ghFor = t; }
  const goal = pickGoal(t, TG.gh);
  res.goal = goal; res.gates = goal >= 0 && TG.gh[goal] > 0 ? TG.gh[goal] : 0;
  if (goal < 0) { res.status = 'cut'; return; }
  const lim = RG.range + 1e-9, adj = plAdj(lim), cx = plContext();
  const C = new Array(N), pen = new Float64Array(N), hard = new Uint8Array(N), soft = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const c = plClass(i, cx); C[i] = c; pen[i] = c.pen; hard[i] = c.hard ? 1 : 0; soft[i] = c.soft ? 1 : 0; }
  const ax = ansiForJump(), drv = (p) => driveJumps(p.ans, p.length - 1);
  const fast = plDijkstra(o, goal, adj, 1000, new Float64Array(N), (v) => sHigh[v] || cx.jam.has(v), ax);
  if (!fast) { res.status = 'cut'; return; }
  res.fastJumps = drv(fast);
  let path = null;
  if (PL.mode === 'fastest') path = fast;
  else if (PL.mode === 'harbour') {
    let any = false; for (let i = 0; i < N; i++) if (C[i].k === 'harbour' && !hard[i]) { any = true; break; }
    if (!any) { res.status = 'noHarbours'; finishPlan(res, t0); return; }
    path = plDijkstra(o, goal, adj, 1, pen, (v) => C[v].k !== 'harbour' || hard[v] || soft[v], ax);
    if (!path) path = plDijkstra(o, goal, adj, 1, pen, (v) => C[v].k !== 'harbour' || hard[v], ax);
    if (!path) { res.status = 'noHarbourRoute'; finishPlan(res, t0); return; }
  } else {
    const allow = res.fastJumps + PL.extra;
    for (const strict of [true, false]) {
      const bad = strict ? (v) => hard[v] || soft[v] : (v) => hard[v];
      let last = null;
      for (const W of PL_W) { const p = plDijkstra(o, goal, adj, W, pen, bad, ax); if (!p) break; last = p; res.W = W; if (drv(p) <= allow) break; }
      if (last) { path = last; break; }
    }
    if (!path) { path = fast; res.W = 1000; }
    res.over = Math.max(0, drv(path) - allow);
  }
  res.status = 'ok'; res.path = path; res.ans = []; res.hops = 0;
  for (let k = 1; k < path.length; k++) { res.legs.push(tdist(path[k - 1], path[k])); res.ans.push(!!(path.ans && path.ans[k - 1])); res.cls.push(C[path[k]]); if (k < path.length - 1 && soft[path[k]]) res.soft++; }
  res.hops = res.ans.filter(Boolean).length;
  res.safe = plSafe(res);
  res.timing = plTiming(res.legs, plHull(), blueMin(), redMin(), res.safe, PL.aim, res.ans);
  finishPlan(res, t0);
}
function finishPlan(res, t0) { res.ms = performance.now() - t0; PL.ms = res.ms; }
const plShown = () => !!(IN.started && PL.res && PL.res.status === 'ok' && PL.res.path.length > 1); /* without intel the plain M5 jump path stays on the map */

/* ---------- panel ---------- */
function plChip(k) { const c = tgMk('span', 'plc', PL_TIER[k][0]); c.style.color = PL_TIER[k][2]; c.style.borderColor = PL_TIER[k][2] + '88'; return c; }
function renderPlan() {
  const out = plEl.out, res = PL.res;
  plEl.extraOut.textContent = String(PL.extra);
  plEl.extra.disabled = PL.mode !== 'balanced';
  out.textContent = '';
  const st = (cls, text) => out.append(tgMk('div', cls, text));
  if (!res) { st('tgs', 'Set a target above to plan a safe route to it.'); return; }
  if (res.status === 'noOrigin') { st('tgs', 'Set an origin (Range tab) to plan a route.'); return; }
  if (res.status === 'here') { st('tgs', 'Your origin is the target.'); return; }
  if (!IN.started) {
    const d = tgMk('div', 'tgs warn', 'Intel is off, so landings cannot be judged (no sov, kills or camps). '), b = tgMk('button', 'btn sm', 'Load intel'); b.type = 'button'; b.dataset.plIntel = '1';
    d.append(b); out.append(d);
  }
  if (res.status === 'cut') { st('tgs warn', 'No jump route: with jumps of up to ' + ly1(RG.range) + ' ly the target is cut off from your origin.'); return; }
  if (res.status === 'noHarbours') { st('tgs warn', 'Harbours only: you have no harbours yet, so there is no route. Add blues (your sov counts) or pin Keepstars/Fortizars in BLOPS > Intel, or use Balanced.'); return; }
  if (res.status === 'noHarbourRoute') { st('tgs warn', 'Harbours only: no route lands only in harbours' + (plShip() === 'super' || plShip() === 'titan' ? ' (supers and titans need a Keepstar)' : '') + ' with ' + ly1(RG.range) + ' ly jumps. Use Balanced, or add harbours.'); return; }
  const n = res.legs.length - res.hops, tot = res.legs.reduce((x, y, k) => x + (res.ans[k] ? 0 : y), 0), tm = res.timing, f = legFuel(res.legs, res.ans);
  const head = PL_MODES[res.mode] + ': ' + jumpsWord(n) + (res.hops ? ' + ' + hopsWord(res.hops) : '') + ', ' + ly2(tot) + ' ly' + (res.mode !== 'fastest' ? ' (fastest is ' + jumpsWord(res.fastJumps) + ')' : '');
  st('tgs ok', head);
  if (res.over) st('tgs warn', 'This is ' + (n - res.fastJumps) + ' more than the fastest route, over the ' + PL.extra + ' extra you allow: no safer route fits. Raise the slider or accept the risk.');
  if (res.soft) st('tgs warn', 'No route avoids every camp, gang or hunter zone: ' + res.soft + ' landing' + (res.soft === 1 ? '' : 's') + ' below ' + (res.soft === 1 ? 'is' : 'are') + ' flagged.');
  if (ansiNote()) st('sub', ansiNote());
  if (res.hops) st('sub', 'Ansiblex hops burn none of your fuel and give no fatigue (CCP, September 2026 update); they are assumed to work while the reactivation timer runs. Check in the game.');
  if (res.high) st('tgs warn', 'High-sec target: land at ' + sName[res.goal] + ', then ' + gatesWord(res.gates) + ' to ' + sName[TG.t] + '.');
  if (tm) {
    const pol = tm.T === Infinity ? 'jump as soon as reactivation clears' : 'in safe stops, jump when blue is ' + fmtDur(tm.T) + ' or less';
    const safeN = res.safe.slice(1).filter(Boolean).length;
    st('tgf', (tm.aim === 'fast' ? 'Fastest arrival: ' : 'Low blue: ') + fmtDur(tm.arrive) + ' to arrive (' + fmtDur(tm.waits) + ' waiting; ' + pol + '). Blue on arrival ' + fmtDur(tm.blueEnd) + '.');
    const other = tm.aim === 'fast' ? tm.low : tm.quick;
    if (other && (Math.abs(other.arrive - tm.arrive) > 0.5 || Math.abs(other.blueEnd - tm.blueEnd) > 0.5)) st('sub', (tm.aim === 'fast' ? 'Low blue would arrive in ' : 'Fastest arrival would be ') + fmtDur(other.arrive) + ' with ' + fmtDur(other.blueEnd) + ' blue.');
    if (tm.aim === 'low') st('sub', safeN ? 'Extra waits only at your start and in safe stops (' + safeN + ' on this route: harbours' + (plShip() === 'blops' ? ' and NPC stations' : '') + '); elsewhere you only wait for reactivation.' : 'No harbour' + (plShip() === 'blops' ? ' or NPC station' : '') + ' on this route: extra waits happen at your start only.');
    const b0 = blueMin(), r0 = redMin();
    st('sub', 'Starting timers from Timers: blue ' + (b0 > 0 ? fmtDur(b0) : 'clear') + ', reactivation ' + (r0 > 0 ? fmtDur(r0) : 'clear') + (plHull() ? ' · hull bonus ' + plHull() * 100 + '%' : '') + '.');
  }
  st('tgf', 'Fuel: ' + fuelTotalText(f));
  const ol = tgMk('ol', 'pll');
  res.legs.forEach((d, k) => {
    const to = res.path[k + 1], c = res.cls[k], last = k === res.legs.length - 1, h = tm ? tm.hops[k] : null;
    const li = tgMk('li'), b = tgMk('button', 'rw'); b.type = 'button'; b.dataset.i = to;
    const nm = tgMk('span', 'n'); nm.append(tgMk('span', 'k', String(k + 1)), document.createTextNode(sName[to]));
    b.append(nm, tgMk('span', 'ds', ly2(d) + ' ly'));
    const info = tgMk('span', 'rg');
    if (res.ans[k]) { const ac = tgMk('span', 'plc', 'Ansiblex'); ac.style.color = '#c792ea'; ac.style.borderColor = '#c792ea88'; info.append(ac, document.createTextNode(' ')); }
    info.append(plChip(c.k));
    if (last) info.append(document.createTextNode(' destination'));
    if (c.why.length) info.append(document.createTextNode(' ' + c.why.join(', ')));
    b.append(info);
    if (h && h.ansi) b.append(tgMk('span', 'fu', 'Ansiblex hop (no fuel, no fatigue) → blue ' + fmtDur(h.blue) + ', reactivation ' + fmtDur(h.red)));
    else if (h) b.append(tgMk('span', 'fu', (h.wait > 0.01 ? 'wait ' + fmtDur(h.wait) + (k === 0 ? ' at your start' : h.safe ? ' here (safe stop)' : ' (reactivation only)') + ', then ' : '') + 'jump → blue ' + fmtDur(h.blue) + ', reactivation ' + fmtDur(h.red)));
    li.append(b); ol.append(li);
  });
  out.append(ol);
  st('sub', 'Planned in ' + Math.max(1, Math.round(res.ms)) + ' ms. Kills and camps are hourly hints, not live; harbours assume a friendly citadel.');
}

/* ---------- map (FX layer): the safe route, landings coloured by tier ---------- */
function drawPlan() {
  if (!plShown()) return;
  const res = PL.res, r = Math.min(7, 1 + M.scale * 0.05);
  for (let k = 1; k < res.path.length; k++) { /* M15: Ansiblex hops dashed violet */
    const a = res.path[k - 1], b = res.path[k], an = res.ans && res.ans[k - 1];
    fxc.save(); if (an) fxc.setLineDash([7, 4]); fxc.beginPath(); fxc.moveTo(toScreenX(curX[a]), toScreenY(curY[a])); fxc.lineTo(toScreenX(curX[b]), toScreenY(curY[b]));
    fxc.strokeStyle = 'rgba(7,11,18,0.8)'; fxc.lineWidth = 5; fxc.stroke();
    fxc.strokeStyle = an ? ANSI_COL : PL_COL; fxc.lineWidth = 2.4; fxc.stroke(); fxc.restore();
  }
  for (let k = 1; k < res.path.length; k++) {
    const p = res.path[k], x = toScreenX(curX[p]), y = toScreenY(curY[p]), rr = Math.max(8, r + 5), col = PL_TIER[res.cls[k - 1].k][2];
    fxc.beginPath(); fxc.arc(x, y, rr, 0, 6.2832); fxc.fillStyle = 'rgba(7,11,18,0.85)'; fxc.fill(); fxc.strokeStyle = col; fxc.lineWidth = 2; fxc.stroke();
    fxc.textAlign = 'center'; fxText(String(k), x, y + 0.5, col); fxc.textAlign = 'left';
    if (M.scale < LABEL_MIN) fxText(sName[p], x + rr + 4, y + rr + 3, col);
  }
}

/* ---------- wiring ---------- */
function savePlan() { store.set('nbo.plan', JSON.stringify({ mode: PL.mode, extra: PL.extra, aim: PL.aim })); }
function replan() { const had = plShown(); computePlan(); renderPlan(); if (plShown() !== had) renderTarget(); /* 0.17.99: which route is folded away */ invalidateFx(); }
function bindPlan() {
  const o = readJson('nbo.plan');
  if (o && PL_MODES[o.mode]) PL.mode = o.mode;
  if (o && Number.isInteger(o.extra) && o.extra >= 0 && o.extra <= 6) PL.extra = o.extra;
  if (o && (o.aim === 'fast' || o.aim === 'low')) PL.aim = o.aim;
  plEl.mode.value = PL.mode; plEl.extra.value = PL.extra;
  const aimBtns = [...document.querySelectorAll('#plAim [data-aim]')], aimShow = () => aimBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.aim === PL.aim)));
  aimBtns.forEach((b) => b.addEventListener('click', () => { PL.aim = b.dataset.aim; aimShow(); savePlan(); replan(); })); aimShow();
  plEl.mode.addEventListener('change', () => { PL.mode = PL_MODES[plEl.mode.value] ? plEl.mode.value : 'balanced'; savePlan(); replan(); });
  plEl.extra.addEventListener('input', () => { PL.extra = clamp(+plEl.extra.value | 0, 0, 6); savePlan(); replan(); });
  plEl.out.addEventListener('click', (e) => {
    const rw = e.target.closest('.rw'); if (rw) { focusSystem(+rw.dataset.i); return; }
    if (e.target.closest('[data-pl-intel]')) startIntel();
  });
  renderPlan();
}
