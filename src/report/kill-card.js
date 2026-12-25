/* The kill card, the podded badge and who got a piece. */
/* ---------- kill card ---------- */
const zkChar = (id, inner) => (id && !D.demo ? '<a class="pl" target="_blank" rel="noopener noreferrer" href="https://zkillboard.com/character/' + (+id) + '/">' + inner + '</a>' : inner);
const shipPic = (ship, cls, foe, size, sid) => (foe ? ico(ship, '', true, size, sid) : ico(ship, cls, false, size, sid));
function hl(tag, x, k) { if (!x) return ''; /* final blow / top damage: ship with its class and name under it, pilot on the corner */
  const share = k.tdmg ? Math.round(100 * x.dmg / k.tdmg) : null;
  return '<div class="hl"><div class="hlpic"><div class="shipbox">' + shipPic(x.ship, x.cls, x.foe, 'hx', x.sid) + (x.id ? zkChar(x.id, port(x.n, '', x.id)) : '') + '</div>' + cap(x.ship, x.cls, x.sid) + '</div><div class="hltx"><span class="tag">' + tag + '</span><div class="nm">' + zkChar(x.id, E(x.n)) + '</div><div class="hld">' + num(x.dmg) + ' <span>damage' + (share === null ? '' : ' · ' + share + '% of the kill') + '</span></div></div></div>'; }
