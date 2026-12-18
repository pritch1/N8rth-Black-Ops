/* feedback (v0.17.12): any pilot sends a short note from Settings to our relay (EVE login optional; with it, the character name goes
   with the note). The page Admin (the relay's SHARED_ADMINS) reads, copies and deletes them in Settings. Nothing else is sent. */
const FB = { sending: false, notes: null };
const fbUrl = () => huUrl() ? huUrl() + '/feedback' : '';
async function fbHeaders(json) {
  const h = { Accept: 'application/json' }; if (json) h['Content-Type'] = 'application/json';
  if (LG.state === 'in') { try { h.Authorization = 'Bearer ' + await ensureToken(false); } catch (_) { /* send without the name */ } }
  return h;
}
function fbRender() {
  const nm = $('fbWho'); if (nm) nm.textContent = LG.state === 'in' ? 'Sent with your character name (' + LG.name + ') and the page version. Nothing else.' : 'Sent without a name (log in with EVE to add your character name). Only the note and the page version are sent.';
  const n = $('fbText'), c = $('fbCount'); if (n && c) c.textContent = n.value.length + ' / 1000';
  const w = $('fbAdminWrap'); if (w) w.hidden = !(LG.state === 'in' && (SH.admin || isAdmin())); /* 0.17.16: page Admin too (the relay still checks) */
}
async function fbSend() {
  const t = $('fbText'), text = t.value.trim();
  if (FB.sending) return;
  if (text.length < 2) { flash('Type a note first.'); return; }
  if (!fbUrl()) { flash('No server set, so feedback cannot be sent.'); return; }
  FB.sending = true; $('fbSend').disabled = true;
  try {
    const r = await fetch(fbUrl(), { method: 'POST', headers: await fbHeaders(true), body: JSON.stringify({ text, page: 'tool', ver: VERSION }), cache: 'no-store' });
    if (r.status === 429) throw new Error('too many notes just now; try again in 10 minutes');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    t.value = ''; t.blur(); flash('Thanks, your note was sent.');
  } catch (e) { flash('Could not send: ' + (e && e.message || e)); }
  FB.sending = false; $('fbSend').disabled = false; fbRender();
}
async function fbLoad() {
  const box = $('fbBox'); if (!box) return;
  box.textContent = 'Loading…';
  try {
    const r = await fetch(fbUrl(), { headers: await fbHeaders(false), cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    FB.notes = (await r.json()).notes || []; fbList();
  } catch (e) { box.textContent = 'Could not load the notes (' + (e && e.message || e) + ').'; }
}
const fbLine = (n) => new Date(n.at).toISOString().slice(0, 16).replace('T', ' ') + ' EVE · ' + (n.name || 'no name') + (n.ver ? ' · v' + n.ver : '') + (n.page ? ' · ' + n.page : '');
function fbList() {
  const box = $('fbBox'); if (!box || !FB.notes) return;
  box.textContent = '';
  box.append(el('div', 'str', FB.notes.length ? FB.notes.length + ' note' + (FB.notes.length === 1 ? '' : 's') + ' (kept 90 days)' : 'No notes yet.'));
  for (const n of FB.notes) {
    const row = el('div', 'fbn'); row.dataset.fb = n.id;
    row.append(el('div', 'sub', fbLine(n)), el('div', 'fbt', n.text));
    const d = el('button', 'btn sm', 'Delete'); d.type = 'button';
    d.addEventListener('click', async () => {
      d.disabled = true;
      try { const r = await fetch(fbUrl() + '?del=' + encodeURIComponent(n.id), { method: 'POST', headers: await fbHeaders(false), cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); FB.notes = FB.notes.filter((x) => x.id !== n.id); fbList(); }
      catch (e) { d.disabled = false; flash('Could not delete (' + (e && e.message || e) + ').'); }
    });
    row.append(d); box.append(row);
  }
}
async function fbCopy() {
  if (!FB.notes || !FB.notes.length) { flash('Press Show notes first.'); return; }
  const text = FB.notes.map((n) => '- ' + fbLine(n) + ': ' + n.text.replace(/\s*\n\s*/g, ' / ')).join('\n');
  try { await navigator.clipboard.writeText(text); flash('Copied ' + FB.notes.length + ' notes. Paste them to Claude to file in the inbox.'); }
  catch (_) { const t = $('fbText'); t.value = text; t.select(); flash('Copy did not work here: the notes are in the box above, selected.'); }
}
/* 0.17.51 (security review S1, option B): the page Admin sees the pictures added to Discord cards and removes one (relay 0.17.16) */
const CP = { cards: null };
const cpUrl = () => huUrl() ? huUrl() + '/card' : '';
async function cpLoad() {
  const box = $('cpBox'); if (!box) return;
  box.textContent = 'Loading…';
  try { const r = await fetch(cpUrl(), { headers: await fbHeaders(false), cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); CP.cards = (await r.json()).cards || []; cpList(); }
  catch (e) { box.textContent = 'Could not load the card pictures (' + (e && e.message || e) + ').'; }
}
function cpList() {
  const box = $('cpBox'); if (!box || !CP.cards) return;
  box.textContent = '';
  box.append(el('div', 'str', CP.cards.length ? CP.cards.length + ' card picture' + (CP.cards.length === 1 ? '' : 's') : 'No card pictures.'));
  for (const c of CP.cards) {
    const row = el('div', 'fbn cpn'); row.dataset.cp = c.id;
    const a = el('a'); a.href = cpUrl().replace(/\/card$/, '/b/' + c.id); a.target = '_blank'; a.rel = 'noopener noreferrer';
    const im = el('img'); im.src = cpUrl().replace(/\/card$/, '/b/' + c.id + '.jpg'); im.alt = 'Card picture'; im.width = 240; im.height = 126; im.loading = 'lazy'; im.decoding = 'async'; im.referrerPolicy = 'no-referrer'; a.append(im);
    const what = new Date(c.at).toISOString().slice(0, 16).replace('T', ' ') + ' EVE · ' + (c.sysN || []).join(', ') + (c.shipN ? ' · ' + (c.loss ? 'loss: ' : '') + c.shipN : '');
    const d = el('button', 'btn sm', 'Remove picture'); d.type = 'button';
    d.addEventListener('click', async () => {
      d.disabled = true;
      try { const r = await fetch(cpUrl() + '?del=' + encodeURIComponent(c.id), { method: 'POST', headers: await fbHeaders(false), cache: 'no-store' }); if (!r.ok && r.status !== 404) throw new Error('HTTP ' + r.status); CP.cards = CP.cards.filter((x) => x.id !== c.id); cpList(); }
      catch (e) { d.disabled = false; flash('Could not remove (' + (e && e.message || e) + ').'); }
    });
    row.append(a, el('div', 'sub', what), d); box.append(row);
  }
}
function bindFeedback() {
  $('cpLoad').addEventListener('click', cpLoad);
  $('fbSend').addEventListener('click', fbSend);
  $('fbText').addEventListener('input', fbRender);
  $('fbLoad').addEventListener('click', fbLoad);
  $('fbCopy').addEventListener('click', fbCopy);
  fbRender();
}
