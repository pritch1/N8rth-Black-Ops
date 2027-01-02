/* offers: roBombTake, roBombBuild, roBombVal, roBombsAt, roBombNow, roBombTag, roBombMark, roBombList, roBombCard, roBombWarn, roBombTip, roBombOf, RB */
/* roambomb: pilots who sit on a gate and kill with smartbombs (0.17.117): who, where, on which gate. Our intel server keeps those kills for two days (worker/bombs.js). A killmail
   says where the victim died, and zKillboard what lies nearest to that spot; EVE says where that gate stands. Within 100 km of it counts as on the gate. */
const RB = { raw: [], l: [], at: 0, t: 0, err: '', gates: new Map(), ask: new Set(), off: 0 };
const RB_GAP = 3600, RB_NEAR = 100000, RB_HOUR = 60; /* an hour of quiet ends a camp; metres; minutes in which a camp is marked in every view */
const rbIsGate = (n) => n >= 50000000 && n < 60000000;
function roBombTake(j) { /* [kill, time (s), system, what is nearest, x, y, z, victim, his ship, worth in millions, pilots, [[pilot, ship, corporation, alliance], ...]] */
  RB.raw = (Array.isArray(j.rows) ? j.rows : []).filter((r) => Array.isArray(r) && r.length >= 12 && r.slice(0, 11).every(Number.isFinite) && Array.isArray(r[11]) && idById.get(r[2]) !== undefined); RB.at = +j.at || Date.now(); RB.err = ''; roBombBuild();
}
function roBombBuild() { /* kills at one spot without an hour of quiet between them are one camp */
  const blue = blueAlliances(), corps = new Set(IN.cfg.blues.filter((b) => b.kind !== 'alliance').map((b) => b.id).concat(+CONFIG.corpId || 0)), open = new Map(), all = [];
  if (!RB.gates.size) { const g = readJson('nbo.gates'); if (g && typeof g === 'object') for (const [k, v] of Object.entries(g)) if (rbIsGate(+k) && Array.isArray(v) && v.length === 4 && v.every(Number.isFinite)) RB.gates.set(+k, v); }
  RB.off = 0;
  for (const r of RB.raw.slice().sort((a, b) => a[1] - b[1])) {
    const by = r[11].filter((p) => Array.isArray(p) && +p[0] > 0 && !(p[3] && blue.has(+p[3])) && !(p[2] && corps.has(+p[2]))), i = idById.get(r[2]); if (!by.length || (sHigh[i] && !(RO.edge || [])[i])) continue;
    if (!rbIsGate(r[3])) { RB.off++; continue; } const g = RB.gates.get(r[3]); if (!g) { rbGate(r[3]); continue; } if (Math.hypot(r[4] - g[1], r[5] - g[2], r[6] - g[3]) > RB_NEAR) { RB.off++; continue; }
    let c = open.get(r[3]); if (!c || r[1] - c.b > RB_GAP) { const to = idById.get(g[0]); c = { i, to: to === undefined ? -1 : to, gate: r[3], a: r[1], b: r[1], n: 0, pods: 0, isk: 0, top: 0, topIsk: 0, pil: new Map() }; open.set(r[3], c); all.push(c); }
    c.b = r[1]; c.n++; c.isk += r[9]; if (r[8] === 670 || r[8] === 33328) c.pods++; if (r[9] > c.topIsk) { c.top = r[8]; c.topIsk = r[9]; }
    for (const p of by) { const o = c.pil.get(+p[0]) || { id: +p[0], n: 0 }; o.n++; o.ship = +p[1] || 0; o.corp = +p[2] || 0; o.ally = +p[3] || 0; c.pil.set(o.id, o); }
  }
  for (const c of all) c.who = [...c.pil.values()].sort((a, b) => b.n - a.n); RB.l = all.sort((a, b) => b.b - a.b);
}
function rbGate(id) { /* where a gate stands and where it leads; kept in this browser, gates do not move */
  if (RB.ask.has(id) || RB.ask.size > 60) return; RB.ask.add(id);
  esiJson('/universe/stargates/' + id, { headers: { Accept: 'application/json' } }).then((j) => {
    const p = (j && j.position) || {}, v = [+(j && j.destination && j.destination.system_id), p.x, p.y, p.z].map(Number); if (!v.every(Number.isFinite)) return;
    RB.gates.set(id, v); store.set('nbo.gates', JSON.stringify(Object.fromEntries([...RB.gates].slice(-500)))); roBombBuild(); if (RO.on) { roAll(); invalidate(); }
  }).catch(() => { setTimeout(() => RB.ask.delete(id), 60000); });
}
const rbMins = (c) => roMins(c.b), rbIn = (h) => RB.l.filter((c) => rbMins(c) < h * 60);
const roBombsAt = (i, h) => rbIn(h || 48).filter((c) => c.i === i), roBombNow = (i) => roBombsAt(i, RB_HOUR / 60);
const roBombOf = (id) => RB.l.filter((c) => c.pil.has(id)); /* where one pilot did it, newest first */
const rbTo = (c) => (c.to >= 0 ? 'gate to ' + sName[c.to] : 'a gate'), rbWhen = (c) => { const m = rbMins(c); return m < 20 ? 'Now, ' + (m < 1 ? 'just died' : 'last ' + m + ' min ago') : roAge(m) + ' ago'; };
const rbWho = (c, n) => c.who.slice(0, n).map((p) => kbName(p.id, 'Pilot…') + (p.ship ? ' in a ' + kbName(p.ship, 'ship') : '')).join(', ') + (c.who.length > n ? ' and ' + (c.who.length - n) + ' more' : '');
const rbDied = (c) => { const s = c.n - c.pods, l = []; if (s) l.push(s + (s === 1 ? ' ship' : ' ships')); if (c.pods) l.push(c.pods + (c.pods === 1 ? ' pod' : ' pods')); return l.join(' and '); };
function roBombVal(i) { const l = roBombsAt(i, +RO.cfg.bomb); if (!l.length) return null; const g = new Set(l.map((c) => c.gate)).size; return [l.reduce((n, c) => n + c.n, 0), (g > 1 ? g + ' gates' : l[0].to >= 0 ? 'to ' + sName[l[0].to] : 'gate') + ' · ' + roAge(rbMins(l[0])), rbMins(l[0])]; }

