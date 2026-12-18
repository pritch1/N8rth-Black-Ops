/* ops: BLOPS › Ops (M17). Everything that needs the room rides on the existing 10-second HUNTERS sync: no new polling loops.
   - Shared op: FC/Admin share their target and planned jump route through the relay; every member sees it (map, Route, Ops).
   - Ready check: each pilot's blue-timer end goes with their report (only with the Jump fatigue permission); "fleet ready at".
   - Discord: the room Admin stores a webhook on the relay (never sent back); FC/Admin pages ask the relay to post alerts.
   - Watchlist (this browser only), local / d-scan reader (names looked up at EVE), after-action summary (our server's kill store).
   - Phone app: install button / instructions (the service worker itself is sw.js, registered in main.js). */
const OP = {
  cfg: { watch: [], watchN: 5, watchOn: true, readyMin: 10, discord: true, aarHours: 2, aarArea: 'op', aarN: 3 },
  seen: new Set(), hits: [], sent: new Map(), wasReady: false, local: null, aar: null, busy: false, install: null,
};
const OP_COL = '#7cf5c8';
function saveOps() { store.set('nbo.ops', JSON.stringify(OP.cfg)); }
function loadOps() {
  const o = readJson('nbo.ops'); if (!o || typeof o !== 'object') return;
  const c = OP.cfg;
  if (Array.isArray(o.watch)) c.watch = o.watch.filter((w) => w && ['char', 'corp', 'alliance'].includes(w.kind) && Number.isSafeInteger(+w.id) && +w.id > 0).slice(0, 100).map((w) => ({ kind: w.kind, id: +w.id, name: String(w.name || w.id).slice(0, 60) }));
  if (Number.isInteger(o.watchN) && o.watchN >= 0 && o.watchN <= 30) c.watchN = o.watchN;
  c.watchOn = o.watchOn !== false; c.discord = o.discord !== false;
  if ([0, 5, 10].includes(o.readyMin)) c.readyMin = o.readyMin;
  if (Number.isInteger(o.aarHours) && o.aarHours >= 1 && o.aarHours <= 6) c.aarHours = o.aarHours;
  if (['op', 'near'].includes(o.aarArea)) c.aarArea = o.aarArea;
  if (Number.isInteger(o.aarN) && o.aarN >= 0 && o.aarN <= 10) c.aarN = o.aarN;
  const s = readJson('nbo.opsSeen'); if (Array.isArray(s)) for (const k of s.slice(-1000)) OP.seen.add(k);
}
const opInRoom = () => HU.cfg.demo || HU.st === 'in';
const opLead = () => HU.cfg.demo || !!(HU.me && (HU.me.fc || HU.me.admin));
const opNow = () => Date.now() - (HU.cfg.demo ? 0 : HU.skew || 0); /* relay time */
const opT = (ms) => { const d = new Date(ms); return d.toISOString().slice(11, 16) + ' EVE (' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + ' local)'; };
const opSys = () => { const o = HU.op; if (!o) return null; const t = idById.get(+o.target); if (t === undefined) return null; return { t, route: (o.route || []).map((x) => idById.get(+x)).filter((i) => i !== undefined) }; };

/* ---------- what my report adds: my blue-timer end (relay time), only with the Jump fatigue permission ---------- */
function opBlue() {
  if (!(LG.state === 'in' && LG.hasFat)) return undefined;
  return TM.blueEnd > 0 ? Math.round(TM.blueEnd - TM.skew - (HU.skew || 0)) : 0; /* timer clock -> this computer -> relay clock */
}

/* ---------- shared op ---------- */
async function opShare(clear) {
  if (!opLead()) { flash('Only an FC or Admin sets the shared op.'); return; }
  let body;
  if (clear) body = { clear: true };
  else {
    if (TG.t < 0) { flash('Set a target first (Route tab), then share it.'); return; }
    const p = plShown() ? PL.res.path : TG.res && TG.res.path ? TG.res.path : [];
    body = { target: sysId(TG.t), route: p.map(sysId).slice(0, 60), ship: (SHIPS[RG.ship] || {}).name || '' };
  }
  if (HU.cfg.demo) { HU.op = clear ? null : { ...body, by: 1, byName: 'You (demo)', at: Date.now() }; opChanged(); flash(clear ? 'Shared op cleared (demo).' : 'Shared op set (demo: not sent).'); return; }
  try {
    const { s, j } = await huCall('op', body);
    if (s !== 200 || !j || !j.ok) { flash('The relay refused that (' + ((j && j.error) || s) + ').'); return; }
    HU.op = j.op; opChanged(); flash(clear ? 'Shared op cleared.' : 'Shared op sent to the room.');
  } catch (_) { flash('The relay could not be reached.'); }
}
function opUse() { const o = opSys(); if (!o) return; if (o.t === RG.origin) { flash('You are already at the op target.'); return; } setTarget(o.t, 'card'); }
function opChanged() { renderOps(); invalidateFx(); }

/* ---------- 0.17.3: Fleet up / Stand down (FC/Admin). While a fleet is up the room records who reports, the ship types they fly and
   the systems the fleet passes through; Stand down ends it and opens the fleet report (battle report window). Members see only that a
   fleet is up. The record goes 24 h after the end. ---------- */
const OP_DEMO_SHIPS = [22430, 22436, 11969, 12038, 11957, 22440];
function opDemoFleet(action) {
  const now = Date.now(), D = OP.demoFleet;
  if (action === 'up') {
    const pilots = HU.roster.filter((e) => !e.stale).map((e, k) => ({ id: e.id, name: e.name, ships: [OP_DEMO_SHIPS[k % OP_DEMO_SHIPS.length]], first: now, last: now }));
    OP.demoFleet = { t0: now, t1: 0, byName: 'You (demo)', endByName: '', peak: pilots.length, sys: [...new Set(HU.roster.filter((e) => !e.stale).map((e) => e.sys))], pilots };
    flash('Fleet up (demo: nothing is sent).');
  } else if (action === 'down') { if (!D || D.t1) return; D.t1 = now; D.endByName = 'You (demo)'; brOpenFleet(D); }
  else if (action === 'read') { if (D) brOpenFleet(D); }
  else if (action === 'forget') OP.demoFleet = null;
  const F = OP.demoFleet; HU.fleet = F ? { t0: F.t0, t1: F.t1, byName: F.byName, n: F.pilots.length } : null; renderOps();
}
/* 0.17.6 + 0.17.8: EVE's fleet list (EVE gives it to the fleet boss only, Fleet permission). The boss's page sends every member's
   ship, system and name once a minute; the relay places members who do not report themselves on FC/Admin maps (as FLEET, "EVE fleet")
   and in the fleet record. Only the boss needs the page open. */
