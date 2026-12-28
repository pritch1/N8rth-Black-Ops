/* The campaign: its name and end (kept by the relay), the counters per ship class (added up by the intel server), and the form FC and Admin set it with. */
const CLASSES = [ /* key, name, one, EVE's class symbol, EVE's own ship groups. The first twelve can be the target of a campaign: the relay knows these keys */
  ['blops', 'Black Ops', 'Black Ops', 'battleship', 'Black Ops'], ['bomber', 'Bombers', 'bomber', 'frigate', 'Stealth Bomber'], ['recon', 'Recons', 'recon', 'cruiser', 'Force Recon Ship', 'Combat Recon Ship'],
  ['dread', 'Dreadnoughts', 'dreadnought', 'capital', 'Dreadnought', 'Lancer Dreadnought'], ['carrier', 'Carriers', 'carrier', 'supercapital', 'Carrier'], ['fax', 'Force Auxiliaries', 'Force Auxiliary', 'fax', 'Force Auxiliary'],
  ['super', 'Supercarriers', 'supercarrier', 'supercarrier', 'Supercarrier'], ['titan', 'Titans', 'Titan', 'titan', 'Titan'], ['rorqual', 'Rorquals', 'Rorqual', 'industrialcommand', 'Capital Industrial Ship'],
  ['freighter', 'Freighters', 'freighter', 'freighter', 'Freighter'], ['jf', 'Jump Freighters', 'Jump Freighter', 'freighter', 'Jump Freighter'], ['hauler', 'Haulers', 'hauler', 'industrial', 'Hauler', 'Blockade Runner', 'Deep Space Transport'],
  ['marauder', 'Marauders', 'marauder', 'battleship', 'Marauder'], ['bs', 'Battleships', 'battleship', 'battleship', 'Battleship'], ['command', 'Command Ships', 'command ship', 'battlecruiser', 'Command Ship'],
  ['abc', 'Attack Battlecruisers', 'attack battlecruiser', 'battlecruiser', 'Attack Battlecruiser'], ['bc', 'Battlecruisers', 'battlecruiser', 'battlecruiser', 'Combat Battlecruiser'], ['t3c', 'Strategic Cruisers', 'strategic cruiser', 'cruiser', 'Strategic Cruiser'],
  ['hac', 'Heavy Assault Cruisers', 'heavy assault cruiser', 'cruiser', 'Heavy Assault Cruiser'], ['hic', 'Heavy Interdictors', 'heavy interdictor', 'cruiser', 'Heavy Interdiction Cruiser'], ['logi', 'Logistics', 'logistics cruiser', 'cruiser', 'Logistics'],
  ['cruiser', 'Cruisers', 'cruiser', 'cruiser', 'Cruiser', 'Flag Cruiser'], ['dictor', 'Interdictors', 'interdictor', 'destroyer', 'Interdictor'], ['cd', 'Command Destroyers', 'command destroyer', 'destroyer', 'Command Destroyer'],
  ['t3d', 'Tactical Destroyers', 'tactical destroyer', 'destroyer', 'Tactical Destroyer'], ['destroyer', 'Destroyers', 'destroyer', 'destroyer', 'Destroyer'], ['covops', 'Covert Ops', 'covert ops', 'frigate', 'Covert Ops'],
  ['ceptor', 'Interceptors', 'interceptor', 'frigate', 'Interceptor'], ['af', 'Assault Frigates', 'assault frigate', 'frigate', 'Assault Frigate'], ['eaf', 'Electronic Attack Ships', 'electronic attack ship', 'frigate', 'Electronic Attack Ship'],
  ['logifrig', 'Logistics Frigates', 'logistics frigate', 'frigate', 'Logistics Frigate'], ['expfrig', 'Expedition Frigates', 'expedition frigate', 'frigate', 'Expedition Frigate'], ['frigate', 'Frigates', 'frigate', 'frigate', 'Frigate', 'Prototype Exploration Ship'],
  ['corvette', 'Corvettes', 'corvette', 'rookie', 'Corvette'], ['mining', 'Mining Ships', 'mining ship', 'miningbarge', 'Mining Barge', 'Exhumer', 'Industrial Command Ship', 'Expedition Command Ship'], ['shuttle', 'Shuttles', 'shuttle', 'shuttle', 'Shuttle'],
  ['pod', 'Pods', 'pod', 'capsule', 'Capsule']];
