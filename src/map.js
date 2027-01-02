/* offers: glowSprite, regionSpot, stage, ctx, fxc, M, LABEL_MIN, FONT, LY, curX, curY, setBlend, buildGrid, toScreenX, toScreenY, widthCache, draw, pulses, mePulses, ring, mapSettled, invalidate, invalidateFx, animateTo, finishAnims, updateMinScale, REDUCED, cMain, cFx, setMode, fitView, focusSystem, clearMarker, resize, bindInput */
/* map: camera, rendering (3 canvas layers), pan / zoom / pinch, hover (M1) */
const stage = $('stage');
const cMain = $('cMain'), cFx = $('cFx'); /* M14: no background canvas; the dark backdrop is plain CSS in the same colours */
const ctx = cMain.getContext('2d'), fxc = cFx.getContext('2d');
const REDUCED = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); /* M14: no camera glides or pulses */
const M = { mode: '2d', t: 0, cx: 0, cy: 0, scale: 8, W: 1, H: 1, dpr: 1, fitted: true, minScale: 2, maxScale: 500, hover: -1, marker: -1, busy: false, lastDrawMs: 0, draws: 0 };

const LABEL_MIN = 26;      /* px per ly: system names appear from here */
const REGION_FULL = 14;    /* region names fully visible below this scale */
const REGION_GONE = 34;    /* ...and fade out by this scale */
const GATE_COL = 'rgba(86,118,150,0.55)';
const CROSS_COL = 'rgba(150,110,210,0.38)';
const GATE_DIM = 'rgba(86,118,150,0.2)';  /* "grey out" option: gate lines that touch a greyed system */
const DIM_COL = '#46525f';                /* ...and the greyed systems themselves */
const FONT = '11px Bahnschrift,"Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif';
const REGION_FONT_PX = (px) => px + 'px "NBO Nord",Bahnschrift,"Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif';

/* ---------- layers (switched in the Layers tool) ---------- */
const LY = { gates: true, labels: true, glow: true, regions: true, pins: true, camps: true, harbours: true, zones: true, kills: true, hunters: true, huLines: true, op: true, holes: true, ansiblex: true, foe: true, chat: true };

/* ---------- positions (blend t: 0 = 2D schematic, 1 = true space) ---------- */
const curX = new Float32Array(N), curY = new Float32Array(N);
const SX = new Float32Array(N), SY = new Float32Array(N);
function boundsOf(px, py) {
  let a = 1e9, b = -1e9, c = 1e9, d = -1e9;
  for (let i = 0; i < N; i++) { if (px[i] < a) a = px[i]; if (px[i] > b) b = px[i]; if (py[i] < c) c = py[i]; if (py[i] > d) d = py[i]; }
  return { minx: a, maxx: b, miny: c, maxy: d };
}
const B2 = boundsOf(P2x, P2y), B3 = boundsOf(P3x, P3y);
const cen2x = new Float32Array(R), cen2y = new Float32Array(R), cen3x = new Float32Array(R), cen3y = new Float32Array(R);
for (let i = 0; i < N; i++) { const r = sReg[i]; cen2x[r] += P2x[i]; cen2y[r] += P2y[i]; cen3x[r] += P3x[i]; cen3y[r] += P3y[i]; }
for (let r = 0; r < R; r++) { const c = regCount[r] || 1; cen2x[r] /= c; cen2y[r] /= c; cen3x[r] /= c; cen3y[r] /= c; }
function setBlend(t) {
  M.t = t;
  if (t <= 0) { curX.set(P2x); curY.set(P2y); }
  else if (t >= 1) { curX.set(P3x); curY.set(P3y); }
  else { const u = 1 - t; for (let i = 0; i < N; i++) { curX[i] = P2x[i] * u + P3x[i] * t; curY[i] = P2y[i] * u + P3y[i] * t; } }
}
function blendBounds(t) {
  if (WH.on) { const b = WH.box, m = WH_MARGIN; return { minx: b.minx - m, maxx: b.maxx + m, miny: b.miny - m, maxy: b.maxy + m }; } /* 0.17.112: wormhole space is on the canvas */
  if (t <= 0) return B2; if (t >= 1) return B3;
  return { minx: lerp(B2.minx, B3.minx, t), maxx: lerp(B2.maxx, B3.maxx, t), miny: lerp(B2.miny, B3.miny, t), maxy: lerp(B2.maxy, B3.maxy, t) };
}
function fitTarget(t) {
  if (WH.on) return whFit();
  if (RO.on) return roFitCam();
  const b = blendBounds(t), pad = Math.min(32, Math.min(M.W, M.H) * 0.06);
  const s = Math.min((M.W - 2 * pad) / (b.maxx - b.minx), (M.H - 2 * pad) / (b.maxy - b.miny));
  return { cx: (b.minx + b.maxx) / 2, cy: (b.miny + b.maxy) / 2, scale: s };
}
function updateMinScale() {
  M.minScale = 0.6 * Math.min(fitTarget(0).scale, fitTarget(1).scale);
}
function clampCam() {
  const b = blendBounds(M.t);
  M.cx = clamp(M.cx, b.minx, b.maxx); M.cy = clamp(M.cy, b.miny, b.maxy);
  M.scale = clamp(M.scale, M.minScale, M.maxScale);
}

