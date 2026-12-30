/* offers: HO, HUBS, hoLed, hoFit, holeTo, holeSize, holeLeft, hoAt, hoLine, hoRows, hoAway, hoNear, hoAnim, hoHit, hoStart, hoStop, drawHoles, holeTrips, holePlan, bindHoles */
/* holes: open Thera and Turnur holes, live (0.17.112). EVE-Scout's scouts find them; our server reads their list and passes it on (worker/holes.js). A system with one gets a
   beacon on both maps. Also here: what a hole takes, and how to close it. */
const HUBS = { 31000005: ['Thera', '#ffffff'], 30002086: ['Turnur', '#ff5fb4'] }; /* 0.17.113: no purple, that is the trouble makers' colour */
const HO_TYPE = new Map(WH.data.holes.map((h) => [h[0], h])), HO_SIZE = { s: 5, m: 62, l: 375, x: 1000, c: 2000 };
const HO_TO = { hs: ['High-sec', '#38dcf5'], ls: ['Low-sec', '#f39a3d'], ns: ['Null-sec', '#ff5252'], thera: ['Thera', '#ffffff'] };
const holeTo = (d) => HO_TO[d] || [d.toUpperCase(), WH_COL[d.toUpperCase()] || '#fff'];
const holeSize = (h) => (h[2] >= 1310 ? 'capitals' : h[2] >= 960 ? 'freighters and smaller' : h[2] >= 160 ? 'battleships and smaller' : h[2] >= 20 ? 'battlecruisers and smaller' : 'frigates and destroyers');
const holeLeft = (end) => { const m = Math.max(0, Math.round((end - Date.now()) / 60000)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m < 300 && m % 60 ? ' ' + (m % 60) + ' min' : ''); };

