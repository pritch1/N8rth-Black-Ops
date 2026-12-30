/* offers: tipOpen, showTip, showTipText, hideTip, maskField, flash, updateModeUi, bindUi */
/* ui: header, search, tooltip, version history (M1) */
const tip = $('tip'), msgEl = $('msg'), qEl = $('q');
const tipOpen = () => tipSticky;
let tipSticky = false; /* true while the click/tap system card (with "Set as origin") is open */

function showTip(i, x, y, sticky) {
  tipSticky = !!sticky; if (tipSticky) select(i); tip.classList.toggle('sticky', tipSticky); tip.dataset.i = i;
  const ta = tip.querySelector('.ta'); ta.hidden = !tipSticky || (RG.origin === i && TG.t !== i);
  $('tipOrigin').hidden = RG.origin === i; $('tipTarget').hidden = RG.origin === i; $('tipTarget').textContent = TG.t === i ? 'Clear target' : 'Set as target';
  tip.querySelector('.tn').textContent = sName[i];
  tip.querySelector('.tr').textContent = REGIONS[sReg[i]]; tip.querySelector('.ts').hidden = false;
  tip.querySelector('.ts i').style.background = SEC_COLORS[sBand[i]];
  tip.querySelector('.ts span').textContent = 'Security ' + secText(sSec[i]) + ' · ' + secClass(sSec[i]);
  const td = tip.querySelector('.td'), tf = tip.querySelector('.tf');
  if (RG.origin >= 0 && RG.origin !== i && RG.inR[i]) { tf.textContent = 'Fuel: ' + fuelText(RG.dist[i]); tf.hidden = false; } else tf.hidden = true;
  if (RG.origin === i) { td.textContent = 'Your origin'; td.hidden = false; }
  else if (TG.t === i) { td.textContent = 'Your target' + (RG.origin >= 0 ? ' · ' + RG.dist[i].toFixed(2) + ' ly from origin' : ''); td.hidden = false; }
  else if (RG.origin >= 0) {
    td.textContent = RG.dist[i].toFixed(2) + ' ly from origin · ' + (RG.dist[i] > RG.range + 1e-9 ? 'out of range' : sHigh[i] ? 'in range, but high-sec: cannot jump' : 'in range');
    td.hidden = false;
  } else td.hidden = true;
  const w8 = dangerOf(i), wl = tip.querySelector('.tw'); wl.hidden = !w8; wl.textContent = w8 ? FLAG_NAME[w8.type] + ' · ' + w8.text : '';
  const hl = hoLine(DATA.systems[i][0]), th = tip.querySelector('.th'); th.hidden = !hl; th.textContent = hl; if (hl) th.style.color = HUBS[HUBS[DATA.systems[i][0]] ? DATA.systems[i][0] : hoAt(DATA.systems[i][0])[0].hub][1]; $('tipHole').hidden = !hl; if (hl && tipSticky) ta.hidden = false; /* 0.17.112 */
  tipPlace(x, y, sticky);
}
function showTipText(name, line, more, x, y) { /* the same card with other words: a system of wormhole space */
  tipSticky = false; tip.classList.remove('sticky'); tip.dataset.i = -1; for (const c of ['.ta', '.ts', '.tf', '.tw', '.th']) tip.querySelector(c).hidden = true;
  tip.querySelector('.tn').textContent = name; tip.querySelector('.tr').textContent = line; const td = tip.querySelector('.td'); td.textContent = more; td.hidden = !more; tipPlace(x, y, false); stage.classList.add('over');
}
function tipPlace(x, y, sticky) {
  tip.hidden = false;
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let tx = sticky ? x - w / 2 : x + 14, ty = sticky ? y - h - 14 : y + 16;
  if (sticky && ty < 6) ty = y + 18;
  if (!sticky && tx + w > M.W - 6) tx = x - w - 14;
  if (!sticky && ty + h > M.H - 6) ty = y - h - 12;
  tip.style.left = clamp(tx, 6, Math.max(6, M.W - w - 6)) + 'px';
  tip.style.top = clamp(ty, 6, Math.max(6, M.H - h - 6)) + 'px';
}
function hideTip() { tip.hidden = true; tipSticky = false; tip.classList.remove('sticky'); stage.classList.remove('over'); }

let msgTimer = 0;
/* 0.17.21: secret fields (webhook) are masked text boxes, not type=password, so the browser's password manager
   does not pair them with the nearest text box (the search boxes) and fill that with a saved name. Old browsers without the CSS fall back to a password box that is told it is new. */
function maskField(i) {
  i.autocomplete = 'off'; i.spellcheck = false; i.setAttribute('data-lpignore', 'true'); i.setAttribute('data-1p-ignore', ''); i.setAttribute('data-bwignore', 'true'); i.setAttribute('data-form-type', 'other');
  if (window.CSS && CSS.supports && (CSS.supports('-webkit-text-security', 'disc') || CSS.supports('text-security', 'disc'))) { i.type = 'text'; i.classList.add('mask'); }
  else { i.type = 'password'; i.autocomplete = 'new-password'; }
  return i;
}
function flash(text, ms) {
  msgEl.textContent = text; msgEl.classList.add('on');
  clearTimeout(msgTimer); msgTimer = setTimeout(() => msgEl.classList.remove('on'), ms || 3200);
}