/* ---------- spatial grid for hover / nearest ---------- */
const CELL = 1.5, grid = new Map();
const cellKey = (ix, iy) => (ix + 512) * 2048 + (iy + 512);
function buildGrid() {
  grid.clear();
  for (let i = 0; i < N; i++) {
    const k = cellKey(Math.floor(curX[i] / CELL), Math.floor(curY[i] / CELL));
    const l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]);
  }
}
function nearest(wx, wy, rWorld) {
  const x0 = Math.floor((wx - rWorld) / CELL), x1 = Math.floor((wx + rWorld) / CELL);
  const y0 = Math.floor((wy - rWorld) / CELL), y1 = Math.floor((wy + rWorld) / CELL);
  let best = -1, bd = rWorld * rWorld;
  for (let ix = x0; ix <= x1; ix++) for (let iy = y0; iy <= y1; iy++) {
    const l = grid.get(cellKey(ix, iy)); if (!l) continue;
    for (let n = 0; n < l.length; n++) {
      const i = l[n], dx = curX[i] - wx, dy = curY[i] - wy, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = i; }
    }
  }
  return best;
}
function nearestAny(wx, wy) {
  for (let r = CELL; r < 400; r *= 2) { const i = nearest(wx, wy, r); if (i >= 0) return i; }
  return 0;
}
const toWorldX = (px) => (px - M.W / 2) / M.scale + M.cx;
const toWorldY = (py) => -(py - M.H / 2) / M.scale + M.cy;
const toScreenX = (wx) => (wx - M.cx) * M.scale + M.W / 2;
const toScreenY = (wy) => M.H / 2 - (wy - M.cy) * M.scale;

/* ---------- label collision (screen-space hash) ---------- */
const occ = new Map();
const OC = 40;
function occFree(x1, y1, x2, y2) {
  for (let cx = Math.floor(x1 / OC); cx <= Math.floor(x2 / OC); cx++) for (let cy = Math.floor(y1 / OC); cy <= Math.floor(y2 / OC); cy++) {
    const l = occ.get(cx * 4096 + cy); if (!l) continue;
    for (let n = 0; n < l.length; n += 4) if (x1 < l[n + 2] && x2 > l[n] && y1 < l[n + 3] && y2 > l[n + 1]) return false;
  }
  return true;
}
function occAdd(x1, y1, x2, y2) {
  for (let cx = Math.floor(x1 / OC); cx <= Math.floor(x2 / OC); cx++) for (let cy = Math.floor(y1 / OC); cy <= Math.floor(y2 / OC); cy++) {
    const k = cx * 4096 + cy, l = occ.get(k); if (l) l.push(x1, y1, x2, y2); else occ.set(k, [x1, y1, x2, y2]);
  }
}
const widthCache = new Map();
function textW(c, s) { let w = widthCache.get(s); if (w === undefined) { w = c.measureText(s).width; widthCache.set(s, w); } return w; }

/* ---------- drawing ---------- */
const glowSprites = new Map();
function glowSprite(col) {
  let c = glowSprites.get(col); if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, col + 'ff'); gr.addColorStop(0.4, col + '8c'); gr.addColorStop(1, col + '00');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); glowSprites.set(col, c); return c;
}

