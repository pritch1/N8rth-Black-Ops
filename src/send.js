/* offers: SO, SCOPE_SEND, soMine, soKeyReturn, soCharRow, soTabs, bindSend */
/* send: "Send out" (v0.17.87). An FC gives hunters and trouble makers a system each; it becomes the destination in their EVE client.
   The relay (relay/send.js) keeps the orders and tells every pilot only their own. It is on by default; the card and Settings switch it off.
   Who sets it in EVE: our server if the pilot allowed that once at EVE (works with the browser closed), else this page while it is open. */
const SCOPE_SEND = 'esi-ui.write_waypoint.v1 esi-location.read_online.v1 esi-location.read_location.v1';
const SO = { tab: 'pilots', L: [], n: 0, got: 0, at: 0, t: 0, err: '', busy: false, edit: false, from: '', box: new Map(), rows: new Map(), plans: [], mine: new Map(), seen: {}, busyId: new Set(), hold: {} };
const SO_ST = { set: '', wait: 'Sending', out: 'Not in game', off: 'Switched off', noperm: 'No permission', err: 'EVE refused' };
const soLead = () => HU.st === 'in' && !!(HU.me && (HU.me.fc || HU.me.admin));
const soIdx = (id) => { const i = idById.get(+id); return i === undefined ? -1 : i; };
const soJ = (n) => n + ' jump' + (n === 1 ? '' : 's');

