/* offers: ANSI_COL, ansiOk, ansiAdj, ansiForJump, driveJumps, hopsWord, ansiNote, ansiChanged, ansiNameSplit, ansiImport, GT, computeGates, gtShown, renderGates, drawGates, bindGates */
/* gates (M15): Ansiblex bridges as free hops in routes, Ansiblex import from EVE (experimental), and the stargate route planner.
   Ansiblex rules used here (CCP, "Force Projection" dev blogs, September 2026 update; NOT yet checked in the game by this tool):
     - carriers, dreadnoughts, FAX, supercarriers and titans cannot use Ansiblex bridges; Black Ops, Jump Freighters and subcaps can;
     - an Ansiblex hop gives no jump fatigue and burns none of your fuel (it costs the bridge's capacitor; free in zone 1);
     - ASSUMED: the red (activation) timer does not stop an Ansiblex hop. Every hop is counted as 1 minute.
   Bridges are typed "A » B" in PULSE (pulse.js keeps the text and parses it into PU.ansi = [[a, b], ...]). */
const ANSI_TYPE = 35841; /* Ansiblex Jump Bridge type ID */
const ANSI_NO = new Set(['carrier', 'dread', 'fax', 'super', 'titan']);
const ANSI_COL = 'rgba(199,146,234,0.95)';
const ansiOk = (si) => !ANSI_NO.has(SHIPS[si === undefined ? RG.ship : si].id);
let ansiCache = { src: null, m: null };
function ansiAdj() { /* Map system -> [systems one Ansiblex hop away] (bridges work both ways) */
  if (ansiCache.src !== PU.ansi) {
    const m = new Map(), add = (a, b) => { let l = m.get(a); if (!l) m.set(a, l = []); if (!l.includes(b)) l.push(b); };
    for (const [a, b] of PU.ansi) { add(a, b); add(b, a); }
    ansiCache = { src: PU.ansi, m };
  }
  return ansiCache.m;
}
const ansiForJump = () => (PU.ansi.length && ansiOk() ? ansiAdj() : null);
const driveJumps = (ans, legs) => (ans ? ans.filter((x) => !x).length : legs);
const hopsWord = (n) => n + ' Ansiblex hop' + (n === 1 ? '' : 's');
const ansiNote = () => (PU.ansi.length && !ansiOk() ? SHIPS[RG.ship].name + ': Ansiblex bridges are not used (carriers, dreads, FAX, supers and titans cannot use them since the September 2026 update).' : '');
function ansiChanged() { /* called by pulse.js after the bridges change */
  if (!TG || TG.t < 0) { renderGates(); invalidateFx(); return; }
  computeTarget(); renderTarget(); renderPlan(); renderGates(); renderFleet(); invalidateFx();
}

/* ---------- Ansiblex import from EVE (Structures permission; experimental) ----------
   Search your structures for " » " (Ansiblex names look like "1DQ1-A » T5ZI-S - Name"), then read each one; only type 35841 counts.
   EVE only shows structures your character may use. Stops early if ESI's error allowance runs low (403s count against it). */
const GT_IMP = { busy: false };
/* v0.15.1: only bridges owned by YOUR alliance (since the September 2026 update only the owner alliance can use them).
   Owner = the structure's owner corporation -> its alliance (public ESI). Your alliance: from Intel (after login) or public ESI. */
