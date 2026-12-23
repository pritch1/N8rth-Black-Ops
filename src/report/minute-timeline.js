/* The minute-by-minute timeline. */
function drawVt() {
  if (!D.G || !D.G.length) return;
  const T = V.on ? V.T : D.end + 1, all = D.K, vis = all.filter((k) => k.t <= T);
  let list = vis; const big = !V.full && vis.length > 40; if (big) { const keep = new Set(vis.slice().sort((a, b) => b.isk - a.isk).slice(0, 40).map((k) => k.i)); list = vis.filter((k) => keep.has(k.i)); }
  if (!D.cm) D.cm = buildCm(); const com = V.com, items = list.map((k) => ({ t: k.t, k })); for (const g of D.G) if (g.n >= 3 && g.first > 1.5 && g.first <= T && g.first < 1e8) items.push({ t: g.first - 0.01, g });
  if (com) for (const c of D.cm.out) if (c.t <= T) items.push({ t: c.t, c });
  if (D.roam && RM.vis.length > 1) RM.vis.forEach((v, n) => { if (n && v.t0 <= T) items.push({ t: v.t0 - 0.02, go: v }); });
  items.sort((a, b) => a.t - b.t);
  const sig = items.map((x) => (x.k ? x.k.id : x.g ? 'g' + x.g.id : x.c ? 'c' + x.c.t : 'o' + x.go.sid)).join(',') + '|' + V.full + '|' + com; const same = sig === V.sig; V.sig = sig;
  const box = $('vl'); if (!same) box.textContent = '';
  for (const it of same ? [] : items) { const d = document.createElement('div');
    if (it.go) { d.className = 'jn go'; d.innerHTML = '<span>→ ' + E(it.go.name) + ' · ' + clk(it.go.t0) + '</span>'; box.append(d); continue; }
    if (it.c) { d.className = 'al ' + it.c.cls; d.innerHTML = it.c.h; box.append(d); continue; }
    if (it.g) { d.className = 'jn ' + it.g.side; d.innerHTML = '<span>' + E(it.g.name) + ' joined · ' + clk(it.g.first) + (com ? ' · +' + it.g.pil.size + ' pilots' + (D.cm.both.has(it.g.id) ? ' · shooting both sides' : '') : '') + '</span>'; box.append(d); continue; }
    const k = it.k; d.className = 'ev2';
    d.innerHTML = '<span class="tm">' + clk(k.t) + '</span><button type="button" class="k2 ' + k.v + (k.isk >= 1500 ? ' big' : '') + (com && CAPC.has(k.cls) ? ' cap' : '') + '" data-i="' + k.i + '">' + ico(k.ship, k.cls, k.v !== 'A', 'sm', k.sid).replace(' loading="lazy"', '') + '<div class="t"><b>' + E(k.ship) + '</b><span>' + E(k.vn) + '</span>' + (com && natk(k) ? '<em class="by">' + (CAPC.has(k.cls) ? 'CAPITAL · ' : '') + natk(k) + ' pilot' + (natk(k) === 1 ? '' : 's') + '</em>' : '') + '</div><div class="v">' + iskS(k.isk) + '</div></button>'; box.append(d); }
  const L = vis.filter((k) => k.v === 'A').reduce((t, k) => t + k.isk, 0), R = vis.filter((k) => k.v === 'B').reduce((t, k) => t + k.isk, 0);
  $('vtL').textContent = iskS(L); $('vtR').textContent = iskS(R); $('vtC').textContent = clk(Math.min(V.on ? V.T : D.end, D.end));
  $('vAll').classList.toggle('on', !V.on); $('vPlay').classList.toggle('on', V.on); $('vPlay').textContent = V.playing ? '❚❚ Pause' : '▶ Replay';
  drawRoam(T);
  const m = $('vMore'); m.hidden = !(big || V.full) || vis.length <= 40; m.textContent = V.full ? 'Biggest 40 only' : 'Show all ' + vis.length + ' kills';
}
function vStep(now) { if (!V.playing) return; V.T = Math.min(D.end, V.T + (now - V.last) / 1000 * V.sp); V.last = now; if (V.T >= D.end) { V.playing = false; } drawVt(); }