const regionSpot = (rg) => [toScreenX(lerp(cen2x[rg], cen3x[rg], M.t)), toScreenY(lerp(cen2y[rg], cen3y[rg], M.t))];
function draw() {
  const t0 = performance.now();
  const W = M.W, H = M.H, s = M.scale, ox = W / 2 - M.cx * s, oy = H / 2 + M.cy * s;
  ctx.setTransform(M.dpr, 0, 0, M.dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (WH.on) { whDraw(); M.lastDrawMs = performance.now() - t0; M.draws++; return; }
  if (RO.on) { roDraw(); M.lastDrawMs = performance.now() - t0; M.draws++; return; } /* 0.17.114 */
  for (let i = 0; i < N; i++) { SX[i] = curX[i] * s + ox; SY[i] = oy - curY[i] * s; }

  /* M2 setup: origin / hide-out-of-range flags */
  const hasO = RG.origin >= 0, hide = RG.hideOut && hasO;
  const r = Math.min(7, 1 + s * 0.05), m = r + 2;

  /* M2: true circle of the range, only in true-space mode (2D distances are not real, so no circle there) */
  if (hasO && M.t >= 1) {
    const ox0 = SX[RG.origin], oy0 = SY[RG.origin], selBase = SHIPS[RG.ship].base;
    const rings = RG.all ? GROUPS.map((g) => ({ r: rangeOf(g.base, RG.jdc), col: g.col, sel: g.base === selBase })) : [{ r: RG.range, col: '#3ddc84', sel: true }];
    for (const c of rings) {
      ctx.beginPath(); ctx.arc(ox0, oy0, c.r * s, 0, 6.2832);
      if (c.sel && !RG.all) { ctx.fillStyle = 'rgba(61,220,132,0.05)'; ctx.fill(); }
      ctx.setLineDash([7, 5]); ctx.lineWidth = c.sel ? 1.8 : 1.2; ctx.strokeStyle = c.col + (c.sel ? 'e0' : '88'); ctx.stroke(); ctx.setLineDash([]);
    }
  }

  /* stargate lines: same-region, then cross-region */
  ctx.lineWidth = s < 30 ? 0.8 : s < 120 ? 1.1 : 1.6;
  for (const pass of LY.gates ? [2, 0, 1] : []) { /* 2 = faint lines to greyed systems, drawn first so they sit underneath */
    ctx.strokeStyle = pass === 2 ? GATE_DIM : pass ? CROSS_COL : GATE_COL;
    ctx.beginPath();
    for (let k = 0; k < G; k++) {
      const dim = hide && !(RG.vis[gA[k]] && RG.vis[gB[k]]);
      if (pass === 2 ? !dim : (dim || gCross[k] !== pass)) continue;
      const a = gA[k], b = gB[k], ax = SX[a], ay = SY[a], bx = SX[b], by = SY[b];
      if ((ax < 0 && bx < 0) || (ax > W && bx > W) || (ay < 0 && by < 0) || (ay > H && by > H)) continue;
      ctx.moveTo(ax, ay); ctx.lineTo(bx, by);
    }
    ctx.stroke();
  }

  /* M2: glow on reachable systems (green; with the overlay one colour per class group) */
  RG.glowCount = 0;
  if (hasO) for (let i = 0; i < N; i++) if (RG.inR[i]) RG.glowCount++;
  if (hasO && LY.glow) {
    ctx.globalCompositeOperation = 'lighter';
    const gs = r * 3.4 + 5;
    for (let i = 0; i < N; i++) {
      const col = RG.all ? (RG.tier[i] >= 0 ? GROUPS[RG.tier[i]].col : null) : (RG.inR[i] ? '#3ddc84' : null);
      if (!col) continue;
      const x = SX[i], y = SY[i];
      if (x < -gs || x > W + gs || y < -gs || y > H + gs) continue;
      ctx.globalAlpha = RG.all ? 0.8 : 0.95;
      ctx.drawImage(glowSprite(col), x - gs, y - gs, gs * 2, gs * 2);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  /* "grey out" option: systems out of range stay on screen, in grey */
  if (hide) {
    ctx.fillStyle = DIM_COL; ctx.beginPath();
    for (let i = 0; i < N; i++) {
      if (RG.vis[i]) continue;
      const x = SX[i], y = SY[i];
      if (x < -m || x > W + m || y < -m || y > H + m) continue;
      if (r < 1.8) ctx.rect(x - r, y - r, r * 2, r * 2); else { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 6.2832); }
    }
    ctx.fill();
  }

  /* systems, one fill per security band */
  for (let band = 0; band < 11; band++) {
    ctx.fillStyle = SEC_COLORS[band]; ctx.beginPath();
    const list = bandLists[band];
    for (let n = 0; n < list.length; n++) {
      const i = list[n], x = SX[i], y = SY[i];
      if (x < -m || x > W + m || y < -m || y > H + m) continue;
      if (hide && !RG.vis[i]) continue;
      if (hasO && RG.hollow[i]) continue; /* high-sec in range is drawn hollow below */
      if (r < 1.8) ctx.rect(x - r, y - r, r * 2, r * 2);
      else { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 6.2832); }
    }
    ctx.fill();
  }

  /* M2: hollow rings for high-sec in range; with the overlay the chosen class's systems also get a thin ring */
  if (hasO) {
    ctx.lineWidth = 1.4;
    for (let i = 0; i < N; i++) {
      if (!RG.hollow[i] && !(RG.all && RG.inR[i])) continue;
      const x = SX[i], y = SY[i];
      if (x < -m || x > W + m || y < -m || y > H + m) continue;
      ctx.beginPath(); ctx.arc(x, y, r + 1.4, 0, 6.2832);
      ctx.strokeStyle = RG.hollow[i] ? SEC_COLORS[sBand[i]] : 'rgba(235,250,255,0.9)'; ctx.stroke();
    }
  }

  /* region names (fade out as you zoom in) */
  occ.clear();
  if (LY.regions && s < REGION_GONE) {
    const a = s <= REGION_FULL ? 1 : 1 - (s - REGION_FULL) / (REGION_GONE - REGION_FULL), t = M.t;
    ctx.font = REGION_FONT_PX(W < 500 ? 11 : 13); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '1.5px';
    ctx.lineJoin = 'round'; ctx.lineWidth = 3;
    for (let n = 0; n < R; n++) {
      const rg = regionOrder[n], x = toScreenX(lerp(cen2x[rg], cen3x[rg], t)), y = toScreenY(lerp(cen2y[rg], cen3y[rg], t));
      const txt = REGIONS[rg].toUpperCase(), w = textW(ctx, txt) + 6;
      if (x - w / 2 < 2 || x + w / 2 > W - 2 || y < 10 || y > H - 10) continue;
      if (!occFree(x - w / 2, y - 8, x + w / 2, y + 8)) continue;
      occAdd(x - w / 2, y - 8, x + w / 2, y + 8);
      ctx.strokeStyle = 'rgba(5,8,13,' + (0.8 * a).toFixed(3) + ')'; ctx.strokeText(txt, x, y);
      ctx.fillStyle = 'rgba(160,190,215,' + (0.75 * a).toFixed(3) + ')'; ctx.fillText(txt, x, y);
    }
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  }

  /* system names */
  if (LY.labels && s >= LABEL_MIN) {
    ctx.font = FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(5,8,13,0.85)'; ctx.fillStyle = 'rgba(214,226,238,0.92)';
    let shown = 0;
    for (let pass = 0; pass < (hide ? 2 : 1); pass++) { /* with "grey out": in-range names first (they win label space), then dim names */
      ctx.fillStyle = pass ? 'rgba(160,176,192,0.42)' : 'rgba(214,226,238,0.92)';
      for (let n = 0; n < N && shown < 1400; n++) {
        const i = labelOrder[n], x = SX[i], y = SY[i];
        if (hide && (pass === 0) !== !!RG.vis[i]) continue;
        if (x < -60 || x > W + 10 || y < -10 || y > H + 10) continue;
        const w = textW(ctx, sName[i]), lx = x + r + (i === RG.origin ? 17 : 7);
        if (!occFree(lx - 2, y - 7, lx + w + 2, y + 7)) continue;
        occAdd(lx - 2, y - 7, lx + w + 2, y + 7);
        ctx.strokeText(sName[i], lx, y); ctx.fillText(sName[i], lx, y); shown++;
      }
    }
  }
  M.lastDrawMs = performance.now() - t0; M.draws++;
}

/* ---------- FX layer: hover ring, search marker, pulses (only layer that animates) ---------- */
const pulses = [], mePulses = [];
function ring(x, y, rad, color, w) { fxc.beginPath(); fxc.arc(x, y, rad, 0, 6.2832); fxc.strokeStyle = color; fxc.lineWidth = w; fxc.stroke(); }
function drawFx(now) {
  fxc.setTransform(M.dpr, 0, 0, M.dpr, 0, 0);
  fxc.clearRect(0, 0, M.W, M.H);
  if (WH.on) { whFx(); drawHoles(now); drawMe(now); return; }
  if (RO.on) { roFx(); drawPins(); drawMe(now); return; }
  const r = Math.min(7, 1 + M.scale * 0.05);
  if (M.hover >= 0 && M.hover !== M.marker) ring(toScreenX(curX[M.hover]), toScreenY(curY[M.hover]), r + 4, 'rgba(120,225,255,0.95)', 1.5);
  if (RG.origin >= 0) { /* origin marker: ring with four ticks */
    const x = toScreenX(curX[RG.origin]), y = toScreenY(curY[RG.origin]);
    ring(x, y, r + 5, 'rgba(235,250,255,0.95)', 1.7);
    fxc.beginPath();
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2, c = Math.cos(a), sn = Math.sin(a); fxc.moveTo(x + c * (r + 8), y + sn * (r + 8)); fxc.lineTo(x + c * (r + 14), y + sn * (r + 14)); }
    fxc.strokeStyle = 'rgba(235,250,255,0.95)'; fxc.lineWidth = 1.7; fxc.stroke();
  }
  if (M.marker >= 0) {
    const x = toScreenX(curX[M.marker]), y = toScreenY(curY[M.marker]);
    ring(x, y, r + 4, 'rgba(255,180,84,0.95)', 1.8);
    for (let n = pulses.length - 1; n >= 0; n--) {
      const age = (now - pulses[n]) / 2600;
      if (age > 1.4) { pulses.splice(n, 1); continue; }
      for (let k = 0; k < 2; k++) {
        const a = age - k * 0.3;
        if (a > 0 && a < 1) ring(x, y, r + 4 + a * 34, 'rgba(255,180,84,' + (0.8 * (1 - a)).toFixed(3) + ')', 1.6);
      }
    }
  } else pulses.length = 0;
  drawKills(); /* M11: live kills of the last hour (kills.js) */
  drawTarget(); /* M5: target, midpoint, staging marks, jump path (target.js) */
  drawFoe(); drawPulse(); /* M13: Ansiblex lines, chosen bubble gate (pulse.js) */
  drawPlan(); /* M10: safe jump route (plan.js) */
  drawGates(); /* M15: gate route (gates.js) */
  drawIntel(); /* M9: harbours, hunter zones, markers, camp/gang flags (intel.js) */
  drawChat(); /* v0.15.1: intel chat reports (chat.js) */
  drawBr(now); /* v0.17.1: battle report replay (br.js) */
  drawOps(); /* M17: shared op route and target (ops.js) */
  drawHunters(now); /* M12: hunter -> trouble maker link lines (hunters.js) */
  drawLocator(); /* 0.17.70 */
  drawPins(); /* pinned systems as stars (shell.js) */
  drawHoles(now); /* 0.17.112: open Thera and Turnur holes (holes.js) */
  drawMe(now); /* M3: my location ring, pulses, portrait pin / edge arrow (me.js) */
}

