/* offers: LC, lcSys, lcSync, lcOff, lcLoad, drawLocator, lcChars, lcChooser, lcKeyReturn, bindLocator */
/* locator (v0.17.70): only for pilots with the Locator role (given by the owner). The relay decides: without the role it answers 404 and
   this file draws nothing. One shared list of target pilots with where, when and in what ship each was last seen, from locator agents
   (read by the server from linked characters) and public killmails. Nothing of it is kept in this browser.
   0.17.71: alerts (holders who are FC or Admin: a target seen in the ship we want), usual hours, home systems, company, "In range?",
   "Route" and a reminder when a sighting is more than a day old. */
const LC = { on: false, T: [], mine: [], sel: 0, h: null, hFor: 0, err: '', busy: false, t: 0, gen: 0, dom: null, choose: false, fresh: new Map(), skew: 0, hab: null, al: null, hook: null, alSig: '', alTop: 0, rg: 0 };
const LC_ERR = { no_pilot: 'EVE knows no pilot with that exact name.', listed: 'That pilot is already on the list.', too_many: 'The list is full (100 targets).', too_many_keys: 'That is the most locator characters one pilot can add (5).', bad_key: 'EVE did not give the one permission that is needed. Try again and accept it.', eve_unreachable: 'EVE could not be reached just now. Try again in a minute.', slow_down: 'Too many requests just now. Try again in a few seconds.', not_listed: 'That pilot is no longer on the list.', bad_webhook: 'That is not a Discord webhook address (Server settings › Integrations › Webhooks › Copy Webhook URL).', bad_role: 'A Discord role ID is a long number (or leave it empty).', no_webhook: 'Save a webhook address first.' };
const lcAge = (t) => { const m = Math.max(0, (Date.now() - LC.skew - t) / 60000); return m < 1 ? 'now' : m < 60 ? Math.round(m) + ' min' : m < 2880 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' d'; };
const lcAgo = (t) => { const a = lcAge(t); return a === 'now' ? 'just now' : a + ' ago'; };
const lcShip = (id) => (id ? (SDB.id.get(id) || [])[1] || 'Ship #' + id : '');
const lcType = (id) => { const s = SDB.id.get(id); return s ? SDB.groups[s[3]] || '' : ''; };
const lcSys = (T) => (T.sys ? idById.get(+T.sys) : undefined);
const lcRecent = (t) => t && Date.now() - LC.skew - t < 3600000;
const lcDue = (T) => !T.dead && !(Date.now() - LC.skew - (T.at || 0) <= 86400000); /* 0.17.71: nothing seen for a day (or ever): worth a fresh locate */
const lcHot = (T) => !!(T.want && !T.dead && T.ship === T.want && lcRecent(T.shipAt));
function lcStatus(T) { /* [text, kind]; a killmail shows one moment, so an old sighting is never written as "now" */
  if (!T.want) return null;
  if (T.dead) return ['WANTED SHIP DESTROYED', 'off'];
  if (!T.ship) return null;
  if (T.ship !== T.want) return ['OTHER SHIP', 'old'];
  return lcRecent(T.shipAt) ? ['IN ' + lcShip(T.want).toUpperCase(), 'hot'] : ['SEEN ' + lcAge(T.shipAt).toUpperCase() + ' AGO', 'old'];
}
const lcKind = (T) => (lcHot(T) ? 'hot' : lcRecent(T.at) ? 'new' : Date.now() - LC.skew - (T.at || 0) > 86400000 ? 'old far' : 'old');
const lcPhone = matchMedia('(max-width:700px)');

