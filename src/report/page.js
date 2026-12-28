/* Play and pause, showing the report or an error, the buttons, and the start. */
function setPlaying(on) { S.playing = on; S.last = performance.now(); const l = on ? '❚❚ Pause' : '▶ Replay'; $('play').textContent = l; document.querySelectorAll('.playbtn').forEach((b) => { b.textContent = l; }); }
function toggle() { if (VO.on) voPause(); if (!S.playing && S.P >= Math.min(D.end, S.b)) S.P = S.a; else if (!S.playing && S.P < S.a) S.P = S.a; setPlaying(!S.playing); }
function tick(now) { vStep(now); if (S.playing) { S.P = Math.min(D.end, S.P + (now - S.last) / 1000 * S.speed / 60); S.last = now; if (S.P >= Math.min(D.end, S.b)) setPlaying(false); syncSlider(); redrawViews(); } requestAnimationFrame(tick); }

function showData() {
  derive(); fitView(); S.P = S.a; S.sel = -1;
  $('err').hidden = true; for (const id of ['hero', 'trophies', 'fight', 'bridge', 'ships', 'camp', 'share']) $(id).hidden = false; closeKill(); renderSides(); renderRoam();
  $('chipMode').hidden = !D.demo; $('zkbox').hidden = !D.demo; $('chipMode').textContent = 'DEMO DATA';
  $('banner').hidden = !(D.demo || D.neutral); $('banner').textContent = D.neutral ? 'Our alliance is not in this fight, so the biggest side' + (D.oursName ? ' (' + D.oursName + ')' : '') + ' is drawn blue as "us" and the other side red.' : 'DEMO: an invented fight with invented pilots, so you can see what a report looks like. Open a saved report link (?rep=…) or a kill-window link (?br=…) to see a real one.';
  $('subline').textContent = D.demo ? 'Battle report · demo' : D.kind === 'roam' ? 'Roam report · ' + D.roam.length + ' pilot' + (D.roam.length === 1 ? '' : 's') + ' followed' : D.kind === 'zk' ? 'Battle report · from zKillboard' : D.meta ? 'Saved battle report' + (D.meta.by ? ' · saved by ' + D.meta.by : '') : 'Battle report · kill window';
  document.title = 'NØRTH-BLACK-OPS battle report · ' + mainSys() + (D.demo ? ' (demo)' : '');
  $('onmap').href = D.link || 'index.html'; $('onmapNote').textContent = D.demo ? '"Replay on map" opens the main page with the fight loaded (in this demo it opens the main page).' : '"Replay on map" opens the main page with this fight loaded. No map is loaded on this page.';
  $('bridgeSub').textContent = 'What the jump bought.'; $('pstrip').textContent = D.demo || D.fleet ? 'Where it happened: the route' : 'Where it happened: the systems';
  $('hunt').hidden = !LOOK.hunt; renderHero(); if (!$('story').hidden) renderStory(); /* 0.17.60: the short story needs the title */ renderTrophies(); renderBridge(); renderShips(); renderCampaign(); menuFor(); $('txt').value = reportText(); redrawViews();
  picP = null; cardP = null; if (!D.demo && !D.lite) setTimeout(() => { if (!picP) picP = cardPicture(); }, 1500); /* 0.17.35: the Discord card picture, ready before Copy link */
  $('zall').hidden = S.a === 0 && S.b === D.end;
  if (D.notes && D.notes.length) { $('notes').hidden = false; $('notes').textContent = 'Note: ' + D.notes.join('; ') + '.'; } else $('notes').hidden = true;
  if (D.meta && D.meta.until) { $('keep').hidden = false; $('keep').textContent = 'Saved report: kept until ' + new Date(D.meta.until).toISOString().slice(0, 10) + '.'; } else $('keep').hidden = true;
  voReady(); cxReady(); return renderHunt();
}
function lootShow() { /* 0.17.100: the loot is here. Only what shows loot is written again */
  for (const k of D.K) if (k.v === 'A' && ((k.hull > 0 && k.fit - k.hull >= 1000) || (k.cls === 'Black Ops' && baitLine(k, D.K)))) SAID.delete(k); /* now a better line about this loss is possible */
  derive(); renderTrophies(); if (!$('story').hidden) renderStory(); V.sig = ''; if (LOOK.hunt) { HL.last = undefined; huntDraw(); } else drawVt();
  if (LOOK.hunt && $('hdeb')) { const t = document.querySelector('#hdeb .dtiles'), a = $('hawards'), on = a && a.contains(document.activeElement) ? document.activeElement.dataset.kill : ''; if (t) t.outerHTML = debTiles();
    if (a) { a.innerHTML = '<h2>Awards</h2>' + huntAwards(); const b = on && a.querySelector('[data-kill="' + on + '"]'); if (b) b.focus({ preventScroll: true }); } }
  if (!$('ksheet').hidden && kOpen) { const y = $('ksheet').scrollTop, x = $('kcard').contains(document.activeElement), fit = !!document.querySelector('#kcard .fitb[open]'); $('kcard').innerHTML = vcard(kOpen) + fitBox(kOpen); if (fit && document.querySelector('#kcard .fitb')) document.querySelector('#kcard .fitb').open = true; $('ksheet').scrollTop = y; if (x) $('ksX').focus({ preventScroll: true }); }
}
function menuFor() { let n = 0; for (const a of document.querySelectorAll('#mini a')) { a.hidden = document.querySelector(a.getAttribute('href')).hidden; if (!a.hidden) n++; } document.querySelector('nav.mini').hidden = !n; } /* the menu lists what is there */
function showError(msg) {
  ldDone(true);
  if (VO.open) voClose(); document.body.classList.add('no-voice');
  for (const id of ['hero', 'tale', 'sides', 'trophies', 'roam', 'fight', 'bridge', 'ships', 'camp', 'share']) $(id).hidden = true; $('hunt').hidden = true; $('ksheet').hidden = true; menuFor(); $('banner').hidden = true; $('chipMode').hidden = true;
  $('err').hidden = false; $('zkbox').hidden = false; $('errtxt').textContent = 'This report could not be opened: ' + msg + '.';
  $('again').hidden = !/could not be read|the relay answered/.test(msg); $('again').onclick = () => location.reload();
}
async function start() {
  { const g = $('logo'), own = () => { g.srcset = ''; g.src = 'art/phoenix.webp'; }; g.addEventListener('error', own, { once: true }); if (g.complete && g.naturalWidth === 0) own(); } /* EVE's picture server does not answer: our own drawing */
  $('slider').addEventListener('input', () => { setPlaying(false); S.P = +$('slider').value / 1000 * D.end; redrawViews(); });
  /* the timeline is drawn again on every step while it plays: the ship under the finger is gone before the finger is up, and the browser then sends no click. So: down on a ship and up near it */
  let down = null; $('tlbox').addEventListener('pointerdown', (e) => { const m = e.target.closest && e.target.closest('.mk'); down = m && S.playing ? { i: +m.dataset.i, x: e.clientX, y: e.clientY } : null; });
  document.addEventListener('pointercancel', () => { down = null; }); document.addEventListener('pointerup', (e) => { const d = down; down = null; if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 12) pick(d.i); });
  $('tlbox').addEventListener('click', (e) => { const m = e.target.closest && e.target.closest('.mk'); if (m) { pick(+m.dataset.i); return; } const sv = $('tlsvg'); if (!sv) return; const r = sv.getBoundingClientRect(), px = (e.clientX - r.left) * (L.W / r.width); if (px >= L.ml) setP(clamp(S.a + (px - L.ml) / L.pw * (S.b - S.a), 0, D.end)); });
  $('play').addEventListener('click', toggle); document.querySelectorAll('.playbtn').forEach((b) => b.addEventListener('click', toggle));
  document.querySelectorAll('[data-sp]').forEach((b) => b.addEventListener('click', () => { S.speed = +b.dataset.sp; document.querySelectorAll('[data-sp]').forEach((x) => x.classList.toggle('on', x === b)); }));
  $('zin').addEventListener('click', () => zoom(0.5)); $('zout').addEventListener('click', () => zoom(2)); $('zreset').addEventListener('click', () => { fitView(); redrawViews(); }); $('zall').addEventListener('click', () => { S.a = 0; S.b = D.end; redrawViews(); });
  $('pl').addEventListener('click', () => pan(-0.4)); $('pr').addEventListener('click', () => pan(0.4));
  const storyCopy = () => { if (!D.cm) D.cm = buildCm(); const st = buildStory(); const t = st ? st.brief : ''; return copyLater(cardLink().then((l) => l && t + '\n' + l), cardToast); };
  $('cpStory').addEventListener('click', storyCopy);
  $('cpLink').addEventListener('click', () => copyLater(cardLink(), cardToast)); $('cpText').addEventListener('click', () => copy($('txt').value, $('txt'))); $('cpDisc').addEventListener('click', () => copyLater(cardLink().then((l) => l && discordText(l)), cardToast));
  let rz = 0; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (!D) return; if (LOOK.hunt && $('hlane') && $('hlane').clientWidth !== HL.W) huntTiles(); redrawViews(); }, 120); });
  const links = [...document.querySelectorAll('#mini a')], secs = links.map((a) => document.querySelector(a.getAttribute('href')));
  if ('IntersectionObserver' in window) { const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) links.forEach((a, i) => a.classList.toggle('on', secs[i] === e.target)); }), { rootMargin: '-45% 0px -50% 0px' }); secs.forEach((s) => io.observe(s)); }
  requestAnimationFrame(tick);
  const shown = (m) => { ldDone(true); const b = $('banner'); b.hidden = false; b.textContent = m; };
  window.addEventListener('error', (e) => { if (e.target && e.target !== window) return; shown('Page error: ' + (e.message || 'unknown') + (e.lineno ? ' (line ' + e.lineno + ')' : '')); });
  window.addEventListener('unhandledrejection', (e) => shown('Page error: ' + ((e.reason && e.reason.message) || e.reason || 'unknown')));
  $('vAll').addEventListener('click', () => { V.on = false; V.playing = false; drawVt(); });
  $('vPlay').addEventListener('click', () => { if (VO.on) voPause(); if (!V.on || V.T >= D.end) V.T = 0; V.on = true; V.playing = !V.playing || V.T === 0; V.last = performance.now(); drawVt(); });
  const vc = $('vCom'); const vcl = () => { vc.textContent = 'Commentary: ' + (V.com ? 'on' : 'off'); vc.classList.toggle('on', V.com); vc.setAttribute('aria-pressed', V.com ? 'true' : 'false'); }; vcl();
  vc.addEventListener('click', () => { V.com = !V.com; try { localStorage.setItem('nbo.vtcom', V.com ? '1' : '0'); } catch (_) {} vcl(); drawVt(); });
  $('stTog').addEventListener('click', () => { V.story = !V.story; try { localStorage.setItem('nbo.story', V.story ? '1' : '0'); } catch (_) {} renderStory(); });
  $('vSp').addEventListener('click', () => { const l = [1, 3, 10, 30]; V.sp = l[(l.indexOf(V.sp) + 1) % l.length]; $('vSp').textContent = V.sp + '×'; });
  $('vMore').addEventListener('click', () => { V.full = !V.full; drawVt(); });
  $('vl').addEventListener('click', (e) => { const b = e.target.closest('.k2'); if (!b) return; pick(+b.dataset.i); });
  bindViews(); bindHunt(); bindVoice(); bindContext();
  $('zkgo').addEventListener('click', () => { const z = parseZk($('zkin').value); if (!z) { toast('Paste a zKillboard link: a related link (zkillboard.com/related/30003978/202612132000/) or a single kill link (zkillboard.com/kill/140467806/)'); return; } location.href = location.pathname + '?zk=' + (z.kill ? 'k' + z.kill : z.sys + '-' + new Date(z.t * 1000).toISOString().replace(/[-:T]/g, '').slice(0, 12)); });
  $('zkin').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('zkgo').click(); });
  const code = new URLSearchParams(location.search).get('r');
  if (code) { ldShow(); $('banner').hidden = true; $('banner').textContent = 'Opening the report…'; $('chipMode').hidden = true;
    try { await openCode(code); } catch (e) { D = mkDemo(); derive(); showError(e && e.message ? e.message : String(e)); return; } }
  if (/[?&]corp=1\b/.test(Q)) { CV.on = true; LOOK.hunt = true; showLook(); } /* 0.17.104: a link to our corporation alone opens in The hunt, for this page only */
  const q = new URLSearchParams(Q), rep = q.get('rep'), br = q.get('br'), zk = q.get('zk'), roam = q.get('roam');
  if (rep || br || zk || roam) {
    try { const k = 'nbo.rpt.busy', old = JSON.parse(sessionStorage.getItem(k) || 'null'); if (old && old.q === Q && Date.now() - old.t < 90000) LITE = true; sessionStorage.setItem(k, JSON.stringify({ q: Q, t: Date.now() })); } catch (_) {}
    if (!LD.on) ldShow(); $('banner').hidden = true; $('banner').textContent = 'Opening the report…'; $('chipMode').hidden = true;
    try {
      if (rep && !/^[A-Za-z0-9_-]{16}$/.test(rep)) throw new Error('that is not a valid saved-report link');
      if (zk && !parseZk(zk)) throw new Error('that is not a zKillboard link');
      D = await loadReal(rep ? 'rep' : br ? 'br' : roam ? 'roam' : 'zk', rep || br || roam || zk);
    } catch (e) { D = mkDemo(); derive(); showError(e && e.message ? e.message : String(e)); notBusy(); return; }
  } else { D = mkDemo(); }
  if (CODE && !D.demo && !!D.corpView !== /[?&]corp=1\b/.test(Q)) CODE = ''; /* this pilot looks at our corporation alone, the link did not: copying gives a link to what is on the screen */
  corpAsked = corpWant(); const drawn = showData();
  if (LD.on) Promise.resolve(drawn).finally(() => ldDone()); /* The hunt draws itself a moment later: no empty page in between */
  if (!D.demo) hideLink().then(mapLink);
  Promise.resolve(drawn).finally(lootLater);
  notBusy();
}
function notBusy() { try { sessionStorage.removeItem('nbo.rpt.busy'); } catch (_) { /* no storage */ } } /* left behind only when the browser itself restarted the page: the next try is then lighter. An error message is not that (0.17.78) */
start();