/* ---------- frame scheduling ---------- */
const mapSettled = () => !cam && !modeAnim; /* no camera move or 2D/3D change under way */
let slow = 0; /* 0.17.112: the holes' pulse alone redraws the top layer 14 times a second, not 30, and does not count as busy */
let raf = 0, dirty = true, fxDirty = true, lastFx = 0, cam = null, modeAnim = null;
function kick() { if (!raf) raf = requestAnimationFrame(frame); }
function invalidate() { dirty = true; fxDirty = true; kick(); }
function invalidateFx() { fxDirty = true; kick(); }
function frame(now) {
  raf = 0;
  if (modeAnim) stepMode(now); else if (cam) stepCam(now);
  if (dirty) { draw(); dirty = false; fxDirty = true; }
  const fxAnim = pulses.length || mePulses.length || huAnim() || brAnim();
  if (fxDirty || (fxAnim && now - lastFx >= 32)) { drawFx(now); lastFx = now; fxDirty = false; }
  M.busy = !!(cam || modeAnim || pulses.length || mePulses.length || huAnim() || brAnim());
  if (M.busy) { dirty = !!(cam || modeAnim) || dirty; kick(); }
  else if ((hoAnim() || roAnim()) && !slow) slow = setTimeout(() => { slow = 0; invalidateFx(); }, 70);
}