/* ---------- the sign: an orange burst ---------- */
const RB_BURST = Array.from({ length: 8 }, (_, k) => [Math.cos(k * Math.PI / 4), Math.sin(k * Math.PI / 4)]);
function roBombMark(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, 6.2832); c.fillStyle = '#ff8a1f'; c.fill(); c.lineWidth = 1.4; c.strokeStyle = '#1a0d02'; c.stroke(); c.beginPath(); for (const [a, b] of RB_BURST) { c.moveTo(x + a * r * 0.3, y + b * r * 0.3); c.lineTo(x + a * r * 0.76, y + b * r * 0.76); } c.lineWidth = Math.max(1.3, r * 0.2); c.strokeStyle = '#1a0d02'; c.stroke(); }
function roBombTag(i) { /* the same sign beside a system's name */
  const l = roBombNow(i); if (!l.length) return null; const s = el('span', 'rcap bomb'), v = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); v.setAttribute('viewBox', '-10 -10 20 20'); p.setAttribute('d', RB_BURST.map(([a, b]) => 'M' + (a * 3).toFixed(1) + ' ' + (b * 3).toFixed(1) + 'L' + (a * 8).toFixed(1) + ' ' + (b * 8).toFixed(1)).join('')); v.append(p); s.append(v);
  s.title = roBombTip(l[0]); s.setAttribute('role', 'img'); s.setAttribute('aria-label', s.title); return s;
}
const roBombTip = (c) => 'Smartbombs on the ' + rbTo(c) + ', ' + roAge(rbMins(c)) + (rbMins(c) < 1 ? '' : ' ago') + ': ' + rbWho(c, 3);
function roBombWarn(me) { /* on a gate of the system you are in, or on the other side of one of them, in the last hour */
  if (me < 0) return []; if (!ADJ.s) buildAdj(); const next = new Set(ADJ.l.slice(ADJ.s[me], ADJ.s[me + 1]));
  return rbIn(RB_HOUR / 60).filter((c) => c.i === me || (c.to === me && next.has(c.i))).map((c) => { const p = el('p', 'rwarn bomb', c.i === me ? roBombTip(c) + '.' : 'Smartbombs on the other side of your gate to ' + sName[c.i] + ', ' + roAge(rbMins(c)) + (rbMins(c) < 1 ? '' : ' ago') + ': ' + rbWho(c, 3) + '.'); return p; });
}