/* ---------- the FC: plan, send, watch ---------- */
function soTabs() { /* called with every drawing of HUNTERS */
  const lead = soLead(), out = lead && SO.tab === 'send';
  $('soTabs').hidden = !lead; $('soBody').hidden = !out; $('huBody').hidden = out;
  for (const b of $('soTabs').children) b.setAttribute('aria-pressed', String(b.dataset.so === (out ? 'send' : 'pilots')));
  if (out && !SO.t) soPoll();
}
const soOpen = () => soLead() && SO.tab === 'send' && !$('soBody').closest('[data-page]').hidden && !document.hidden;
async function soPoll() { /* only while the tab is looked at */
  clearTimeout(SO.t); SO.t = 0; if (!soLead() || SO.tab !== 'send') return;
  if (soOpen() && !SO.busy) { const n = ++SO.n; try { const { s, j } = await huCall('send'); if (n < SO.got) { /* asked before what is on the screen now was answered: too old to show */ } else if (s === 200 && j && j.ok) { SO.got = n; SO.L = j.pilots; SO.err = ''; SO.at = Date.now(); } else SO.err = 'The server refused this list (' + s + ').'; } catch (_) { if (n > SO.got) SO.err = 'The server could not be reached.'; } soDraw(); }
  clearTimeout(SO.t); SO.t = setTimeout(soPoll, SO.at ? 10000 : 3000);
}
const soOrders = () => SO.L.filter((p) => p.order);
const soSame = (p, i) => !!p.order && !['err', 'noperm'].includes(p.order.st) && soIdx(p.order.sys) === i;
const soWatch = () => !SO.edit && soOrders().length > 0;
function soState(p) { /* one or two words: how far, there, or why not */
  const o = p.order, i = soIdx(p.sys), to = soIdx(o.sys);
  if (o.st !== 'set') return [o.st === 'wait' && !p.live && !p.key ? 'Tool closed' : SO_ST[o.st] || o.st, o.st === 'wait' && (p.live || p.key) ? '' : 'no'];
  if (i < 0 || to < 0) return ['Set', 'go']; if (i === to) return ['✓ There', 'in'];
  const h = gateHops(to)[i]; return [h < 0 ? 'Set' : soJ(h), 'go'];
}
function soRow(p) { /* kept between drawings, so typing is never interrupted */
  let r = SO.rows.get(p.id); if (r) return r;
  const e = el('div', 'sor'), av = el('span', 'soa'), who = el('span', 'sow'), inp = el('input', 'sob'), st = el('span', 'soj'), sys = el('b', 'sos');
  const im = el('img'); im.alt = ''; im.referrerPolicy = 'no-referrer'; im.src = portraitUrl(p.id, 64); im.addEventListener('error', () => { im.remove(); av.textContent = p.name.slice(0, 1).toUpperCase(); }); av.append(im);
  inp.type = 'text'; inp.dataset.sys = ''; inp.autocomplete = 'off'; inp.spellcheck = false; inp.placeholder = 'System'; inp.setAttribute('aria-label', 'System for ' + p.name); bindSysBox(inp);
  inp.addEventListener('input', () => { SO.box.set(p.id, inp.value); SO.edit = true; soDraw(); });
  e.dataset.pilot = p.id; who.append(el('b', '', p.name), el('i')); e.append(av, who, inp, sys, st); r = { e, av, who, inp, sys, st }; SO.rows.set(p.id, r); return r;
}
function soDraw() {
  const watch = soWatch(), D = $('soBody'); if (D.hidden) return;
  $('soPlan').hidden = watch; $('soErr').textContent = SO.err || (SO.at && !SO.L.length ? 'No hunter or trouble maker is sharing.' : ''); $('soErr').hidden = !$('soErr').textContent;
  for (const [id, r] of SO.rows) if (!SO.L.some((p) => p.id === id)) { r.e.remove(); SO.rows.delete(id); } /* first, so the box being typed in is not moved */
  const L = [...SO.L].sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === 'hunter' ? -1 : 1)).filter((p) => !watch || p.order), keep = new Set();
  let n = 0, all = 0, bad = 0; /* n = what Send would send: an order that is already set stays as it is */
  for (const p of L) {
    const r = soRow(p); keep.add(p.id); r.av.dataset.role = p.role;
    r.who.lastChild.textContent = p.ship ? kbName(p.ship, 'ship') : p.role === 'hunter' ? 'Hunter' : 'Trouble maker'; r.e.classList.toggle('off', !p.on);
    r.inp.hidden = watch; r.sys.hidden = !watch; r.st.className = 'soj';
    if (watch) { const i = soIdx(p.order.sys), [t, c] = soState(p); r.sys.textContent = i < 0 ? '?' : sName[i]; r.st.textContent = t; if (c) r.st.classList.add(c); }
    else {
      const v = SO.box.has(p.id) ? SO.box.get(p.id) : p.order && soIdx(p.order.sys) >= 0 ? sName[soIdx(p.order.sys)] : ''; if (document.activeElement !== r.inp && r.inp.value !== v) r.inp.value = v; if (v && !SO.box.has(p.id)) SO.box.set(p.id, v);
      const to = v.trim() ? findExact(v) : -1, from = soIdx(p.sys) >= 0 ? soIdx(p.sys) : findExact(SO.from), h = to >= 0 && from >= 0 ? gateHops(to)[from] : -1;
      const no = !!v.trim() && to < 0; if (no) bad++; if (to >= 0) { all++; if (!soSame(p, to)) n++; } r.inp.setAttribute('aria-invalid', String(no && document.activeElement !== r.inp));
      r.st.textContent = !p.on ? 'Switched off' : to >= 0 ? (h >= 0 ? soJ(h) : '') : !p.live && !p.key ? 'Tool closed' : p.game === false && !p.live ? 'Not in game' : ''; if (to < 0 || !p.on) r.st.classList.add('no');
    }
    if ($('soRows').children[keep.size - 1] !== r.e) $('soRows').insertBefore(r.e, $('soRows').children[keep.size - 1] || null);
  }
  for (const [id, r] of SO.rows) if (!keep.has(id)) { r.e.remove(); SO.rows.delete(id); }
  const back = soOrders().filter((p) => SO.box.has(p.id) && !SO.box.get(p.id).trim()).length;
  $('soGo').hidden = watch; $('soSave').hidden = watch; $('soEdit').hidden = $('soBack').hidden = !watch;
  $('soGo').textContent = SO.busy ? 'Sending…' : n ? 'Send ' + (n === L.length && n > 1 ? 'all ' : '') + n : back ? 'Take back ' + back : soOrders().length && !bad ? 'Back' : 'Send'; $('soGo').disabled = SO.busy || bad > 0 || !(n || back || soOrders().length); $('soSave').disabled = !all; $('soBack').disabled = SO.busy;
  const s = $('soLoad'); if (document.activeElement !== s) { s.textContent = ''; for (const [v, t] of [['', 'Plans'], ...SO.plans.map((p, i) => [String(i), p.n])]) { const o = el('option', '', t); o.value = v; s.append(o); } } s.hidden = !SO.plans.length;
}
async function soSend(list) {
  if (SO.busy || !list.length) return; SO.busy = true; const n = ++SO.n; soDraw();
  try { const { s, j } = await huCall('send', { op: 'go', list }); if (s === 200 && j && j.ok) { SO.got = n; SO.L = j.pilots; SO.err = ''; SO.edit = false; SO.box.clear(); } else SO.err = s === 429 ? 'Too many requests. Try again in a few seconds.' : 'Nothing was sent (' + ((j && j.error) || s) + ').'; }
  catch (_) { SO.err = 'The server could not be reached. Nothing was sent.'; }
  SO.busy = false; soDraw();
}
function soGo() { const out = []; for (const p of SO.L) { const v = (SO.box.get(p.id) || '').trim(), i = v ? findExact(v) : -1; if (i >= 0 && !soSame(p, i)) out.push([p.id, DATA.systems[i][0]]); else if (!v && p.order && SO.box.has(p.id)) out.push([p.id, 0]); } if (!out.length) { SO.edit = false; SO.box.clear(); soDraw(); return; } /* nothing changed */ soSend(out); }
function soRecall() { const i = findExact(SO.from); if (i < 0) { SO.edit = true; soDraw(); $('soFrom').focus(); flash('Fill in where they come home to.'); return; } soSend(soOrders().map((p) => [p.id, DATA.systems[i][0]])); }
async function soSuggest() { /* busy ratting systems a Black Ops can reach from the staging, not blue, no two close together; each goes to the pilot nearest to it */
  const from = findExact(SO.from); if (from < 0) { flash('Fill in your staging system first.'); $('soFrom').focus(); return; }
  const P = SO.L.filter((p) => p.on); if (!P.length) return;
  flash('Reading EVE\'s numbers…'); await Promise.all([loadActivity(), loadSov(), loadOwn()].map((x) => Promise.resolve(x).catch(() => {})));
  if (!IN.sovAt || !IN.cfg.own || +IN.cfg.own.char !== LG.id) { flash('EVE did not say who owns which space, so nothing is suggested: it could be our own. Try again in a few minutes.'); return; }
  const lim = rangeOf(SHIPS[0].base, RG.jdc) + 1e-9, set = new Uint8Array(N); for (let i = 0; i < N; i++) if (i !== from && !sHigh[i] && tdist(from, i) <= lim) set[i] = 1;
  const C = puRatting({ set }, 80).map((x) => x.i), pick = [];
  for (const gap of [5, 4, 3, 2]) for (const i of C) { if (pick.length >= P.length) break; if (!pick.some(([k, h]) => k === i || (h[i] >= 0 && h[i] < gap))) pick.push([i, gateHops(i)]); }
  if (!pick.length) { flash(ACT.at ? 'No busy ratting system in Black Ops range of ' + sName[from] + ' just now.' : 'EVE\'s activity numbers could not be read. Try again in a minute.'); return; }
  const free = [...P]; for (const p of SO.L) SO.box.set(p.id, '');
  for (const [i, h] of pick) { free.sort((a, b) => { const f = (p) => { const s = soIdx(p.sys) >= 0 ? soIdx(p.sys) : from; return h[s] < 0 ? 999 : h[s]; }; return f(a) - f(b); }); const p = free.shift(); SO.box.set(p.id, sName[i]); }
  SO.edit = true; soDraw(); if (pick.length < P.length) flash('Only ' + pick.length + ' good system' + (pick.length === 1 ? '' : 's') + ' in range, far enough apart.');
}
function soSave() { /* the systems, not the pilots: whoever is there gets them */
  const l = SO.L.map((p) => findExact(SO.box.get(p.id) || '')).filter((i) => i >= 0); if (!l.length) return; const c = new Map(); for (const i of l) c.set(sReg[i], (c.get(sReg[i]) || 0) + 1);
  const n = REGIONS[[...c].sort((a, b) => b[1] - a[1])[0][0]] + ', ' + l.length + ' systems (' + sName[l[0]] + (l.length > 1 ? '…' : '') + ')'; SO.plans = [{ n, from: SO.from, l: l.map((i) => DATA.systems[i][0]) }, ...SO.plans.filter((p) => p.n !== n)].slice(0, 10); store.set('nbo.plans', JSON.stringify(SO.plans)); flash('Plan saved: ' + n + '.'); soDraw();
}
function soLoad(k) { const p = SO.plans[k]; if (!p) return; const l = p.l.map(soIdx).filter((i) => i >= 0); if (p.from) { SO.from = p.from; $('soFrom').value = p.from; } SO.L.filter((x) => x.on).forEach((x, i) => SO.box.set(x.id, i < l.length ? sName[l[i]] : '')); SO.edit = true; soDraw(); }