/* ---------- camera animation ---------- */
function animateTo(tgt, ms) {
  if (REDUCED) { cam = null; M.cx = tgt.cx; M.cy = tgt.cy; M.scale = tgt.scale; invalidate(); return; }
  cam = { t0: performance.now(), ms, cx0: M.cx, cy0: M.cy, ls0: Math.log(M.scale), cx1: tgt.cx, cy1: tgt.cy, ls1: Math.log(tgt.scale) };
  M.busy = true; kick();
}
function stepCam(now) {
  const c = cam, p = Math.min(1, (now - c.t0) / c.ms), e = ease(p);
  M.cx = lerp(c.cx0, c.cx1, e); M.cy = lerp(c.cy0, c.cy1, e); M.scale = Math.exp(lerp(c.ls0, c.ls1, e));
  dirty = true;
  if (p >= 1) cam = null;
}
function stepMode(now) {
  const a = modeAnim, p = Math.min(1, (now - a.t0) / a.ms), e = ease(p);
  setBlend(lerp(a.t0v, a.t1v, e));
  if (a.fit) { M.cx = lerp(a.cx0, a.fit.cx, e); M.cy = lerp(a.cy0, a.fit.cy, e); M.scale = Math.exp(lerp(a.ls0, Math.log(a.fit.scale), e)); }
  else { M.cx = curX[a.f] + lerp(a.dx, a.dx1, e); M.cy = curY[a.f] + lerp(a.dy, a.dy1, e); }
  dirty = true;
  if (p >= 1) { modeAnim = null; setBlend(a.t1v); buildGrid(); }
}
function finishAnims() {
  cam = null;
  if (modeAnim) { const a = modeAnim; modeAnim = null; setBlend(a.t1v); if (a.fit) { M.cx = a.fit.cx; M.cy = a.fit.cy; M.scale = a.fit.scale; } else { M.cx = curX[a.f] + a.dx1; M.cy = curY[a.f] + a.dy1; } buildGrid(); }
}

