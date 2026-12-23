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
  const split = k.drop === null ? '<div class="sub nr" style="margin-top:8px">dropped / destroyed: could not be read</div>' :
    '<div class="tiles">' + tile('Destroyed', k.isk - k.drop, COL.B) + tile('Dropped', k.drop, COL.C) + (k.fit > 0 && k.hull > 0 && k.fit > k.hull ? tile('Modules', k.fit - k.hull) + tile('Ship (est.)', k.hull) : '') + '</div>' + (D.demo ? '<div class="sub">demo split</div>' : '');
  const arr = N.arrive !== null && (D.demo || D.arriveReal) && k.t >= N.arrive ? ' · ' + dur(k.t - N.arrive) + ' after the first bridger' : '', na = k.n || k.at.length;
  return '<div class="vc k">' + (label ? '<div class="kick" style="margin-bottom:10px">' + E(label) + '</div>' : '') +
    '<div class="kgrid"><div class="kship">' + shipPic(k.ship, k.cls, !ours, 'xl', k.sid) + cap(k.ship, k.cls, k.sid) + '</div><div>' + zkChar(k.vid, port(k.vn, 'big vp', k.vid)) + '</div>' +
    '<div class="kwho"><div class="vn">' + zkChar(k.vid, E(k.vn)) + '</div>' + orgs(k) + '<div class="tagline" style="color:' + labc + '">' + E(line) + '</div><div class="sub">' + E(D.sys[k.s]) + ' · ' + hm(k.t, true) + ' EVE' + arr + '</div><div class="sub">' + na + ' attacker' + (na === 1 ? '' : 's') + '</div></div>' +
    '<div class="kisk"><div class="vval">' + iskS(k.isk) + '</div><div class="sub">ISK</div>' + split + '</div></div>' +
    '<div class="vhl">' + hl('FINAL BLOW', k.fbx, k) + hl('TOP DAMAGE', k.top, k) + '</div>' + (other ? '' : '<div class="roast">' + E(ours ? lossLine(k) || k.vn + ' ' + said(k, ROAST_OUCH) : bant(ROAST_KILL, k.vn + k.t)) + '</div>') + (k === N.best ? podBadge(k) : '') + '</div>';
}
/* 0.17.30: bottom right of the kill of the night */
function podBadge(k) { const p = podOf(k, D.K); if (!p) return ''; const pic = !D.demo && !D.lite ? '<img loading="lazy" alt="" src="' + IMG + '/types/670/render?size=64">' : '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="12" rx="6" ry="10" transform="rotate(35 12 12)" fill="#1c2b3c" stroke="#4fd1e8" stroke-width="1.6"/><circle cx="12" cy="12" r="2.4" fill="#ffb454"/></svg>';
  const body = '<span class="pic">' + pic + '</span><span><b>Podded</b><br>' + E(p.imp > 0 ? 'implants ' + iskS(p.imp) : 'no implants priced') + '</span>';
  return '<div class="podrow">' + (p.id && !D.demo ? '<a class="podb" target="_blank" rel="noopener" href="https://zkillboard.com/kill/' + (+p.id) + '/">' + body + '</a>' : '<span class="podb">' + body + '</span>') + '</div>'; }
/* who got a piece: the five hardest hitters on the kill of the night */
function piece(k) { if (!k || k.at.length < 2) return ''; const top = k.at.slice().sort((a, b) => b.dmg - a.dmg).slice(0, 5), max = Math.max(1, top[0].dmg), more = (k.n || k.at.length) - top.length;
  return '<div class="kick">Who got a piece</div>' + top.map((x) => '<div class="prow">' + zkChar(x.id, port(x.n, '', x.id)) + shipPic(x.ship, x.cls, x.foe, '', x.sid) + '<div style="min-width:0">' + zkChar(x.id, '<b>' + E(x.n) + '</b>') + ' <span class="sub">' + E(x.ship) + '</span><div class="pbar" style="width:' + Math.max(2, 100 * x.dmg / max).toFixed(0) + '%"></div></div><div class="r">' + num(x.dmg) + '<div class="sub">' + (k.tdmg ? Math.round(100 * x.dmg / k.tdmg) + '%' : '') + '</div></div></div>').join('') + (more > 0 ? '<div class="sub" style="margin-top:8px">and ' + more + ' more</div>' : ''); }

