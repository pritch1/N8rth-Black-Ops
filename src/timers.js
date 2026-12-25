/* offers: TM, fatigueAfter, redFrom, fmtDur, blueMin, redMin, fleetText, setEnds, tmRender, tmTick, fatigueRead, onJumpDetected, bindTimers */
/* timers: jump fatigue (blue) and activation timer (orange in EVE; "red" in this code), M8. A floating, movable window.
   After a jump (brief Part 10):  L = ly x (1 - hull bonus)   hull: Black Ops 75%, Jump Freighter/Freighter 90%, others 0
     blue_after = min(300, max(10 x (1 + L), blue_before x (1 + L)))  minutes
     red_after  = min(30,  max(1 + L, blue_before / 10))             minutes
   Blue can be read from EVE (scope esi-characters.read_fatigue.v1, opt-in tick box in the login box).
   EVE does NOT report the red timer. 0.17.81: it is worked out from the blue one (redFrom below), or set by hand. */
const TM = { blueEnd: 0, redEnd: 0, blueTot: 0, redTot: 0, src: '', srcAt: 0, lastJump: 0, redFor: 0, redMost: false, eveEnd: 0, eveAt: 0, eveJump: 0, handAt: 0, hops: 0, hopAt: 0, alertOn: true, sound: true, notify: false, pos: null, open: false, armed: false,
  skew: 0, alerts: 0, delay: 5000, err: '', fatAt: 0, fatBusy: false, fatStop: 0, fatTimers: [] };
const tmEl = {};
const nowT = () => Date.now() + TM.skew;
const MIN = 60000, BLUE_WARN = 10 * MIN;

function fatigueAfter(beforeMin, ly, hull) {
  const L = ly * (1 - hull);
  return { blue: Math.min(300, Math.max(10 * (1 + L), beforeMin * (1 + L))), red: Math.min(30, Math.max(1 + L, beforeMin / 10)) };
}
/* red after a jump, from what EVE says about blue: `after` = blue in the minute of the jump, `before` = blue just before it (undefined when this page did not know).
   1 + L = after / before when there were 10 minutes or more, else after / 10. Without `before`, after / 10 is the most it can be. */
