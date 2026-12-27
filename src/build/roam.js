/* Follow a roam: the pilots, the time, and the link of their report. */
/* ---------- 0.17.48: Follow me (roam report) ---------- */
const FM = { pil: new Map(), full: null, key: '', busy: false, tmr: 0 };
function myChars() { /* the characters logged in on the map on this device: names and IDs only, never their keys */
  const out = new Map(); const rd = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (_) { return null; } };
  const a = rd('nbo.auth'); if (a && +a.id > 0) out.set(+a.id, String(a.name || 'Pilot').slice(0, 40));
  const alts = rd('nbo.alts'); if (Array.isArray(alts)) for (const x of alts) if (x && +x.id > 0) out.set(+x.id, String(x.name || 'Pilot').slice(0, 40));
  return out;
}
function fmWin() { const d = $('fmD').value, a = $('fmA').value, b = $('fmB').value; if (!d || !a || !b) return null; const t0 = Date.parse(d + 'T' + a + ':00Z') / 1000; let t1 = Date.parse(d + 'T' + b + ':00Z') / 1000; if (!(t0 > 0) || !(t1 > 0)) return null; if (t1 <= t0) t1 += 86400; return [t0, t1]; }
function fmSetWin(t0, t1) { const iso = (t) => new Date(t * 1000).toISOString(); $('fmD').value = iso(t0).slice(0, 10); $('fmA').value = iso(t0).slice(11, 16); $('fmB').value = iso(t1).slice(11, 16); }
function fmRender() {
  const box = $('fmPil'); box.textContent = '';
  for (const [id, name] of FM.pil) { const c = mk('span', 'pl'); c.append(mk('span', '', name)); const x = mk('button', '', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Remove ' + name); x.addEventListener('click', () => { FM.pil.delete(id); fmRender(); }); c.append(x); box.append(c); }
  const mine = $('fmMine'); mine.textContent = '';
  for (const [id, name] of myChars()) { if (FM.pil.has(id)) continue; const b = mk('button', 'pl me', '+ ' + name); b.type = 'button'; b.addEventListener('click', () => { FM.pil.set(id, name); fmRender(); }); mine.append(b); }
  const w = fmWin(), e = $('fmErr'), a = $('fmBuild'), ok = !!w && FM.pil.size > 0 && w[1] - w[0] <= MAXWIN;
  e.hidden = !w || w[1] - w[0] <= MAXWIN; e.textContent = 'A roam report can cover at most 12 hours.';
  a.setAttribute('aria-disabled', String(!ok)); a.href = ok ? 'report.html?roam=' + Math.floor(w[0]) + '-' + Math.floor(w[1]) + '-' + [...FM.pil.keys()].join('.') : '#';
  clearTimeout(FM.tmr); if (ok) FM.tmr = setTimeout(fmCount, 800); else $('fmFound').textContent = FM.pil.size ? '' : 'Add at least one pilot.';
}
async function fmCount() { /* how much the report will find: one read of our server for the window, then counted here */
  const w = fmWin(); if (!w || !FM.pil.size) return; const key = Math.floor(w[0]) + '-' + Math.floor(w[1]), f = $('fmFound');
  if (FM.key !== key) { f.textContent = 'Looking…'; try { const u = (CFG.intelUrl || '').replace(/\/$/, ''), j = await jget(u + '/api/v1/ours/full?from=' + (Math.floor(w[0]) - 60) + '&to=' + (Math.floor(w[1]) + 60)); /* the same 1 minute either side as the report */ FM.full = Array.isArray(j.kills) ? j.kills : []; FM.key = key; } catch (e) { f.textContent = 'Could not count (the intel server did not answer). The report will still try.'; return; } }
  const who = new Set(FM.pil.keys()), ks = FM.full.filter((k) => k && k.v && Array.isArray(k.a) && (who.has(+k.v[0]) || k.a.some((x) => who.has(+x[0])))), lost = ks.filter((k) => who.has(+k.v[0])).length, sys = new Set(ks.map((k) => +k.s));
  f.innerHTML = ''; if (!ks.length) { f.textContent = 'No kills or losses of these pilots in that time.'; return; }
  f.append(mk('b', '', (ks.length - lost) + ' killed'), document.createTextNode(' · '), mk('i', '', lost + ' lost'), document.createTextNode(' · ' + sys.size + ' system' + (sys.size === 1 ? '' : 's') + ': ' + [...sys].slice(0, 4).map((x) => (byId.has(x) ? nameOf[byId.get(x)] : x)).join(', ') + (sys.size > 4 ? '…' : '')));
}
async function fmAddNames() { /* names -> character IDs at EVE */
  const lines = $('fmNames').value.split(/\r?\n/).map((l) => l.split('\t')[0].replace(/\s*\(.*\)\s*$/, '').trim()).filter((l) => l.length >= 3 && l.length <= 37), want = [...new Set(lines)].slice(0, 60), e = $('fmNErr');
  if (!want.length) { e.hidden = false; e.textContent = 'Paste pilot names, one per line.'; return; }
  try { const r = await fetch(ESI + '/universe/ids/', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(want) }); if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json();
    const got = Array.isArray(j.characters) ? j.characters : []; for (const c of got) if (FM.pil.size < 60) FM.pil.set(+c.id, String(c.name)); const miss = want.filter((n) => !got.some((c) => String(c.name).toLowerCase() === n.toLowerCase()));
    $('fmNames').value = miss.join('\n'); e.hidden = !miss.length; e.textContent = miss.length ? 'EVE does not know ' + miss.length + ' of these names (left in the box): ' + miss.slice(0, 5).join(', ') + (miss.length > 5 ? '…' : '') : '';
  } catch (x) { e.hidden = false; e.textContent = 'EVE could not be asked for the names (' + (x.message || x) + ').'; }
  fmRender();
}
function fmOpen() {
  if (!FM.pil.size) for (const [id, name] of myChars()) { FM.pil.set(id, name); break; } /* "follow me": start with the character logged in on the map */
  const w = win(); if (w && $('fA').value && $('fB').value) fmSetWin(w[0], w[1]); else if (!fmWin()) { const n = Math.floor(Date.now() / 1000); fmSetWin(n - 3 * 3600, n); }
  show('s3'); fmRender();
}
