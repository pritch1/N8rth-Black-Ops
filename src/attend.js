/* offers: atOpen, atClose, bindAttend */
/* attend: fleet attendance (0.17.102). Who flew in our fleets, in what, over 7, 30 or 90 days. FC and Admin only: the server refuses everyone else.
   The server keeps one record per fleet (GET /r/<room>/att, relay/attend.js); every number here is added up from those. */
const AT = { data: null, err: '', busy: false, days: 30, blops: false, list: false, from: null };
const AT_POD = [670, 33328];
const atShip = (id) => (SDB.id.get(id) || [])[1] || 'Ship #' + id;
const atBlops = (id) => { const s = SDB.id.get(id); return !!s && SDB.groups[s[3]] === 'Black Ops'; };
const atDay = (t) => new Date(t).toISOString().slice(0, 10), atHm = (t) => new Date(t).toISOString().slice(11, 16);
function atSum() { /* the fleets chosen, and one row per pilot */
  const since = AT.data.now - AT.days * 86400000, fleets = AT.data.fleets.filter((f) => f.t0 >= since && (!AT.blops || f.p.some((p) => p[2].some(atBlops)))), by = new Map();
  for (const f of fleets) for (const [id, name, ships, k, l] of f.p) {
    let r = by.get(id); if (!r) by.set(id, r = { id, name, n: 0, k: 0, l: 0, ships: new Map() }); /* newest fleet first: the newest name stays */
    r.n++; r.k += k; r.l += l; for (const s of ships) if (!AT_POD.includes(s)) r.ships.set(s, (r.ships.get(s) || 0) + 1);
  }
  const rows = [...by.values()].sort((a, b) => b.n - a.n || b.k - a.k || a.name.localeCompare(b.name));
  for (const r of rows) r.txt = [...r.ships].sort((a, b) => b[1] - a[1] || atShip(a[0]).localeCompare(atShip(b[0]))).map(([s, n]) => atShip(s) + ' ' + n);
  return { fleets, rows };
}
async function atLoad() {
  AT.busy = true; AT.err = ''; atRender();
  try {
    const { s, j } = await huCall('att');
    if (s === 200 && j && j.ok && Array.isArray(j.fleets)) AT.data = j;
    else AT.err = s === 404 ? 'The server does not give this out: it is for FC and Admin.' : 'The server refused that (' + ((j && j.error) || s) + ').';
  } catch (_) { AT.err = 'The server could not be reached.'; }
  AT.busy = false; atRender();
}
function atOpen(from) { AT.from = from || null; $('att').hidden = false; $('attX').focus(); atLoad(); }
function atClose() { if ($('att').hidden) return; $('att').hidden = true; AT.data = null; const b = AT.from && AT.from.isConnected ? AT.from : $('opAtt'); if (b) b.focus(); }
async function atCopy(sheet) {
  const { fleets, rows } = atSum(), head = 'Fleet attendance, last ' + AT.days + ' days' + (AT.blops ? ', Black Ops fleets' : '') + ': ' + fleets.length + ' fleet' + (fleets.length === 1 ? '' : 's');
  let t;
  if (sheet) t = ['Pilot\tFleets\tOut of\tKills\tLosses\tShips', ...rows.map((r) => [r.name, r.n, fleets.length, r.k, r.l, r.txt.join(', ')].join('\t'))].join('\n');
  else { /* one Discord message holds 2,000 letters */
    const l = ['**' + head + '**']; let n = l[0].length;
    for (const [i, r] of rows.entries()) { const x = r.name + ': ' + r.n + (r.txt.length ? ' (' + r.txt.slice(0, 3).join(', ') + ')' : ''); if (n + x.length > 1850) { l.push('and ' + (rows.length - i) + ' more'); break; } l.push(x); n += x.length + 1; }
    t = l.join('\n');
  }
  try { await navigator.clipboard.writeText(t); flash(sheet ? 'Copied. Paste it into a spreadsheet.' : 'Copied for Discord.'); } catch (_) { flash('This browser did not allow copying.'); }
}
function atPick(box, list) { box.textContent = ''; for (const [label, on, fn] of list) { const b = btn('btn sm', label, () => { fn(); atRender(); const again = [...box.children].find((x) => x.textContent === label); if (again) again.focus(); }); b.setAttribute('aria-pressed', String(on)); box.append(b); } }
function atRender() {
  const st = $('attState'), R = $('attRows'), F = $('attFleets'); st.className = 'sub' + (AT.err ? ' warnl' : '');
  R.textContent = ''; F.textContent = ''; $('attCopy').hidden = $('attBox').hidden = true;
  atPick($('attDays'), [7, 30, 90].map((d) => [d + ' days', AT.days === d, () => { AT.days = d; }]));
  atPick($('attKind'), [['All fleets', !AT.blops, () => { AT.blops = false; }], ['Black Ops only', AT.blops, () => { AT.blops = true; }]]);
  if (AT.err || !AT.data) { st.textContent = AT.err || 'Loading…'; return; }
  const { fleets, rows } = atSum(), wait = fleets.filter((f) => f.k === null).length;
  st.textContent = !fleets.length ? 'No ' + (AT.blops ? 'Black Ops ' : '') + 'fleet recorded in the last ' + AT.days + ' days.'
    : fleets.length + ' fleet' + (fleets.length === 1 ? '' : 's') + ', ' + rows.length + ' characters.' + (wait ? ' Kills of ' + wait + ' fleet' + (wait === 1 ? '' : 's') + ' not counted yet.' : '');
  if (!fleets.length) return;
  for (const r of rows) {
    const w = el('div', 'atr'), h = el('div', 'ath'), b = el('div', 'atb'), i = el('i'); w.dataset.pilot = r.id;
    h.append(el('b', '', r.name), el('span', '', r.n + ' of ' + fleets.length)); i.style.width = Math.round(r.n / fleets.length * 100) + '%'; b.append(i);
    w.append(h, b, el('div', '', r.txt.join(' · ') || 'Ship not known'), el('div', 'sub', 'Kills ' + r.k + ' · Losses ' + r.l)); R.append(w);
  }
  for (const f of fleets) {
    const w = el('div', 'opr'); w.append(el('b', '', atDay(f.t0).slice(5) + ' ' + atHm(f.t0) + '–' + atHm(f.t1)), el('span', '', f.by + ' · ' + f.p.length + ' in fleet · ' + (f.k === null ? 'kills not counted' : f.k + ' killed, ' + f.l + ' lost')));
    if (/^[A-Za-z0-9_-]{16}$/.test(f.rep || '')) { const a = el('a', '', 'Report'); a.href = 'report.html?rep=' + f.rep; a.target = '_blank'; a.rel = 'noopener'; w.append(a); }
    F.append(w);
  }
  $('attCopy').hidden = $('attBox').hidden = false;
}
function bindAttend() {
  $('attX').addEventListener('click', atClose); $('att').addEventListener('click', (e) => { if (e.target === $('att')) atClose(); });
  $('attCopyD').addEventListener('click', () => atCopy(false)); $('attCopyS').addEventListener('click', () => atCopy(true));
}
