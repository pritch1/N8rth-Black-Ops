/* offers: HU, huUrl, huCall, huReady, huJoin, huPoll, huLoggedOut, huLoginChanged, altTick, altToken, RF, rfAlt, renderRangeFrom, rfSet, setShare, setRole, huSys, gatePath, huInvite, huAskInvite, huAnswerInvite, setWaypoint, huAdminLoad, huResolve, altReturn, renderHunters, huAnim, drawHunters, bindHunters */
/* hunters: HUNTERS tab (M12). One list on our relay for every pilot of the corporation; whoever is logged in is on it (0.17.76: no joining or leaving): hunters (cyno ships), trouble makers (looking for
   a fight) and fleet, located live from EVE. Nothing is shown without an EVE login the relay accepts. (0.17.75: private rooms and Demo mode are gone.)
   Sharing is ON by default (last chosen role, FLEET if none; 0.17.69: Hunter is given by an FC or Admin, never chosen) and stays on until the pilot
   switches it OFF (remembered on this browser). OFF tells the relay to delete the entry at once. Pilots who stop reporting are greyed ("not
   reporting"), never removed. Every hunter row shows gate jumps + true ly to the focused trouble maker and whether that trouble maker is in your
   jump range. The map draws a link line from each hunter to the trouble maker along the real gate path (brief Part 11). */
const HU = {
  cfg: { role: 'fleet', share: 'on', alertOn: true, alertN: 5, note: '' },
  st: 'idle', err: '', me: null, whoSees: null, roster: [], focus: 0, at: 0, skew: 0,
  admin: null, adminErr: '', force: false, alts: [], pollT: 0, repT: 0, shipT: 0, ship: 0, busy: false, near: new Set(), paths: new Map(), lines: [],
};
const HU_COL = { hunter: '#3ddc84', trouble: '#c084fc', fleet: '#9fb3c8' }; /* 0.17.69: the same colours as the role tags in Users and roles */
const HU_ROLE = { hunter: 'HUNTER', trouble: 'TROUBLE MAKER', fleet: 'FLEET' }; /* 0.17.5: FLEET = line pilot, seen only by FC/Admin */
const huRoleOk = (r) => (r === 'trouble' ? 'trouble' : 'fleet'); /* 0.17.69: what a pilot may choose */
const huIsHunter = () => !!(HU.me && HU.me.role === 'hunter'), huMyRole = () => (huIsHunter() ? 'hunter' : HU.cfg.role); /* the relay says who is a hunter */
const huUrl = () => (CONFIG.relayUrl || '').replace(/\/$/, '');
const HU_ROOM = 'n8rth'; /* only in the relay's addresses and in links; pilots never see it */
function saveHu() { store.set('nbo.hunters', JSON.stringify(HU.cfg)); }
function loadHu() {
  const o = readJson('nbo.hunters');
  if (o && typeof o === 'object') {
    const c = HU.cfg;
    c.role = huRoleOk(o.role);
    c.share = o.share === false || o.share === 'off' ? 'off' : o.share === 'hidden' ? 'hidden' : 'on'; c.alertOn = o.alertOn !== false;
    if (Number.isInteger(o.alertN) && o.alertN >= 1 && o.alertN <= 30) c.alertN = o.alertN;
    if (typeof o.note === 'string') c.note = o.note.slice(0, 80);
  }
  store.del('nbo.roomkey');
  loadAlts();
  if (o && o.joined === false) { HU.cfg.share = 'off'; for (const a of HU.alts) a.share = 'off'; saveHu(); saveAlts(); } /* 0.17.76: nobody joins or leaves any more. Who had left shares nothing, extra characters included, until they switch it ON. Saved without "joined", so only once */
}

