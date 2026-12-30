/* offers: WH, WH_COL, WH_MARGIN, whHere, whName, whMatches, whExact, whCfg, whShow, whFree, whAt, whFit, whInView, whFocus, whDraw, whFx, whHover, whTap, whEnter, whLeave, whForget, bindWh */
/* wh: the map of wormhole space (0.17.112): all 2,604 systems at their real places, seen from above. It has no gates, so it is dots. It takes the place of New Eden on the
   same canvas while WH.on; the camera (M) is shared. What a system is and where its statics lead comes with the page (data/jspace.json); nothing here asks a server. */
const WJ = JSON.parse($('nbo-jspace').textContent), WH_MARGIN = 60;
const WH_COL = { C1: '#8fd8ff', C2: '#5b9dff', C3: '#4fdc8c', C4: '#eadb5f', C5: '#ff9a4d', C6: '#ff5f5f', Thera: '#ffffff', C13: '#c2a58a', Drifter: '#2fd6c3' };
const WH_CLASS = { A: 'C1', B: 'C2', C: 'C3', D: 'C4', E: 'C5', F: 'C6', G: 'Thera', H: 'C13', K: 'Drifter' }; /* the first letter of the region's name says it */
const WH = { on: false, data: WJ, sys: [], byId: new Map(), names: new Map(), regs: [], box: null, hover: 0, sel: 0, back: null, cam: null, byItself: false, trail: [], f: { cls: new Set(), fx: '', to: '' }, cfg: { auto: true, style: 'pulse', near: 10 } };
for (const [d, n, r, e, s, x, y, u] of WJ.systems) {
  const reg = WJ.regions[r], o = { id: 31000000 + d, n: /^\d{6}$/.test(n) ? 'J' + n : n, reg, cls: WH_CLASS[reg[0]], fx: e < 0 ? '' : WJ.effects[e], st: WJ.statics[s].map((k) => WJ.holes[k]), x, y, unsure: !!u };
  WH.sys.push(o); WH.byId.set(o.id, o); WH.names.set(o.n.toLowerCase(), o);
}
{ const g = new Map(); let a = 1e9, b = -1e9, c = 1e9, d = -1e9;
  for (const p of WH.sys) { a = Math.min(a, p.x); b = Math.max(b, p.x); c = Math.min(c, p.y); d = Math.max(d, p.y); const q = g.get(p.reg) || { n: p.reg, cls: p.cls, k: 0, x: 0, top: -1e9 }; q.k++; q.x += p.x; q.top = Math.max(q.top, p.y); g.set(p.reg, q); }
  WH.box = { minx: a, maxx: b, miny: c, maxy: d }; WH.regs = [...g.values()].map((q) => ({ ...q, x: q.x / q.k })).sort((p, q) => q.k - p.k); }

const whHere = () => (LG.state === 'in' && LG.loc.kind === 'wh' && WH.byId.get(LG.loc.id)) || null;
const whName = (id) => { const j = WH.byId.get(id), i = idById.get(id); return j ? j.n : i !== undefined ? sName[i] : ''; };
const whExact = (t) => WH.names.get(t.trim().toLowerCase()) || null;
function whMatches(text, max) { /* "J111613", "j1116" or just "1116" */
  const q = text.trim().toLowerCase(), out = []; if (!q) return out;
  for (const p of WH.sys) { const n = p.n.toLowerCase(); if (n.startsWith(q) || (/^\d{2,6}$/.test(q) && n.startsWith('j' + q))) { out.push(p); if (out.length >= max) break; } }
  return out;
}
function whCfg(o) { Object.assign(WH.cfg, o); store.set('nbo.wh', JSON.stringify(WH.cfg)); }

