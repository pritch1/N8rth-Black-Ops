/* offers: roWarTake, roWarVal, roWarsAt, roWarList, roWarCard */
/* roamwar: battles on the map (0.17.115). Our intel server finds them in the kills as they come in (worker/battles.js): one system, never more than ten quiet minutes, big
   enough in pilots or in ISK. Each opens as a battle report: the report page reads its kills itself, ours from our server and the others from zKillboard and EVE. */
const roHours = (w) => (Date.now() / 1000 - w.b) / 3600, roEve = (t) => new Date(t * 1000).toISOString().slice(11, 16);
function roWarTake(j) { /* [system, first kill, last kill, kills, ships, millions, pilots, capitals lost, capitals there, dearest loss, its worth, [[org, kills, losses], ...], still going on] */
  const l = []; for (const r of Array.isArray(j.list) ? j.list : []) { const i = Array.isArray(r) ? idById.get(+r[0]) : undefined; if (i === undefined || (sHigh[i] && !RO.edge[i]) || !(r[1] <= r[2])) continue; l.push({ i, a: +r[1], b: +r[2], n: +r[3] || 0, ships: +r[4] || 0, isk: +r[5] || 0, pil: +r[6] || 0, caps: +r[7] || 0, big: !!r[8], top: +r[9] || 0, topIsk: +r[10] || 0, org: (Array.isArray(r[11]) ? r[11] : []).filter((o) => Array.isArray(o) && +o[0] > 0), on: !!r[12] && Date.now() / 1000 - r[2] < 1200 }); }
  RO.wars = l; RO.wAt = +j.at || 0;
}
const roWarsAt = (i, h) => RO.wars.filter((w) => w.i === i && roHours(w) < h).sort((a, b) => b.isk - a.isk);
function roWarVal(i) { const l = roWarsAt(i, +RO.cfg.war); if (!l.length) return null; const on = l.some((w) => w.on); const s = l.find((w) => w.on) || l[0]; return [l[0].isk, roIsk(l[0].isk) + (l.length > 1 ? ' +' + (l.length - 1) : '') + ' · ' + roAge(roMins(s.a)), on ? -1 : roMins(l[0].b)]; }
/* a minute on each side; kills without us are asked for too (all=1). The same link as the one on the hunts page */
const roWarHref = (w) => 'report.html?br=' + (w.a - 60) + '-' + (w.b + 60) + '-' + DATA.systems[w.i][0] + '&all=1';
const roLong = (m) => (m < 90 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'); /* 0.17.117: always since it started */
const roWarWhen = (w) => (w.on ? 'Started ' + roLong(roMins(w.a)) + ' ago' : 'Started ' + roAge(roMins(w.a)) + ' ago'), roWarLong = (w) => (w.on ? 'Still going on, last kill ' + (roMins(w.b) < 1 ? 'just now' : roMins(w.b) + ' min ago') + '. ' : 'It lasted ' + roLong(Math.max(1, Math.round((w.b - w.a) / 60))) + '. ');
const roWarWho = (w) => { const k = w.org.slice().sort((a, b) => b[1] - a[1])[0], v = w.org.slice().sort((a, b) => b[2] - a[2]).find((o) => !k || o[0] !== k[0]); return [k, v].filter(Boolean).map((o) => kbName(o[0], '…')).join(' and '); };
function roWarCard(w) {
  const d = el('div', 'rwar' + (w.on ? ' on' : '')), a = el('a', 'btn pri', w.on ? 'Open the report so far' : 'Open battle report'), h = el('div', 'rl'); a.href = roWarHref(w); a.target = '_blank'; a.rel = 'noopener';
  h.append(el('b', '', roIsk(w.isk)), el('span', '', 'ISK destroyed'), el('span', 'here', roWarWhen(w)));
  d.append(h, el('p', '', roWarLong(w) + w.ships + ' ships lost, ' + w.pil + ' pilots or more. ' + roEve(w.a) + ' to ' + roEve(w.b) + ' EVE.'));
  if (w.org.length) d.append(el('p', '', 'Most on it: ' + roWarWho(w) + '.'));
  if (w.top) d.append(el('p', '', 'Most expensive: ' + kbName(w.top, 'Structure') + ', ' + roIsk(w.topIsk) + '.' + (w.caps ? ' Capitals lost: ' + w.caps + '.' : w.big ? ' Capitals were there.' : '')));
  d.append(a); return d;
}
function roWarList() {
  const c = RO.cfg, l = [], far = (w) => { const d = roFar(w.i); return d < 0 ? 999 : d; }, all = RO.wars.filter((w) => roHours(w) < +c.war).sort(c.sort === 'new' ? (a, b) => b.b - a.b : c.sort === 'near' ? (a, b) => far(a) - far(b) || b.isk - a.isk : (a, b) => b.isk - a.isk);
  l.push(roHead('Battles', all.length ? String(all.length) : ''), roSeg([['isk', 'Biggest'], ['new', 'Newest'], ['near', 'Nearest']], c.sort, (k) => { roCfg({ sort: k }); roPanel(); }));
  if (!all.length) { l.push(el('p', 'sub', RO.wErr && !RO.wAt ? 'The battles could not be loaded (' + RO.wErr + ').' : !RO.wAt ? 'Loading…' : 'No battle in low or null in this time.')); return l; }
  const u = el('ul', 'rkl'); for (const w of all.slice(0, 40)) { const b = btn(w.on ? 'two on' : 'two', undefined, () => roPick(w.i)), s = el('span', 's', sName[w.i] + ', ' + roIsk(w.isk)); b.append(s, el('span', 'rtag' + (w.on ? ' on live' : ''), roWarWhen(w)), el('span', 'w', (w.on ? 'Still going on. ' : '') + w.ships + ' ships, ' + w.pil + ' pilots' + (w.caps || w.big ? ', capitals' : '') + (roAway(w.i) ? '. ' + roAway(w.i) : '') + (w.org.length ? '. ' + roWarWho(w) : ''))); const li = el('li'); li.append(b); u.append(li); } l.push(u);
  if (all.length > 40) l.push(el('p', 'sub', 'The first 40 of ' + all.length + '.'));
  l.push(el('p', 'sub', 'A battle: one system, no quiet gap over 10 minutes, and 12 ships with 25 pilots, or 5b ISK. Found every 5 minutes.')); return l;
}
