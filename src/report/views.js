/* Which view is on: the fight as a list or a timeline, whose ships, and the kill card that opens over the page. */
const FV = { view: 'list' };
try { if (localStorage.getItem('nbo.fight') === 'line') FV.view = 'line'; } catch (_) { /* no storage */ }
function showFight() { /* the demo has no sides, so only the timeline */
  const list = !!(D.G && D.G.length && D.K.length), v = list ? FV.view : 'line';
  $('vt').hidden = v !== 'list'; $('tl').hidden = v !== 'line';
  for (const g of document.querySelectorAll('.fseg')) g.hidden = !list;
  for (const b of document.querySelectorAll('[data-fv]')) b.setAttribute('aria-pressed', String(b.dataset.fv === v));
  drawVt(); redrawViews();
}
function fightView(v) { /* both views share one clock: the replay carries on where it was */
  if (v === FV.view) return;
  FV.view = v; try { localStorage.setItem('nbo.fight', v); } catch (_) { /* no storage */ }
  if (v === 'line') { const on = V.playing; S.P = V.on ? V.T : D.end; V.playing = V.on = false; /* the roam map goes back to the whole way */ syncSlider(); setPlaying(on); }
  else { const on = S.playing; V.on = on || (S.P > S.a && S.P < D.end); V.T = S.P; V.playing = on; V.last = performance.now(); setPlaying(false); }
  showFight();
}
/* the kill card: a sheet at the bottom on a phone, a box in the corner on a PC. The replay carries on behind it. */
let kFrom = null; /* where the keyboard was */
let kOpen = null; /* the kill on the card */
function openKill(k) { kOpen = k; if ($('ksheet').hidden) kFrom = document.activeElement; $('kcard').innerHTML = vcard(k) + fitBox(k); $('ksheet').hidden = false; $('ksheet').scrollTop = 0; $('ksX').focus({ preventScroll: true }); }
function closeKill() { if (!$('ksheet').hidden && $('ksheet').contains(document.activeElement) && kFrom && kFrom.isConnected) kFrom.focus({ preventScroll: true }); $('ksheet').hidden = true; if (S.sel >= 0) { S.sel = -1; redrawViews(); } }
/* the ships of the other side: every ship they lost, and the ship each pilot who lost none was seen in most */
function theirShips() {
  const ids = new Set(); for (const g of D.G || []) if (g.side === 'B') for (const id of g.pil.keys()) ids.add(id);
  const lost = new Set(), seen = new Map(), out = [];
  for (const k of D.K) {
    if (k.v === 'B' && !isPod(k.sid)) { lost.add(k.vid); out.push({ ship: k.ship, cls: k.cls, sid: k.sid, d: k.t }); }
    for (const x of k.at || []) if (x.id && x.sid && !isPod(x.sid) && ids.has(x.id)) { const m = seen.get(x.id) || new Map(), e = m.get(x.sid) || { ship: x.ship, cls: x.cls, sid: x.sid, d: null, n: 0 }; e.n++; m.set(x.sid, e); seen.set(x.id, m); }
  }
  for (const [id, m] of seen) if (!lost.has(id)) out.push([...m.values()].sort((a, b) => b.n - a.n)[0]);
  return out;
}
function bindViews() {
  document.addEventListener('toggle', (e) => { if (e.target.open && e.target.dataset && e.target.dataset.fit) fitShow(e.target); }, true);
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-fv],[data-sh]'); if (!b) return;
    if (b.dataset.fv) { fightView(b.dataset.fv); return; }
    $('shCols').dataset.show = b.dataset.sh; for (const x of document.querySelectorAll('[data-sh]')) x.setAttribute('aria-pressed', String(x === b)); });
  $('ksX').addEventListener('click', closeKill);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('ksheet').hidden) closeKill(); });
}