/* ---------- from one map to the other ---------- */
function whShow(on, then) {
  if (on && RO.on) roShow(false);
  if (WH.on !== on) {
    finishAnims(); hideTip(); closeCtx(); clearMarker(); M.hover = -1; WH.hover = 0;
    if (on) { WH.back = { open: !rpEl.body.hidden, cx: M.cx, cy: M.cy, scale: M.scale, fitted: M.fitted }; WH.on = true; setPanelOpen(false); } /* Range and Route say nothing about wormhole space: they wait, folded */
    else { WH.on = WH.byItself = false; WH.sel = 0; WH.cam = null; if (WH.back.open && innerWidth > 700) setPanelOpen(true); }
    $('wrap').classList.toggle('whmap', on); updateMinScale();
    if (on || WH.back.fitted) fitView(false); else { M.cx = WH.back.cx; M.cy = WH.back.cy; M.scale = WH.back.scale; M.fitted = false; }
    if (!REDUCED && cMain.animate) for (const c of [cMain, cFx]) c.animate([{ opacity: 0 }, { opacity: 1 }], 320);
    updateModeUi(); renderWh(); invalidate();
  }
  if (then) then();
}
function whFree() { /* the part of the map that no window covers */
  const sr = stage.getBoundingClientRect(), w = $('win-wh'), wr = w.hidden ? null : w.getBoundingClientRect(), { padL, padB } = viewPads();
  if (innerWidth <= 700) { const b = Math.min(M.H - padB, rpEl.panel.getBoundingClientRect().top - sr.top) - 8, t = wr ? wr.bottom - sr.top + 8 : $('whBack').hidden ? 118 : 172; return { l: 14, r: M.W - 14, t: Math.max(0, Math.min(t, b - 110)), b }; }
  return { l: Math.max(20, padL), r: wr ? wr.left - sr.left - 16 : M.W - 20, t: 88, b: M.H - 56 };
}
function whAt(x, y, scale) { const f = whFree(); return { cx: x - ((f.l + f.r) / 2 - M.W / 2) / scale, cy: y + ((f.t + f.b) / 2 - M.H / 2) / scale, scale }; }
function whFit() { const b = WH.box, f = whFree(); return whAt((b.minx + b.maxx) / 2, (b.miny + b.maxy) / 2, Math.max(1, Math.min((f.r - f.l) / ((b.maxx - b.minx) * 1.04), (f.b - f.t) / ((b.maxy - b.miny) * 1.1)))); }
const whInView = (id) => { const p = WH.byId.get(id), f = whFree(), x = toScreenX(p.x), y = toScreenY(p.y); return x > f.l && x < f.r && y > f.t + 20 && y < f.b; };
function whFocus(id, scale) { const p = WH.byId.get(id); if (!p) return; finishAnims(); M.fitted = false; const s = clamp(scale || Math.max(M.scale, 46), M.minScale, 120); animateTo(whAt(p.x, p.y + (p === whHere() ? 28 / s : 0), s), 650); } /* 28: room for your portrait, which stands above the dot */

/* ---------- where you are ---------- */
const whKeep = () => store.set('nbo.whtrail', JSON.stringify({ me: LG.id, l: WH.trail }));
function whTrail() { const t = readJson('nbo.whtrail'); WH.trail = t && t.me === LG.id && Array.isArray(t.l) ? t.l.filter((id) => whName(id)).slice(-30) : []; }
function whEnter(id, from, first) { /* EVE says you are in a wormhole system. from: the known-space system you came from, 0 = not known */
  if (first || !WH.trail.length) whTrail();
  const last = WH.trail[WH.trail.length - 1];
  if (last !== id) { if (from && last !== from) WH.trail = [from]; else if (!from && !WH.byId.has(last)) WH.trail = []; WH.trail = WH.trail.concat(id).slice(-30); whKeep(); }
  if (!first) flash('You are now in ' + whName(id)); mePulses.push(performance.now());
  if (WH.cfg.auto) { const roam = RO.on; whOpen(id); WH.byItself = true; WH.roam = roam || WH.roam; } else renderWh(); /* 0.17.114: out of the hole again, the ROAM view comes back */
}
function whLeave(id) { /* back in known space */
  if (WH.byId.has(WH.trail[WH.trail.length - 1])) { WH.trail = WH.trail.concat(id).slice(-30); whKeep(); }
  if (WH.on && WH.cfg.auto) { /* the view you had, moved to where you came out if that is not on it */
    whShow(false); const i = idById.get(id), f = whFree(), x = i === undefined ? 0 : toScreenX(curX[i]), y = i === undefined ? 0 : toScreenY(curY[i]);
    if (i !== undefined && !(x > f.l && x < f.r && y > f.t && y < f.b)) { finishAnims(); M.fitted = false; animateTo(whAt(curX[i], curY[i], Math.max(M.scale, 24)), 650); }
  }
  renderWh(); if (WH.roam) { WH.roam = false; roShow(true); } flash('You are now in ' + whName(id));
}
function whForget() { WH.roam = false; WH.trail = []; WH.sel = 0; WH.cam = null; }

