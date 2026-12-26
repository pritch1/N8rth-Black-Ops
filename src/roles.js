/* offers: UR, urShow, urCall, urClose, bindRoles */
/* roles: "Users and roles" (v0.17.69). One list of the pilots who use the tool and one set of roles for the whole site
   (kept on our relay, GET/POST /roles). FC and above open it from Settings. FCs give Hunter and approve pilots to see hunters; Admins
   also give Admin and FC; only the owner gives Locator. The owner (page Admin) is always on top and nobody else can change them. The relay checks every change:
   what this page hides or shows is only for comfort. */
const UR = { data: null, open: 0, filter: 'All', ask: '', busy: false, err: '', from: null };
const UR_TAGS = ['Admin', 'FC', 'Locator', 'Hunter', 'Trouble maker', 'Fleet'];
const urMay = () => LG.state === 'in' && (SH.admin || !!(HU.me && (HU.me.admin || HU.me.fc)));
const urTags = (p) => p.admin ? ['Admin', ...(p.locator && !p.owner ? ['Locator'] : [])] : [p.fc ? 'FC' : '', p.locator ? 'Locator' : '', p.hunter ? 'Hunter' : p.role === 'trouble' ? 'Trouble maker' : p.last ? 'Fleet' : ''].filter(Boolean);
const urAgo = (t) => { if (!t) return 'not seen in the last 7 days'; const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return 'seen ' + (m < 15 ? 'now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'); };
const UR_ERR = { not_allowed: 'Your role does not allow that.', owner: 'The owner cannot be changed.', last_admin: 'That is the last Admin.', not_found: 'Only an FC or Admin can open this list.', slow_down: 'Too many requests just now. Try again in a few seconds.', eve_unreachable: 'EVE could not confirm your corporation just now. Try again in a minute.' };
function urShow() { const w = $('urWrap'); if (w) w.hidden = !urMay(); if (!urMay() && $('users') && !$('users').hidden) urClose(); if (!urMay()) atClose(); }
async function urCall(body) {
  UR.busy = true; UR.err = '';
  try {
    const r = await fetch(huUrl() + '/roles', { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { Authorization: 'Bearer ' + await ensureToken(false), Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => null);
    if (r.status === 200 && j && j.ok) UR.data = j; else UR.err = UR_ERR[j && j.error] || 'The server refused that (' + ((j && j.error) || r.status) + ').';
  } catch (_) { UR.err = 'The server could not be reached.'; }
  UR.busy = false; urRender();
  return !UR.err;
}
async function urSet(op, p) {
  if (UR.busy) return;
  UR.ask = '';
  if (await urCall({ op, id: p ? p.id : 0, name: p ? p.name : '' })) huPoll(); /* your own view follows at once */
}
function urOpen(from) { UR.from = from || null; UR.open = 0; UR.ask = ''; $('users').hidden = false; $('usersX').focus(); urRender(); urCall(); }
function urClose() { if ($('users').hidden) return; $('users').hidden = true; if (UR.from && UR.from.isConnected) UR.from.focus(); }
function urBtn(label, on, fn, key) { const b = el('button', 'btn sm', label); b.type = 'button'; if (on !== null) b.setAttribute('aria-pressed', String(on)); if (key) b.dataset.ur = key; b.addEventListener('click', fn); return b; }
function urAsk(text, yes, go) { const d = el('div', 'row urask'); d.append(el('span', 'warnl', text), urBtn(yes, null, go, 'yes'), urBtn('Cancel', null, () => { UR.ask = ''; urRender(); }, 'no')); return d; }
function urEdit(p, me) {
  const box = el('div', 'ured'), row = (label, ...b) => { const r = el('div', 'row'); r.append(...b); box.append(el('div', 'sub', label), r); };
  if (p.admin) box.append(el('div', 'sub', 'An Admin has every role' + (p.owner ? '.' : ' except Locator, which only the owner gives.') + ' They choose what to show as in HUNTERS.'));
  else row('Hunter (given only; hidden from other pilots)', urBtn('Hunter', p.hunter, () => urSet(p.hunter ? 'revokeHunter' : 'grantHunter', p), 'hunter'));
  if (p.owner) return box;
  if (!p.admin && (p.hunter || p.role === 'trouble' || p.approved)) {
    row(p.hunter ? 'Approved: this hunter and the other approved hunters see each other.' : 'Approved: this pilot sees your hunters, and hunters see them while they are a trouble maker.',
      urBtn('Approved to see hunters', p.approved, () => urSet(p.approved ? 'unapprove' : 'approve', p), 'approved'));
  }
  if (!p.hunter && !p.admin) box.append(el('div', 'sub', 'Trouble maker or Fleet is the pilot\'s own choice.'));
  if (me.admin) {
    row('Access', urBtn('Admin', p.admin, () => { if (p.admin) urSet('revokeAdmin', p); else { UR.ask = 'admin:' + p.id; urRender(); } }, 'admin'), ...(p.admin ? [] : [urBtn('FC', p.fc, () => urSet(p.fc ? 'revokeFC' : 'grantFC', p), 'fc')]), ...(me.owner ? [urBtn('Locator', p.locator, () => { UR.ask = 'loc:' + p.id; urRender(); }, 'locator')] : []));
    if (UR.ask === 'loc:' + p.id) box.append(p.locator ? urAsk('Take Locator from ' + p.name + '? The keys of their locator characters are deleted.', 'Yes, take it', () => urSet('revokeLocator', p)) : urAsk('Give Locator to ' + p.name + '? They see and change the whole target list.', 'Yes, give it', () => urSet('grantLocator', p)));
    if (me.owner && p.alts) box.append(el('div', 'sub', 'Locator characters: ' + p.alts.join(', ') + '.'));
    if (UR.ask === 'admin:' + p.id) box.append(urAsk('Make ' + p.name + ' an Admin?', 'Yes, make Admin', () => urSet('grantAdmin', p)));
  }
  return box;
}
function urRender() {
  const D = UR.data, me = (D && D.me) || {}, st = $('urState'), F = $('urFilters'), R = $('urRows'), A = $('urAll'); if (!st) return;
  st.className = 'sub' + (UR.err ? ' warnl' : '');
  st.textContent = UR.err || (!D ? 'Loading…' : 'Active now: ' + D.now + ' · today: ' + D.today + ' · last 7 days: ' + D.week + '.');
  F.textContent = ''; R.textContent = ''; A.textContent = ''; if (!D) return;
  for (const f of ['All', ...UR_TAGS]) F.append(urBtn(f, UR.filter === f, () => { UR.filter = f; urRender(); }));
  const grp = (t) => { const h = (Date.now() - t) / 3600000; return !t ? 3 : h < 0.25 ? 0 : h < 24 ? 1 : 2; }; /* now, last day, last week, not seen: by name inside each, so rows do not jump while you tap */
  const q = $('urFind').value.trim().toLowerCase(), P = [...D.pilots].sort((a, b) => (b.owner - a.owner) || grp(a.last) - grp(b.last) || a.name.localeCompare(b.name));
  let n = 0;
  for (const p of P) {
    if (!p.owner && ((q && !p.name.toLowerCase().includes(q)) || (UR.filter !== 'All' && !urTags(p).includes(UR.filter)))) continue;
    n++;
    const can = !p.owner || p.id === me.id, w = el('div', 'ur' + (p.owner ? ' own' : '')), h = el('button', 'urh'), l = el('span', 'grow'), t = el('span', 'urtags'); h.type = 'button'; w.dataset.pilot = p.id;
    l.append(el('b', '', p.name + (p.id === me.id ? ' (you)' : '')), el('span', 'sub', (p.owner ? 'Owner · ' : '') + urAgo(p.last) + (p.approved ? ' · approved to see hunters' : '')));
    for (const x of urTags(p)) { const g = el('span', 'urtag', x); g.dataset.tag = x; t.append(g); }
    h.append(l, t); h.disabled = !can; h.setAttribute('aria-expanded', String(UR.open === p.id)); h.addEventListener('click', () => { UR.open = UR.open === p.id ? 0 : p.id; UR.ask = ''; urRender(); });
    w.append(h); if (can && UR.open === p.id) w.append(urEdit(p, me));
    R.append(w);
  }
  if (!n) R.append(el('div', 'sub', 'Nobody matches.'));
  if (me.admin) A.append(UR.ask === 'allfc' ? urAsk('Take FC from everyone except the owner?', 'Yes, take it', () => urSet('revokeAllFC')) : urBtn('Revoke all FC', null, () => { UR.ask = 'allfc'; UR.open = 0; urRender(); }, 'allfc'));
}
function bindRoles() {
  $('urOpen').addEventListener('click', () => urOpen($('urOpen')));
  $('usersX').addEventListener('click', urClose);
  $('users').addEventListener('click', (e) => { if (e.target === $('users')) urClose(); });
  $('urFind').addEventListener('input', urRender);
  $('acctChars').addEventListener('click', () => { closeAcct(); openTool('settings'); $('charsHead').scrollIntoView({ block: 'start' }); });
  urShow();
}
