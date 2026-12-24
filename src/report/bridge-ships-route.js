/* Bridge scorecard, ships we flew, route strip, live line and campaign. */
/* ---------- bridge scorecard ---------- */
function renderBridge() {
  const sec = $('bridge'), box = $('bcards');
  if (!D.fleet) { sec.hidden = true; box.innerHTML = ''; return; } /* 0.17.80: no fleet record, no section */
  const c = N.cyno.filter((p) => p.d !== null), boLost = N.bo.filter((p) => p.d !== null), cards = [];
  if ((N.bo.length || D.arriveReal) && N.firstKill !== null && N.arrive !== null) cards.push(['hot', dur(Math.max(0, N.firstKill - N.arrive)), D.arriveReal || D.demo ? 'first ' + (D.arriveBy ? 'jump in (' + E(D.arriveBy) + ', ' : 'bridger on grid (') + mmss(N.arrive) + ') to first kill (' + mmss(N.firstKill) + ')' : 'Fleet up (' + mmss(N.arrive) + ') to our first kill (' + mmss(N.firstKill) + '). The landing time of a bridger is not recorded yet.']);
  if (N.bo.length) cards.push(['', iskS(N.iskK / N.bo.length), 'destroyed per Black Ops pilot (' + N.bo.length + ' flown)']);
  if (D.fuelIsk !== null) cards.push(['', '1 : ' + Math.round(N.iskK / D.fuelIsk), 'bridge fuel to ISK destroyed (' + num(D.fuelUnits) + ' units, about ' + D.fuelIsk + 'm ISK, demo)']);
  if (N.bo.length) cards.push(['', boLost.length + ' of ' + N.bo.length, 'bridgers lost' + (boLost.length ? ': ' + boLost.map((p) => E(p.ship) + ' at ' + mmss(p.d)).join(', ') : '')]);
  if (N.cyno.length) cards.push(['', c.length ? mmss(c[0].d) : 'none lost', 'first cyno ship lost' + (c.length ? ' (' + E(c[0].ship) + '); ' + (N.cyno.length - c.length) + ' of ' + N.cyno.length + ' cyno ships got out' : ' (' + N.cyno.length + ' flown)')]);
  if (!cards.length) cards.push(['', 'No Black Ops', 'no Black Ops or Force Recon ships in this fleet']);
  box.innerHTML = cards.map((x) => '<div class="stat ' + x[0] + '"><b>' + E(x[1]) + '</b><span>' + (x[0] === 'hot' || /^bridgers lost|first cyno/.test(x[2]) ? x[2] : E(x[2])) + '</span></div>').join('');
}

/* ---------- ships ---------- */
function oursFlown() {
  /* D.P has one ship for each pilot. Every ship of ours that died and is not the one listed there is added: a second loss, a ship after a pod, a structure (no pilot) */
  const had = new Set(D.demo ? [] : D.P.filter((p) => p.d !== null).map((p) => p.id + ':' + p.sid + ':' + p.d)), again = D.demo ? [] : D.K.filter((k) => k.v === 'A' && k.sid && !isPod(k.sid) && !(k.vid && had.has(k.vid + ':' + k.sid + ':' + k.t))).map((k) => ({ ship: k.ship, cls: k.cls, sid: k.sid, d: k.t }));
  return D.P.concat(again);
}
function renderShips() { /* 0.17.27: one row per role, one chip per hull; capsules are not ships we flew */
  const STRUCT = /^(Astrahus|Fortizar|Keepstar|Raitaru|Athanor|Tatara|Azbel|Sotiyo|Metenox|Ansiblex|Pharolux|Tenebrex)\b/;
  const kind = (p) => p.cls || (!p.sid ? '' : STRUCT.test(p.ship || '') ? 'Structures' : /\s(I|II|III)$/.test(p.ship || '') ? 'Fighters' : 'Other'); /* 0.17.50: fighters and structures are not ships.json hulls */
  const chip = (name, cls, h) => { const extra = mark(cls) + tagOf(h.sid); return '<div class="hull">' + ico(name, cls, false, 'sm', h.sid) + '<div><b>' + h.n + '× ' + E(name) + '</b>' + (extra ? '<div class="cl">' + extra + '</div>' : '') + '<span class="st ' + (h.lost ? 'lost">lost ' + h.lost : 'ok">all got out') + '</span></div></div>'; };
  const draw = (P, none) => { const g = new Map(); for (const p of P) { if (p.cls === 'Capsule' || isPod(p.sid)) continue; const kc = kind(p), e = g.get(kc) || { cls: kc, n: 0, lost: 0, ships: new Map() }, h = e.ships.get(p.ship) || { n: 0, lost: 0, sid: p.sid }; e.n++; h.n++; if (p.d !== null) { e.lost++; h.lost++; } e.ships.set(p.ship, h); g.set(kc, e); }
  const list = [...g.values()].sort((a, b) => (ROLE_RANK[a.cls] ?? 9) - (ROLE_RANK[b.cls] ?? 9) || b.n - a.n);
  return list.length ? list.map((e) => '<div class="role"><div><h3>' + e.n + '× ' + E(roleLab(e.cls) || 'No ship type') + '</h3><div>' + (e.lost ? 'lost ' + e.lost : 'all got out') + '</div></div><div class="hulls">' + [...e.ships].sort((a, b) => b[1].n - a[1].n).map(([n, h]) => chip(n, e.cls, h)).join('') + '</div></div>').join('') : '<div class="sub">' + none + '</div>'; };
  const two = !!(D.G && D.G.length);
  $('shipsOurs').innerHTML = draw(oursFlown(), 'No ships of ours were seen.');
  $('shipsTheirs').innerHTML = two ? draw(theirShips(), 'No ships of theirs were seen.') : '';
  $('shSeg').hidden = !two; $('shCols').classList.toggle('one', !two); document.querySelector('.shcol.b').hidden = !two; if (!two) $('shCols').dataset.show = 'A';
  const bridgeable = D.P.filter((p) => p.cls !== 'Black Ops' && p.sid && shipOf(p.sid) && shipOf(p.sid).flags & 2).length, cond = D.P.filter((p) => p.cls !== 'Black Ops' && p.sid && shipOf(p.sid) && !(shipOf(p.sid).flags & 2) && shipOf(p.sid).flags & 4).length;
  $('bridgeLine').textContent = D.demo ? 'Black Ops bridge: 4 can take it · 0 conduit only · 0 cannot be bridged (demo values). Black Ops jump themselves and are not counted.' : D.fleet ? 'Black Ops bridge: ' + bridgeable + ' can take it · ' + cond + ' conduit only. Black Ops jump themselves and are not counted.' : ''; $('bridgeLine').hidden = !$('bridgeLine').textContent;
}

