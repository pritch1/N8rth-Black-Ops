/* offers: PK, plNodes, plOpen, plAsk, plPage */
/* pilots: who is this (0.17.117)? Names from Local, or one name, each pilot a tab with his details. The names go to EVE for the corporations (opRead in ops.js); the numbers and
   the last kills and losses come from zKillboard and EVE, read by this browser; capital pilots and smartbombers from our own lists. */
const PK = { sel: 0, extra: new Map(), rec: new Map(), q: null, t: 0, bad: 0, more: false, sorted: false };
const PK_MOST = 40, PK_MS = 1100, PK_LAST = 15; /* pilots looked up by themselves; zKillboard asks for one question a second; kills and losses read of one pilot */
const plDone = (id) => { const z = KB.zk.get('characterID:' + id); return z && !z.busy ? z : null; }, plStat = (id) => { const z = KB.zk.get('characterID:' + id); return (z && z.data) || null; };
const plDanger = (id) => { const d = plStat(id), v = d ? +d.dangerRatio : NaN; return Number.isFinite(v) && (+d.shipsDestroyed || 0) + (+d.shipsLost || 0) > 0 ? clamp(Math.round(v), 0, 100) : -1; };
const plWatched = (id) => OP.cfg.watch.some((w) => w.kind === 'char' && w.id === id);
function plAll() { /* the pilots of the last look-up who are not blue, and those opened by name from elsewhere */
  const L = OP.local, l = L && L.kind === 'local' && L.list ? L.list.filter((p) => !p.blue) : [], had = new Set(l.map((p) => p.id)), own = (p) => (roBombOf(p.id).length ? 400 : 0) + (roPilot(p.id) ? 300 : 0) + (plWatched(p.id) ? 500 : 0) + (PK.sorted ? plDanger(p.id) : 0);
  return [...[...PK.extra.values()].filter((p) => !had.has(p.id)), ...l.map((p, k) => [p, own(p), k]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map((x) => x[0])];
}
function plShow() { if (RO.on) roPanel(); if (opIntelOpen()) renderOps(); }
const opIntelOpen = () => !$('opLocal').closest('[data-page]').hidden;
function plQueue() { /* the danger number of each, one a second; stops when zKillboard refuses */
  clearTimeout(PK.t); PK.t = 0; if (LG.state !== 'in') return; const due = plAll().slice(0, PK_MOST).find((p) => !KB.zk.has('characterID:' + p.id));
  PK.bad = [...KB.zk].filter(([k, z]) => k.startsWith('characterID:') && !z.busy && z.err).length; if (!due || PK.bad > 2) { if (!PK.sorted) { PK.sorted = true; plShow(); } return; }
  kbZk('characterID', due.id); PK.t = setTimeout(plQueue, PK_MS);
}
async function plAsk(text) { /* the names typed or pasted */
  PK.extra.clear(); PK.sel = 0; PK.more = PK.sorted = false; $('opPaste').value = text; await opRead(); const L = OP.local; if (!L || L.kind !== 'local' || !L.list) return; if (L.list.length && L.list.every((p) => p.blue)) for (const p of L.list.slice(0, 5)) PK.extra.set(p.id, p); /* only blues asked for: then show them */
  for (const [k, z] of KB.zk) if (k.startsWith('characterID:') && z.err) KB.zk.delete(k); const f = plAll()[0]; if (f) plPick(f.id); plQueue();
}
function plPick(id) { PK.sel = id; plRead(id); plShow(); }
async function plOpen(id) { /* a pilot named somewhere else on the map */
  const same = () => PK.extra.has(id); RO.look = true; if (!plAll().some((p) => p.id === id)) { PK.extra.set(id, { id, name: kbName(id, 'Pilot…'), corp: 0, ally: 0 }); opPost2('/characters/affiliation', [id]).then((a) => { const x = (a || [])[0]; if (x && same()) { PK.extra.set(id, { id, name: '', corp: +x.corporation_id || 0, ally: +x.alliance_id || 0 }); plShow(); } }).catch(() => { /* without his corporation */ }); }
  setPanelOpen(true); plPick(id); roAll(); rpEl.body.scrollTop = 0; if (!KB.zk.has('characterID:' + id)) kbZk('characterID', id);
}
function plRead(id) { /* how old he is, and his last kills and losses: whole killmails from EVE, so what he flew is certain */
  const h = PK.rec.get(id); if (h && (h.busy || Date.now() - h.at < (h.err ? 60000 : 900000))) return; const r = { busy: true, at: Date.now(), l: [], err: '', born: 0, sec: null }; PK.rec.set(id, r); if (PK.rec.size > 60) PK.rec.delete(PK.rec.keys().next().value);
  const get = { headers: { Accept: 'application/json' } }, who = esiJson('/characters/' + id, get).then((c) => { r.born = Date.parse(c.birthday) || 0; r.sec = Number.isFinite(c.security_status) ? c.security_status : null; }).catch(() => { /* not known */ });
  const kills = fetch('https://zkillboard.com/api/characterID/' + id + '/', get).then((x) => { if (!x.ok) throw new Error('HTTP ' + x.status); return x.json(); }).then(async (j) => {
    const refs = (Array.isArray(j) ? j : []).filter((x) => x && x.killmail_id && x.zkb && /^[0-9a-f]{40}$/.test(x.zkb.hash)).sort((a, b) => b.killmail_id - a.killmail_id).slice(0, PK_LAST);
    for (let k = 0; k < refs.length; k += 5) for (const [x, d] of await Promise.all(refs.slice(k, k + 5).map((x) => esiJson('/killmails/' + (+x.killmail_id) + '/' + x.zkb.hash, get).then((d) => [x, d]).catch(() => [x, null])))) {
      if (!d || !d.victim) continue; const A = Array.isArray(d.attackers) ? d.attackers : [], lost = +d.victim.character_id === id, me = lost ? d.victim : A.find((a) => +a.character_id === id); if (!me) continue; const i = idById.get(+d.solar_system_id);
      r.l.push({ id: +d.killmail_id, t: Math.floor(Date.parse(d.killmail_time) / 1000), i: i === undefined ? -1 : i, lost, ship: +me.ship_type_id || 0, prey: +d.victim.ship_type_id || 0, isk: (+x.zkb.totalValue || 0) / 1e6, n: A.filter((a) => a.character_id).length });
    }
  }).catch((e) => { r.err = String((e && e.message) || e); });
  Promise.all([who, kills]).then(() => { r.busy = false; r.at = Date.now(); r.l.sort((a, b) => b.t - a.t); plShow(); });
}
/* ---------- what you see ---------- */
const plTone = (d) => (d < 0 ? '' : d >= 67 ? ' hi' : d >= 34 ? ' mid' : ' lo');
function plTab(p) {
  const d = plDanger(p.id), bomb = roBombOf(p.id).length, b = btn('pltab' + (bomb ? ' bomb' : plTone(d)), undefined, () => plPick(p.id)), i = el('img'), cap = roPilot(p.id); i.src = portraitUrl(p.id, 64); i.alt = ''; i.width = i.height = 28; i.loading = 'lazy'; i.referrerPolicy = 'no-referrer'; i.addEventListener('error', () => { i.style.visibility = 'hidden'; });
  b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(p.id === PK.sel)); const z = KB.zk.get('characterID:' + p.id);
  b.append(i, el('b', '', p.name || kbName(p.id, 'Pilot…')), el('span', '', bomb ? 'Smartbomber' : cap ? 'Capital pilot' : d >= 0 ? 'danger ' + d + '%' : z && z.busy ? '…' : plDone(p.id) ? 'nothing known' : '')); return b;
}
const plCount = (l) => { const m = new Map(); for (const k of l) m.set(k, (m.get(k) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
function plCard(p) {
  const o = [], id = p.id, d = plStat(id), r = PK.rec.get(id) || { l: [], busy: true }, dg = plDanger(id), z = KB.zk.get('characterID:' + id), h = el('div', 'plhd'), i = el('img'), w = el('div'), org = [p.corp, p.ally].filter(Boolean).map((x) => kbName(x, '…')), cap = roPilot(id), bombs = roBombOf(id), num = (v) => (Number.isFinite(+v) ? (+v).toLocaleString('en-GB') : '–');
  i.src = portraitUrl(id, 128); i.alt = ''; i.width = i.height = 56; i.referrerPolicy = 'no-referrer'; w.append(el('b', '', p.name || kbName(id, 'Pilot…')), el('span', '', org.join(', ') || (p.corp ? '' : 'Corporation not known')), el('span', '', [r.born ? 'Since ' + new Date(r.born).getUTCFullYear() + (Date.now() - r.born < 180 * 86400000 ? ', a new character' : '') : '', r.sec !== null && r.sec !== undefined ? 'security ' + r.sec.toFixed(1) : ''].filter(Boolean).join(', '))); h.append(i, w); o.push(h);
  for (const c of bombs.slice(0, 3)) { const b = btn('rwarn bomb', 'Smartbombs in ' + sName[c.i] + ' on the ' + (c.to >= 0 ? 'gate to ' + sName[c.to] : 'gate') + ', ' + roAge(roMins(c.b)) + (roMins(c.b) < 1 ? '' : ' ago') + ', ' + c.pil.get(id).n + (c.pil.get(id).n === 1 ? ' kill' : ' kills') + '.', () => { RO.look = false; if (!RO.on) roShow(true); roPick(c.i); }); o.push(b); }
  if (cap) o.push(btn('rwarn cap', 'Kills with a capital: ' + kbName(cap.ships[0][0]) + ', ' + cap.b.length + (cap.b.length === 1 ? ' time' : ' times') + ' in 30 days. Show what he goes for.', () => { RO.look = false; if (!RO.on) roShow(true); roPickPilot(id); }));
  o.push(roNums([[dg < 0 ? '–' : dg + '%', 'danger'], [d ? num(d.shipsDestroyed) : '–', 'ships killed'], [d ? num(d.shipsLost) : '–', 'ships lost']]));
  if (!z || (z.busy && !d)) o.push(el('p', 'sub', 'Asking zKillboard…')); else if (!d) o.push(el('p', 'sub', 'zKillboard did not answer (' + (z.err || 'empty') + '): no numbers.'));
  const g = d ? +d.gangRatio : NaN, l = r.l, solo = l.filter((x) => !x.lost && x.n === 1).length, kl = l.filter((x) => !x.lost); if (Number.isFinite(g)) o.push(el('p', 'sub', g >= 80 ? 'Nearly always with others (' + g + '% of the kills).' : g >= 50 ? 'Mostly with others (' + g + '% of the kills).' : 'Often alone (' + (100 - g) + '% of the kills).'));
  if (l.length) {
    o.push(roHead('Flew lately', 'last ' + l.length)); const f = el('p', 'rtags'); for (const [s, c] of plCount(l.map((x) => x.ship).filter((s) => s && s !== 670 && s !== 33328)).slice(0, 6)) f.append(el('span', 'rtag big', kbName(s, 'ship') + (c > 1 ? ' ×' + c : ''))); o.push(f);
    if (kl.length) o.push(el('p', 'sub', solo ? solo + ' of the last ' + kl.length + ' kills alone.' : 'None of the last ' + kl.length + ' kills alone.'));
    const at = plCount(l.map((x) => x.i).filter((x) => x >= 0)).slice(0, 4); if (at.length) { const t = el('p', 'rtags'); for (const [s, c] of at) { const b = btn('rtag', sName[s] + (c > 1 ? ' ×' + c : '') + (roAway(s) ? ', ' + roAway(s) : ''), () => { RO.look = false; if (RO.on) roPick(s); else focusSystem(s); }); t.append(b); } o.push(roHead('Where'), t); }
    o.push(roHead('Last kills and losses')); const u = el('ul', 'rkl'); for (const x of l.slice(0, 8)) { const li = el('li', 'row2 three'); li.append(el('span', 'a', roAge(roMins(x.t))), el('span', 's ' + (x.lost ? 'ls' : 'kl'), (x.lost ? 'Lost ' : 'Killed ') + kbName(x.prey, 'a structure') + (x.isk >= 1 ? ', ' + roIsk(x.isk) : '')), roSize(x.n), el('span', 'w', (x.i >= 0 ? sName[x.i] : 'Wormhole space') + (x.lost ? '' : x.ship ? ', in a ' + kbName(x.ship, 'ship') : ''))); u.append(li); } o.push(u);
  } else o.push(el('p', 'sub', r.busy ? 'Reading the last kills and losses…' : r.err ? 'The last kills could not be read from zKillboard (' + r.err + ').' : 'No kills or losses on record.'));
  const t = el('div', 'rtwo'), a = el('a', 'btn', 'zKillboard'); a.href = 'https://zkillboard.com/character/' + id + '/'; a.target = '_blank'; a.rel = 'noopener noreferrer'; t.append(btn('btn' + (plWatched(id) ? '' : ' pri'), plWatched(id) ? 'Watched' : 'Watch this pilot', () => { opWatch('char', id, p.name || kbName(id)); plShow(); }), a); o.push(t); return o;
}
function plNodes() { /* the tabs, and the card of the one that is open */
  const L = OP.local, l = plAll(), o = []; if (L && L.kind === 'local') { if (L.busy) return [el('p', 'sub', 'Asking EVE about ' + L.n + (L.n === 1 ? ' name…' : ' names…'))]; if (L.err) o.push(el('p', 'sub', L.err)); else if (L.list) { const blue = L.list.filter((p) => p.blue).length; o.push(el('p', 'sub', L.found + (L.found === 1 ? ' pilot' : ' pilots') + ', ' + blue + ' blue' + (L.missing ? ', ' + L.missing + ' names not known' : '') + '.')); } }
  if (!l.length) return o; const t = el('div', 'pltabs'), show = PK.more ? l : l.slice(0, PK_MOST), s = l.find((p) => p.id === PK.sel); t.setAttribute('role', 'tablist'); t.setAttribute('aria-label', 'Pilots'); for (const p of show) t.append(plTab(p)); o.push(t);
  if (l.length > show.length) o.push(btn('btn', 'Show ' + (l.length - show.length) + ' more', () => { PK.more = true; plShow(); })); if (s) { const c = el('div', 'plcard'); c.append(...plCard(s)); o.push(c); } return o;
}
function plGroups() { const L = OP.local, l = [], g = L && L.kind === 'local' && L.groups ? L.groups.filter((x) => !x.blue).slice(0, 6) : []; if (!g.length || L.found < 2) return l; const u = el('ul', 'rkl'); for (const x of g) { const li = el('li', 'row2'); li.append(el('span', 's', x.name), el('span', 'rtag', x.pilots.length === 1 ? '1 pilot' : x.pilots.length + ' pilots')); u.append(li); } return [roHead('Who they fly for'), u]; }
function plPage() { /* the panel of the ROAM view when Pilots is on */
  const o = [roHead('Pilot look-up')], t = el('textarea'); t.id = 'roPaste'; t.rows = 3; t.placeholder = 'One name, or everyone in Local: click in the member list, Ctrl+A, Ctrl+C, and paste here'; t.setAttribute('aria-label', 'Pilot names'); t.value = PK.q || ''; t.addEventListener('input', () => { PK.q = t.value; });
  const two = el('div', 'rtwo'); two.append(btn('btn pri', 'Look up', async () => { PK.q = t.value; t.blur(); if (!PK.q.trim()) return; await plAsk(PK.q); if (RO.on) roPanel(); }), btn('btn', 'Clear', () => { PK.q = ''; PK.sel = 0; PK.extra.clear(); OP.local = null; const e = $('roPaste'); if (e) { e.value = ''; e.blur(); } plShow(); })); o.push(t, two, ...plNodes(), ...plGroups());
  o.push(el('p', 'sub', 'Danger is zKillboard\'s own number: how much of a pilot\'s record is kills, not losses. Nobody in the game sees that you looked.')); return o;
}
