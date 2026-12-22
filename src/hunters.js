/* hunters: HUNTERS tab (M12). Private rooms on our relay (Cloudflare): hunters (cyno ships) and trouble makers (looking for a fight),
   located live from EVE. Nothing is shown without an EVE login + room key + allow rule (checked by the relay), except Demo mode.
   Sharing is ON by default once admitted (last role, HUNTER if none) and stays on until the pilot switches it OFF (remembered on this
   browser). OFF tells the relay to delete the entry at once. Pilots who stop reporting are greyed ("not reporting"), never removed.
   Every hunter row shows gate jumps + true ly to the focused trouble maker and whether that trouble maker is in your jump range.
   The map draws an animated link line from each hunter to the trouble maker along the real gate path (brief Part 11). */
const HU = {
  cfg: { url: '', room: '', role: 'hunter', share: 'on', joined: false, demo: false, alertOn: true, alertN: 5, note: '' },
  key: '', st: 'idle', err: '', me: null, whoSees: null, roster: [], focus: 0, at: 0, skew: 0,
  admin: null, adminErr: '', force: false, alts: [], pollT: 0, repT: 0, shipT: 0, ship: 0, busy: false, near: new Set(), paths: new Map(), lines: [], demoT: 0, demo: null,
};
const HU_COL = { hunter: '#4fd1e8', trouble: '#ff7a59', fleet: '#7cf5c8' };
const HU_ROLE = { hunter: 'HUNTER', trouble: 'TROUBLE MAKER', fleet: 'FLEET' }; /* 0.17.5: FLEET = line pilot, seen only by FC/Admin */
const huRoleOk = (r) => (r === 'trouble' || r === 'fleet' ? r : 'hunter');
const huEl = (id) => $(id);
const huUrl = () => (HU.cfg.url || CONFIG.relayUrl || '').replace(/\/$/, '');
const huRoom = () => String(HU.cfg.room || '').trim().toLowerCase();
const HU_HOME = 'n8rth', huHome = () => huRoom() === HU_HOME; /* 0.17.20: the alliance room, no key */
function saveHu() { store.set('nbo.hunters', JSON.stringify(HU.cfg)); if (HU.key) store.set('nbo.roomkey', HU.key); else store.del('nbo.roomkey'); }
function loadHu() {
  const o = readJson('nbo.hunters');
  if (o && typeof o === 'object') {
    const c = HU.cfg;
    if (typeof o.url === 'string' && /^https:\/\/[^\s]+$/.test(o.url)) c.url = o.url.slice(0, 200);
    if (typeof o.room === 'string') c.room = o.room.slice(0, 40);
    c.role = huRoleOk(o.role);
    c.share = o.share === false || o.share === 'off' ? 'off' : o.share === 'hidden' ? 'hidden' : 'on'; c.joined = !!o.joined; c.demo = !!o.demo; c.alertOn = o.alertOn !== false;
    if (Number.isInteger(o.alertN) && o.alertN >= 1 && o.alertN <= 30) c.alertN = o.alertN;
    if (typeof o.note === 'string') c.note = o.note.slice(0, 80);
  }
  HU.key = store.get('nbo.roomkey') || '';
  if (!store.get('nbo.home1')) { /* 0.17.21: once, everyone moves into N8RTH (another room can still be joined with its link) */
    store.set('nbo.home1', '1'); HU.cfg.room = HU_HOME; HU.cfg.joined = true; HU.key = ''; saveHu();
  }
  loadAlts();
}

