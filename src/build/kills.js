/* The kills behind one counter: a long list by day, and a kill card that unfolds: who lost what, who of ours was on it, and how much. */
const KL = { i: 0, loss: false, sort: 'new', kills: [], cap: false, seq: 0 };
const KILL_CAP = 400, mineOf = (k) => k[7] || [k[6].length, k[6].reduce((s, p) => s + p[2], 0)], /* how many of ours, and their damage */ share = (d, all) => (all > 0 ? (100 * d / all).toFixed(1) : '0') + '%', nameOr = (id, no) => NAMES.get(+id) || (id ? no : '');
const sysOf = (id) => (byId.has(+id) ? nameOf[byId.get(+id)] : 'System ' + id), victim = (k) => nameOr(k[5][0], 'Pilot ' + k[5][0]) || nameOr(k[5][1], 'Corporation ' + k[5][1]) || 'Nobody';
function klRange() { const now = Math.floor(Date.now() / 1000); if (CP.per !== 'c') return [Math.floor(CP.data.at / 1000) - CP.per * DAY, now]; const c = CP.camp; return [dayNo(c.from) * DAY, c.to ? Math.min(now, (dayNo(c.to) + 1) * DAY - 1) : now]; }
function klOpen(i, loss) { KL.i = i; KL.loss = !!loss; KL.sort = i === POD_I ? 'isk' : 'new'; show('kl'); klLoad(); }
function klHead() {
  const c = CLASSES[KL.i], s = campSum(CP.per, CP.who).cls[KL.i], l = KL.loss, whole = KL.kills.length && !KL.cap && klRange()[0] >= Date.now() / 1000 - 89 * DAY, n = whole ? KL.kills.length : s[l ? 1 : 0], isk = whole ? KL.kills.reduce((t, k) => t + k[3], 0) : s[l ? 3 : 2], other = s[l ? 0 : 1];
  $('klH').textContent = count(n) + ' ' + lower(c, n) + (l ? ' lost' : ''); $('klSum').textContent = n ? iskBig(isk) : ''; $('kl').classList.toggle('loss', l); $('klSub').textContent = perText() + (CP.who === 'alli' ? ', the whole alliance' : '');
  press($('klSide'), [[false, 'Killed ' + count(l ? other : n)], [true, 'Lost ' + count(l ? n : other)]], l, (v) => { if (v !== KL.loss) { KL.loss = v; klLoad(); } }); press($('klSort'), [['new', 'Newest'], ['isk', 'Biggest']], KL.sort, (v) => { KL.sort = v; klDraw(); });
}
async function klLoad() {
  const my = ++KL.seq, c = CLASSES[KL.i], [from, to] = klRange(), ids = [...SHIPS].filter(([, x]) => c.indexOf(x[1], 4) > 0).map(([id]) => id), say = $('klSay'), u = (CFG.intelUrl || '').replace(/\/$/, '');
  KL.kills = []; KL.cap = false; klHead(); $('klList').textContent = ''; $('klTop').hidden = true; say.hidden = false; say.textContent = 'Loading…';
  try {
    const j = await jget(u + '/api/v1/ours/kills?ships=' + ids.join() + '&from=' + from + '&to=' + to + '&who=' + CP.who + '&loss=' + (KL.loss ? 1 : 0) + (KL.i === POD_I ? '&by=isk' : ''), { headers: await intelHead() }); if (my !== KL.seq) return; if (!Array.isArray(j.kills)) throw new Error('bad answer');
    KL.kills = j.kills.filter((k) => k[1] >= from && k[1] <= to); KL.cap = j.kills.length >= KILL_CAP;
  } catch (e) { if (my !== KL.seq) return; say.textContent = e && e.status === 429 ? 'Too many lists were asked for just now. Try again later.' : 'The kills could not be read from the intel server (' + (e && e.message || e) + ').'; return; }
  const old = CP.who === 'alli' && CP.per === 'c' && from < Date.now() / 1000 - 90 * DAY; say.textContent = !KL.kills.length ? 'Nothing here in this time.' : KL.cap ? (KL.i === POD_I ? 'The ' + KILL_CAP + ' dearest are listed.' : 'The newest ' + KILL_CAP + ' are listed.') : old ? 'Kills older than 90 days are counted, but no longer listed.' : ''; say.hidden = !say.textContent;
  klHead(); klDraw(); await namesFor(KL.kills.flatMap((k) => [k[5][0] || k[5][1]])); if (my === KL.seq) klNames();
}
function klNames() { for (const e of $('kl').querySelectorAll('[data-who]')) { const n = NAMES.get(+e.dataset.who); if (n) e.textContent = n; } } /* the list stands before the names come */
const whoEl = (tag, cls, id, no) => { const e = mk(tag, cls, nameOr(id, no) || no); if (id) e.dataset.who = id; return e; };
function klDraw() {
  const box = $('klList'), ks = [...KL.kills].sort((a, b) => (KL.sort === 'new' ? b[1] - a[1] : b[3] - a[3])), top = [...KL.kills].sort((a, b) => b[3] - a[3])[0], sums = new Map(); box.textContent = '';
  for (const k of ks) { const d = longDay(k[1]), e = sums.get(d) || [0, 0]; e[0]++; e[1] += k[3]; sums.set(d, e); }
  let day = '', ul = null; for (const k of ks) { const d = longDay(k[1]); if (!ul || (KL.sort === 'new' && d !== day)) { day = d; if (KL.sort === 'new') { const h = mk('div', 'day'); h.append(mk('b', '', d), mk('span', '', sums.get(d)[0] + ' for ' + iskBig(sums.get(d)[1]))); box.append(h); } ul = mk('ul'); box.append(ul); } ul.append(klRow(k)); }
  const t = $('klTop'); t.hidden = !top || KL.kills.length < 2; if (t.hidden) return; t.textContent = ''; t.className = 'card' + (KL.loss ? ' l' : '');
  const tx = mk('span', 'tx'), w = mk('span'), at = mk('span'); at.append(document.createTextNode(sysOf(top[2]) + ', ' + longDay(top[1]))); const nm = mk('span', 'w', shipName(top[5][3]) + ', '); nm.append(whoEl('span', '', top[5][0] || top[5][1], victim(top)));
  w.append(mk('span', 'v', iskBig(top[3])), mk('br'), nm, mk('br'), at); tx.append(mk('span', 'hd', KL.loss ? 'The costliest' : 'The big one'), w); t.append(tx, pic('pc', top[5][3]));
  t.onclick = () => { const r = box.querySelector('[data-k="' + top[0] + '"]'); if (r.getAttribute('aria-expanded') !== 'true') r.click(); r.scrollIntoView({ block: 'start' }); r.focus({ preventScroll: true }); };
}
function klRow(k) {
  const li = mk('li'), b = mk('button', 'row'), n = mk('span', 'dn'), s = mk('small'), d = mk('span', 'di', iskBig(k[3])); b.type = 'button'; b.dataset.k = k[0]; b.setAttribute('aria-expanded', 'false');
  s.append(whoEl('span', '', k[5][0] || k[5][1], victim(k)), document.createTextNode(', ' + sysOf(k[2]) + ', ' + (KL.sort === 'new' ? hh(k[1]) : longDay(k[1])))); n.append(mk('b', '', shipName(k[5][3])), s); d.append(mk('small', '', KL.loss ? many(k[4], 'pilot') : mineOf(k)[0] + ' of ours')); b.append(pic('dp', k[5][3]), n, d);
  b.addEventListener('click', () => { const was = b.getAttribute('aria-expanded') === 'true'; for (const o of $('klList').querySelectorAll('.kc')) { o.previousSibling.setAttribute('aria-expanded', 'false'); o.remove(); } if (was) return; b.setAttribute('aria-expanded', 'true'); b.after(killCard(k)); });
  li.append(b); return li;
}
function killCard(k) {
  const [id, t, sid, isk, n, v, ps] = k, f = HULL.get(+v[3]), x = mk('div', 'kc'), kp = mk('div', 'kp'), box = mk('div', 'in'), kt = mk('div', 'kt'), a = mk('div'), b = mk('div'), org = mk('div'), [ours, mine] = mineOf(k);
  kp.append(pic('', v[3]).firstChild); if (FACT[f]) { const c = mk('img', 'crest0'); c.alt = FACT[f][0]; c.src = 'art/f' + f + '.png'; kp.append(c); }
  org.append(whoEl('span', '', v[1], 'Corporation ' + v[1])); if (v[2]) org.append(document.createTextNode(', '), whoEl('span', '', v[2], 'Alliance ' + v[2]));
  a.append(whoEl('div', 'vn', v[0] || v[1], victim(k)), org, mk('div', '', sysOf(sid) + ', ' + longDay(t) + ', ' + hh(t) + ' EVE')); b.append(mk('div', 'vi', iskBig(isk)), document.createTextNode('ISK')); kt.append(a, b);
  const ul = mk('ul', 'w'), row = (p) => { const li = mk('li'), dn = mk('span', 'dn'), nm = mk('b'), d = mk('span', 'di', count(p[2])); nm.append(whoEl('span', '', p[0], p[0] ? 'Pilot ' + p[0] : 'No pilot')); if (p[3]) nm.append(mk('span', 'fbt', 'Final blow')); dn.append(nm, mk('small', '', p[1] ? shipName(p[1]) : 'Ship not known')); d.append(mk('small', '', share(p[2], v[4]))); li.append(pic('dp', SHIPS.has(+p[1]) ? p[1] : 0), dn, d); return li; };
  for (const p of ps.slice(0, 5)) ul.append(row(p));
  const go = mk('div', 'hrow'), out = (cls, text, href) => { const l = link(cls, text, href); l.target = '_blank'; l.rel = 'noopener'; return l; };
  if (ps.length > 5) { const all = mk('button', 'hb', ours > ps.length ? 'Show the top ' + ps.length : 'Show all ' + ps.length); all.type = 'button'; all.addEventListener('click', () => { for (const p of ps.slice(5)) ul.append(row(p)); const first = ul.children[5]; first.tabIndex = -1; first.focus({ preventScroll: true }); all.remove(); }); go.append(all); }
  go.append(link('hb pri', 'The battle report', reportHref(t - 1800, t + 1800, [sid])), out('hb', 'zKillboard', 'https://zkillboard.com/kill/' + id + '/'));
  box.append(kt, mk('h3', '', KL.loss ? 'Who did it' : 'Who of ours was on it'), mk('div', 'dsub', KL.loss ? (n > ps.length ? 'The ' + ps.length + ' with the most damage, of ' + n + ' pilots' : many(n, 'pilot')) : ours + ' of ' + many(n, 'pilot') + ', ' + count(mine) + ' damage, ' + share(mine, v[4]) + ' of the kill'), ul, go); x.append(kp, box);
  namesFor([...v.slice(0, 3), ...ps.map((p) => p[0])]).then(klNames); return x;
}