/* ---------- drawing ---------- */
const whOnly = () => WH.f.cls.size || WH.f.fx || WH.f.to;
const whFits = (p) => (!WH.f.cls.size || WH.f.cls.has(p.cls)) && (!WH.f.fx || (WH.f.fx === '-' ? !p.fx : p.fx === WH.f.fx)) && (!WH.f.to || p.st.some((h) => h[1] === WH.f.to));
function whDots(list, col, r) {
  ctx.fillStyle = col; ctx.beginPath();
  for (const p of list) { const x = toScreenX(p.x), y = toScreenY(p.y); if (x < -9 || y < -9 || x > M.W + 9 || y > M.H + 9) continue; if (r < 1.8) ctx.rect(x - r, y - r, r * 2, r * 2); else { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 6.2832); } }
  ctx.fill();
}
const whR = () => Math.min(7, 1.5 + M.scale * 0.05);
function whDraw() {
  const s = M.scale, r = whR(), f = whOnly(), on = f ? WH.sys.filter(whFits) : WH.sys, big = f && on.length < 400 ? 1.8 : 0, taken = [];
  const room = (a, b, c, d) => { for (const o of taken) if (a < o[2] && c > o[0] && b < o[3] && d > o[1]) return false; taken.push([a, b, c, d]); return true; };
  if (f) whDots(WH.sys.filter((p) => !whFits(p)), '#33404d', r);
  for (const c in WH_COL) whDots(on.filter((p) => p.cls === c), WH_COL[c], (c === 'Thera' || c === 'Drifter' ? r + 2 : r) + big);
  const way = WH.trail.map((id) => WH.byId.get(id)).filter(Boolean);
  if (way.length > 1) { ctx.setLineDash([6, 5]); ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(79,209,232,.8)'; ctx.beginPath(); way.forEach((p, k) => ctx[k ? 'lineTo' : 'moveTo'](toScreenX(p.x), toScreenY(p.y))); ctx.stroke(); ctx.setLineDash([]); }
  ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(5,8,13,.85)'; ctx.textBaseline = 'middle';
  const say = (t, x, y, col) => { ctx.strokeText(t, x, y); ctx.fillStyle = col; ctx.fillText(t, x, y); }, SMALL = FONT.replace('11px', '10.5px');
  if (LY.regions && s < 34) { /* the class says more than the region's number */
    ctx.globalAlpha = s <= 14 ? 1 : 1 - (s - 14) / 20; ctx.textAlign = 'center';
    for (const q of WH.regs) {
      if (q.cls === 'Thera' && LY.holes && hoLine(31000005)) continue; /* its beacon says the name */
      const nm = q.cls === 'Thera' ? 'THERA' : q.cls === 'Drifter' ? 'DRIFTERS' : q.cls, x = toScreenX(q.x), y = toScreenY(q.top) - 13; ctx.font = (M.W < 500 ? 13 : 15) + 'px "NBO Nord",Bahnschrift,"Segoe UI",system-ui,sans-serif';
      const w = ctx.measureText(nm).width / 2 + 4; if (x - w < 2 || x + w > M.W - 2 || y < 8 || !room(x - w, y - 8, x + w, y + 8)) continue;
      say(nm, x, y, WH_COL[q.cls]); if (s > 9 && q.cls.length < 4) { ctx.font = FONT; say(q.n, x, y - 14, 'rgba(160,190,215,.8)'); }
    }
    ctx.globalAlpha = 1;
  }
  if (LY.labels && s >= LABEL_MIN - 2) { /* names, and closer in where the statics lead */
    const me = whHere(), first = [WH.byId.get(WH.sel), me].filter(Boolean), done = new Set(); let n = 0; ctx.textAlign = 'left';
    for (const p of first.concat(on, f ? WH.sys : [])) {
      const x = toScreenX(p.x) + r + (p === me ? 18 : 6), y = toScreenY(p.y); if (n > 900 || done.has(p) || x < -90 || x > M.W || y < -10 || y > M.H + 10) continue; done.add(p);
      const dim = f && !whFits(p), two = s >= 44 && !dim, to = two ? p.st.map((h) => holeTo(h[1])) : [], h = two ? 14 : 7;
      ctx.font = SMALL; const w2 = two ? ctx.measureText(to.map((t) => '→ ' + t[0]).join('  ')).width : 0; ctx.font = FONT; const w = Math.max(w2, ctx.measureText(p.n).width);
      if (!room(x - 2, y - h, x + w + 2, y + h)) continue; n++;
      say(p.n, x, two ? y - 6 : y, dim ? 'rgba(160,176,192,.4)' : 'rgba(214,226,238,.94)');
      if (two) { let q = x; ctx.font = SMALL; for (const t of to) { const l = '→ ' + t[0] + '  '; say(l, q, y + 7, t[1]); q += ctx.measureText(l).width; } }
    }
  }
}
function whFx() { /* rings on top; beacons and your portrait are drawn after it, as on the other map */
  const r = whR(), at = (id) => { const p = WH.byId.get(id); return p && [toScreenX(p.x), toScreenY(p.y)]; }, h = at(WH.hover), s = at(WH.sel);
  if (h && WH.hover !== WH.sel) ring(h[0], h[1], r + 4, 'rgba(120,225,255,0.95)', 1.5);
  if (s && whHere() !== WH.byId.get(WH.sel)) ring(s[0], s[1], r + 5, 'rgba(255,180,84,0.95)', 2);
}

/* ---------- mouse and finger ---------- */
function whNear(p, rad) { let b = null, bd = rad * rad; for (const q of WH.sys) { const dx = toScreenX(q.x) - p.x, dy = toScreenY(q.y) - p.y, d = dx * dx + dy * dy; if (d < bd) { bd = d; b = q; } } return b; }
function whHover(p, rad) {
  const q = p && whNear(p, rad), id = q ? q.id : 0; if (id !== WH.hover) { WH.hover = id; stage.classList.toggle('over', !!id); invalidateFx(); }
  if (!q) { hideTip(); return; }
  showTipText(q.n, q.cls === q.n ? q.reg : q.cls + (q.fx ? ' · ' + q.fx : ' · no effect'), ['Always leads to ' + q.st.map((h) => holeTo(h[1])[0]).join(' and '), hoLine(id)].filter(Boolean).join(' · '), p.x, p.y);
}
function whTap(p, rad) { const q = whNear(p, rad); hideTip(); if (q) whPick(q.id, true); else if (WH.sel) { WH.sel = 0; renderWh(); invalidate(); } }

function bindWh() {
  const c = readJson('nbo.wh'); if (c) { if (typeof c.auto === 'boolean') WH.cfg.auto = c.auto; if (['pulse', 'ring', 'dot'].includes(c.style)) WH.cfg.style = c.style; if ([5, 10, 15, 20].includes(c.near)) WH.cfg.near = c.near; }
  bindHoles(); bindWhWin();
}
