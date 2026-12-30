/* offers: meEl, portraitUrl, portraitSet, acctOpen, openAcct, closeAcct, openAdvanced, showBuildLink, renderAcct, locateMe, setFollow, drawMe, bindMe */
/* me: "you are here" portrait marker, Back to my location, edge arrow, login box (M3) */
const meEl = {
  btn: $('acctBtn'), img: $('acctImg'), nm: $('acctNm'), dot: $('acctDot'), pop: $('acct'), out: $('acctOut'), in_: $('acctIn'),
  login: $('loginBtn'), who: $('whoName'), where: $('whoWhere'), ago: $('whoAgo'), loc2: $('locBtn2'), logout: $('logoutBtn'),
  msg: $('acctMsg'), adv: $('adv'), role: $('whoRole'), lock: $('advLock'), cid: $('cidIn'), cb: $('cbIn'), cbReset: $('cbReset'), cbCopy: $('cbCopy'), save: $('advSave'),
  fab: $('locBtn'), pin: $('mePin'), edge: $('meEdge'), followRow: $('followRow'), follow: $('followChk'),
};
const portraitImgs = [...document.querySelectorAll('img.pimg')];
const portraitUrl = (id, size) => 'https://images.evetech.net/characters/' + id + '/portrait?size=' + size;
let agoTimer = 0;

function portraitSet() {
  const initial = (LG.name || '?').trim().charAt(0).toUpperCase() || '?';
  for (const im of portraitImgs) {
    const host = im.parentElement;
    host.classList.remove('noimg');
    const mi = host.querySelector('.mi'); if (mi) mi.textContent = initial;
    if (LG.id) { im.src = portraitUrl(LG.id, 64); im.srcset = portraitUrl(LG.id, 64) + ' 1x, ' + portraitUrl(LG.id, 128) + ' 2x'; }
    else { im.removeAttribute('src'); im.removeAttribute('srcset'); }
  }
}

/* ---------- login box ---------- */
const acctOpen = () => !meEl.pop.hidden;
function placeAcct() {
  const top = $('top').getBoundingClientRect().bottom + 6;
  meEl.pop.style.top = Math.round(top) + 'px';
}
function openAcct() {
  if (acctOpen()) { renderAcct(); return; }
  placeAcct(); meEl.pop.hidden = false; meEl.btn.setAttribute('aria-expanded', 'true');
  meEl.cid.value = LG.clientId; meEl.cb.value = LG.callback;
  renderAcct();
  clearInterval(agoTimer); agoTimer = setInterval(renderAgo, 1000);
}
function closeAcct() {
  if (!acctOpen()) return;
  meEl.pop.hidden = true; meEl.btn.setAttribute('aria-expanded', 'false'); clearInterval(agoTimer);
}
function openAdvanced() { if (!advancedVisible()) return; openAcct(); meEl.adv.open = true; meEl.cid.focus(); }
function renderAgo() {
  if (LG.state === 'in' && LG.loc.at) { const s = Math.max(0, Math.round((Date.now() - LG.loc.at) / 1000)); meEl.ago.textContent = 'Updated ' + (s < 2 ? 'just now' : s + ' s ago'); }
  else meEl.ago.textContent = '';
}
function whereText() {
  if (LG.loc.sys >= 0) { const i = LG.loc.sys; return sName[i] + ' · ' + REGIONS[sReg[i]] + ' · ' + secText(sSec[i]); }
  if (whHere()) return whHere().n + ' · wormhole space, ' + whHere().cls;
  if (LG.loc.kind === 'wh') return 'Wormhole space (not on this map)';
  if (LG.loc.kind === 'abyss') return 'Abyssal space (not on this map)';
  if (LG.loc.kind === 'other') return 'Not on this map';
  return 'Waiting for your location…';
}
/* 0.17.67: the REPORT tab is for a logged-in EVE pilot of our corporation (CONFIG.corpId, looked up from the character by loadOwn) and the page Admin */
function showBuildLink() {
  const own = LG.state === 'in' && LG.verified && IN.cfg.own && IN.cfg.own.char === LG.id ? IN.cfg.own.corp : 0;
  const b = $('buildLink'); if (b) b.hidden = !(isAdmin() || (LG.state === 'in' && SH.member === LG.id) /* the relay says so (0.17.67: before, the link waited until Intel was opened) */ || (own && own === +CONFIG.corpId));
}
function renderAcct() {
  const inn = LG.state === 'in', busy = LG.state === 'busy';
  meEl.btn.classList.toggle('in', inn);
  meEl.nm.textContent = inn ? LG.name : '';
  if (!inn) { meEl.btn.setAttribute('aria-label', 'Log in with EVE'); meEl.btn.title = 'EVE login'; }
  meEl.out.hidden = inn; meEl.in_.hidden = !inn;
  meEl.login.disabled = busy;
  const m = LG.msg;
  meEl.dot.hidden = !(m && m.level !== 'info');
  meEl.msg.hidden = !m;
  if (m) { meEl.msg.className = 'amsg ' + m.level; meEl.msg.textContent = ''; const b = document.createElement('b'); b.textContent = m.text; meEl.msg.append(b); if (m.more) meEl.msg.append(' ' + m.more); }
  meEl.adv.hidden = !advancedVisible();
  meEl.lock.hidden = !LG.setup;
  if (!advancedVisible()) meEl.adv.open = false;
  meEl.role.hidden = !isAdmin();
  if (inn) { meEl.who.textContent = LG.name; meEl.where.textContent = whereText(); renderAgo(); }
  /* map-side bits */
  meEl.fab.hidden = !inn;
  meEl.fab.classList.toggle('nofix', LG.loc.sys < 0 && !whHere());
  meEl.followRow.hidden = !inn; meEl.follow.checked = LG.follow;
  renderPerms(); renderShipFollow();
  if (meEl.lastState !== LG.state + LG.verified) { meEl.lastState = LG.state + LG.verified; renderHunters(); renderIntel(); huLoginChanged(); if (LG.state !== 'in') { roGone(); lcOff(); hoStop(); } if (LG.state === 'in') { shLoad(); chResume(); } else if (SH.loaded || SH.gen !== -1) { SH.loaded = false; SH.gen = -1; SH.admin = false; shApply(); } renderStatus(); } /* 0.17.16: Admin parts of Settings follow the login */ /* v0.15.1: HUNTERS showed "log in first" (fields locked) after you had logged in */
  if (!inn) { meHide(); meEl.fab.classList.remove('pulse'); LG.off = false; }
  landSync(); renderShell();
  invalidateFx();
}