/* ---------- switching on and off: the relay's word only ---------- */
function lcSync() { /* after every room answer */
  if (LG.state !== 'in') { lcOff(); return; }
  if (!HU.me) return;
  if (HU.me.locator && !LC.on) lcOn(); else if (!HU.me.locator && LC.on) lcOff();
}
function lcOn() {
  LC.on = true; LC.gen++; lcBuild(); lcLoad();
  document.querySelectorAll('.lconly').forEach((e) => { e.hidden = false; });
}
function lcOff() {
  if (!LC.on) return;
  LC.on = false; LC.gen++; clearTimeout(LC.t); LC.T = []; LC.mine = []; LC.sel = 0; LC.h = LC.hab = LC.al = LC.hook = null; LC.alSig = ''; LC.alTop = LC.rg = 0; LC.err = ''; LC.choose = false; LC.fresh.clear();
  if (LC.dom) { for (const k of ['tab', 'page', 'win', 'ships', 'alert']) LC.dom[k].remove(); LC.dom = null; }
  $('lcPins').textContent = ''; lcPinEls.clear();
  document.querySelectorAll('.lconly').forEach((e) => { e.hidden = true; });
  if (UI.tab === 'locator') { UI.tab = 'blops'; renderTabs(); }
  invalidateFx();
}
async function lcCall(body, q) {
  const r = await fetch(huUrl() + '/loc' + (q || ''), { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { Authorization: 'Bearer ' + await ensureToken(false), Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, j: await r.json().catch(() => null) };
}
function lcTake(j) {
  const was = new Map(LC.T.map((T) => [T.id, T.at || 0])), first = !LC.seen; LC.seen = true;
  LC.skew = Date.now() - (+j.now || Date.now()); LC.T = Array.isArray(j.targets) ? j.targets : []; LC.mine = Array.isArray(j.mine) ? j.mine : []; LC.err = ''; LC.al = Array.isArray(j.alerts) ? j.alerts : null; LC.hook = j.hook || null;
  lcAlerts(first);
  if (!first) for (const T of LC.T) if ((T.at || 0) > (was.has(T.id) ? was.get(T.id) : 0)) LC.fresh.set(T.id, Date.now()); /* a new sighting: its marker flashes once */
  if (LC.sel && !LC.T.some((T) => T.id === LC.sel)) LC.sel = 0;
}
async function lcLoad() { /* every minute while visible, every 5 minutes in the background (every minute there too for those who get alerts) */
  clearTimeout(LC.t); const gen = LC.gen; if (!LC.on || LG.state !== 'in') return;
  try {
    const { s, j } = await lcCall(); if (gen !== LC.gen) return;
    if (s === 404 || s === 403) { if (HU.me) HU.me.locator = false; lcOff(); return; }
    if (s === 200 && j && j.ok) { const sig = () => { const T = LC.T.find((x) => x.id === LC.sel) || {}; return T.at + ':' + T.back; }, was = sig(); lcTake(j); if (LC.sel && sig() !== was) lcHist(true); }
    else LC.err = LC_ERR[j && j.error] || 'The list could not be read (' + s + '). Trying again.';
  } catch (_) { if (gen !== LC.gen) return; LC.err = 'The server could not be reached. Trying again.'; }
  lcRender(); LC.t = setTimeout(lcLoad, document.hidden && !LC.al ? 300000 : 60000);
}
async function lcDo(body) { /* one change; the answer is the whole new list */
  if (LC.busy || !LC.on) return false; LC.busy = true; let ok = false;
  try { const { s, j } = await lcCall(body); if (s === 200 && j && j.ok) { lcTake(j); ok = true; } else flash(LC_ERR[j && j.error] || 'The server refused that (' + ((j && j.error) || s) + ').'); }
  catch (_) { flash('The server could not be reached.'); }
  LC.busy = false; lcRender(true); return ok;
}
async function lcHist(quiet) { /* quiet: keep what is shown until the new answer is here */
  const id = LC.sel, gen = LC.gen; if (!quiet || LC.hFor !== id) LC.h = LC.hab = null; LC.hFor = id;
  try { const { s, j } = await lcCall(null, '?h=' + id); if (gen === LC.gen && LC.sel === id) { LC.h = s === 200 && j && Array.isArray(j.h) ? j.h : []; LC.hab = (s === 200 && j && j.hab) || null; } } catch (_) { if (LC.sel === id) LC.h = []; }
  if (gen === LC.gen) lcRender();
}
function lcSelect(id, show) {
  LC.sel = id; if (id) lcHist();
  const T = LC.T.find((x) => x.id === id), i = T && lcSys(T);
  if (id && show && UI.tab !== 'locator') { UI.tab = 'locator'; renderTabs(); setPanelOpen(true); }
  if (id && !show && i !== undefined) focusSystem(i, true); /* its details are in the panel */
  lcRender(true);
  if (id && LC.dom) { if (!lcPhone.matches) $('wins').append(LC.dom.win); LC.dom.win.scrollIntoView({ block: 'nearest' }); } /* like the map tools: the newest window last, and in view */
}

/* ---------- 0.17.71: alerts (the relay sends them only to holders who are FC or Admin) ---------- */
function lcAlerts(first) {
  const box = LC.dom && LC.dom.alert, L = LC.al || []; if (!box) return;
  const top = L.reduce((m, a) => Math.max(m, a.n), 0), say = (a) => a.name + ' is on a kill in a ' + lcShip(a.ship) + ', ' + (sName[idById.get(+a.sys)] || 'unknown system');
  if (top > LC.alTop && !first) try { if (window.Notification && Notification.permission === 'granted' && document.hidden) new Notification('NØRTH-BLACK-OPS', { body: say(L.find((a) => a.n === top)) }); } catch (_) { /* not available */ }
  LC.alTop = Math.max(LC.alTop, top);
  const sig = L.map((a) => a.n + lcAge(a.at)).join(); if (sig === LC.alSig) return; LC.alSig = sig; box.textContent = ''; box.hidden = !L.length; if (!L.length) return;
  for (const a of L.slice(0, 3)) { const r = el('div', 'lcal'), T = LC.T.find((x) => x.id === a.id); r.append(lcFace(a), el('span', 'grow', say(a) + ' · ' + lcAgo(a.at))); if (T) r.append(btn('btn sm', 'View', () => lcSelect(a.id, true))); box.append(r); }
  const f = el('div', 'lcalf'); f.append(el('span', 'sub', L.length > 3 ? 'and ' + (L.length - 3) + ' more' : 'In the ship we want.'), btn('btn sm', 'Dismiss', () => { box.hidden = true; lcDo({ op: 'seen', n: top }); })); box.append(f);
}
function lcAlertBox() { /* below the list: who gets alerts, and for the owner the Discord webhook */
  const D = LC.dom, H = LC.hook, box = D.al; box.hidden = !LC.al; if (!LC.al || box.contains(document.activeElement)) return;
  const sig = JSON.stringify([H, window.Notification && Notification.permission]); if (sig === D.alSig) return; D.alSig = sig; box.textContent = '';
  box.append(el('summary', '', 'Alerts' + (H ? (H.on ? ' · Discord on' : ' · Discord off') : '')), el('div', 'sub', 'You get an alert here when a public killmail shows a target in the ship we want, less than an hour old. Only pilots with Locator who are also FC or Admin get it.'));
  if (window.Notification && Notification.permission === 'default') box.append(btn('btn sm', 'Also notify me when this tab is in the background', () => { Notification.requestPermission().then(() => { D.alSig = ''; document.activeElement.blur(); lcAlertBox(); }).catch(() => {}); }));
  if (!H) return;
  const f = el('form', 'lchook'), inp = (id, ph, label, v) => { const i = el('input'); i.type = 'text'; i.id = id; i.placeholder = ph; i.value = v; i.autocomplete = 'off'; i.setAttribute('aria-label', label); return i; };
  const u = inp('lcHook', H.on ? 'Webhook saved. Paste a new one to replace it' : 'https://discord.com/api/webhooks/…', 'Discord webhook address', ''), r = inp('lcHookRole', 'Role ID to ping (optional)', 'Discord role ID to ping', H.role || ''), s = el('button', 'btn sm pri', 'Save'), row = el('div', 'row'); s.type = 'submit'; row.append(s);
  const send = async (body, done) => { document.activeElement.blur(); D.alSig = ''; if (await lcDo(body)) flash(done()); };
  if (H.on) row.append(btn('btn sm', 'Send a test', () => send({ op: 'hooktest' }, () => (LC.hook && !LC.hook.why ? 'Test message sent to Discord.' : 'Not sent (' + String((LC.hook || {}).why).replace(/_/g, ' ') + ').'))), btn('btn sm warn', 'Remove', () => send({ op: 'hookdel' }, () => 'Discord webhook removed.')));
  f.append(el('div', 'kbh', 'Discord (only you see this)'), el('div', 'sub', 'Use a private channel. Everyone who can read that channel sees the target\'s name, ship and system: this page cannot check their role there.'), u, r, row);
  if (H.on && H.at) f.append(el('div', H.why ? 'fm' : 'sub', 'Last message ' + lcAgo(H.at) + ': ' + (H.why ? 'not sent (' + H.why.replace(/_/g, ' ') + ')' : 'sent')));
  f.addEventListener('submit', (e) => { e.preventDefault(); send({ op: 'hook', url: u.value.trim(), role: r.value.trim() }, () => 'Saved. The address is kept encrypted on the server and never shown again.'); }); box.append(f);
}
/* ---------- 0.17.71: habits, company, range ---------- */
function lcHours(hours) { /* the four hours in a row with the most activity */
  const all = hours.reduce((a, b) => a + b, 0); let best = 0, at = 0; for (let h = 0; h < 24; h++) { const n = hours[h] + hours[(h + 1) % 24] + hours[(h + 2) % 24] + hours[(h + 3) % 24]; if (n > best) { best = n; at = h; } }
  const p = (h) => String(h % 24).padStart(2, '0') + ':00'; return p(at) + ' to ' + p(at + 4) + ' EVE (' + Math.round(100 * best / Math.max(1, all)) + '% of their active hours)';
}
function lcHabits(T, B, kv) {
  const H = LC.hFor === T.id ? LC.hab : null; B.append(el('div', 'kbh', 'Habits (public killmails, 90 days)')); if (!H) { B.append(el('div', 'sub', LC.h ? 'Not available just now.' : 'Loading…')); return; }
  if (T.back > 0 || T.back === undefined) B.append(el('div', 'sub', 'Still reading older killmails' + (T.back ? ' (' + T.back + ' to go)' : '') + '. This fills in by itself.'));
  if (H.kills < 5) B.append(el('div', 'sub', 'Too few killmails to tell usual hours (' + H.kills + ').')); else { kv('Usual hours', lcHours(H.hours)); B.append(hoursBars(H.hours, 'Hours with a kill or loss, EVE time, from ' + H.kills + ' killmails.')); }
  const nm = (s) => { const i = idById.get(+s); return i !== undefined ? sName[i] : '#' + s; };
  if (H.homes.length) kv('Seen most in', H.homes.map(([s, d]) => nm(s) + ' (' + d + ' day' + (d === 1 ? '' : 's') + ')').join(', '));
  B.append(el('div', 'kbh', 'Company')); if (!H.mates.length) B.append(el('div', 'sub', 'Nobody seen with them more than once.'));
  else { for (const [, name, n] of H.mates) kv(name, 'on ' + n + ' of ' + H.gangs + ' kills'); B.append(el('div', 'sub', 'Pilots on the same kills. Kills with more than 60 pilots are left out.')); }
}
function lcRange(i) { /* one line: can the ship chosen in Range jump from my origin to them? */
  const o = RG.origin >= 0 ? RG.origin : hereSys(), ship = SHIPS[RG.ship], r = rangeOf(ship.base, RG.jdc); if (o < 0) return ['Set an origin in BLOPS › Range first (or log in with your location on).', 'fm'];
  if (o === i) return ['They are in ' + sName[o] + ', your own system.', 'fm']; const d = tdist(o, i), t = d.toFixed(1) + ' ly from ' + sName[o] + ' (' + ship.name + ' reaches ' + r.toFixed(1) + ' ly)';
  return sHigh[i] ? ['No: ' + sName[i] + ' is high-sec, nobody can jump in. ' + t + '.', 'fm'] : d <= r + 1e-9 ? ['In range: ' + t + '.', 'fm ok'] : ['Out of range: ' + t + '. Press Route for the way there.', 'fm'];
}

/* ---------- LOCATOR tab ---------- */
function lcBuild() {
  const D = LC.dom = {};
  D.tab = btn('', 'LOCATOR', () => {}); D.tab.dataset.tab = 'locator'; D.tab.setAttribute('aria-pressed', 'false'); $('tabs').querySelector('[data-tab="pulse"]').after(D.tab);
  TITLES.locator = 'Locator';
  D.page = el('div', 'sp lcp'); D.page.dataset.page = 'locator'; D.page.hidden = true;
  D.state = el('div', 'sub'); D.find = el('input'); D.find.type = 'search'; D.find.placeholder = 'Filter targets…'; D.find.setAttribute('aria-label', 'Filter targets'); D.find.addEventListener('input', () => lcRender());
  D.rows = el('div', 'lcrows'); D.slot = el('div');
  const f = el('form', 'row'); D.name = el('input'); D.name.type = 'text'; D.name.maxLength = 40; D.name.placeholder = 'Exact pilot name'; D.name.id = 'lcName'; D.name.autocomplete = 'off'; D.name.setAttribute('aria-label', 'New target: exact pilot name');
  const add = el('button', 'btn sm pri', 'Add target'); add.type = 'submit'; f.append(D.name, add);
  f.addEventListener('submit', async (e) => { e.preventDefault(); const n = D.name.value.trim(); if (!n) return; add.disabled = true; if (await lcDo({ op: 'add', name: n })) { D.name.value = ''; const T = LC.T.reduce((a, b) => ((b.added || 0) > (a.added || 0) ? b : a), {}); if (T.id) lcSelect(T.id); } add.disabled = false; });
  D.list = el('div', 'lclist'); D.list.append(D.state, D.find, D.rows, f, el('div', 'sub', 'Every pilot with the Locator role sees this list. Sightings come from locator agents and public killmails, which arrive some minutes late.'));
  D.al = el('details', 'lcalbox'); D.al.hidden = true; D.list.append(D.al); D.alert = el('div'); D.alert.id = 'lcAlert'; D.alert.setAttribute('role', 'alert'); D.alert.hidden = true; $('lcPins').after(D.alert);
  D.page.append(D.list, D.slot); $('rpBody').append(D.page);
  D.win = el('section', 'win lcwin'); D.win.id = 'win-target'; D.win.setAttribute('aria-label', 'Target'); D.win.hidden = true;
  const h = el('div', 'wh'), x = btn('wx', '✕', () => lcSelect(0)); x.setAttribute('aria-label', 'Close target'); D.title = el('h2', '', ''); h.append(D.title, x); D.body = el('div', 'wb'); D.win.append(h, D.body);
  D.ships = el('datalist'); D.ships.id = 'lcShips'; for (const s of [...SDB.by.values()].sort((a, b) => a[1].localeCompare(b[1]))) { const o = el('option'); o.value = s[1]; o.label = SDB.groups[s[3]] || ''; D.ships.append(o); }
  document.body.append(D.ships); LC.seen = false; lcRender();
}
function lcFace(T) { const f = el('span', 'lcface'), im = el('img'); im.alt = ''; im.decoding = 'async'; im.referrerPolicy = 'no-referrer'; im.src = portraitUrl(T.id, 64); im.addEventListener('error', () => { im.remove(); f.textContent = T.name.slice(0, 1).toUpperCase(); }); f.append(im); return f; }
function lcRender(full) {
  const D = LC.dom; if (!D || !LC.on) return; const due = LC.T.filter(lcDue).length;
  D.tab.textContent = 'LOCATOR'; if (due) { const b = el('span', 'lcdue', String(due)); b.title = due + ' target' + (due === 1 ? ' is' : 's are') + ' due a fresh locate'; D.tab.append(b); }
  lcAlertBox();
  D.state.className = 'sub' + (LC.err ? ' warnl' : ''); D.state.textContent = LC.err || (!LC.seen ? 'Loading…' : LC.T.length ? LC.T.length + ' target' + (LC.T.length === 1 ? '' : 's') + (due ? ' · ' + due + ' due a fresh locate' : '') : 'No targets yet. Add a pilot by exact name.');
  const q = D.find.value.trim().toLowerCase(); D.rows.textContent = '';
  for (const T of [...LC.T].sort((a, b) => lcHot(b) - lcHot(a) || (b.at || 0) - (a.at || 0) || a.name.localeCompare(b.name))) {
    if (q && !T.name.toLowerCase().includes(q)) continue;
    const b = btn('lcrow' + (T.id === LC.sel ? ' on' : ''), undefined, () => lcSelect(T.id)), st = lcStatus(T), i = lcSys(T), m = el('span', 'lcm'); b.dataset.target = T.id;
    const top = el('span', 'lct'); top.append(el('b', '', T.name)); if (st) { const c = el('span', 'lcst ' + st[1], st[0]); top.append(c); }
    m.append(top, el('span', 'sub', (T.ship ? lcShip(T.ship) : 'Ship unknown') + ' · ' + (T.at ? (i !== undefined ? sName[i] : 'unknown system') + ' · ' + lcAge(T.at) : 'not seen yet'))); if (lcDue(T)) m.append(el('span', 'lcduel', 'Due a fresh locate'));
    b.append(lcFace(T), m); D.rows.append(b);
  }
  const T = LC.T.find((x) => x.id === LC.sel), typing = D.win.contains(document.activeElement) && document.activeElement.tagName === 'INPUT';
  const slot = lcPhone.matches ? D.slot : $('wins'); if (D.win.parentNode !== slot && !typing) slot.append(D.win);
  D.win.hidden = !T; D.list.hidden = !!T && lcPhone.matches;
  if (T && (full || !typing)) lcDetail(T);
  invalidateFx();
}
function lcDetail(T) {
  const D = LC.dom, B = D.body, i = lcSys(T), st = lcStatus(T); D.title.textContent = T.name; B.textContent = '';
  const kv = (a, v, cls) => { const r = el('div', 'lckv'); r.append(el('span', 'sub', a), el('span', cls || '', v)); B.append(r); return r; };
  if (st) B.append(el('div', 'lcst big ' + st[1], st[0]));
  if (T.at) kv('Last seen', (i !== undefined ? sName[i] : 'unknown system') + ' · ' + lcAgo(T.at)); else kv('Last seen', 'not seen yet');
  if (T.at) kv('How', T.how === 'locate' ? 'locator agent' + (T.st ? ', docked' : ', not docked') : T.how === 'loss' ? 'lost a ship there' : T.how === 'hand' ? 'seen by ' + (T.seenBy || 'one of us') : 'on a kill there');
  const r = kv('Ship seen', T.ship ? lcShip(T.ship) + (lcType(T.ship) ? ' (' + lcType(T.ship) + ')' : '') : 'unknown');
  if (T.ship) { const im = el('img', 'lcicon'); im.alt = ''; im.src = 'https://images.evetech.net/types/' + T.ship + '/icon?size=32'; im.addEventListener('error', () => im.remove()); r.lastChild.prepend(im); kv('Seen in it', (T.shipHow === 'hand' ? 'set by ' + (T.shipBy || 'hand') : 'killmail') + ' · ' + lcAgo(T.shipAt)); }
  if (lcDue(T)) B.append(el('div', 'fm', T.at ? 'More than a day old: due a fresh locate.' : 'Not seen yet: due a locate.'));
  if (i !== undefined) {
    const a = el('div', 'row lcact'), g = btn('btn sm', 'In range?', () => { LC.rg = LC.rg === T.id ? 0 : T.id; lcDetail(T); }); g.id = 'lcInRange'; g.setAttribute('aria-pressed', String(LC.rg === T.id));
    const w = btn('btn sm', 'Route', () => { setTarget(i, 'card'); setPanelOpen(true); invalidateFx(); }); w.id = 'lcRoute'; a.append(g, w, btn('btn sm', 'Show on map', () => focusSystem(i))); B.append(a);
    if (LC.rg === T.id) { const [x, c] = lcRange(i), e = el('div', c, x); e.id = 'lcRangeOut'; e.setAttribute('role', 'status'); B.append(e); }
  }
  const ship = (label, val, id, go) => {
    const f = el('form', 'row'), n = el('input'); n.type = 'text'; n.id = id; n.value = val; n.placeholder = 'Type a ship name'; n.setAttribute('list', 'lcShips'); n.setAttribute('aria-label', label); n.autocomplete = 'off';
    const s = el('button', 'btn sm', 'Set'); s.type = 'submit'; f.append(n, s); B.append(el('div', 'kbh', label), f);
    f.addEventListener('submit', (e) => { e.preventDefault(); const v = n.value.trim().toLowerCase(), x = SDB.by.get(v); if (!x && (v || id !== 'lcWant')) { flash('Pick a ship from the list.'); return; } n.blur(); go(x ? x[0] : 0); });
  };
  ship('Ship we want', lcShip(T.want), 'lcWant', (id) => lcDo({ op: 'want', id: T.id, ship: id }));
  ship('Correct the ship seen', '', 'lcSeen', (id) => lcDo({ op: 'ship', id: T.id, ship: id }));
  { /* 0.17.119: a pilot sees them somewhere else than the map says */
    const f = el('form', 'row'), n = el('input'), s = el('button', 'btn sm', 'Set'), me = hereSys(), put = (k) => lcDo({ op: 'place', id: T.id, sys: DATA.systems[k][0] }).then((ok) => { if (!ok) return; lcHist(true); flash(T.name + ': now in ' + sName[k] + '. Everybody with Locator sees it.'); });
    n.type = 'text'; n.id = 'lcPlace'; n.dataset.sys = 'fill'; n.placeholder = 'Type a system'; n.autocomplete = 'off'; n.spellcheck = false; n.setAttribute('aria-label', 'Correct the last known location'); s.type = 'submit'; f.append(n, s); B.append(el('div', 'kbh', 'Correct the last known location'), f); bindSysBox(n);
    f.addEventListener('submit', (e) => { e.preventDefault(); const k = nameIdx.get(n.value.trim().toLowerCase()); if (k === undefined) { flash('Pick a system from the list.'); return; } n.blur(); put(k); });
    if (me >= 0) { const b = btn('btn sm', 'They are here, in ' + sName[me], () => put(me)); b.id = 'lcHere'; B.append(b); }
  }
  lcHabits(T, B, kv);
  B.append(el('div', 'kbh', 'History (90 days)'));
  const H = LC.hFor === T.id ? LC.h : null;
  if (!H) B.append(el('div', 'sub', 'Loading…')); else if (!H.length) B.append(el('div', 'sub', 'Nothing yet.'));
  else for (const [t, s, how, sh, dock, by] of H.slice(0, 30)) { const k = idById.get(+s); kv(k !== undefined ? sName[k] : '#' + s, (how === 'locate' ? 'locate' + (dock ? ', docked' : '') : how === 'hand' ? 'seen by ' + (by || 'one of us') : (how === 'loss' ? 'lost ' : 'kill in ') + (sh ? lcShip(sh) : 'a pod')) + ' · ' + lcAgo(t)); }
  const del = btn('btn sm warn', LC.ask === T.id ? 'Yes, remove ' + T.name : 'Remove target', () => { if (LC.ask === T.id) { LC.ask = 0; lcDo({ op: 'remove', id: T.id }); } else { LC.ask = T.id; lcDetail(T); } }); del.id = 'lcDel'; B.append(del);
}

/* ---------- map: a bold marker for each target, on every tab, at any zoom ---------- */
const lcPinEls = new Map();
function drawLocator() {
  if (!LC.on) return;
  const box = $('lcPins'), seen = new Set(), at = new Map();
  for (const T of LC.T) {
    const i = lcSys(T); if (i === undefined) continue; seen.add(T.id);
    let p = lcPinEls.get(T.id);
    if (!p) { p = btn('lcpin', undefined, () => lcSelect(T.id, true)); p.append(lcFace(T), el('span', 'lclab')); box.append(p); lcPinEls.set(T.id, p); }
    const n = at.get(i) || 0; at.set(i, n + 1);
    const x = toScreenX(curX[i]), y = toScreenY(curY[i]); p.hidden = !onScreen(x, y); if (p.hidden) continue;
    const label = T.name + ' · ' + lcAge(T.at); if (p.lastChild.textContent !== label) p.lastChild.textContent = label;
    const cls = 'lcpin ' + lcKind(T) + (T.id === LC.sel ? ' sel' : '') + (Date.now() - (LC.fresh.get(T.id) || 0) < 3500 ? ' ping' : ''); if (p.className !== cls) p.className = cls;
    p.setAttribute('aria-label', 'Target ' + label + ' in ' + sName[i]);
    p.style.transform = 'translate(' + x.toFixed(1) + 'px,' + (y - n * 58).toFixed(1) + 'px)'; /* several in one system: one above the other */
  }
  for (const [id, p] of lcPinEls) if (!seen.has(id)) { p.remove(); lcPinEls.delete(id); }
}

/* ---------- locator characters (Settings › My characters) ---------- */
function lcChars(box) { /* called by altSection for holders */
  for (const k of LC.mine) {
    const row = el('div', 'hur'); row.dataset.lchar = k.id;
    const t = k.gone ? 'its key no longer works: remove it and add it again' : k.err ? 'not read: ' + k.err : k.ok ? 'last checked ' + lcAgo(k.ok) : 'first check within a minute';
    const g = el('span', 'grow'); g.append(el('b', '', k.name), document.createTextNode(' · locator · ' + t + (k.odd ? ' · ' + k.odd + ' locate result' + (k.odd === 1 ? '' : 's') + ' could not be read: please tell the builders' : '')));
    row.append(g, btn('btn sm', 'Remove', () => lcDo({ op: 'keydel', id: k.id }).then((ok) => { if (ok) flash(k.name + ' removed: the server deleted its key.'); renderHunters(); }))); box.append(row);
  }
}
function lcChooser(box) {
  if (!LC.choose) return;
  const r = el('div', 'row'), a = btn('btn sm', 'Normal character', () => startLogin('alt')), b = btn('btn sm', 'Locator character', () => startLogin('loc')); a.id = 'huAddNormal'; b.id = 'huAddLoc'; r.append(a, b);
  box.append(r, el('div', 'sub', 'A locator character runs the agents. Our server reads all of that character\'s notifications every 10 minutes, even with your browser closed, and keeps only results for listed targets. Remove deletes its key.'));
}
async function lcKeyReturn(code, rec) { /* called by login.js when EVE sends us back */
  try {
    const j = await tokenCall({ grant_type: 'authorization_code', code, client_id: rec.cid, code_verifier: rec.v }), who = readIdentity(j.access_token, rec.cid);
    if (!j.refresh_token) { flash('EVE gave no lasting key; try again.'); return; }
    if (LG.state !== 'in') { flash('Log in with your main first, then add the locator character.'); return; }
    const { s, j: k } = await lcCall({ op: 'key', at: j.access_token, rt: j.refresh_token, cid: rec.cid });
    if (s === 200 && k && k.ok) { setStatus('', ''); LC.mine = k.mine || []; flash(who.name + ' is linked as your locator character. Run a locate in game; the result shows here within about 10 minutes.'); lcSync(); renderHunters(); }
    else setStatus('bad', 'The locator character was not added.', LC_ERR[k && k.error] || (s === 404 ? 'Your main needs the Locator role.' : 'The server refused it (' + ((k && k.error) || s) + ').'), 'login');
  } catch (e) { setStatus('bad', 'The locator character was not added.', String(e && e.message || e), 'login'); }
}
function bindLocator() {
  document.addEventListener('visibilitychange', () => { if (!document.hidden && LC.on) lcLoad(); });
  $('tabs').addEventListener('click', (e) => { if (e.target.closest('[data-tab="locator"]')) lcLoad(); });
  lcPhone.addEventListener('change', () => lcRender(true));
}