const OP_NAMES = new Map();
async function opFleetNames(ids) {
  const need = ids.filter((id) => !OP_NAMES.has(id));
  for (let k = 0; k < need.length; k += 900) { try { for (const x of await opPost2('/universe/names', need.slice(k, k + 900))) OP_NAMES.set(x.id, x.name); } catch (_) { /* sent without a name; the relay may know it */ } }
}
async function opFleetShips(force) {
  const F = HU.fleet, now = Date.now(), st = OP.fleetShips || (OP.fleetShips = { at: 0 });
  if (HU.cfg.demo || !opLead() || !F || F.t1 || LG.state !== 'in') return;
  if (!LG.hasFleet) { if (st.why !== 'perm') { st.why = 'perm'; renderOps(); } return; }
  if (st.busy || (!force && now - st.at < 60000)) return;
  st.busy = true; st.at = now;
  try {
    const f = await esiAuth('/characters/' + LG.id + '/fleet');
    if (f.status === 404) st.why = 'nofleet';
    else if (f.status !== 200 || !f.json || !f.json.fleet_id) st.why = 'esi';
    else {
      const m = await esiAuth('/fleets/' + f.json.fleet_id + '/members');
      if (m.status === 403 || m.status === 404) st.why = 'boss';
      else if (m.status !== 200 || !Array.isArray(m.json)) st.why = 'esi';
      else {
        const raw = m.json.filter((x) => x && +x.character_id > 0 && +x.ship_type_id > 0).slice(0, 300);
        await opFleetNames(raw.map((x) => +x.character_id));
        const members = raw.map((x) => ({ id: +x.character_id, ship: +x.ship_type_id, sys: +x.solar_system_id || 0, name: OP_NAMES.get(+x.character_id) || '' }));
        const { s, j } = await huCall('fleet', { action: 'ships', members });
        if (s === 200 && j && j.ok) { st.why = ''; st.n = members.length; st.matched = j.matched; st.placed = +j.placed || 0; if (typeof huPoll === 'function') huPoll(); st.added = (st.added || 0) + (+j.added || 0); st.when = now; if (j.fleet) HU.fleet = { t0: j.fleet.t0, t1: j.fleet.t1, byName: j.fleet.byName, n: j.fleet.pilots.length }; }
        else st.why = 'relay';
      }
    }
  } catch (_) { st.why = 'esi'; }
  st.busy = false; renderOps();
}
function opFleetShipsLine() {
  const st = OP.fleetShips; if (!st) return '';
  if (st.why === 'perm') return 'Ships of pilots without the Ship type permission are not filled in: your login has no Fleet permission (log out and in again).';
  if (st.why === 'nofleet') return 'Ships from the EVE fleet: EVE says you are not in a fleet.';
  if (st.why === 'boss') return 'EVE fleet: EVE gives the member list to the fleet boss only. The fleet boss must run Fleet up (or be FC here) with this page open to show the whole fleet.';
  if (st.why === 'esi' || st.why === 'relay') return 'Ships from the EVE fleet: could not be read just now; it tries again every minute.';
  if (st.when) return 'EVE fleet read at ' + new Date(st.when).toISOString().slice(11, 16) + ' EVE: ' + st.n + ' in the fleet' + (st.placed ? ', ' + st.placed + ' shown on the map from EVE (they do not run the tool)' : '') + '. Every member is in the fleet record. Keep this page open while you are fleet boss.';
  return '';
}
async function opFleet(action) {
  if (!opLead()) { flash('Only an FC or Admin runs Fleet up.'); return; }
  if (HU.cfg.demo) { opDemoFleet(action); return; }
  if (OP.fleetBusy) return;
  OP.fleetBusy = true; renderOps();
  try {
    if (action === 'down') await opFleetShips(true); /* the last ships before the record closes */
    const { s, j } = action === 'read' ? await huCall('fleet') : await huCall('fleet', { action });
    if (s !== 200 || !j || !j.ok) flash(j && j.error === 'no_fleet' ? 'No fleet is up (a fleet ends by itself after 12 hours).' : 'The relay refused that (' + ((j && j.error) || s) + ').');
    else {
      const F = j.fleet; HU.fleet = F ? { t0: F.t0, t1: F.t1, byName: F.byName, n: F.pilots.length } : null;
      if (action === 'up') { flash('Fleet up: the room now records who reports, their ships and the systems.'); OP.fleetShips = null; setTimeout(() => opFleetShips(true), 0); }
      else if (action === 'forget') flash('Fleet record forgotten.');
      else if (F) brOpenFleet(F); else flash('There is no fleet record (it goes 24 hours after the fleet ends).');
    }
  } catch (_) { flash('The relay could not be reached.'); }
  OP.fleetBusy = false; renderOps();
}
/* 0.17.9: the server reads the EVE fleet itself. An FC/Admin gives a fleet-only EVE key once (one extra EVE login, fleet permission
   only); the relay keeps it encrypted and reads the fleet every minute while a fleet is up. No page has to stay open. */