/* ---------- M15: permissions list: what this login has ---------- */
function renderPerms() {
  const inn = LG.state === 'in' && !!LG.at;
  for (const p of PERMS) {
    const t = document.querySelector('.pst[data-perm="' + p.key + '"]'); if (!t) continue;
    const has = LG['has' + p.key], want = LG['want' + p.key];
    t.className = 'pst' + (inn && has ? ' ok' : inn && want ? ' miss' : '');
    t.textContent = !inn ? '' : has ? '✓ in use' : want ? 'next login' : '';
  }
  const use = PERMS.filter((p) => LG['has' + p.key]).map((p) => p.name.toLowerCase());
  showBuildLink();
}

/* ---------- Back to my location ---------- */
function locateMe() {
  if (LG.state !== 'in') return;
  if (whHere()) { whPick(whHere().id); mePulses.push(performance.now()); return; }
  if (LG.loc.sys < 0) {
    flash(LG.loc.kind === 'none' ? (LG.msg && LG.msg.src === 'poll' ? LG.msg.text : 'Still waiting for your location from EVE.') : (LG.msg ? LG.msg.text : 'Your location is not on this map.'));
    return;
  }
  if (RO.on) { RO.who = 0; RO.sel = -1; roWalk(); roAll(); roGoMe(); mePulses.push(performance.now()); return; }
  if (WH.on) whShow(false); else if (WH.sel) { WH.sel = 0; renderWh(); }
  const i = LG.loc.sys;
  finishAnims(); hideTip(); M.hover = -1; M.fitted = false;
  const { padL, padB } = viewPads(), sc = clamp(Math.max(M.scale, 60), M.minScale, 200);
  animateTo({ cx: curX[i] - padL / (2 * sc), cy: curY[i] - padB / (2 * sc), scale: sc }, 650);
  mePulses.push(performance.now()); invalidateFx();
}
function setFollow(on, auto) {
  LG.follow = on; meEl.follow.checked = on;
  if (on && RF.id) { RF.id = 0; renderRangeFrom(); } /* 0.17.7: following your own location ends "Range from" an extra character */
  if (!auto) store.set('nbo.follow', on ? '1' : '0');
  if (auto) flash('Follow my location is off: you chose your own origin');
  else if (on && LG.loc.sys >= 0) setOrigin(LG.loc.sys, 'follow');
  renderShell();
}