/* ---------- the list ---------- */
const HO = { l: [], at: 0, tried: 0, err: '', t: 0, busy: false, from: -1, hops: null, anim: false, spots: [], everyMs: 180000 };
const hoWanted = () => LG.state === 'in' && !!CONFIG.intelUrl && (LY.holes || UI.open.has('wh') || roNeed());
function hoRead(j) {
  if (!j || !Array.isArray(j.holes) || !Number.isFinite(j.at)) throw new Error('no list');
  HO.at = j.at; HO.err = j.at ? '' : 'The list could not be read yet.';
  HO.l = j.holes.filter((h) => Array.isArray(h) && HUBS[h[0]] && whName(+h[3]) && +h[5] > 0).map(([hub, t, hs, id, sig, end, size]) => ({ hub, hs: String(hs || ''), id, sig: String(sig || ''), end, h: HO_TYPE.get(t) || ['?', '', HO_SIZE[size] || 0, 0, 0, 0] }));
}
async function hoLoad() {
  HO.busy = true; HO.tried = Date.now(); const me = LG.id;
  try {
    const r = await fetch(CONFIG.intelUrl.replace(/\/$/, '') + '/api/v1/holes', { headers: await intelHead(), cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json(); if (LG.id === me) hoRead(j);
  } catch (_) { HO.err = 'Our server could not be reached.'; }
  HO.busy = false; hoSweep();
}
function hoSweep() { const n = HO.l.length; HO.l = HO.l.filter((o) => o.end > Date.now()); if (n !== HO.l.length || UI.open.has('wh')) renderWh(true); if (RO.on) { roWalk(); roAll(); invalidate(); } invalidateFx(); }
function hoStart() { /* once a minute: closed ones go; the list is asked for again when it is time */
  clearTimeout(HO.t); if (!hoWanted()) return;
  HO.t = setTimeout(hoStart, 60000); if (document.hidden) return;
  if (!HO.busy && Date.now() - HO.tried >= (HO.err ? 60000 : HO.everyMs) - 2000) hoLoad(); else hoSweep();
}
function hoStop() { clearTimeout(HO.t); HO.l = []; HO.at = HO.tried = 0; HO.err = ''; whForget(); if (WH.on) whShow(false); else renderWh(); }
const hoAt = (id) => (HUBS[id] ? HO.l.filter((o) => o.hub === +id) : HO.l.filter((o) => o.id === id));

/* ---------- how far: gate jumps from you, or from your origin while EVE has not said where you are ---------- */
const hoFrom = () => (whHere() ? -1 : hereSys() >= 0 ? hereSys() : RG.origin);
function hoAway(id) {
  const me = whHere(); if (me && me.id === id) return 0;
  const f = hoFrom(), i = idById.get(id); if (f < 0 || i === undefined) return -1;
  if (HO.from !== f) { HO.from = f; HO.hops = gateHops(f); } return HO.hops[i];
}
const hoNear = (id) => { const a = hoAway(id); return a >= 0 && a <= WH.cfg.near; };
const hoLine = (id) => { const l = hoAt(id); return !l.length ? '' : HUBS[id] ? l.length + ' holes open now' : 'Open to ' + HUBS[l[0].hub][0] + ', ' + holeLeft(l[0].end) + ' left'; };
function hoRows(i, kv) { const id = DATA.systems[i][0]; for (const o of HUBS[id] ? [] : hoAt(id)) kv('Hole to ' + HUBS[o.hub][0], holeLeft(o.end) + ' left'); if (HUBS[id] && hoAt(id).length) kv('Open holes', String(hoAt(id).length)); }

/* ---------- Thera or Turnur by itself (0.17.113): the rest of the map steps back, and a line runs from it to every way out ---------- */
const THERA = 31000005;
function hoLed() { const l = WH.on || !WH.sel ? [] : hoAt(WH.sel); return !l.length ? 0 : HUBS[WH.sel] ? +WH.sel : l[0].hub; } /* whose ways out New Eden shows now, 0 = none */
const SPOT = { t: -1, x: 0, y: 0 };
function hoSpot() { /* Thera is not in New Eden: it gets an empty place near the middle, where it hides no system */
  if (SPOT.t === M.t || (M.t > 0 && M.t < 1 && SPOT.t >= 0)) return SPOT;
  let a = 1e9, b = -1e9, c = 1e9, d = -1e9, best = -1e9; const n = curX.length; for (let i = 0; i < n; i++) { a = Math.min(a, curX[i]); b = Math.max(b, curX[i]); c = Math.min(c, curY[i]); d = Math.max(d, curY[i]); }
  const mx = (a + b) / 2, my = (c + d) / 2, w = Math.max(b - a, d - c), want = (w * 0.035) ** 2;
  for (let p = -12; p <= 12; p++) for (let q = -12; q <= 12; q++) { const x = mx + p * w * 0.025, y = my + q * w * 0.025; let e = 1e9; for (let i = 0; i < n && e > 0; i++) { const k = (curX[i] - x) ** 2 + (curY[i] - y) ** 2; if (k < e) e = k; } const v = Math.min(e, want) / want - Math.hypot(p, q) * 0.03; if (v > best) { best = v; SPOT.x = x; SPOT.y = y; } }
  SPOT.t = M.t; return SPOT;
}
function hoFit(hub) { /* it and all its ways out, in the part of the map that no window covers */
  const at = (id) => { const i = idById.get(id); return i === undefined ? null : [curX[i], curY[i]]; }, l = hoAt(hub).map((o) => at(o.id)).filter(Boolean), me = hoFrom(), mid = hub === THERA ? (l.length ? [hoSpot().x, hoSpot().y] : null) : at(hub);
  if (mid) l.push(mid); if (!l.length) return; if (me >= 0) l.push([curX[me], curY[me]]);
  const xs = l.map((p) => p[0]), ys = l.map((p) => p[1]), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys), f = whFree(); finishAnims(); M.fitted = false;
  animateTo(whAt((a + b) / 2, (c + d) / 2, clamp(Math.min((f.r - f.l) / ((b - a) * 1.16 + 1e-6), (f.b - f.t) / ((d - c) * 1.16 + 1e-6)), M.minScale * 0.75, 30)), 650);
}

/* ---------- beacons: near you (Pulse, Ring or Dot, your choice) with where it leads; farther off a small mark ---------- */
const hoAnim = () => HO.anim && !REDUCED;
function drawHoles(now) {
  HO.anim = false; HO.spots = []; if (!HO.l.length || (!LY.holes && !hoLed())) return;
  const place = (id) => { const j = WH.byId.get(id), i = idById.get(id); return WH.on ? (j ? [toScreenX(j.x), toScreenY(j.y)] : null) : i !== undefined ? [toScreenX(curX[i]), toScreenY(curY[i])] : id === THERA && hoLed() === THERA ? [toScreenX(hoSpot().x), toScreenY(hoSpot().y)] : null; };
  const sel = hoAt(WH.sel).length && place(WH.sel) ? WH.sel : 0, lead = new Set(), style = WH.cfg.style, me = whHere() ? whHere().id : hereSys() >= 0 ? DATA.systems[hereSys()][0] : 0, led = hoLed();
  if (sel) {
    if (!WH.on) { fxc.fillStyle = 'rgba(5,8,13,.58)'; fxc.fillRect(0, 0, M.W, M.H); }
    const hubs = HUBS[sel] ? [+sel] : [...new Set(hoAt(sel).map((o) => o.hub))], ways = [];
    for (const h of hubs) { const q = place(h); if (!q) continue; lead.add(h); for (const e of hoAt(h)) { const z = place(e.id); if (z) { lead.add(e.id); ways.push([q, z, HUBS[h][1], e.id === sel]); } } }
    fxc.lineDashOffset = REDUCED || style !== 'pulse' ? 0 : -(now / 45) % 12;
    for (const wide of [true, false]) for (const [[x, y], [a, b], c, mine] of ways) { /* a dark edge first: the lines stay clear over everything */
      fxc.beginPath(); fxc.moveTo(x, y); fxc.quadraticCurveTo((x + a) / 2 - (b - y) * 0.1, (y + b) / 2 + (a - x) * 0.1, a, b);
      if (wide) { fxc.lineWidth = mine ? 7 : 4.5; fxc.strokeStyle = 'rgba(5,8,13,.75)'; } else { fxc.lineWidth = mine ? 3.4 : 1.8; fxc.strokeStyle = c + (mine || HUBS[sel] ? 'e6' : '80'); if (!mine) fxc.setLineDash([7, 5]); }
      fxc.stroke(); fxc.setLineDash([]);
    }
  }
  const rank = (id) => (id === sel ? 0 : HUBS[id] ? (led && id !== led ? 4 : 1) : hoNear(id) ? 2 : lead.has(id) ? 3 : 4), ids = [...new Set(HO.l.map((o) => o.id).concat(HO.l.map((o) => o.hub)))].map((id) => [id, place(id), rank(id)]).filter((e) => e[1] && (!led || e[2] < 2 || lead.has(e[0]))).sort((a, b) => a[2] - b[2]);
  const box = [], names = [], end = led ? whFree().r + 12 : M.W - 3, put = (a, b, c, d) => { for (const q of box) if (a < q[2] && c > q[0] && b < q[3] && d > q[1]) return false; box.push([a, b, c, d]); return true; };
  for (const [id, [x, y], k] of ids) if (k < 4) box.push([x - 9, y - 9, x + 9, y + 9]);
  { const q = me && place(me); if (q) box.push([q[0] - 20, q[1] - 66, q[0] + 20, q[1] + 10]); }
  fxc.lineJoin = 'round'; fxc.textBaseline = 'middle'; fxc.textAlign = 'left';
  for (const [id, [x, y], k] of ids) {
    if (x < -40 || y < -40 || x > M.W + 40 || y > M.H + 40) continue;
    const l = hoAt(id), hub = HUBS[id] ? id : l[0].hub, c = HUBS[hub][1], near = hoNear(id) || (WH.on && !hoWhere()), big = k < 4 || near; HO.spots.push([x, y, id]);
    if (style === 'dot') { fxc.beginPath(); fxc.arc(x, y, big ? 5 : 3.5, 0, 6.2832); fxc.fillStyle = c; fxc.fill(); fxc.lineWidth = 2; fxc.strokeStyle = 'rgba(5,8,13,.9)'; fxc.stroke(); if (id === sel) ring(x, y, 10, c, 2); }
    else {
      if (near && style === 'pulse' && !REDUCED) { HO.anim = true; for (const h of [0, 0.5]) { const a = (now / 2400 + h) % 1; fxc.globalAlpha = (1 - a) * 0.85; ring(x, y, 7 + a * 24, c, 2); } fxc.globalAlpha = 1; } else if (near) { fxc.globalAlpha = 0.5; ring(x, y, 15, c, 1.6); fxc.globalAlpha = 1; }
      fxc.beginPath(); fxc.arc(x, y, big ? 8 : 5, 0, 6.2832); fxc.fillStyle = 'rgba(5,8,13,.8)'; fxc.fill(); fxc.lineWidth = big ? 2.2 : 1.6; fxc.strokeStyle = c; fxc.stroke(); fxc.beginPath(); fxc.arc(x, y, big ? 4 : 2, 0.6, 5.2); fxc.stroke();
    }
    if (M.scale < 24 && (!big || (style === 'dot' && k > 0 && !lead.has(id)))) continue;
    const a = hoAway(id), i = idById.get(id), t1 = whName(id) + (HUBS[id] || led ? '' : ' → ' + HUBS[hub][0]), t2 = led && !HUBS[id] ? REGIONS[sReg[i]] + ' · ' + holeLeft(l[0].end) + (a > 0 && hoNear(id) ? ' · ' + jumpsWord(a) : '') : HUBS[id] ? l.length + (l.length === 1 ? ' hole open' : ' holes open') : holeLeft(l[0].end) + ' left' + (a > 0 && hoNear(id) ? ' · ' + jumpsWord(a) : '');
    fxc.font = '600 ' + FONT.replace('11px', '12px'); const w = Math.max(fxc.measureText(t1).width, fxc.measureText(t2).width) + 12;
    const spot = [[x + 13, y], [x - 13 - w, y], [x - w / 2, y - 31], [x - w / 2, y + 31], [x + 11, y - 28], [x + 11, y + 28], [x - 11 - w, y - 28], [x - 11 - w, y + 28]].find(([p, q]) => p > 3 && p + w < end && put(p, q - 17, p + w, q + 17));
    if (spot) names.push([spot[0], spot[1], w, c, t1, t2]);
  }
  if (sel && lead.size && style === 'pulse' && !REDUCED) HO.anim = true;
  for (const [x, y, w, c, t1, t2] of names) {
    fxc.beginPath(); if (fxc.roundRect) fxc.roundRect(x, y - 17, w, 34, 7); else fxc.rect(x, y - 17, w, 34); fxc.fillStyle = 'rgba(8,13,21,.88)'; fxc.fill(); fxc.lineWidth = 1; fxc.strokeStyle = c + '88'; fxc.stroke();
    fxc.font = '600 ' + FONT.replace('11px', '12px'); fxc.fillStyle = c; fxc.fillText(t1, x + 6, y - 7); fxc.font = FONT; fxc.fillStyle = 'rgba(214,226,238,.9)'; fxc.fillText(t2, x + 6, y + 8);
  }
}
const hoWhere = () => whHere(); /* in wormhole space no jumps can be counted: seen from known space every hole there counts as near, seen from a hole only your own system's */
function hoHit(p, rad) { /* New Eden: the beacon under the finger, -1 = none */
  if (WH.on || !LY.holes || RG.pick || TG.pick) return -1; let b = -1, bd = Math.min(rad, 14) ** 2;
  for (const [x, y, id] of HO.spots) { const d = (x - p.x) ** 2 + (y - p.y) ** 2, i = idById.get(id); if (d < bd && i !== undefined) { bd = d; b = i; } } return b;
}

/* ---------- closing a hole ----------
   What a hole takes in all differs by up to 10% from its number. Every way out must stay under the least it can be, so that it never shuts behind you; the last way back
   must reach the most it can be. from: mass already through; lo, hi: the least and the most it takes; c, hot: your ship with its prop off and on, in million kg. */
const HO_MAX = 60;
function holeTrips(from, lo, hi, c, hot) { /* { hh: trips out hot and back hot, cold: trips out cold and back hot, sum, left: what may be left after them } or null: one trip is already too much */
  let best = null;
  for (let n = 1; n <= HO_MAX; n++) for (let cold = n; cold >= 0; cold--) {
    const s = from + cold * (c + hot) + (n - cold) * 2 * hot; if (s - hot >= lo) continue; /* the last way out is the one with the most through before it */
    if (s >= hi) return { hh: n - cold, cold, sum: s, left: 0 };
    if (!best || s > best.sum) best = { hh: n - cold, cold, sum: s, left: hi - s };
  }
  return best;
}
const hoMt = (n) => Math.round(n).toLocaleString('en') + 'm';
const hoSay = (b) => [b.hh && b.hh + ' × out hot, back hot', b.cold && b.cold + ' × out cold, back hot'].filter(Boolean).join(', then ');
function holePlan(h, stage, c, hot) { /* { need, steps, trips, most } or { bad } */
  const jump = h[2], all = h[3], out = [];
  if (!(c > 0) || !(hot >= c)) return { bad: 'Fill in both weights. "Prop on" is the heavier one.' };
  if (stage !== 'crit' && hot > jump) return { bad: 'Too heavy: this hole takes ' + hoMt(jump) + ' in one jump. Lower the "prop on" weight.' };
  const lo = all * 0.9, hi = all * 1.1; let one = null;
  if (stage === 'fresh') { /* go to about half, look, and then you know in which half of the 20% it is */
    for (let n = 1; n <= HO_MAX; n++) for (let cold = n; cold >= 0; cold--) { const s = cold * (c + hot) + (n - cold) * 2 * hot; if (s < lo && (!one || Math.abs(s - all / 2) < Math.abs(one.sum - all / 2) - 0.01)) one = { hh: n - cold, cold, sum: s }; }
    if (one) {
      const A = holeTrips(one.sum, lo, Math.min(2 * one.sum, hi), c, hot), B = holeTrips(one.sum, Math.max(lo, 2 * one.sum), hi, c, hot);
      const leg = (b) => (!b ? 'use the plan for Under half.' : hoSay(b) + '.' + (b.left > 0.5 ? ' Still open? At most ' + hoMt(b.left) + ' is left: go on with ' + (b.left > all * 0.1 ? 'Under half' : 'Critical') + '.' : ' It shuts on the last way back.')), n = (b) => (b ? b.hh + b.cold : 1);
      return { need: hoMt(lo) + ' to ' + hoMt(hi), steps: [hoSay(one) + ' (' + hoMt(one.sum) + '). Then look at the hole.', 'Under half now: ' + leg(A), 'Not under half yet: ' + leg(B)], trips: one.hh + one.cold + Math.max(n(A), n(B)) };
    }
  }
  if (stage !== 'crit') { /* between a tenth and half is left (or: fresh, and one trip of this ship is too much) */
    const a = stage === 'half' ? all * 0.09 : lo, b = stage === 'half' ? all * 0.55 : hi, light = c < a ? c : 100 < a && 100 <= jump ? 100 : 1;
    out.push('Go out light, under ' + hoMt(a) + ': ' + (light === c ? 'prop off is fine.' : light === 100 ? 'a battleship without Higgs, prop off, is about 100m.' : 'a heavy interdictor with its mass entanglers running.'), 'Come back hot.', 'Look again after each trip. Critical? Switch to that plan.');
    return { need: 'from ' + hoMt(a) + ' up to ' + hoMt(b), steps: out, trips: Math.ceil(b / (light + hot)), most: true };
  }
  const back = Math.min(jump, jump >= 130 ? 130 : 60);
  out.push('Send only a heavy interdictor out, mass entanglers running: it weighs about 1m then.', 'Come back with them off and the prop on, about ' + hoMt(back) + '.', 'Anything heavier may shut the hole behind it.');
  return { need: 'anything up to ' + hoMt(all * 0.11), steps: out, trips: Math.ceil(all * 0.11 / back), most: true };
}
function bindHoles() {
  for (const c of document.querySelectorAll('[data-layer="holes"]')) c.addEventListener('change', () => { hoStart(); renderWh(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) hoStart(); });
}
