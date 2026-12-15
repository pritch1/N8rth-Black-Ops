/* shared: alliance-wide Ansiblex bridges and pinned structures (v0.17.2). Kept on our relay, not just in this browser, so every pilot
   of our alliance sees them on any device once logged in (no room needed). Only the page Admin (the relay's SHARED_ADMINS) changes
   them: the Admin's own list IS the alliance list, so every change the Admin makes (add, remove, EVE import) is saved for everyone.
   Other pilots may still add their own, kept on their browser only. */
const SH = { ansi: '', harb: [], at: 0, byName: '', admin: false, loaded: false, err: '', pushT: 0, sent: '', gen: -1 };
const shUrl = () => huUrl() ? huUrl() + '/shared' : '';
async function shLoad() {
  if (LG.state !== 'in' || !shUrl() || SH.gen === LG.gen) return;
  SH.gen = LG.gen;
  try {
    const r = await fetch(shUrl(), { headers: { Authorization: 'Bearer ' + await ensureToken(false), Accept: 'application/json' }, cache: 'no-store' });
    if (r.status === 404) { SH.err = 'not in the alliance'; SH.loaded = false; shApply(); return; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    SH.ansi = String(j.ansi || ''); SH.harb = Array.isArray(j.harb) ? j.harb : []; SH.at = +j.at || 0; SH.byName = j.byName || ''; SH.admin = !!j.admin; SH.loaded = true; SH.err = '';
    if (SH.admin) { /* the Admin's browser and the alliance list become one: merge both, then save if anything was only here */
      const lines = new Set(String(PU.cfg.ansi || '').split(/\n+/).map((s) => s.trim()).filter(Boolean));
      for (const l of SH.ansi.split(/\n+/)) if (l.trim()) lines.add(l.trim());
      PU.cfg.ansi = [...lines].join('\n').slice(0, 4000); $('puAnsi').value = PU.cfg.ansi; store.set('nbo.pulsecfg', JSON.stringify(PU.cfg));
      for (const [id, k] of SH.harb) { const i = idById.get(+id); if (i !== undefined && !IN.cfg.harb.some((h) => h.i === i)) IN.cfg.harb.push({ i, kind: k }); }
      saveIntel();
      SH.sent = shPayloadText(); if (SH.sent !== JSON.stringify({ ansi: SH.ansi, harb: SH.harb })) shPush();
    }
  } catch (e) { SH.err = String(e && e.message || e); SH.gen = -1; }
  shApply();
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
  } catch (e) { SH.err = 'could not save for the alliance (' + (e && e.message || e) + ')'; }
  shApply(false);
}
function shApply(reparse) {
  if (reparse !== false) { parseAnsi(); intelChanged(); }
  const n = SH.harb.length, b = SH.ansi.split(/\n+/).filter((l) => ansiSplitLine(l.trim())).length;
  const txt = LG.state !== 'in' ? 'Alliance list: log in to load the bridges and structures saved for everyone.'
    : SH.err === 'not in the alliance' ? 'Alliance list: your character is not in the alliance, so only this browser\'s list is used.'
    : !SH.loaded ? 'Alliance list: ' + (SH.err ? 'could not be loaded (' + SH.err + ').' : 'loading…')
    : 'Alliance list (saved on our server): ' + b + ' bridge' + (b === 1 ? '' : 's') + ', ' + n + ' structure' + (n === 1 ? '' : 's') + (SH.at ? ', updated ' + new Date(SH.at).toISOString().slice(0, 16).replace('T', ' ') + ' EVE by ' + SH.byName : '') + '. '
      + (SH.admin ? 'You are the Admin: your changes are saved for everyone.' : 'Set by the Admin; your own additions stay on this browser.') + (SH.err ? ' ' + SH.err : '');
  for (const id of ['shHarbNote', 'shAnsiNote']) { const e = $(id); if (e) e.textContent = txt; }
}
/* used by intel.js / pulse.js */
const shHarbOf = (i) => { if (!SH.loaded || SH.admin) return ''; const id = sysId(i); const h = SH.harb.find((x) => +x[0] === id); return h ? h[1] : ''; };
const shAnsiText = () => (SH.loaded && !SH.admin ? SH.ansi : '');