const ANSI_CORP = new Map();
async function ansiOwnAlliance() {
  if (IN.cfg.own && IN.cfg.own.char === LG.id && IN.cfg.own.alliance) return IN.cfg.own.alliance;
  const c = await esiJson('/characters/' + LG.id, { headers: { Accept: 'application/json' } }); return +c.alliance_id || 0;
}
async function ansiCorpAlliance(corp) {
  if (!ANSI_CORP.has(corp)) ANSI_CORP.set(corp, esiJson('/corporations/' + corp, { headers: { Accept: 'application/json' } }).then((c) => +c.alliance_id || 0).catch(() => -1));
  return ANSI_CORP.get(corp);
}
function ansiNameSplit(name) { const m = /^(.+?)\s*»\s*(.+?)(?:\s+-\s+.*)?$/.exec(String(name || '').trim()); return m ? [m[1].trim(), m[2].trim()] : null; }
async function ansiImport() {
  const msg = $('puAnsiMsg'), say = (t) => { msg.textContent = t; };
  if (GT_IMP.busy) return;
  if (LG.state !== 'in') { say('Log in with EVE first (with the Structures permission).'); return; }
  if (!LG.hasStruct) { say('This login has no Structures permission: log out and in again (and check it is ticked on your EVE app).'); return; }
  GT_IMP.busy = true; $('puAnsiImp').disabled = true; say('Searching EVE for Ansiblex bridges…');
  try {
    let ids = [];
    for (const q of [' » ', '»']) {
      const r = await esiAuth('/characters/' + LG.id + '/search?categories=structure&strict=false&search=' + enc(q));
      if (r.status === 200 && r.json && Array.isArray(r.json.structure)) { ids = r.json.structure.slice(0, 300); if (ids.length) break; }
      else if (r.status === 403) { say('EVE refused the search (403): the Structures permission is missing on this login.'); return; }
    }
    if (!ids.length) { say('EVE found no structures named like an Ansiblex that your character can see. Type them by hand.'); return; }
    let own = 0; try { own = await ansiOwnAlliance(); } catch (_) { own = 0; }
    if (!own) { say('Could not find your alliance (EVE did not answer, or your character is not in one), so nothing was imported.'); return; }
    const have = new Set(PU.ansi.map(([a, b]) => (a < b ? a + ':' + b : b + ':' + a))), lines = [], foreign = new Set();
    let seen = 0, enemy = 0, denied = 0, stop = false, other = 0, unknown = 0;
    for (let k = 0; k < ids.length && !stop; k += 5) {
      const part = await Promise.all(ids.slice(k, k + 5).map((id) => esiAuth('/universe/structures/' + id).catch(() => ({ status: 0, json: null }))));
      for (const r of part) {
        if (r.status !== 200 || !r.json) { denied++; if (r.status === 420 || denied >= 20) stop = true; continue; }
        if (r.json.type_id !== undefined && +r.json.type_id !== ANSI_TYPE) continue;
        const nm = ansiNameSplit(r.json.name); if (!nm) continue;
        const a = findExact(nm[0]), b = findExact(nm[1]); if (a < 0 || b < 0 || a === b) continue;
        const key = a < b ? a + ':' + b : b + ':' + a;
        const al = r.json.owner_id ? await ansiCorpAlliance(+r.json.owner_id) : -1;
        if (al < 0) { unknown++; continue; }
        if (al !== own) { other++; foreign.add(key); continue; }
        seen++;
        if (foeHas(a, b)) { enemy++; continue; }
        if (!have.has(key)) { have.add(key); lines.push(sName[a] + ' » ' + sName[b]); }
      }
      say('Reading structures… ' + Math.min(ids.length, k + 5) + ' of ' + ids.length);
    }
    let removed = 0; /* drop lines for bridges now known to belong to another alliance (earlier imports) */
    const keep = String(PU.cfg.ansi || '').split(/\n+/).filter((ln) => { const p = ansiSplitLine(ln.trim()); if (!p) return true; const [a, b] = p, k = a < b ? a + ':' + b : b + ':' + a; if (foreign.has(k)) { removed++; return false; } return true; });
    if (lines.length || removed) {
      PU.cfg.ansi = (keep.join('\n').trim() + '\n' + lines.join('\n')).trim().slice(0, 4000);
      $('puAnsi').value = PU.cfg.ansi; store.set('nbo.pulsecfg', JSON.stringify(PU.cfg)); parseAnsi();
    }
    say('Found ' + seen + ' Ansiblex bridge' + (seen === 1 ? '' : 's') + ' of your alliance (' + lines.length + ' new, added to the list)' +
      (other ? '; ' + other + ' of other alliances skipped' + (removed ? ' (' + removed + ' removed from the list)' : '') : '') +
      (enemy ? '; ' + enemy + ' marked as enemy left out' : '') +
      (unknown ? '; ' + unknown + ' with an unknown owner skipped' : '') +
      (denied ? '; ' + denied + ' structure' + (denied === 1 ? '' : 's') + ' could not be read' + (stop ? ' (stopped early to stay inside ESI\'s error allowance)' : '') : '') + '. Experimental: check the list.');
  } catch (e) { say('Could not reach EVE (ESI): ' + (e && e.message || e) + '.'); }
  finally { GT_IMP.busy = false; $('puAnsiImp').disabled = false; }
}

/* ---------- stargate route planner ----------
   Graph: stargates plus Ansiblex bridges (if the hull may use them). Cost per hop 1; "Safer" adds per system entered:
   gate camp 30, gang 20, kills last hour 2 each (max 12), avoid list 200, hunter zone 8 (capitals only), camp/gang marker 30/20.
   Capitals (not Jump Freighters) cannot enter high-sec. Warnings are listed for every system on the route. */