/* ---------- public map actions ---------- */
function setMode(mode) {
  if (WH.on) whShow(false);
  if (mode === M.mode) return;
  finishAnims();
  const { padL, padB } = viewPads(), f = nearestAny(M.cx + padL / (2 * M.scale), M.cy + padB / (2 * M.scale)), wasFit = M.fitted, t1v = mode === '3d' ? 1 : 0;
  modeAnim = { t0: performance.now(), ms: 500, t0v: M.t, t1v, f, dx: M.cx - curX[f], dy: M.cy - curY[f], dx1: -padL / (2 * M.scale), dy1: -padB / (2 * M.scale), cx0: M.cx, cy0: M.cy, ls0: Math.log(M.scale), fit: wasFit ? fitTarget(t1v) : null };
  M.mode = mode; hideTip(); M.hover = -1; updateModeUi(); invalidate();
}
function fitView(animate) {
  finishAnims();
  const f = fitTarget(M.t); M.fitted = true;
  if (animate) animateTo(f, 500); else { M.cx = f.cx; M.cy = f.cy; M.scale = f.scale; invalidate(); }
}
function zoomAt(px, py, factor) {
  const wx = toWorldX(px), wy = toWorldY(py), s2 = clamp(M.scale * factor, M.minScale, M.maxScale);
  M.scale = s2; M.cx = wx - (px - M.W / 2) / s2; M.cy = wy + (py - M.H / 2) / s2; M.fitted = false; clampCam(); invalidate();
}
function focusSystem(i, keepPanel) {
  if (RO.on) { roPick(i); return; } /* 0.17.114: the ROAM view shows it in its own way */
  if (WH.on) whShow(false); else if (WH.sel) { WH.sel = 0; renderWh(); } /* it is on the other map, or behind the lines of the open holes */
  if (tipOpen()) hideTip();
  if (!keepPanel && window.innerWidth <= 700 && !rpEl.body.hidden) setPanelOpen(false); /* 0.17.98: on a phone the panel hid the very system you pressed */
  select(i); finishAnims(); M.fitted = false; M.marker = i; pulses.length = 0; if (!REDUCED) pulses.push(performance.now());
  const { padL, padB } = viewPads(), sc = clamp(Math.max(M.scale, 80), 80, 200);
  animateTo({ cx: curX[i] - padL / (2 * sc), cy: curY[i] - padB / (2 * sc), scale: sc }, 650);
  invalidateFx();
}
function clearMarker() { if (M.marker >= 0) { M.marker = -1; pulses.length = 0; invalidateFx(); } }

