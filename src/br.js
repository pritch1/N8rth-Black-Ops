/* offers: BR, brLoad, brGroup, brBuild, brOpenFleet, brOpen, brShareUrl, brText, brPlay, brAnim, drawBr, renderBrWin, renderBr, bindBr */
/* br: battle reports (M17, v0.17.1). Our intel server keeps every kill where our alliance (WOMP) is killer or victim, in full, for
   90 days. "Our fights" groups them here: kills within 2 gate jumps and at most 15 minutes apart make one fight. One click builds a
   battle report (sides worked out from who shot whom) with a copy-out text, a share link, and a replay of the fight on the map.
   Only pilots on killmails are known: a side's real size can be bigger. */
const BR = { days: 3, list: null, at: 0, err: '', busy: false, alliance: 0, singles: false, cur: null, full: null, rp: null, req: 0 };
const BR_GAP = 15 * 60, BR_HOPS = 2, BR_COL = { A: '#4fd1e8', B: '#ff5d5d', C: '#ffb454' };
const brEt = (s) => new Date(s * 1000).toISOString().slice(11, 16);
const brDay = (s) => new Date(s * 1000).toISOString().slice(0, 10);
const brHopsMemo = new Map();
function brHops(i) { let h = brHopsMemo.get(i); if (!h) { if (brHopsMemo.size > 300) brHopsMemo.clear(); h = gateHops(i); brHopsMemo.set(i, h); } return h; }

