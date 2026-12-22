/* shared: Ansiblex bridges and pinned structures for the whole corporation (v0.17.2). Kept on our relay, not just in this browser, so every pilot
   of the corporation sees them on any device once logged in (no room needed). Only the page Admin (the relay's SHARED_ADMINS) changes
   them: the Admin's own list IS the alliance list, so every change the Admin makes (add, remove, EVE import) is saved for everyone.
   Other pilots may still add their own, kept on their browser only. */
const SH = { ansi: '', harb: [], at: 0, byName: '', admin: false, loaded: false, err: '', pushT: 0, sent: '', gen: -1 };
/* 0.17.67 (O-11): corporation only. The relay says who is in; this only decides what the screen shows (the lock is on the servers).
   A pilot this browser has not seen confirmed before waits on the landing page until the relay answers. If the relay cannot be
   reached the map opens anyway: without the servers' yes it shows public data only. */
const GATE = { st: 'open', msg: '', t: 0 };
function gateStart() {
  clearTimeout(GATE.t); GATE.msg = ''; GATE.st = 'open';
  if (!shUrl() || store.get('nbo.member') === String(LG.id)) return;
  GATE.st = 'check'; GATE.t = setTimeout(() => gateOpen(false), 10000);
}
function gateOpen(member) {
  clearTimeout(GATE.t); if (member) store.set('nbo.member', String(LG.id));
  if (GATE.st !== 'open') { GATE.st = 'open'; landSync(); }
}
function notCorp() { /* the relay answered "not_corp" for the main login: back to the landing page */
  if (LG.state !== 'in') return;
  const name = LG.name; clearTimeout(GATE.t); GATE.st = 'open'; store.del('nbo.member');
  GATE.msg = name + ' is not in The Northerners.';
  logout('corp');
  setStatus('bad', GATE.msg, 'This tool is for pilots of the corporation only. If you joined just now, EVE can take up to an hour to show it.', 'login');
}
const shUrl = () => huUrl() ? huUrl() + '/shared' : '';
async function shLoad() {
  if (LG.state !== 'in' || !shUrl() || SH.gen === LG.gen) return;
  const gen = SH.gen = LG.gen;
  try {
    const r = await fetch(shUrl(), { headers: { Authorization: 'Bearer ' + await ensureToken(false), Accept: 'application/json' }, cache: 'no-store' });
    if (gen !== LG.gen) return;
    if (r.status === 403 && ((await r.json().catch(() => null)) || {}).error === 'not_corp') { notCorp(); return; }
    if (r.status === 404) { SH.err = 'not in the corporation'; SH.loaded = false; gateOpen(false); shApply(); return; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    SH.ansi = String(j.ansi || ''); SH.harb = Array.isArray(j.harb) ? j.harb : []; SH.at = +j.at || 0; SH.byName = j.byName || ''; SH.admin = !!j.admin; SH.loaded = true; SH.err = ''; SH.member = j.member === true ? LG.id : 0; gateOpen(true); showBuildLink(); shPing(); { const w = $('seenWrap'); if (w) w.hidden = !SH.admin; } fbRender(); /* 0.17.5 */
    if (SH.admin) { /* the Admin's browser and the alliance list become one: merge both, then save if anything was only here */
      const lines = new Set(String(PU.cfg.ansi || '').split(/\n+/).map((s) => s.trim()).filter(Boolean));
      for (const l of SH.ansi.split(/\n+/)) if (l.trim()) lines.add(l.trim());
      PU.cfg.ansi = [...lines].join('\n').slice(0, 4000); $('puAnsi').value = PU.cfg.ansi; store.set('nbo.pulsecfg', JSON.stringify(PU.cfg));
      for (const [id, k] of SH.harb) { const i = idById.get(+id); if (i !== undefined && !IN.cfg.harb.some((h) => h.i === i)) IN.cfg.harb.push({ i, kind: k }); }
      saveIntel();
      SH.sent = shPayloadText(); if (SH.sent !== JSON.stringify({ ansi: SH.ansi, harb: SH.harb })) shPush();
    }
  } catch (e) { SH.err = String(e && e.message || e); if (gen === LG.gen) { SH.gen = -1; gateOpen(false); clearTimeout(SH.retryT); SH.retryT = setTimeout(shLoad, 60000); } } /* 0.17.67: asked again after a minute */
  shApply();
}
/* ---------- 0.17.5: check-in every 10 minutes while the page is open and visible; the page Admin sees who uses the tool ---------- */
function shPing() {
  clearTimeout(SH.pingT);
  SH.pingT = setTimeout(async () => {
    if (LG.state === 'in' && shUrl() && SH.loaded) { /* 0.17.19: also with the tab in the background (game in front) */ try { const r = await fetch(shUrl() + '?ping=1', { headers: { Authorization: 'Bearer ' + await ensureToken(false), Accept: 'application/json' }, cache: 'no-store' }); if (r.status === 403) { notCorp(); return; } /* 0.17.67: left the corporation */ } catch (_) { /* next time */ } }
    if (LG.state === 'in') shPing();
  }, SH.pingMs || 300000); /* 0.17.19: every 5 minutes, so "now" (15 min) holds */
}
async function shSeenLoad() {
  const box = $('seenBox'); if (!box || !SH.admin) return;
  box.textContent = 'Loading…';
  try {
    const r = await fetch(shUrl() + '?seen=1', { headers: { Authorization: 'Bearer ' + await ensureToken(false), Accept: 'application/json' }, cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    SH.seen = await r.json(); renderSeen();
  } catch (e) { box.textContent = 'Could not load the list (' + (e && e.message || e) + ').'; }
}
function renderSeen() {
  const box = $('seenBox'), S = SH.seen; if (!box || !S) return;
  box.textContent = '';
  const ago = (t) => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 1 ? 'now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
  box.append(el('div', 'str', 'Active now (15 min): ' + S.now + ' · today: ' + S.today + ' · last 7 days: ' + S.week));
  const canFc = HU.me && HU.me.admin && HU.st === 'in' && !HU.cfg.demo;
  for (const p of S.pilots || []) {
    const row = el('div', 'hur'); row.dataset.seen = p.id;
    row.append(el('span', 'grow', p.name + ' · ' + kbName(p.corp, 'corp #' + p.corp) + ' · ' + ago(p.last)));
    if (canFc) { const b = el('button', 'btn sm', 'Make FC'); b.type = 'button'; b.addEventListener('click', async () => { if (await huAdmin('grantFC', { id: p.id, name: p.name })) flash(p.name + ' is FC in room ' + huRoom() + '.'); }); row.append(b); }
    box.append(row);
  }
  if (!canFc) box.append(el('div', 'sub', 'Join your HUNTERS room as its Admin to get "Make FC" here.'));
}
function shPayload() { return { ansi: String(PU.cfg.ansi || ''), harb: IN.cfg.harb.map((h) => [sysId(h.i), h.kind]) }; }
function shPayloadText() { return JSON.stringify(shPayload()); }
function shChanged() { /* called after the bridges or structures change on this browser */
  if (!SH.loaded || !SH.admin) return;
  clearTimeout(SH.pushT); SH.pushT = setTimeout(() => { if (shPayloadText() !== SH.sent) shPush(); }, 1500);
}
async function shPush() {
  const p = shPayload(), text = JSON.stringify(p);
  try {
    const r = await fetch(shUrl(), { method: 'POST', headers: { Authorization: 'Bearer ' + await ensureToken(false), Accept: 'application/json', 'Content-Type': 'application/json' }, body: text, cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json(); SH.ansi = j.ansi; SH.harb = j.harb; SH.at = j.at; SH.byName = j.byName; SH.sent = text; SH.err = '';
  } catch (e) { SH.err = 'could not save for the corporation (' + (e && e.message || e) + ')'; }
  shApply(false);
}
function shApply(reparse) {
  if (reparse !== false) { parseAnsi(); intelChanged(); }
  const n = SH.harb.length, b = SH.ansi.split(/\n+/).filter((l) => ansiSplitLine(l.trim())).length;
  const txt = LG.state !== 'in' ? 'Corp list: log in to load the bridges and structures saved for everyone.'
    : SH.err === 'not in the corporation' ? 'Corp list: your character is not in the corporation, so only this browser\'s list is used.'
    : !SH.loaded ? 'Corp list: ' + (SH.err ? 'could not be loaded (' + SH.err + ').' : 'loading…')
    : 'Corp list (saved on our server): ' + b + ' bridge' + (b === 1 ? '' : 's') + ', ' + n + ' structure' + (n === 1 ? '' : 's') + (SH.at ? ', updated ' + new Date(SH.at).toISOString().slice(0, 16).replace('T', ' ') + ' EVE by ' + SH.byName : '') + '. '
      + (SH.admin ? 'You are the Admin: your changes are saved for everyone.' : 'Set by the Admin; your own additions stay on this browser.') + (SH.err ? ' ' + SH.err : '');
  for (const id of ['shHarbNote', 'shAnsiNote']) { const e = $(id); if (e) e.textContent = txt; }
}
/* used by intel.js / pulse.js */
const shHarbOf = (i) => { if (!SH.loaded || SH.admin) return ''; const id = sysId(i); const h = SH.harb.find((x) => +x[0] === id); return h ? h[1] : ''; };
const shAnsiText = () => (SH.loaded && !SH.admin ? SH.ansi : '');
