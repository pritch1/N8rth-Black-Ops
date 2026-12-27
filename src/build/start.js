/* The start: the map's data, then the buttons, then our own numbers. */
function unfold(btn, box) { btn.addEventListener('click', () => { const open = box.hidden; box.hidden = !open; btn.setAttribute('aria-expanded', String(open)); }); }
async function start() {
  if (history.state && history.state.v) history.replaceState(null, '');
  try {
    [CFG, U] = await Promise.all([jget('data/config.json'), jget('data/universe.json'), shipsRead().catch(() => { /* without the ships: numbers instead of names, no pictures */ })]); if (+CFG.corpId > 0) CORP = +CFG.corpId;
    U.systems.forEach((s, i) => { byId.set(s[0], i); idOf.push(s[0]); nameOf.push(s[1]); adj.push([]); });
    for (const [a, b] of U.gates) { adj[a].push(b); adj[b].push(a); }
  } catch (e) { const x = $('s1err'); x.hidden = false; $('s1sub').textContent = ''; x.textContent = 'The page could not start (' + (e && e.message || e) + ').'; return; }
  unfold($('wTimeGo'), $('wTime')); unfold($('wZkGo'), $('wZk'));
  { const g = $('logo'), own = () => { g.srcset = ''; g.src = 'art/phoenix.webp'; }; g.addEventListener('error', own, { once: true }); if (g.complete && g.naturalWidth === 0) own(); } /* EVE's picture server does not answer: our own drawing */
  $('toHunts').addEventListener('click', () => { const far = $('home').hidden, go = () => $('hunts').scrollIntoView({ block: 'start' }); if (far) { home(); setTimeout(go, 150); } /* after the browser has gone back */ else go(); });
  for (const id of ['fD', 'fA', 'fB']) $(id).addEventListener('input', () => { clearTimeout(FOUND.tmr); FOUND.tmr = setTimeout(onRange, 250); });
  $('fX').addEventListener('click', () => { for (const id of ['fD', 'fA', 'fB']) $(id).value = ''; onRange(); });
  $('custom').addEventListener('click', customGo);
  $('fmGo').addEventListener('click', fmOpen); $('fmAdd').addEventListener('click', fmAddNames);
  for (const id of ['fmD', 'fmA', 'fmB']) $(id).addEventListener('input', fmRender);
  for (const [lab, h] of [['Last 2 hours', 2], ['Last 4 hours', 4], ['Last 8 hours', 8]]) { const b = mk('button', '', lab); b.type = 'button'; b.addEventListener('click', () => { const n = Math.floor(Date.now() / 1000); fmSetWin(n - h * 3600, n); fmRender(); }); $('fmQuick').append(b); }
  for (const id of ['fmBuild', 'build']) $(id).addEventListener('click', (e) => { if ($(id).getAttribute('aria-disabled') === 'true') e.preventDefault(); });
  for (const id of ['fmBack', 'back', 'klBack', 'cfNo']) $(id).addEventListener('click', home);
  $('campEdit').addEventListener('click', cfOpen); $('cfOk').addEventListener('click', cfSave); $('cfEnd').addEventListener('click', cfEnd);
  if (new URLSearchParams(location.search).has('follow')) fmOpen();
  $('more').addEventListener('click', () => { SHOWALL = true; renderFights(); });
  $('zkgo').addEventListener('click', pasteGo); $('zkin').addEventListener('keydown', (e) => { if (e.key === 'Enter') pasteGo(); });
  $('addIn').addEventListener('input', addSug);
  $('allK').addEventListener('change', () => { C.all = $('allK').checked; render2(); });
  for (const b of document.querySelectorAll('[data-t]')) b.addEventListener('click', () => { const [w, d] = b.dataset.t.split(',').map(Number); shift(w, d); });
  campRoom(); loadFights(); campLoad();
}
start();
