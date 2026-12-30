/* offers: shOp, SH, GATE, gateStart, notCorp, shUrl, shLoad, shCheckIn, shPingNow, shPing, shChanged, shApply, shHarbOf, shAnsiText */
/* shared: Ansiblex bridges, pinned structures and blues for the whole corporation (v0.17.2). Kept on our relay, not just in this browser, so every pilot
   of the corporation sees them on any device once logged in (no room needed). Only the page Admin (the relay's SHARED_ADMINS) changes
   them: the Admin's own list IS the alliance list, so every change the Admin makes (add, remove, EVE import) is saved for everyone.
   Other pilots may still add their own, kept on their browser only. */
const SH = { ansi: '', harb: [], at: 0, byName: '', admin: false, loaded: false, err: '', pushT: 0, sent: '', foe: [], joined: false, canBlues: false, canFoe: false, gen: -1 };
/* 0.17.67 (O-11): corporation only. The relay says who is in; this only decides what the screen shows (the lock is on the servers).
   A pilot this browser has not seen confirmed before waits on the landing page until the relay answers. If the relay cannot be
   reached the map opens anyway: without the servers' yes it shows public data only. */
const GATE = { st: 'open', msg: '', t: 0 };
function gateStart() {
  clearTimeout(GATE.t); GATE.msg = ''; GATE.st = 'open';
  if (!shUrl()) return;
  if (store.get('nbo.member') === String(LG.id)) { GATE.t = setTimeout(() => gateOpen(false), 3000); return; } /* 0.17.99: a relay that hangs does not hold back the camp signs either */
  GATE.st = 'check'; GATE.t = setTimeout(() => gateOpen(false), 10000);
}
function gateOpen(member) {
  clearTimeout(GATE.t); if (member) store.set('nbo.member', String(LG.id));
  if (GATE.st !== 'open') { GATE.st = 'open'; landSync(); huAskInvite(); }
  if (LG.state === 'in') { startIntel(false); kbStart(); hoStart(); } /* 0.17.98: a map without camp signs looks safe: intel starts with the login; 0.17.99: also when the relay cannot be reached */
}
function notCorp() { /* the relay answered "not_corp" for the main login: back to the landing page */
  if (LG.state !== 'in') return;
  const name = LG.name; clearTimeout(GATE.t); GATE.st = 'open'; store.del('nbo.member');
  GATE.msg = name + ' is not in The Northerners.'; setBlues([], 0); SH.foe = []; foeSync(); /* the corporation's list does not stay behind */
  logout('corp');
  setStatus('bad', GATE.msg, 'This tool is for pilots of the corporation only. If you joined just now, EVE can take up to an hour to show it.', 'login');
}
const shUrl = () => huUrl() ? huUrl() + '/shared' : '';
async function shLoad() {
  if (LG.state !== 'in' || !shUrl() || SH.gen === LG.gen) return;
  const gen = SH.gen = LG.gen; SH.joined = false;
  try {
    const r = await fetch(shUrl(), { headers: { Authorization: 'Bearer ' + await ensureToken(false), Accept: 'application/json' }, cache: 'no-store' });
    if (gen !== LG.gen) return;
    if (r.status === 403 && ((await r.json().catch(() => null)) || {}).error === 'not_corp') { notCorp(); return; }
    if (r.status === 404) { SH.err = 'not in the corporation'; SH.loaded = false; gateOpen(false); shApply(); return; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    SH.ansi = String(j.ansi || ''); SH.harb = Array.isArray(j.harb) ? j.harb : []; SH.at = +j.at || 0; SH.byName = j.byName || ''; SH.admin = !!j.admin; SH.loaded = true; SH.err = ''; SH.canBlues = 'blues' in j; /* a server from before 0.17.28 does not know blues */ SH.member = j.member === true ? LG.id : 0; gateOpen(true); showBuildLink(); shPing(); shPingNow(); urShow(); fbRender(); /* 0.17.5 */
    SH.canFoe = 'foe' in j;
    const old = readJson('nbo.bluesold'); if (!SH.admin && SH.canBlues && !IN.cfg.blUp && !old && Array.isArray(j.blues)) store.set('nbo.bluesold', JSON.stringify(bluesOut())); /* another pilot on the Admin's old browser: keep what was here for the Admin's next login */
    const mine = SH.admin && SH.canBlues && !IN.cfg.blUp ? (Array.isArray(old) ? old : bluesOut()).filter((x) => Array.isArray(x) && !(j.blues || []).some((y) => +y[0] === x[0])) : []; /* what the Admin had in this browser from before there was one list: added to it once */
    shTake(j);
    if (SH.admin) { /* the Admin's browser and the alliance list become one: merge both, then save if anything was only here */
      const lines = new Set([...shLines(SH.ansi), ...shLines(PU.cfg.ansi)]); /* the server's first: if the list is full, what was only in this browser is what does not fit */
      PU.cfg.ansi = ansiCut([...lines].join('\n')); $('puAnsi').value = PU.cfg.ansi; store.set('nbo.pulsecfg', JSON.stringify(PU.cfg));
      for (const [id, k] of SH.harb) { const i = idById.get(+id); if (i !== undefined && !IN.cfg.harb.some((h) => h.i === i)) IN.cfg.harb.push({ i, kind: k }); }
      saveIntel();
      SH.joined = true;
      SH.sent = JSON.stringify({ ansi: SH.ansi, harb: SH.harb }); if (shPayloadText() !== SH.sent) shPush();
    }
    if (mine.length && await shOp({ blue: { add: mine } })) setBlues([...IN.cfg.blues, ...bluesFrom(mine)], 0); /* not saved: kept here, tried again next time */
    else if (SH.canBlues && SH.admin) { IN.cfg.blUp = true; saveIntel(); store.del('nbo.bluesold'); }
  } catch (e) { SH.err = String(e && e.message || e); if (gen === LG.gen) { SH.gen = -1; gateOpen(false); clearTimeout(SH.retryT); SH.retryT = setTimeout(shLoad, 60000); } } /* 0.17.67: asked again after a minute */
  shApply();
}
/* the part of the server's answer that is the same list for everyone */
function shTake(j) {
  if (Array.isArray(j.foe)) { SH.foe = j.foe; foeSync(); parseAnsi(); } /* a bridge marked as enemy leaves our own list at once, on every open page */
  if (Array.isArray(j.blues)) setBlues(bluesFrom(j.blues), +j.bluesAt || 0);
}
async function shCall(body) {
  const r = await fetch(shUrl(), { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + await ensureToken(false), Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  if (!r.ok) throw new Error(r.status === 404 ? 'only an Admin can do this' : r.status === 413 ? 'too much at once' : 'the server answered ' + r.status);
  return r.json();
}
/* 0.17.81: one change to the blues or the enemy bridges. The server works it into its own list and answers with the whole one, so nothing is "saved" before it is. '' = done, else why not */
async function shOp(op) {
  if (LG.state !== 'in' || !SH.loaded || !SH.admin) return 'the server has not answered yet, or you are not logged in as an Admin';
  const gen = LG.gen;
  try { const j = await shCall(op); if (gen === LG.gen) { if (SH.joined) shMerge(j); SH.at = +j.at || SH.at; SH.byName = j.byName || SH.byName; shTake(j); } return ''; }
  catch (e) { return String(e && e.message || e); }
}
async function shFresh(at) { /* the check-in says the list changed: pages that stay open get it without a reload */
  if (!at || at === SH.at || !SH.loaded) return;
  const gen = LG.gen;
  try { const j = await shCall(null); if (gen !== LG.gen) return; if (SH.admin && SH.joined) { shMerge(j); saveIntel(); } else { SH.at = +j.at || at; SH.byName = j.byName || ''; SH.ansi = String(j.ansi || ''); SH.harb = Array.isArray(j.harb) ? j.harb : []; } shTake(j); shApply(); } catch (_) { /* next check-in */ }
}
/* ---------- 0.17.5: check-in every 5 minutes while the page is open; FCs and Admins see who uses the tool (roles.js) ---------- */
const shCheckIn = async (tok, role) => fetch(shUrl() + '?ping=1&role=' + role, { headers: { Authorization: 'Bearer ' + tok, Accept: 'application/json' }, cache: 'no-store' }); /* 0.17.69: with the chosen role, trouble or fleet; no location */
async function shPingNow() { if (LG.state === 'in' && shUrl() && SH.loaded) { try { await shCheckIn(await ensureToken(false), HU.cfg.role); } catch (_) { /* next check-in */ } } }
function shPing() {
  clearTimeout(SH.pingT);
  SH.pingT = setTimeout(async () => {
    if (LG.state === 'in' && shUrl() && SH.loaded) { /* 0.17.19: also with the tab in the background (game in front) */ try { const r = await shCheckIn(await ensureToken(false), HU.cfg.role); if (r.status === 403) { notCorp(); return; } /* 0.17.67: left the corporation */ if (r.ok) await shFresh(+((await r.json().catch(() => null)) || {}).at || 0); } catch (_) { /* next time */ } }
    if (LG.state === 'in') shPing();
  }, SH.pingMs || 300000); /* 0.17.19: every 5 minutes, so "now" (15 min) holds */
}
function shPayload() { return { ansi: String(PU.cfg.ansi || ''), harb: IN.cfg.harb.map((h) => [sysId(h.i), h.kind]) }; }
function shPayloadText() { return JSON.stringify(shPayload()); }
function shChanged() { /* called after the bridges or structures change on this browser */
  if (!SH.loaded || !SH.admin || !SH.joined) return; /* before this browser's list and the server's are joined, sending would wipe the server's */
  clearTimeout(SH.pushT); SH.pushT = setTimeout(() => { if (!SH.joined || !SH.admin) return; if (shPayloadText() !== SH.sent) shPush(); else if (SH.err) { SH.err = ''; shApply(false); } /* taken back by hand: nothing left to save */ }, SH.err ? 60000 : 1500); /* after a failed save: once a minute, not without end */
}
/* 0.17.82: two pages of the Admin open at once. What changed here since the last answer is worked into the list the server has now, so neither page undoes the other */
const shLines = (t) => String(t || '').split(/\n+/).map((l) => l.trim()).filter(Boolean);
function shDiff(base, mine, now, key) { /* now, less what was taken off here, plus what was added or changed here */
  const B = new Map(base.map((x) => [key(x), x])), M = new Map(mine.map((x) => [key(x), x])), out = new Map(now.map((x) => [key(x), x]));
  for (const k of B.keys()) if (!M.has(k)) out.delete(k);
  for (const [k, x] of M) if (!B.has(k) || JSON.stringify(B.get(k)) !== JSON.stringify(x)) out.set(k, x);
  return [...out.values()];
}
function shMerge(j) {
  const base = JSON.parse(SH.sent), mine = shPayload(), line = (l) => { const p = ansiSplitLine(l); return p ? [...p].sort((a, b) => a - b).join(':') : l; }, sys = (h) => +h[0], old = String(PU.cfg.ansi || ''), box = $('puAnsi');
  const join = (text) => shDiff(shLines(base.ansi), shLines(text), shLines(j.ansi), line).join('\n');
  const typed = box.value !== old ? join(box.value) : null; /* half-typed lines stay in the box, and it is cut only when saved */
  PU.cfg.ansi = ansiCut(join(old)); { const next = typed === null ? PU.cfg.ansi : typed; if (shLines(next).join() !== shLines(box.value).join()) box.value = next + (document.activeElement === box && /\n[ \t]*(\n|$)/.test(box.value) ? '\n' : ''); } /* a new, still empty line in the box is left alone */ store.set('nbo.pulsecfg', JSON.stringify(PU.cfg));
  IN.cfg.harb = shDiff(base.harb, mine.harb, Array.isArray(j.harb) ? j.harb : [], sys).map(([id, kind]) => ({ i: idById.get(+id), kind })).filter((h) => h.i !== undefined);
  SH.ansi = String(j.ansi || ''); SH.harb = Array.isArray(j.harb) ? j.harb : []; SH.at = +j.at || SH.at; SH.byName = j.byName || ''; SH.sent = JSON.stringify({ ansi: SH.ansi, harb: SH.harb });
}
async function shPush() {
  const gen = LG.gen;
  try {
    const now = await shCall(null); if (gen !== LG.gen || !SH.joined) return;
    shMerge(now); shTake(now); const text = shPayloadText();
    if (text !== SH.sent) { const j = await shCall(JSON.parse(text)); if (gen !== LG.gen) return; SH.ansi = j.ansi; SH.harb = j.harb; SH.at = j.at; SH.byName = j.byName; SH.sent = text; shTake(j); }
    SH.err = '';
  } catch (e) { SH.err = 'could not save for the corporation (' + (e && e.message || e) + ')'; }
  if (gen === LG.gen) { saveIntel(); shApply(); }
}
function shApply(reparse) {
  if (reparse !== false) { foeSync(); parseAnsi(); intelChanged(); }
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
