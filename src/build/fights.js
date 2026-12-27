/* Our hunts: the kills of our server put together into fights, the biggest one large, the rest by day; and the other ways to a report. */
const hopsMemo = new Map();
function hops(i) { let h = hopsMemo.get(i); if (h) return h; h = new Map([[i, 0]]); let q = [i]; for (let d = 1; d <= HOPS; d++) { const nq = []; for (const u of q) for (const v of adj[u]) if (!h.has(v)) { h.set(v, d); nq.push(v); } q = nq; } hopsMemo.set(i, h); return h; }
function group(rows) { /* [id, t, system, isk, loss] by time -> fights, newest first (the map's rule: gaps up to 15 min, up to 2 gate jumps) */
  const fights = [];
  for (const [id, t, sid, isk, loss, , ship] of rows) {
    const s = byId.get(+sid); if (s === undefined) continue;
    const h = hops(s); let f = null;
    for (let k = fights.length - 1; k >= 0 && !f; k--) { const g = fights[k]; if (t - g.t1 > GAP) continue; for (const x of g.sys.keys()) if (h.has(x)) { f = g; break; } }
    if (!f) fights.push(f = { t0: t, t1: t, sys: new Map(), n: 0, lost: 0, won: 0, iskLost: 0, iskWon: 0, top: 0, ship: 0 });
    if (+isk > f.top && SHIPS.has(+ship) && !isPod(ship)) { f.top = +isk; f.ship = +ship; } /* its dearest ship, for the picture */
    f.t1 = Math.max(f.t1, t); f.sys.set(s, (f.sys.get(s) || 0) + 1); f.n++;
    if (loss) { f.iskLost += +isk; if (!isPod(ship)) f.lost++; } else { f.iskWon += +isk; if (!isPod(ship)) f.won++; } /* pods are not ships */
  }
  return fights.reverse();
}
/* 0.17.46: date + time search. Date alone = that whole day; times narrow it; fights overlapping the window are listed. */
function win() {
  const d = $('fD').value, a = $('fA').value, b = $('fB').value; if (!d && !a && !b) return null;
  const day = d || new Date().toISOString().slice(0, 10), t0 = Date.parse(day + 'T' + (a || '00:00') + ':00Z') / 1000; let t1 = Date.parse(day + 'T' + (b || '23:59') + ':59Z') / 1000; if (!(t0 > 0) || !(t1 > 0)) return null; if (t1 < t0) t1 += 86400; return [t0, t1];
}
const fightSys = (f) => [...f.sys].sort((a, b) => b[1] - a[1]).map((x) => x[0]), fightHref = (f) => reportHref(f.t0, f.t1, fightSys(f).map((i) => idOf[i]));
const fightName = (f) => { const n = fightSys(f).map((i) => nameOf[i]); return n.slice(0, 2).join(' + ') + (n.length > 2 ? ' +' + (n.length - 2) : ''); };
const lasted = (f) => { const m = Math.max(1, Math.round((f.t1 - f.t0) / 60)); return m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + ' min'; };
const link = (cls, text, href) => { const a = mk('a', cls, text); a.href = href; return a; };
function fightRow(f) { /* a press unfolds it */
  const li = mk('li'), b = mk('button', 'fight'), n = mk('span', 'dn'), sc = mk('span', 'sc'), w = mk('span', '', String(f.won)), l = mk('em', '', String(f.lost)); b.type = 'button'; b.setAttribute('aria-expanded', 'false');
  n.append(mk('b', '', fightName(f)), mk('small', '', hh(f.t0) + ', ' + lasted(f))); w.setAttribute('aria-label', f.won + ' killed, '); l.setAttribute('aria-label', f.lost + ' lost'); w.setAttribute('role', 'img'); l.setAttribute('role', 'img'); sc.append(w, mk('u', '', '–'), l, mk('small', '', iskText(f.iskWon + f.iskLost))); b.append(pic('dp', f.ship), n, sc);
  b.addEventListener('click', () => {
    const was = b.getAttribute('aria-expanded') === 'true'; for (const o of document.querySelectorAll('.fx')) { o.previousSibling.setAttribute('aria-expanded', 'false'); o.remove(); } if (was) return;
    b.setAttribute('aria-expanded', 'true'); const x = mk('div', 'fx'), t = mk('div', 'dtiles'), names = fightSys(f).map((i) => nameOf[i]);
    for (const [v, c, s] of [[f.iskWon, 'good', 'destroyed'], [f.iskLost, 'bad', 'lost']]) { const d = mk('div'); d.append(mk('b', c, v ? iskText(v) : '0'), mk('span', '', s)); t.append(d); }
    const go = mk('div', 'hrow'), ch = mk('button', 'hb', 'Change systems or time'); ch.type = 'button'; ch.addEventListener('click', () => pick(f)); go.append(link('hb pri', 'Open the report', fightHref(f)), ch);
    x.append(t, mk('p', '', (f.ship ? 'Biggest ship: ' + shipName(f.ship) + '. ' : '') + hh(f.t0) + '–' + hh(f.t1) + ' EVE in ' + names.join(', ') + '.'), go); b.after(x);
  });
  li.append(b); return li;
}
function renderBig() { /* the biggest one of the days chosen */
  const box = $('big'), f = FIGHTS.filter((x) => x.n >= 3 && x.ship).sort((a, b) => b.iskWon + b.iskLost - a.iskWon - a.iskLost)[0]; box.textContent = ''; box.hidden = !f; if (!f) return;
  const p = pic('', f.ship).firstChild, d = mk('div'), sc = mk('div', 'hscore'), r = mk('div', 'r'), a = mk('div'), v = mk('div'); sc.append(document.createTextNode(String(f.won)), mk('i'), mk('b', '', String(f.lost)));
  a.append(sc, document.createTextNode('ships killed and lost')); v.append(mk('div', 'vi', iskBig(f.iskWon)), document.createTextNode('destroyed')); r.append(a, v);
  d.append(mk('div', 'k', 'Biggest hunt of the last ' + DAYS + ' days'), mk('h2', '', fightName(f)), mk('div', 'hwhen', longDay(f.t0) + ', ' + hh(f.t0) + ' to ' + hh(f.t1) + ' EVE'), r, link('hb pri', 'Open the report', fightHref(f))); box.append(p, mk('div', 'sh'), d);
}
function renderDays() {
  $('who').hidden = !HASCORP; press($('who'), [['corp', 'Our corp'], ['alli', 'Alliance']], WHO, (k) => { if (k === WHO) return; WHO = k; try { localStorage.setItem('nbo.build.who', k); } catch (_) { /* storage blocked */ } SHOWALL = false; applyWho(); });
  press($('days'), [[3, '3 days'], [7, '7'], [14, '14']], DAYS, (d) => { if (d !== DAYS) { DAYS = d; SHOWALL = false; loadFights(); } }); [...$('days').children].forEach((b) => b.setAttribute('aria-label', 'The last ' + parseInt(b.textContent, 10) + ' days'));
}
function renderFights() {
  const box = $('fights'), big = FIGHTS.filter((f) => f.n >= 3), shown = SHOWALL || !big.length ? FIGHTS : big, corp = WHO === 'corp' && HASCORP; box.textContent = ''; let day = '', ul = null;
  for (const f of shown.slice(0, 120)) { const d = longDay(f.t0); if (d !== day) { day = d; const h = mk('div', 'day'); h.append(mk('b', '', d)); ul = mk('ul'); box.append(h, ul); } ul.append(fightRow(f)); }
  const hidden = FIGHTS.length - big.length; $('more').hidden = SHOWALL || !big.length || hidden <= 0; $('more').textContent = 'Show ' + many(hidden, 'smaller one');
  $('s1sub').textContent = FIGHTS.length ? '' : 'No fights ' + (corp ? 'with our corp in them' : 'of our alliance') + ' in the last ' + DAYS + ' days.'; renderBig();
}
function applyWho() { /* corp: keep only kills with our corporation on them (as victim, or among our attackers) */
  ROWS = WHO === 'corp' && HASCORP ? ALLROWS.filter((r) => Array.isArray(r[5]) && r[5].includes(CORP)) : ALLROWS;
  FIGHTS = group(ROWS); renderDays(); renderFights();
}
const askFights = async (days) => { const u = (CFG.intelUrl || '').replace(/\/$/, ''); if (!u) throw new Error('no intel server is set on this copy of the page'); const j = await jget(u + '/api/v1/ours?days=' + days, { headers: await intelHead() }); if (!Array.isArray(j.kills)) throw new Error('bad answer'); return j; };
let asked = 0, ALLDAYS = 0; /* how many days ALLROWS holds */
async function loadFights() {
  const my = ++asked, d = DAYS; renderDays(); $('s1err').hidden = true; $('s1sub').textContent = 'Loading…';
  try {
    const j = await askFights(d); if (my !== asked) return; /* other days were pressed meanwhile */
    ALLI = +j.alliance || 0; ALLROWS = j.kills; ALLDAYS = d; HASCORP = j.kills.some((r) => Array.isArray(r[5])); applyWho();
  } catch (e) { if (my !== asked) return; $('fights').textContent = ''; $('s1sub').textContent = ''; $('big').hidden = $('more').hidden = true; const x = $('s1err'); x.hidden = false; if (e && (e.status === 401 || e.status === 403)) { x.textContent = (e.status === 401 ? 'The list of our fights needs your EVE login. Press "Map", log in there, then open this page again.' : 'The list of our fights is for pilots of The Northerners only.') + ' You can still paste a zKillboard link below.'; return; }
    x.textContent = 'Our fights could not be read from the intel server (' + (e && e.message || e) + '). You can still paste a zKillboard link below.'; }
}
/* by date and time: the fights of that time, right under the boxes. The list above stays as it is */
const FOUND = { days: 0, rows: null, seq: 0, tmr: 0 };
async function onRange() {
  const w = win(), box = $('found'), say = $('foundSay'), my = ++FOUND.seq; box.textContent = ''; $('fX').hidden = !w; if (!w) { say.textContent = ''; return; }
  const need = Math.ceil((Date.now() / 1000 - w[0]) / 86400), d = need <= 3 ? 3 : need <= 7 ? 7 : 14; if (need > 14) { say.textContent = 'That is older than the 14 days we list. You can still go on and add the systems yourself.'; return; }
  let rows = ALLDAYS >= d ? ALLROWS : FOUND.days >= d ? FOUND.rows : null;
  if (!rows) { say.textContent = 'Looking…'; try { rows = (await askFights(d)).kills; if (d > FOUND.days) { FOUND.rows = rows; FOUND.days = d; } } catch (e) { if (my === FOUND.seq) say.textContent = (e && (e.status === 401 || e.status === 403) ? 'This needs the EVE login of a pilot of The Northerners' : 'Our fights could not be read just now') + '. You can still go on and add the systems yourself.'; return; } if (my !== FOUND.seq) return; }
  const l = group(rows).filter((f) => f.t1 >= w[0] && f.t0 <= w[1]); say.textContent = l.length ? many(l.length, 'fight') + ' of ours in that time.' : 'No fights of ours in that time. You can still go on and add the systems yourself.'; for (const f of l.slice(0, 40)) box.append(fightRow(f));
}
const zkParse = (str) => { str = String(str || ''); const k = /zkillboard\.com\/kill\/(\d{3,12})/.exec(str) || /^k(\d{3,12})$/.exec(str); if (k) return 'k' + k[1]; const m = /(\d{8})\D+(\d{12})\b/.exec(str); return m ? m[1] + '-' + m[2] : null; };
function pasteGo() { const z = zkParse($('zkin').value), x = $('zkErr'); x.hidden = true; if (!z) { x.hidden = false; x.textContent = 'That is not a zKillboard link. Use a related link (zkillboard.com/related/30003978/202612132000/) or a single kill link (zkillboard.com/kill/140467806/).'; return; } location.href = 'report.html?zk=' + z; }
