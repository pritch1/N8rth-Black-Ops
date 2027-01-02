/* offers: roDraw, roFx, roAt, roFitCam, roFocus, roGoMe */
/* roamdraw: the ROAM view on the canvas (0.17.114): a glow for how much is going on, and closer in a plate with the system's name and its number. */
const RO_HOT = [[58, 40, 36], [140, 58, 30], [226, 96, 32], [255, 168, 62], [255, 236, 176]], RO_COLD = [[34, 44, 62], [44, 74, 120], [62, 110, 184], [104, 160, 236], [190, 220, 255]];
const RO_PLATE = 22, RO_SANS = 'Bahnschrift,"Segoe UI",system-ui,sans-serif', roHits = [];
function roShade(v) { /* one of 17 steps, so that the glow of each is painted once */
  const x = Math.round(roHeat(v) * 16) / 4, i = Math.min(3, Math.floor(x)), R = v[3] ? RO_COLD : RO_HOT, c = R[i].map((a, k) => Math.round(a + (R[i + 1][k] - a) * (x - i)));
  return { css: '#' + c.map((n) => n.toString(16).padStart(2, '0')).join(''), ink: c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 > 120 ? '#120c06' : '#ffffff' };
}
const RO_IMG = ['ccapital', 'csupercarrier', 'ctitan'].map((n) => { const i = new Image(); i.onload = () => { if (RO.on) invalidate(); }; i.dataset.src = 'art/' + n + '.png'; return i; });
function roMark(c, m, x, y, r) { /* red: a pilot's capital. Yellow: one of EVE's own */
  c.beginPath(); c.arc(x, y, r, 0, 6.2832); c.fillStyle = m.pilot ? '#c22a4a' : '#3a2f12'; c.fill(); c.lineWidth = 1.4; c.strokeStyle = m.pilot ? '#ffd0da' : '#e5b94a'; c.stroke();
  const i = RO_IMG[m.big - 1] || RO_IMG[0]; if (!i.src) i.src = i.dataset.src; if (i.complete && i.naturalWidth) c.drawImage(i, x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7);
}
function roDraw() {
  const s = M.scale, r = clamp(0.8 + s * 0.05, 1, 4), me = roWhere(), W = M.W, H = M.H, X = new Float32Array(N), Y = new Float32Array(N), vis = [], taken = [];
  const free = (a, b, c, d) => { for (const o of taken) if (a < o[2] && c > o[0] && b < o[3] && d > o[1]) return false; taken.push([a, b, c, d]); return true; };
  for (let i = 0; i < N; i++) { X[i] = toScreenX(curX[i]); Y[i] = toScreenY(curY[i]); if (X[i] > -60 && Y[i] > -60 && X[i] < W + 60 && Y[i] < H + 60) vis.push(i); }
  roHits.length = 0; ctx.lineJoin = 'round'; ctx.lineWidth = s < 30 ? 0.8 : 1.3;
  for (const cross of [0, 1]) { ctx.strokeStyle = cross ? 'rgba(96,128,160,.3)' : 'rgba(86,118,150,.5)'; ctx.beginPath(); for (let k = 0; k < G; k++) { const a = gA[k], b = gB[k]; if (gCross[k] !== cross || (X[a] < 0 && X[b] < 0) || (X[a] > W && X[b] > W) || (Y[a] < 0 && Y[b] < 0) || (Y[a] > H && Y[b] > H)) continue; ctx.moveTo(X[a], Y[a]); ctx.lineTo(X[b], Y[b]); } ctx.stroke(); }
  const next = []; if (me >= 0) { if (!ADJ.s) buildAdj(); ctx.strokeStyle = '#4fd1e8'; ctx.lineWidth = 2.2; ctx.beginPath(); for (let e = ADJ.s[me]; e < ADJ.s[me + 1]; e++) { const n = ADJ.l[e]; next.push(n); ctx.moveTo(X[me], Y[me]); ctx.lineTo(X[n], Y[n]); } ctx.stroke(); } /* the gates you can take now */
  const L = vis.map((i) => [i, roVal(i)]).filter((a) => a[1]).sort((a, b) => a[1][0] - b[1][0]), quiet = (i) => sHigh[i] && !RO.edge[i];
  for (const q of [true, false]) { ctx.fillStyle = q ? '#2c3a48' : '#53687c'; ctx.beginPath(); const z = q ? r * 0.7 : r; for (const i of vis) if (!!quiet(i) === q) { if (z < 1.8) ctx.rect(X[i] - z, Y[i] - z, z * 2, z * 2); else { ctx.moveTo(X[i] + z, Y[i]); ctx.arc(X[i], Y[i], z, 0, 6.2832); } } ctx.fill(); }
  ctx.globalCompositeOperation = 'lighter'; for (const [i, v] of L) { const g = (5 + 17 * roHeat(v)) * clamp(s / 13, 0.42, 2.1); ctx.globalAlpha = 0.8; ctx.drawImage(glowSprite(roShade(v).css), X[i] - g, Y[i] - g, g * 2, g * 2); } ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  const hole = new Map(); for (const o of HO.l) { const i = idById.get(o.id); if (i !== undefined && !hole.has(i)) hole.set(i, o); }
  for (const [i, o] of hole) { const q = clamp(s * 0.16, 4.5, 9); ctx.strokeStyle = HUBS[o.hub][1]; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X[i], Y[i], q, 0, 6.2832); ctx.stroke(); ctx.globalAlpha = 0.35; ctx.beginPath(); ctx.arc(X[i], Y[i], q + 4, 0, 6.2832); ctx.stroke(); ctx.globalAlpha = 1; }
  const bombs = RO.cfg.v === 'bomb', afar = (RO.cfg.v === 'war' || bombs) && s < RO_PLATE, now = (v) => (bombs ? v[2] < 20 : v[2] < 0), col = bombs ? '#ff9c3f' : '#ffd08a'; if (afar) { /* battles and smartbombs from afar: a ring for each, and what the biggest cost; they go before the names of regions */
    const l = L.slice().reverse(), z = W < 500 ? 11 : 12; for (const [i, v] of l) { ctx.beginPath(); ctx.arc(X[i], Y[i], 5 + 5 * roHeat(v), 0, 6.2832); ctx.lineWidth = now(v) ? 3 : 1.8; ctx.strokeStyle = now(v) ? '#ffffff' : col; ctx.stroke(); if (bombs) roBombMark(ctx, X[i], Y[i], W < 500 ? 6.5 : 8); roHits.push([X[i] - 11, Y[i] - 11, X[i] + 11, Y[i] + 11, i]); }
    ctx.font = '700 ' + z + 'px ' + RO_SANS; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; let n = 0;
    for (const [i, v] of l) { if (n >= (W < 500 ? 7 : 14)) break; const t = sName[i] + ' · ' + v[1], w = ctx.measureText(t).width / 2 + 7, x = clamp(X[i], w + 4, W - w - 4), y = Y[i] + 21; if (X[i] < 0 || X[i] > W || y < 10 || y > H - 10 || !free(x - w, y - 10, x + w, y + 10)) continue; n++; ctx.beginPath(); ctx.roundRect(x - w, y - 10, w * 2, 20, 6); ctx.fillStyle = 'rgba(12,10,8,.92)'; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = now(v) ? '#ffffff' : col; ctx.stroke(); ctx.fillStyle = '#ffe2b4'; ctx.fillText(t, x, y + 0.5); roHits.push([x - w, y - 10, x + w, y + 10, i]); }
  }
  if (s < 26) { /* region names */
    ctx.globalAlpha = s <= 14 ? 1 : 1 - (s - 14) / 14; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(5,8,13,.85)'; ctx.font = (W < 500 ? 11 : 13) + 'px "NBO Nord",' + RO_SANS;
    for (let n = 0; n < R; n++) { const [x, y] = regionSpot(regionOrder[n]), t = REGIONS[regionOrder[n]].toUpperCase(), w = ctx.measureText(t).width / 2 + 4; if (x - w < 2 || x + w > W - 2 || y < 10 || y > H - 10 || !free(x - w, y - 8, x + w, y + 8)) continue; ctx.strokeText(t, x, y); ctx.fillStyle = 'rgba(170,196,218,.8)'; ctx.fillText(t, x, y); } ctx.globalAlpha = 1;
  }
  const marks = new Map([...RO.marks].filter(([, m]) => m.t > Date.now() / 1000 - 21600));
  const camps = new Set(RB.l.filter((c) => roMins(c.b) < (bombs ? +RO.cfg.bomb * 60 : 60)).map((c) => c.i)); /* 0.17.117: smartbombs on a gate, in the last hour */
  if (afar) return;
  if (s < RO_PLATE) { const z = W < 500 ? 6.5 : 8; for (const [i, m] of marks) roMark(ctx, m, X[i] + 5, Y[i] - 5, z); for (const i of camps) roBombMark(ctx, X[i] - (marks.has(i) ? 11 : 0), Y[i] - 5, z); return; }
  /* plates: what must be there, then the hottest, then the rest while there is room */
  const hv = new Map(L), first = [me, RO.sel].filter((i) => i >= 0), done = new Set(), big = s >= 34, px = big ? 12 : 11; let n = 0; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const i of [...first, ...L.map((a) => a[0]).reverse(), ...vis.filter((q) => marks.has(q) || camps.has(q) || hole.has(q)), ...next, ...vis.filter((q) => !quiet(q))]) {
    if (done.has(i) || n > 700 || X[i] < -40 || Y[i] < -40 || X[i] > W + 40 || Y[i] > H + 40) continue; done.add(i);
    const v = hv.get(i), x = X[i], y = Y[i], h = v ? 16 : 10; ctx.font = '600 ' + px + 'px ' + RO_SANS; let w = ctx.measureText(sName[i]).width; if (v) { ctx.font = '700 ' + px + 'px ' + RO_SANS; w = Math.max(w, ctx.measureText(v[1]).width); } w = w / 2 + 8;
    if (!free(x - w - 2, y - h - 2, x + w + 2, y + h + 2)) continue; n++;
    const c = v && roShade(v), hot = i === RO.sel; ctx.beginPath(); ctx.roundRect(x - w, y - h, w * 2, h * 2, v ? 10 : 9); ctx.fillStyle = c ? c.css : '#0f1824'; ctx.fill(); ctx.lineWidth = i === me || hot ? 2.4 : 1.2; ctx.strokeStyle = i === me ? '#4fd1e8' : hot ? '#ffffff' : c ? 'rgba(0,0,0,.4)' : '#34485c'; ctx.stroke();
    ctx.fillStyle = c ? c.ink : '#b9cadb'; ctx.font = '600 ' + px + 'px ' + RO_SANS; ctx.fillText(sName[i], x, v ? y - 6.5 : y + 0.5); if (v) { ctx.font = '700 ' + px + 'px ' + RO_SANS; ctx.fillText(v[1], x, y + 7.5); }
    if (marks.has(i)) roMark(ctx, marks.get(i), x + w - 1, y - h + 1, 9); if (camps.has(i)) roBombMark(ctx, x - w + 1, y - h + 1, 9);
    if (hole.has(i)) { const o = hole.get(i), t = HUBS[o.hub][0] + ', ' + holeLeft(o.end); ctx.font = '600 11px ' + RO_SANS; const q = ctx.measureText(t).width / 2 + 6; if (free(x - q, y + h + 2, x + q, y + h + 17)) { ctx.fillStyle = 'rgba(9,10,20,.92)'; ctx.beginPath(); ctx.roundRect(x - q, y + h + 2, q * 2, 15, 7); ctx.fill(); ctx.fillStyle = HUBS[o.hub][1]; ctx.fillText(t, x, y + h + 10); } }
    roHits.push([x - w, y - h, x + w, y + h, i]);
  }
}
function roFx() { /* the layer on top: the system under the mouse, your other characters */
  const near = M.scale >= RO_PLATE, box = (i, col) => { const h = near && roHits.find((q) => q[4] === i); fxc.strokeStyle = col; fxc.lineWidth = 2; fxc.beginPath(); if (h) fxc.roundRect(h[0] - 2, h[1] - 2, h[2] - h[0] + 4, h[3] - h[1] + 4, 11); else fxc.arc(toScreenX(curX[i]), toScreenY(curY[i]), 8, 0, 6.2832); fxc.stroke(); };
  RO.anim = false; if (!REDUCED) { /* 0.17.117: what goes on right now pulses: a battle in the view Battles, a smartbomber on a gate in every view */
    const now = performance.now(), pulse = (i, col) => { const x = toScreenX(curX[i]), y = toScreenY(curY[i]); if (!onScreen(x, y)) return; RO.anim = true; const h = near && roHits.find((q) => q[4] === i); for (const o of [0, 0.5]) { const a = (now / 2000 + o) % 1; fxc.globalAlpha = (1 - a) * 0.9; fxc.strokeStyle = col; fxc.lineWidth = 2.4; fxc.beginPath(); if (h) { const g = 2 + a * 18; fxc.roundRect(h[0] - g, h[1] - g, h[2] - h[0] + g * 2, h[3] - h[1] + g * 2, 10 + g); } else fxc.arc(x, y, 7 + a * 24, 0, 6.2832); fxc.stroke(); } fxc.globalAlpha = 1; };
    if (RO.cfg.v === 'war') for (const i of new Set(RO.wars.filter((w) => w.on).map((w) => w.i))) pulse(i, '#ffffff'); for (const i of new Set(RB.l.filter((c) => roMins(c.b) < 20).map((c) => c.i))) pulse(i, '#ff8a1f');
  }
  if (RO.sel >= 0) box(RO.sel, '#ffffff'); if (M.hover >= 0) box(M.hover, 'rgba(120,225,255,.95)');
  const main = LG.loc.sys, by = new Map(); for (const c of roChars()) if (c.sys >= 0 && c.id !== LG.id) by.set(c.sys, [...(by.get(c.sys) || []), c]);
  fxc.textAlign = 'center'; fxc.textBaseline = 'middle';
  for (const [i, l] of by) l.forEach((c, k) => { const x = toScreenX(curX[i]) + (k - (l.length - 1) / 2) * 21 + (i === main ? 32 : 0), y = toScreenY(curY[i]) - (near ? 29 : 16); fxc.beginPath(); fxc.arc(x, y, 9.5, 0, 6.2832); fxc.fillStyle = '#0d2733'; fxc.fill(); fxc.strokeStyle = c.id === RO.who ? '#ffffff' : '#4fd1e8'; fxc.lineWidth = 1.7; fxc.stroke(); fxc.fillStyle = '#ffffff'; fxc.font = '700 11px ' + RO_SANS; fxc.fillText(c.name[0].toUpperCase(), x, y + 0.5); });
}
function roAt(x, y) { for (let n = roHits.length - 1; n >= 0; n--) { const h = roHits[n]; if (x > h[0] && x < h[2] && y > h[1] && y < h[3]) return h[4]; } return -1; }