/* ---------- the pilot: the order, the switch ---------- */
const soChar = (id) => (id === LG.id ? { id, name: LG.name, alt: null } : (() => { const a = HU.alts.find((x) => x.id === id); return a ? { id, name: a.name, alt: a } : null; })());
function soMine(id, s) { /* with every answer of the relay to a report */
  if (!s) SO.mine.delete(id); else SO.mine.set(id, s);
  if (s && s.order && s.on && !s.key && s.order.st === 'wait') soSetSelf(id, s);
  if (s && s.order && SO.seen[id] !== s.order.at && document.hidden && SO.hold[id] !== s.order.at) { SO.hold[id] = s.order.at; try { if (window.Notification && Notification.permission === 'granted') new Notification('NØRTH-BLACK-OPS', { body: s.order.by + ' wants ' + (soChar(id) || {}).name + ' in ' + sName[soIdx(s.order.sys)] }); } catch (_) { /* not available */ } }
  soCard();
}
async function soPost(id, body) { const c = soChar(id); if (!c) return null; const { s, j } = await huCall('send', body, 'POST', c.alt); if (s === 200 && j && j.ok) { if (j.send) SO.mine.set(id, j.send); else SO.mine.delete(id); } soCard(); renderHunters(false); return { s, j }; }
async function soWaypoint(c, sys) { /* 'set', 'noperm' or 'err' */
  const has = c.alt ? (c.alt.scopes || []).includes('esi-ui.write_waypoint.v1') : LG.hasWp; if (!has) return 'noperm';
  try { const tok = c.alt ? await altToken(c.alt, false) : await ensureToken(false), r = await fetch(ESI_BASE + '/ui/autopilot/waypoint?compatibility_date=' + CONFIG.esiDate + '&add_to_beginning=false&clear_other_waypoints=true&destination_id=' + (+sys), { method: 'POST', headers: { Authorization: 'Bearer ' + tok } }); return r.ok ? 'set' : 'err'; } catch (_) { return 'err'; }
}
async function soSetSelf(id, s) { const c = soChar(id), k = id; if (!c || SO.busyId.has(k)) return; SO.busyId.add(k); try { const o = s.order, st = await soWaypoint(c, o.sys); await soPost(id, { op: 'done', at: o.at, st }); } catch (_) { /* with the next answer again */ } SO.busyId.delete(k); }
function soCard() { /* one card at a time: an order first, then "you are a Hunter now" */
  const box = $('soCard'); let id = 0, s = null, order = false;
  if (LG.state === 'in') for (const [k, x] of SO.mine) if (x.order && SO.seen[k] !== x.order.at && soChar(k)) { id = k; s = x; order = true; break; }
  if (!id && LG.state === 'in') for (const [k, x] of SO.mine) if (x.info && !x.order && soChar(k)) { id = k; s = x; break; }
  box.hidden = !id; if (!id) { box.dataset.k = ''; return; }
  const c = soChar(id), key = JSON.stringify([id, s, HU.alts.length]); if (!order && box.dataset.k === key) return; box.dataset.k = key;
  const had = document.activeElement && box.contains(document.activeElement) ? document.activeElement.dataset.a : '', me = HU.alts.length ? ' (' + c.name + ')' : '', rows = [], B = [], b = (a, t, fn, pri) => { const x = btn('btn' + (pri ? ' pri' : ''), t, fn); x.dataset.a = a; B.push(x); };
  if (order) {
    const o = s.order, i = soIdx(o.sys), at = c.alt ? c.alt.sys : LG.loc.sys, h = i >= 0 && at >= 0 ? gateHops(i)[at] : -1, dist = h > 0 ? ', ' + soJ(h) : h === 0 ? ', you are there' : '';
    rows.push(el('span', '', o.by + ' wants you in' + me), el('b', '', i < 0 ? '?' : sName[i]), el('span', o.st === 'set' ? 'ok' : 'warnl', o.st === 'set' ? '✓ Destination set in EVE' + dist : o.st === 'off' ? 'Not set in EVE: you switched that off' : o.st === 'noperm' ? 'Not set in EVE: no permission yet' : o.st === 'err' ? 'EVE did not take it' : o.st === 'out' ? 'Set as soon as you are in the game' : 'Setting it in EVE…'));
    b('ok', 'OK', () => { SO.seen[id] = o.at; store.set('nbo.sent', JSON.stringify(SO.seen)); if (s.info) soPost(id, { op: 'told' }).catch(() => {}); soCard(); }, true);
    if (o.st === 'noperm') b('allow', 'Allow in EVE', () => startLogin('send')); if (o.st === 'err' || o.st === 'off') b('set', 'Set it now', async () => { const st = await soWaypoint(c, o.sys); if (st === 'set') soPost(id, { op: 'done', at: o.at, st }).catch(() => {}); else flash(st === 'noperm' ? 'This login has no permission to set a destination.' : 'EVE did not take it. Are you in the game?'); });
  } else {
    rows.push(el('strong', '', c.name + ' is a Hunter now'), el('span', '', 'Your FC can set your destination in EVE. Turn it off here, or any time in Settings › My characters.'));
    b('ok', 'OK', () => soPost(id, { op: 'told' }).catch(() => flash('The server could not be reached.')), true);
  }
  if (s.info && s.on) b('off', 'Turn off', () => soSwitch(id, false));
  if (!order && !s.key) b('allow', 'Allow with the browser closed', () => startLogin('send'));
  const t = el('div', 'sot'), r = el('div', 'row'); t.append(...rows); r.append(...B); box.textContent = ''; box.append(t, r); soPlace(); if (had) { const f = r.querySelector('[data-a="' + had + '"]') || r.firstChild; f.focus(); }
}
function soPlace() { /* under what is needed all the time: on a phone below the tools and the place line, on a PC below the tools */
  const b = (i) => { const e = $(i); return e && e.getClientRects().length ? e.getBoundingClientRect().bottom : 0; }; const c = $('soCard'), y = Math.round(Math.max(b('top'), b('tools'), innerWidth <= 700 ? b('hud') : 0) + 10); c.style.top = Math.max(8, Math.min(y, innerHeight - c.offsetHeight - 8)) + 'px'; /* whole, also on a phone held sideways */
}
async function soSwitch(id, on) { let r = null; try { r = await soPost(id, { op: on ? 'on' : 'off' }); } catch (_) { /* told below */ } flash(!r || r.s !== 200 ? 'The server could not be told. Try again.' : on ? 'ON: your FC may set your destination.' : 'OFF: your FC cannot set your destination.' + ' Settings › My characters switches it back.'); }
function soCharRow(id) { /* in Settings › My characters, for hunters and trouble makers */
  const s = SO.mine.get(id), c = soChar(id); if (!s || !c) return null;
  const w = el('div', 'socr'), sw = btn('btn sm', s.on ? 'ON' : 'OFF', () => soSwitch(id, !s.on)); sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', String(s.on)); sw.setAttribute('aria-label', 'FC may set the destination of ' + c.name); sw.dataset.soSw = id;
  const t = el('span', 'grow'); t.append(el('b', '', 'FC may set my destination'), el('span', 'sub', !s.on ? c.name + ': off' : s.key ? c.name + ': works with the browser closed' : c.name + ': while this page is open')); w.append(t);
  if (s.on && !s.key) { const a = btn('btn sm', 'Allow with the browser closed', () => startLogin('send')); a.dataset.soAllow = id; w.append(a); } w.append(sw); return w;
}
async function soKeyReturn(code, rec) { /* back from EVE: hand the narrow key to our server */
  const no = (t) => setStatus('bad', 'Nothing was changed.', t, 'login');
  try {
    const j = await tokenCall({ grant_type: 'authorization_code', code, client_id: rec.cid, code_verifier: rec.v }), who = readIdentity(j.access_token, rec.cid); if (!j.refresh_token) { no('EVE gave no lasting key. Try again.'); return; }
    if (LG.state !== 'in') { no('Log in here first, then allow it again.'); revokeLogin(j.refresh_token, rec.cid); return; }
    if (!soChar(who.id)) { no('You picked ' + who.name + ' at EVE, but that character is not on this page. Pick ' + LG.name + (HU.alts.length ? ' or one of your extra characters' : '') + '.'); revokeLogin(j.refresh_token, rec.cid); return; }
    for (let i = 0; i < 60 && HU.st !== 'in'; i++) await new Promise((r) => setTimeout(r, 250));
    const c = soChar(who.id), r = await soPost(who.id, { op: 'key', role: c.alt ? c.alt.role : HU.cfg.role, share: c.alt ? c.alt.share : HU.cfg.share, rt: j.refresh_token, cid: rec.cid });
    if (r && r.s === 200) { setStatus('', ''); flash(who.name + ': your FC can set your destination, also with the browser closed.'); }
    else { revokeLogin(j.refresh_token, rec.cid); no(r && r.j && r.j.error === 'not_a_hunter' ? who.name + ' is no hunter or trouble maker now.' : r && r.j && r.j.error === 'bad_key' ? 'EVE did not give every permission that is needed. Try again and accept them.' : 'The server did not take it (' + ((r && r.j && r.j.error) || (r && r.s) || 'no answer') + '). Try again.'); }
  } catch (e) { no(String(e && e.message || e)); }
}
function bindSend() {
  const p = readJson('nbo.plans'), s = readJson('nbo.sent'); if (Array.isArray(p)) SO.plans = p.filter((x) => x && typeof x.n === 'string' && Array.isArray(x.l)).slice(0, 10); if (s && typeof s === 'object') SO.seen = s;
  SO.from = store.get('nbo.staging') || ''; $('soFrom').value = SO.from;
  $('soTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-so]'); if (!b) return; SO.tab = b.dataset.so; clearTimeout(SO.t); SO.t = 0; soTabs(); soDraw(); });
  $('soFrom').addEventListener('input', () => { const i = findExact($('soFrom').value); if (i >= 0) { SO.from = sName[i]; store.set('nbo.staging', SO.from); } else SO.from = ''; soDraw(); });
  $('soSug').addEventListener('click', soSuggest); $('soGo').addEventListener('click', soGo); $('soSave').addEventListener('click', soSave); $('soBack').addEventListener('click', soRecall);
  $('soEdit').addEventListener('click', () => { SO.edit = true; SO.box.clear(); soDraw(); }); $('soLoad').addEventListener('change', () => { const v = $('soLoad').value; $('soLoad').value = ''; $('soLoad').blur(); if (v !== '') soLoad(+v); });
  addEventListener('resize', () => { if (!$('soCard').hidden) soPlace(); });
  document.addEventListener('visibilitychange', () => { if (soOpen()) soPoll(); });
}