/* ---------- FX: ring, pulses, stem; DOM portrait pin / edge arrow follow the map ---------- */
let pinVis = false, edgeVis = false;
function meHide() { if (pinVis) { meEl.pin.hidden = true; pinVis = false; } if (edgeVis) { meEl.edge.hidden = true; edgeVis = false; } }
function setOff(off) {
  if (off === LG.off) return;
  LG.off = off; meEl.fab.classList.toggle('pulse', off);
}
function drawMe(now) {
  while (mePulses.length && now - mePulses[0] > 3600) mePulses.shift();
  const h = whHere(), i = WH.on ? -2 : LG.loc.sys; /* -2: your place on the map of wormhole space */
  if (LG.state !== 'in' || (WH.on ? !h : i < 0)) { meHide(); setOff(false); return; }
  const x = toScreenX(WH.on ? h.x : curX[i]), y = toScreenY(WH.on ? h.y : curY[i]), v = { l: 0, t: 0, r: M.W, b: M.H }, p = viewPads();
  v.l = p.padL; v.b = M.H - p.padB;
  const on = x >= v.l + 6 && x <= v.r - 6 && y >= v.t + 6 && y <= v.b - 6;
  setOff(!on);
  if (on) {
    if (edgeVis) { meEl.edge.hidden = true; edgeVis = false; }
    const r = Math.min(7, 1 + M.scale * 0.05), isO = RG.origin === i;
    const plate = RO.on && M.scale >= 22 ? 17 : 0; /* 0.17.114: in the ROAM view the system is a plate with its name; the portrait stands on it */
    if (!isO && !plate) ring(x, y, r + 5, 'rgba(79,209,232,0.95)', 1.8);
    for (const t0 of mePulses) {
      const age = (now - t0) / 2600;
      for (let k = 0; k < 2; k++) { const a = age - k * 0.3; if (a > 0 && a < 1) ring(x, y, r + 5 + a * 38, 'rgba(79,209,232,' + (0.8 * (1 - a)).toFixed(3) + ')', 1.6); }
    }
    const flip = y - r - 44 - 19 < v.t + 2, dir = flip ? 1 : -1, cy = y + dir * (r + 44);
    fxc.beginPath(); fxc.moveTo(x, y + dir * (plate || r + (isO && !RO.on ? 15 : 7))); fxc.lineTo(x, cy - dir * 19);
    fxc.strokeStyle = 'rgba(79,209,232,0.9)'; fxc.lineWidth = 1.6; fxc.stroke();
    meEl.pin.style.transform = 'translate(' + (x - 19).toFixed(1) + 'px,' + (cy - 19).toFixed(1) + 'px)';
    if (!pinVis) { meEl.pin.hidden = false; pinVis = true; }
  } else {
    if (pinVis) { meEl.pin.hidden = true; pinVis = false; }
    const cx0 = (v.l + v.r) / 2, cy0 = (v.t + v.b) / 2, hw = (v.r - v.l) / 2 - 30, hh = (v.b - v.t) / 2 - 30;
    const dx = x - cx0, dy = y - cy0, k = Math.min(hw / (Math.abs(dx) || 1e-6), hh / (Math.abs(dy) || 1e-6));
    let ex = cx0 + dx * k, ey = cy0 + dy * k;
    /* keep clear of the tools bar, HUD and Back to my location button */
    if (window.innerWidth <= 700) ey = Math.max(ey, 122);
    else { if (ex > M.W - 560 && ey < 68) ey = 68; if (ex > M.W - 200 && ey > M.H - 100) ey = M.H - 100; }
    meEl.edge.style.transform = 'translate(' + (ex - 18).toFixed(1) + 'px,' + (ey - 18).toFixed(1) + 'px)';
    meEl.edge.style.setProperty('--a', Math.atan2(dy, dx).toFixed(3) + 'rad');
    if (!edgeVis) { meEl.edge.hidden = false; edgeVis = true; }
  }
}

function bindMe() {
  portraitImgs.forEach((im) => im.addEventListener('error', () => { if (im.getAttribute('src')) im.parentElement.classList.add('noimg'); }));
  meEl.btn.addEventListener('click', () => { if (acctOpen()) closeAcct(); else openAcct(); });
  meEl.login.addEventListener('click', startLogin);
  meEl.logout.addEventListener('click', () => { logout(); closeAcct(); flash('Logged out'); });
  meEl.loc2.addEventListener('click', () => { closeAcct(); locateMe(); });
  meEl.fab.addEventListener('click', locateMe);
  meEl.edge.addEventListener('click', locateMe);
  meEl.follow.addEventListener('change', () => setFollow(meEl.follow.checked, false));
  meEl.lock.addEventListener('click', () => { LG.setup = false; store.del('nbo.setup'); renderAcct(); flash('Advanced is hidden again on this browser'); });
  meEl.cbReset.addEventListener('click', () => { meEl.cb.value = defaultCallback(); });
  meEl.cbCopy.addEventListener('click', () => {
    const t = meEl.cb.value.trim();
    try { navigator.clipboard.writeText(t).then(() => flash('Callback address copied'), () => { meEl.cb.select(); flash('Press Ctrl+C to copy'); }); }
    catch (_) { meEl.cb.select(); flash('Press Ctrl+C to copy'); }
  });
  meEl.save.addEventListener('click', () => {
    const cid = meEl.cid.value.trim(), cb = meEl.cb.value.trim() || defaultCallback();
    if (cid && !/^[A-Za-z0-9_-]{16,64}$/.test(cid)) { setStatus('bad', 'That does not look like a Client ID.', 'It is a single string of letters and numbers (usually 32 characters) shown on your application at developers.eveonline.com.', 'adv'); return; }
    const changed = cid !== LG.clientId;
    saveCfg(cid, cb);
    if (changed && LG.state === 'in') logout();
    setStatus('info', 'Saved.', LG.clientId ? 'Press "Log in with EVE" to use it.' : 'No Client ID set yet.', 'adv');
    meEl.cid.value = LG.clientId; meEl.cb.value = LG.callback;
  });
  document.addEventListener('pointerdown', (e) => { if (acctOpen() && !meEl.pop.contains(e.target) && !meEl.btn.contains(e.target)) closeAcct(); });
  window.addEventListener('resize', () => { if (acctOpen()) placeAcct(); });
}