/* ---------- the part of the map that nothing covers ---------- */
function roRoom() {
  const sr = stage.getBoundingClientRect(), { padL, padB } = viewPads(), a = $('roSide'), w = a.hidden ? null : a.getBoundingClientRect();
  if (innerWidth <= 700) return { l: 10, r: M.W - 10, t: 160, b: Math.max(240, (w && w.height ? w.top - sr.top : M.H - padB) - 8) };
  return { l: Math.max(20, padL), r: w && w.width ? w.left - sr.left - 14 : M.W - 16, t: 122, b: M.H - 50 };
}
const roCam = (x, y, scale) => { const f = roRoom(); return { cx: x - ((f.l + f.r) / 2 - M.W / 2) / scale, cy: y + ((f.t + f.b) / 2 - M.H / 2) / scale, scale }; };
function roFocus(i, scale) { finishAnims(); M.fitted = false; animateTo(roCam(curX[i], curY[i], clamp(scale || Math.max(M.scale, innerWidth <= 700 ? 46 : 60), M.minScale, 160)), 600); }
function roFitCam() { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < N; i++) { a = Math.min(a, curX[i]); b = Math.max(b, curX[i]); c = Math.min(c, curY[i]); d = Math.max(d, curY[i]); } const f = roRoom(); return roCam((a + b) / 2, (c + d) / 2, Math.max(0.5, Math.min((f.r - f.l) / (b - a), (f.b - f.t) / (d - c)) * 0.97)); }
function roGoMe(scale) { const i = roWhere(); if (i < 0) return false; roFocus(i, scale); return true; }