async function opFleetKeyReturn(code, rec) {
  try {
    const j = await tokenCall({ grant_type: 'authorization_code', code, client_id: rec.cid, code_verifier: rec.v });
    const who = readIdentity(j.access_token, rec.cid);
    if (LG.id && who.id !== LG.id) { flash('You picked ' + who.name + ' on EVE\'s page: pick ' + LG.name + ' (the character logged in here).'); return; }
    if (!j.refresh_token) { flash('EVE gave no lasting key; try again.'); return; }
    for (let i = 0; i < 40 && !(HU.st === 'in' && huReady()); i++) await new Promise((r) => setTimeout(r, 250)); /* the room comes back after the reload */
    const { s, j: k } = await huCall('fleetkey', { rt: j.refresh_token, cid: rec.cid });
    if (s === 200 && k && k.ok) { flash('Done: when you are fleet boss in EVE, the fleet record and its report start by themselves. Nobody needs this page open.'); HU.fk = { ...(HU.fk || {}), mine: true }; }
    else flash('The server refused the fleet key (' + ((k && k.error) || s) + ').');
  } catch (e) { flash('The fleet key could not be set up: ' + String(e && e.message || e)); }
  renderOps();
}
async function opFleetKeyStop() {
  const { s, j } = await huCall('fleetkey', { stop: true });
  if (s === 200 && j && j.ok) { flash('Stopped: the server deleted your fleet key.'); HU.fk = { ...(HU.fk || {}), mine: false }; } else flash('Could not stop (' + ((j && j.error) || s) + ').');
  renderOps();
}
function opFleetSrvLine() {
  const K = HU.fk; if (!K) return '';
  const v = K.srv, hm = (ms) => new Date(ms).toISOString().slice(11, 16), who = (K.names || []).join(', ');
  if (v && v.at && !v.err) return 'Server read the EVE fleet at ' + hm(v.at) + ' EVE (' + v.by + ' is boss): ' + v.n + ' in the fleet, on the map for FC/Admin.';
  if (v && v.err) return 'Server fleet read' + (v.errAt ? ' at ' + hm(v.errAt) + ' EVE' : '') + ': ' + v.err + (/not fleet boss|not in a fleet/.test(v.err) ? '. The pilot who gave the key must be fleet boss in game.' : '') + '.';
  return who ? 'Fleet keys on the server: ' + who + '. The server reads the fleet every minute while a fleet is up.' : '';
}
function opAutoLines(B) { /* 0.17.14 (item 45): watching for a fleet, and the last automatic reports */
  const K = HU.fk; if (!K) return;
  const who = (K.names || []).join(', '), hm = (ms) => new Date(ms).toISOString().slice(11, 16), day = (ms) => new Date(ms).toISOString().slice(5, 10);
  if (who && !(HU.fleet && !HU.fleet.t1)) B.append(opMk('div', 'sub', 'Watching for a fleet: when ' + who + ' is fleet boss in EVE, the fleet record starts by itself (checked every 2 minutes).'));
  for (const a of (K.auto || []).slice(0, 3)) {
    const row = opMk('div', 'sub'), l = opMk('a', '', 'Open report');
    l.href = 'report.html?rep=' + encodeURIComponent(a.id); l.target = '_blank'; l.rel = 'noopener';
    row.append('Saved automatically: ' + day(a.t0) + ' ' + hm(a.t0) + '–' + hm(a.t1) + ' EVE · ' + a.byName + ' · ' + a.kills + ' kills and losses · ', l);
    B.append(row);
  }
}
function renderOpFleet() {
  const B = $('opFleet'); if (!B) return;
  B.textContent = '';
  if (!opInRoom()) { B.append(opMk('div', 'sub', 'Needs a HUNTERS room.')); return; }
  const F = HU.fleet, up = !!(F && !F.t1), lead = opLead(), hm = (ms) => new Date(ms).toISOString().slice(11, 16);
  if (up) B.append(opMk('div', 'tgs ok', 'Fleet up since ' + opT(F.t0) + ' · ' + (F.byName || 'FC') + (F.auto ? ' (started by itself)' : '') + ' · ' + F.n + ' pilot' + (F.n === 1 ? '' : 's') + ' recorded'));
  else if (F) B.append(opMk('div', 'tgs', 'Last fleet ' + hm(F.t0) + '–' + hm(F.t1) + ' EVE · ' + (F.byName || 'FC') + ' · ' + F.n + ' pilot' + (F.n === 1 ? '' : 's')));
  else if (!lead) B.append(opMk('div', 'sub', 'No fleet is up.'));
  if (lead) {
    const r = opMk('div', 'row');
    r.append(up ? opBtn('Stand down', () => opFleet('down'), 'warn', 'opFleetDown') : opBtn('Fleet up', () => opFleet('up'), 'pri', 'opFleetUp'));
    if (F) r.append(opBtn('Fleet report', () => opFleet('read'), '', 'opFleetRep'));
    if (F && !up) r.append(opBtn('Forget', () => opFleet('forget'), '', 'opFleetForget'));
    if (OP.fleetBusy) r.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    B.append(r);
    if (!F) B.append(opMk('div', 'sub', 'Fleet up records who reports in this room, their ship types and the systems the fleet passes through. Stand down opens the fleet report: the fleet by ship type, and the kills its pilots were on, with ISK. An FC or Admin can save the report with its own link for 90 days.'));
  }
  if (lead && HU.me && !HU.cfg.demo) { /* 0.17.9 */
    const K = HU.fk || {}, r2 = opMk('div', 'row');
    r2.append(K.mine ? opBtn('Stop server fleet read', opFleetKeyStop, '', 'opFkStop') : opBtn('Let the server read my fleet', () => startLogin('fleetkey'), '', 'opFkGive'));
    B.append(r2);
    B.append(opMk('div', 'sub', K.mine ? 'The server holds your fleet-only EVE key (encrypted). When you are fleet boss in EVE, the fleet record starts by itself and shows the whole fleet with nobody\'s page open; when the EVE fleet closes it stands down and saves the report (a fleet with no kills or losses is not kept). Give the key in one room only.' : 'Fleet bosses: press this once (an EVE login that asks only for the fleet permission). Then every fleet you are boss of is recorded and its report saved by itself, even with your page closed.'));
  }
  if (up && lead && opFleetSrvLine()) B.append(opMk('div', 'sub', opFleetSrvLine()));
  if (lead && !HU.cfg.demo) opAutoLines(B);
  if (up && lead && opFleetShipsLine()) B.append(opMk('div', 'sub', opFleetShipsLine()));
  if (up && !lead) B.append(opMk('div', 'sub', 'While the fleet is up, your name and ship type are recorded for the FC\'s fleet report (kept 24 hours after it ends). HIDDEN and OFF are not recorded.'));
}