function resize() {
  const rc = stage.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
  M.W = Math.max(1, Math.round(rc.width)); M.H = Math.max(1, Math.round(rc.height)); M.dpr = dpr;
  for (const c of [cMain, cFx]) { c.width = Math.round(M.W * dpr); c.height = Math.round(M.H * dpr); }
  updateMinScale();
  if (M.fitted && !modeAnim) { const f = fitTarget(M.t); M.cx = f.cx; M.cy = f.cy; M.scale = f.scale; }
  invalidate();
}

/* ---------- pointer input: mouse drag, wheel, touch pan + pinch, hover / tap ---------- */
const ptrs = new Map();
let gest = null, pressTimer = 0;
const rel = (e) => { const rc = stage.getBoundingClientRect(); return { x: e.clientX - rc.left, y: e.clientY - rc.top }; };
function hitRadius(e) { return e.pointerType === 'touch' ? 22 : 11; }
function hitTest(p, e) {
  if (WH.on) return -1; /* wh.js has its own */
  if (RO.on) { const h = roAt(p.x, p.y); if (h >= 0) return h; } else { const b = hoHit(p, hitRadius(e)); if (b >= 0) return b; }
  return nearest(toWorldX(p.x), toWorldY(p.y), hitRadius(e) / M.scale); /* greyed-out systems stay clickable */
}
function setHover(i, p) {
  if (RO.on) { roTip(i, p); return; }
  if (tipOpen()) { /* a system card is open: the hover ring still follows the mouse, the card stays put */
    if (i !== M.hover) { M.hover = i; stage.classList.toggle('over', i >= 0); invalidateFx(); }
    return;
  }
  if (i === M.hover) { if (i >= 0) showTip(i, p.x, p.y, false); return; }
  M.hover = i; stage.classList.toggle('over', i >= 0);
  if (i >= 0) showTip(i, p.x, p.y, false); else hideTip();
  invalidateFx();
}
function pinchInfo() {
  const a = [...ptrs.values()], dx = a[0].x - a[1].x, dy = a[0].y - a[1].y;
  return { d: Math.hypot(dx, dy) || 1, mx: (a[0].x + a[1].x) / 2, my: (a[0].y + a[1].y) / 2 };
}
function bindInput() {
  const inWin = (e) => !!(e.target && e.target.closest && e.target.closest('#wins')); /* v0.17.15: windows scroll themselves (phone) */
  stage.addEventListener('pointerdown', (e) => {
    if (e.button > 0 && e.pointerType === 'mouse') return;
    if (inWin(e)) return;
    finishAnims(); clearMsgFocus();
    const p = rel(e); ptrs.set(e.pointerId, p);
    try { stage.setPointerCapture(e.pointerId); } catch (_) { /* not fatal */ }
    clearTimeout(pressTimer);
    if (ptrs.size === 1) gest = { type: 'pan', sx: p.x, sy: p.y, lx: p.x, ly: p.y, t0: performance.now(), moved: false };
    else if (ptrs.size === 2) { const pi = pinchInfo(); gest = { type: 'pinch', d: pi.d, mx: pi.mx, my: pi.my, moved: true }; }
    if (ptrs.size === 1 && e.pointerType === 'touch') { /* long press = right-click */
      const g = gest; pressTimer = setTimeout(() => { if (gest === g && !g.moved) { const i = hitTest(p, e); if (i >= 0) { g.moved = true; openCtx(i, p.x, p.y); } } }, 550);
    }
  });
  stage.addEventListener('pointermove', (e) => {
    const p = rel(e);
    if (!ptrs.has(e.pointerId)) { if (e.pointerType === 'mouse' && !modeAnim) { if (WH.on) whHover(p, 11); else setHover(hitTest(p, e), p); } return; }
    ptrs.set(e.pointerId, p);
    if (!gest) return;
    if (gest.type === 'pan' && ptrs.size === 1) {
      if (!gest.moved && Math.hypot(p.x - gest.sx, p.y - gest.sy) > 5) { gest.moved = true; clearTimeout(pressTimer); stage.classList.add('drag'); hideTip(); M.hover = -1; }
      if (gest.moved) {
        M.cx -= (p.x - gest.lx) / M.scale; M.cy += (p.y - gest.ly) / M.scale; M.fitted = false; clampCam(); invalidate();
      }
      gest.lx = p.x; gest.ly = p.y;
    } else if (gest.type === 'pinch' && ptrs.size === 2) {
      const pi = pinchInfo();
      M.cx -= (pi.mx - gest.mx) / M.scale; M.cy += (pi.my - gest.my) / M.scale;
      zoomAt(pi.mx, pi.my, pi.d / gest.d);
      gest.d = pi.d; gest.mx = pi.mx; gest.my = pi.my;
    }
  });
  const end = (e) => {
    const p = rel(e), g = gest;
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    clearTimeout(pressTimer);
    stage.classList.remove('drag');
    if (g && g.type === 'pan' && !g.moved && e.type === 'pointerup' && performance.now() - g.t0 < 600) {
      const i = hitTest(p, e);
      onMapClick();
      if (WH.on) whTap(p, hitRadius(e));
      else if (RO.on) roTap(i);
      else if (RG.pick) pickAt(i);
      else if (TG.pick) pickTargetAt(i);
      else if (i >= 0) { M.hover = i; stage.classList.add('over'); showTip(i, toScreenX(curX[i]), toScreenY(curY[i]), true); invalidateFx(); } /* click or tap: system card with "Set as origin" */
      else { M.hover = -1; hideTip(); invalidateFx(); }
    }
    if (ptrs.size === 1) { const q = [...ptrs.values()][0]; gest = { type: 'pan', sx: q.x, sy: q.y, lx: q.x, ly: q.y, t0: 0, moved: true }; }
    else if (ptrs.size === 0) gest = null;
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
  stage.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !ptrs.size) { if (WH.on) whHover(null, 0); else setHover(-1, { x: 0, y: 0 }); } });
  /* M14: keyboard on the map (click it or Tab to it): arrows pan, + and - zoom, 0 fits the universe */
  stage.addEventListener('keydown', (e) => {
    if (e.target !== stage || e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key, step = Math.round(Math.min(M.W, M.H) * 0.12);
    const pan = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[k];
    if (pan) { finishAnims(); M.cx += pan[0] / M.scale; M.cy -= pan[1] / M.scale; M.fitted = false; clampCam(); invalidate(); }
    else if (k === '+' || k === '=') zoomAt(M.W / 2, M.H / 2, 1.25);
    else if (k === '-' || k === '_') zoomAt(M.W / 2, M.H / 2, 0.8);
    else if (k === '0') fitView(true);
    else return;
    e.preventDefault();
  });
  stage.addEventListener('wheel', (e) => {
    if (inWin(e)) return;
    e.preventDefault(); finishAnims();
    const p = rel(e), k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    zoomAt(p.x, p.y, Math.exp(-e.deltaY * k * 0.0016));
    hideTip(); closeCtx(); M.hover = -1;
  }, { passive: false });
  stage.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const p = rel(e), i = hitTest(p, e);
    clearTimeout(pressTimer); if (gest) gest.moved = true;
    if (i >= 0) openCtx(i, p.x, p.y); else closeCtx();
  });
}
function clearMsgFocus() { if (document.activeElement && document.activeElement.id === 'q') document.activeElement.blur(); }
