/* The check screen: systems, time and sides of one fight before its report is opened. */
function customGo() { /* no fight picked: the check screen with this window and no systems */
  let w = win(); if (!w) { const n = Math.floor(Date.now() / 1000); w = [n - 2 * 3600, n]; } else if (!$('fB').value && !$('fA').value) w = [w[0], w[0] + 2 * 3600]; else if (!$('fB').value) w[1] = w[0] + 2 * 3600; else if (!$('fA').value) w[0] = Math.max(w[0], w[1] - 2 * 3600);
  C.f = { sys: new Map(), custom: true }; C.sys = []; C.t0 = Math.floor(w[0]); C.t1 = Math.floor(w[1]); C.all = false; C.full = null; C.fullFail = false; C.side = 0; $('allK').checked = false; $('addIn').value = ''; $('sug').textContent = '';
  show('s2'); render2(); loadFull();
}
/* ---------- step 2 ---------- */
function pick(f) {
  C.f = f; C.sys = [...f.sys].sort((a, b) => b[1] - a[1]).map((x) => x[0]); C.t0 = f.t0; C.t1 = f.t1; C.all = false; C.full = null; C.fullFail = false; C.side = 0; $('allK').checked = false; $('addIn').value = ''; $('sug').textContent = '';
  show('s2'); render2(); loadFull();
}
C.rows = () => (FOUND.rows && FOUND.rows.length > ALLROWS.length ? FOUND.rows : ALLROWS); /* the longest list we have */
const inWin = (t) => t >= C.t0 - 60 && t <= C.t1 + 60;
const sysCount = (i) => { let n = 0; for (const r of C.rows()) if (byId.get(+r[2]) === i && inWin(r[1])) n++; return n; };
function render2() {
  const sc = $('sysChips'); sc.textContent = '';
  for (const i of C.sys) {
    const n = sysCount(i), c = mk('span', 'sc'); c.append(mk('span', '', nameOf[i]), mk('small', '', n + (n === 1 ? ' kill' : ' kills')));
    const x = mk('button', '', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Remove ' + nameOf[i]); x.disabled = C.sys.length < 2;
    x.addEventListener('click', () => { C.sys = C.sys.filter((s) => s !== i); render2(); }); c.append(x); sc.append(c);
  }
  const near = new Map(); for (const i of C.sys) for (const v of adj[i]) if (!C.sys.includes(v)) near.set(v, sysCount(v));
  const list = [...near].sort((a, b) => b[1] - a[1] || nameOf[a[0]].localeCompare(nameOf[b[0]])).slice(0, 8), nc = $('nxChips'); nc.textContent = '';
  for (const [v, n] of list) { const b = mk('button', 'nx'); b.type = 'button'; b.append(mk('span', '', '+ ' + nameOf[v]), mk('small', '', n ? n + (n === 1 ? ' kill' : ' kills') : 'next door')); b.addEventListener('click', () => { C.sys.push(v); render2(); }); nc.append(b); }
  $('nxLab').hidden = nc.hidden = !list.length;
  $('t0t').textContent = hh(C.t0); $('t0t').prepend(mk('small', '', 'Start · ' + dd(C.t0))); $('t1t').textContent = hh(C.t1); $('t1t').prepend(mk('small', '', 'End · ' + dd(C.t1)));
  const ok = C.t1 > C.t0 && C.t1 - C.t0 <= MAXWIN && C.sys.length > 0, tot = C.sys.reduce((t, i) => t + sysCount(i), 0), e = $('s2err');
  e.hidden = ok; e.textContent = C.t1 - C.t0 > MAXWIN ? 'A report can cover at most 12 hours. Move the start or the end in.' : 'Pick at least one system and keep the end after the start.';
  $('s2sub').textContent = tot + ' kill' + (tot === 1 ? '' : 's') + ' of ours in ' + C.sys.length + ' system' + (C.sys.length === 1 ? '' : 's') + ' · ' + hh(C.t0) + '–' + hh(C.t1) + ' EVE';
  const a = $('build'); a.setAttribute('aria-disabled', String(!ok)); a.href = ok ? 'report.html?br=' + C.t0 + '-' + C.t1 + '-' + C.sys.map((i) => idOf[i]).join('.') + (C.all ? '&all=1' : '') : '#';
  sides();
}
function addSug() {
  const q = $('addIn').value.trim().toLowerCase(), box = $('sug'); box.textContent = ''; if (!q) return; const bare = (t) => t.toLowerCase().replace(/[\s-]+/g, ''), b = bare(q); if (!b) return;
  const hit = []; for (let i = 0; i < nameOf.length && hit.length < 8; i++) if (!C.sys.includes(i) && (nameOf[i].toLowerCase().startsWith(q) || bare(nameOf[i]).startsWith(b))) hit.push(i);
  for (let i = 0; i < nameOf.length && hit.length < 8; i++) if (!C.sys.includes(i) && !hit.includes(i) && (nameOf[i].toLowerCase().includes(q) || bare(nameOf[i]).includes(b))) hit.push(i);
  for (const i of hit) { const li = mk('li'), b = mk('button', '', nameOf[i]); b.type = 'button'; b.addEventListener('click', () => { C.sys.push(i); $('addIn').value = ''; box.textContent = ''; render2(); }); li.append(b); box.append(li); }
}
/* sides: who is us, who is them, worked out from who shot whom (same rule as the report page) */
const gOf = (corp, alli) => alli || (corp >= 2000000 ? corp : 0);
function sidesOf(kills, ours) {
  const side = new Map(), fA = new Map(), eA = new Map(), all = new Set(), isA = (g) => g === ours, inc = (m, g) => m.set(g, (m.get(g) || 0) + 1);
  for (const k of kills) { const vg = gOf(k.v[1], k.v[2]), ag = [...new Set(k.a.map((x) => gOf(x[1], x[2])).filter(Boolean))]; if (vg) all.add(vg); for (const g of ag) all.add(g);
    if (vg && isA(vg)) for (const g of ag) if (!isA(g)) inc(eA, g); if (ag.some(isA)) { if (vg && !isA(vg)) inc(eA, vg); for (const g of ag) if (!isA(g)) inc(fA, g); } }
  for (const g of all) { if (isA(g)) side.set(g, 'A'); else if ((eA.get(g) || 0) > (fA.get(g) || 0)) side.set(g, 'B'); else if ((fA.get(g) || 0) > (eA.get(g) || 0)) side.set(g, 'A'); }
  return { side, eA };
}
async function loadFull() {
  const need0 = C.t0 - 60, need1 = C.t1 + 60; if (C.full && C.fullFrom <= need0 && C.fullTo >= need1) return; if (C.fullBusy) return;
  C.fullBusy = true; const f = C.f, from = Math.max(need0 - 3600, need1 - MAXWIN), to = need1 + 3600;
  try {
    if (need1 - need0 > MAXWIN) throw new Error('window too long');
    const u = (CFG.intelUrl || '').replace(/\/$/, ''), j = await jget(u + '/api/v1/ours/full?from=' + from + '&to=' + Math.min(to, from + MAXWIN));
    if (C.f === f) { C.full = Array.isArray(j.kills) ? j.kills : []; C.fullFrom = from; C.fullTo = Math.min(to, from + MAXWIN); ALLI = +j.alliance || ALLI; }
  } catch (_) { if (C.f === f) { C.full = null; C.fullFrom = C.fullTo = 0; C.fullFail = true; } }
  C.fullBusy = false; if (C.f) sides(); /* another fight was opened meanwhile: this asks for that one */
}
async function sides() {
  const box = $('sides'); if (!C.full) { box.textContent = C.fullFail ? 'The sides could not be worked out (the intel server did not answer). The report will still work them out.' : 'Working out the sides…'; if (!C.fullBusy && !C.fullFail) loadFull(); return; }
  const set = new Set(C.sys.map((i) => idOf[i])), kills = C.full.filter((k) => set.has(+k.s) && inWin(k.t));
  if (!kills.length) { box.textContent = 'No kills of ours in these systems and times.'; return; }
  const { side, eA } = sidesOf(kills, ALLI), foes = [...side].filter((x) => x[1] === 'B').map((x) => x[0]).sort((a, b) => (eA.get(b) || 0) - (eA.get(a) || 0)).slice(0, 3), want = [ALLI, ...foes].filter((x) => x && !C.names.has(x)), mySeq = ++C.side;
  if (want.length) { try { const r = await fetch(ESI + '/universe/names/', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(want) }); if (r.ok) for (const x of await r.json()) C.names.set(+x.id, x.name); } catch (_) { /* names are a nicety */ } if (mySeq !== C.side) return; }
  const nm = (id) => C.names.get(id) || 'Alliance ' + id, allFoes = [...side].filter((x) => x[1] === 'B').length;
  box.textContent = (ALLI ? nm(ALLI) : 'Us') + '  vs  ' + (foes.length ? foes.map(nm).join(', ') + (allFoes > foes.length ? ' and ' + (allFoes - foes.length) + ' more' : '') : 'nobody found on the other side') + ' · ' + kills.length + ' killmails';
}
let tmr = 0;
function shift(which, d) { const t = which ? C.t1 : C.t0; if (which) C.t1 = t + d; else C.t0 = t + d; render2(); clearTimeout(tmr); tmr = setTimeout(loadFull, 700); }