/* ---------- ready check ---------- */
function opReadyList() {
  const thr = OP.cfg.readyMin * 60000, now = opNow(), out = [];
  for (const e of HU.roster) {
    if (e.stale) continue;
    const at = e.blue === null || e.blue === undefined ? null : Math.max(0, +e.blue - thr);
    out.push({ e, at, ready: at !== null && at <= now });
  }
  out.sort((a, b) => (a.at === null) - (b.at === null) || (a.at || 0) - (b.at || 0) || a.e.name.localeCompare(b.e.name));
  const known = out.filter((x) => x.at !== null);
  const fleetAt = known.length ? Math.max(...known.map((x) => x.at)) : null;
  return { list: out, known: known.length, unknown: out.length - known.length, fleetAt, ready: known.length > 0 && known.every((x) => x.ready) };
}

/* ---------- Discord alerts (sent by FC/Admin pages only; the relay rate-limits and de-duplicates) ---------- */
async function opPost(kind, key, text) {
  if (HU.cfg.demo || !OP.cfg.discord || !(HU.me && (HU.me.fc || HU.me.admin))) return;
  const k = kind + ':' + key, t = OP.sent.get(k) || 0; if (Date.now() - t < 15 * 60000) return;
  OP.sent.set(k, Date.now()); if (OP.sent.size > 300) OP.sent.delete(OP.sent.keys().next().value);
  try { const { j } = await huCall('alert', { kind, key, text }); if (j && j.sent) OP.lastPost = { at: Date.now(), text }; else if (j && j.why === 'no_webhook') OP.cfg.discordNone = true; } catch (_) { /* best effort */ }
}
function opsAfterRoster() {
  { const sig = JSON.stringify([HU.fleet, HU.fk]); if (OP.cfg && sig !== OP.fleetSig) { OP.fleetSig = sig; renderOps(); } } /* 0.17.41: a fleet can now start and end by itself: redraw when the server says so */
  opFleetShips(false); /* 0.17.6: at most once a minute while a fleet is up */
  const R = opReadyList();
  if (R.ready && !OP.wasReady && R.known >= 1 && opInRoom()) {
    const text = 'Fleet ready: ' + R.known + ' pilot' + (R.known === 1 ? '' : 's') + ' under ' + OP.cfg.readyMin + ' min blue' + (R.unknown ? ', ' + R.unknown + ' without a shared timer' : '');
    if (opLead()) flash(text);
    opPost('ready', String(HU.op ? HU.op.at : Math.floor(Date.now() / 1800000)), text);
  }
  OP.wasReady = R.ready;
  if (opLead() && !HU.cfg.demo) {
    if (RG.origin >= 0) for (const e of HU.roster) {
      if (e.role !== 'trouble' || e.stale || e.me) continue;
      const s = huSys(e); if (s === undefined || !RG.inR[s] || sHigh[s]) continue;
      opPost('trouble', e.id + ':' + e.sys, e.name + ' in ' + sName[s] + ' is in jump range of ' + sName[RG.origin]);
    }
    const o = opSys();
    if (o) for (const i of new Set([...o.route, o.t])) for (const f of IN.flags.get(i) || []) if (f.type === 'camp' || f.type === 'gang')
      opPost('camp', sysId(i) + ':' + f.type, FLAG_NAME[f.type] + ' in ' + sName[i] + ' on the op route (' + f.src + '): ' + f.text);
  }
  if (UI.tab === 'blops' && UI.sub === 'ops') renderOps(); else renderOpNote();
}

/* ---------- watchlist ---------- */
async function opWatchAdd() {
  const kind = $('opWKind').value, name = $('opWName').value.trim();
  if (!name) return;
  const id = await huResolve(kind, name);
  if (!id) { flash('No ' + (kind === 'char' ? 'pilot' : kind === 'corp' ? 'corporation' : 'alliance') + ' called "' + name + '" (full name, not ticker).'); return; }
  if (OP.cfg.watch.some((w) => w.kind === kind && w.id === id)) { flash(name + ' is already on the watchlist.'); return; }
  OP.cfg.watch.push({ kind, id, name }); saveOps(); $('opWName').value = ''; renderOps(); kbStart(); flash(name + ' added to the watchlist.');
}
function opWatchHit(r) { /* which watched names took part in this kill */
  const out = [];
  for (const w of OP.cfg.watch) {
    if (w.kind === 'char' && (r.vc === w.id || r.ac.includes(w.id))) out.push(w);
    else if (w.kind === 'corp' && (r.vco === w.id || r.aco.includes(w.id))) out.push(w);
    else if (w.kind === 'alliance' && (r.va === w.id || r.sides.includes(w.id))) out.push(w);
  }
  return out;
}
function opsOnKills() {
  if (!OP.cfg.watch.length || !OP.cfg.watchOn) return;
  const here = hereSys() >= 0 ? hereSys() : RG.origin, h = here >= 0 ? gateHops(here) : null, o = opSys(), onOp = new Set(o ? [...o.route, o.t] : []);
  const now = Date.now(); let fresh = false;
  for (const r of KB.kills.values()) {
    if (OP.seen.has(r.id)) continue;
    OP.seen.add(r.id); fresh = true;
    if (now - r.t > 3600000) continue;
    const near = h && h[r.s] >= 0 && h[r.s] <= OP.cfg.watchN, op = onOp.has(r.s);
    if (!near && !op) continue;
    const who = opWatchHit(r); if (!who.length) continue;
    const text = 'Watchlist: ' + who.map((w) => w.name).join(', ') + ' on a kill in ' + sName[r.s] + (near ? ', ' + h[r.s] + ' jump' + (h[r.s] === 1 ? '' : 's') + ' from ' + sName[here] : '') + (op ? ' (op route)' : '');
    OP.hits.unshift({ at: now, text, i: r.s }); OP.hits.length = Math.min(OP.hits.length, 20);
    flash(text);
    try { if (window.Notification && Notification.permission === 'granted' && document.hidden) new Notification('NØRTH-BLACK-OPS', { body: text }); } catch (_) { /* not available */ }
  }
  if (fresh) { if (OP.seen.size > 1500) OP.seen = new Set([...OP.seen].slice(-1000)); store.set('nbo.opsSeen', JSON.stringify([...OP.seen].slice(-1000))); }
  if (UI.tab === 'blops' && UI.sub === 'ops') renderOps();
}

