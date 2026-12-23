/* The invented DEMO fight. */
/* ---------- DEMO fight (invented) ---------- */
function mkDemo() {
  const T0 = Date.UTC(2026, 11, 15, 22, 10, 0) / 1000, R = rng(20261215), sys = ['DEMO-1', 'DEMO-2', 'DEMO-3'];
  const route = [[0, 0, 'entry'], [4, 1, 'bridge'], [17, 2, 'gate']];
  const P = [
    ['Bridger 1', 'Redeemer', 'Black Ops', 0, 29, null], ['Bridger 2', 'Widow', 'Black Ops', 0, 14.5, 14.5], ['Bridger 3', 'Sin', 'Black Ops', 2, 30, null],
    ['Cyno 1', 'Falcon', 'Force Recon Ship', 0, 18, 18], ['Cyno 2', 'Rapier', 'Force Recon Ship', 0, 30, null],
    ['Bomber 1', 'Hound', 'Stealth Bomber', 3, 9, 9], ['Bomber 2', 'Manticore', 'Stealth Bomber', 3, 11, 11], ['Bomber 3', 'Nemesis', 'Stealth Bomber', 3, 25, null], ['Bomber 4', 'Purifier', 'Stealth Bomber', 3, 26, null],
  ].map(([n, ship, cls, j, l, d]) => ({ n, ship, cls, j, l, d, dmg: 0, fb: 0, kills: 0, id: 0, sid: 0 }));
  const K = [
    [5.2, 1, 'B', 'Muninn', 190], [6.0, 1, 'B', 'Scimitar', 240], [7.5, 1, 'B', 'Cerberus', 160], [8.1, 1, 'B', 'Muninn', 190],
    [9.0, 1, 'A', 'Hound', 38], [9.5, 1, 'B', 'Zealot', 110], [11.0, 1, 'A', 'Manticore', 42], [12.2, 1, 'B', 'Basilisk', 260],
    [13.0, 1, 'B', 'Guardian', 230], [14.0, 1, 'B', 'Sleipnir', 280], [14.5, 1, 'A', 'Widow', 1180], [16.1, 1, 'B', 'Eagle', 150],
    [18.0, 2, 'A', 'Falcon', 215], [19.4, 2, 'B', 'Ishtar', 140], [21.0, 2, 'B', 'Curse', 130], [24.5, 2, 'B', 'Moros', 1900],
  ].map(([t, s, v, ship, isk, who], i) => ({ i, t, s, v, ship, sid: 0, isk, drop: Math.round(isk * (0.3 + R() * 0.3)), at: [], vid: 0 }));
  for (const k of K) if (k.v === 'B') k.bi = { id: 0, qty: 1, name: k.ship === 'Moros' ? 'Demo siege module' : 'Demo module', mg: 5, isk: Math.round(k.drop * 0.4) };
  for (const k of K) if (k.ship === 'Moros') { k.pod = { imp: 1320, id: 0 }; k.cyno = true; }
  const foes = ['Sleipnir', 'Muninn', 'Cerberus', 'Guardian']; let en = 0;
  for (const k of K) {
    if (k.v === 'A') { const vp = P.find((p) => p.ship === k.ship); k.vn = vp.n; k.cls = vp.cls; k.corp = 'The Northerners (demo)'; const n = 3 + Math.floor(R() * 3); let tot = 0; const w = []; for (let a = 0; a < n; a++) { w.push(0.4 + R()); tot += w[a]; } const base = 12000 + k.isk * 20; for (let a = 0; a < n; a++) k.at.push({ n: 'Enemy ' + (++en), ship: foes[Math.floor(R() * foes.length)], sid: 0, dmg: Math.round(base * w[a] / tot), foe: true, id: 0 }); }
    else { k.vn = 'Rival ' + String(k.i + 1).padStart(2, '0'); k.cls = ''; k.corp = 'Demo Alliance B'; const elig = P.filter((p) => p.cls !== 'Force Recon Ship' && p.j <= k.t && (p.d === null ? k.t < p.l : k.t < p.d)); const n = Math.min(elig.length, 3 + Math.floor(R() * 3)); const pick = elig.slice().sort(() => R() - 0.5).slice(0, n); let tot = 0; const w = pick.map(() => { const x = 0.3 + R() * R() * 2; tot += x; return x; }); const base = 14000 + k.isk * 45; pick.forEach((p, a) => { k.at.push({ n: p.n, ship: p.ship, sid: 0, cls: p.cls, dmg: Math.round(base * w[a] / tot), p, foe: false, id: 0 }); }); }
    k.at.sort((a, b) => b.dmg - a.dmg); k.top = k.at[0]; k.fbx = k.at[Math.floor(R() * k.at.length)]; k.tdmg = k.at.reduce((t, x) => t + x.dmg, 0);
    if (k.v === 'B') for (const x of k.at) { x.p.dmg += x.dmg; x.p.kills++; if (x === k.fbx) x.p.fb++; }
  }
  return { demo: true, T0, sys, route, P, K, end: 31, fleet: true, arrive: Math.min(...P.filter((p) => p.cls === 'Black Ops').map((p) => Math.max(p.j, 4))), arriveReal: true, fuelIsk: 31, fuelUnits: 2640,
    nights: [['9 Dec', 2100, 1650], ['11 Dec', 1480, 2210], ['13 Dec', 3050, 900], ['14 Dec', 880, 760]], dropsKnown: true, ours: 0, repId: '', link: '' };
}