/* ---------- relay calls ---------- */
async function huCall(path, body, method, alt, tokNow) {
  const tok = tokNow || (alt ? await altToken(alt, false) : await ensureToken(false)); /* v0.16.2: tokNow = a token kept from just before log out */
  const r = await fetch(huUrl() + '/r/' + HU_ROOM + '/' + path, {
    method: method || (body ? 'POST' : 'GET'), cache: 'no-store',
    headers: { Authorization: 'Bearer ' + tok, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let j = null; try { j = await r.json(); } catch (_) { /* empty */ }
  return { s: r.status, j };
}
function huStop() { clearTimeout(HU.pollT); clearTimeout(HU.repT); clearTimeout(HU.altT); clearTimeout(HU.shipT); HU.pollT = HU.repT = HU.shipT = 0; }
function huReady() { return !huWhyNot(); }
function huWhyNot() {
  if (LG.state !== 'in') return 'Log in with EVE first (button at the top right).';
  if (!huUrl()) return 'No relay address is set on this copy of the page.';
  return '';
}
async function huJoin() {
  huStop(); HU.err = '';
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
  if (HU.leaving || LG.state !== 'in' || !huReady()) return;
  try {
    let body = {};
    if (HU.cfg.share !== 'off') huOweSet(LG.id, false); else if (huOwes(LG.id)) await huLeave();
    if (HU.cfg.share !== 'off') body = { report: { role: HU.cfg.role, system: LG.loc.sys >= 0 ? DATA.systems[LG.loc.sys][0] : 0, ship: HU.ship || 0, note: HU.cfg.note || '', hidden: HU.cfg.share === 'hidden', blue: opBlue(), jump: LG.hasFat && TM.lastJump > 0 && HU.cfg.share !== 'hidden' ? Math.round(TM.lastJump) : undefined } }; /* 0.17.22: EVE's last jump time, for the fleet's landing times */ /* M17: blue-timer end (Jump fatigue permission only) */
    const { s, j } = await huCall('sync?role=' + HU.cfg.role + (HU.force && HU.me && HU.me.admin ? '&force=1' : ''), body);
    if (s === 404) { HU.st = 'denied'; HU.roster = []; HU.lines = []; HU.me = null; huStop(); renderHunters(); invalidateFx(); renderToolsChip(); HU.pollT = setTimeout(huPoll, 60000); return; } /* 0.17.77: tries again by itself */
    if (s === 403 && j && j.error === 'not_corp') { notCorp(); return; } /* 0.17.67 */
    if (s === 429) { HU.pollT = setTimeout(huPoll, 15000); return; }
    if (s !== 200 || !j || !j.ok) throw new Error('relay answered ' + s);
    const first = HU.st !== 'in';
    HU.st = 'in'; HU.err = ''; HU.me = j.me; HU.whoSees = j.whoSees; if ((HU.op && HU.op.at) !== (j.op && j.op.at)) { HU.op = j.op || null; invalidateFx(); } /* M17 */ HU.fleet = j.fleet || null; /* 0.17.3 */ HU.fk = j.fk || null; /* 0.17.9 */ HU.roster = Array.isArray(j.roster) ? j.roster : []; HU.at = Date.now(); HU.skew = Date.now() - (+j.now || Date.now());
    if (body.report) HU.reports = (HU.reports || 0) + 1;
    urShow(); lcSync(); soMine(LG.id, j.send);
    if (first) { altTick(); if (LG.hasShip) huShip(); }
    huAfterRoster();
  } catch (e) { HU.err = 'The relay could not be reached (' + (e && e.message || e) + '). Trying again.'; if (HU.st === 'joining') HU.st = 'error'; renderHunters(); renderToolsChip(); }
  if (!HU.leaving) HU.pollT = setTimeout(huPoll, huGap());
}
function huReport() { huPoll(); }
/* 0.17.80: OFF is a promise. If the server could not be told, the leave is owed: kept in this browser and sent again until the server takes it */
const huOwe = () => { const o = readJson('nbo.owe'); return Array.isArray(o) ? o : []; };
const huOwes = (id) => huOwe().includes(+id);
function huOweSet(id, on) { const o = huOwe().filter((x) => x !== +id); if (on) o.push(+id); if (o.length) store.set('nbo.owe', JSON.stringify(o.slice(-20))); else store.del('nbo.owe'); }
async function huLeave(a) { const id = a ? a.id : LG.id; let ok = false; huOweSet(id, true); try { const r = await huCall('leave', {}, 'POST', a || null); ok = r.s === 200 || (r.s === 403 && !!r.j && r.j.error === 'not_corp'); /* the server takes such a pilot off by itself */ } catch (_) { /* owed */ } if (ok) huOweSet(id, false); renderToolsChip(); return ok; }
/* v0.16.2: take every character on this browser out of the room and stop reporting. Waits for requests already on their way (so
   they cannot put a pilot back after the leave) and sends the leaves while the logins are still here.
   Returns true if the relay accepted every leave that was sent. */
async function huLeaveAll(mainTok, mainId) {
  HU.leaving = true; HU.again = false; huStop();
  try {
    if (HU.pollP) { try { await HU.pollP; } catch (_) { /* finished */ } }
    for (let t = 0; HU.alts.some((a) => a.busy) && t < 50; t++) await new Promise((r) => setTimeout(r, 100));
    huStop();
    const jobs = [];
    const go = (id, p) => jobs.push(p.then((r) => { if (r.s === 200) huOweSet(id, false); return r; }));
    if (HU.cfg.share !== 'off' || huOwes(mainId)) go(mainId, huCall('leave', {}, 'POST', null, mainTok));
    for (const a of HU.alts) if (a.share !== 'off' || huOwes(a.id)) go(a.id, huCall('leave', {}, 'POST', a));
    const res = await Promise.all(jobs.map((p) => p.then((r) => r.s === 200, () => false)));
    return res.every(Boolean);
  } finally { HU.leaving = false; HU.roster = []; HU.lines = []; HU.me = null; HU.whoSees = null; HU.op = null; HU.fleet = null; invalidateFx(); renderOps(); }
}
/* called by login.js after Log out (or an expired login). tok/rt: the main login from just before it was cleared */
async function huLoggedOut(tok, rt, cid, id) {
  for (const k of [...SO.mine.keys()]) soMine(k);
  if (HU.st !== 'in' && HU.st !== 'joining' && !HU.pollP && !huOwes(id)) { huStop(); return; } /* pollP: a try that is on its way could still put the pilot on the list */
  if (!tok && rt) { try { tok = (await tokenCall({ grant_type: 'refresh_token', refresh_token: rt, client_id: cid })).access_token; } catch (_) { tok = ''; } }
  const ok = await huLeaveAll(tok || 'none', id);
  HU.st = 'idle';
  if (!ok && !GATE.msg) flash('Logged out, but the relay could not be told: your last position shows as "not reporting" until everyone has been offline for a few minutes.');
  renderHunters(); renderToolsChip();
}
function huLoginChanged() { /* v0.16.2: back in after a log out: connect again (sharing as you left it) */
  if (LG.state === 'in') huAskInvite(); else $('invite').hidden = true;
  if (LG.state === 'in') altTick(); else renderRangeFrom(); /* 0.17.7 */
  if (LG.state === 'in' && HU.st !== 'in' && HU.st !== 'joining' && !HU.polling && !HU.leaving) huJoin();
} /* report now (after a switch or role change) */
async function altTick() { /* 0.17.7: extra characters are read with or without a room (location, ship, jump fatigue) */
  clearTimeout(HU.altT); HU.altT = 0;
  if (HU.leaving || LG.state !== 'in' || !HU.alts.length) return; /* v0.16.2: extra characters stop when you log out */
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
  const show = LG.state === 'in' && HU.alts.length > 0;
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
  HU.cfg.share = state; saveHu(); renderToolsChip();
  if (state === 'off') { HU.roster = HU.roster.filter((e) => !e.me); if (HU.pollP) { try { await HU.pollP; } catch (_) { /* done */ } } /* v0.16.2: a report on its way must not land after the leave */ const ok = await huLeave(); if (HU.cfg.share === 'off') flash(ok ? 'Sharing OFF: you were taken off the map at once.' : 'Sharing OFF, but the server could not be told yet. This page keeps trying; leave it open until your portrait turns red.'); }
  else { huReport(); flash(state === 'hidden' ? 'HIDDEN: your location is still sent, but nobody sees it. Admins can switch on "see hidden pilots".' : 'Sharing ON as ' + HU_ROLE[huMyRole()] + '.'); }
  renderHunters(); renderToolsChip(); huPoll();
}
const nextShare = (s) => (s === 'on' ? 'off' : 'on');
async function setRole(role) {
  if (HU.me && HU.me.admin) { /* Hunter is kept on the server's list; an Admin may put themselves on it and take themselves off */
    if ((role === 'hunter') !== huIsHunter() && !(await urCall({ op: role === 'hunter' ? 'grantHunter' : 'revokeHunter', id: HU.me.id, name: HU.me.name }))) { flash(UR.err || 'That did not work. Try again.'); return; }
    if (role === 'hunter') { huPoll(); return; }
  } else if (huIsHunter()) { flash('You are a hunter: an FC or Admin gave you that role, and only they can take it away.'); return; }
  HU.cfg.role = huRoleOk(role); saveHu(); huReport(); huPoll(); shPingNow(); renderHunters(); }

/* ---------- distances, gate paths, focus ---------- */
const huSys = (e) => (e && e.sys ? idById.get(+e.sys) : undefined);
function gatePath(a, b) {
  const k = a + ':' + b; if (HU.paths.has(k)) return HU.paths.get(k);
  if (!ADJ.s) buildAdj();
  const prev = new Int32Array(N).fill(-2), q = new Int32Array(N); let h = 0, t = 0; prev[a] = -1; q[t++] = a;
  while (h < t) { const u = q[h++]; if (u === b) break; for (let e = ADJ.s[u]; e < ADJ.s[u + 1]; e++) { const v = ADJ.l[e]; if (prev[v] === -2) { prev[v] = u; q[t++] = v; } } }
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
/* ---------- 0.17.5: links that open the page with a role ---------- */
const huInvite = (role) => location.origin + location.pathname + '#join=' + HU_ROOM + '&role=' + role;
async function huCopyInvite(role) {
  const u = huInvite(role);
  try { await navigator.clipboard.writeText(u); flash(HU_ROLE[role] + ' link copied. A pilot who opens it logs in and is asked to share with that role.'); }
  catch (_) { window.prompt('Copy this ' + HU_ROLE[role] + ' link:', u); }
}
function huTakeInvite() { /* a link opened: keep it, ask once the pilot is logged in (0.17.74, S4: nothing is joined or shared by opening a link) */
  const h = new URLSearchParams(location.hash.replace(/^#/, '')), room = (h.get('join') || '').trim().toLowerCase();
  if (!room) return false;
  try { history.replaceState(null, '', location.pathname + location.search); } catch (_) { /* not fatal */ }
  if (room !== HU_ROOM) { flash('That link is for a private room, and those are gone. Log in: every pilot of the corporation is in HUNTERS.'); return false; }
  const v = { role: huRoleOk(h.get('role')), at: Date.now() }; store.set('nbo.invite', JSON.stringify(v)); /* EVE's login page comes in between */
  if (LG.state !== 'in') flash('Link to share as ' + HU_ROLE[v.role] + ': log in with EVE, then you are asked.');
  huAskInvite();
  return true;
}
function huInviteNow() { let v = null; try { v = JSON.parse(store.get('nbo.invite') || 'null'); } catch (_) { v = null; } if (v && !(Date.now() - v.at < 3600000)) { store.del('nbo.invite'); v = null; } return v; } /* an hour at most */
function huAskInvite() { /* the question, on top of the map */
  const v = huInviteNow(); if (!v || LG.state !== 'in' || GATE.st !== 'open') return;
  if (HU.cfg.role === v.role && HU.cfg.share === 'on') { store.del('nbo.invite'); return; } /* nothing would change */
  $('inviteTx').textContent = (HU.cfg.share === 'on' ? 'You share as ' + HU_ROLE[huMyRole()] + ' now. ' : 'You are ' + SHARE_TXT[HU.cfg.share] + ' now. ') + '"Not now" changes nothing. If you share: FCs and Admins see your system, ship and jump timer' + (v.role === 'trouble' ? ', and so do hunters once an FC approves you' : '') + '.';
  $('inviteT').textContent = 'Share as ' + HU_ROLE[v.role] + '?'; $('invite').hidden = false; $('inviteNo').focus();
}
function huAnswerInvite(yes) {
  const v = huInviteNow(); store.del('nbo.invite'); $('invite').hidden = true;
  if (!v || !yes) return;
  HU.cfg.role = huRoleOk(v.role); HU.cfg.share = 'on'; saveHu();
  flash('Sharing ON as ' + HU_ROLE[HU.cfg.role] + '.'); if (HU.st === 'in') huPoll(); else huJoin(); shPingNow();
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

/* ---------- admin ---------- */
async function huAdminLoad() {
  if (!HU.me || !HU.me.admin) return;
  try { const { s, j } = await huCall('admin'); if (s === 200 && j && j.ok) { HU.admin = j; HU.adminErr = ''; } else HU.adminErr = 'Admin data not available (' + s + ').'; }
  catch (_) { HU.adminErr = 'The relay could not be reached.'; }
  renderHunters(true);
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
    if (!a) { if (HU.alts.length >= ALT_MAX) { setStatus('warn', 'Up to ' + ALT_MAX + ' extra characters per browser.', 'Remove one in Settings first.', 'login'); return; } a = { id: who.id, name: who.name, share: 'on', role: 'fleet', sys: -1, err: '' }; HU.alts.push(a); }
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
    if (SH.loaded && shUrl() && Date.now() - (a.pingAt || 0) > 300000) { a.pingAt = Date.now(); shCheckIn(tok, a.role).catch(() => { a.pingAt = 0; }); } /* 0.17.69: so an FC finds this character in Users and roles */
    if (a.share === 'off' && huOwes(a.id) && HU.st === 'in' && huReady()) await huLeave(a);
    if (a.share !== 'off' && HU.st === 'in' && huReady()) { /* reported to the room only while you are in one */
      const { s, j: aj } = await huCall('report', { role: a.role, system: a.sys >= 0 ? DATA.systems[a.sys][0] : 0, ship: a.ship || 0, hidden: a.share === 'hidden', blue: a.blueEnd === undefined ? undefined : a.blueEnd ? Math.round(a.blueEnd - (HU.skew || 0)) : 0, jump: a.lastJump > 0 && a.share !== 'hidden' ? a.lastJump : undefined }, 'POST', a);
      a.hunter = s === 200 && !!aj && aj.role === 'hunter'; /* 0.17.69 */ if (s === 200) soMine(a.id, aj && aj.send);
      if (s === 404 || s === 403) a.err = aj && aj.error === 'not_corp' ? 'not in The Northerners, so not shared to the room' : 'the relay did not let this character in';
    }
  } catch (e) { a.err = e && e.kind === 'expired' || (e && e.code === 'invalid_grant') ? 'login expired: remove and add again' : 'could not reach EVE or the relay'; }
  a.busy = false;
}
async function setAltShare(a, state) {
  a.share = SHARE_TXT[state] ? state : 'on'; saveAlts();
  if (a.share === 'off') { if (HU.st === 'in') await huLeave(a); else huOweSet(a.id, true); /* told once connected */ } else { huOweSet(a.id, false); altReport(a); }
  renderHunters(); renderToolsChip();
}
function setAltRole(a, role) { a.role = huRoleOk(role); a.pingAt = 0; saveAlts(); altReport(a); renderHunters(); }
async function removeAlt(a) {
  if (HU.st === 'in') { try { await huCall('leave', {}, 'POST', a); } catch (_) { /* fine */ } }
  huOweSet(a.id, false); HU.alts = HU.alts.filter((x) => x !== a); soMine(a.id); saveAlts(); renderHunters(); renderToolsChip(); revokeLogin(a.rt, a.cid); flash(a.name + ' removed from this browser.');
}
function altSection(box) {
  box.textContent = '';
  if (LG.state !== 'in') { box.append(huMk('div', 'sub', 'Log in with EVE first.')); return; }
  box.append(huMk('div', 'sub', (1 + HU.alts.length) + ' on this browser: ' + LG.name + ' (main login)' + (HU.alts.length ? ' and:' : '.')));
  for (const a of HU.alts) {
    const row = huMk('div', 'hur alt' + (a.share === 'off' ? ' stale' : ''));
    const sc = a.scopes || null, miss = sc ? [[SCOPE_SHIP, 'ship'], [SCOPE_FAT, 'fatigue']].filter(([x]) => !sc.includes(x)).map(([, n]) => n) : [];
    const bl = a.blueEnd === undefined ? '' : a.blueEnd > Date.now() ? ' · blue ' + fmtDur((a.blueEnd - Date.now()) / 60000) : ' · blue clear';
    const nm = huMk('span', 'grow'); nm.append(huMk('b', '', a.name), document.createTextNode(' · ' + (a.sys >= 0 ? sName[a.sys] : 'location unknown') + (a.ship ? ' · ' + kbName(a.ship, 'ship') : '') + bl + (miss.length ? ' · no ' + miss.join('/') + ' permission: remove and add again' : '') + (a.err ? ' · ' + a.err : '')));
    const sh = huMk('div', 'seg'); for (const v of ['on', 'hidden', 'off']) { const b = huBtn(SHARE_TXT[v], () => setAltShare(a, v)); b.dataset.altShare = a.id + ':' + v; b.setAttribute('aria-pressed', String(a.share === v)); sh.append(b); }
    const rl = huMk('div', 'seg'); if (a.hunter) rl.append(huMk('span', 'urtag hunter', 'Hunter')); else for (const [v, l] of [['fleet', 'Fleet'], ['trouble', 'Trouble']]) { const b = huBtn(l, () => setAltRole(a, v)); b.title = HU_ROLE[v]; b.dataset.altRole = a.id + ':' + v; b.setAttribute('aria-pressed', String(a.role === v)); rl.append(b); }
    row.append(nm, sh, rl, huBtn('✕', () => removeAlt(a)));
    box.append(row);
  }
  for (const id of [LG.id, ...HU.alts.map((a) => a.id)]) { const r = soCharRow(id); if (r) box.append(r); }
  if (LC.on) lcChars(box);
  const add = huBtn('+ Add character', () => { if (!LC.on) { startLogin('alt'); return; } LC.choose = !LC.choose; renderHunters(); }); add.id = 'huAddAlt'; if (LC.on) add.setAttribute('aria-expanded', String(LC.choose)); box.append(add); if (LC.on) lcChooser(box);
  box.append(huMk('div', 'sub', 'Each character logs in at EVE once; the login stays in this browser. For another EVE account, log out on EVE\'s page first.'));
}

/* ---------- panel ---------- */
function huMk(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
function huBtn(label, fn, cls) { const b = huMk('button', 'btn sm' + (cls ? ' ' + cls : ''), label); b.type = 'button'; b.addEventListener('click', fn); return b; }
function renderToolsChip() { /* 0.17.80: your portrait at the top right shows it: green ring and tick = shared, amber and half = hidden, red and cross = off, grey and "?" = the server cannot be reached, so nobody can say. Its menu has the switch */
  const b = $('acctBtn'), m = $('acctShare'), active = HU.st === 'in', sh = active ? HU.cfg.share : '', owed = sh === 'off' && huOwes(LG.id), lost = active && (!!HU.err || owed);
  for (const k of ['on', 'hidden', 'off']) b.classList.toggle('sh-' + k, sh === k && !lost);
  b.classList.toggle('sh-lost', lost);
  m.hidden = !active; m.textContent = lost ? '?' : sh === 'on' ? '✓' : sh === 'hidden' ? '◐' : '✕';
  $('shareRow').hidden = !active;
  for (const x of document.querySelectorAll('[data-share]')) x.setAttribute('aria-pressed', String(x.dataset.share === sh));
  const alts = HU.alts.filter((a) => a.share !== 'off' || huOwes(a.id)).map((a) => a.name + (a.share === 'off' ? ' (switching off)' : a.share === 'hidden' ? ' (hidden)' : ''));
  $('shareTxt').textContent = (owed ? 'Off, but the server has not been told yet. This page keeps trying.' : lost ? 'No connection to the server. Until it is back, others may still see your last place.' : sh === 'on' ? 'Shared as ' + HU_ROLE[huMyRole()] + '.' : sh === 'hidden' ? 'Sent to the server, shown to nobody.' : alts.length ? 'Off for ' + LG.name + '.' : 'Nothing is sent.')
    + (alts.length ? ' Your other characters still share: ' + alts.join(', ') + ' (see My characters).' : '');
  if (LG.state === 'in') { const t = 'Your EVE login: ' + LG.name + (active ? '. Sharing ' + (lost ? 'unknown, no connection' : SHARE_TXT[sh]) : ''); b.setAttribute('aria-label', t); b.title = t; }
}
function huBoxes() {
  const body = $('huBody'); if (!body) return null;
  if (!HU.dom) { HU.dom = { main: huMk('div', 'hub'), fixed: huMk('div', 'hub') }; body.append(HU.dom.main, HU.dom.fixed); }
  return HU.dom;
}
/* full = also rebuild the alert settings and the admin panel (not on every roster poll, so typing there is never interrupted) */
function renderHunters(full) {
  const D = huBoxes(); if (!D) return; soTabs();
  const ab = $('acctAlts'); if (ab) altSection(ab); /* 0.17.69: extra characters live in Settings */
  const box = D.main;
  box.textContent = '';
  const inRoom = HU.st === 'in';
  if (full !== false || !inRoom || !D.fixed.firstChild) renderHuFixed(inRoom);
  const st = (cls, text) => { const d = huMk('div', cls, text); box.append(d); return d; };
  /* switch + role (always first, big and clear) */
  const top = huMk('div', 'hutop');
  const sh = HU.cfg.share;
  const sw = huMk('button', 'husw' + (sh === 'on' ? ' on' : sh === 'hidden' ? ' hid' : ''), 'Share my location: ' + SHARE_TXT[sh]); sw.type = 'button'; sw.id = 'huShare';
  sw.setAttribute('aria-pressed', String(sh === 'on')); sw.addEventListener('click', () => setShare(nextShare(sh)));
  const hb = huBtn(sh === 'hidden' ? 'Stop hiding' : 'Hide me (keep reporting)', () => setShare(sh === 'hidden' ? 'on' : 'hidden')); hb.id = 'huHide';
  top.append(sw, hb);
  const adm = !!(HU.me && HU.me.admin); /* 0.17.76: an Admin has every role and picks the one to show as */
  if (huIsHunter() && !adm) top.append(huMk('div', 'tgs', 'You are a HUNTER (given by an FC or Admin). ' + (HU.me.approved ? 'FCs, Admins, approved trouble makers and approved hunters see you.' : 'FCs, Admins and approved trouble makers see you.')));
  else { const rs = huMk('div', 'seg'); for (const [r, l] of [['fleet', 'FLEET'], ['trouble', 'TROUBLE MAKER'], ...(adm ? [['hunter', 'HUNTER']] : [])]) { const b = huBtn(l, () => setRole(r)); b.dataset.role = r; b.setAttribute('aria-pressed', String((adm ? huMyRole() : HU.cfg.role) === r)); rs.append(b); } top.append(rs); }
  box.append(top);
  if (LG.state !== 'in') { st('tgs', 'HUNTERS is private. Log in with EVE first.'); return; }
  if (HU.st === 'joining') { st('tgs', 'Connecting…'); return; }
  if (HU.st !== 'in') { /* left on this browser, or the relay said no */
    st(HU.st === 'denied' || HU.st === 'error' ? 'tgs warn' : 'tgs', HU.st === 'denied' ? 'The server did not let you in. Trying again every minute.' : HU.err || 'Not connected.');
    const jb = huBtn('Try again', () => huJoin(), 'pri'); jb.id = 'huJoin'; box.append(jb); return;
  }
  if (HU.err) st('sub warnl', HU.err);
  /* who can see me */
  const w = HU.whoSees;
  if (w) st('huwho', sh === 'off' ? 'You are not sharing: nothing is sent and nobody can see you.' : sh === 'hidden' ? 'HIDDEN: your location is still sent, but nobody sees you on the map. Admins can switch on "see hidden pilots" (written to the audit trail).' : 'Who can see me now: ' + w.count + ' pilot' + (w.count === 1 ? '' : 's') + (w.kinds.length ? ' (' + w.kinds.join(', ') + ')' : '') + '. FCs and Admins see everyone.');
  if (HU.me) st('sub', 'You: ' + HU.me.name + (HU.me.admin ? ' · Admin' : HU.me.fc ? ' · FC' : ''));
  const lead = !!(HU.me && (HU.me.fc || HU.me.admin));
  if (lead) { /* 0.17.5 */
    const iv = huMk('div', 'row'); iv.id = 'huInvite';
    { const b = huBtn('Copy trouble maker link', () => huCopyInvite('trouble')); b.dataset.invite = 'trouble'; iv.append(b); } /* 0.17.81: no fleet link: everyone shares as FLEET from the login on, and the EVE fleet is read from the boss */
    box.append(iv, huMk('div', 'sub', 'For a pilot of ours who is not in your EVE fleet: after the login it asks to share as TROUBLE MAKER.'));
  }
  if (huMyRole() === 'fleet' && !lead && sh !== 'off') st('sub', 'You share as FLEET: only the FC and Admin see you (and Fleet up records your ship).');
  /* 0.17.5: FLEET pilots (the relay sends them to FC/Admin only) */
  { const ref = huFleetRef(huFocus()), fh = ref >= 0 ? gateHops(ref) : null; /* measured at every render: your own location may arrive after the roster */
    for (const e of HU.roster) { if (e.role !== 'fleet') continue; const s = huSys(e); e.fj = fh && s !== undefined ? fh[s] : undefined; e.fly = ref >= 0 && s !== undefined ? tdist(s, ref) : undefined; } }
  const fl = HU.roster.filter((e) => e.role === 'fleet').sort((a, b) => ((a.fj ?? -1) < 0 ? 1e9 : a.fj) - ((b.fj ?? -1) < 0 ? 1e9 : b.fj) || a.name.localeCompare(b.name));
  if (fl.length || lead) {
    const ref = huFleetRef(huFocus());
    box.append(huMk('h3', 'sh', 'Fleet (' + fl.length + ')' + (ref >= 0 ? ' → ' + sName[ref] : '')));
    if (!fl.length) st('soon', 'Nobody is sharing as FLEET. Pilots share by themselves once they log in here. Or have the in-game fleet boss open this page and press Fleet up (BLOPS, Fleet): then every fleet member shows from EVE.');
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
  if (!tms.length) st('soon', lead ? 'Nobody is sharing as trouble maker.' : huIsHunter() ? 'No approved trouble maker is sharing.' : 'Only FCs, Admins and hunters see trouble makers.');
  for (const e of tms) {
    const s = huSys(e), row = huMk('div', 'hur' + (e.stale ? ' stale' : '') + (f && e.id === f.id ? ' foc' : ''));
    const b = huMk('button', 'hun'); b.type = 'button'; b.dataset.focus = e.id;
    b.append(huMk('b', '', e.name + (e.me ? ' (you)' : '')), huMk('span', '', s !== undefined ? sName[s] + (RG.origin >= 0 ? (RG.inR[s] ? ' · IN your jump range' : sHigh[s] ? ' · high-sec' : ' · out of your range') : '') : 'location unknown'), huMk('span', 'st', e.stale ? 'not reporting' : 'live'));
    row.append(b);
    if (s !== undefined) { const rb = huBtn('Route', () => huRouteTo(s), 'pri'); rb.dataset.route = e.id; row.append(rb, huBtn('Show', () => focusSystem(s))); if (LG.hasWp) row.append(huBtn('Waypoint', () => setWaypoint(s))); }
    box.append(row);
  }
  /* hunters, linked to the focused trouble maker */
  const hs = HU.roster.filter((e) => e.role === 'hunter').sort((a, b) => (a.jumps ?? 1e9) - (b.jumps ?? 1e9));
  box.append(huMk('h3', 'sh', 'Hunters (' + hs.length + ')' + (f ? ' → ' + f.name : '')));
  if (!hs.length) st('soon', lead ? 'Nobody is sharing as hunter.' : HU.me && HU.me.view && HU.me.view.hunters ? 'No ' + (huIsHunter() ? 'other approved ' : '') + 'hunter is sharing.' : 'Hunters are protected: only FCs, Admins and pilots they approved see them.');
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
  if (HU.me && HU.me.admin) huAdminPanel(box);
}
function huAdminPanel(box) {
  const d = huMk('details', 'fbox'); d.id = 'huAdmin'; d.open = !!HU.adminOpen; d.addEventListener('toggle', () => { if (HU.adminOpen === d.open) return; HU.adminOpen = d.open; if (d.open) huAdminLoad(); else renderHuFixed(true); });
  d.append(huMk('summary', '', 'Admin'));
  const fb = huMk('div', 'fb'); d.append(fb); box.append(d);
  if (!d.open) return;
  const A = HU.admin;
  if (!A) { fb.append(huMk('div', 'sub', HU.adminErr || 'Loading…')); return; }
  const fo = huMk('label', 'chk sm'), foc = huMk('input'); foc.type = 'checkbox'; foc.checked = HU.force; foc.id = 'huForce'; foc.addEventListener('change', () => { HU.force = foc.checked; huPoll(); });
  fo.append(foc, document.createTextNode(' See hidden pilots (Admin override, this browser only; written to the audit trail)')); fb.append(fo);
  fb.append(huMk('div', 'sub', 'Give roles in Settings › Users and roles.'));
  fb.append(huMk('h3', 'sh', 'Audit trail (no locations)'));
  for (const a of A.audit.slice(0, 12)) fb.append(huMk('div', 'sub', new Date(a.at).toISOString().slice(5, 16).replace('T', ' ') + ' ' + a.byName + ': ' + a.what));
}

/* ---------- map: animated link lines hunter -> trouble maker along the gate path, ripple at the trouble maker ---------- */
/* v0.12.1: calm map. No moving dots, dashes or ripples: a still line along the gate path, and each pilot shown with a small
   EVE portrait (like your own), ringed green (hunter) or purple (trouble maker), faded when not reporting. Your own pilot already has its pin. */
const huAnim = () => false;
const huPinEls = new Map(), huMoreEls = new Map();
function huPin(e) {
  let p = huPinEls.get(e.id);
  if (!p) {
    p = document.createElement('div'); p.className = 'hpin';
    if (e.id > 0) { const im = document.createElement('img'); im.alt = ''; im.decoding = 'async'; im.referrerPolicy = 'no-referrer'; im.src = portraitUrl(e.id, 32); im.srcset = portraitUrl(e.id, 64) + ' 2x'; im.addEventListener('error', () => { im.remove(); p.textContent = e.name.slice(0, 1).toUpperCase(); }); p.append(im); }
    else p.textContent = e.name.slice(0, 1).toUpperCase();
    $('huPins').append(p); huPinEls.set(e.id, p);
  }
  return p;
}
function drawHunters() {
  const box = $('huPins'), on = LY.hunters && (HU.st === 'in');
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
  if (f) { const s = huSys(f); ring(toScreenX(curX[s]), toScreenY(curY[s]), r + 8, f.stale ? 'rgba(150,160,170,0.7)' : HU_COL.trouble, 2.2); } /* the focused trouble maker: a still ring */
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
  $('inviteYes').addEventListener('click', () => huAnswerInvite(true)); $('inviteNo').addEventListener('click', () => huAnswerInvite(false));
  for (const x of document.querySelectorAll('[data-share]')) x.addEventListener('click', () => setShare(x.dataset.share));
  $('tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab="hunters"]'); if (b && HU.st !== 'in' && HU.st !== 'joining' && !HU.pollT && !HU.polling) huJoin(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && HU.st === 'in') { huPoll(); altTick(); } });
  { let n = 0; const tryJoin = () => { if (HU.st === 'in' || HU.st === 'joining' || HU.polling) return; if (LG.state === 'in') huJoin(); else if (++n < 15) setTimeout(tryJoin, 2000); }; setTimeout(tryJoin, 500); } /* connect as soon as the login is there */
  renderHunters(); renderToolsChip();
}
