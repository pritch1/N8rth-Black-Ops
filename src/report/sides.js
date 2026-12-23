/* Moving the playhead, and the Two sides section. */
/* ---------- playhead and loop ---------- */
function syncSlider() { $('slider').value = String(Math.round(S.P / D.end * 1000)); }
function setP(t) { S.P = clamp(t, 0, D.end); syncSlider(); redrawViews(); }
function redrawViews() { drawTimeline(); drawStrip(); drawLive(); }
/* ---------- 0.17.45: two sides, who is on which side, vertical timeline ---------- */
const V = { on: false, playing: false, T: 0, last: 0, full: false, sp: 1, sig: '' };
const clk = (m) => new Date((D.T0 + m * 60) * 1000).toISOString().slice(11, 16);
function sideStats(sd) {
  const gs = D.G.filter((g) => g.side === sd), pil = new Map(); for (const g of gs) for (const [id, sid] of g.pil) if (!pil.has(id) || sid) pil.set(id, sid);
  const cls = new Map(); for (const sid of pil.values()) { const c = sid ? shipCls(sid) : ''; if (c && c !== 'Capsule') cls.set(c, (cls.get(c) || 0) + 1); }
  const lost = D.K.filter((k) => k.v === sd), name = gs.slice(0, 2).map((g) => g.name).join(' + ') + (gs.length > 2 ? ' +' + (gs.length - 2) : '');
  return { gs, pilots: pil.size, cls: [...cls].sort((a, b) => b[1] - a[1]).slice(0, 3), lost: lost.length, isk: lost.reduce((t, k) => t + k.isk, 0), name: name || (sd === 'A' ? 'Us' : 'Them') };
}
function renderSides() {
  const ok = !!(D.G && D.G.length && D.K.length); $('sides').hidden = !ok; $('vt').hidden = !ok; $('story').hidden = true; if (!ok) return;
  const A = sideStats('A'), B = sideStats('B'), card = (s, c, big, lab) => '<div class="sd ' + c + '"><div class="nm">' + E(s.name) + '</div><div class="bg">' + iskS(big) + '<small>' + lab + '</small></div><div class="rw"><b>Pilots seen</b><span>' + s.pilots + '</span></div><div class="rw"><b>Ships lost</b><span>' + s.lost + ' · ' + iskS(s.isk) + '</span></div>' + s.cls.map((x) => '<div class="rw"><b>' + E(x[0]) + '</b><span>' + x[1] + '</span></div>').join('') + '</div>';
  $('sdSub').textContent = D.sys.slice(0, 3).join(', ') + ' · ' + D.K.length + ' killmails · pilots seen = on a killmail';
  $('vs2').innerHTML = card(A, 'a', B.isk, 'ISK they lost') + card(B, 'b', A.isk, 'ISK we lost');
  const tot = A.isk + B.isk, pct = tot > 0 ? Math.round(100 * B.isk / tot) : 0;
  $('vsbar').innerHTML = '<i style="width:' + pct + '%;background:var(--green)"></i><i style="width:' + (100 - pct) + '%;background:var(--red)"></i>';
  $('vsEff').textContent = 'We destroyed ' + pct + '% of the ISK lost by the two sides' + (D.K.some((k) => k.v === 'C') ? ' (third parties left out)' : '');
  const box = $('gcs'); box.textContent = '';
  for (const g of D.G.filter((x) => x.n >= 2).slice(0, 16)) { const b = document.createElement('button'); b.type = 'button'; b.className = 'gc ' + g.side; b.dataset.g = g.id;
    b.innerHTML = E(g.name) + ' <small>' + (g.side === 'A' ? 'us' : g.side === 'B' ? 'them' : 'third') + (g.first > 1.5 ? ' · joined ' + clk(g.first) : '') + '</small>'; b.addEventListener('click', () => moveGroup(g.id)); box.append(b); }
  const moved = D.G.filter((g) => g.side !== g.auto).length;
  $('sdNote').innerHTML = (moved ? 'You moved ' + moved + ' group' + (moved === 1 ? '' : 's') + ' (kept in the link). <a href="#" id="sdReset" style="color:var(--accent)">Back to automatic</a>. ' : '') + 'Third parties are amber and stay out of both totals. Tap a name to cycle Us, Them, Third. Sides are worked out from who shot whom; blue standings are not known here.';
  const r = $('sdReset'); if (r) r.addEventListener('click', (e) => { e.preventDefault(); showSides([]); });
  V.on = false; V.playing = false; drawVt(); $('story').hidden = false; renderStory();
}
