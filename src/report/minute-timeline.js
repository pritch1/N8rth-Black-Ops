/* The minute-by-minute timeline. */
function drawVt() {
  if (!D.G || !D.G.length) return;
  const T = V.on ? V.T : D.end + 1, all = D.K, vis = all.filter((k) => k.t <= T);
  let list = vis; const big = !V.full && vis.length > 40; if (big) { const keep = new Set(vis.slice().sort((a, b) => b.isk - a.isk).slice(0, 40).map((k) => k.i)); list = vis.filter((k) => keep.has(k.i)); }
  if (!D.cm) D.cm = buildCm(); const com = V.com, items = list.map((k) => ({ t: k.t, k })); for (const g of D.G) if (g.n >= 3 && g.first > 1.5 && g.first <= T && g.first < 1e8) items.push({ t: g.first - 0.01, g });
  if (com) for (const c of D.cm.out) if (c.t <= T) items.push({ t: c.t, c });
  if (D.roam && RM.vis.length > 1) RM.vis.forEach((v, n) => { if (n && v.t0 <= T) items.push({ t: v.t0 - 0.02, go: v }); });
  items.sort((a, b) => a.t - b.t);
  /* 0.17.80: a line that is already there stays the same element while the replay runs, so a tap on it always lands */
  const key = (x) => (x.k ? 'k' + x.k.i : x.g ? 'g' + x.g.id : x.c ? 'c' + x.c.t + x.c.cls : 'o' + x.go.sid + '.' + x.t), tail = '|' + com, sig = items.map(key).join(',') + '|' + V.full + tail;
  const make = (it) => { const d = document.createElement('div');
    if (it.go) { d.className = 'jn go'; d.innerHTML = '<span>→ ' + E(it.go.name) + ' · ' + clk(it.go.t0) + '</span>'; return d; }
    if (it.c) { d.className = 'al ' + it.c.cls; d.innerHTML = it.c.h; return d; }
    if (it.g) { d.className = 'jn ' + it.g.side; d.innerHTML = '<span>' + E(it.g.name) + ' joined · ' + clk(it.g.first) + (com ? ' · +' + it.g.pil.size + ' pilots' + (D.cm.both.has(it.g.id) ? ' · shooting both sides' : '') : '') + '</span>'; return d; }
    const k = it.k; d.className = 'ev2';
    d.innerHTML = '<span class="tm">' + clk(k.t) + '</span><button type="button" class="k2 ' + k.v + (k.isk >= 1500 ? ' big' : '') + (com && CAPC.has(k.cls) ? ' cap' : '') + '" data-i="' + k.i + '">' + ico(k.ship, k.cls, k.v !== 'A', 'sm', k.sid).replace(' loading="lazy"', '') + '<div class="t"><b>' + E(k.ship) + '</b><span>' + E(k.vn) + '</span>' + (com && natk(k) ? '<em class="by">' + natk(k) + ' pilot' + (natk(k) === 1 ? '' : 's') + '</em>' : '') + '</div><div class="v">' + iskS(k.isk) + '</div></button>'; return d; };
  if (sig !== V.sig) {
    const box = $('vl'), old = new Map(); for (const n of box.children) old.set(n.dataset.key, n);
    let at = box.firstChild; for (const it of items) { const id = key(it) + tail; let n = V.sig && old.get(id); if (n) old.delete(id); else { n = make(it); n.dataset.key = id; } if (n === at) at = at.nextSibling; else box.insertBefore(n, at); }
    while (at) { const nx = at.nextSibling; at.remove(); at = nx; }
    V.sig = sig;
  }
  const L = vis.filter((k) => k.v === 'A').reduce((t, k) => t + k.isk, 0), R = vis.filter((k) => k.v === 'B').reduce((t, k) => t + k.isk, 0);
  $('vtL').textContent = iskS(L); $('vtR').textContent = iskS(R); $('vtC').textContent = clk(Math.min(V.on ? V.T : D.end, D.end));
  $('vAll').classList.toggle('on', !V.on); $('vPlay').classList.toggle('on', V.on); $('vPlay').textContent = V.playing ? '❚❚ Pause' : '▶ Replay';
  drawRoam(T);
  const m = $('vMore'); m.hidden = !(big || V.full) || vis.length <= 40; m.textContent = V.full ? 'Biggest 40 only' : 'Show all ' + vis.length + ' kills';
}
function vStep(now) { if (!V.playing) return; V.T = Math.min(D.end, V.T + (now - V.last) / 1000 * V.sp); V.last = now; if (V.T >= D.end) { V.playing = false; } drawVt(); }
