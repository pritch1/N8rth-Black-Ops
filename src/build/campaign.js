/* The campaign: its name and end (kept by the relay), the counters per ship class (added up by the intel server), and the form FC and Admin set it with. */
const CLASSES = [ /* key, name, one, EVE's class symbol, EVE's own ship groups */
  ['blops', 'Black Ops', 'Black Ops', 'battleship', 'Black Ops'], ['bomber', 'Bombers', 'bomber', 'frigate', 'Stealth Bomber'], ['recon', 'Recons', 'recon', 'cruiser', 'Force Recon Ship', 'Combat Recon Ship'],
  ['dread', 'Dreadnoughts', 'dreadnought', 'capital', 'Dreadnought', 'Lancer Dreadnought'], ['carrier', 'Carriers', 'carrier', 'supercapital', 'Carrier'], ['fax', 'Force Auxiliaries', 'Force Auxiliary', 'fax', 'Force Auxiliary'],
  ['super', 'Supercarriers', 'supercarrier', 'supercarrier', 'Supercarrier'], ['titan', 'Titans', 'Titan', 'titan', 'Titan'], ['rorqual', 'Rorquals', 'Rorqual', 'industrialcommand', 'Capital Industrial Ship'],
  ['freighter', 'Freighters', 'freighter', 'freighter', 'Freighter'], ['jf', 'Jump Freighters', 'Jump Freighter', 'freighter', 'Jump Freighter'], ['hauler', 'Haulers', 'hauler', 'industrial', 'Hauler', 'Blockade Runner', 'Deep Space Transport']];
const lower = (c, n) => (n === 1 ? c[2] : /^(Black|Force|Titan|Rorq|Jump)/.test(c[1]) ? c[1] : c[1].toLowerCase()), whatName = (w, n) => (w === 'isk' ? 'billion ISK' : lower(CLASSES.find((c) => c[0] === w) || CLASSES[0], n));
const ALLI_FROM = 1797292800; /* 15 December 2026: before it only our corporation's kills were collected */
const DAY = 86400, dayNo = (s) => Date.parse(s + 'T00:00:00Z') / 1000 / DAY, today = () => Math.floor(Date.now() / 1000 / DAY), isoDay = (n) => new Date(n * DAY * 1000).toISOString().slice(0, 10), dayText = (s) => longDay(dayNo(s) * DAY);
/* camp: the named campaign or null; edit: may this pilot set it; own: its counters; data: the counters of 7, 30 and 90 days; per: 'c' (the campaign), 7, 30 or 90 */
const CP = { data: null, own: null, camp: null, edit: false, who: 'corp', per: 30, busy: true };
const campKey = () => (CP.camp ? CP.camp.name + CP.camp.from : '');
function campChoice() { /* what was looked at last; a campaign that is new here comes first */
  let o = {}; try { o = JSON.parse(localStorage.getItem('nbo.camp') || '{}') || {}; } catch (_) { /* storage blocked */ }
  CP.who = o.who === 'alli' ? 'alli' : 'corp'; CP.per = [7, 30, 90].includes(o.per) ? o.per : [7, 90].includes(o.days) ? o.days : 30; if (CP.camp && (o.per === 'c' || o.c !== campKey())) CP.per = 'c';
}
function campKeep() { try { localStorage.setItem('nbo.camp', JSON.stringify({ who: CP.who, per: CP.per, c: campKey() })); } catch (_) { /* storage blocked */ } }
function campSum(per, who) { /* {k, l} ships, pods and ISK, and per class [killed, lost, ISK killed, ISK lost] */
  const age = { 7: 0, 30: 1, 90: 2 }[per], z = () => ({ n: 0, pods: 0, isk: 0 }), s = { k: z(), l: z(), cls: CLASSES.map(() => [0, 0, 0, 0]) }, rows = (per === 'c' ? CP.own && CP.own.rows : CP.data && CP.data.rows) || [];
  for (const [a, loss, ship, mine, n, isk] of rows) { if (a > age || (who === 'corp' && !mine)) continue; const g = (SHIPS.get(+ship) || [])[1], t = loss ? s.l : s.k; t.isk += isk; if (g === 'Capsule') t.pods += n; else if (g) t.n += n; /* structures and the like: their ISK only */ const i = CLASSES.findIndex((c) => c.indexOf(g, 4) > 0); if (i >= 0) { s.cls[i][loss ? 1 : 0] += n; s.cls[i][loss ? 3 : 2] += isk; } }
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
function campRender() {
  const s = campSum(CP.per, CP.who), sum = s.k.isk + s.l.isk, set = (k) => (v) => { CP[k] = v; campKeep(); campRender(); };
  press($('campWho'), [['corp', 'Our corp'], ['alli', 'Alliance']], CP.who, set('who')); press($('campDays'), [...(CP.camp ? [['c', CP.camp.name]] : []), [7, '7 days'], [30, '30 days'], [90, '90 days']], CP.per, set('per')); $('campDays').classList.toggle('named', !!CP.camp);
  $('campWhen').textContent = CP.per === 'c' ? campDates() : 'The last ' + CP.per + ' days'; const e = $('campEdit'); e.hidden = !CP.edit || !!(CP.camp && CP.per !== 'c'); e.textContent = CP.camp ? 'Edit' : 'Name a campaign';
  $('campN').textContent = count(s.k.n); $('campNL').textContent = count(s.l.n); $('campScore').classList.toggle('xl', [7, 30, 90, 'c'].some((x) => ['corp', 'alli'].some((w) => { const t = campSum(x, w); return t.k.n > 999 || t.l.n > 999; }))); /* one size for every tab, so that it does not jump */
  $('campK').textContent = iskBig(s.k.isk); $('campKs').textContent = 'destroyed, ' + many(s.k.pods, 'pod'); $('campL').textContent = iskBig(s.l.isk); $('campLs').textContent = 'lost, ' + many(s.l.pods, 'pod');
  $('campBar').style.width = (sum ? 100 * s.k.isk / sum : 50) + '%'; goalRender();
  const ul = $('campCls'); ul.textContent = ''; let some = false;
  CLASSES.forEach((c, i) => { const [k, l] = s.cls[i]; if (!k && !l) return; some = true; const li = mk('li'), b = mk('button'), ic = mk('span', 'ic'); b.type = 'button'; b.dataset.c = c[0]; ic.style.setProperty('--m', 'url("art/c' + c[3] + '.png")'); ic.setAttribute('aria-hidden', 'true'); b.append(ic, mk('span', 'n', count(k)), mk('span', 'c', c[1])); if (l) b.append(mk('span', 'x', count(l) + ' lost')); b.addEventListener('click', () => klOpen(i, !k)); li.append(b); ul.append(li); });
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
  const c = CP.camp || { name: '', from: isoDay(today()), to: '', goal: 100, what: 'dread' }, w = $('cfW'); w.textContent = ''; for (const [k, n] of [...CLASSES.map((x) => [x[0], x[1]]), ['isk', 'Billion ISK']]) { const o = mk('option', '', n); o.value = k; w.append(o); }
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
