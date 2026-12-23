/* The totals and bests worked out from the fight, and the result at the top. */
/* ---------- numbers ---------- */
function changOf(wins) { /* the pilot on the most kills (any attacker on the killmail counts) */
  const m = new Map();
  for (const k of wins) for (const x of k.at || []) { if (x.foe) continue; const key = x.id || x.n, e = m.get(key) || { x, kills: 0, dmg: 0 }; e.kills++; e.dmg += x.dmg || 0; m.set(key, e); }
  const top = [...m.values()].filter((e) => e.kills > 1).sort((a, b) => b.kills - a.kills || b.dmg - a.dmg)[0];
  if (!top) return null;
  const p = D.P.find((q) => (top.x.id && q.id === top.x.id) || q.n === top.x.n) || top.x;
  return { n: top.x.n, ship: p.ship || top.x.ship || '', cls: p.cls || '', sid: p.sid || top.x.sid || 0, kills: top.kills, dmg: top.dmg };
}
function derive() {
  const wins = D.K.filter((k) => k.v === 'B'), losses = D.K.filter((k) => k.v === 'A'), other = D.K.filter((k) => k.v === 'C'), sum = (a, f) => a.reduce((t, k) => t + f(k), 0);
  const iskK = sum(wins, (k) => k.isk), iskL = sum(losses, (k) => k.isk), eff = iskK + iskL > 0 ? Math.round(100 * iskK / (iskK + iskL)) : 0;
  let kk = 0, ll = 0, everBehind = false, lastBehind = null; for (const k of D.K) { if (k.v === 'B') kk += k.isk; else if (k.v === 'A') ll += k.isk; if (kk - ll < 0) { everBehind = true; lastBehind = k.t; } }
  const bo = D.P.filter((p) => p.cls === 'Black Ops'), cyno = D.P.filter((p) => p.cls === 'Force Recon Ship'), hit = D.P.filter((p) => p.dmg > 0), totDmg = sum(D.P, (p) => p.dmg), by = (a, f) => a.slice().sort(f);
  const firstKill = wins.length ? wins[0].t : null;
  N = { wins, losses, other, iskK, iskL, eff, everBehind, lastBehind, bo, cyno, hit, totDmg, firstKill, arrive: D.arrive,
    best: by(wins, (a, b) => b.isk - a.isk)[0] || null, ouch: by(losses, (a, b) => b.isk - a.isk)[0] || null, biggest: by(D.K, (a, b) => b.isk - a.isk)[0] || null,
    bestDrop: D.dropsKnown ? by(wins.filter((k) => k.bi), (a, b) => b.bi.isk - a.bi.isk)[0] || null : null, drops: D.dropsKnown ? sum(wins, (k) => k.drop) : null,
    topDmg: by(hit, (a, b) => b.dmg - a.dmg)[0] || null, spoon: hit.length > 1 ? by(hit, (a, b) => a.dmg - b.dmg)[0] : null, topFb: by(D.P.filter((p) => p.fb > 0), (a, b) => b.fb - a.fb)[0] || null, chang: changOf(wins),
    t0: D.K.length ? D.K[0].t : 0, t1: D.K.length ? D.K[D.K.length - 1].t : D.end };
}
const sysAt = (t) => { let s = 0; for (const r of D.route) if (r[0] !== null && t >= r[0]) s = r[1]; return s; };
const mainSys = () => { const c = new Map(); for (const k of D.K) c.set(k.s, (c.get(k.s) || 0) + 1); const m = [...c.entries()].sort((a, b) => b[1] - a[1])[0]; return D.sys[m ? m[0] : 0] || '?'; };

/* ---------- hero ---------- */
function renderHero() {
  const ms = mainSys(); $('kick').textContent = dayTxt() + ' · ' + hm(0) + '–' + hm(D.end) + ' EVE · ' + D.sys.slice(0, 3).map(E).join(' → ').replace(/&amp;/g, '&') + (D.sys.length > 3 ? ' +' + (D.sys.length - 3) : '') + (D.demo ? ' (DEMO)' : '');
  const e = N.eff, nW = N.wins.length;
  const bo = D.K.some((k) => k.cls === 'Black Ops' || (k.at || []).some((a) => a.cls === 'Black Ops')), pk = (kind) => bant(PUN[kind](ms, bo), ms + D.T0); /* 0.17.56: Black Ops puns only when a Black Ops was on a kill */
  $('heroH').textContent = !D.K.length ? pk('quiet') : !nW ? pk('bad') : e >= 75 ? pk('big') : e >= 55 ? pk('win') : e >= 45 ? pk('brawl') : pk('bad');
  let deck;
  if (!D.K.length) deck = 'No kills were recorded for this fleet.';
  else if (D.demo || D.arriveReal) deck = 'The first bridger landed, ' + dur(N.firstKill - N.arrive) + ' later the first enemy ship went up. ' + N.best.ship + ' (' + iskS(N.best.isk) + ') was the best kill; ' + (N.everBehind ? 'it was a swingy one.' : 'we never trailed on ISK.');
  else deck = D.K.length + ' ship' + (D.K.length === 1 ? '' : 's') + ' died. ' + (N.best ? N.best.ship + ' (' + iskS(N.best.isk) + ') was our best kill; ' + (N.everBehind ? 'the ISK lead swung back and forth.' : 'we never trailed on ISK.') : 'None of them were enemy ships.');
  $('deck').textContent = deck;
  $('bigs').innerHTML = '<div class="big"><b style="color:' + COL.A + '">' + iskS(N.iskK) + '</b><span>destroyed · ' + nW + ' ship' + (nW === 1 ? '' : 's') + '</span></div><div class="big"><b style="color:' + COL.B + '">' + iskS(N.iskL) + '</b><span>lost · ' + N.losses.length + ' ship' + (N.losses.length === 1 ? '' : 's') + '</span></div><div class="big"><b>' + e + '%</b><span>ISK win rate</span></div>';
  $('effbar').innerHTML = '<i style="width:' + e + '%;background:' + COL.A + '"></i><i style="width:' + (100 - e) + '%;background:' + COL.B + '"></i>';
}