function updateModeUi() {
  const is2d = M.mode === '2d';
  $('m2d').setAttribute('aria-pressed', String(is2d));
  $('m3d').setAttribute('aria-pressed', String(!is2d));
  $('note').textContent = RO.on ? '' : WH.on ? 'Wormhole space · real positions, no gates' : is2d ? '2D schematic · layout is not to scale' : 'True space · real positions seen from above';
  renderLegend();
}

function goTo(i) {
  qEl.value = sName[i];
  hideTip(); M.hover = -1;
  focusSystem(i);
}
function goToHole(j) { qEl.value = j.n; hideTip(); qEl.blur(); whPick(j.id); }
function searchFromInput() {
  const text = qEl.value;
  if (!text.trim()) return;
  const j = whExact(text) || (/^j?\d{3,6}$/i.test(text.trim()) && whMatches(text, 1)[0]); if (j) { goToHole(j); return; } /* 0.17.112 */
  const i = findSystem(text);
  if (i < 0) { flash('No system found for "' + text.trim() + '"'); return; }
  goTo(i);
  qEl.blur();
}

function openHistory() {
  const list = $('histList');
  list.textContent = '';
  for (const e of CHANGELOG) {
    const li = document.createElement('li'), vh = document.createElement('div'), p = document.createElement('p');
    vh.className = 'vh';
    const b = document.createElement('b'); b.textContent = 'v' + e.v;
    const d = document.createElement('span'); d.textContent = e.d;
    vh.append(b, d);
    if (e.v === VERSION) { const c = document.createElement('span'); c.className = 'cur'; c.textContent = 'current'; vh.append(c); }
    p.textContent = e.t;
    li.append(vh, p); list.append(li);
  }
  $('hist').hidden = false; $('histX').focus();
}
function closeHistory() { if (!$('hist').hidden) { $('hist').hidden = true; $('verBtn').focus(); } }

/* v0.16.2: About and privacy (static text in the page); any [data-about] button opens it */
let aboutFrom = null;
function openAbout(from) { aboutFrom = from || null; $('about').hidden = false; $('aboutBody').scrollTop = 0; $('aboutX').focus(); }
function closeAbout() { if ($('about').hidden) return; $('about').hidden = true; if (aboutFrom && aboutFrom.isConnected) aboutFrom.focus(); }

function bindUi() {
  bindSysBoxes();

  qEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); searchFromInput(); } });
  /* choosing an entry from the suggestion list fires 'input' with insertReplacementText (or no inputType) */
  qEl.addEventListener('input', (e) => {
    if (e.inputType && e.inputType !== 'insertReplacementText') return;
    const i = nameIdx.get(qEl.value.trim().toLowerCase());
    if (i !== undefined) { goTo(i); qEl.blur(); } else { const j = whExact(qEl.value); if (j) goToHole(j); }
  });
  /* system card: stop pointer events reaching the map so its button gets a normal click */
  tip.addEventListener('pointerdown', (e) => e.stopPropagation());
  tip.addEventListener('wheel', (e) => e.stopPropagation());
  $('tipOrigin').addEventListener('click', () => {
    const i = +tip.dataset.i; hideTip(); M.hover = -1;
    setOrigin(i, 'pick'); invalidateFx();
  });
  $('tipHole').addEventListener('click', () => { const i = +tip.dataset.i; hideTip(); M.hover = -1; whPick(DATA.systems[i][0]); });
  $('tipTarget').addEventListener('click', () => {
    const i = +tip.dataset.i; hideTip(); M.hover = -1;
    setTarget(TG.t === i ? -1 : i, 'card'); invalidateFx();
  });
  $('m2d').addEventListener('click', () => setMode('2d'));
  $('m3d').addEventListener('click', () => setMode('3d'));
  const goFit = () => { hideTip(); clearMarker(); fitView(true); }, goHome = () => { if (WH.on) whShow(false); WH.sel = 0; renderWh(); goFit(); };
  $('fitBtn').addEventListener('click', goFit);
  $('homeBtn').addEventListener('click', goHome);
  /* The Northerners logo comes from CCP's image server; if it cannot load, the small route icon is shown instead */
  const logo = $('logo'), logoFail = () => $('homeBtn').classList.add('nologo');
  logo.addEventListener('error', logoFail);
  if (logo.complete && logo.naturalWidth === 0) logoFail();
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-about]'); if (b) openAbout(b); }, true);
  $('aboutX').addEventListener('click', closeAbout);
  $('about').addEventListener('click', (e) => { if (e.target === $('about')) closeAbout(); });
  $('verBtn').addEventListener('click', openHistory); $('stVer').addEventListener('click', openHistory);
  $('histX').addEventListener('click', closeHistory);
  $('hist').addEventListener('click', (e) => { if (e.target === $('hist')) closeHistory(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('about').hidden) closeAbout(); else if (!$('invite').hidden) huAnswerInvite(false); else if (!$('users').hidden) urClose(); else if (!$('att').hidden) atClose(); else if (!$('hist').hidden) closeHistory(); else if (ctxOpen()) closeCtx(); else if (acctOpen()) { closeAcct(); meEl.btn.focus(); } else if (RG.pick) setPick(false); else if (TG.pick) setPickTarget(false); else { closeTop(); hideTip(); clearMarker(); }
  });
  updateModeUi();
}