/* ---------- relay calls ---------- */
async function huCall(path, body, method, alt, tokNow) {
  const tok = tokNow || (alt ? await altToken(alt, false) : await ensureToken(false)); /* v0.16.2: tokNow = a token kept from just before log out */
  const r = await fetch(huUrl() + '/r/' + encodeURIComponent(huRoom()) + '/' + path, {
    method: method || (body ? 'POST' : 'GET'), cache: 'no-store',
    headers: { Authorization: 'Bearer ' + tok, 'X-Room-Key': HU.key, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let j = null; try { j = await r.json(); } catch (_) { /* empty */ }
  return { s: r.status, j };
}
function huStop() { clearTimeout(HU.pollT); clearTimeout(HU.repT); clearTimeout(HU.altT); clearTimeout(HU.shipT); clearTimeout(HU.demoT); HU.pollT = HU.repT = HU.shipT = HU.demoT = 0; }
function huReady() { return !huWhyNot(); }
/* v0.15.1: say exactly what is missing (before, a room name with a space or a short key gave "log in" / "type your room name") */
const huClean = (t) => String(t || '').trim().toLowerCase().replace(/\s+/g, '-');
function huWhyNot() {
  if (LG.state !== 'in') return 'Log in with EVE first (button at the top right).';
  if (!huUrl()) return 'No relay address is set on this copy of the page.';
  if (!/^[a-z0-9-]{3,40}$/.test(huRoom())) return 'Room name: 3 to 40 letters, digits or "-" (no spaces or other signs). "' + (HU.cfg.room || '') + '" does not fit.';
  if (!huHome() && HU.key.length < 8) return 'Room key: 8 or more characters (yours has ' + HU.key.length + ').';
  return '';
}
async function huJoin() {
  huStop(); HU.err = '';
  if (HU.cfg.demo) { demoStart(); return; }
  if (LG.state !== 'in') { HU.st = 'no-login'; renderHunters(); return; }
  if (!huReady()) { HU.st = 'setup'; HU.err = huWhyNot(); renderHunters(); return; }
  HU.st = 'joining'; renderHunters();
  await huPoll();
}
/* v0.13.1: one "sync" request every 10 s (30 s while this tab is hidden) both reports you and reads the roster, to stay well inside
   Cloudflare's free daily request allowance. Extra characters report every 20 s (60 s hidden). */
const huGap = () => (document.hidden ? 30000 : 10000);
/* v0.15.2: one poll at a time. A second call while one is on the way (tab click, switch, role) runs once right after it,
   instead of starting a second polling loop (the relay saw 3-4x the expected requests). */
async function huPoll() {
  if (HU.polling) { HU.again = true; return; }
  HU.polling = true;
  try { await (HU.pollP = huPoll0()); } finally { HU.polling = false; HU.pollP = null; }
  if (HU.again) { HU.again = false; huPoll(); }
}
async function huPoll0() {
  clearTimeout(HU.pollT); HU.pollT = 0;
  if (HU.cfg.demo || HU.leaving || LG.state !== 'in' || !huReady()) return;
  try {
    let body = {};
    if (HU.cfg.share !== 'off') body = { report: { role: HU.cfg.role, system: LG.loc.sys >= 0 ? DATA.systems[LG.loc.sys][0] : 0, ship: HU.ship || 0, note: HU.cfg.note || '', hidden: HU.cfg.share === 'hidden', blue: opBlue(), jump: LG.hasFat && TM.lastJump > 0 && HU.cfg.share !== 'hidden' ? Math.round(TM.lastJump) : undefined } }; /* 0.17.22: EVE's last jump time, for the fleet's landing times */ /* M17: blue-timer end (Jump fatigue permission only) */
    const { s, j } = await huCall('sync?role=' + HU.cfg.role + (HU.force && HU.me && HU.me.admin ? '&force=1' : ''), body);
    if (s === 404) { HU.st = 'denied'; HU.roster = []; HU.lines = []; HU.me = null; huStop(); renderHunters(); invalidateFx(); renderToolsChip(); return; }
    if (s === 403 && j && j.error === 'not_corp') { notCorp(); return; } /* 0.17.67 */
    if (s === 403) { /* 0.17.5: right key, not on the allow list: wait for an FC or Admin (or turned away for 24 h) */
      HU.roster = []; HU.lines = []; HU.me = null; HU.waiting = [];
      if (j && j.error === 'waiting') { HU.st = 'waiting'; renderHunters(); invalidateFx(); renderToolsChip(); HU.pollT = setTimeout(huPoll, 15000); return; }
      HU.st = j && j.error === 'denied' ? 'turned' : 'error'; HU.err = j && j.error === 'waiting_full' ? 'Too many pilots are waiting to join this room. Ask an FC or Admin.' : '';
      huStop(); renderHunters(); invalidateFx(); renderToolsChip(); return;
    }
    if (s === 429) { HU.pollT = setTimeout(huPoll, 15000); return; }
    if (s !== 200 || !j || !j.ok) throw new Error('relay answered ' + s);
    const first = HU.st !== 'in';
    HU.st = 'in'; HU.err = ''; HU.me = j.me; HU.whoSees = j.whoSees; if ((HU.op && HU.op.at) !== (j.op && j.op.at)) { HU.op = j.op || null; invalidateFx(); } /* M17 */ HU.fleet = j.fleet || null; /* 0.17.3 */ HU.fk = j.fk || null; /* 0.17.9 */ huWaiting(j.waiting); /* 0.17.5 */ HU.roster = Array.isArray(j.roster) ? j.roster : []; HU.at = Date.now(); HU.skew = Date.now() - (+j.now || Date.now());
    if (body.report) HU.reports = (HU.reports || 0) + 1;
    if (!HU.cfg.joined) { HU.cfg.joined = true; saveHu(); }
    if (j.me && j.me.roleLock && j.me.roleLock !== HU.cfg.role) { HU.cfg.role = j.me.roleLock; saveHu(); } /* role assigned by an Admin */
    if (first) { altTick(); if (LG.hasShip) huShip(); }
    huAfterRoster();
  } catch (e) { HU.err = 'The relay could not be reached (' + (e && e.message || e) + '). Trying again.'; if (HU.st === 'joining') HU.st = 'error'; renderHunters(); }
  if (!HU.leaving) HU.pollT = setTimeout(huPoll, huGap());
}
function huReport() { huPoll(); }
/* v0.16.2: take every character on this browser out of the room and stop reporting. Waits for requests already on their way (so
   they cannot put a pilot back after the leave) and sends the leaves while the room key and the logins are still here.
   Returns true if the relay accepted every leave that was sent. */
async function huLeaveAll(mainTok) {
  HU.leaving = true; HU.again = false; huStop();
  try {
    if (HU.pollP) { try { await HU.pollP; } catch (_) { /* finished */ } }
    for (let t = 0; HU.alts.some((a) => a.busy) && t < 50; t++) await new Promise((r) => setTimeout(r, 100));
    huStop();
    if (HU.cfg.demo || !huRoom() || (!huHome() && HU.key.length < 8)) return true; /* 0.17.21: N8RTH has no key */
    const jobs = [];
    if (HU.cfg.share !== 'off') jobs.push(huCall('leave', {}, 'POST', null, mainTok));
    for (const a of HU.alts) if (a.share !== 'off') jobs.push(huCall('leave', {}, 'POST', a));
    const res = await Promise.all(jobs.map((p) => p.then((r) => r.s === 200, () => false)));
    return res.every(Boolean);
  } finally { HU.leaving = false; HU.roster = []; HU.lines = []; HU.me = null; HU.whoSees = null; HU.op = null; HU.fleet = null; invalidateFx(); renderOps(); }
}
async function huLeaveRoom() { /* the "Leave the room on this browser" button: leaves, then forgets the key; OFF is remembered */
  const ok = await huLeaveAll();
  HU.cfg.share = 'off'; for (const a of HU.alts) a.share = 'off'; saveAlts();
  HU.cfg.joined = false; HU.key = ''; saveHu(); HU.st = 'setup';
  flash(ok ? 'You left the room. Nothing more is sent.' : 'Left on this browser, but the relay could not be told: your last position shows as "not reporting" until the room goes quiet.');
  renderHunters(); renderToolsChip();
}
/* called by login.js after Log out (or an expired login). tok/rt: the main login from just before it was cleared */
async function huLoggedOut(tok, rt, cid) {
  if (HU.cfg.demo || (HU.st !== 'in' && HU.st !== 'joining')) { huStop(); return; }
  if (!tok && rt) { try { tok = (await tokenCall({ grant_type: 'refresh_token', refresh_token: rt, client_id: cid })).access_token; } catch (_) { tok = ''; } }
  const ok = await huLeaveAll(tok || 'none');
  HU.st = 'idle';
  if (!ok && !GATE.msg) flash('Logged out, but the relay could not be told: your last position shows as "not reporting" until the room goes quiet.');
  renderHunters(); renderToolsChip();
}
function huLoginChanged() { /* v0.16.2: back in after a log out: rejoin the room you were in (sharing as you left it) */
  demoGate();
  if (LG.state === 'in') altTick(); else renderRangeFrom(); /* 0.17.7 */
  if (LG.state === 'in' && HU.cfg.joined && !HU.cfg.demo && HU.st !== 'in' && HU.st !== 'joining' && !HU.polling && !HU.leaving) huJoin();
} /* report now (after a switch or role change) */
async function altTick() { /* 0.17.7: extra characters are read with or without a room (location, ship, jump fatigue) */
  clearTimeout(HU.altT); HU.altT = 0;
  if (HU.cfg.demo || HU.leaving || LG.state !== 'in' || !HU.alts.length) return; /* v0.16.2: extra characters stop when you log out */
  const gen = (HU.altGen = (HU.altGen || 0) + 1);
  await Promise.all(HU.alts.map(altReport));
  renderRangeFrom(); if (TM.open) tmRender(); if (HU.st !== 'in') renderHunters(false); else { const ab = $('acctAlts'); if (ab) altSection(ab); } /* 0.17.34: show a new location at once, not at the next room poll */
  if (gen !== HU.altGen) return;
  if (LG.state === 'in' && HU.alts.length) HU.altT = setTimeout(altTick, document.hidden ? 60000 : 20000);
}
/* ---------- 0.17.7: "Range from": the range, route and ship class can follow one of your extra characters ---------- */
const RF = { id: 0 }; /* 0 = your main login */
const rfAlt = () => (RF.id ? HU.alts.find((a) => a.id === RF.id) || null : null);
function renderRangeFrom() {
  const row = $('rgFromRow'), sel = $('rgFrom'); if (!row) return;
  const show = LG.state === 'in' && HU.alts.length > 0 && !HU.cfg.demo;
  row.hidden = !show;
  if (!show) { if (RF.id) rfSet(0, true); return; }
  if (RF.id && !rfAlt()) rfSet(0, true);
  if (document.activeElement === sel) return;
  sel.textContent = '';
  const opt = (v, t) => { const o = document.createElement('option'); o.value = String(v); o.textContent = t; sel.append(o); };
  opt(0, 'Me: ' + LG.name + (LG.loc.sys >= 0 ? ' · ' + sName[LG.loc.sys] : '') + (LG.ship ? ' · ' + kbName(LG.ship, 'ship') : ''));
  for (const a of HU.alts) opt(a.id, a.name + (a.sys >= 0 ? ' · ' + sName[a.sys] : ' · location unknown') + (a.ship ? ' · ' + kbName(a.ship, 'ship') : ''));
  sel.value = String(RF.id);
}
function rfSet(id, quiet) {
  RF.id = +id || 0;
  const a = rfAlt();
  if (a) { /* stop following the main's location without changing the saved choice, then follow this character */
    LG.follow = false; if (meEl.follow) meEl.follow.checked = false;
    if (a.sys >= 0) setOrigin(a.sys, 'follow');
    if (!quiet) flash('Range from ' + a.name + (a.sys >= 0 ? ' in ' + sName[a.sys] : ' (location not read yet)') + '.');
  } else if (!quiet || LG.follow === false) setFollow(store.get('nbo.follow') !== '0');
  shipFollow(!quiet); renderRangeFrom(); renderShipFollow();
}
function huShip() { /* optional permission: the ship you fly, shown to your room. v0.15.0: read once for the whole page (login.js shipRead) */
  if (LG.ship) HU.ship = LG.ship; else shipRead();
}
/* share: 'on' (seen by those allowed), 'hidden' (still reported, seen by nobody; an Admin can switch on "see hidden pilots"), 'off' (deleted at once) */
const SHARE_TXT = { on: 'ON', hidden: 'HIDDEN', off: 'OFF' };
async function setShare(state) {
  if (state === true) state = 'on'; else if (state === false) state = 'off';
  if (!SHARE_TXT[state]) state = 'on';
  HU.cfg.share = state; saveHu();
  if (HU.cfg.demo) { if (HU.demo) HU.demo.meOn = state !== 'off'; demoRoster(); renderHunters(); renderToolsChip(); return; }
  if (state === 'off') { HU.roster = HU.roster.filter((e) => !e.me); if (HU.pollP) { try { await HU.pollP; } catch (_) { /* done */ } } /* v0.16.2: a report on its way must not land after the leave */ try { await huCall('leave', {}); } catch (_) { /* the relay greys it anyway */ } flash('Sharing OFF: you were removed from the room at once.'); }
  else { huReport(); flash(state === 'hidden' ? 'HIDDEN: your location still goes to the room, but nobody sees it. Admins can switch on "see hidden pilots".' : 'Sharing ON as ' + HU_ROLE[HU.cfg.role] + '.'); }
  renderHunters(); renderToolsChip(); huPoll();
}
const nextShare = (s) => (s === 'on' ? 'off' : 'on');
const cycleShare = (s) => (s === 'on' ? 'hidden' : s === 'hidden' ? 'off' : 'on'); /* 0.17.7: the chip under your portrait: ON -> HIDDEN -> OFF -> ON */
function setRole(role) {
  if (HU.me && HU.me.roleLock) { flash('Your role was assigned by an Admin.'); return; }
  HU.cfg.role = huRoleOk(role); saveHu(); if (HU.cfg.demo) { demoRoster(); renderHunters(); return; } huReport(); huPoll(); renderHunters(); }

/* ---------- distances, gate paths, focus ---------- */
const huSys = (e) => (e && e.sys ? idById.get(+e.sys) : undefined);
function gatePath(a, b) {
  const k = a + ':' + b; if (HU.paths.has(k)) return HU.paths.get(k);
  if (!adjS) buildAdj();
  const prev = new Int32Array(N).fill(-2), q = new Int32Array(N); let h = 0, t = 0; prev[a] = -1; q[t++] = a;
  while (h < t) { const u = q[h++]; if (u === b) break; for (let e = adjS[u]; e < adjS[u + 1]; e++) { const v = adjL[e]; if (prev[v] === -2) { prev[v] = u; q[t++] = v; } } }
  let p = null; if (prev[b] !== -2) { p = []; for (let v = b; v >= 0; v = prev[v]) p.push(v); p.reverse(); }
  if (HU.paths.size > 400) HU.paths.clear();
  HU.paths.set(k, p); return p;
}
const jumpCol = (j) => (j <= 3 ? '#3ddc84' : j <= 6 ? '#ffb454' : '#ff5d5d');
function huFocus() {
  const tms = HU.roster.filter((e) => e.role === 'trouble' && huSys(e) !== undefined);
  let f = tms.find((e) => e.id === HU.focus);
  if (!f && tms.length) { f = tms.find((e) => !e.stale) || tms[0]; HU.focus = f.id; }
  return f || null;
}
function huAfterRoster() {
  const f = huFocus(); HU.lines = [];
  if (f) {
    const t = huSys(f);
    for (const e of HU.roster) {
      if (e.role !== 'hunter') continue;
      const s = huSys(e); if (s === undefined) continue;
      const p = gatePath(s, t);
      e.jumps = p ? p.length - 1 : -1; e.ly = tdist(s, t);
      if (p && p.length > 1) HU.lines.push({ path: p, jumps: e.jumps, ly: e.ly, stale: e.stale, id: e.id });
    }
  }
  huAlerts(); huRangeAlert(); renderHunters(false); invalidateFx(); renderToolsChip(); opsAfterRoster();
}
function huFleetRef(f) { /* what FLEET pilots are measured to: the shared op target, else the focused trouble maker, else you */
  const t = HU.op && HU.op.target ? idById.get(+HU.op.target) : undefined;
  if (t !== undefined) return t;
  if (f && huSys(f) !== undefined) return huSys(f);
  return hereSys() >= 0 ? hereSys() : RG.origin;
}
/* ---------- 0.17.5: join requests (FC/Admin) and invite links ---------- */
function huWaiting(list) {
  const L = Array.isArray(list) ? list : [], old = new Set((HU.waiting || []).map((w) => w.id));
  HU.waiting = L;
  for (const w of L) if (!old.has(w.id) && HU.waitSeen) flash(w.name + ' is waiting to join the room (HUNTERS tab).');
  HU.waitSeen = true;
}
async function huDecide(w, op) {
  try {
    const { s, j } = await huCall('wait', { op, id: w.id });
    if (s === 200 && j && j.ok) { HU.waiting = j.waiting || []; flash(op === 'approve' ? w.name + ' is let in.' : w.name + ' is turned away for 24 hours.'); }
    else flash('The relay refused that (' + ((j && j.error) || s) + ').');
  } catch (_) { flash('The relay could not be reached.'); }
  renderHunters(); huPoll();
}
const huInvite = (role) => location.origin + location.pathname + '#join=' + encodeURIComponent(huRoom()) + (huHome() ? '' : '&k=' + encodeURIComponent(HU.key)) + '&role=' + role;
async function huCopyInvite(role) {
  const u = huInvite(role);
  try { await navigator.clipboard.writeText(u); flash(HU_ROLE[role] + ' link copied. Pilots on the allow list get straight in; others wait for an FC or Admin.'); }
  catch (_) { window.prompt('Copy this ' + HU_ROLE[role] + ' link:', u); }
}
function huTakeInvite() { /* a join link opened: remember room, key and role, then join (after the EVE login if needed) */
  const h = new URLSearchParams(location.hash.replace(/^#/, '')), room = huClean(h.get('join') || ''), key = h.get('k') || '';
  if (!room) return false;
  try { history.replaceState(null, '', location.pathname + location.search); } catch (_) { /* not fatal */ }
  if (!/^[a-z0-9-]{3,40}$/.test(room) || (room !== HU_HOME && (key.length < 8 || key.length > 100))) { flash('That join link is not complete.'); return false; }
  HU.cfg.room = room; HU.key = key; HU.cfg.role = huRoleOk(h.get('role')); HU.cfg.joined = true; HU.cfg.share = 'on'; HU.cfg.demo = false; saveHu();
  HU.invited = true;
  flash(LG.state === 'in' ? 'Joining room ' + room + ' as ' + HU_ROLE[HU.cfg.role] + '.' : 'Join link for room ' + room + ' (' + HU_ROLE[HU.cfg.role] + '): log in with EVE and you join it.');
  return true;
}
function huAlerts() { /* a trouble maker appearing within N gate jumps of me (or my origin): once each time they come within range */
  const here = hereSys() >= 0 ? hereSys() : RG.origin; if (here < 0 || !HU.cfg.alertOn) return;
  const h = gateHops(here), now = new Set();
  for (const e of HU.roster) {
    if (e.role !== 'trouble' || e.me || e.stale || HU.alts.some((a) => a.id === e.id)) continue;
    const s = huSys(e); if (s === undefined || h[s] < 0 || h[s] > HU.cfg.alertN) continue;
    now.add(e.id);
    if (!HU.near.has(e.id)) {
      const text = 'Trouble maker ' + e.name + ' in ' + sName[s] + ', ' + h[s] + ' jump' + (h[s] === 1 ? '' : 's') + ' from ' + sName[here];
      flash(text); HU.alerts = [{ at: Date.now(), text }].concat(HU.alerts || []).slice(0, 20);
      try { if (window.Notification && Notification.permission === 'granted' && document.hidden) new Notification('NØRTH-BLACK-OPS', { body: text }); } catch (_) { /* not available */ }
    }
  }
  HU.near = now;
}
async function setWaypoint(sysIdx) {
  if (!LG.hasWp) { flash('This login has no Waypoints permission: log out and in again.'); return; }
  try {
    const url = ESI_BASE + '/ui/autopilot/waypoint?compatibility_date=' + CONFIG.esiDate + '&add_to_beginning=false&clear_other_waypoints=true&destination_id=' + DATA.systems[sysIdx][0];
    const r = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + await ensureToken(false) } });
    flash(r.ok || r.status === 204 ? 'Autopilot destination set: ' + sName[sysIdx] + ' (in the game client).' : 'EVE refused the waypoint (HTTP ' + r.status + ').');
  } catch (_) { flash('Could not reach EVE (ESI) to set the waypoint.'); }
}

/* ---------- Demo mode: a simulated roster, no server and no login ---------- */
function demoStart() {
  huStop(); HU.st = 'in'; HU.err = '';
  const base = hereSys() >= 0 ? hereSys() : RG.origin >= 0 ? RG.origin : nameIdx.get('1dq1-a');
  const h = gateHops(base), pool = []; for (let i = 0; i < N; i++) if (h[i] >= 2 && h[i] <= 12 && !sHigh[i]) pool.push(i);
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const pick = () => pool[Math.floor(rnd() * pool.length)];
  const names = ['Demo Hunter Alpha', 'Demo Hunter Bravo', 'Demo Hunter Charlie', 'Demo Hunter Delta', 'Demo Trouble One', 'Demo Trouble Two'];
  HU.demo = { meOn: HU.cfg.share !== 'off', base, pilots: names.map((n, k) => ({ id: -1 - k, name: n, role: k < 4 ? 'hunter' : 'trouble', s: pick(), stale: k === 3, blue: [0, 6, 18, 0, null, 3][k] })), rnd, t0: Date.now() }; /* M17: demo blue timers (minutes) */
  demoRoster(); demoTick();
  const f = huFocus(); if (f) focusSystem(huSys(f)); /* show the demo where it happens */
}
function demoRoster() {
  const D = HU.demo; if (!D) return;
  const now = Date.now();
  HU.roster = D.pilots.map((p) => ({ id: p.id, name: p.name, role: p.role, sys: DATA.systems[p.s][0], ship: 0, at: p.stale ? now - 90000 : now, stale: p.stale, blue: p.blue === null ? null : D.t0 + p.blue * 60000 }));
  const meSys = hereSys() >= 0 ? hereSys() : RG.origin;
  if (HU.cfg.share !== 'off' && meSys >= 0) HU.roster.push({ id: 1, name: (LG.name || 'You') + ' (demo)', role: HU.cfg.role, sys: DATA.systems[meSys][0], at: now, me: true, stale: false });
  HU.me = { id: 1, name: 'You', admin: false, fc: false, sharing: HU.cfg.share !== 'off', role: HU.cfg.role, view: { hunters: true, trouble: 'all', all: false } };
  HU.whoSees = { count: HU.cfg.share === 'on' ? 5 : 0, hidden: HU.cfg.share === 'hidden', kinds: ['Hunter', 'FC'], fcView: true, demo: true };
  huAfterRoster();
}
function demoTick() {
  clearTimeout(HU.demoT);
  const D = HU.demo; if (!D || !HU.cfg.demo) return;
  if (!adjS) buildAdj();
  const p = D.pilots[Math.floor(D.rnd() * D.pilots.length)];
  if (!p.stale && adjS[p.s + 1] > adjS[p.s]) p.s = adjL[adjS[p.s] + Math.floor(D.rnd() * (adjS[p.s + 1] - adjS[p.s]))];
  demoRoster();
  HU.demoT = setTimeout(demoTick, 4000);
}
/* 0.17.50: a stored Demo mode only runs for an Admin. Logged out or a non-Admin: switched off. A stored login gets a moment to come back first. */
function demoGate() {
  if (!HU.cfg.demo) return;
  if (isAdmin()) { HU.demoWait = false; if (!HU.demo) demoStart(); renderHunters(); renderToolsChip(); renderOps(); invalidateFx(); return; }
  if (LG.state === 'in' && LG.verified) HU.demoWait = false;
  if (HU.demoWait || LG.state === 'busy' || (LG.state === 'in' && !LG.verified)) return; /* the login is still coming back */
  setDemo(false);
}
function setDemo(on) {
  HU.cfg.demo = on; saveHu(); huStop();
  if (on) demoStart(); else { HU.demo = null; HU.roster = []; HU.lines = []; HU.me = null; HU.op = null; HU.fleet = null; HU.st = 'idle'; invalidateFx(); huJoin(); }
  renderHunters(); renderToolsChip();
}

/* ---------- admin ---------- */
async function huAdminLoad() {
  if (!HU.me || !HU.me.admin) return;
  try { const { s, j } = await huCall('admin'); if (s === 200 && j && j.ok) { HU.admin = j; HU.adminErr = ''; } else HU.adminErr = 'Admin data not available (' + s + ').'; }
  catch (_) { HU.adminErr = 'The relay could not be reached.'; }
  renderHunters(true);
}
async function huAdmin(op, extra) {
  try {
    const { s, j } = await huCall('admin', { op, ...(extra || {}) });
    if (s !== 200 || !j || !j.ok) { flash('The relay refused that (' + ((j && j.error) || s) + ').'); return false; }
  } catch (_) { flash('The relay could not be reached.'); return false; }
  if (op === 'rotateKey') { HU.key = extra.key; saveHu(); flash('Key rotated. Everyone else must type the new key.'); } /* the old key stops working at once */
  await huAdminLoad(); huPoll(); return true;
}
async function huResolve(kind, text) { /* name or numeric ID -> ID */
  text = String(text || '').trim(); if (/^\d{5,12}$/.test(text)) return +text;
  if (text.length < 3) return 0;
  try {
    const j = await esiJson('/universe/ids', { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify([text]) });
    const list = kind === 'char' ? j.characters : kind === 'corp' ? j.corporations : j.alliances;
    return list && list[0] ? +list[0].id : 0;
  } catch (_) { return 0; }
}
async function huCreate() {
  if (!huReady()) { HU.err = huWhyNot(); flash(HU.err); renderHunters(); return; }
  try {
    const { s } = await huCall('create', {});
    if (s === 200) { flash('Room "' + huRoom() + '" created. You are its Admin. Share the room name and key privately.'); huJoin(); }
    else { HU.err = s === 404 ? 'Could not create "' + huRoom() + '": the name may already be taken (then press Join with its key), or your corporation is not allowed to create rooms. The relay does not say which.' : 'Could not create the room (HTTP ' + s + ').'; flash(HU.err); renderHunters(); }
  } catch (_) { HU.err = 'The relay could not be reached.'; flash(HU.err); renderHunters(); }
}

/* ---------- extra characters on this browser (v0.12.2) ----------
   Your main login runs the map. Each extra character keeps its own EVE login (refresh token in this browser only), its location is read
   from EVE every 6 s while you are in a room, and it reports to the room as its own pilot with its own role and ON / HIDDEN / OFF. */
const ALT_MAX = 6;
function loadAlts() {
  const o = readJson('nbo.alts'); HU.alts = [];
  if (Array.isArray(o)) for (const a of o.slice(0, ALT_MAX)) if (a && Number.isSafeInteger(+a.id) && typeof a.rt === 'string') HU.alts.push({ id: +a.id, name: String(a.name || 'Pilot').slice(0, 40), rt: a.rt, cid: String(a.cid || ''), share: SHARE_TXT[a.share] ? a.share : 'on', role: huRoleOk(a.role), at: '', atExp: 0, sys: -1, err: '' });
}
function saveAlts() { store.set('nbo.alts', JSON.stringify(HU.alts.map((a) => ({ id: a.id, name: a.name, rt: a.rt, cid: a.cid, share: a.share, role: a.role })))); }
async function altToken(a, force) {
  if (!force && a.at && Date.now() < a.atExp) return a.at;
  const j = await tokenCall({ grant_type: 'refresh_token', refresh_token: a.rt, client_id: a.cid || LG.clientId });
  const who = readIdentity(j.access_token, a.cid || LG.clientId);
  a.at = j.access_token; a.atExp = Math.min(Date.now() + (+j.expires_in || 1200) * 1000, who.exp || Infinity) - 30000; a.scopes = who.scopes; /* 0.17.7 */
  if (j.refresh_token && j.refresh_token !== a.rt) { a.rt = j.refresh_token; saveAlts(); }
  return a.at;
}
async function altReturn(code, rec) { /* called by login.js when EVE sends us back from "Add character" */
  try {
    const j = await tokenCall({ grant_type: 'authorization_code', code, client_id: rec.cid, code_verifier: rec.v });
    const who = readIdentity(j.access_token, rec.cid);
    if (!who.scopes.includes(SSO.scope)) { setStatus('bad', 'That character was added without the location permission.', 'Try "Add character" again.', 'login'); return; }
    if (who.id === LG.id || (!LG.id && restoreId() === who.id)) { setStatus('warn', who.name + ' is already your main login.', 'On EVE\'s page pick a different character (for another EVE account, log out there first).', 'login'); return; }
    let a = HU.alts.find((x) => x.id === who.id);
    if (!a) { if (HU.alts.length >= ALT_MAX) { setStatus('warn', 'Up to ' + ALT_MAX + ' extra characters per browser.', 'Remove one in HUNTERS first.', 'login'); return; } a = { id: who.id, name: who.name, share: 'on', role: 'hunter', sys: -1, err: '' }; HU.alts.push(a); }
    a.rt = j.refresh_token || a.rt; a.cid = rec.cid; a.at = j.access_token; a.atExp = Date.now() + (+j.expires_in || 1200) * 1000 - 30000; a.err = ''; a.scopes = who.scopes;
    saveAlts(); setStatus('', ''); flash('Added ' + who.name + ' on this browser (location, ship and jump fatigue; shared to your room when you are in one).'); altTick();
  } catch (e) { setStatus('bad', 'The extra character could not be added.', String(e && e.message || e), 'login'); }
}
function restoreId() { try { const o = JSON.parse(store.get('nbo.auth') || 'null'); return o ? +o.id : 0; } catch (_) { return 0; } }
async function altReport(a) {
  if (a.busy || HU.leaving || LG.state !== 'in') return;
  a.busy = true;
  try {
    const tok = await altToken(a, false);
    const r = await fetch(locUrls(a.id)[0], { headers: { Authorization: 'Bearer ' + tok, Accept: 'application/json' }, cache: 'no-store' });
    if (r.ok) { const j = await r.json(), i = idById.get(+j.solar_system_id); a.sys = i === undefined ? -1 : i; a.err = ''; if (RF.id === a.id && a.sys >= 0 && a.sys !== RG.origin) setOrigin(a.sys, 'follow'); }
    else a.err = 'EVE answered ' + r.status + ' for the location';
    const H = { headers: { Authorization: 'Bearer ' + tok, Accept: 'application/json' }, cache: 'no-store' }, sc = a.scopes || [];
    if (sc.includes(SCOPE_SHIP)) { try { const x = await fetch(ESI_BASE + '/characters/' + a.id + '/ship' + esiQ(), H); if (x.ok) { const t = +(await x.json()).ship_type_id || 0; if (t && t !== a.ship) { a.ship = t; if (RF.id === a.id) shipFollow(true); } } } catch (_) { /* next time */ } }
    if (sc.includes(SCOPE_FAT) && Date.now() - (a.fatAt || 0) > 120000) {
      try { const x = await fetch(ESI_BASE + '/characters/' + a.id + '/fatigue' + esiQ(), H); if (x.ok) { a.fatAt = Date.now(); const fj = await x.json(), e = Date.parse(fj.jump_fatigue_expire_date || '') || 0; a.blueEnd = e > Date.now() ? e : 0; a.lastJump = Date.parse(fj.last_jump_date || '') || 0; } else if (x.status === 404) { a.fatAt = Date.now(); a.blueEnd = 0; } } catch (_) { /* next time */ }
    }
    if (a.share !== 'off' && HU.st === 'in' && huReady()) { /* reported to the room only while you are in one */
      const { s, j: aj } = await huCall('report', { role: a.role, system: a.sys >= 0 ? DATA.systems[a.sys][0] : 0, ship: a.ship || 0, hidden: a.share === 'hidden', blue: a.blueEnd === undefined ? undefined : a.blueEnd ? Math.round(a.blueEnd - (HU.skew || 0)) : 0, jump: a.lastJump > 0 && a.share !== 'hidden' ? a.lastJump : undefined }, 'POST', a);
      if (s === 404 || s === 403) a.err = aj && aj.error === 'not_corp' ? 'not in The Northerners, so not shared to the room' : 'not admitted to the room (allow rules)';
    }
  } catch (e) { a.err = e && e.kind === 'expired' || (e && e.code === 'invalid_grant') ? 'login expired: remove and add again' : 'could not reach EVE or the relay'; }
  a.busy = false;
}
async function setAltShare(a, state) {
  a.share = SHARE_TXT[state] ? state : 'on'; saveAlts();
  if (a.share === 'off' && HU.st === 'in') { try { await huCall('leave', {}, 'POST', a); } catch (_) { /* greyed anyway */ } }
  else altReport(a);
  renderHunters();
}
function setAltRole(a, role) { a.role = huRoleOk(role); saveAlts(); altReport(a); renderHunters(); }
async function removeAlt(a) {
  if (HU.st === 'in') { try { await huCall('leave', {}, 'POST', a); } catch (_) { /* fine */ } }
  HU.alts = HU.alts.filter((x) => x !== a); saveAlts(); renderHunters(); flash(a.name + ' removed from this browser.');
}
function altSection(box) {
  box.textContent = '';
  box.append(huMk('h3', 'sh', 'My characters on this browser (' + (1 + HU.alts.length) + ')'));
  for (const a of HU.alts) {
    const row = huMk('div', 'hur alt' + (a.share === 'off' ? ' stale' : ''));
    const sc = a.scopes || null, miss = sc ? [[SCOPE_SHIP, 'ship'], [SCOPE_FAT, 'fatigue']].filter(([x]) => !sc.includes(x)).map(([, n]) => n) : [];
    const bl = a.blueEnd === undefined ? '' : a.blueEnd > Date.now() ? ' · blue ' + fmtDur((a.blueEnd - Date.now()) / 60000) : ' · blue clear';
    const nm = huMk('span', 'grow'); nm.append(huMk('b', '', a.name), document.createTextNode(' · ' + (a.sys >= 0 ? sName[a.sys] : 'location unknown') + (a.ship ? ' · ' + kbName(a.ship, 'ship') : '') + bl + (miss.length ? ' · no ' + miss.join('/') + ' permission: remove and add again' : '') + (a.err ? ' · ' + a.err : '')));
    const sh = huMk('div', 'seg'); for (const v of ['on', 'hidden', 'off']) { const b = huBtn(SHARE_TXT[v], () => setAltShare(a, v)); b.dataset.altShare = a.id + ':' + v; b.setAttribute('aria-pressed', String(a.share === v)); sh.append(b); }
    const rl = huMk('div', 'seg'); for (const [v, l] of [['hunter', 'H'], ['trouble', 'T'], ['fleet', 'F']]) { const b = huBtn(l, () => setAltRole(a, v)); b.title = v === 'hunter' ? 'Hunter' : v === 'fleet' ? 'Fleet' : 'Trouble maker'; b.setAttribute('aria-pressed', String(a.role === v)); rl.append(b); }
    row.append(nm, sh, rl, huBtn('✕', () => removeAlt(a)));
    box.append(row);
  }
  const add = huBtn('+ Add character', () => startLogin('alt')); add.id = 'huAddAlt'; box.append(add);
  box.append(huMk('div', 'sub', 'Extra characters are read every 20 seconds (location, ship, jump fatigue) for Range from and the Timers window, room or not. Each one needs its own EVE login once; it is kept only in this browser. On EVE\'s page pick the character; for a character on another EVE account, log out on EVE\'s page first. Only characters in the corporation can be shared to a room.'));
}

/* ---------- panel ---------- */
function huMk(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
function huBtn(label, fn, cls) { const b = huMk('button', 'btn sm' + (cls ? ' ' + cls : ''), label); b.type = 'button'; b.addEventListener('click', fn); return b; }
function renderToolsChip() {
  const c = $('shareChip'); if (!c) return;
  const active = HU.cfg.demo || HU.st === 'in';
  c.hidden = !active;
  const sh = HU.cfg.share, on = sh === 'on';
  c.textContent = (HU.cfg.demo ? 'DEMO · ' : '') + 'SHARING ' + SHARE_TXT[sh];
  c.classList.toggle('on', on); c.classList.toggle('hid', sh === 'hidden'); c.setAttribute('aria-pressed', String(on));
  c.title = on ? 'Your location is shared with your room as ' + HU_ROLE[HU.cfg.role] + '. Click for HIDDEN.' : sh === 'hidden' ? 'Hidden: reported but not shown. Click to switch OFF.' : 'Not sharing. Click to share your location with your room (ON).';
}
function huBoxes() {
  const body = $('huBody'); if (!body) return null;
  if (!HU.dom) { HU.dom = { main: huMk('div', 'hub'), fixed: huMk('div', 'hub') }; body.append(HU.dom.main, HU.dom.fixed); }
  return HU.dom;
}
/* full = also rebuild the alert settings and the admin panel (not on every roster poll, so typing there is never interrupted) */
function renderHunters(full) {
  const D = huBoxes(); if (!D) return;
  const ab = $('acctAlts'); if (ab) altSection(ab); /* 0.17.9: extra characters live in the EVE login box */
  const box = D.main;
  box.textContent = '';
  const inRoom = HU.cfg.demo || HU.st === 'in';
  if (full !== false || !inRoom || !D.fixed.firstChild) renderHuFixed(inRoom);
  const st = (cls, text) => { const d = huMk('div', cls, text); box.append(d); return d; };
  /* switch + role (always first, big and clear) */
  const top = huMk('div', 'hutop');
  const sh = HU.cfg.share;
  const sw = huMk('button', 'husw' + (sh === 'on' ? ' on' : sh === 'hidden' ? ' hid' : ''), 'Share my location: ' + SHARE_TXT[sh]); sw.type = 'button'; sw.id = 'huShare';
  sw.setAttribute('aria-pressed', String(sh === 'on')); sw.addEventListener('click', () => setShare(nextShare(sh)));
  const hb = huBtn(sh === 'hidden' ? 'Stop hiding' : 'Hide me (keep reporting)', () => setShare(sh === 'hidden' ? 'on' : 'hidden')); hb.id = 'huHide';
  const lock = HU.me && HU.me.roleLock;
  const rs = huMk('div', 'seg'); for (const [r, l] of [['hunter', 'HUNTER (cyno)'], ['fleet', 'FLEET'], ['trouble', 'TROUBLE MAKER']]) { const b = huBtn(l, () => setRole(r)); b.dataset.role = r; b.disabled = !!lock && lock !== r; b.setAttribute('aria-pressed', String(HU.cfg.role === r)); rs.append(b); }
  top.append(sw, hb, rs); if (lock) top.append(huMk('div', 'sub', 'Role assigned by an Admin.')); box.append(top);
  if (isAdmin()) { /* 0.17.50: Demo mode is for Admins only */
    const dm = huMk('label', 'chk sm'), dc = huMk('input'); dc.type = 'checkbox'; dc.id = 'huDemo'; dc.checked = HU.cfg.demo; dc.addEventListener('change', () => setDemo(dc.checked));
    dm.append(dc, document.createTextNode(' Demo mode (simulated pilots, no server, no login)')); box.append(dm); }
  if (HU.cfg.demo) st('tgs warn', 'DEMO: these pilots are not real.');
  else if (LG.state !== 'in') { st('tgs', 'HUNTERS is private. Log in with EVE first; then join your room with its name and key.'); huSetup(box, false); return; }
  else if (HU.st === 'setup' || HU.st === 'idle') { st('tgs', 'Type your room name and key, then press Join (or Create room).'); if (HU.err) st('tgs warn', HU.err); huSetup(box, true); return; }
  else if (HU.st === 'denied') { st('tgs warn', 'Not admitted. Either the room name or key is wrong, the room does not exist, or you are not on its allow list. (The relay does not say which.)'); huSetup(box, true); return; }
  else if (HU.st === 'joining') { st('tgs', 'Joining…'); return; }
  else if (HU.st === 'waiting') { st('tgs', 'Waiting for an FC or Admin to let you in to room ' + huRoom() + ' as ' + HU_ROLE[HU.cfg.role] + '. Keep this page open; it checks every 15 seconds.'); const lv = huBtn('Stop waiting', huLeaveRoom); lv.id = 'huStopWait'; box.append(lv); return; }
  else if (HU.st === 'turned') { st('tgs warn', 'An FC or Admin turned your request down. You can ask again in 24 hours.'); huSetup(box, true); return; }
  else if (HU.st === 'error') { st('tgs warn', HU.err); huSetup(box, true); return; }
  if (HU.err) st('sub warnl', HU.err);
  /* who can see me */
  const w = HU.whoSees;
  if (w) st('huwho', sh === 'off' ? 'You are not sharing: nothing is sent and nobody can see you.' : sh === 'hidden' ? 'HIDDEN: your location still goes to the room, but nobody sees you on the map. Admins can switch on "see hidden pilots" (written to the audit trail).' : 'Who can see me now: ' + w.count + ' pilot' + (w.count === 1 ? '' : 's') + (w.kinds.length ? ' (' + w.kinds.join(', ') + ')' : '') + '. FC/Admin "see everything": ' + (w.fcView ? 'ON' : 'OFF') + '.');
  if (HU.me) st('sub', 'You: ' + HU.me.name + (HU.me.admin ? ' · Admin' : '') + (HU.me.fc ? ' · FC' : '') + ' · room ' + (HU.cfg.demo ? 'demo' : huRoom()));
  const lead = !!(HU.me && (HU.me.fc || HU.me.admin));
  if (lead && !HU.cfg.demo) { /* 0.17.5 */
    const W = HU.waiting || [];
    if (W.length) {
      box.append(huMk('h3', 'sh', 'Waiting to join (' + W.length + ')'));
      for (const w of W) {
        const row = huMk('div', 'hur'); row.dataset.wait = w.id;
        row.append(huMk('span', 'grow', w.name + ' · ' + kbName(w.corp, 'corp #' + w.corp) + (w.alliance ? ' · ' + kbName(w.alliance, 'alliance #' + w.alliance) : '') + ' · wants ' + HU_ROLE[huRoleOk(w.role)]),
          huBtn('Approve', () => huDecide(w, 'approve'), 'pri'), huBtn('Deny', () => huDecide(w, 'deny')));
        box.append(row);
      }
      st('sub', 'Approve adds this pilot to the room\'s allow list. Deny turns them away for 24 hours.');
    }
    const iv = huMk('div', 'row'); iv.id = 'huInvite';
    for (const [r, l] of [['hunter', 'Copy hunter link'], ['fleet', 'Copy fleet link'], ['trouble', 'Copy trouble maker link']]) { const b = huBtn(l, () => huCopyInvite(r), r === 'fleet' ? 'pri' : ''); b.dataset.invite = r; iv.append(b); }
    box.append(iv, huMk('div', 'sub', 'Post a link in Discord: pilots open it, log in and join with that role. The link holds the room key: pilots on the allow list get straight in, everyone else waits here for an FC or Admin.'));
  }
  if (HU.cfg.role === 'fleet' && !lead && sh !== 'off') st('sub', 'You share as FLEET: only the FC and Admin see you (and Fleet up records your ship).');
  /* 0.17.5: FLEET pilots (the relay sends them to FC/Admin only) */
  { const ref = huFleetRef(huFocus()), fh = ref >= 0 ? gateHops(ref) : null; /* measured at every render: your own location may arrive after the roster */
    for (const e of HU.roster) { if (e.role !== 'fleet') continue; const s = huSys(e); e.fj = fh && s !== undefined ? fh[s] : undefined; e.fly = ref >= 0 && s !== undefined ? tdist(s, ref) : undefined; } }
  const fl = HU.roster.filter((e) => e.role === 'fleet').sort((a, b) => ((a.fj ?? -1) < 0 ? 1e9 : a.fj) - ((b.fj ?? -1) < 0 ? 1e9 : b.fj) || a.name.localeCompare(b.name));
  if (fl.length || lead) {
    const ref = huFleetRef(huFocus());
    box.append(huMk('h3', 'sh', 'Fleet (' + fl.length + ')' + (ref >= 0 ? ' → ' + sName[ref] : '')));
    if (!fl.length) st('soon', 'Nobody is sharing as FLEET. Post the fleet link, or have the in-game fleet boss open this page and press Fleet up (Ops): then every fleet member shows from EVE.');
    for (const e of fl) {
      const s = huSys(e), row = huMk('div', 'hur' + (e.stale ? ' stale' : '')); row.dataset.fleet = e.id;
      const b = huMk('button', 'hun'); b.type = 'button'; if (s !== undefined) b.dataset.i = s;
      const d = huMk('span', 'hd');
      if (e.fj !== undefined) { d.textContent = (e.fj >= 0 ? e.fj + ' jump' + (e.fj === 1 ? '' : 's') : 'no gate route') + ' · ' + e.fly.toFixed(1) + ' ly'; d.style.color = e.fj >= 0 ? jumpCol(e.fj) : '#ff5d5d'; }
      b.append(huMk('b', '', e.name + (e.me ? ' (you)' : '')), huMk('span', '', (s !== undefined ? sName[s] : 'location unknown') + (e.ship ? ' · ' + kbName(e.ship, 'ship') : '')), d, huMk('span', 'st', e.eve ? (e.stale ? 'EVE fleet, not read lately' : 'from EVE fleet') : e.stale ? 'not reporting' : 'live'));
      row.append(b); box.append(row);
    }
  }
  /* trouble makers (focus) */
  const tms = HU.roster.filter((e) => e.role === 'trouble'), f = huFocus();
  box.append(huMk('h3', 'sh', 'Trouble makers (' + tms.length + ')'));
  if (!tms.length) st('soon', HU.me && HU.me.view && HU.me.view.trouble !== 'all' && HU.cfg.role === 'trouble' ? 'You see only your own trouble-maker entry.' : 'Nobody is sharing as trouble maker.');
  for (const e of tms) {
    const s = huSys(e), row = huMk('div', 'hur' + (e.stale ? ' stale' : '') + (f && e.id === f.id ? ' foc' : ''));
    const b = huMk('button', 'hun'); b.type = 'button'; b.dataset.focus = e.id;
    b.append(huMk('b', '', e.name + (e.me ? ' (you)' : '')), huMk('span', '', s !== undefined ? sName[s] + (RG.origin >= 0 ? (RG.inR[s] ? ' · IN your jump range' : sHigh[s] ? ' · high-sec' : ' · out of your range') : '') : 'location unknown'), huMk('span', 'st', e.stale ? 'not reporting' : 'live'));
    row.append(b);
    if (s !== undefined) { const rb = huBtn('Route', () => huRouteTo(s), 'pri'); rb.dataset.route = e.id; row.append(rb, huBtn('Show', () => focusSystem(s))); if (LG.hasWp && !HU.cfg.demo) row.append(huBtn('Waypoint', () => setWaypoint(s))); }
    box.append(row);
  }
  /* hunters, linked to the focused trouble maker */
  const hs = HU.roster.filter((e) => e.role === 'hunter').sort((a, b) => (a.jumps ?? 1e9) - (b.jumps ?? 1e9));
  box.append(huMk('h3', 'sh', 'Hunters (' + hs.length + ')' + (f ? ' → ' + f.name : '')));
  if (!hs.length) st('soon', 'Nobody is sharing as hunter.');
  for (const e of hs) {
    const s = huSys(e), row = huMk('div', 'hur' + (e.stale ? ' stale' : ''));
    const b = huMk('button', 'hun'); b.type = 'button'; if (s !== undefined) b.dataset.i = s;
    const d = huMk('span', 'hd');
    if (f && s !== undefined && e.jumps !== undefined) { d.textContent = (e.jumps >= 0 ? e.jumps + ' jump' + (e.jumps === 1 ? '' : 's') : 'no gate route') + ' · ' + e.ly.toFixed(1) + ' ly'; d.style.color = e.jumps >= 0 ? jumpCol(e.jumps) : '#ff5d5d'; }
    b.append(huMk('b', '', e.name + (e.me ? ' (you)' : '')), huMk('span', '', (s !== undefined ? sName[s] : 'location unknown') + (e.ship ? ' · ' + kbName(e.ship, 'ship') : '')), d, huMk('span', 'st', e.stale ? 'not reporting' : 'live'));
    if (f && s !== undefined) { const st = huStage(s, huSys(f)), g = huMk('span', 'stg' + (st.inRange ? ' ok' : ''), stageText(st, huSys(f))); if (st.best) g.dataset.i = st.best.i; b.append(g); }
    row.append(b); box.append(row);
  }
  for (const a of (HU.alerts || []).slice(0, 5)) st('sub', new Date(a.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + ' ' + a.text);
}
function renderHuFixed(inRoom) {
  const box = huBoxes().fixed; box.textContent = '';
  if (!inRoom) return;
  box.append(huMk('h3', 'sh', 'Alerts'));
  const al = huMk('div', 'row'), ac = huMk('input'), an = huMk('input'), lab = huMk('label', 'chk sm');
  ac.type = 'checkbox'; ac.checked = HU.cfg.alertOn; ac.id = 'huAlertOn'; ac.addEventListener('change', () => { HU.cfg.alertOn = ac.checked; saveHu(); });
  lab.append(ac, document.createTextNode(' Tell me when a trouble maker is within'));
  an.type = 'text'; an.inputMode = 'numeric'; an.value = HU.cfg.alertN; an.id = 'huAlertN'; an.className = 'num'; an.addEventListener('change', () => { const v = +an.value; if (Number.isInteger(v) && v >= 1 && v <= 30) { HU.cfg.alertN = v; saveHu(); HU.near.clear(); } an.value = HU.cfg.alertN; });
  al.append(lab, an, huMk('span', 'sub', 'jumps')); box.append(al);
  if (!HU.cfg.demo) {
    const lv = huBtn('Leave the room on this browser', huLeaveRoom); lv.id = 'huLeave';
    box.append(lv);
    if (!huHome()) { const hb = huBtn('Back to N8RTH (corp room)', huBackHome); hb.id = 'huHome'; box.append(hb); } /* 0.17.21 */
  }
  if (HU.me && HU.me.admin && !HU.cfg.demo) huAdminPanel(box);
}
async function huBackHome() { /* 0.17.21: leave the other room, then join N8RTH */
  if (HU.st === 'in') { try { await huLeaveAll(); } catch (_) { /* gone anyway */ } }
  HU.cfg.room = HU_HOME; HU.key = ''; HU.cfg.joined = true; HU.err = ''; saveHu(); huJoin();
}
function huSetup(box, enabled) {
  const d = huMk('details', 'fbox'); d.open = enabled; d.append(huMk('summary', '', 'Room'));
  const fb = huMk('div', 'fb');
  const fld = (label, id, val, type) => { const f = huMk('div', 'fld'), l = huMk('label', '', label), i = huMk('input'); l.htmlFor = id; i.id = id; i.type = 'text'; i.value = val; i.autocomplete = 'off'; i.spellcheck = false; if (type === 'password') maskField(i); i.disabled = !enabled; f.append(l, i); fb.append(f); return i; };
  const room = fld('Room name (letters, digits, -)', 'huRoom', HU.cfg.room), key = fld('Room key (8+ characters; kept only in this browser)', 'huKey', HU.key, 'password');
  const row = huMk('div', 'row');
  const take = () => { HU.cfg.room = huClean(room.value); room.value = HU.cfg.room; HU.key = key.value; HU.err = ''; saveHu(); };
  const jb = huBtn('Join', () => { take(); huJoin(); }, 'pri'), cb = huBtn('Create room', () => { take(); huCreate(); });
  jb.id = 'huJoin'; cb.id = 'huCreate'; jb.disabled = cb.disabled = !enabled; row.append(jb, cb);
  if (!huHome()) { const hb = huBtn('Back to N8RTH (corp room)', huBackHome); hb.id = 'huHome'; hb.disabled = !enabled; row.append(hb); }
  fb.append(row, huMk('div', 'sub', (huHome() ? 'You are in N8RTH, the corp room: every pilot of the corporation who logs in is in it, no key. You see your own pin (and what the Admin allows); FC and Admin see everyone. ' : '') + 'Rooms are private and not listed anywhere. Only pilots of the corporation with the key and an allow rule get in. Creating a room needs an allowed corporation; you become its Admin.'));
  if (isAdmin()) { const u = fld('Relay address (admins)', 'huUrl', HU.cfg.url || CONFIG.relayUrl || ''); u.addEventListener('change', () => { if (/^https:\/\/\S+$/.test(u.value.trim())) { HU.cfg.url = u.value.trim(); saveHu(); } }); }
  d.append(fb); box.append(d);
}
function huAdminPanel(box) {
  const d = huMk('details', 'fbox'); d.id = 'huAdmin'; d.open = !!HU.adminOpen; d.addEventListener('toggle', () => { if (HU.adminOpen === d.open) return; HU.adminOpen = d.open; if (d.open) huAdminLoad(); else renderHuFixed(true); });
  d.append(huMk('summary', '', 'Room admin'));
  const fb = huMk('div', 'fb'); d.append(fb); box.append(d);
  if (!d.open) return;
  const A = HU.admin;
  if (!A) { fb.append(huMk('div', 'sub', HU.adminErr || 'Loading…')); return; }
  const fc = huMk('label', 'chk sm'), fcc = huMk('input'); fcc.type = 'checkbox'; fcc.checked = !!A.settings.fcSeeAll; fcc.id = 'huFcAll'; fcc.addEventListener('change', () => huAdmin('setting', { fcSeeAll: fcc.checked }));
  fc.append(fcc, document.createTextNode(' FC and Admin see everything that is shared')); fb.append(fc);
  const fo = huMk('label', 'chk sm'), foc = huMk('input'); foc.type = 'checkbox'; foc.checked = HU.force; foc.id = 'huForce'; foc.addEventListener('change', () => { HU.force = foc.checked; huPoll(); });
  fo.append(foc, document.createTextNode(' See hidden pilots (Admin override, this browser only; written to the audit trail)')); fb.append(fo);
  fb.append(huMk('h3', 'sh', 'Who sees what'));
  fb.append(huMk('div', 'sub', 'Default: only FC and Admin see everyone; hunters see the trouble makers.'));
  for (const [r, k, label] of [['hunter', 'hunters', 'Hunters see hunters'], ['hunter', 'trouble', 'Hunters see trouble makers'], ['trouble', 'hunters', 'Trouble makers see hunters'], ['trouble', 'trouble', 'Trouble makers see other trouble makers']]) {
    const l = huMk('label', 'chk sm'), c = huMk('input'); c.type = 'checkbox'; c.checked = !!A.settings.matrix[r][k]; c.dataset.m = r + '.' + k;
    c.addEventListener('change', () => huAdmin('setting', { matrix: { [r]: { [k]: c.checked } } })); l.append(c, document.createTextNode(' ' + label)); fb.append(l);
  }
  fb.append(huMk('h3', 'sh', 'Allow rules'));
  for (const r of A.rules) {
    const row = huMk('div', 'hur' + (r.on ? '' : ' stale'));
    row.append(huMk('span', 'grow', (r.kind === 'char' ? 'Pilot ' : r.kind === 'corp' ? 'Corporation ' : 'Alliance ') + (r.name || r.value) + (r.on ? '' : ' (off)')),
      huBtn(r.on ? 'Switch off' : 'Switch on', () => huAdmin('toggleRule', { id: r.id })), huBtn('Remove', () => huAdmin('delRule', { id: r.id })));
    fb.append(row);
  }
  const ar = huMk('div', 'row'), ak = huMk('select'), an = huMk('input');
  for (const [v, l] of [['alliance', 'Alliance'], ['corp', 'Corporation'], ['char', 'Pilot']]) { const o = huMk('option', '', l); o.value = v; ak.append(o); }
  an.placeholder = 'Full name or ID'; an.id = 'huRuleName';
  ak.id = 'huRuleKind';
  ar.append(ak, an, huBtn('Allow', async () => { const id = await huResolve(ak.value, an.value); if (!id) { flash('No ' + ak.value + ' found for "' + an.value + '".'); return; } if (await huAdmin('addRule', { kind: ak.value, value: id, name: an.value.trim() })) an.value = ''; }, 'pri'));
  ar.lastChild.id = 'huRuleAdd';
  fb.append(ar);
  /* v0.15.1: one "Grant roles" section: pick a pilot, then Hunter / Trouble maker / FC / Admin */
  fb.append(huMk('h3', 'sh', 'Grant roles'));
  if (!A.members.length) fb.append(huMk('div', 'sub', 'Pilots appear here once they have joined the room. To make someone FC before that, use Settings › Pilots using the tool.'));
  const isFc = (id) => A.fcs.some((x) => x.id === id), isAd = (id) => A.admins.some((x) => x.id === id);
  const tags = (m) => [HU_ROLE[m.role] || '', isFc(m.id) ? 'FC' : '', isAd(m.id) ? 'ADMIN' : ''].filter(Boolean).join(' · ');
  const pr = huMk('div', 'row'), rp = huMk('select'); rp.id = 'huRolePick'; rp.setAttribute('aria-label', 'Pilot');
  for (const m of A.members) { const t = tags(m), o = huMk('option', '', m.name + (t ? ' (' + t + ')' : '')); o.value = m.id; rp.append(o); }
  if (HU.rolePick && A.members.some((m) => m.id === HU.rolePick)) rp.value = HU.rolePick;
  rp.addEventListener('change', () => { HU.rolePick = +rp.value; });
  pr.append(rp); fb.append(pr);
  const pick = () => { HU.rolePick = +rp.value; return HU.rolePick; };
  const rr = huMk('div', 'row');
  rr.append(huBtn('Hunter', () => huAdmin('setRole', { id: pick(), role: 'hunter' })), huBtn('Trouble maker', () => huAdmin('setRole', { id: pick(), role: 'trouble' })), huBtn('Let them choose', () => huAdmin('setRole', { id: pick(), role: '' })), huBtn('Fleet', () => huAdmin('setRole', { id: pick(), role: 'fleet' })));
  [...rr.querySelectorAll('button')].forEach((b, k) => { b.id = ['huRoleH', 'huRoleT', 'huRoleFree', 'huRoleF'][k]; });
  const gr = huMk('div', 'row');
  gr.append(huBtn('Grant FC', () => huAdmin('grantFC', { id: pick() })), huBtn('Revoke FC', () => huAdmin('revokeFC', { id: pick() })), huBtn('Make Admin', () => huAdmin('grantAdmin', { id: pick() })), huBtn('Remove Admin', () => huAdmin('revokeAdmin', { id: pick() })));
  [...gr.querySelectorAll('button')].forEach((b, k) => { b.id = ['huFcGrant', 'huFcRevoke', 'huAdGrant', 'huAdRevoke'][k]; });
  fb.append(rr, gr, huMk('div', 'sub', 'Hunter / Trouble maker: the pilot cannot change it. FC sees everyone shared. Admin runs this panel. Now: ' + (A.members.map((m) => { const t = tags(m); return t ? m.name + ' ' + t : ''; }).filter(Boolean).join(', ') || 'no roles granted') + '.'));
  fb.append(huBtn('Revoke all FC now', () => huAdmin('revokeAllFC'), 'warn'));
  fb.append(huMk('h3', 'sh', 'Room key'));
  const kr = huMk('div', 'row'), ki = huMk('input'); maskField(ki); ki.placeholder = 'New key (8+ characters)'; ki.id = 'huNewKey';
  kr.append(ki, huBtn('Rotate key', async () => { const k = ki.value; if (k.length < 8) { flash('The new key needs 8 or more characters.'); return; } await huAdmin('rotateKey', { key: k }); }));
  fb.append(kr, huMk('div', 'sub', 'Rotating kicks everyone who does not get the new key.'));
  fb.append(huMk('h3', 'sh', 'Audit trail (no locations)'));
  for (const a of A.audit.slice(0, 12)) fb.append(huMk('div', 'sub', new Date(a.at).toISOString().slice(5, 16).replace('T', ' ') + ' ' + a.byName + ': ' + a.what));
}

/* ---------- map: animated link lines hunter -> trouble maker along the gate path, ripple at the trouble maker ---------- */
/* v0.12.1: calm map. No moving dots, dashes or ripples: a still line along the gate path, and each pilot shown with a small
   EVE portrait (like your own), ringed cyan (hunter) or orange (trouble maker), faded when not reporting. Your own pilot already has its pin. */
const huAnim = () => false;
const huPinEls = new Map(), huMoreEls = new Map();
function huPin(e) {
  let p = huPinEls.get(e.id);
  if (!p) {
    p = document.createElement('div'); p.className = 'hpin';
    if (e.id > 0) { const im = document.createElement('img'); im.alt = ''; im.decoding = 'async'; im.referrerPolicy = 'no-referrer'; im.src = portraitUrl(e.id, 32); im.srcset = portraitUrl(e.id, 64) + ' 2x'; im.addEventListener('error', () => { im.remove(); p.textContent = e.name.slice(0, 1).toUpperCase(); }); p.append(im); }
    else p.textContent = e.name.replace(/^Demo /, '').slice(0, 1).toUpperCase();
    $('huPins').append(p); huPinEls.set(e.id, p);
  }
  return p;
}
function drawHunters() {
  const box = $('huPins'), on = LY.hunters && (HU.cfg.demo || HU.st === 'in');
  box.hidden = !on;
  if (!on) return;
  const f = huFocus(), r = Math.min(7, 1 + M.scale * 0.05);
  if (LY.huLines) for (const L of HU.lines) { /* v0.16.3: Links › lines switch hides only the lines, not the portraits */
    const pts = L.path.map((p) => [toScreenX(curX[p]), toScreenY(curY[p])]), col = L.stale ? 'rgba(150,160,170,0.6)' : jumpCol(L.jumps);
    fxc.save(); fxc.beginPath(); pts.forEach(([x, y], k) => (k ? fxc.lineTo(x, y) : fxc.moveTo(x, y)));
    fxc.strokeStyle = 'rgba(7,11,18,0.75)'; fxc.lineWidth = 4.5; fxc.stroke();
    fxc.setLineDash([7, 5]); fxc.strokeStyle = col; fxc.lineWidth = 2; fxc.stroke(); fxc.restore();
    const mid = pts[Math.floor(pts.length / 2)];
    if (mid) fxText(L.jumps + 'j · ' + L.ly.toFixed(1) + ' ly', mid[0] + 8, mid[1] - 8, col);
  }
  if (f) { const s = huSys(f); ring(toScreenX(curX[s]), toScreenY(curY[s]), r + 8, f.stale ? 'rgba(150,160,170,0.7)' : '#ff7a59', 2.2); } /* the focused trouble maker: a still ring */
  /* v0.12.3: pilots in the same system are stacked: at most 2 portraits, slightly overlapped, then a "+N" chip (names on hover/tap) */
  const groups = new Map();
  for (const e of HU.roster) { if (e.me) continue; const sy = huSys(e); if (sy === undefined) continue; const g = groups.get(sy) || []; g.push(e); groups.set(sy, g); }
  const rank = (e) => (f && e.id === f.id ? 0 : e.stale ? 4 : e.role === 'trouble' ? 1 : e.role === 'hunter' ? 2 : 3);
  const seen = new Set(), seenMore = new Set();
  for (const [sy, g] of groups) {
    g.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
    const x = toScreenX(curX[sy]), y = toScreenY(curY[sy]), vis = onScreen(x, y);
    g.forEach((e, k) => {
      seen.add(e.id); const p = huPin(e);
      if (!vis || k > 1) { p.hidden = true; return; }
      p.hidden = false; p.className = 'hpin ' + e.role + (e.stale ? ' stale' : '') + (f && e.id === f.id ? ' foc' : '');
      p.title = e.name + ' · ' + (e.role === 'hunter' ? 'Hunter' : e.role === 'fleet' ? 'Fleet' : 'Trouble maker') + (e.eve ? ' (from the EVE fleet)' : '') + ' · ' + sName[sy] + (e.stale ? ' · not reporting' : '');
      p.style.zIndex = String(3 - k);
      p.style.transform = 'translate(' + (x + r + 4 + k * 11).toFixed(1) + 'px,' + (y - 30).toFixed(1) + 'px)';
    });
    if (g.length > 2 && vis) {
      seenMore.add(sy);
      let c = huMoreEls.get(sy);
      if (!c) { c = document.createElement('button'); c.type = 'button'; c.className = 'hmore'; c.addEventListener('click', () => { focusSystem(sy); flash(c.title); }); $('huPins').append(c); huMoreEls.set(sy, c); }
      c.textContent = '+' + (g.length - 2);
      c.title = sName[sy] + ': ' + g.map((e) => e.name + ' (' + (e.role === 'hunter' ? 'H' : e.role === 'fleet' ? 'F' : 'T') + (e.stale ? ', not reporting' : '') + ')').join(', ');
      c.style.transform = 'translate(' + (x + r + 4 + 2 * 11 + 16).toFixed(1) + 'px,' + (y - 27).toFixed(1) + 'px)';
    }
  }
  for (const [sy, c] of huMoreEls) if (!seenMore.has(sy)) { c.remove(); huMoreEls.delete(sy); }
  for (const [id, p] of huPinEls) if (!seen.has(id)) { p.remove(); huPinEls.delete(id); }
}

/* ---------- route to a trouble maker; out of range -> a safe staging harbour ---------- */
function huRouteTo(i) { /* jump route (Route tab: path, staging, safe route planner) from your origin to the trouble maker */
  if (hereSys() >= 0 && RG.origin !== hereSys()) setOrigin(hereSys(), 'follow');
  if (RG.origin < 0) { flash('Set an origin (Range tab) or log in, then press Route again.'); return; }
  setTarget(i, 'card'); setPanelOpen(true); showSub('route');
}
/* a docking stop in your jump range that brings you nearest the trouble maker: pinned Astra/Fortizar/Keepstar (Keepstar only for
   supers/titans) or an NPC station (Black Ops only). Never high-sec, the avoid list, a cyno jammer or a camp/gang. */
function huStage(from, to) {
  const R = RG.range + 1e-9, d = tdist(from, to), big = plShip() === 'super' || plShip() === 'titan', blops = plShip() === 'blops';
  if (!sHigh[to] && d <= R) return { inRange: true, d };
  const jam = new Set(IN.cfg.marks.filter((m) => m.type === 'jammer').map((m) => m.i)), harb = new Map(IN.cfg.harb.map((h) => [h.i, h.kind]));
  let best = null;
  const consider = (i, kind) => {
    if (i === from || sHigh[i] || IN.cfg.avoid.includes(i) || jam.has(i) || (IN.flags.get(i) || []).some((x) => x.type === 'camp' || x.type === 'gang')) return;
    const a = tdist(from, i); if (a > R) return;
    const rem = tdist(i, to); if (rem >= d) return;
    if (!best || rem < best.rem) best = { i, kind, a, rem, reach: !sHigh[to] && rem <= R };
  };
  for (const [i, k] of harb) if (!big || k === 'K') consider(i, HB_KIND[k]);
  if (blops) for (let i = 0; i < N; i++) if (NPC[i] && !harb.has(i)) consider(i, 'NPC station');
  return { inRange: false, d, high: !!sHigh[to], best };
}
function stageText(st, to) {
  if (st.inRange) return 'IN jump range (' + st.d.toFixed(1) + ' ly)';
  const head = st.high ? 'high-sec: cannot jump in' : 'OUT of jump range (' + st.d.toFixed(1) + ' ly)';
  if (!st.best) return head + ' · no Astra/Fortizar/Keepstar' + (plShip() === 'blops' ? ' or NPC station' : '') + ' in range to stage at (pin them in BLOPS > Intel)';
  return head + ' → stage at ' + sName[st.best.i] + ' (' + st.best.kind + ', ' + st.best.a.toFixed(1) + ' ly), then ' + st.best.rem.toFixed(1) + ' ly to ' + sName[to] + (st.best.reach ? '' : ' (still out of range: use Route)');
}
function huRangeAlert() { /* tell ME once when the focused trouble maker is out of my jump range */
  const f = huFocus(), me = hereSys() >= 0 ? hereSys() : RG.origin; if (!f || me < 0 || !HU.cfg.alertOn) return;
  const t = huSys(f); if (t === undefined) return;
  const st = huStage(me, t), key = f.id + ':' + me + ':' + t + ':' + RG.range;
  if (st.inRange) { HU.rangeKey = ''; return; }
  if (HU.rangeKey === key) return;
  HU.rangeKey = key;
  const text = f.name + ' is ' + stageText(st, t);
  flash(text); HU.alerts = [{ at: Date.now(), text }].concat(HU.alerts || []).slice(0, 20);
}

/* ---------- wiring ---------- */
function bindHunters() {
  loadHu();
  if (huTakeInvite()) setTimeout(() => { const t = document.querySelector('#tabs [data-tab="hunters"]'); if (t) t.click(); }, 0); /* 0.17.5: join link */
  $('huBody').addEventListener('click', (e) => {
    const fo = e.target.closest('[data-focus]'); if (fo) { HU.focus = +fo.dataset.focus; huAfterRoster(); return; }
    const b = e.target.closest('[data-i]'); if (b) focusSystem(+b.dataset.i);
  });
  const chip = document.createElement('button'); chip.type = 'button'; chip.id = 'shareChip'; chip.className = 'schip'; chip.hidden = true;
  chip.addEventListener('click', () => setShare(cycleShare(HU.cfg.share))); $('tools').append(chip);
  $('tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab="hunters"]'); if (b && HU.st !== 'in' && HU.st !== 'joining' && !HU.pollT && !HU.polling) huJoin(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && HU.st === 'in' && !HU.cfg.demo) { huPoll(); altTick(); } });
  if (HU.cfg.demo) { if (!store.get('nbo.auth')) { HU.cfg.demo = false; saveHu(); } else { HU.demoWait = true; setTimeout(() => { HU.demoWait = false; demoGate(); }, 20000); } } /* 0.17.50 */
  if (HU.cfg.demo) { /* waits for the login: demoGate starts it for an Admin */ }
  else if (HU.cfg.joined) { let n = 0; const tryJoin = () => { if (HU.st === 'in' || HU.st === 'joining' || HU.polling) return; if (LG.state === 'in') huJoin(); else if (++n < 15) setTimeout(tryJoin, 2000); }; setTimeout(tryJoin, 500); } /* re-join after a reload */
  renderHunters(); renderToolsChip();
}