const GT = { mode: 'safer', hull: 'sub', ansi: true, res: null, open: false };
const GT_MODES = { short: 'Shortest', safer: 'Safer' };
const GT_COL = '#9be7ff';
const gtEl = { box: $('gtBox'), mode: $('gtMode'), hull: $('gtHull'), ansi: $('gtAnsi'), out: $('gtOut') };
function gtHullInfo() { /* { cap (no high-sec), ansi (may use Ansiblex), name } */
  if (GT.hull === 'sub') return { cap: false, ansi: true, name: 'Subcap or Black Ops' };
  const id = SHIPS[RG.ship].id;
  return { cap: ANSI_NO.has(id), ansi: !ANSI_NO.has(id), name: SHIPS[RG.ship].name };
}
function gtWarn(i, cap) { /* [{t: text, lvl: 'bad'|'warn'|'info', pen}] for one system */
  const w = [];
  const fl = IN.flags.get(i) || [];
  for (const f of fl) {
    if (f.type === 'camp') w.push({ t: 'gate camp (' + f.src + ')', lvl: 'bad', pen: 30 });
    else if (f.type === 'gang') w.push({ t: 'gang (' + f.src + ')', lvl: 'bad', pen: 20 });
    else if (f.type === 'fight') w.push({ t: 'fight (' + f.src + ')', lvl: 'warn', pen: 10 });
  }
  const k1 = ACT.kills && ACT.at ? ACT.kills.get(DATA.systems[i][0]) : null, killed = k1 ? (+k1.ship_kills || 0) + (+k1.pod_kills || 0) : 0;
  if (killed) w.push({ t: killed + ' kill' + (killed === 1 ? '' : 's') + ' last hour', lvl: killed >= 3 ? 'bad' : 'warn', pen: Math.min(12, 2 * killed) });
  for (const m of IN.cfg.marks) if (m.i === i && m.type !== 'jammer') w.push({ t: MK_TYPES[m.type][0].toLowerCase() + ' marker', lvl: 'warn', pen: m.type === 'camp' ? 30 : m.type === 'gang' ? 20 : 0 });
  if (IN.cfg.avoid.includes(i)) w.push({ t: 'avoid list', lvl: 'bad', pen: 200 });
  if (IN.zone[i] && cap) w.push({ t: 'hunter zone', lvl: 'warn', pen: 8 });
  return w;
}
function gtDijkstra(o, goal, cost, blocked, ax) {
  if (!ADJ.s) buildAdj();
  const dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), via = new Uint8Array(N), done = new Uint8Array(N), hc = [], hv = [];
  const push = (c, v) => { let n = hc.length; hc.push(c); hv.push(v); while (n > 0) { const p = (n - 1) >> 1; if (hc[p] <= hc[n]) break; [hc[p], hc[n]] = [hc[n], hc[p]]; [hv[p], hv[n]] = [hv[n], hv[p]]; n = p; } };
  const pop = () => { const v = hv[0], c = hc[0], lc = hc.pop(), lv = hv.pop(); if (hc.length) { hc[0] = lc; hv[0] = lv; let n = 0; for (;;) { const l = 2 * n + 1, r = l + 1; let m = n; if (l < hc.length && hc[l] < hc[m]) m = l; if (r < hc.length && hc[r] < hc[m]) m = r; if (m === n) break; [hc[m], hc[n]] = [hc[n], hc[m]]; [hv[m], hv[n]] = [hv[n], hv[m]]; n = m; } } return [c, v]; };
  const relax = (u, c, v, a) => { if (done[v] || (v !== goal && blocked(v))) return; const nc = c + 1 + cost(v) + (a ? 0.01 : 0); if (nc < dist[v]) { dist[v] = nc; prev[v] = u; via[v] = a ? 1 : 0; push(nc, v); } };
  dist[o] = 0; push(0, o);
  while (hc.length) {
    const [c, u] = pop(); if (done[u]) continue; done[u] = 1; if (u === goal) break;
    for (let e = ADJ.s[u]; e < ADJ.s[u + 1]; e++) relax(u, c, ADJ.l[e], false);
    if (ax) { const l = ax.get(u); if (l) for (const v of l) relax(u, c, v, true); }
  }
  if (dist[goal] === Infinity) return null;
  const path = []; for (let v = goal; v >= 0; v = prev[v]) path.push(v); path.reverse();
  path.ans = path.slice(1).map((v) => via[v] === 1);
  return path;
}
function computeGates() {
  GT.res = null;
  const t = TG.t, o = RG.origin;
  if (t < 0) return;
  const res = { status: 'noOrigin', path: [], ans: [], warn: [], jumps: 0, hops: 0, shortJumps: 0, shortHops: 0, flagged: 0, hull: gtHullInfo(), ansiUsed: false, highBlocked: false };
  GT.res = res;
  if (o < 0) return;
  if (o === t) { res.status = 'here'; return; }
  const h = res.hull, ax = GT.ansi && h.ansi && PU.ansi.length ? ansiAdj() : null;
  res.ansiUsed = !!ax;
  if (h.cap && sHigh[t]) { res.status = 'highTarget'; return; }
  const blocked = (v) => h.cap && !!sHigh[v];
  const W = new Array(N); for (let i = 0; i < N; i++) W[i] = null;
  const warnOf = (i) => (W[i] || (W[i] = gtWarn(i, h.cap)));
  const short = gtDijkstra(o, t, () => 0, blocked, ax);
  if (!short) { res.status = 'cut'; res.highBlocked = h.cap; return; }
  const path = GT.mode === 'safer' ? gtDijkstra(o, t, (v) => warnOf(v).reduce((s, x) => s + x.pen, 0), blocked, ax) || short : short;
  res.status = 'ok'; res.path = path; res.ans = path.ans;
  res.hops = path.ans.filter(Boolean).length; res.jumps = path.length - 1 - res.hops;
  res.shortHops = short.ans.filter(Boolean).length; res.shortJumps = short.length - 1 - res.shortHops;
  res.warn = path.map((v, k) => (k === 0 ? [] : warnOf(v)));
  res.flagged = res.warn.filter((w) => w.some((x) => x.lvl === 'bad')).length;
}
const gtShown = () => !!(GT.open && GT.res && GT.res.status === 'ok' && GT.res.path.length > 1);

