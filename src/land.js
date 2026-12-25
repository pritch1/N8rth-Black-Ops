/* offers: landSync, loggedOut */
/* 0.17.54: landing page. Everyone who is not logged in lands here; a logged-in member goes straight to the map. It is only the front door (the relay and intel server are the real lock). */
const LAND = { on: false, t: 0, run: false, P: [], raf: 0 };
const landForced = /[?&]land=1\b/.test(location.search), landSkip = !!navigator.webdriver && !landForced; /* tests drive the map directly */
const loggedOut = () => !landSkip && !LG.id; /* 0.17.99: then our server is asked nothing; the login starts what is needed (gateOpen) */
(function landPrep() {
  const wrap = (id) => { const e = $(id), t = e.textContent; e.textContent = ''; let i = 0; const n = t.replace(/ /g, '').length; t.split(' ').forEach((w, k) => { if (k) e.append(' '); const wd = document.createElement('span'); wd.className = 'lwd'; for (const c of w) { const s = document.createElement('span'); s.textContent = c; s.style.setProperty('--i', i++); s.style.setProperty('--n', n); wd.append(s); } e.append(wd); }); };
  for (const id of ['lt1', 'lt2', 'lr1', 'lr2']) wrap(id);
  for (const id of ['lt1', 'lt2']) { const b = document.createElement('div'); b.className = 'lbeam'; $(id).parentNode.append(b); }
})();
function landSparks(n, sweep) {
  const cv = $('lem'), D = devicePixelRatio || 1; if (!cv.width) { cv.width = innerWidth * D; cv.height = innerHeight * D; }
  for (const id of ['lt1', 'lt2']) { const r = $(id).getBoundingClientRect(); for (let k = 0; k < n; k++) { const f = Math.random(); LAND.P.push({ x: (r.left + f * r.width) * D, y: (r.top + (0.2 + Math.random() * 0.7) * r.height) * D, vx: (Math.random() - .5) * 1.2 * D, vy: -(0.8 + Math.random() * 2.2) * D, l: sweep ? -Math.round(f * 78) : 0, m: 70 + Math.random() * 80, s: (0.7 + Math.random() * 1.6) * D, c: Math.random() < .25 ? '255,190,110' : '150,230,255' }); } }
  if (!LAND.raf) LAND.raf = requestAnimationFrame(landLoop);
}
function landLoop() {
  const cv = $('lem'), g = cv.getContext('2d'), D = devicePixelRatio || 1; g.clearRect(0, 0, cv.width, cv.height); LAND.P = LAND.P.filter((p) => p.l < p.m);
  for (const p of LAND.P) { p.l++; if (p.l < 0) continue; p.vy *= .99; p.x += p.vx + Math.sin(p.l / 9) * .3; p.y += p.vy; const a = Math.sin(Math.PI * p.l / p.m); g.strokeStyle = 'rgba(' + p.c + ',' + (a * .9) + ')'; g.lineWidth = p.s; g.shadowColor = 'rgba(' + p.c + ',1)'; g.shadowBlur = 10 * D; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 4, p.y - p.vy * 4); g.stroke(); }
  LAND.raf = LAND.on && !document.hidden && (LAND.P.length || LAND.run) ? requestAnimationFrame(landLoop) : 0;
}
function landCycle() {
  if (!LAND.on || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) { LAND.t = setTimeout(landCycle, 2000); return; }
  const el = $('land'); el.classList.remove('back'); void el.offsetWidth; el.classList.add('go'); landSparks(90, true);
  LAND.t = setTimeout(() => { el.classList.remove('go'); el.classList.add('back'); landSparks(30, false); LAND.t = setTimeout(landCycle, 7000); }, 4600);
}
function landSync() { /* called from the login render: show for anyone not logged in, hide for a logged-in member */
  const want = !landSkip && (LG.state !== 'in' || GATE.st === 'check'), el = $('land'), chk = LG.state === 'in' && GATE.st === 'check', busy = LG.state === 'busy' || chk; $('landLogin').disabled = busy; $('landLoginTxt').textContent = chk ? 'Checking your corporation…' : busy ? 'Logging in…' : 'Log in with EVE Online';
  if (GATE.msg || $('landNote').dataset.gate) { const n = $('landNote'); n.textContent = GATE.msg ? GATE.msg + ' This tool is for the corporation only.' : 'THE NORTHERNERS ONLY'; n.classList.toggle('bad', !!GATE.msg); if (GATE.msg) n.dataset.gate = '1'; else delete n.dataset.gate; } /* 0.17.67 */
  else { const n = $('landNote'), bad = LG.state !== 'in' && !busy && LG.msg && LG.msg.level !== 'info' ? LG.msg : null; n.classList.toggle('bad', !!bad); n.textContent = bad ? bad.text + ' Press the button to try again.' : 'THE NORTHERNERS ONLY'; } /* 0.17.98: a login that failed says so here */
  if (want === LAND.on && (el.hidden === !want)) return;
  LAND.on = want; el.hidden = !want; document.documentElement.classList.toggle('landed', want);
  if (want) { clearTimeout(LAND.t); LAND.run = true; LAND.t = setTimeout(landCycle, 2500); } else { clearTimeout(LAND.t); LAND.run = false; el.classList.remove('go', 'back'); }
}
$('landLogin').addEventListener('click', () => { if (!LG.clientId) { const n = $('landNote'); n.textContent = 'Login is not set up on this page yet.'; n.classList.add('bad'); return; } startLogin(); });