function redFrom(after, before, longest = 11) { /* -> { red, most }: most = it can be less, not more. `longest` = 1 + L of the longest jump of the ship */
  if (!(after > 0)) return { red: 0, most: false };
  if (before === undefined) return { red: Math.min(30, after / 10), most: true };
  if (after > 299.9 && before > 0 && 300 / before < longest) return { red: Math.min(30, Math.max(longest, before / 10)), most: true }; /* blue stops at 5 hours, so it no longer tells how far the jump was */
  return { red: Math.min(30, Math.max(before >= 10 ? after / before : after / 10, before / 10)), most: false };
}
function fmtDur(min) { /* minutes in; m:ss under an hour, 2h 30m above */
  const s = Math.max(0, Math.ceil(min * 60 - 1e-6));
  if (s >= 3600) { const m = Math.ceil(s / 60); return Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm'; }
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
const blueMin = () => Math.max(0, TM.blueEnd - nowT()) / MIN;
const redMin = () => Math.max(0, TM.redEnd - nowT()) / MIN;
/* the clock EVE shows on its own timers: 00:06:27 */
const fmtEve = (ms) => { const s = Math.ceil(ms / 1000 - 1e-6), z = (n) => String(n).padStart(2, '0'); return z(Math.floor(s / 3600)) + ':' + z(Math.floor(s / 60) % 60) + ':' + z(s % 60); };
/* what EVE says when you hover its timer: how long the activation timer would be if you jumped now, from the shortest jump to the longest your ship can make */
function nextJump() { const b = blueMin() / 10, cap = (m) => Math.min(30, Math.max(m, b)); return [cap(1), cap(1 + RG.range * (1 - plHull()))]; }
const tShow = (m) => (m > 0 ? fmtDur(m) : 'clear');
function fleetText() {
  const b = blueMin(), r = redMin();
  let t = 'Jump fatigue ' + tShow(b) + ', reactivation ' + tShow(r) + '.';
  if (LG.state === 'in' && LG.loc.sys >= 0) t += ' In ' + sName[LG.loc.sys] + '.';
  if (b > 10) t += ' Fatigue under 10 min in ' + fmtDur(b - 10) + '.';
  return t;
}

/* ---------- state ---------- */
function saveTimers() {
  store.set('nbo.timers', JSON.stringify({ blueEnd: TM.blueEnd, redEnd: TM.redEnd, blueTot: TM.blueTot, redTot: TM.redTot, src: TM.src, srcAt: TM.srcAt, lastJump: TM.lastJump, redFor: TM.redFor, redMost: TM.redMost, eveEnd: TM.eveEnd, eveAt: TM.eveAt, eveJump: TM.eveJump, handAt: TM.handAt, hops: TM.hops, hopAt: TM.hopAt,
    alertOn: TM.alertOn, sound: TM.sound, notify: TM.notify, pos: TM.pos }));
}
function setEnds(blueMinutes, redMinutes, src) {
  const n = nowT();
  TM.blueEnd = blueMinutes > 0 ? n + blueMinutes * MIN : 0; TM.redEnd = redMinutes > 0 ? n + redMinutes * MIN : 0;
  TM.blueTot = blueMinutes > 0 ? blueMinutes * MIN : 0; TM.redTot = redMinutes > 0 ? redMinutes * MIN : 0;
  TM.src = src; TM.srcAt = n; TM.armed = blueMinutes >= 10; /* a timer that starts under 10 minutes is not a crossing */
  saveTimers(); tmRender();
  if (TG.t >= 0 && PL.res) replan(); /* M10: the route timing starts from these timers */
}

/* ---------- window ---------- */
function clampPos(p) {
  const par = tmEl.win.offsetParent, pw = par ? par.clientWidth : innerWidth, ph = par ? par.clientHeight : innerHeight;
  const w = tmEl.win.offsetWidth || 300, h = tmEl.win.offsetHeight || 200;
  return { x: clamp(p.x, 4, Math.max(4, pw - w - 4)), y: clamp(p.y, 4, Math.max(4, ph - h - 4)) };
}
function placeTimers() {
  const par = tmEl.win.offsetParent, pw = par ? par.clientWidth : innerWidth;
  const p = clampPos(TM.pos || { x: pw - 540, y: 64 });
  tmEl.win.style.left = Math.round(p.x) + 'px'; tmEl.win.style.top = Math.round(p.y) + 'px';
}
function openTimers(pop) {
  TM.open = true; tmEl.win.hidden = false; placeTimers(); tmRender();
  if (pop) { tmEl.win.classList.remove('pop'); void tmEl.win.offsetWidth; tmEl.win.classList.add('pop'); }
}
function closeTimers() { TM.open = false; tmEl.win.hidden = true; }
function setGauge(box, txt, ring, left, tot) { /* the ring empties clockwise from the top, with a hand at its edge, as on EVE's own timers */
  const gone = tot > 0 && left > 0 ? 1 - clamp(left / tot, 0, 1) : 1;
  txt.textContent = left > 0 ? fmtEve(left) : 'clear'; box.classList.toggle('off', !(left > 0));
  ring.querySelector('.trn').setAttribute('transform', 'rotate(' + (gone * 360).toFixed(2) + ' 24 24)');
  ring.querySelector('.arc').setAttribute('stroke-dasharray', ((1 - gone) * 100).toFixed(2) + ' 100');
}
function srcLine() {
  if (TM.err) return TM.err;
  if (LG.state === 'in' && !LG.hasFat && !TM.src) return 'EVE\'s timer is not read: no Jump fatigue permission. Log out and in again.';
  return TM.src ? TM.src + (TM.srcAt ? ' ' + new Date(TM.srcAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '') : 'Not set yet';
}
function tmRender() {
  const b = blueMin(), r = redMin();
  tmEl.sum.textContent = b > 0 || r > 0 ? 'Fatigue ' + tShow(b) + ' · reactivation ' + tShow(r) : 'No timers running.';
  if (!TM.open) return;
  setGauge($('gBlue'), tmEl.tBlue, $('gBlueR'), b * MIN, TM.blueTot); setGauge($('gRed'), tmEl.tRed, $('gRedR'), r * MIN, TM.redTot);
  $('gBlue').classList.toggle('low', b > 0 && b < 10); $('gRed').classList.toggle('low', r > 0 && r <= 0.5); /* the last 30 seconds: get ready */
  { const [a, z] = nextJump(); $('twNext').textContent = 'Jump now: reactivation ' + (z - a < 0.01 ? fmtDur(a) : fmtDur(a) + ' to ' + fmtDur(z)) + ' (' + SHIPS[RG.ship].name + ').'; }
  $('gRedE').textContent = r > 0 && TM.redFor && TM.redFor === TM.eveJump && !(TM.handAt > TM.eveJump) ? (TM.redMost ? 'at most' : 'estimate') : '';
  tmEl.notify.hidden = !window.Notification || Notification.permission === 'granted';
  tmEl.src.textContent = srcLine();
  renderTwStack(); /* 0.17.7 */
  tmEl.read.hidden = !(LG.state === 'in' && LG.hasFat);
  if (document.activeElement !== tmEl.fleet) tmEl.fleet.value = fleetText();
}
/* 0.17.7: stacked blue timers: your characters on this browser, and (FC/Admin in a room) the fleet from the room's ready data */
function renderTwStack() {
  const box = $('twStack'); if (!box) return;
  box.textContent = '';
  const row = (name, txt, cls) => { const r = el('div', 'opr' + (cls ? ' ' + cls : '')); r.append(el('b', '', name), el('span', '', txt)); box.append(r); };
  const left = (ms) => (ms > 0 ? fmtDur(ms / MIN) : 'clear');
  const alts = LG.state === 'in' ? HU.alts : [];
  if (alts.length) {
    box.append(el('div', 'kbh', 'My characters (blue)'));
    row(LG.name + ' (main)', LG.hasFat ? left(TM.blueEnd - nowT()) : 'no Jump fatigue permission', blueMin() > 0 ? '' : 'ok');
    for (const a of alts) {
      const sc = a.scopes || null;
      if (sc && !sc.includes(SCOPE_FAT)) row(a.name, 'no fatigue permission: remove and add again');
      else if (a.blueEnd === undefined) row(a.name, 'reading from EVE…');
      else row(a.name, left(a.blueEnd - Date.now()), a.blueEnd > Date.now() ? '' : 'ok');
    }
  }
  const lead = HU.st === 'in' && HU.me && (HU.me.fc || HU.me.admin);
  if (!lead) return;
  const R = opReadyList(), now = opNow();
  box.append(el('div', 'kbh', 'Fleet · ' + (R.fleetAt === null ? 'no timers shared' : R.ready ? (R.unknown ? R.known + ' of ' + R.list.length + ' ready' : 'READY') : 'ready at ' + new Date(R.fleetAt + (HU.skew || 0)).toISOString().slice(11, 16) + ' EVE')));
  for (const x of R.list) {
    if (x.e.blue === null || x.e.blue === undefined) { row(x.e.name, 'not shared'); continue; }
    const ms = +x.e.blue - now;
    row(x.e.name + (x.e.me ? ' (you)' : ''), left(ms) + (x.ready ? ' · ready' : ''), x.ready ? 'ok' : '');
  }
}
function tmTick() {
  const b = blueMin();
  if (b >= 10) TM.armed = true;
  else if (TM.armed && TM.blueEnd) { TM.armed = false; if (TM.alertOn) fireAlert(b); }
  if (LG.state === 'in' && LG.hasFat && !TM.fatBusy && nowT() - TM.fatAt > 300000 && nowT() > TM.fatStop) fatigueRead('poll');
  tmRender();
}
function fireAlert(left) {
  const msg = 'Jump fatigue is under 10 minutes' + (left > 0 ? ': ' + fmtDur(left) + ' left.' : '.');
  flash(msg); if ($('win-br').hidden) openTimers(true); TM.alerts++; /* 0.17.21: not on top of an open Battle Report */
  if (TM.sound) {
    try { const A = window.AudioContext || window.webkitAudioContext, a = new A(), o = a.createOscillator(), g = a.createGain(); o.frequency.value = 880; g.gain.value = 0.12; o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + 0.35); }
    catch (_) { /* no sound available */ }
  }
  if (TM.notify) { try { if (window.Notification && Notification.permission === 'granted') new Notification('NØRTH-BLACK-OPS', { body: msg }); } catch (_) { /* not available */ } }
}

/* ---------- reading blue from EVE ---------- */
async function fatigueRead(why) { /* why: poll | manual | jump */
  if (LG.state !== 'in' || !LG.hasFat || TM.fatBusy) return;
  TM.fatBusy = true; TM.fatAt = nowT();
  const gen = LG.gen;
  try {
    const ua = 'user_agent=' + enc('NORTH-BLACK-OPS/' + VERSION + ' (unofficial fan tool)');
    const url = ESI_BASE + '/characters/' + LG.id + '/fatigue?compatibility_date=' + CONFIG.esiDate + '&' + ua;
    const get = async (force) => fetch(url, { headers: { Authorization: 'Bearer ' + await ensureToken(force), Accept: 'application/json' }, cache: 'no-store' });
    let r = await get(false);
    if (r.status === 401) r = await get(true);
    if (gen !== LG.gen) return;
    if (r.status === 200) {
      const j = await r.json(), end = j && j.jump_fatigue_expire_date ? Date.parse(j.jump_fatigue_expire_date) : 0, lj = j && j.last_jump_date ? Date.parse(j.last_jump_date) : 0;
      const left = end ? end - nowT() : 0, pop = why === 'jump' || (why === 'poll' && TM.lastJump && lj && lj !== TM.lastJump && left > 0);
      TM.err = '';
      if (lj && end > lj && TM.redFor !== lj && nowT() - lj < 30 * MIN) { /* a jump this page has not worked out yet */
        /* blue before the jump = what EVE's answer before this one said (it still told the older jump, however late EVE sent it). If that is from long before the jump, there may have been a jump in between that nobody saw */
        if (TM.handAt > lj) TM.redFor = lj; /* set by hand or cleared after this jump: that stays */
        else {
          const knew = TM.eveAt > 0 && TM.eveJump !== lj && TM.eveAt > lj - 6 * MIN && !(TM.hops > 1), x = redFrom((end - lj) / MIN, knew ? Math.max(0, TM.eveEnd - lj) / MIN : undefined, 1 + RG.range * (1 - plHull()));
          TM.redEnd = lj + x.red * MIN; TM.redTot = x.red * MIN; TM.redFor = lj; TM.redMost = x.most;
        }
      }
      TM.blueEnd = left > 0 ? nowT() + left : 0; TM.blueTot = left > 0 ? Math.max(left, lj ? end - lj : 0) : 0; /* the ring is full at the jump, not at each reading */
      if (lj) TM.lastJump = lj;
      if (lj !== TM.eveJump || nowT() - TM.hopAt > 6 * MIN) TM.hops = 0; /* told, or it was no jump that costs fatigue */
      TM.eveEnd = end; TM.eveJump = lj; TM.eveAt = nowT();
      TM.src = 'From EVE'; TM.srcAt = nowT(); TM.armed = left >= BLUE_WARN;
      saveTimers(); if (pop) openTimers(true); tmRender();
    } else if (r.status === 404) {
      TM.err = ''; TM.blueEnd = 0; TM.blueTot = 0; TM.src = 'From EVE'; TM.srcAt = nowT(); TM.eveEnd = 0; TM.eveJump = 0; TM.eveAt = nowT(); saveTimers(); tmRender();
    } else if (r.status === 403) {
      TM.err = 'EVE did not allow reading your jump fatigue. Log out and in again.' + (isAdmin() ? ' (' + SCOPE_FAT + ' must be ticked on the EVE app.)' : '');
      TM.fatStop = nowT() + 30 * MIN; tmRender();
    } else {
      TM.err = 'EVE answered ' + r.status + '. Trying again later.'; tmRender();
    }
  } catch (e) {
    TM.err = 'EVE could not be reached. Trying again later.'; tmRender();
  } finally { TM.fatBusy = false; }
}
function onJumpDetected(to, from) { /* called by login.js when your system changes */
  if (!ADJ.s) buildAdj();
  { let gate = false; for (let e = ADJ.s[from]; e < ADJ.s[from + 1]; e++) if (ADJ.l[e] === to) gate = true; if (PU.ansi.some(([a, b]) => (a === to && b === from) || (a === from && b === to))) gate = true; if (!gate) { TM.hops++; TM.hopAt = nowT(); saveTimers(); } } /* two jumps (not next-door systems) before EVE told of the first: the fatigue in between is not known */
  TM.fatTimers.forEach(clearTimeout); TM.fatTimers = [];
  if (LG.state !== 'in' || !LG.hasFat) return;
  [TM.delay, TM.delay + 60000].forEach((ms) => TM.fatTimers.push(setTimeout(() => fatigueRead('jump'), ms))); /* EVE needs a few seconds to update, so read twice */
}

/* ---------- input ---------- */
function parseMin(s) {
  s = String(s).trim().replace(',', '.');
  if (s === '') return 0;
  let m = /^(\d+(?:\.\d+)?)$/.exec(s); if (m) return +m[1];
  m = /^(\d+):(\d{1,2})$/.exec(s); if (m && +m[2] < 60) return +m[1] * 60 + +m[2];
  return NaN;
}
function bindTimers() {
  Object.assign(tmEl, { win: $('timerWin'), head: $('twHead'), x: $('twX'), src: $('twSrc'), tBlue: $('gBlueT'), tRed: $('gRedT'), read: $('twRead'),
    alert: $('twAlert'), sound: $('twSound'), notify: $('twNotify'), ly: $('twLy'), hull: $('twHull'), jumped: $('twJumped'), calc: $('twCalc'), blueIn: $('twBlueIn'), redIn: $('twRedIn'),
    set: $('twSet'), clear: $('twClear'), fleet: $('twFleet'), copy: $('twCopy'), sum: $('tmSum'), open: $('tmOpen') });
  try {
    const o = JSON.parse(store.get('nbo.timers') || 'null');
    if (o && typeof o === 'object') {
      ['blueEnd', 'redEnd', 'blueTot', 'redTot', 'srcAt', 'lastJump', 'redFor', 'eveEnd', 'eveAt', 'eveJump', 'handAt', 'hops', 'hopAt'].forEach((k) => { if (isFinite(+o[k])) TM[k] = +o[k]; });
      TM.redMost = !!o.redMost; TM.src = typeof o.src === 'string' ? o.src.slice(0, 80) : ''; TM.alertOn = o.alertOn !== false; TM.sound = o.sound !== false; TM.notify = !!o.notify;
      if (o.pos && isFinite(+o.pos.x) && isFinite(+o.pos.y)) TM.pos = { x: +o.pos.x, y: +o.pos.y };
    }
  } catch (_) { /* ignore a damaged save */ }
  TM.armed = false; /* a reload is never a crossing */
  tmEl.alert.checked = TM.alertOn; tmEl.sound.checked = TM.sound;
  tmEl.alert.addEventListener('change', () => { TM.alertOn = tmEl.alert.checked; saveTimers(); });
  tmEl.sound.addEventListener('change', () => { TM.sound = tmEl.sound.checked; saveTimers(); });
  tmEl.notify.addEventListener('click', () => {
    try {
      if (!window.Notification) { flash('This browser cannot show notifications. The alert still shows on the page.'); return; }
      Notification.requestPermission().then((p) => { TM.notify = p === 'granted'; saveTimers(); flash(TM.notify ? 'Notifications on.' : 'Notifications were not allowed. The alert still shows on the page.'); }).catch(() => {});
    } catch (_) { flash('This browser cannot show notifications. The alert still shows on the page.'); }
  });
  tmEl.open.addEventListener('click', () => openTimers(false));
  tmEl.x.addEventListener('click', closeTimers);
  tmEl.read.addEventListener('click', () => fatigueRead('manual'));
  tmEl.jumped.addEventListener('click', () => {
    const ly = parseMin(tmEl.ly.value);
    if (!(ly > 0) || ly > 20) { flash('Type the jump distance in light years, for example 6.'); return; }
    const hull = +tmEl.hull.value, before = blueMin(), a = fatigueAfter(before, ly, hull);
    tmEl.calc.textContent = 'This jump counts as ' + (ly * (1 - hull)).toFixed(2) + ' ly of fatigue, from ' + fmtDur(before) + ' fatigue: fatigue ' + fmtDur(a.blue) + ', reactivation ' + fmtDur(a.red) + '.';
    setEnds(a.blue, a.red, 'Worked out'); TM.lastJump = nowT(); TM.redFor = 0; TM.handAt = nowT(); saveTimers();
  });
  tmEl.set.addEventListener('click', () => {
    const b = parseMin(tmEl.blueIn.value), r = parseMin(tmEl.redIn.value);
    if (isNaN(b) || isNaN(r)) { flash('Type minutes, like 25, or hours and minutes, like 1:30.'); return; }
    if (b > 300) { flash('Fatigue can be at most 5 hours.'); return; }
    if (r > 30) { flash('Reactivation can be at most 30 minutes.'); return; }
    setEnds(b, r, 'By hand'); TM.redFor = 0; TM.handAt = nowT(); saveTimers();
  });
  tmEl.clear.addEventListener('click', () => { TM.err = ''; setEnds(0, 0, 'Cleared'); TM.redFor = TM.eveJump; TM.handAt = nowT(); saveTimers(); tmRender(); }); /* EVE is asked again within 5 minutes: a blue timer that is really there comes back, the worked-out red one does not */
  tmEl.copy.addEventListener('click', async () => {
    const t = fleetText(); tmEl.fleet.value = t;
    try { await navigator.clipboard.writeText(t); flash('Copied for fleet chat.'); }
    catch (_) { tmEl.fleet.hidden = false; tmEl.fleet.removeAttribute('readonly'); tmEl.fleet.focus(); tmEl.fleet.select(); flash('Press Ctrl+C to copy the text.'); }
  });
  /* drag by the title bar; position is remembered */
  let d = null;
  tmEl.head.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    d = { id: e.pointerId, ox: e.clientX - tmEl.win.offsetLeft, oy: e.clientY - tmEl.win.offsetTop };
    try { tmEl.head.setPointerCapture(e.pointerId); } catch (_) { /* fine */ }
    tmEl.win.classList.add('drag'); e.preventDefault();
  });
  tmEl.head.addEventListener('pointermove', (e) => {
    if (!d || e.pointerId !== d.id) return;
    TM.pos = clampPos({ x: e.clientX - d.ox, y: e.clientY - d.oy }); tmEl.win.style.left = Math.round(TM.pos.x) + 'px'; tmEl.win.style.top = Math.round(TM.pos.y) + 'px';
  });
  const end = (e) => { if (!d || (e && e.pointerId !== d.id)) return; d = null; tmEl.win.classList.remove('drag'); saveTimers(); };
  tmEl.head.addEventListener('pointerup', end); tmEl.head.addEventListener('pointercancel', end);
  window.addEventListener('resize', () => { if (TM.open) placeTimers(); });
  setInterval(tmTick, 1000); tmRender();
}