function renderGates() {
  const out = gtEl.out; if (!out) return;
  gtEl.mode.value = GT.mode; gtEl.hull.value = GT.hull; gtEl.ansi.checked = GT.ansi;
  const res = GT.res;
  out.textContent = '';
  const st = (cls, text) => { const d = tgMk('div', cls, text); out.append(d); return d; };
  if (!res) { st('tgs', 'Set a target above to plan a gate route to it.'); return; }
  if (res.status === 'noOrigin') { st('tgs', 'Set an origin (Range tab) to plan a route.'); return; }
  if (res.status === 'here') { st('tgs', 'Your origin is the target.'); return; }
  if (res.status === 'highTarget') { st('tgs warn', res.hull.name + ' cannot enter high-sec through stargates, so there is no gate route to ' + sName[TG.t] + '. Choose "Subcap or Black Ops" if you fly something else.'); return; }
  if (res.status === 'cut') { st('tgs warn', 'No gate route from ' + sName[RG.origin] + ' to ' + sName[TG.t] + (res.highBlocked ? ' that stays out of high-sec.' : '.')); return; }
  if (!IN.started) { const d = st('tgs warn', 'Intel is off, so no camp or kill warnings yet. '), b = tgMk('button', 'btn sm', 'Load intel'); b.type = 'button'; b.dataset.gtIntel = '1'; d.append(b); }
  const head = GT_MODES[GT.mode] + ': ' + gatesWord(res.jumps) + (res.hops ? ' + ' + hopsWord(res.hops) : '') +
    (GT.mode === 'safer' && (res.jumps !== res.shortJumps || res.hops !== res.shortHops) ? ' (shortest is ' + gatesWord(res.shortJumps) + (res.shortHops ? ' + ' + hopsWord(res.shortHops) : '') + ')' : '');
  st('tgs ok', head);
  st('sub', 'Flying: ' + res.hull.name + (res.hull.cap ? ' (no high-sec' + (PU.ansi.length ? ', no Ansiblex' : '') + ')' : '') + '. ' +
    (PU.ansi.length ? (res.ansiUsed ? PU.ansi.length + ' Ansiblex bridge' + (PU.ansi.length === 1 ? '' : 's') + ' known.' : GT.ansi && res.hull.ansi ? '' : 'Ansiblex bridges not used.') : 'No Ansiblex bridges typed (PULSE > Ansiblex bridges).'));
  if (res.flagged) st('tgs warn', res.flagged + ' system' + (res.flagged === 1 ? '' : 's') + ' on this route ' + (res.flagged === 1 ? 'has' : 'have') + ' a camp, gang, several kills or is on your avoid list' + (GT.mode === 'safer' ? ': no way around fits.' : '. Try "Safer".'));
  if (LG.state === 'in' && LG.hasWp) { const b = tgMk('button', 'btn sm', 'Set destination in EVE'); b.type = 'button'; b.dataset.gtWp = '1'; const d = st('row'); d.append(b, tgMk('span', 'sub', 'EVE picks its own route; this list is the one to compare with.')); }
  const ol = tgMk('ol', 'pll');
  res.path.forEach((v, k) => {
    if (!k) return;
    const li = tgMk('li'), b = tgMk('button', 'rw'); b.type = 'button'; b.dataset.i = v;
    const nm = tgMk('span', 'n'); nm.append(tgMk('span', 'k', String(k)), document.createTextNode(sName[v]));
    const sc = tgMk('span', 'sc', secText(sSec[v])); sc.style.color = SEC_COLORS[sBand[v]];
    b.append(nm, sc);
    const info = tgMk('span', 'rg');
    if (res.ans[k - 1]) { const c = tgMk('span', 'plc', 'Ansiblex'); c.style.color = '#c792ea'; c.style.borderColor = '#c792ea88'; info.append(c); }
    for (const w of res.warn[k]) { const c = tgMk('span', 'plc', w.t); const col = w.lvl === 'bad' ? '#ff6b6b' : w.lvl === 'warn' ? '#ffb454' : '#9fc3dc'; c.style.color = col; c.style.borderColor = col + '88'; info.append(c, document.createTextNode(' ')); }
    if (!res.warn[k].length && !res.ans[k - 1] && IN.started) info.append(document.createTextNode('no warnings'));
    b.append(info); li.append(b); ol.append(li);
  });
  out.append(ol);
  st('sub', 'Kills and camps are hourly hints (plus the live feed when it is on), not certainties. Ansiblex rules from CCP\'s September 2026 update; not yet checked in the game here.');
}