const GOALS = CLASSES.slice(0, 12), POD_I = CLASSES.length - 1, GOLDPOD = 33328, BIG = 9, SHORT = { eaf: 'Electronic Attack', abc: 'Attack BCs', cd: 'Command Destr.', t3d: 'Tactical Destr.' }; /* GOLDPOD: the pod of somebody with the golden implants (Genolution Auroral). BIG: how many classes get a large tile */
const lower = (c, n) => (n === 1 ? c[2] : /^(Black|Force|Titan|Rorq|Jump)/.test(c[1]) ? c[1] : c[1].toLowerCase()), whatName = (w, n) => (w === 'isk' ? 'billion ISK' : lower(CLASSES.find((c) => c[0] === w) || CLASSES[0], n));
const ALLI_FROM = 1797292800; /* 15 December 2026: before it only our corporation's kills were collected */
const DAY = 86400, dayNo = (s) => Date.parse(s + 'T00:00:00Z') / 1000 / DAY, today = () => Math.floor(Date.now() / 1000 / DAY), isoDay = (n) => new Date(n * DAY * 1000).toISOString().slice(0, 10), dayText = (s) => longDay(dayNo(s) * DAY);
/* camp: the named campaign or null; edit: may this pilot set it; own: its counters; data: the counters of 7, 30 and 90 days; per: 'c' (the campaign), 7, 30 or 90 */
const CP = { data: null, own: null, camp: null, edit: false, who: 'corp', per: 30, busy: true, all: false }; /* all: every class is shown */
const campKey = () => (CP.camp ? CP.camp.name + CP.camp.from : '');
function campChoice() { /* what was looked at last; a campaign that is new here comes first */
  let o = {}; try { o = JSON.parse(localStorage.getItem('nbo.camp') || '{}') || {}; } catch (_) { /* storage blocked */ }
  CP.who = o.who === 'alli' ? 'alli' : 'corp'; CP.per = [7, 30, 90].includes(o.per) ? o.per : [7, 90].includes(o.days) ? o.days : 30; if (CP.camp && (o.per === 'c' || o.c !== campKey())) CP.per = 'c';
}
function campKeep() { try { localStorage.setItem('nbo.camp', JSON.stringify({ who: CP.who, per: CP.per, c: campKey() })); } catch (_) { /* storage blocked */ } }
function campSum(per, who) { /* {k, l} ships, pods and ISK, and per class [killed, lost, ISK killed, ISK lost]; gold: golden pods killed; top: the dearest pod killed (null: not known, from an older server or for days put away long ago) */
  const age = { 7: 0, 30: 1, 90: 2 }[per], z = () => ({ n: 0, pods: 0, isk: 0 }), s = { k: z(), l: z(), cls: CLASSES.map(() => [0, 0, 0, 0]), gold: 0, top: 0 }, rows = (per === 'c' ? CP.own && CP.own.rows : CP.data && CP.data.rows) || [];
  for (const [a, loss, ship, mine, n, isk, top] of rows) { if (a > age || (who === 'corp' && !mine)) continue; const g = (SHIPS.get(+ship) || [])[1], t = loss ? s.l : s.k; t.isk += isk; if (g === 'Capsule') { t.pods += n; if (!loss) { if (s.top !== null) s.top = top == null ? null : Math.max(s.top, top); if (+ship === GOLDPOD) s.gold += n; } } else if (g) t.n += n; /* structures and the like: their ISK only */ const i = CLASSES.findIndex((c) => c.indexOf(g, 4) > 0); if (i >= 0) { s.cls[i][loss ? 1 : 0] += n; s.cls[i][loss ? 3 : 2] += isk; } }
  return s;
}
const campDates = () => { const c = CP.camp, now = today(); return dayNo(c.from) > now ? 'Starts on ' + dayText(c.from) : c.to ? dayText(c.from) + ' to ' + dayText(c.to) : 'Since ' + dayText(c.from); };
const perText = () => (CP.per === 'c' ? CP.camp.name + ', ' + campDates().replace(/^S/, 's') : 'The last ' + CP.per + ' days');
function goalRender() { /* the countdown: days left, or what is still to go. Always our corporation's own kills */
  const box = $('campGoal'), c = CP.camp; box.hidden = CP.per !== 'c'; if (box.hidden) return; let n, t, s, p;
  if (c.to) { const a = dayNo(c.from), z = dayNo(c.to), now = today(), left = z - now; n = Math.max(0, now < a ? a - now : left); t = now < a ? (n === 1 ? 'day to the start' : 'days to the start') : left < 0 ? 'It is over' : left === 0 ? 'Last day' : left === 1 ? 'day left' : 'days left'; s = dayText(c.from) + ' to ' + dayText(c.to); p = (now - a + 1) / (z - a + 1); }
  else { const isk = c.what === 'isk', sum = campSum('c', 'corp'), done = isk ? Math.floor(sum.k.isk / 1e9) : sum.cls[Math.max(0, CLASSES.findIndex((x) => x[0] === c.what))][0]; n = Math.max(0, c.goal - done); t = n ? whatName(c.what, n) + ' to go' : 'Target reached'; s = count(done) + ' of ' + count(c.goal) + (n ? '' : ' ' + whatName(c.what, c.goal)) + ' down' + (CP.who === 'alli' ? ' by our corp' : ''); p = done / c.goal; }
  $('goalN').textContent = count(n); $('goalT').textContent = t; $('goalS').textContent = s; $('goalB').style.width = 100 * Math.max(0, Math.min(1, p)) + '%';
}
/* ---------- 0.17.110: what we killed, every class ---------- */
function tileOrder(cls) { /* the owner's rule (28 Dec 2026): the most ISK destroyed first, then the most ships; a titan or supercarrier we killed always comes first and pushes out the last. [large tiles, the others]; a class we only lost never gets a large one */
  const top = (i) => (cls[i][0] ? ['titan', 'super'].indexOf(CLASSES[i][0]) + 1 || 3 : 3), l = CLASSES.map((_, i) => i).filter((i) => i !== POD_I && (cls[i][0] || cls[i][1])).sort((a, b) => top(a) - top(b) || cls[b][2] - cls[a][2] || cls[b][0] - cls[a][0] || cls[b][1] - cls[a][1] || a - b), big = l.filter((i) => cls[i][0]).slice(0, BIG);
  return [big, l.filter((i) => !big.includes(i))];
}
function tile(i, v, small) { /* v: [killed, lost, ISK killed]. The symbol is a mask, so it takes any colour */
  const c = CLASSES[i], li = mk('li'), b = mk('button'), ic = mk('span', 'ic'), x = mk('span', 'xs'); b.type = 'button'; b.dataset.c = c[0]; ic.style.setProperty('--m', 'url("art/c' + c[3] + '.png")'); ic.setAttribute('aria-hidden', 'true');
  const name = mk('span', 'c', small && SHORT[c[0]] || c[1]); if (small && SHORT[c[0]]) b.setAttribute('aria-label', count(v[0]) + ' ' + c[1] + (v[2] >= 5e5 ? ', ' + iskBig(v[2]) : '') + (v[1] ? ', ' + count(v[1]) + ' lost' : ''));
  if (v[2] >= 5e5) x.append(mk('span', 'v', iskBig(v[2]))); if (v[1]) x.append(mk('span', 'x', count(v[1]) + ' lost')); b.append(ic, mk('span', 'n', count(v[0])), name); if (x.firstChild) b.append(x);
  b.addEventListener('click', () => klOpen(i, !v[0])); li.append(b); return li;
}
function podTile(s) { /* pods are no ships, but a dear one is a trophy: always in view. The golden one stands in front when we killed one in this time */
  const [k, l, isk] = s.cls[POD_I], li = mk('li', 'pd'), b = mk('button'), a = mk('span', 'pl'), p = mk('span', 'pp'), r = mk('span', 'pr'), im = (id, c) => { const e = mk('img', c); e.alt = ''; e.src = 'art/s' + id + '.webp'; return e; }; b.type = 'button'; b.dataset.c = 'pod';
  a.append(mk('span', 'n', count(k)), mk('span', 'c', k === 1 ? 'Pod' : 'Pods')); if (l) a.append(mk('span', 'x', count(l) + ' lost')); p.append(im(670, '')); if (s.gold) p.append(im(GOLDPOD, 'g')); p.classList.toggle('one', !s.gold); li.classList.toggle('gold', !!s.gold);
  if (k) { if (s.top >= 5e5) r.append(mk('b', '', iskBig(s.top)), mk('span', '', 'the dearest pod')); if (isk >= 5e5) r.append(mk('span', '', iskBig(isk) + ' in all')); if (s.gold) r.append(mk('span', 'gd', many(s.gold, 'golden pod'))); }
  b.append(a, p, r); b.addEventListener('click', () => klOpen(POD_I, !k)); li.append(b); return li;
}
function tilesRender(s) { /* true = there is something to show */
  const [big, rest] = tileOrder(s.cls), pod = s.cls[POD_I], ul = $('campCls'), more = $('campMore'), go = $('campAll'); ul.textContent = more.textContent = '';
  for (const i of big) ul.append(tile(i, s.cls[i])); if (pod[0] || pod[1]) ul.append(podTile(s)); for (const i of rest) more.append(tile(i, s.cls[i], true));
  const show = !big.length || CP.all; go.hidden = !rest.length || !big.length; go.textContent = CP.all ? 'Show fewer' : 'Show all ' + (big.length + rest.length) + ' ship types'; go.setAttribute('aria-expanded', String(CP.all)); more.hidden = !rest.length || !show;
  go.onclick = () => { CP.all = !CP.all; const y = go.getBoundingClientRect().top; campRender(); window.scrollBy(0, go.getBoundingClientRect().top - y); };
  return !!(big.length || rest.length || pod[0] || pod[1]);
}
function campRender() {
  const s = campSum(CP.per, CP.who), sum = s.k.isk + s.l.isk, set = (k) => (v) => { CP[k] = v; campKeep(); campRender(); };
  press($('campWho'), [['corp', 'Our corp'], ['alli', 'Alliance']], CP.who, set('who')); press($('campDays'), [...(CP.camp ? [['c', CP.camp.name]] : []), [7, '7 days'], [30, '30 days'], [90, '90 days']], CP.per, set('per')); $('campDays').classList.toggle('named', !!CP.camp);
  $('campWhen').textContent = CP.per === 'c' ? campDates() : 'The last ' + CP.per + ' days'; const e = $('campEdit'); e.hidden = !CP.edit || !!(CP.camp && CP.per !== 'c'); e.textContent = CP.camp ? 'Edit' : 'Name a campaign';
  $('campN').textContent = count(s.k.n); $('campNL').textContent = count(s.l.n); $('campScore').classList.toggle('xl', [7, 30, 90, 'c'].some((x) => ['corp', 'alli'].some((w) => { const t = campSum(x, w); return t.k.n > 999 || t.l.n > 999; }))); /* one size for every tab, so that it does not jump */
  $('campK').textContent = iskBig(s.k.isk); $('campKs').textContent = 'destroyed, ' + many(s.k.pods, 'pod'); $('campL').textContent = iskBig(s.l.isk); $('campLs').textContent = 'lost, ' + many(s.l.pods, 'pod');
  $('campBar').style.width = (sum ? 100 * s.k.isk / sum : 50) + '%'; goalRender();
  const some = tilesRender(s);
  $('campClsH').hidden = !some; const now = CP.data ? CP.data.at / 1000 : Date.now() / 1000, from = CP.per === 'c' ? dayNo(CP.camp.from) * DAY : now - CP.per * DAY, first = CP.per === 'c' && CP.own && CP.own.first ? CP.own.first * DAY : 0, late = CP.who === 'alli' && from < ALLI_FROM;
  const t = CP.busy ? '' : CP.per === 'c' && !CP.own ? 'The numbers of this campaign could not be read. Open the page again in a minute.' : late ? 'The alliance is counted from 15 December.' : first > from + 7 * DAY ? 'Counted from ' + longDay(first) + '.' : ''; $('campNote').hidden = !t; $('campNote').textContent = t;
  $('camp').hidden = false;
}
function campWait(on) { CP.busy = on; $('camp').classList.toggle('wait', on); $('camp').setAttribute('aria-busy', String(on)); }
function campRoom() { /* somebody is logged in: its place is kept from the start, so the list does not move under a finger when the numbers come */
  try { if (!JSON.parse(localStorage.getItem('nbo.auth') || 'null').rt) return; } catch (_) { return; }
  campChoice(); campWait(true); CP.data = { at: Date.now(), rows: [] }; campRender();
}
async function relayCamp(body) { /* the named campaign: read, or set by FC and Admin */
  const u = (CFG.relayUrl || '').replace(/\/$/, ''), h = await intelHead(); if (!u || !h.Authorization) throw new Error('no login'); if (body) h['Content-Type'] = 'application/json';
  const r = await fetch(u + '/r/n8rth/camp', { method: body ? 'POST' : 'GET', cache: 'no-store', headers: h, body: body ? JSON.stringify(body) : undefined }); let j = null; try { j = await r.json(); } catch (_) { /* no answer in words */ }
  if (!r.ok) { const e = new Error(j && j.error || 'HTTP ' + r.status); e.status = r.status; throw e; } CP.camp = j.camp && j.camp.name && dayNo(j.camp.from) > 0 ? j.camp : null; CP.edit = !!j.edit;
}
async function ownLoad() { /* the counters of the campaign's own days */
  CP.own = null; if (!CP.camp) return; const a = dayNo(CP.camp.from), z = Math.max(a, CP.camp.to ? dayNo(CP.camp.to) : today()), u = (CFG.intelUrl || '').replace(/\/$/, '');
  try { const d = await jget(u + '/api/v1/ours/classes?from=' + a + '&to=' + z, { headers: await intelHead() }); if (Array.isArray(d.rows) && 'first' in d) CP.own = d; } catch (_) { /* campRender says it */ }
}
async function campLoad() { /* no login, an older server or no answer: the section goes away; the fight list below says what is wrong */
  let ok = false;
  try {
    const u = (CFG.intelUrl || '').replace(/\/$/, ''), h = await intelHead(); if (!u || !h.Authorization) return;
    const [d] = await Promise.all([jget(u + '/api/v1/ours/classes', { headers: h }), relayCamp().catch(() => { CP.camp = null; CP.edit = false; })]); if (!Array.isArray(d.rows) || (!d.rows.length && !CP.camp && !CP.edit)) return;
    CP.data = d; campChoice(); await ownLoad(); campWait(false); campRender(); ok = true;
  } catch (_) { /* see above */ } finally { if (!ok) $('camp').hidden = true; }
}
/* ---------- the form ---------- */
const CF = { mode: 'goal', end: 0 };
function cfMode(m) { CF.mode = m; press($('cfMode'), [['date', 'On a date'], ['goal', 'At a target']], m, cfMode); $('cfDate').hidden = m !== 'date'; $('cfGoal').hidden = m === 'date'; }
function cfOpen() {
  const c = CP.camp || { name: '', from: isoDay(today()), to: '', goal: 100, what: 'dread' }, w = $('cfW'); w.textContent = ''; for (const [k, n] of [...GOALS.map((x) => [x[0], x[1]]), ['isk', 'Billion ISK']]) { const o = mk('option', '', n); o.value = k; w.append(o); }
  $('cfN').value = c.name; $('cfA').value = c.from; $('cfA').min = CP.camp && dayNo(c.from) < today() - 89 ? c.from : isoDay(today() - 89); $('cfZ').value = c.to || isoDay(Math.max(today(), dayNo(c.from)) + 30); $('cfG').value = c.goal || 100; w.value = c.what || 'dread'; cfMode(c.to ? 'date' : 'goal');
  $('cfErr').hidden = true; $('cfEnd').hidden = !CP.camp; $('cfEnd').textContent = 'End this campaign'; CF.end = 0; show('cf');
}
const CF_WHY = { bad_name: 'Give it a name of at least two letters.', bad_start: 'It can start at most 89 days back, or 90 days from now.', bad_end: 'The last day has to come after the start, at most 400 days later.', bad_goal: 'The target has to be a whole number, 1 or more.', not_found: 'Only FC and Admin can set the campaign.' };
async function cfSend(body) {
  const e = $('cfErr'), ok = $('cfOk'), end = $('cfEnd'); e.hidden = true; ok.disabled = end.disabled = true;
  try { await relayCamp(body); CP.per = CP.camp ? 'c' : 30; campKeep(); campWait(true); campRender(); if (!$('cf').hidden) home(); await ownLoad(); campWait(false); campRender(); }
  catch (x) { e.hidden = false; e.textContent = CF_WHY[x.message] || 'It was not saved (' + (x.message || x) + '). Try again.'; } finally { ok.disabled = end.disabled = false; }
}
function cfSave() {
  const b = { name: $('cfN').value.trim(), from: $('cfA').value }, date = CF.mode === 'date'; if (date) b.to = $('cfZ').value; else { b.to = ''; b.goal = Number($('cfG').value); b.what = $('cfW').value; }
  const bad = b.name.length < 2 ? 'bad_name' : !(dayNo(b.from) > 0) ? 'bad_start' : date && !(dayNo(b.to) >= dayNo(b.from)) ? 'bad_end' : !date && !(Number.isInteger(b.goal) && b.goal > 0) ? 'bad_goal' : ''; if (bad) { $('cfErr').hidden = false; $('cfErr').textContent = CF_WHY[bad]; return; }
  cfSend(b);
}
function cfEnd() { if (Date.now() - CF.end > 6000) { CF.end = Date.now(); $('cfEnd').textContent = 'Press again to end it'; return; } cfSend({ clear: true }); }