/* ---------- route strip ---------- */
function drawStrip() {
  const t = S.P; let h = '';
  D.route.forEach((r, i) => {
    const here = D.K.filter((k) => k.s === r[1] && k.t <= t), recent = here.filter((k) => (t - k.t) * 60 / S.speed < 2.5), fl = recent.some((k) => k.v === 'B') ? ' flash' : recent.length ? ' flashA' : '';
    let dots = '';
    if (D.demo) for (const p of D.P) { if (t < p.j) continue; const dead = p.d !== null && t >= p.d; if (!dead && p.d === null && t >= p.l) continue; if ((dead ? sysAt(p.d) : sysAt(t)) !== r[1]) continue; dots += '<span class="dot ' + (p.cls === 'Black Ops' ? 'bo' : p.cls === 'Force Recon Ship' ? 'rk' : '') + (dead ? ' dead' : '') + '" title="' + E(p.n + ' · ' + p.ship) + (dead ? ' (died)' : '') + '">' + (dead ? '✕' : E(p.ship[0])) + '</span>'; }
    else for (const k of here.slice(-14)) dots += '<span class="dot ' + (k.v === 'A' ? '' : 'dead') + '" title="' + E(k.ship) + '">' + (k.v === 'A' ? E(k.ship[0]) : '✕') + '</span>';
    if (i) h += '<div class="arrow"><b>➜</b>' + E(r[2] + (r[0] !== null ? ' · ' + hm(r[0]) : '')) + '</div>';
    h += '<div class="node' + fl + '"><h4>' + E(D.sys[r[1]]) + '</h4><div class="kc">' + here.length + ' kill' + (here.length === 1 ? '' : 's') + ' so far</div><div class="dots">' + (dots || '<span class="sub">empty</span>') + '</div></div>';
  });
  $('strip').innerHTML = h;
}
function drawLive() {
  const t = S.P; let a = 0, b = 0, last = null; for (const k of D.K) { if (k.t > t) break; if (k.v === 'B') a += k.isk; else if (k.v === 'A') b += k.isk; last = k; }
  $('live').textContent = 'We destroyed ' + iskS(a) + ' · lost ' + iskS(b) + (last ? ' · last: ' + last.ship + ' (' + (last.v === 'A' ? 'ours' : last.v === 'B' ? 'enemy' : 'third party') + ')' : '');
  $('clock').innerHTML = E(hm(t, true) + ' EVE · +' + dur(t)).replace(/\d/g, '<i>$&</i>');
}

/* ---------- campaign ---------- */
function renderCampaign() {
  if (!D.nights) { $('camp').hidden = true; $('nights').innerHTML = ''; return; } /* campaign totals are not recorded yet: only the demo shows them */
  $('nights').hidden = false; $('nlegend').hidden = false; const nights = D.nights.concat([['15 Dec', N.iskK, N.iskL]]), K = nights.reduce((t, n) => t + n[1], 0), Lo = nights.reduce((t, n) => t + n[2], 0), mx = Math.max(...nights.map((n) => Math.max(n[1], n[2])));
  $('cbigs').innerHTML = '<div class="big"><b>' + nights.length + '</b><span>fleets run</span></div><div class="big"><b style="color:' + COL.A + '">' + iskS(K) + '</b><span>destroyed in total</span></div><div class="big"><b style="color:' + COL.B + '">' + iskS(Lo) + '</b><span>lost in total · ' + Math.round(100 * K / (K + Lo)) + '% win rate</span></div>';
  $('nights').innerHTML = nights.map((n, i) => '<div class="night' + (i === nights.length - 1 ? ' now' : '') + '"><div class="cols"><i style="height:' + Math.max(3, 96 * n[1] / mx) + 'px;background:' + COL.A + '" title="' + iskS(n[1]) + ' destroyed"></i><i style="height:' + Math.max(3, 96 * n[2] / mx) + 'px;background:' + COL.B + '" title="' + iskS(n[2]) + ' lost"></i></div><span>' + n[0] + (i === nights.length - 1 ? ' (this)' : '') + '</span></div>').join('');
  $('cnote').textContent = 'Demo: four earlier nights are invented. In the real tool each Stand down would add its totals here.';
}