/* ---------- map (FX layer): the gate route, Ansiblex hops dashed violet, warned systems ringed ---------- */
function drawGates() {
  if (!gtShown()) return;
  const res = GT.res, r = Math.min(7, 1 + M.scale * 0.05);
  for (let k = 1; k < res.path.length; k++) {
    const a = res.path[k - 1], b = res.path[k], an = res.ans[k - 1];
    fxc.save(); if (an) fxc.setLineDash([6, 4]);
    fxc.beginPath(); fxc.moveTo(toScreenX(curX[a]), toScreenY(curY[a])); fxc.lineTo(toScreenX(curX[b]), toScreenY(curY[b]));
    fxc.strokeStyle = 'rgba(7,11,18,0.75)'; fxc.lineWidth = 4; fxc.stroke();
    fxc.strokeStyle = an ? ANSI_COL : GT_COL; fxc.lineWidth = 1.8; fxc.stroke(); fxc.restore();
  }
  for (let k = 1; k < res.path.length; k++) {
    const w = res.warn[k]; if (!w.length) continue;
    const p = res.path[k], x = toScreenX(curX[p]), y = toScreenY(curY[p]);
    ring(x, y, r + 4, w.some((z) => z.lvl === 'bad') ? '#ff6b6b' : '#ffb454', 1.6);
  }
}

/* ---------- wiring ---------- */
function saveGates() { store.set('nbo.gates', JSON.stringify({ mode: GT.mode, hull: GT.hull, ansi: GT.ansi })); }
function regate() { computeGates(); renderGates(); invalidateFx(); }
function bindGates() {
  const o = readJson('nbo.gates');
  if (o && GT_MODES[o.mode]) GT.mode = o.mode;
  if (o && (o.hull === 'sub' || o.hull === 'class')) GT.hull = o.hull;
  if (o && typeof o.ansi === 'boolean') GT.ansi = o.ansi;
  GT.open = gtEl.box.open;
  gtEl.box.addEventListener('toggle', () => { GT.open = gtEl.box.open; invalidateFx(); });
  gtEl.mode.addEventListener('change', () => { GT.mode = GT_MODES[gtEl.mode.value] ? gtEl.mode.value : 'safer'; saveGates(); regate(); });
  gtEl.hull.addEventListener('change', () => { GT.hull = gtEl.hull.value === 'class' ? 'class' : 'sub'; saveGates(); regate(); });
  gtEl.ansi.addEventListener('change', () => { GT.ansi = gtEl.ansi.checked; saveGates(); regate(); });
  gtEl.out.addEventListener('click', (e) => {
    const rw = e.target.closest('.rw'); if (rw) { focusSystem(+rw.dataset.i); return; }
    if (e.target.closest('[data-gt-intel]')) startIntel();
    if (e.target.closest('[data-gt-wp]') && TG.t >= 0) setWaypoint(TG.t);
  });
  $('puAnsiImp').addEventListener('click', ansiImport);
  computeGates(); renderGates();
}