/* ---------- local / d-scan reader ---------- */
const OP_NOTE = new Set(['Carrier', 'Dreadnought', 'Lancer Dreadnought', 'Force Auxiliary', 'Supercarrier', 'Titan', 'Heavy Interdiction Cruiser', 'Interdictor', 'Force Recon Ship', 'Combat Recon Ship', 'Black Ops', 'Marauder']);
const opPost2 = (path, body) => esiJson(path, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
async function opRead() {
  const text = $('opPaste').value; if (!text.trim() || OP.busy) return;
  if (/\t/.test(text)) { /* d-scan */
    const p = parseScan(text), g = new Map();
    for (const r of p.rows) { const gn = SDB.groups[r.s[3]] || 'Other'; g.set(gn, (g.get(gn) || 0) + r.n); }
    OP.local = { kind: 'dscan', rows: p.rows, groups: [...g].sort((a, b) => b[1] - a[1]), total: p.rows.reduce((t, r) => t + r.n, 0), ignored: p.ignored };
    renderOps(); return;
  }
  const names = [...new Set(text.split(/\r?\n/).map((x) => x.trim()).filter((x) => x.length >= 3 && x.length <= 37))];
  if (!names.length) { flash('Paste one pilot name per line (Local), or a d-scan.'); return; }
  OP.busy = true; OP.local = { kind: 'local', busy: true, n: Math.min(names.length, 500) }; renderOps();
  try {
    const ids = await opPost2('/universe/ids', names.slice(0, 500)), chars = ids.characters || [];
    const aff = chars.length ? await opPost2('/characters/affiliation', chars.map((c) => c.id)) : [];
    const org = [...new Set(aff.flatMap((a) => [a.corporation_id, a.alliance_id]).filter(Boolean))];
    const nm = new Map(); for (let k = 0; k < org.length; k += 900) for (const x of await opPost2('/universe/names', org.slice(k, k + 900))) nm.set(x.id, x.name);
    const own = await opOwn(), blues = blueAlliances(), cut = Date.now() - 24 * 3600000, seen = new Map();
    for (const r of KB.kills.values()) if (r.t >= cut) for (const c of r.ac) seen.set(c, (seen.get(c) || 0) + 1);
    const groups = new Map(), byId = new Map(chars.map((c) => [c.id, c.name]));
    for (const a of aff) {
      const gid = a.alliance_id || a.corporation_id, kind = a.alliance_id ? 'alliance' : 'corporation';
      let G = groups.get(gid); if (!G) groups.set(gid, G = { id: gid, kind, name: nm.get(gid) || '#' + gid, blue: blues.has(gid) || gid === own.corp, pilots: [], kills: 0 });
      G.pilots.push(byId.get(a.character_id) || '#' + a.character_id); G.kills += seen.get(a.character_id) || 0;
    }
    OP.local = { kind: 'local', n: names.length, found: chars.length, missing: Math.min(names.length, 500) - chars.length, over: Math.max(0, names.length - 500), groups: [...groups.values()].sort((a, b) => b.pilots.length - a.pilots.length || b.kills - a.kills) };
  } catch (e) { OP.local = { kind: 'local', err: 'EVE (ESI) could not be reached to look up the names (' + (e && e.message || e) + ').' }; }
  OP.busy = false; renderOps();
}
async function opOwn() { /* my corporation and alliance (public; loaded once) */
  if (LG.state === 'in' && !(IN.cfg.own && IN.cfg.own.char === LG.id)) await loadOwn();
  return IN.cfg.own && IN.cfg.own.char === LG.id ? IN.cfg.own : {};
}
const opThreat = (k) => (k >= 5 ? ['high', '#ff5d5d'] : k >= 1 ? ['some', '#ffb454'] : ['none seen', '#8aa0b4']);

/* ---------- after-action summary ---------- */
function opAarDefault() { const o = HU.op; const t = o ? o.at - 30 * 60000 : Date.now() - OP.cfg.aarHours * 3600000; return new Date(t).toISOString().slice(0, 16).replace('T', ' '); }
function opArea() {
  if (OP.cfg.aarArea === 'op') { const o = opSys(); return o ? { set: new Set([...o.route, o.t]), label: 'op systems (' + (o.route.length || 1) + ')' } : null; }
  const c = sysFrom('opAarSys'), at = c >= 0 ? c : hereSys() >= 0 ? hereSys() : RG.origin; if (at < 0) return null;
  const h = gateHops(at), set = new Set(); for (let i = 0; i < N; i++) if (h[i] >= 0 && h[i] <= OP.cfg.aarN) set.add(i);
  return { set, label: 'within ' + OP.cfg.aarN + ' jumps of ' + sName[at] };
}
async function opAar() {
  const from = Date.parse($('opAarFrom').value.trim().replace(' ', 'T') + ':00Z');
  if (!Number.isFinite(from)) { flash('Start time: YYYY-MM-DD HH:MM (EVE time).'); return; }
  const area = opArea(); if (!area) { flash(OP.cfg.aarArea === 'op' ? 'There is no shared op. Pick "Within N jumps of a system" instead.' : 'Type a system (or log in, or set an origin).'); return; }
  const to = Math.min(from + OP.cfg.aarHours * 3600000, Date.now());
  OP.aar = { busy: true }; renderOps();
  let rows = null, src = 'our server (7-day kill store)';
  try {
    const u = inUrl(); if (!u) throw new Error('no server');
    const r = await fetch(u + '/api/v1/kills?from=' + Math.floor(from / 60000) + '&to=' + Math.ceil(to / 60000), { headers: { Accept: 'application/json' }, cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json(); if (!Array.isArray(j.kills)) throw new Error('bad answer');
    rows = j.kills.map((k) => ({ id: k[0], t: k[1] * 1000, s: idById.get(+k[2]), isk: (+k[5] || 0) * 1e6, va: +k[11] || 0, vco: +k[10] || 0, sides: (k[8] || []).filter((x) => x !== (+k[11] || +k[10])), aco: k[13] || [] }));
  } catch (e) {
    src = 'kills seen by this page this session (the server could not be read: ' + (e && e.message || e) + ')';
    rows = [...KB.kills.values()].map((r) => ({ id: r.id, t: r.t, s: r.s, isk: r.isk, va: r.va, vco: r.vco, sides: r.sides, aco: r.aco }));
  }
  const own = await opOwn(), blues = blueAlliances(), ours = (x) => !!x && (blues.has(x) || x === own.corp);
  const S = { n: 0, isk: 0, won: 0, wonIsk: 0, lost: 0, lostIsk: 0, sys: new Map(), big: null };
  for (const r of rows) {
    if (r.s === undefined || !area.set.has(r.s) || r.t < from || r.t > to) continue;
    S.n++; S.isk += r.isk; S.sys.set(r.s, (S.sys.get(r.s) || 0) + 1); if (!S.big || r.isk > S.big.isk) S.big = r;
    if (ours(r.va) || r.vco === own.corp) { S.lost++; S.lostIsk += r.isk; } else if (r.sides.some(ours) || r.aco.includes(own.corp)) { S.won++; S.wonIsk += r.isk; }
  }
  const top = [...S.sys].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const lines = ['NØRTH-BLACK-OPS after-action', new Date(from).toISOString().slice(0, 16).replace('T', ' ') + ' to ' + new Date(to).toISOString().slice(11, 16) + ' EVE, ' + area.label,
    'Kills in area: ' + S.n + ' (' + iskText(S.isk) + ')', 'Won: ' + S.won + ' (' + iskText(S.wonIsk) + ')', 'Lost: ' + S.lost + ' (' + iskText(S.lostIsk) + ')',
    'Efficiency: ' + (S.wonIsk + S.lostIsk > 0 ? Math.round(100 * S.wonIsk / (S.wonIsk + S.lostIsk)) + '%' : 'n/a'),
    top.length ? 'Busiest: ' + top.map(([i, n]) => sName[i] + ' ' + n).join(', ') : 'No kills in the area.',
    S.big ? 'Biggest: ' + iskText(S.big.isk) + ' in ' + sName[S.big.s] + ' (zkillboard.com/kill/' + S.big.id + '/)' : '',
    'Won/lost counts your alliance, your corporation and your blues. Source: ' + src + '.'].filter(Boolean);
  OP.aar = { S, text: lines.join('\n'), src };
  renderOps();
}
async function opCopy() {
  const t = $('opAarText'); if (!t) return;
  try { await navigator.clipboard.writeText(t.value); flash('Copied.'); } catch (_) { t.focus(); t.select(); flash('Selected: press Ctrl+C (or long-press › Copy).'); }
}

/* ---------- Discord settings (room Admin) ---------- */
async function opHook(op, extra) {
  if (!(HU.me && HU.me.admin)) return;
  try {
    const { s, j } = await huCall('admin', { op, ...(extra || {}) });
    if (s !== 200 || !j || !j.ok) { flash(j && j.error === 'bad_webhook' ? 'That is not a Discord webhook address (Server settings › Integrations › Webhooks › Copy Webhook URL).' : 'The relay refused that (' + ((j && j.error) || s) + ').'); return; }
    if (op === 'testHook') flash(j.sent ? 'Test message sent to Discord.' : 'Not sent (' + j.why.replace(/_/g, ' ') + ').');
    else if (op === 'setHook') { flash('Discord webhook saved on the relay. It is never shown again.'); $('opHookUrl').value = ''; }
    else if (op === 'clearHook') flash('Discord webhook removed.');
  } catch (_) { flash('The relay could not be reached.'); return; }
  await huAdminLoad(); renderOps();
}

/* ---------- panel ---------- */
const opMk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const opBtn = (label, fn, cls, id) => { const b = opMk('button', 'btn sm' + (cls ? ' ' + cls : ''), label); b.type = 'button'; b.addEventListener('click', fn); if (id) b.id = id; return b; };
function renderOpNote() { /* Route tab: one line about the shared op */
  const n = $('opRouteNote'), o = opSys(); if (!n) return;
  n.hidden = !o; n.textContent = '';
  if (!o) return;
  n.append(opMk('span', '', 'Shared op: ' + sName[o.t] + ' (' + (HU.op.byName || 'FC') + ') '), opBtn(TG.t === o.t ? 'Op target is set' : 'Use as my target', opUse, TG.t === o.t ? '' : 'pri', 'opUseRoute'));
}
function renderOps() {
  renderOpNote();
  const B = $('opShared'); if (!B) return;
  /* shared op */
  B.textContent = '';
  const o = opSys();
  if (!opInRoom()) B.append(opMk('div', 'sub', 'Join a HUNTERS room (or tick Demo mode there) to see the op your FC shares.'));
  else if (o) {
    B.append(opMk('div', 'tgs', 'Target ' + sName[o.t] + (HU.op.ship ? ' · ' + HU.op.ship : '') + ' · ' + (o.route.length > 1 ? o.route.length - 1 + (o.route.length === 2 ? ' jump' : ' jumps') + ' planned' : 'no route') + ' · by ' + (HU.op.byName || 'FC') + ' at ' + opT(HU.op.at)));
    if (o.route.length > 1) B.append(opMk('div', 'sub', o.route.map((i) => sName[i]).join(' › ')));
    const r = opMk('div', 'row'); r.append(opBtn(TG.t === o.t ? 'Op target is set' : 'Use as my target', opUse, TG.t === o.t ? '' : 'pri', 'opUse'), opBtn('Show', () => focusSystem(o.t))); B.append(r);
  } else B.append(opMk('div', 'sub', 'No shared op.'));
  if (opInRoom() && opLead()) {
    const r = opMk('div', 'row');
    r.append(opBtn('Share my target and route', () => opShare(false), 'pri', 'opSet')); if (o) r.append(opBtn('Clear the op', () => opShare(true), '', 'opClear'));
    B.append(r, opMk('div', 'sub', 'You are ' + (HU.cfg.demo ? 'in Demo mode' : HU.me.admin ? 'Admin' : 'FC') + ': this shares your current target and jump route (Route tab) with the room.'));
  }
  renderOpFleet(); /* 0.17.3 */
  /* ready check */
  const RB = $('opReady'); RB.textContent = '';
  if (!opInRoom()) RB.append(opMk('div', 'sub', 'Needs a HUNTERS room.'));
  else {
    const R = opReadyList(), now = opNow();
    RB.append(opMk('div', 'tgs' + (R.ready ? ' ok' : ''), R.known === 0 ? 'Nobody in view shares a blue timer yet.' : R.ready ? 'Fleet ready now (' + R.known + ' pilot' + (R.known === 1 ? '' : 's') + ').' : 'Fleet ready at ' + opT(R.fleetAt) + '.'));
    for (const x of R.list) {
      const row = opMk('div', 'opr' + (x.ready ? ' ok' : x.at === null ? ' unk' : ''));
      row.append(opMk('b', '', x.e.name + (x.e.me ? ' (you)' : '')), opMk('span', '', x.at === null ? 'no timer shared' : x.ready ? 'ready' : 'ready in ' + fmtDur((x.at - now) / 60000) + ' (' + new Date(x.at).toISOString().slice(11, 16) + ')'));
      RB.append(row);
    }
    if (R.unknown) RB.append(opMk('div', 'sub', 'Pilots show a timer only when they log in with the Jump fatigue permission. Only the pilots you can see are listed (FC and Admin see everyone).'));
    if (!(LG.state === 'in' && LG.hasFat) && !HU.cfg.demo) RB.append(opMk('div', 'sub warnl', 'Your own timer is not shared: this login has no Jump fatigue permission; log out and in again.'));
  }
  /* Discord (Admin) */
  const D = $('opDiscord'), DB = $('opDiscordBody'), isAd = !!(HU.me && HU.me.admin && !HU.cfg.demo);
  D.hidden = !(opInRoom() && opLead() && !HU.cfg.demo); DB.textContent = '';
  if (!D.hidden) {
    const l = opMk('label', 'chk sm'), c = opMk('input'); c.type = 'checkbox'; c.id = 'opDiscordOn'; c.checked = OP.cfg.discord; c.addEventListener('change', () => { OP.cfg.discord = c.checked; saveOps(); });
    l.append(c, document.createTextNode(' Send Discord alerts from this browser (FC/Admin)')); DB.append(l);
    if (isAd) {
      const A = HU.admin;
      if (!A) { DB.append(opMk('div', 'sub', 'Loading the room settings…')); if (!OP.adminAsk) { OP.adminAsk = true; huAdminLoad().then(() => { OP.adminAsk = false; if (HU.admin) renderOps(); }); } }
      else {
        DB.append(opMk('div', 'tgs' + (A.hook ? ' ok' : ''), A.hook ? 'A webhook is set on the relay.' : 'No webhook set.'));
        const r = opMk('div', 'row'), u = opMk('input'); maskField(u); u.id = 'opHookUrl'; u.placeholder = 'https://discord.com/api/webhooks/…';
        r.append(u, opBtn('Save', () => opHook('setHook', { url: u.value.trim() }), 'pri', 'opHookSave')); DB.append(r);
        const r2 = opMk('div', 'row'); r2.append(opBtn('Send test message', () => opHook('testHook'), '', 'opHookTest'), opBtn('Remove webhook', () => opHook('clearHook'), 'warn', 'opHookDel')); DB.append(r2);
        const d = (A.settings || {}).discord || {};
        for (const [k, t] of [['trouble', 'Trouble maker in jump range'], ['camp', 'Camp or gang on the op route'], ['ready', 'Fleet ready']]) {
          const l2 = opMk('label', 'chk sm'), c2 = opMk('input'); c2.type = 'checkbox'; c2.checked = d[k] !== false; c2.dataset.alert = k; c2.addEventListener('change', () => opHook('discord', { [k]: c2.checked })); l2.append(c2, document.createTextNode(' ' + t)); DB.append(l2);
        }
        DB.append(opMk('div', 'sub', 'The address stays on the relay and is never sent back to any page. Posts: at most 12 an hour, each alert once per 15 minutes, no @mentions or links. Anyone in that Discord channel sees the systems and pilot names in the alerts.'));
      }
    } else DB.append(opMk('div', 'sub', 'The room Admin sets the Discord webhook. Alerts from FC pages are posted only if one is set.'));
    if (OP.lastPost) DB.append(opMk('div', 'sub', 'Last post ' + new Date(OP.lastPost.at).toISOString().slice(11, 16) + ': ' + OP.lastPost.text));
  }
  /* watchlist */
  const W = $('opWatch'); W.textContent = '';
  if (!OP.cfg.watch.length) W.append(opMk('div', 'sub', 'Nobody on the watchlist.'));
  for (const w of OP.cfg.watch) { const r = opMk('div', 'hur'); r.append(opMk('span', 'grow', (w.kind === 'char' ? 'Pilot ' : w.kind === 'corp' ? 'Corporation ' : 'Alliance ') + w.name), opBtn('Remove', () => { OP.cfg.watch = OP.cfg.watch.filter((x) => x !== w); saveOps(); renderOps(); })); W.append(r); }
  const WH = $('opWatchHits'); WH.textContent = '';
  for (const h of OP.hits.slice(0, 8)) { const b = opMk('button', 'kbr', new Date(h.at).toISOString().slice(11, 16) + ' ' + h.text); b.type = 'button'; b.addEventListener('click', () => focusSystem(h.i)); WH.append(b); }
  if (OP.cfg.watch.length && !KB.at && !(IN.feed && IN.feed.at)) WH.append(opMk('div', 'sub', 'Waiting for the kill feed…'));
  /* local / d-scan */
  const L = $('opLocal'); L.textContent = ''; const X = OP.local;
  if (X && X.kind === 'dscan') {
    L.append(opMk('div', 'tgs', X.total + ' ships on d-scan' + (X.ignored ? ' (' + X.ignored + ' lines were not ships)' : '')));
    const note = X.rows.filter((r) => OP_NOTE.has(SDB.groups[r.s[3]]));
    if (note.length) L.append(opMk('div', 'tgs warn', 'Watch out: ' + note.map((r) => r.n + '× ' + r.s[1]).join(', ')));
    for (const [g, n] of X.groups.slice(0, 15)) { const r = opMk('div', 'opr'); r.append(opMk('b', '', g), opMk('span', '', String(n))); L.append(r); }
  } else if (X && X.busy) L.append(opMk('div', 'sub', 'Looking up ' + X.n + ' names at EVE…'));
  else if (X && X.err) L.append(opMk('div', 'sub warnl', X.err));
  else if (X) {
    L.append(opMk('div', 'tgs', X.found + ' pilots in ' + X.groups.length + ' groups' + (X.missing > 0 ? ' · ' + X.missing + ' names not found' : '') + (X.over ? ' · ' + X.over + ' over the 500 limit skipped' : '')));
    for (const G of X.groups.slice(0, 25)) {
      const [lvl, col] = opThreat(G.kills), r = opMk('div', 'opr' + (G.blue ? ' ok' : ''));
      const th = opMk('span', '', G.blue ? 'blue' : 'threat: ' + lvl + (G.kills ? ' (' + G.kills + ' kills seen)' : '')); if (!G.blue) th.style.color = col;
      r.append(opMk('b', '', G.pilots.length + '× ' + G.name), th);
      const zb = opBtn('zKill', () => { G.zk = kbZk(G.kind, G.id); renderOps(); }); r.append(zb);
      L.append(r);
      if (G.zk) L.append(opMk('div', 'sub', zkLine(KB.zk.get(G.kind + ':' + G.id))));
      L.append(opMk('div', 'sub opn', G.pilots.slice(0, 12).join(', ') + (G.pilots.length > 12 ? ' +' + (G.pilots.length - 12) : '')));
    }
    L.append(opMk('div', 'sub', 'Threat is rough: kills these pilots made in the last 24 h that this page has seen. zKillboard stats are best-effort.'));
  }
  /* after-action */
  if (!$('opAarFrom').value) $('opAarFrom').value = opAarDefault();
  $('opAarSysRow').hidden = OP.cfg.aarArea !== 'near';
  const AB = $('opAar'); AB.textContent = ''; const Y = OP.aar;
  $('opAarOut').hidden = !(Y && Y.text);
  if (Y && Y.busy) AB.append(opMk('div', 'sub', 'Reading kills…'));
  else if (Y && Y.text) { $('opAarText').value = Y.text; const S = Y.S; AB.append(opMk('div', 'tgs', S.n + ' kills · won ' + S.won + ' (' + iskText(S.wonIsk) + ') · lost ' + S.lost + ' (' + iskText(S.lostIsk) + ')')); }
  /* phone app */
  const P = $('opApp'); P.textContent = '';
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (standalone) P.append(opMk('div', 'tgs ok', 'Running as an installed app.'));
  else if (OP.install) P.append(opBtn('Install app', async () => { const e = OP.install; OP.install = null; try { await e.prompt(); } catch (_) { /* dismissed */ } renderOps(); }, 'pri', 'opInstall'));
  P.append(opMk('div', 'sub', standalone ? 'The map works offline; kills, the room and EVE need a connection.' : 'iPhone/iPad (Safari): Share › Add to Home Screen. Android (Chrome): ⋮ › Install app (or the button above). The map then opens offline; kills, the room and EVE need a connection.'));
}

/* ---------- map: the shared op (route and target), mint ---------- */
function drawOps() {
  const o = opSys(); if (!o || !LY.op || !opInRoom()) return;
  const pts = o.route.map((i) => [toScreenX(curX[i]), toScreenY(curY[i])]);
  if (pts.length > 1) { fxc.save(); fxc.beginPath(); pts.forEach(([x, y], k) => (k ? fxc.lineTo(x, y) : fxc.moveTo(x, y))); fxc.strokeStyle = 'rgba(7,11,18,0.75)'; fxc.lineWidth = 5; fxc.stroke(); fxc.setLineDash([3, 5]); fxc.strokeStyle = OP_COL; fxc.lineWidth = 2.2; fxc.stroke(); fxc.restore(); }
  const x = toScreenX(curX[o.t]), y = toScreenY(curY[o.t]); if (!onScreen(x, y)) return;
  diamond(x, y, 11, OP_COL, 'rgba(124,245,200,0.15)', 2); fxText('OP', x + 13, y + 14, OP_COL);
}

function bindOps() {
  loadOps();
  $('opReadyMin').value = String(OP.cfg.readyMin);
  $('opReadyMin').addEventListener('change', () => { OP.cfg.readyMin = +$('opReadyMin').value; saveOps(); OP.wasReady = opReadyList().ready; renderOps(); });
  $('opWAdd').addEventListener('click', opWatchAdd);
  $('opWName').addEventListener('keydown', (e) => { if (e.key === 'Enter') opWatchAdd(); });
  $('opWN').value = String(OP.cfg.watchN); $('opWN').addEventListener('change', () => { const n = parseInt($('opWN').value, 10); if (n >= 0 && n <= 30) { OP.cfg.watchN = n; saveOps(); } else $('opWN').value = String(OP.cfg.watchN); });
  $('opWOn').checked = OP.cfg.watchOn; $('opWOn').addEventListener('change', () => { OP.cfg.watchOn = $('opWOn').checked; saveOps(); });
  $('opRead').addEventListener('click', opRead);
  $('opPasteClear').addEventListener('click', () => { $('opPaste').value = ''; OP.local = null; renderOps(); });
  $('opAarHours').value = String(OP.cfg.aarHours); $('opAarHours').addEventListener('change', () => { OP.cfg.aarHours = +$('opAarHours').value; saveOps(); });
  $('opAarArea').value = OP.cfg.aarArea; $('opAarArea').addEventListener('change', () => { OP.cfg.aarArea = $('opAarArea').value; saveOps(); renderOps(); });
  $('opAarN').value = String(OP.cfg.aarN); $('opAarN').addEventListener('change', () => { const n = parseInt($('opAarN').value, 10); if (n >= 0 && n <= 10) { OP.cfg.aarN = n; saveOps(); } else $('opAarN').value = String(OP.cfg.aarN); });
  $('opAarGo').addEventListener('click', opAar);
  $('opAarCopy').addEventListener('click', opCopy);
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); OP.install = e; renderOps(); });
  if (OP.cfg.watch.length) kbStart();
  OP.bound = true; renderOps();
}