/* the victim's corporation and alliance, each a link to its zKillboard page (names only in the demo) */
const orgLink = (kind, id, name) => (id ? '<a class="org" target="_blank" rel="noopener noreferrer" href="https://zkillboard.com/' + kind + '/' + (+id) + '/">' + E(name) + '</a>' : E(name));
const logo = (dir, id) => (id && !D.demo && !D.lite ? '<img loading="lazy" alt="" src="' + IMG + '/' + dir + '/' + (+id) + '/logo?size=128">' : '');
const orgs = (k) => (k.cid || k.aid ? (k.cid ? '<div class="org2">' + logo('corporations', k.cid) + orgLink('corporation', k.cid, k.cn) + '</div>' : '') + (k.aid ? '<div class="org2">' + logo('alliances', k.aid) + orgLink('alliance', k.aid, k.an) + '</div>' : '') : '<div class="org2">' + E(k.corp) + '</div>');
const tile = (lab, val, col) => '<div class="tile"><b' + (col ? ' style="color:' + col + '"' : '') + '>' + iskS(val) + '</b><span>' + lab + '</span></div>';
function vcard(k, label) {
  const ours = k.v === 'A', other = k.v === 'C';
  const line = ours ? 'Ours. We lost it.' : other ? 'A third party\'s ship' : tagline(k), labc = ours ? COL.B : other ? COL.C : COL.A;
  const split = k.drop === null ? '<div class="sub nr" style="margin-top:8px">' + (D.loot ? 'Reading what dropped…' : 'dropped / destroyed: could not be read') + '</div>' :
    '<div class="tiles">' + tile('Destroyed', k.isk - k.drop, COL.B) + tile('Dropped', k.drop, COL.C) + (k.fit > 0 && k.hull > 0 && k.fit > k.hull ? tile('Modules', k.fit - k.hull) + tile('Ship (est.)', k.hull) : '') + '</div>' + (D.demo ? '<div class="sub">demo split</div>' : '');
  const arr = N.arrive !== null && (D.demo || D.arriveReal) && k.t >= N.arrive ? ' · ' + dur(k.t - N.arrive) + ' after the first bridger' : '', na = k.n || k.at.length;
  return '<div class="vc k">' + (label ? '<div class="kick" style="margin-bottom:10px">' + E(label) + '</div>' : '') +
    '<div class="kgrid"><div class="kship">' + shipPic(k.ship, k.cls, !ours, 'xl', k.sid) + cap(k.ship, k.cls, k.sid) + '</div><div>' + zkChar(k.vid, port(k.vn, 'big vp', k.vid)) + '</div>' +
    '<div class="kwho"><div class="vn">' + zkChar(k.vid, E(k.vn)) + '</div>' + orgs(k) + '<div class="tagline" style="color:' + labc + '">' + E(line) + '</div><div class="sub">' + E(D.sys[k.s]) + ' · ' + hm(k.t, true) + ' EVE' + arr + '</div><div class="sub">' + na + ' attacker' + (na === 1 ? '' : 's') + '</div></div>' +
    '<div class="kisk"><div class="vval">' + iskS(k.isk) + '</div><div class="sub">ISK</div>' + split + '</div></div>' +
    '<div class="vhl">' + hl('FINAL BLOW', k.fbx, k) + hl('TOP DAMAGE', k.top, k) + '</div>' + (other ? '' : '<div class="roast">' + E(ours ? lossLine(k) || k.vn + ' ' + said(k, ROAST_OUCH) : bant(ROAST_KILL, k.vn + k.t)) + '</div>') + (k === N.best ? podBadge(k) : '') + '</div>';
}
/* the fit: what was in the slots, and what of it dropped. The names are asked from EVE when somebody opens it */
const SLOTS = [['High slots', 27, 34], ['Mid slots', 19, 26], ['Low slots', 11, 18], ['Rigs', 92, 99], ['Subsystems', 125, 132]];
function fitBox(k) { const zk = k.id && !D.demo ? '<div class="tools"><a class="btn" target="_blank" rel="noopener noreferrer" href="https://zkillboard.com/kill/' + (+k.id) + '/">Open on zKillboard</a></div>' : ''; return ((k.fi || []).some((x) => x[2]) ? '<details class="fitb" data-fit="' + k.i + '"><summary>Show the fit</summary><div>Reading the names…</div></details>' : D.loot && k.id ? '<div class="sub nr">Reading the fit from EVE…</div>' : '') + zk; }
const isAmmo = (n) => (/ (Script|S|M|L|XL|Missile|Torpedo|Rocket|Bomb|Probe|Paste)$|Cap Booster \d+$/.test(n) ? 1 : 0); /* a crystal, a script or a last round is single too */
async function fitShow(el) {
  const d = D, k = d.K[+el.dataset.fit], box = el.querySelector('div'); if (!k || el.dataset.done) return; el.dataset.done = '1';
  try { await namesFor([...new Set(k.fi.map((x) => x[0]))]); } catch (_) { /* then with numbers */ } if (d !== D || !box.isConnected) return;
  const price = (GOT && GOT.price) || new Map(), nm = (id) => NAMES.get(id) || 'Item ' + id;
  box.innerHTML = SLOTS.map(([t, a, b]) => { /* a gun and its ammunition share a slot: the module is the single, dearer one */
    const bySlot = new Map(); for (const x of k.fi) if (x[2] >= a && x[2] <= b) bySlot.set(x[2], [...(bySlot.get(x[2]) || []), x]);
    const rows = new Map(); for (const [, xs] of [...bySlot].sort((p, q) => p[0] - q[0])) { const [m, c] = xs.sort((p, q) => isAmmo(nm(p[0])) - isAmmo(nm(q[0])) || (p[1] === 1 ? 0 : 1) - (q[1] === 1 ? 0 : 1) || (price.get(q[0]) || 0) - (price.get(p[0]) || 0)), key = m[0] + ':' + (m[3] > 0), e = rows.get(key) || { m, n: 0, c: '' }; e.n++; if (c) e.c = nm(c[0]); rows.set(key, e); }
    return rows.size ? '<h4>' + t + '</h4><ul>' + [...rows.values()].map((e) => '<li' + (e.m[3] > 0 ? ' class="dr"' : '') + '><span>' + (e.n > 1 ? e.n + ' x ' : '') + E(nm(e.m[0])) + (e.c ? '<small>' + E(e.c) + '</small>' : '') + '</span><span>' + (e.m[3] > 0 ? 'dropped ' : '') + (price.get(e.m[0]) * e.n >= 5e5 ? iskS(price.get(e.m[0]) * e.n / 1e6) : '') + '</span></li>').join('') + '</ul>' : ''; }).join('');
}
/* 0.17.30: bottom right of the kill of the night */
function podBadge(k) { const p = podOf(k, D.K); if (!p) return ''; const pic = !D.demo && !D.lite ? '<img loading="lazy" alt="" src="' + IMG + '/types/670/render?size=64">' : '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="12" rx="6" ry="10" transform="rotate(35 12 12)" fill="#1c2b3c" stroke="#4fd1e8" stroke-width="1.6"/><circle cx="12" cy="12" r="2.4" fill="#ffb454"/></svg>';
  const body = '<span class="pic">' + pic + '</span><span><b>Podded</b><br>' + E(p.imp > 0 ? 'implants ' + iskS(p.imp) : D.loot ? 'reading the implants…' : 'no implants priced') + '</span>';
  return '<div class="podrow">' + (p.id && !D.demo ? '<a class="podb" target="_blank" rel="noopener" href="https://zkillboard.com/kill/' + (+p.id) + '/">' + body + '</a>' : '<span class="podb">' + body + '</span>') + '</div>'; }
/* who got a piece: the five hardest hitters on the kill of the night */
function piece(k) { if (!k || k.at.length < 2) return ''; const top = k.at.slice().sort((a, b) => b.dmg - a.dmg).slice(0, 5), max = Math.max(1, top[0].dmg), more = (k.n || k.at.length) - top.length;
  return '<div class="kick">Who got a piece</div>' + top.map((x) => '<div class="prow">' + zkChar(x.id, port(x.n, '', x.id)) + shipPic(x.ship, x.cls, x.foe, '', x.sid) + '<div style="min-width:0">' + zkChar(x.id, '<b>' + E(x.n) + '</b>') + ' <span class="sub">' + E(x.ship) + '</span><div class="pbar" style="width:' + Math.max(2, 100 * x.dmg / max).toFixed(0) + '%"></div></div><div class="r">' + num(x.dmg) + '<div class="sub">' + (k.tdmg ? Math.round(100 * x.dmg / k.tdmg) + '%' : '') + '</div></div></div>').join('') + (more > 0 ? '<div class="sub" style="margin-top:8px">and ' + more + ' more</div>' : ''); }

