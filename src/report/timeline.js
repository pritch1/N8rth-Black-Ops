/* The replay timeline with ship tokens, zoom and pan. */
/* ---------- timeline with ship tokens ---------- */
function ticks(a, b) { const span = b - a, st = span > 240 ? 60 : span > 120 ? 30 : span > 60 ? 15 : span > 20 ? 5 : span > 8 ? 2 : span > 3 ? 1 : 0.5, out = []; for (let t = Math.ceil(a / st) * st; t <= b + 1e-9; t += st) out.push(t); return out; }
function drawTimeline() {
  const box = $('tlbox'), W = Math.max(300, box.clientWidth || 600), phone = W < 520, many = D.K.length > 50, tk = many ? (phone ? 20 : 32) : phone ? 29 : 44, ml = 38, mr = 8, mt = 8, ph = phone ? 120 : 140, pw = W - ml - mr, maxRows = many ? 9 : 6;
  L.W = W; L.ml = ml; L.pw = pw;
  const x = (t) => ml + (t - S.a) / (S.b - S.a) * pw, vis = (k) => k.t >= S.a - 1 && k.t <= S.b + 1;
  const rows = []; const place = D.K.map((k) => { const cx = x(k.t); let r = 0; while (rows[r] !== undefined && cx - rows[r] < tk + 3 && r < maxRows - 1) r++; if (rows[r] === undefined || cx > rows[r]) rows[r] = cx; return r; });
  const nr = Math.max(1, rows.length), axisY = mt + ph, tokY = axisY + 24, H = tokY + nr * (tk + 4) + 6;
  const ymax = Math.max(500, Math.ceil(Math.max(N.iskK, N.iskL, 1) / 500) * 500), y = (v) => mt + (1 - v / ymax) * ph;
  const path = (side) => { let c = 0, d = 'M' + x(S.a).toFixed(1) + ',' + y(0).toFixed(1); for (const k of D.K) { if (k.v !== side) continue; if (k.t > S.P) break; d += ' L' + x(k.t).toFixed(1) + ',' + y(c).toFixed(1); c += k.isk; d += ' L' + x(k.t).toFixed(1) + ',' + y(c).toFixed(1); } return d + ' L' + x(Math.min(S.P, D.end)).toFixed(1) + ',' + y(c).toFixed(1); };
  let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" id="tlsvg" role="img" aria-label="Replay timeline: running ISK and the ships that died"><defs><clipPath id="cp"><rect x="' + ml + '" y="0" width="' + pw + '" height="' + H + '"/></clipPath></defs>';
  for (let i = 0; i <= 3; i++) { const v = ymax * i / 3; s += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="#16222f"/><text x="' + (ml - 5) + '" y="' + (y(v) + 4) + '" fill="#7f93a8" font-size="12" text-anchor="end">' + (v >= 1000 ? (v / 1000).toFixed(1) + 'b' : Math.round(v) + 'm') + '</text>'; }
  s += '<g clip-path="url(#cp)"><path d="' + path('B') + '" fill="none" stroke="' + COL.A + '" stroke-width="2.6"/><path d="' + path('A') + '" fill="none" stroke="' + COL.B + '" stroke-width="2.6"/>';
  for (const t of ticks(S.a, S.b)) s += '<line x1="' + x(t) + '" x2="' + x(t) + '" y1="' + axisY + '" y2="' + (axisY + 4) + '" stroke="#2a4058"/><text x="' + x(t) + '" y="' + (axisY + 16) + '" fill="#7f93a8" font-size="12" text-anchor="' + (x(t) - ml < 16 ? 'start' : 'middle') + '">' + hm(t) + '</text>';
  D.K.forEach((k, i) => {
    if (!vis(k)) return;
    const cx = x(k.t), cy = tokY + place[i] * (tk + 4) + tk / 2, up = k.t <= S.P, age = (S.P - k.t) * 60 / S.speed, pop = up && S.playing && age < 0.7 ? 1 + 0.45 * (1 - age / 0.7) : 1, sz = tk * pop, foe = k.v !== 'A';
    const fill = k.v === 'B' ? '#3a1518' : k.v === 'C' ? '#2a2110' : roleCol(k.cls), stroke = k.v === 'B' ? COL.B : k.v === 'C' ? COL.C : COL.A;
    if (up) {
      s += '<line x1="' + cx + '" x2="' + cx + '" y1="' + (cy - tk / 2) + '" y2="' + axisY + '" stroke="' + stroke + '" stroke-opacity=".25"/>';
      s += '<rect class="mk" data-i="' + i + '" x="' + (cx - sz / 2) + '" y="' + (cy - sz / 2) + '" width="' + sz + '" height="' + sz + '" rx="6" fill="' + fill + '" stroke="' + (S.sel === i ? '#fff' : stroke) + '" stroke-width="' + (S.sel === i ? 3 : 2) + '" style="cursor:pointer"/><text x="' + cx + '" y="' + (cy + 4) + '" text-anchor="middle" font-size="' + (tk > 28 ? 11 : 9.5) + '" font-weight="700" fill="' + (foe ? '#ffd3d3' : '#06121a') + '" pointer-events="none">' + E(k.ship.slice(0, 2).toUpperCase()) + '</text>';
      if (!D.demo && !D.lite && k.sid) s += '<image href="' + IMG + '/types/' + (+k.sid) + '/render?size=256" x="' + (cx - sz / 2 + 2) + '" y="' + (cy - sz / 2 + 2) + '" width="' + (sz - 4) + '" height="' + (sz - 4) + '" pointer-events="none"/>';
    } else s += '<rect x="' + (cx - tk / 2) + '" y="' + (cy - tk / 2) + '" width="' + tk + '" height="' + tk + '" rx="6" fill="none" stroke="#2a4058" stroke-dasharray="3 3"/>';
  });
  s += '<line x1="' + x(S.P) + '" x2="' + x(S.P) + '" y1="' + mt + '" y2="' + (H - 4) + '" stroke="' + COL.C + '" stroke-width="1.6" stroke-dasharray="4 3"/></g></svg>';
  box.innerHTML = s;
}
function pick(i) { const k = D.K[i]; if (!k) return; S.sel = i; if (!S.playing && !V.playing) { S.P = clamp(k.t, 0, D.end); syncSlider(); } openKill(k); redrawViews(); } /* 0.17.80: while it plays, the replay carries on */
function zoom(f) { const c = S.P, w = (S.b - S.a) * f; let a = c - w / 2, b = c + w / 2; if (a < 0) { b -= a; a = 0; } if (b > D.end) { a -= b - D.end; b = D.end; } S.a = Math.max(0, a); S.b = Math.min(D.end, b); if (S.b - S.a < 3) S.b = Math.min(D.end, S.a + 3); redrawViews(); }
function pan(d) { const w = S.b - S.a, a = clamp(S.a + d * w, 0, D.end - w); S.a = a; S.b = a + w; redrawViews(); }
function fitView() { if (D.K.length) { S.a = Math.max(0, N.t0 - 1); S.b = Math.min(D.end, Math.max(N.t1 + 1, S.a + 3)); } else { S.a = 0; S.b = D.end; } }

