/* offers: ST, statusCheck, renderStatus, bindStatus */
/* status (M16): server status panel in Settings. Intel server: health, version, collector times, last error and its own D1 use
   today against the free plan. Relay: health and version. Read only when Settings opens (at most once a minute) or on "Check now". */
const ST = { at: 0, busy: false, intel: null, sum: null, relay: null };
async function stGet(url, login) {
  try { const r = await fetch(url, { cache: 'no-store', headers: login ? await intelHead() : { Accept: 'application/json' } }); let j = null; try { j = await r.json(); } catch (_) { j = null; } return { s: r.status, j }; }
  catch (e) { return { s: 0, j: null }; }
}
async function statusCheck(force) {
  if (!advancedVisible()) { renderStatus(); return; } /* 0.17.7: server status is for the page Admin only (or ?setup on this browser) */
  if (ST.busy || (!force && ST.at && Date.now() - ST.at < 60000)) { renderStatus(); return; }
  ST.busy = true; renderStatus();
  const iu = inUrl(), ru = huUrl();
  [ST.intel, ST.sum, ST.relay] = await Promise.all([iu ? stGet(iu + '/api/v1/health') : null, iu ? stGet(iu + '/api/v1/summary', true) : null, ru ? stGet(ru + '/health') : null]);
  ST.at = Date.now(); ST.busy = false; renderStatus();
}
const stAge = (t) => { if (!t) return 'never'; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 120 ? m + ' min ago' : Math.round(m / 60) + ' h ago'; };
const stPct = (a, b) => (b ? Math.min(100, (100 * a) / b) : 0);
function stRow(box, label, text, lvl) { const d = el('div', 'str' + (lvl ? ' ' + lvl : '')); d.append(el('span', 'stl', label), el('span', 'stv', text)); box.append(d); return d; }
function stBar(box, label, used, free) {
  const p = stPct(used, free), d = stRow(box, label, used.toLocaleString('en-GB') + ' of ' + free.toLocaleString('en-GB') + ' (' + (p < 0.1 && used ? '<0.1' : p.toFixed(1)) + '%)', p >= 80 ? 'bad' : p >= 50 ? 'warn' : '');
  const b = el('div', 'stbar'), i = el('i'); i.style.width = Math.max(p, used ? 1 : 0).toFixed(1) + '%'; b.append(i); d.append(b);
}
function renderStatus() { if (typeof fbRender === 'function') fbRender(); urShow();
  const box = $('stBox'); if (!box) return;
  $('stWrap').hidden = !advancedVisible(); if (!advancedVisible()) return;
  box.textContent = ''; $('stCheck').disabled = ST.busy;
  if (ST.busy && !ST.at) { box.append(el('p', 'sub', 'Checking…')); return; }
  if (!ST.at) { box.append(el('p', 'sub', 'Not checked yet.')); return; }
  const h = ST.intel, s = ST.sum && ST.sum.j, c = s && s.collector;
  if (!inUrl()) stRow(box, 'Intel server', 'not set up on this copy', 'warn');
  else if (!h || h.s !== 200 || !h.j || !h.j.ok) stRow(box, 'Intel server', 'not reachable' + (h && h.s ? ' (HTTP ' + h.s + ')' : ''), 'bad');
  else {
    stRow(box, 'Intel server', 'OK · v' + h.j.version);
    if (s) {
      stRow(box, 'Kill feed', c && c.r2z2 ? 'last read ' + stAge(c.r2z2.at) : 'no reading yet', c && c.r2z2 && Date.now() - c.r2z2.at < 30 * 60000 ? '' : 'warn');
      stRow(box, 'ESI sample', c && c.esiSampledAt ? stAge(c.esiSampledAt) : 'none yet', c && c.esiSampledAt && Date.now() - c.esiSampledAt < 2 * 3600000 ? '' : 'warn');
      stRow(box, 'Summary built', s.generatedAt ? stAge(s.generatedAt) : (s.pending || 'not yet'), s.generatedAt && Date.now() - s.generatedAt < 30 * 60000 ? '' : 'warn');
      /* 0.17.17: only new and current errors: one with a time, from the last 24 h. "Current" if the feed has not read since it; else "fixed since". */
      const m = c && c.lastError ? /^(\d{4}-\d\d-\d\dT[\d:.]+Z)\s+(.*)$/.exec(c.lastError) : null, at = m ? Date.parse(m[1]) : 0;
      if (at && Date.now() - at < 86400000) { const fixed = c.r2z2 && c.r2z2.at > at; stRow(box, 'Collector error', stAge(at) + (fixed ? ' (fixed since: the feed read after it)' : '') + ': ' + m[2], fixed ? 'warn' : 'bad'); }
      else stRow(box, 'Collector error', 'none in the last 24 h');
      if (c && c.old) stRow(box, 'Old corp kills', c.old.added + ' added, ' + (c.old.why === 'database_full' ? 'stopped: the database is nearly full' : c.old.done ? 'all read' : 'now at ' + c.old.month + (c.old.why ? ' (' + c.old.why + ')' : '')) + (c.old.skipped ? ', ' + c.old.skipped + ' pages skipped' : '') + (c.old.full ? ', ' + c.old.full + ' months cut off at 20,000' : ''), c.old.why || c.old.skipped || c.old.full ? 'warn' : '');
      const u = c && c.usageToday;
      if (u) { stBar(box, 'Database reads today (UTC)', +u.r || 0, +u.freeReads || 5000000); stBar(box, 'Database writes today (UTC)', +u.w || 0, +u.freeWrites || 100000); }
      else stRow(box, 'Database use today', 'not counted yet (needs intel server 0.16.0)', 'warn');
    } else stRow(box, 'Summary', 'could not be read' + (ST.sum && ST.sum.s ? ' (HTTP ' + ST.sum.s + ')' : ''), 'warn');
  }
  const r = ST.relay;
  if (!huUrl()) stRow(box, 'HUNTERS relay', 'not set up on this copy', 'warn');
  else if (!r || r.s !== 200 || !r.j || !r.j.ok) stRow(box, 'HUNTERS relay', 'not reachable' + (r && r.s ? ' (HTTP ' + r.s + ')' : ''), 'bad');
  else stRow(box, 'HUNTERS relay', 'OK · v' + r.j.version);
  box.append(el('p', 'sub', 'Checked ' + new Date(ST.at).toTimeString().slice(0, 5) + '.'));
}
function bindStatus() { $('stCheck').addEventListener('click', () => statusCheck(true)); bindRoles(); bindAttend(); bindSend(); bindLocator(); bindFeedback(); renderStatus(); }