/* ---------- our fights: load the list, group into fights ---------- */
async function brLoad(force) {
  if (BR.busy || (!force && BR.list && Date.now() - BR.at < 300000)) return;
  const u = inUrl(); if (!u) { BR.err = 'No intel server is set on this copy of the page.'; renderBr(); return; }
  BR.busy = true; BR.err = ''; renderBr();
  try {
    const r = await fetch(u + '/api/v1/ours?days=' + BR.days, { headers: await intelHead(), cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json(); if (!Array.isArray(j.kills)) throw new Error('bad answer');
    BR.alliance = +j.alliance || 0; BR.list = brGroup(j.kills); BR.at = Date.now();
  } catch (e) { BR.err = 'Our fights could not be read from the intel server (' + (e && e.message || e) + ').'; }
  BR.busy = false; renderBr();
}
function brGroup(rows) { /* rows: [id, t, systemId, isk, loss] sorted by time -> fights, newest first */
  const fights = [];
  for (const [id, t, sid, isk, loss] of rows) {
    const s = idById.get(+sid); if (s === undefined) continue;
    const h = brHops(s);
    let f = null;
    for (let k = fights.length - 1; k >= 0 && !f; k--) { const g = fights[k]; if (t - g.t1 > BR_GAP) continue; for (const x of g.sys.keys()) if (h[x] >= 0 && h[x] <= BR_HOPS) { f = g; break; } }
    if (!f) fights.push(f = { t0: t, t1: t, sys: new Map(), ids: [], n: 0, lost: 0, won: 0, iskLost: 0, iskWon: 0 });
    f.t1 = Math.max(f.t1, t); f.sys.set(s, (f.sys.get(s) || 0) + 1); f.ids.push(+id); f.n++;
    if (loss) { f.lost++; f.iskLost += +isk; } else { f.won++; f.iskWon += +isk; }
  }
  for (const f of fights) f.main = [...f.sys].sort((a, b) => b[1] - a[1])[0][0];
  return fights.reverse();
}

/* ---------- battle report ---------- */
const brGroupOf = (corp, alli) => (alli || (corp >= 2000000 ? corp : 0)); /* NPC corporations (< 2,000,000) are not a side */
function brSides(kills) {
  const ours = BR.alliance, blues = blueAlliances(), side = new Map(), fA = new Map(), eA = new Map(), fB = new Map(), all = new Set();
  const isA = (g) => g === ours || blues.has(g);
  const inc = (m, g) => m.set(g, (m.get(g) || 0) + 1);
  for (const k of kills) {
    const vg = brGroupOf(k.v[1], k.v[2]), ag = [...new Set(k.a.map((x) => brGroupOf(x[1], x[2])).filter(Boolean))];
    if (vg) all.add(vg); for (const g of ag) all.add(g);
    const aHasA = ag.some(isA);
    if (vg && isA(vg)) for (const g of ag) if (!isA(g)) inc(eA, g);
    if (aHasA) { if (vg && !isA(vg)) inc(eA, vg); for (const g of ag) if (!isA(g)) inc(fA, g); }
  }
  for (const g of all) { if (isA(g)) side.set(g, 'A'); else if ((eA.get(g) || 0) > (fA.get(g) || 0)) side.set(g, 'B'); else if ((fA.get(g) || 0) > (eA.get(g) || 0)) side.set(g, 'A'); }
  for (const k of kills) { /* friends of side B are side B */
    const ag = [...new Set(k.a.map((x) => brGroupOf(x[1], x[2])).filter(Boolean))];
    if (ag.some((g) => side.get(g) === 'B')) for (const g of ag) if (!side.has(g)) inc(fB, g);
  }
  for (const g of all) if (!side.has(g)) side.set(g, (fB.get(g) || 0) > 0 ? 'B' : 'C');
  return side;
}
function brBuild(kills, title, fleet) {
  kills = kills.filter((k) => idById.get(+k.s) !== undefined).sort((a, b) => a.t - b.t);
  const side = brSides(kills), S = {};
  for (const x of ['A', 'B', 'C']) S[x] = { pilots: new Set(), groups: new Map(), lost: 0, iskLost: 0, iskKilled: 0, ships: new Map() };
  const sideOf = (corp, alli) => side.get(brGroupOf(corp, alli)) || 'C';
  for (const k of kills) {
    const vs = sideOf(k.v[1], k.v[2]), V = S[vs];
    V.lost++; V.iskLost += k.isk; V.ships.set(k.v[3], (V.ships.get(k.v[3]) || 0) + 1);
    if (k.v[0]) { V.pilots.add(k.v[0]); const g = brGroupOf(k.v[1], k.v[2]); if (g) { const e = V.groups.get(g) || new Set(); e.add(k.v[0]); V.groups.set(g, e); } }
    const hit = new Set();
    for (const a of k.a) {
      if (!a[0]) continue; const as = sideOf(a[1], a[2]); hit.add(as);
      S[as].pilots.add(a[0]); const g = brGroupOf(a[1], a[2]); if (g) { const e = S[as].groups.get(g) || new Set(); e.add(a[0]); S[as].groups.set(g, e); }
    }
    for (const x of hit) if (x !== vs) S[x].iskKilled += k.isk;
  }
  for (const x of ['A', 'B', 'C']) { const s = S[x]; s.eff = s.iskKilled + s.iskLost > 0 ? Math.round(100 * s.iskKilled / (s.iskKilled + s.iskLost)) : null; }
  const sys = new Map(); for (const k of kills) { const i = idById.get(+k.s); sys.set(i, (sys.get(i) || 0) + 1); }
  return { kills, side, S, sys, t0: kills.length ? kills[0].t : fleet ? fleet.t0 : 0, t1: kills.length ? kills[kills.length - 1].t : fleet ? fleet.t1 : 0, title, partial: kills.some((k) => k.n > k.a.length),
    fleet: fleet || null, fc: fleet ? brFleetComp(fleet.rec) : null };
}

/* ---------- 0.17.3: fleet report (FC/Admin; record from the room: pilots, ship types, systems) ----------
   0.17.4 kill rule (user, 15 Dec): a kill is in the fleet report when (a) a fleet pilot is on the killmail during their own time in the
   fleet, 30 s either side, in any system, or (b) it is one of our kills in one of the fleet's systems during the fleet, 30 s either side.
   Source: our intel server (WOMP kills); zKillboard (+ EVE for the full killmails) when the server cannot be read, or on request. */
const BR_GRACE = 30;
async function brServerWindow(from, to) { /* our kills between from and to (seconds); the server gives at most 12 hours at a time */
  const u = inUrl(); if (!u) throw new Error('no intel server is set on this copy of the page');
  from = Math.max(from, to - 12 * 3600);
  const r = await fetch(u + '/api/v1/ours/full?from=' + from + '&to=' + to, { headers: { Accept: 'application/json' }, cache: 'no-store' });
  if (!r.ok) throw new Error(r.status === 400 ? 'older than 90 days' : 'HTTP ' + r.status);
  const j = await r.json(); if (j.alliance) BR.alliance = +j.alliance;
  return Array.isArray(j.kills) ? j.kills : [];
}
function brFromEsi(k, hash, isk) { /* an EVE killmail -> the server's full-kill form */
  const v = k.victim || {}, att = Array.isArray(k.attackers) ? k.attackers : [];
  return { id: +k.killmail_id, t: Math.floor(Date.parse(k.killmail_time) / 1000), s: +k.solar_system_id, isk: Math.round(+isk || 0), h: String(hash || ''),
    v: [+v.character_id || 0, +v.corporation_id || 0, +v.alliance_id || 0, +v.ship_type_id || 0, +v.damage_taken || 0],
    a: att.slice(0, 500).map((x) => [+x.character_id || 0, +x.corporation_id || 0, +x.alliance_id || 0, +x.ship_type_id || 0, +x.damage_done || 0, x.final_blow ? 1 : 0]), n: att.length };
}
async function brEsiKills(list) { /* list: [[id, hash, isk]] -> full kills (5 at a time; failures skipped) */
  const out = [];
  for (let k = 0; k < list.length; k += 5) {
    const part = await Promise.all(list.slice(k, k + 5).map(([id, h, isk]) => (h ? esiJson('/killmails/' + (+id) + '/' + encodeURIComponent(h), { headers: { Accept: 'application/json' } }).then((d) => brFromEsi(d, h, isk)).catch(() => null) : null)));
    for (const x of part) if (x && x.id && x.t) out.push(x);
  }
  return out;
}
const brSleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function brZkill(sysIds, from, to, known) { /* kills in these systems between from and to (seconds), from zKillboard + EVE */
  const now = Math.floor(Date.now() / 1000), refs = new Map(), sys = [...new Set(sysIds.map(Number))].slice(0, 15);
  let asked = 0;
  for (const sid of sys) {
    const urls = [];
    if (now - from <= 604800 - 3600) urls.push('pastSeconds/' + Math.min(604800, Math.ceil((now - from + 60) / 3600) * 3600) + '/');
    else { const a = new Date(from * 1000), b = new Date(to * 1000); urls.push('year/' + a.getUTCFullYear() + '/month/' + (a.getUTCMonth() + 1) + '/'); if (b.getUTCMonth() !== a.getUTCMonth()) urls.push('year/' + b.getUTCFullYear() + '/month/' + (b.getUTCMonth() + 1) + '/'); }
    for (const tail of urls) {
      if (asked++) await brSleep(1100); /* zKillboard asks for spaced requests */
      const r = await fetch('https://zkillboard.com/api/systemID/' + sid + '/' + tail, { headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error('zKillboard HTTP ' + r.status);
      const j = await r.json(); if (!Array.isArray(j)) continue;
      for (const x of j) { const id = +x.killmail_id, z = x.zkb || {}; if (id && !known.has(id) && z.hash) refs.set(id, [id, String(z.hash), +z.totalValue || 0]); }
    }
  }
  /* oldest first: the fight is at the old end of the window; stop once kills are well past it */
  const list = [...refs.values()].sort((a, b) => a[0] - b[0]), out = []; let past = 0, fetched = 0;
  for (let k = 0; k < list.length && fetched < 200 && past < 3; k += 5) {
    const got = await brEsiKills(list.slice(k, k + 5)); fetched += 5;
    for (const x of got) { if (x.t > to + 300) past++; if (x.t >= from && x.t <= to) out.push(x); }
  }
  return { list: out, note: 'zKillboard: ' + sys.length + ' system' + (sys.length === 1 ? '' : 's') + ', ' + Math.min(fetched, list.length) + ' of ' + list.length + ' kills read' };
}
function brFleetKeep(rec, t0, t1) { /* the 0.17.4 rule as a filter */
  const fs = new Set(rec.sys.map(Number)), span = new Map(), ally = BR.alliance || (IN.cfg.own && IN.cfg.own.alliance) || 0;
  for (const p of rec.pilots) span.set(+p.id, [Math.floor(p.first / 1000) - BR_GRACE, Math.ceil((p.last || rec.t1 || Date.now()) / 1000) + BR_GRACE]);
  const ours = (k) => !ally || k.v[2] === ally || k.a.some((x) => x[2] === ally);
  const pilotOn = (k) => [k.v[0], ...k.a.map((x) => x[0])].some((c) => { const w = span.get(c); return w && k.t >= w[0] && k.t <= w[1]; });
  return (k) => pilotOn(k) || (fs.has(+k.s) && k.t >= t0 - BR_GRACE && k.t <= t1 + BR_GRACE && ours(k));
}
async function brOpenFleet(rec, zk) { /* zk: also ask zKillboard */
  const t0 = Math.floor(rec.t0 / 1000), t1 = Math.ceil((rec.t1 || Date.now()) / 1000);
  const req = ++BR.req; BR.cur = { busy: true }; brShow(); renderBrWin();
  let kills = [], kerr = '', znote = '';
  try { kills = await brServerWindow(t0 - BR_GRACE, t1 + BR_GRACE); } catch (e) { kerr = 'our kills could not be read from the intel server (' + (e && e.message || e) + ')'; }
  if (req !== BR.req) return;
  if ((kerr || zk) && rec.sys.length) {
    try { const z = await brZkill(rec.sys, t0 - BR_GRACE, t1 + BR_GRACE, new Set(kills.map((k) => k.id))); kills = kills.concat(z.list); znote = z.note; if (kerr) kerr += '; used zKillboard instead'; }
    catch (e) { znote = 'zKillboard could not be read (' + (e && e.message || e) + ')'; }
  }
  if (req !== BR.req) return;
  kills = kills.filter(brFleetKeep(rec, t0, t1));
  BR.cur = brBuild(kills, '', { rec, t0, t1, kerr, znote, zk: !!zk }); BR.rp = { on: false, playing: false, cur: BR.cur.t0, speed: 10, last: 0 };
  const m = [...BR.cur.sys].sort((a, b) => b[1] - a[1])[0], f0 = idById.get(+rec.sys[0]);
  if (m) focusSystem(m[0]); else if (f0 !== undefined) focusSystem(f0);
  renderBrWin(); invalidateFx();
}

/* ---------- 0.17.4: saved reports (FC/Admin save on the relay; anyone with the link reads it; 90 days) ---------- */
async function brSave() {
  const B = BR.cur; if (!B || !B.kills || B.saving) return;
  if (!(HU.me && (HU.me.fc || HU.me.admin))) { flash('Only an FC or Admin saves reports.'); return; }
  const F = B.fleet, body = { t0: F ? F.t0 : B.t0, t1: F ? F.t1 : B.t1, kills: B.kills.slice(0, 600).map((k) => [k.id, k.h || '', Math.round(k.isk)]), sys: [...B.sys.keys()].map(sysId),
    fleet: F ? { byName: F.rec.byName, endByName: F.rec.endByName || '', peak: F.rec.peak || 0, sys: F.rec.sys, pilots: F.rec.pilots } : null };
  B.saving = true; renderBrWin();
  try {
    const { s, j } = await huCall('rep', body);
    if (s === 200 && j && j.ok) { B.saved = { id: j.id, until: j.until }; brCopy(brSavedUrl(j.id)); flash('Report saved for 90 days. Link copied.'); }
    else flash(j && j.error === 'daily_limit' ? '20 reports were saved today (the daily limit).' : 'The relay refused that (' + ((j && j.error) || s) + ').');
  } catch (_) { flash('The relay could not be reached.'); }
  B.saving = false; renderBrWin();
}
const brPageBase = () => location.origin + location.pathname.replace(/[^/]*$/, '') + 'report.html'; /* 0.17.21: links open the report page */
const brSavedUrl = (id) => brPageBase() + '?rep=' + id;
async function brOpenSaved(id) {
  const req = ++BR.req; BR.cur = { busy: true }; brShow(); renderBrWin();
  try {
    const hu = huUrl(); if (!hu) throw new Error('no relay is set on this copy of the page');
    const r = await fetch(hu + '/rep/' + id, { headers: { Accept: 'application/json' }, cache: 'no-store' });
    if (r.status === 404) throw new Error('that report does not exist, or is older than 90 days');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const rep = await r.json(), want = new Map((rep.kills || []).map((k) => [+k[0], k]));
    let kills = [];
    try { kills = (await brServerWindow(rep.t0 - 60, rep.t1 + 60)).filter((k) => want.has(k.id)); } catch (_) { /* EVE below */ }
    const have = new Set(kills.map((k) => k.id));
    kills = kills.concat(await brEsiKills([...want.values()].filter((k) => !have.has(+k[0])))); /* older than our server keeps: from EVE */
    if (req !== BR.req) return;
    if (!kills.length && !rep.fleet) throw new Error('its kills could not be read');
    BR.cur = brBuild(kills, '', rep.fleet ? { rec: { ...rep.fleet, t0: rep.t0 * 1000, t1: rep.t1 * 1000 }, t0: rep.t0, t1: rep.t1, kerr: kills.length < want.size ? (want.size - kills.length) + ' of its ' + want.size + ' kills could not be read' : '' } : null);
    BR.cur.saved = { id, until: rep.until, by: rep.byName, at: rep.at };
    BR.rp = { on: false, playing: false, cur: BR.cur.t0, speed: 10, last: 0 };
    const m = [...BR.cur.sys].sort((a, b) => b[1] - a[1])[0]; if (m) focusSystem(m[0]);
  } catch (e) { if (req === BR.req) BR.cur = { err: 'The saved report could not be opened (' + (e && e.message || e) + ').' }; }
  renderBrWin(); invalidateFx();
}
const BR_FIRST = ['Black Ops', 'Force Recon Ship']; /* Black Ops first: bridgers, then the usual covert cyno ships */
function brFleetComp(rec) { /* every ship type a pilot flew counts once for that pilot */
  const groups = new Map(); let n = 0, bridge = 0, conduit = 0, neither = 0;
  for (const p of rec.pilots) for (const t of p.ships) {
    const s = SDB.id.get(+t), g = s ? SDB.groups[s[3]] || 'Other' : 'Other', nm = s ? s[1] : kbName(+t, 'ship');
    const G = groups.get(g) || { name: g, n: 0, ships: new Map() }; G.n++; G.ships.set(nm, (G.ships.get(nm) || 0) + 1); groups.set(g, G); n++;
    if (g === 'Black Ops') continue; /* they jump themselves */
    if (s && s[4] & 2) bridge++; else if (s && s[4] & 4) conduit++; else neither++;
  }
  const rank = (g) => { const k = BR_FIRST.indexOf(g.name); return k < 0 ? 9 : k; };
  return { pilots: rec.pilots.length, n, noShip: rec.pilots.filter((p) => !p.ships.length).length, bridge, conduit, neither,
    groups: [...groups.values()].sort((a, b) => rank(a) - rank(b) || b.n - a.n || a.name.localeCompare(b.name)) };
}
const brGroupLabel = (g) => (g === 'Black Ops' ? 'Black Ops' : g === 'Force Recon Ship' ? 'Force Recon (cyno)' : g);
const brShipsTxt = (G) => [...G.ships].sort((a, b) => b[1] - a[1]).map(([nm, k]) => nm + (k > 1 ? ' ' + k : '')).join(', ');
function brFleetLines() { /* text lines for the copy-out report */
  const B = BR.cur, F = B.fleet, C = B.fc, R = F.rec, L = [];
  L.push('Fleet: ' + brDay(F.t0) + ' ' + brEt(F.t0) + '-' + brEt(F.t1) + ' EVE, FC ' + (R.byName || '?') + ', ' + C.pilots + ' pilots (peak ' + (R.peak || 0) + ' at once), ' + R.sys.length + ' system' + (R.sys.length === 1 ? '' : 's'));
  for (const G of C.groups) L.push('  ' + G.n + 'x ' + brGroupLabel(G.name) + ': ' + brShipsTxt(G));
  if (C.noShip) L.push('  ' + C.noShip + ' pilot' + (C.noShip === 1 ? '' : 's') + ' without a ship type (no Ship type permission, and not filled in from the EVE fleet list)');
  L.push('  Black Ops bridge: ' + C.bridge + ' can take it, ' + C.conduit + ' conduit only, ' + C.neither + ' cannot be bridged');
  L.push('  Pilots: ' + R.pilots.map((p) => p.name + (p.ships.length ? ' (' + p.ships.map((t) => (SDB.id.get(+t) || [0, kbName(+t, 'ship')])[1]).join('/') + ')' : '')).join(', '));
  return L;
}
async function brOpen(f, sysIds) { /* f: a fight from the list, or { t0, t1 } plus system ids (share link) */
  const u = inUrl(); if (!u) return;
  const req = ++BR.req; BR.cur = { busy: true }; brShow(); renderBrWin();
  try {
    const r = await fetch(u + '/api/v1/ours/full?from=' + (f.t0 - 60) + '&to=' + (f.t1 + 60), { headers: { Accept: 'application/json' }, cache: 'no-store' });
    if (!r.ok) throw new Error(r.status === 400 ? 'that fight is older than 90 days or longer than 12 hours' : 'HTTP ' + r.status);
    const j = await r.json(); if (req !== BR.req) return;
    if (j.alliance) BR.alliance = +j.alliance;
    const ids = f.ids ? new Set(f.ids) : null, sysSet = sysIds ? new Set(sysIds.map(Number)) : null;
    const kills = (j.kills || []).filter((k) => (ids ? ids.has(k.id) : sysSet ? sysSet.has(+k.s) : true));
    if (!kills.length) throw new Error('no kills found for that fight');
    BR.cur = brBuild(kills); BR.rp = { on: false, playing: false, cur: BR.cur.t0, speed: 10, last: 0 };
    const m = [...BR.cur.sys].sort((a, b) => b[1] - a[1])[0]; if (m) focusSystem(m[0]);
  } catch (e) { if (req === BR.req) BR.cur = { err: 'The battle report could not be built (' + (e && e.message || e) + ').' }; }
  renderBrWin(); invalidateFx();
}
function brShareUrl() {
  const B = BR.cur; return B && B.kills && B.kills.length && B.code ? brPageBase() + '?r=' + B.code : ''; /* 0.17.66: a code, never the times and systems; '' = the relay has not given one */
}
async function brGetCode(B) { /* 0.17.66: the relay keeps what the link stands for and gives a code (POST /link) */
  if (!B || !B.kills || !B.kills.length || B.code) return;
  const hu = huUrl(); if (!hu) return;
  try {
    const r = await fetch(hu + '/link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ src: 'br=' + B.t0 + '-' + B.t1 + '-' + [...B.sys.keys()].map(sysId).join('.') }), cache: 'no-store' });
    const j = r.ok ? await r.json() : null; if (j && /^[A-Za-z0-9]{10}$/.test(j.id)) B.code = j.id;
  } catch (_) { /* no code: the button tries again */ }
  const ta = $('brText'); if (B.code && BR.cur === B && ta) ta.value = brText();
}
async function brShareCopy() {
  const B = BR.cur; await brGetCode(B);
  if (BR.cur !== B) return; if (brShareUrl()) brCopy(brShareUrl()); else flash('The share link could not be made right now. Try again in a few minutes.');
}
function brText() {
  const B = BR.cur; if (!B || !B.kills) return '';
  if (!B.kills.length) return ['NØRTH-BLACK-OPS fleet report', ...(B.fleet ? brFleetLines() : []), '', 'No kills by the fleet\'s pilots, or by or against our alliance in the fleet\'s systems, during the fleet.'].join('\n');
  const sysTxt = [...B.sys].sort((a, b) => b[1] - a[1]).map(([i, n]) => sName[i] + (B.sys.size > 1 ? ' (' + n + ')' : '')).join(', ');
  const L = ['NØRTH-BLACK-OPS battle report', brDay(B.t0) + ' ' + brEt(B.t0) + '-' + brEt(B.t1) + ' EVE, ' + sysTxt, B.kills.length + ' kill' + (B.kills.length === 1 ? '' : 's') + ', ' + iskText(B.kills.reduce((t, k) => t + k.isk, 0)) + ' destroyed'];
  if (B.fleet) L.push('', ...brFleetLines()); /* 0.17.3 */
  for (const x of ['A', 'B', 'C']) {
    const s = B.S[x]; if (!s.pilots.size && !s.lost) continue;
    L.push('', (x === 'A' ? 'Us' : x === 'B' ? 'Enemy' : 'Third party') + ': ' + s.pilots.size + ' pilots seen, lost ' + s.lost + ' ships (' + iskText(s.iskLost) + ')' + (s.eff !== null ? ', efficiency ' + s.eff + '%' : ''));
    L.push('  ' + [...s.groups].sort((a, b) => b[1].size - a[1].size).slice(0, 8).map(([g, p]) => kbName(g) + ' ' + p.size).join(', '));
  }
  L.push('', 'Pilots seen = on a killmail. Public killmail data.' + (B.fleet ? ' Fleet = what pilots shared while the fleet was up.' : '') + ' ' + (B.saved ? brSavedUrl(B.saved.id) : brShareUrl()));
  return L.join('\n');
}

/* ---------- replay ---------- */
function brPlay(on) {
  const R = BR.rp; if (!R) return;
  R.on = true; R.playing = on !== undefined ? on : !R.playing;
  if (R.playing && R.cur >= BR.cur.t1) R.cur = BR.cur.t0;
  R.last = performance.now(); invalidateFx(); renderBrWin();
}
const brAnim = () => !!(BR.rp && BR.rp.playing && !$('win-br').hidden);
function brTick(now) {
  const R = BR.rp; if (!R || !R.playing) return;
  R.cur = Math.min(BR.cur.t1 + 30, R.cur + (now - R.last) / 1000 * R.speed); R.last = now;
  if (R.cur >= BR.cur.t1 + 30) R.playing = false;
  if (!R.ui || now - R.ui > 250) { R.ui = now; brLive(); }
}
function drawBr(now) {
  const B = BR.cur, R = BR.rp; if (!B || !B.kills || !R || !R.on || $('win-br').hidden) return;
  brTick(now);
  const per = new Map();
  for (const k of B.kills) {
    if (k.t > R.cur) break;
    const i = idById.get(+k.s), vs = B.side.get(brGroupOf(k.v[1], k.v[2])) || 'C';
    const p = per.get(i) || { n: 0, A: 0, B: 0, C: 0 }; p.n++; p[vs]++; per.set(i, p);
    const age = (R.cur - k.t) / Math.max(R.speed, 1); /* seconds of real time since it happened */
    if (age < 2.5) { const x = toScreenX(curX[i]), y = toScreenY(curY[i]); if (onScreen(x, y)) { const a = age / 2.5; ring(x, y, 8 + a * 40, BR_COL[vs] + Math.round(255 * (1 - a)).toString(16).padStart(2, '0'), 2.4); } }
  }
  for (const [i, p] of per) {
    const x = toScreenX(curX[i]), y = toScreenY(curY[i]); if (!onScreen(x, y)) continue;
    const lead = p.A >= p.B && p.A >= p.C ? 'A' : p.B >= p.C ? 'B' : 'C';
    ring(x, y, 9 + Math.min(10, Math.sqrt(p.n) * 2), BR_COL[lead], 2);
    fxText(p.n + ' ✕', x + 12, y - 10, BR_COL[lead]);
  }
}

/* ---------- window ---------- */
function brShow() { const w = $('win-br'); w.hidden = false; $('wins').append(w); }
function brClose() { $('win-br').hidden = true; if (BR.rp) BR.rp.playing = false; invalidateFx(); }
const brMk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const brBtn = (label, fn, cls, id) => { const b = brMk('button', 'btn sm' + (cls ? ' ' + cls : ''), label); b.type = 'button'; b.addEventListener('click', fn); if (id) b.id = id; return b; };
function brLive() { /* replay clock and running totals (cheap, 4 times a second) */
  const B = BR.cur, R = BR.rp, box = $('brLive'); if (!B || !R || !box) return;
  const tot = { A: 0, B: 0, C: 0 }, n = { A: 0, B: 0, C: 0 }; let last = null;
  for (const k of B.kills) { if (k.t > R.cur) break; const vs = B.side.get(brGroupOf(k.v[1], k.v[2])) || 'C'; tot[vs] += k.isk; n[vs]++; last = k; }
  const t = Math.min(R.cur, B.t1);
  $('brClock').textContent = new Date(t * 1000).toISOString().slice(11, 19) + ' EVE · +' + fmtDur((t - B.t0) / 60);
  $('brSlider').value = String(Math.round(t));
  const max = Math.max(1, tot.A, tot.B, tot.C); box.textContent = '';
  for (const x of ['A', 'B', 'C']) {
    if (!B.S[x].pilots.size && !B.S[x].lost) continue;
    const row = brMk('div', 'brbar'), lab = brMk('span', '', (x === 'A' ? 'Us' : x === 'B' ? 'Enemy' : 'Third') + ' lost ' + n[x] + ' · ' + iskText(tot[x])), bar = brMk('i');
    bar.style.width = (100 * tot[x] / max).toFixed(1) + '%'; bar.style.background = BR_COL[x]; row.append(lab, bar); box.append(row);
  }
  if (last) box.append(brMk('div', 'sub', 'Last: ' + kbName(last.v[3], 'ship') + ' (' + kbName(brGroupOf(last.v[1], last.v[2]) || last.v[1]) + ') in ' + sName[idById.get(+last.s)] + ', ' + iskText(last.isk)));
}
function renderBrWin() {
  const box = $('brBody'); if (!box || $('win-br').hidden) return;
  box.textContent = ''; const B = BR.cur;
  if (!B || B.busy) { box.append(brMk('div', 'sub', 'Building the battle report…')); return; }
  if (B.err) { box.append(brMk('div', 'sub warnl', B.err)); return; }
  if (B.fleet) renderBrFleet(box); /* 0.17.3 */
  if (!B.kills.length) {
    if (!(B.fleet && B.fleet.kerr)) box.append(brMk('div', 'sub', 'No kills by the fleet\'s pilots, or by or against ' + kbName(BR.alliance, 'our alliance') + ' in the fleet\'s systems, during the fleet.'));
    brTextBox(box); return;
  }
  const sysTxt = [...B.sys].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([i, n]) => sName[i] + (B.sys.size > 1 ? ' ' + n : '')).join(' · ') + (B.sys.size > 4 ? ' +' + (B.sys.size - 4) : '');
  box.append(brMk('div', 'tgs', brDay(B.t0) + ' ' + brEt(B.t0) + '–' + brEt(B.t1) + ' EVE · ' + sysTxt), brMk('div', 'sub', B.kills.length + ' kill' + (B.kills.length === 1 ? '' : 's') + ' · ' + iskText(B.kills.reduce((t, k) => t + k.isk, 0)) + ' destroyed · ' + fmtDur((B.t1 - B.t0) / 60)));
  const tb = brMk('div', 'brsides');
  for (const x of ['A', 'B', 'C']) {
    const s = B.S[x]; if (!s.pilots.size && !s.lost) continue;
    const c = brMk('div', 'brside'); c.style.borderColor = BR_COL[x];
    const h = brMk('b', '', x === 'A' ? 'Us' : x === 'B' ? 'Enemy' : 'Third party'); h.style.color = BR_COL[x];
    c.append(h, brMk('div', '', s.pilots.size + ' pilots seen'), brMk('div', '', 'Lost ' + s.lost + ' · ' + iskText(s.iskLost)), brMk('div', '', 'Killed ' + iskText(s.iskKilled)), brMk('div', '', s.eff !== null ? 'Efficiency ' + s.eff + '%' : ''));
    c.append(brMk('div', 'sub', [...s.groups].sort((a, b) => b[1].size - a[1].size).slice(0, 5).map(([g, p]) => kbName(g) + ' ' + p.size).join(', ')));
    const ships = [...s.ships].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t, n]) => n + '× ' + kbName(t, 'ship'));
    if (ships.length) c.append(brMk('div', 'sub', 'Lost: ' + ships.join(', ')));
    tb.append(c);
  }
  box.append(tb);
  /* replay */
  const R = BR.rp, rc = brMk('div', 'row brrp');
  rc.append(brBtn(R.playing ? '❚❚ Pause' : '▶ Replay', () => brPlay(), 'pri', 'brPlay'));
  for (const sp of [1, 10, 60]) { const b = brBtn(sp + '×', () => { R.speed = sp; renderBrWin(); }, R.speed === sp ? 'on' : ''); b.dataset.speed = sp; b.setAttribute('aria-pressed', String(R.speed === sp)); rc.append(b); }
  const sl = brMk('input'); sl.type = 'range'; sl.id = 'brSlider'; sl.min = String(B.t0); sl.max = String(Math.max(B.t1, B.t0 + 1)); sl.step = '1'; sl.value = String(Math.round(Math.min(R.cur, B.t1))); sl.setAttribute('aria-label', 'Replay time');
  sl.addEventListener('input', () => { R.on = true; R.cur = +sl.value; R.playing = false; brLive(); invalidateFx(); $('brPlay').textContent = '▶ Replay'; });
  box.append(rc, sl, brMk('div', 'sub', '')); box.lastChild.id = 'brClock';
  const live = brMk('div', 'brlive'); live.id = 'brLive'; box.append(live);
  brTextBox(box);
  box.append(brMk('div', 'sub', 'Sides come from who shot whom: us (' + kbName(BR.alliance, 'our alliance') + ' and blues), their enemies, and a third party. Only pilots on killmails are counted.' + (B.partial ? ' Some kills had over 500 attackers; only 500 are kept.' : '')));
  brLive();
}
function brTextBox(box) { /* text, share */
  const ta = brMk('textarea'); ta.id = 'brText'; ta.rows = 6; ta.readOnly = true; ta.value = brText(); ta.setAttribute('aria-label', 'Battle report text');
  const cr = brMk('div', 'row'), B = BR.cur;
  cr.append(brBtn('Copy report', () => brCopy(ta.value, ta), '', 'brCopy'));
  if (B.saved) cr.append(brBtn('Copy saved link', () => brCopy(brSavedUrl(B.saved.id)), 'pri', 'brSavedLink'));
  else if (HU.me && (HU.me.fc || HU.me.admin)) { const b = brBtn(B.saving ? 'Saving…' : 'Save report', brSave, 'pri', 'brSave'); b.disabled = !!B.saving; cr.append(b); }
  if (B.kills && B.kills.length) cr.append(brBtn('Copy share link', brShareCopy, '', 'brShare'));
  box.append(ta, cr);
  if (!B.saved && !B.codeAsked) { B.codeAsked = true; brGetCode(B); } /* 0.17.66: once by itself; the button tries again */
  if (B.saved) box.append(brMk('div', 'sub', 'Saved' + (B.saved.by ? ' by ' + B.saved.by : '') + '; anyone with the saved link can open it until ' + new Date(B.saved.until).toISOString().slice(0, 10) + ' (pilot names and ships included).'));
  else if (cr.querySelector('#brSave')) box.append(brMk('div', 'sub', 'Save report keeps it for 90 days with its own link. Anyone with that link sees it, including pilot names and ships.'));
}
function renderBrFleet(box) { /* 0.17.3: the fleet part (FC/Admin only: the record comes from the room) */
  const B = BR.cur, F = B.fleet, C = B.fc, R = F.rec, fb = brMk('div', 'brfleet'); fb.id = 'brFleet';
  fb.append(brMk('b', '', 'Fleet ' + brDay(F.t0).slice(5) + ' ' + brEt(F.t0) + '–' + brEt(F.t1) + ' EVE · FC ' + (R.byName || '?')),
    brMk('div', '', C.pilots + ' pilot' + (C.pilots === 1 ? '' : 's') + ' · peak ' + (R.peak || 0) + ' at once · ' + R.sys.length + ' system' + (R.sys.length === 1 ? '' : 's') + ' · ' + fmtDur((F.t1 - F.t0) / 60)));
  for (const G of C.groups) { const r = brMk('div', 'opr' + (BR_FIRST.includes(G.name) ? ' ok' : '')); r.append(brMk('b', '', G.n + '× ' + brGroupLabel(G.name)), brMk('span', '', brShipsTxt(G))); fb.append(r); }
  if (C.noShip) fb.append(brMk('div', 'sub', C.noShip + ' pilot' + (C.noShip === 1 ? '' : 's') + ' without a ship type: they did not give the Ship type permission, and their ship was not in an EVE fleet list read by the FC as fleet boss.'));
  if (C.n) fb.append(brMk('div', 'sub', 'Black Ops bridge: ' + C.bridge + ' can take it · ' + C.conduit + ' conduit only · ' + C.neither + ' cannot be bridged.'));
  const d = brMk('details'), sm = brMk('summary', '', 'Pilots (' + C.pilots + ')'); d.append(sm);
  for (const p of R.pilots) { const r = brMk('div', 'opr'); r.append(brMk('b', '', p.name), brMk('span', '', p.ships.length ? p.ships.map((t) => (SDB.id.get(+t) || [0, kbName(+t, 'ship')])[1]).join(', ') : 'no ship type')); d.append(r); }
  fb.append(d, brMk('div', 'sub', 'From what pilots shared while the fleet was up (pilots who were OFF or HIDDEN are not in it). A pilot who changed ship counts once per ship type.'));
  fb.append(brMk('div', 'sub', 'Kills: a fleet pilot on the killmail during their time in the fleet (any system), or our kills in the fleet\'s systems during the fleet; 30 seconds either side.'));
  if (F.kerr) fb.append(brMk('div', 'sub warnl', 'Kills: ' + F.kerr + '.'));
  if (F.znote) fb.append(brMk('div', 'sub', F.znote + '.'));
  if (!B.saved && !F.zk && !F.kerr && F.rec.sys && F.rec.sys.length) { const r = brMk('div', 'row'); r.append(brBtn('Check zKillboard too', () => brOpenFleet(F.rec, true), '', 'brZk')); fb.append(r); }
  box.append(fb);
}
async function brCopy(text, ta) { try { await navigator.clipboard.writeText(text); flash('Copied.'); } catch (_) { if (ta) { ta.focus(); ta.select(); } flash('Copy did not work here: select the text and press Ctrl+C.'); } }

/* ---------- Ops section ---------- */
function renderBr() {
  const box = $('brList'); if (!box) return;
  box.textContent = '';
  $('brStat').textContent = BR.busy ? 'Reading our kills…' : BR.err || (BR.list ? BR.list.reduce((t, f) => t + f.n, 0) + ' kills by or against ' + kbName(BR.alliance, 'our alliance') + ' in the last ' + BR.days + ' day' + (BR.days === 1 ? '' : 's') + ' · recorded automatically' : '');
  if (!BR.list) return;
  const shown = BR.list.filter((f) => BR.singles || f.n >= 2);
  if (!shown.length) box.append(brMk('div', 'sub', BR.list.length ? 'Only single kills: tick "Show single kills".' : 'No kills recorded yet. The server records from 15 Dec 2026 on.'));
  for (const f of shown.slice(0, 30)) {
    const b = brMk('button', 'kbr brf'); b.type = 'button';
    const eff = f.iskWon + f.iskLost > 0 ? Math.round(100 * f.iskWon / (f.iskWon + f.iskLost)) : null;
    b.append(brMk('b', '', brDay(f.t0).slice(5) + ' ' + brEt(f.t0) + ' · ' + sName[f.main] + (f.sys.size > 1 ? ' +' + (f.sys.size - 1) : '')),
      brMk('span', '', f.n + ' kills · won ' + f.won + ' / lost ' + f.lost + (eff !== null ? ' · ' + eff + '%' : '') + ' · ' + iskText(f.iskWon + f.iskLost)));
    b.addEventListener('click', () => brOpen(f));
    box.append(b);
  }
}
async function brOpenCode(code) { /* 0.17.66: ask the relay what the code stands for */
  let q = null;
  try { const r = await fetch(huUrl() + '/link/' + code, { headers: { Accept: 'application/json' }, cache: 'no-store' }); if (r.ok) q = new URLSearchParams(String((await r.json()).src || '')); else if (r.status === 404) { flash('That report link does not exist, or is older than 90 days.'); return; } } catch (_) { q = null; }
  if (!q) { flash('The report link could not be read right now. Try again in a few minutes.'); return; }
  const m = /^(\d{9,11})-(\d{9,11})-([\d.]+)$/.exec(q.get('br') || ''), rp = /^[A-Za-z0-9_-]{16}$/.exec(q.get('rep') || '');
  if (m) brOpen({ t0: +m[1], t1: +m[2] }, m[3].split('.').filter(Boolean)); else if (rp) brOpenSaved(rp[0]);
  else location.replace(brPageBase() + '?r=' + code);
}
function bindBr() {
  $('brDays').value = String(BR.days);
  $('brDays').addEventListener('change', () => { BR.days = +$('brDays').value; brLoad(true); });
  $('brSingles').addEventListener('change', () => { BR.singles = $('brSingles').checked; renderBr(); });
  $('brRefresh').addEventListener('click', () => brLoad(true));
  $('brBox').addEventListener('toggle', () => { if ($('brBox').open) brLoad(false); });
  $('win-br').querySelector('.wx').addEventListener('click', brClose);
  const toFights = () => { showSub('ops'); setPanelOpen(true); const d = $('brBox'); d.open = true; brLoad(false); d.scrollIntoView({ block: 'nearest' }); };
  $('lkFights').addEventListener('click', toFights); /* v0.17.2: Links window */
  $('lkBr').addEventListener('click', async () => { await brLoad(false); const f = BR.list && BR.list.find((x) => x.n >= 2); if (f) brOpen(f); else { flash(BR.err || 'No fight with 2 or more kills recorded yet.'); toFights(); } });
  { /* 0.17.22: old and new share / saved links open the report page; "Replay on map" adds map=1 to stay here */
    const q = new URLSearchParams(location.search);
    if ((q.get('br') || q.get('rep') || q.get('r')) && !q.has('map')) { location.replace(location.origin + location.pathname.replace(/[^/]*$/, '') + 'report.html' + location.search); return; }
  }
  const m = /^(\d{9,11})-(\d{9,11})-([\d.]+)$/.exec(new URLSearchParams(location.search).get('br') || ''); /* share link */
  if (m) setTimeout(() => brOpen({ t0: +m[1], t1: +m[2] }, m[3].split('.').filter(Boolean)), 300);
  const rp = /^[A-Za-z0-9_-]{16}$/.exec(new URLSearchParams(location.search).get('rep') || ''); /* 0.17.4: saved report link */
  if (rp) setTimeout(() => brOpenSaved(rp[0]), 300);
  const cd = /^([A-Za-z0-9]{10}|[A-Za-z0-9_-]{16})$/.exec(new URLSearchParams(location.search).get('r') || ''); /* 0.17.66: a private link ("Replay on map") */
  if (cd) setTimeout(() => brOpenCode(cd[0]), 300);
}
