/* offers: roCapTake, roCapBuild, roCapVal, roPilots, roPilot, roPilotList, roPilotCard, roPickPilot, roPilotRow, roSays, roSeen, roBitesHere, RC */
/* roamcap: pilots who bite with a capital ship (0.17.114), out of public killmails: who, in what, what they went for, when and where. For Hunters, FCs and Admins; the server
   says who may see it. Only a fight in which somebody died leaves a trace, so this is what they have done, never what they will do. */
const RO_CLASS = ['Frigates', 'Destroyers', 'Cruisers', 'Battlecruisers', 'Battleships', 'Haulers', 'Miners', 'Capitals'];
const RO_OF = Object.fromEntries(Object.entries({
  0: 'Frigate,Assault Frigate,Interceptor,Covert Ops,Stealth Bomber,Electronic Attack Ship,Expedition Frigate,Logistics Frigate,Prototype Exploration Ship,Corvette,Shuttle', 1: 'Destroyer,Interdictor,Tactical Destroyer,Command Destroyer',
  2: 'Cruiser,Heavy Assault Cruiser,Heavy Interdiction Cruiser,Force Recon Ship,Combat Recon Ship,Logistics,Strategic Cruiser,Flag Cruiser', 3: 'Combat Battlecruiser,Attack Battlecruiser,Command Ship,Expedition Command Ship', 4: 'Battleship,Marauder,Black Ops',
  5: 'Hauler,Deep Space Transport,Blockade Runner,Freighter,Jump Freighter', 6: 'Industrial Command Ship,Capital Industrial Ship,Mining Barge,Exhumer', 7: 'Carrier,Dreadnought,Lancer Dreadnought,Supercarrier,Titan,Force Auxiliary',
}).flatMap(([k, l]) => l.split(',').map((n) => [n, +k])));
const RC = { l: [], by: new Map(), sys: new Map(), sel: 0 };
const RO_BITE_S = 1200, RO_FEW = 5; /* kills in one system with less than 20 minutes between them are one bite; the list has who bit with at most four others */
const roClassOf = (type) => { const s = SDB.id.get(type), c = s && RO_OF[SDB.groups[s[3]]]; return c === undefined ? -1 : c; };
const roPilot = (id) => RC.by.get(id) || null, roPilots = () => RC.l;
function roCapTake(rows) { /* [kill, time (s), system, pilot (0 = none), his ship, ship lost, worth in millions, pilots on it, corporation, alliance] */
  for (const r of rows) if (Array.isArray(r) && r.length >= 10 && r.every((x) => typeof x === 'number' && x >= 0)) RO.rows.set(r[0] + ':' + r[3], r);
  const cut = Date.now() / 1000 - 30 * 86400; for (const [k, r] of RO.rows) if (r[1] < cut) RO.rows.delete(k);
  roCapBuild();
}
function roCapBuild() {
  const by = new Map(), blue = blueAlliances(), corps = new Set(IN.cfg.blues.filter((b) => b.kind !== 'alliance').map((b) => b.id).concat(+CONFIG.corpId || 0));
  for (const r of RO.rows.values()) if (r[3] && !(r[9] && blue.has(r[9])) && !(r[8] && corps.has(r[8])) && idById.get(r[2]) !== undefined) { const l = by.get(r[3]); if (l) l.push(r); else by.set(r[3], [r]); }
  RC.l = []; RC.by = new Map(); RC.sys = new Map();
  for (const [id, l] of by) {
    const o = { id, b: [], corp: 0, ally: 0 }; l.sort((a, b) => a[1] - b[1]);
    for (const r of l) {
      const c = roClassOf(r[5]); if (c < 0) continue; const i = idById.get(r[2]), p = o.b[o.b.length - 1], v = [r[5], c, r[6]]; o.corp = r[8]; o.ally = r[9];
      if (p && p.i === i && r[1] - p.end < RO_BITE_S) { p.end = r[1]; p.n = Math.max(p.n, r[7]); p.v.push(v); } else o.b.push({ i, t: r[1], end: r[1], ship: r[4], n: r[7], v: [v] });
    }
    o.few = o.b.filter((x) => x.n <= RO_FEW); if (!o.few.length) continue;
    const count = (f) => { const m = new Map(); for (const x of o.b) m.set(f(x), (m.get(f(x)) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
    o.last = o.b[o.b.length - 1]; o.ships = count((x) => x.ship); o.where = count((x) => x.i); o.hours = Array(24).fill(0); for (const x of o.b) { o.hours[new Date(x.t * 1000).getUTCHours()]++; x.v.sort((a, b) => b[2] - a[2]); }
    o.took = RO_CLASS.map((_, k) => o.b.filter((x) => x.v.some((q) => q[1] === k)).length); RC.l.push(o); RC.by.set(id, o);
    for (const [i, n] of o.where) { const s = RC.sys.get(i) || { n: 0, who: 0 }; s.n += n; s.who++; RC.sys.set(i, s); }
  }
  if (RC.sel && !RC.by.has(RC.sel)) RC.sel = 0;
}
const roBiteWord = (n) => n + (n === 1 ? ' bite' : ' bites'), roNowH = () => new Date().getUTCHours();
const roUsual = (o) => { const h = roNowH(); return o.hours[h] + o.hours[(h + 1) % 24] + o.hours[(h + 23) % 24]; }; /* bites within an hour of this time of day */
const roNowish = (o) => o.b.length > 2 && roUsual(o) > 1;
const roTook = (o) => o.took.map((c, k) => [k, c]).filter((x) => x[1]).sort((a, b) => b[1] - a[1]);
const roNearest = (o) => o.where.reduce((m, [i]) => { const d = roFar(i); return d >= 0 && d < m[0] ? [d, i] : m; }, [999, -1]);
const roSeen = (o) => { const a = roAge(roMins(o.last.t)); return a === 'now' ? 'Seen now' : 'Seen ' + a + ' ago'; };
const roWatched = (id) => OP.cfg.watch.some((w) => w.kind === 'char' && w.id === id), roBitesHere = (i) => RC.l.filter((o) => o.where.some((w) => w[0] === i));
function roCapVal(i) { /* the Capitals view of the map */
  const o = roPilot(RC.sel); if (o) { const w = o.where.find((x) => x[0] === i); return w ? [4 + w[1] * 2, roBiteWord(w[1])] : null; }
  const b = RC.sys.get(i); return b ? [b.n, b.who + (b.who === 1 ? ' pilot' : ' pilots')] : null;
}

/* ---------- the list, by what you bring ---------- */
function roPilotRow(o, sub) { const b = btn('', undefined, () => roPickPilot(o.id)), us = roNowish(o), s = el('span', 's', kbName(o.id, 'Pilot…')); if (roWatched(o.id)) s.append(el('em', '', ' watched')); b.className = 'two'; b.append(s, el('span', 'rtag' + (us ? ' on' : ''), roBiteWord(o.b.length) + (us ? ', around now' : '')), el('span', 'w', sub)); const li = el('li'); li.append(b); return li; }
const roSays = (o) => kbName(o.ships[0][0]) + '. Takes ' + roTook(o).slice(0, 2).map((x) => RO_CLASS[x[0]].toLowerCase()).join(', ') + '. ';
function roPilotList() {
  const c = RO.cfg, l = [roHead('What are you bringing?')], s = el('select'); s.id = 'roBait'; s.setAttribute('aria-label', 'What you bring as bait');
  [['-1', 'Any ship'], ...RO_CLASS.map((n, k) => [String(k), n])].forEach(([v, t]) => { const x = el('option', '', t); x.value = v; s.append(x); }); s.value = String(c.bait); s.addEventListener('change', () => { roCfg({ bait: +s.value }); roPanel(); });
  l.push(s, roSeg([['10', '10 jumps'], ['20', '20 jumps'], ['all', 'All']], c.reach, (k) => { roCfg({ reach: k }); roPanel(); }));
  if (!RO.cAt) { l.push(el('p', 'sub', 'Loading…')); return l; }
  const fit = RC.l.filter((o) => (c.bait < 0 || o.took[c.bait]) && (c.reach === 'all' || roNearest(o)[0] <= +c.reach)).map((o) => [o, (c.bait < 0 ? o.few.length : o.took[c.bait]) + (roNowish(o) ? 1.5 : 0) + (roWatched(o.id) ? 50 : 0) - Math.min(3, roMins(o.last.t) / 10080)]).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  l.push(roHead(c.bait < 0 ? 'Capital pilots who bite' : 'Have bitten ' + RO_CLASS[c.bait].toLowerCase(), String(fit.length))); if (!fit.length) l.push(el('p', 'sub', RC.l.length ? 'Nobody on record for that, this close.' : 'Nobody on record yet.'));
  const u = el('ul', 'rkl'); for (const o of fit.slice(0, 25)) { const d = roNearest(o); u.append(roPilotRow(o, roSays(o) + (d[1] >= 0 ? sName[d[1]] + ', ' + roAway(d[1]) + '. ' : '') + roSeen(o))); } l.push(u);
  if (fit.length > 25) l.push(el('p', 'sub', 'The first 25 of ' + fit.length + '.'));
  l.push(el('p', 'sub', '30 days of public killmails, without our own and blues. In the list: who bit with at most four others. "Around now": at least three bites, two of them within an hour of this time of day.')); return l;
}

/* ---------- one pilot ---------- */
function roPilotCard(o) {
  const l = [], hd = el('div', 'rl'), org = o.ally || o.corp; hd.append(el('b', '', kbName(o.id, 'Pilot…')), el('span', 'here', roSeen(o))); if (org) hd.append(el('span', 'org', kbName(org, ''))); l.push(hd);
  if (o.b.length < 3) l.push(el('p', 'rwarn', 'Only ' + roBiteWord(o.b.length) + ' on record: too few to call it a habit.'));
  l.push(roNums([[o.b.length, o.b.length === 1 ? 'bite' : 'bites'], [o.b.filter((x) => x.n === 1).length + ' of ' + o.b.length, 'alone'], [o.where.length, o.where.length === 1 ? 'system' : 'systems']]));
  const t = el('div', 'rtwo'); t.append(btn('btn pri', roWatched(o.id) ? 'Watched' : 'Watch this pilot', () => { opWatch('char', o.id, kbName(o.id)); roPanel(); }), btn('btn', 'All pilots', () => roPickPilot(0))); l.push(t);
  l.push(roHead('Flies')); const f = el('p', 'rtags'); for (const [s, c] of o.ships) f.append(el('span', 'rtag big', kbName(s) + (c > 1 ? ' ×' + c : ''))); l.push(f);
  l.push(roHead('Has taken', 'bites with one of these')); const u = el('div', 'rbars'), m = Math.max(...o.took);
  for (const [k, c] of roTook(o)) { const w = o.b.flatMap((x) => x.v.filter((q) => q[1] === k).map((q) => q[2])).sort((a, b) => a - b), r = el('div'), b = el('i'), z = el('span', 'bx'); b.style.width = c / m * 100 + '%'; z.append(b); r.append(el('span', '', RO_CLASS[k]), z, el('b', '', String(c)), el('small', '', 'about ' + roIsk(w[w.length >> 1]))); u.append(r); } l.push(u);
  l.push(roHead('When', 'EVE time, orange = this hour')); const mh = Math.max(...o.hours), hv = el('div', 'rhrs'); hv.setAttribute('role', 'img'); hv.setAttribute('aria-label', 'Bites by hour: ' + o.hours.map((c, h) => (c ? h + ':00 ' + c : '')).filter(Boolean).join(', '));
  o.hours.forEach((c, h) => { const b = el('i', h === roNowH() ? 'nw' : ''); b.style.height = (c ? 8 + c / mh * 30 : 2) + 'px'; b.title = h + ':00, ' + roBiteWord(c); hv.append(b); }); const ax = el('div', 'rhax'); for (const x of ['00', '06', '12', '18', '24']) ax.append(el('span', '', x)); l.push(hv, ax);
  l.push(roHead('Where', HO.l.length ? 'w = by wormhole' : '')); const tb = el('table', 'rgt'); for (const [i, c] of o.where.slice(0, 6)) { const w = tb.insertRow(); w.insertCell().append(...roSysName(i)); { const a = w.insertCell(); a.textContent = roAwayShort(i) === '–' ? '–' : roAwayShort(i) + ' j'; a.title = roAway(i); } w.insertCell().textContent = roBiteWord(c); w.addEventListener('click', () => roFocus(i)); } l.push(tb);
  l.push(roHead('Latest bites')); const q = el('ul', 'rkl'); for (const x of o.b.slice(-6).reverse()) { const b = btn('', undefined, () => roFocus(x.i)); b.append(el('span', 'a', roAge(roMins(x.t))), el('span', 's', kbName(x.v[0][0]) + ', ' + roIsk(x.v[0][2]) + (x.v.length > 1 ? ' and ' + (x.v.length - 1) + ' more' : '')), roSize(x.n), el('span', 'w', sName[x.i] + ', in a ' + kbName(x.ship))); const li = el('li'); li.append(b); q.append(li); } l.push(q);
  const zk = el('a', 'btn sm', 'This pilot on zKillboard'); zk.href = 'https://zkillboard.com/character/' + o.id + '/'; zk.target = '_blank'; zk.rel = 'noopener noreferrer'; l.push(zk);
  l.push(el('p', 'sub', 'Only fights where somebody died: a bite that failed leaves no trace.')); return l;
}
function roPickPilot(id) { RC.sel = id; RO.sel = -1; if (RO.cfg.v !== 'caps') roCfg({ v: 'caps' }); setPanelOpen(true); roAll(); rpEl.body.scrollTop = 0; const o = roPilot(id); if (o) roFocus(o.last.i); invalidate(); }
