/* What an FC wants to know after the fight, first thing in "The hunt": the result in a few numbers, what died on both sides, who brought what. */
const DEB = { k: false, l: false }, DEB_ROWS = 5;
const foes = () => { if (!D.demo) return D.seenB; const ids = new Set(); for (const k of D.K) if (k.v === 'B') ids.add(k.vn); else for (const x of k.at || []) if (x.foe) ids.add(x.n); return ids.size; };
function debTiles() {
  const out = [], first = firstWin(), gone = D.P.filter((p) => p.d === null).length, them = foes(), caps = (a) => a.filter((k) => CAPC.has(k.cls)).length, ck = caps(N.wins), cl = caps(N.losses);
  if (N.wins.length || N.losses.length) out.push([N.eff + '%', 'ISK efficiency', N.eff >= 55 ? 'good' : N.eff < 45 ? 'bad' : '']);
  if (D.P.length) out.push(them && D.kind !== 'roam' ? ['', D.fleet ? 'our fleet v their pilots on killmails' : 'pilots on killmails, ours v theirs', '', '<i class="us">' + (D.seenA || D.P.length) + '</i> v <i class="them">' + them + '</i>'] : [String(D.P.length), 'of our pilots']);
  if (D.P.length && (D.demo || D.fleet)) out.push([gone + ' of ' + D.P.length, 'came home']); else if (D.P.length && D.kind !== 'roam') out.push([new Set(N.losses.filter((k) => k.vid && !isPod(k.sid)).map((k) => k.vid)).size + ' of ' + (D.seenA || D.P.length), 'of our pilots lost a ship']); /* only a fleet record knows who came home; a roam does not read other pilots' losses */
  if (landed() && first && first.t >= N.arrive) out.push([longDur(first.t - N.arrive), 'from the cyno to our first kill']);
  if (D.K.length > 1) out.push([longDur(N.t1 - N.t0), 'from the first kill to the last']);
  if (ck + cl) out.push([ck + ' – ' + cl, 'capitals, killed and lost']);
  if (N.drops !== null && N.wins.length) out.push([iskS(N.drops), 'of loot dropped']);
  if (D.loot && N.wins.length) out.push(['…', 'reading the loot from EVE']);
  return '<div class="dtiles">' + out.map((x) => '<div><b class="' + (x[2] || '') + '">' + (x[3] || E(x[0])) + '</b><span>' + E(x[1]) + '</span></div>').join('') + '</div>';
}
function debList(key, title, list, isk) { /* the dearest first; pods are counted, not listed; a press opens the kill card with the fit */
  const hs = list.filter((k) => !isPod(k.sid)).sort((a, b) => b.isk - a.isk), pods = list.length - hs.length, show = DEB[key] ? hs : hs.slice(0, DEB_ROWS);
  return '<div class="dl ' + key + '"><h3>' + title + '<span>' + iskZ(isk) + '</span></h3><div class="dsub">' + hs.length + ' ship' + (hs.length === 1 ? '' : 's') + (pods ? ' and ' + pods + ' pod' + (pods === 1 ? '' : 's') : '') + '</div>' +
    (hs.length ? '<ul>' + show.map((k) => '<li><button type="button" data-kill="' + k.i + '"><span class="dp">' + shipShot(hsid(k), 128, k.ship) + '</span><span class="dn"><b>' + E(k.ship) + '</b><small>' + E((k.vid || D.demo ? k.vn + ', ' : '') + hm(k.t) + (k.us === false && key === 'k' ? ', not by us' : '')) + '</small></span><span class="di">' + iskS(k.isk) + '</span></button></li>').join('') + '</ul>' : '<p class="hnote">' + (key === 'k' ? 'No enemy ship died.' : D.kind === 'roam' ? 'None of these pilots lost a ship.' : 'We lost no ship.') + '</p>') +
    (hs.length > DEB_ROWS ? '<button type="button" class="hlink" data-deb="' + key + '" aria-expanded="' + DEB[key] + '">' + (DEB[key] ? 'Show the top ' + DEB_ROWS : 'Show all ' + hs.length) + '</button>' : '') + '</div>';
}
function debFlown(title, list, sub, note) { /* one line for each ship class, most first: 3 Black Ops  2 Redeemer, 1 Widow */
  const m = new Map(); for (const p of list) { if (isPod(p.sid) || !p.ship || p.ship === '?' || p.ship === 'no ship type') continue; const c = p.cls || (/\s(I|II|III)$/.test(p.ship) ? 'Fighters' : 'Other'), e = m.get(c) || { n: 0, lost: 0, h: new Map() }; e.n++; if (p.d !== null) e.lost++; e.h.set(p.ship, (e.h.get(p.ship) || 0) + 1); m.set(c, e); }
  const all = [...m].sort((a, b) => b[1].n - a[1].n), row = ([c, e]) => '<li><b>' + e.n + '</b><span><strong>' + E(c) + '</strong>' + (e.lost ? ' <em>lost ' + e.lost + '</em>' : '') + '<small>' + E([...e.h].sort((a, b) => b[1] - a[1]).map(([s, n]) => n + ' ' + s).join(', ')) + '</small></span></li>';
  return '<div class="df"><h3>' + title + '</h3>' + (sub ? '<div class="dsub">' + sub + '</div>' : '') + (all.length ? '<ul>' + all.slice(0, 6).map(row).join('') + '</ul>' + (all.length > 6 ? '<details><summary>' + (all.length - 6) + ' more ship class' + (all.length === 7 ? '' : 'es') + '</summary><ul>' + all.slice(6).map(row).join('') + '</ul></details>' : '') : '<p class="hnote">' + note + '</p>') + '</div>';
}
function debrief() {
  if (!D.K.length && !D.P.length) return '';
  const gs = (D.G || []).filter((g) => g.side === 'B').sort((a, b) => b.seen - a.seen), who = gs.slice(0, 3).map((g) => E(bare(g.name)) + ' ' + g.seen).join(', ') + (gs.length > 3 ? ' and ' + (gs.length - 3) + ' more group' + (gs.length === 4 ? '' : 's') : ''), many = D.cut ? '<p class="hnote">Ships: of a kill with more than 40 attackers, only the 40 who did the most damage.</p>' : '', theirs = D.demo ? N.wins.filter((k) => !isPod(k.sid)).map((k) => ({ ship: k.ship, cls: k.cls, sid: k.sid, d: k.t })) : theirShips();
  return debTiles() + '<div class="d2">' + debList('k', 'We killed', N.wins, N.iskK) + debList('l', 'We lost', N.losses, N.iskL) + '</div><div class="d2">' + debFlown('We brought', oursFlown(), '', 'No ships of ours were seen.') + debFlown('They brought', theirs, who, 'No ships of theirs were seen.') + '</div>' + many;
}
/* ---------- 0.17.103: who is on which side, set right here ---------- */
const HS = { open: false, all: false }, SIDE3 = [['A', 'Us'], ['B', 'Them'], ['C', 'Neither']];
const canSides = () => !!(!D.demo && GOT && D.G && D.G.length && D.K.length);
function huntSides() {
  if (!HS.open || D.corpView) return ''; const gs = D.G, few = gs.filter((g, i) => i < 8 || g.side !== g.auto), show = HS.all ? gs.slice(0, 60) : few, moved = D.G.filter((g) => g.side !== g.auto).length;
  return '<h3 id="hsH">Who is on which side?</h3><div class="dsub">The whole report is counted again. "Neither" stays out of both totals.</div><div class="dsub hssave" id="hsSave" role="status">' + E(sidesText()) + '</div><ul>' + show.map((g) => '<li class="' + g.side + '"><span class="dn"><b>' + E(g.name) + '</b><small>' + g.seen + (g.seen === 1 ? ' pilot' : ' pilots') + (g.lost ? ', lost ' + g.lost : '') + (g.first > 1.5 && g.first < 1e8 ? ', joined ' + clk(g.first) : '') + '</small></span><span class="s3" role="group" aria-label="' + E(g.name) + '">' + SIDE3.map(([k, t]) => '<button type="button" id="hs' + g.id + k + '" data-put="' + g.id + k + '" aria-pressed="' + (g.side === k) + '">' + t + '</button>').join('') + '</span></li>').join('') + '</ul>' +
    '<div class="hrow">' + (gs.length > show.length || HS.all && gs.length > few.length ? '<button type="button" class="hb" id="hsAll" data-hs="all">' + (HS.all ? 'Show fewer' : 'Show all ' + Math.min(60, gs.length) + ' groups') + '</button>' : '') + (moved ? '<button type="button" class="hb" id="hsAuto" data-hs="auto">Back to automatic</button>' : '') + '<button type="button" class="hb pri" id="hsDone" data-hs="done">Done</button></div>';
}
function drawSides(focus) { const b = $('hsides'); if (!b) return; b.innerHTML = huntSides(); b.hidden = !HS.open || !!D.corpView; $('hsGo').setAttribute('aria-expanded', String(HS.open)); if (focus && $(focus)) $(focus).focus({ preventScroll: true }); }
function sidesClick(d) {
  if (d.put) { const id = +d.put.slice(0, -1), to = d.put.slice(-1); for (const [k] of SIDE3) { const b = $('hs' + id + k); if (b) b.setAttribute('aria-pressed', String(k === to)); } putGroup(id, to); return; } /* shown at once; the numbers follow */
  if (d.who) { setCorp(d.who === 'corp'); return; } if (D.corpView) { HS.open = true; setCorp(false, true).then(() => { drawSides('hsGo'); if ($('hsides')) $('hsides').scrollIntoView({ block: 'start' }); }); sidesMay(); return; } /* sides are set on the whole fight */
  if (d.hs === 'auto') { sidesSave(0); showSides([]); return; } if (d.hs === 'all') { HS.all = !HS.all; drawSides('hsAll'); return; }
  HS.open = d.hs === 'open' || (d.hs === 'go' && !HS.open); if (!HS.open) HS.all = false; if (HS.open) sidesMay(); drawSides('hsGo'); if (HS.open || d.hs === 'done') $(HS.open ? 'hsides' : 'hunt').scrollIntoView({ block: 'start' });
}
function debToggle(key) { DEB[key] = !DEB[key]; const y = scrollY; $('hdeb').innerHTML = debrief(); const b = document.querySelector('[data-deb="' + key + '"]'); if (DEB[key]) scrollTo(0, y); if (b) b.focus({ preventScroll: DEB[key] }); }
