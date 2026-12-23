/* The roam map. */
/* ---------- 0.17.48: roam map (Follow me) ---------- */
const RM = { U: null, vis: [], legs: [], pts: null, busy: false };
async function renderRoam() {
  const on = !!(D.roam && D.K.length); $('roam').hidden = !on; $('navRoam').hidden = !on; if (!on) return;
  $('rmWho').innerHTML = D.roam.map((p) => '<a class="gc A" target="_blank" rel="noopener noreferrer" href="https://zkillboard.com/character/' + p.id + '/">' + E(p.name || 'Pilot ' + p.id) + '</a>').join('');
  /* visits: the systems in the order the kills happened, one stop per stay */
  RM.vis = []; for (const k of D.K) { const sid = D.sysIds[k.s], last = RM.vis[RM.vis.length - 1]; if (last && last.sid === sid) { last.t1 = k.t; last.n++; if (k.v === 'A') last.l++; else if (k.v === 'B') last.w++; } else RM.vis.push({ sid, name: D.sys[k.s], t0: k.t, t1: k.t, n: 1, w: k.v === 'B' ? 1 : 0, l: k.v === 'A' ? 1 : 0 }); }
  drawVt(); /* the "→ system" lines in the timeline */
  const uniq = new Set(RM.vis.map((v) => v.sid)).size;
  $('rmSub').textContent = uniq + ' system' + (uniq === 1 ? '' : 's') + ' with kills · ' + clk(0) + '–' + clk(D.end) + ' EVE · ' + D.roam.length + ' pilot' + (D.roam.length === 1 ? '' : 's');
  $('rmMap').innerHTML = '<div class="sub" style="padding:12px">Drawing the map…</div>';
  try { if (!RM.U) RM.U = await jget('data/universe.json'); } catch (e) { $('rmMap').innerHTML = '<div class="sub" style="padding:12px">The map could not be loaded (' + E(e.message || e) + ').</div>'; return; }
  const U = RM.U, idx = new Map(U.systems.map((x, i) => [x[0], i]));
  for (const v of RM.vis) { const i = idx.get(v.sid); if (i !== undefined) v.name = U.systems[i][1]; } V.sig = ''; drawVt(); /* names from the map data when EVE's look-up missed one */
  const adj = U.systems.map(() => []); for (const [a, b] of U.gates) { adj[a].push(b); adj[b].push(a); }
  const path = (a, b) => { if (a === b) return [a]; const prev = new Map([[a, -1]]); let q = [a]; for (let d = 0; d < 20 && q.length; d++) { const nq = []; for (const u of q) for (const v of adj[u]) if (!prev.has(v)) { prev.set(v, u); if (v === b) { const out = [b]; let x = u; while (x !== -1) { out.push(x); x = prev.get(x); } return out.reverse(); } nq.push(v); } q = nq; } return null; };
  RM.legs = []; for (let i = 1; i < RM.vis.length; i++) { const a = idx.get(RM.vis[i - 1].sid), b = idx.get(RM.vis[i].sid); if (a === undefined || b === undefined) continue; const p = path(a, b); RM.legs.push({ i, gate: !!p, sys: p || [a, b], t: RM.vis[i].t0 }); }
  const on2 = new Set(); for (const v of RM.vis) { const i = idx.get(v.sid); if (i !== undefined) on2.add(i); } for (const l of RM.legs) for (const x of l.sys) on2.add(x);
  const near = new Set(); for (const x of on2) for (const v of adj[x]) if (!on2.has(v)) near.add(v);
  const all = [...on2, ...near], U_ = (i) => U.systems[i][7], V_ = (i) => U.systems[i][8];
  let x0 = Math.min(...[...on2].map(U_)), x1 = Math.max(...[...on2].map(U_)), y0 = Math.min(...[...on2].map(V_)), y1 = Math.max(...[...on2].map(V_));
  const pad = Math.max(0.6, (x1 - x0 + y1 - y0) * 0.08); x0 -= pad; x1 += pad; y0 -= pad; y1 += pad;
  const W = 440, H = Math.round(Math.min(560, Math.max(260, W * (y1 - y0) / Math.max(0.01, x1 - x0)))), sc = Math.min((W - 60) / (x1 - x0), (H - 50) / (y1 - y0)), ox = (W - sc * (x1 - x0)) / 2, oy = (H - sc * (y1 - y0)) / 2;
  RM.pts = (i) => [ox + (U_(i) - x0) * sc, oy + (V_(i) - y0) * sc];
  let g = ''; const seen = new Set();
  for (const a of all) for (const b of adj[a]) { if (a > b || !(on2.has(a) || on2.has(b)) || !(on2.has(a) || near.has(a)) || !(on2.has(b) || near.has(b))) continue; const k = a + '-' + b; if (seen.has(k)) continue; seen.add(k); const [ax, ay] = RM.pts(a), [bx, by] = RM.pts(b); g += '<line x1="' + ax.toFixed(1) + '" y1="' + ay.toFixed(1) + '" x2="' + bx.toFixed(1) + '" y2="' + by.toFixed(1) + '" stroke="#1c2b3c" stroke-width="1"/>'; }
  for (const i of near) { const [x, y] = RM.pts(i); if (x < -10 || y < -10 || x > W + 10 || y > H + 10) continue; g += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="2" fill="#2a4058"/>'; }
  RM.base = g; RM.W = W; RM.H = H; RM.idx = idx; drawRoam(V.on ? V.T : D.end + 1);
}
function drawRoam(T) {
  if (!RM.pts || $('roam').hidden) return;
  const U = RM.U, nm = (i) => U.systems[i][1]; let s = '<svg viewBox="0 0 ' + RM.W + ' ' + RM.H + '" role="img" aria-label="Map of the roam: systems visited and kills">' + RM.base;
  for (const l of RM.legs) { if (l.t > T) continue; const d = l.sys.map((i, n) => (n ? 'L' : 'M') + RM.pts(i).map((v) => v.toFixed(1)).join(' ')).join(''); s += '<path d="' + d + '" fill="none" stroke="' + (l.gate ? '#4fd1e8' : '#ffb454') + '" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"' + (l.gate ? '' : ' stroke-dasharray="7 5"') + ' opacity=".9"/>';
    if (l.gate) for (const i of l.sys.slice(1, -1)) { const [x, y] = RM.pts(i); s += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="3" fill="#4fd1e8"/><text x="' + (x + 6).toFixed(1) + '" y="' + (y + 4).toFixed(1) + '" fill="#7f93a8" font-size="11">' + E(nm(i)) + '</text>'; } }
  const done = new Map(); RM.vis.forEach((v, n) => { if (v.t0 > T) return; const i = RM.idx.get(v.sid); if (i === undefined) return; const e = done.get(i) || { w: 0, l: 0, ord: [] }; const part = D.K.filter((k) => D.sysIds[k.s] === v.sid && k.t >= v.t0 && k.t <= Math.min(v.t1, T)); e.w += part.filter((k) => k.v === 'B').length; e.l += part.filter((k) => k.v === 'A').length; e.ord.push(n + 1); done.set(i, e); });
  let cur = null; for (const v of RM.vis) if (v.t0 <= T) cur = v;
  for (const [i, e] of done) { const [x, y] = RM.pts(i), r = 8 + Math.min(10, Math.sqrt(e.w + e.l) * 2.5);
    if (e.w) s += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + r.toFixed(1) + '" fill="#5bd68a33" stroke="#5bd68a" stroke-width="2.5"/>';
    if (e.l) s += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (e.w ? r + 5 : r).toFixed(1) + '" fill="' + (e.w ? 'none' : '#ff5d5d33') + '" stroke="#ff5d5d" stroke-width="2.5"' + (e.w ? ' stroke-dasharray="4 4"' : '') + '/>';
    s += '<text x="' + x.toFixed(1) + '" y="' + (y + 5).toFixed(1) + '" text-anchor="middle" fill="#fff" font-size="12">' + e.ord.join(',') + '</text>';
    s += '<text x="' + (x + r + 6).toFixed(1) + '" y="' + (y - 4).toFixed(1) + '" fill="#d6e2ee" font-size="14">' + E(nm(i)) + '</text><text x="' + (x + r + 6).toFixed(1) + '" y="' + (y + 11).toFixed(1) + '" font-size="11.5" fill="#9fb0c4">' + (e.w ? e.w + ' killed' : '') + (e.w && e.l ? ' · ' : '') + (e.l ? e.l + ' lost' : '') + '</text>'; }
  if (cur && V.on) { const i = RM.idx.get(cur.sid); if (i !== undefined) { const [x, y] = RM.pts(i); s += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="22" fill="none" stroke="#fff" stroke-width="2" opacity=".7"/>'; } }
  $('rmMap').innerHTML = s + '</svg>';
}
