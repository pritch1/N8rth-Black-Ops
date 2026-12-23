/* offers: FOE, foeHas, foeSync, foeOf, foeActions, foeRows, drawFoe, bindFoe */
/* foe: enemy Ansiblex bridges (0.17.81). Drawn in red and named in the System panel; never part of a route: PU.ansi (ours) is the only list routes read,
   and a bridge marked as enemy is left out of that list even if it was typed there too. The Admin's are saved for every pilot (shared.js), anyone else's stay in the browser. */
const FOE = { own: [], all: [], keys: new Set(), pend: -1 };
const foeKey = (a, b) => (a < b ? a + ':' + b : b + ':' + a);
const foeHas = (a, b) => FOE.keys.has(foeKey(a, b));
const foeShared = () => (SH.loaded ? SH.foe : []).map(([x, y]) => [idById.get(+x), idById.get(+y)]).filter(([a, b]) => a !== undefined && b !== undefined && a !== b);
function foeSync() { /* the server's list and this browser's own become one */
  FOE.all = []; FOE.keys = new Set();
  for (const [p, mine] of foeShared().map((p) => [p, false]).concat(FOE.own.map((p) => [p, true]))) { const k = foeKey(p[0], p[1]); if (FOE.keys.has(k)) continue; FOE.keys.add(k); FOE.all.push({ a: p[0], b: p[1], mine }); }
  renderFoe();
}
const foeOf = (i) => FOE.all.filter((f) => f.a === i || f.b === i).map((f) => (f.a === i ? f.b : f.a));
const foeSave = () => store.set('nbo.foe', JSON.stringify(FOE.own.map(([a, b]) => [sysId(a), sysId(b)])));
const foeForAll = () => LG.state === 'in' && SH.loaded && SH.admin && SH.canFoe;
function foeSay(t) { $('foeMsg').textContent = t; flash(t); }
async function foeAdd(list) {
  list = list.filter(([a, b]) => !foeHas(a, b)); if (!list.length) { foeSay('Already on the list.'); return; }
  const n = list.length + ' enemy bridge' + (list.length === 1 ? '' : 's');
  if (foeForAll()) { const bad = await shOp({ foe: { add: list.map(([a, b]) => [sysId(a), sysId(b)]) } }); const lost = bad ? 0 : list.filter(([a, b]) => !foeHas(a, b)).length; foeSay(bad ? 'Not saved: ' + bad + '.' : lost ? 'The list is full: ' + lost + ' did not fit.' : n + ' saved for every pilot.'); if (bad) return; }
  else { FOE.own.push(...list); foeSave(); foeSay(n + ' saved in this browser.'); }
  foeSync(); parseAnsi(); invalidateFx();
}
async function foeDel(f) {
  if (!f.mine) { const bad = await shOp({ foe: { del: [[sysId(f.a), sysId(f.b)]] } }); if (bad) { foeSay('Not removed: ' + bad + '.'); return; } }
  FOE.own = FOE.own.filter(([a, b]) => foeKey(a, b) !== foeKey(f.a, f.b)); foeSave();
  foeSay('Enemy bridge ' + sName[f.a] + ' » ' + sName[f.b] + ' removed.'); foeSync(); parseAnsi(); invalidateFx();
}
function foeActions(i) { /* right-click menu: start on one system, finish on the other */
  const out = [];
  if (FOE.pend >= 0 && FOE.pend !== i) { const p = FOE.pend; out.push(['Enemy Ansiblex: ' + sName[p] + ' » here', () => { FOE.pend = -1; foeAdd([[p, i]]); }]); }
  out.push(FOE.pend === i ? ['Cancel enemy Ansiblex', () => { FOE.pend = -1; flash('Cancelled.'); }] : ['Enemy Ansiblex from here', () => { FOE.pend = i; flash('Now right-click (or hold) the system at the other end.'); }]);
  return out;
}
function foeRows(i, kv) { const l = foeOf(i); if (l.length) kv('ENEMY Ansiblex', l.map((x) => 'to ' + sName[x] + ' (' + tdist(i, x).toFixed(1) + ' ly)').join(', ')); }
function renderFoe() {
  const box = $('foeList'); if (!box) return; box.textContent = '';
  if (!FOE.all.length) box.append(el('div', 'sub', 'None yet.'));
  for (const f of FOE.all) {
    const r = el('div', 'foer'), go = btn('', sName[f.a] + ' » ' + sName[f.b], () => focusSystem(f.a)); r.append(el('i', 'ift camp', 'Enemy'), go);
    if (f.mine) r.append(el('span', 'sub', 'only you'));
    if (f.mine || foeForAll()) { const x = btn('x', '✕', () => foeDel(f)); x.setAttribute('aria-label', 'Remove enemy bridge ' + sName[f.a] + ' to ' + sName[f.b]); r.append(x); }
    box.append(r);
  }
}
function drawFoe() { /* red, long dashes, a cross at each end and the word ENEMY: not to be taken for one of ours (violet) */
  if (!LY.foe || !FOE.all.length) return;
  const R = 'rgba(255,82,82,0.95)';
  fxc.save(); fxc.lineCap = 'round';
  for (const f of FOE.all) {
    const x1 = toScreenX(curX[f.a]), y1 = toScreenY(curY[f.a]), x2 = toScreenX(curX[f.b]), y2 = toScreenY(curY[f.b]), len = Math.hypot(x2 - x1, y2 - y1);
    fxc.beginPath(); fxc.moveTo(x1, y1); fxc.lineTo(x2, y2); fxc.setLineDash([]); fxc.strokeStyle = 'rgba(7,11,18,0.85)'; fxc.lineWidth = 5; fxc.stroke();
    fxc.setLineDash([12, 7]); fxc.strokeStyle = R; fxc.lineWidth = 2.4; fxc.stroke(); fxc.setLineDash([]);
    for (const [x, y] of [[x1, y1], [x2, y2]]) { fxc.beginPath(); fxc.moveTo(x - 4, y - 4); fxc.lineTo(x + 4, y + 4); fxc.moveTo(x + 4, y - 4); fxc.lineTo(x - 4, y + 4); fxc.lineWidth = 2.6; fxc.stroke(); }
    if (len > 80) { const mx = (x1 + x2) / 2, my = (y1 + y2) / 2; fxc.font = '700 10px sans-serif'; fxc.textAlign = 'center'; fxc.textBaseline = 'middle'; fxc.fillStyle = '#1a0708'; fxc.fillRect(mx - 24, my - 8, 48, 16); fxc.lineWidth = 1.2; fxc.strokeRect(mx - 24, my - 8, 48, 16); fxc.fillStyle = '#ff8a8a'; fxc.fillText('ENEMY', mx, my + 0.5); }
  }
  fxc.restore();
}
function bindFoe() {
  for (const p of Array.isArray(readJson('nbo.foe')) ? readJson('nbo.foe') : []) { if (!Array.isArray(p)) continue; const a = idById.get(+p[0]), b = idById.get(+p[1]); if (a !== undefined && b !== undefined && a !== b) FOE.own.push([a, b]); }
  foeSync(); if (FOE.own.length) parseAnsi();
  $('foeAdd').addEventListener('click', () => {
    const ok = [], bad = []; for (const raw of $('foeIn').value.split(/\n+/)) { const line = raw.trim(); if (!line) continue; const p = ansiSplitLine(line); if (p) ok.push(p); else bad.push(line); }
    if (bad.length || !ok.length) { foeSay(ok.length || bad.length ? 'Not understood: ' + bad.slice(0, 3).join(' | ') : 'Type a bridge, like 1DQ1-A » T5ZI-S.'); return; }
    $('foeIn').value = ''; foeAdd(ok);
  });
}