/* ---------- the list and the card ---------- */
function roBombCard(c) {
  const d = el('div', 'rwar bomb' + (rbMins(c) < 20 ? ' on' : '')), h = el('div', 'rl'), u = el('ul', 'rkl'), t = rbTo(c); h.append(el('b', '', t[0].toUpperCase() + t.slice(1)), el('span', 'here', rbWhen(c)));
  d.append(h, el('p', '', rbDied(c) + ' killed with smartbombs, ' + roIsk(c.isk) + '. ' + new Date(c.a * 1000).toISOString().slice(11, 16) + ' to ' + new Date(c.b * 1000).toISOString().slice(11, 16) + ' EVE.'));
  for (const p of c.who.slice(0, 8)) { const b = btn('two', undefined, () => plOpen(p.id)), li = el('li'), org = p.ally || p.corp; b.append(el('span', 's', kbName(p.id, 'Pilot…')), el('span', 'rtag', p.n + (p.n === 1 ? ' kill' : ' kills')), el('span', 'w', [p.ship ? kbName(p.ship, 'ship') : '', org ? kbName(org, '') : ''].filter(Boolean).join(', '))); li.append(b); u.append(li); }
  d.append(u); if (c.who.length > 8) d.append(el('p', '', 'And ' + (c.who.length - 8) + ' more.')); return d;
}
function roBombList() {
  const c = RO.cfg, near = c.sort === 'near', far = (x) => { const d = roFar(x.i); return d < 0 ? 999 : d; }, all = rbIn(+c.bomb), o = [roHead('Smartbombs on gates', all.length ? String(all.length) : ''), roSeg([['new', 'Newest'], ['near', 'Nearest']], near ? 'near' : 'new', (k) => { roCfg({ sort: k }); roPanel(); })];
  if (near) all.sort((a, b) => far(a) - far(b) || b.b - a.b);
  if (!all.length) o.push(el('p', 'sub', RB.err && !RB.at ? 'They could not be loaded (' + RB.err + ').' : !RB.at ? 'Loading…' : 'Nobody was killed by smartbombs on a gate in low or null in this time.'));
  else { const u = el('ul', 'rkl'); for (const x of all.slice(0, 40)) { const on = rbMins(x) < 20, b = btn(on ? 'two on' : 'two', undefined, () => roPick(x.i)), li = el('li'); b.append(el('span', 's', sName[x.i] + ', ' + rbTo(x)), el('span', 'rtag' + (on ? ' on live' : ''), rbWhen(x)), el('span', 'w', rbDied(x) + (roAway(x.i) ? ', ' + roAway(x.i) : '') + '. ' + rbWho(x, 3))); li.append(b); u.append(li); } o.push(u); }
  o.push(el('p', 'sub', 'From public killmails: somebody died to a smartbomb within 100 km of the gate. A camp that killed nobody is not here, and a kill takes 2 to 4 minutes to come in.' + (RB.off ? ' ' + RB.off + ' smartbomb kills away from gates are left out.' : ''))); return o;
}
