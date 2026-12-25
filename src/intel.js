/* offers: bluesFail, bluesFrom, bluesOut, setBlues, bluesReturn, MK_TYPES, HB_KIND, IN, inUrl, esiQ, sysId, saveIntel, blueAlliances, sovOf, harbourOf, esiJson, loadSov, loadOwn, FLAG_NAME, intelChanged, feedTick, startIntel, stopIntel, checkAlerts, intelTick, onScreen, drawIntel, intelRows, intelActions, dangerOf, renderIntel, bindIntel */
/* intel: threat intel (M9). Sovereignty, hourly kills/jumps flags (camp / gang), blues, harbours (Keepstar / Fortizar / blue sov),
   avoid list, markers with 2-hour expiry (cyno jammers permanent), hunter zones, alerts for new flags on route / in range,
   and a live kill feed: our Cloudflare worker first, zKillboard R2Z2 read directly from the browser as fallback (experimental).
   It starts with the login (0.17.98), or with the page once the Intel tab has been opened (remembered). */
const MK_TYPES = { lancer: ['Lancer dreads', 'L', '#ff6b6b'], caphunt: ['Capital hunters', 'H', '#ff9f43'], gang: ['Gang', 'G', '#ffb84d'], camp: ['Gate camp', 'C', '#ff5252'], jammer: ['Cyno jammer', 'J', '#c792ea'] };
const MK_LIFE = 2 * 3600000;
const HB_KIND = { K: 'Keepstar', F: 'Fortizar', O: 'Other citadel' };
const IN = {
  cfg: { auto: false, blues: [], bluesAt: 0, own: null, harb: [], avoid: [], marks: [], reach: 8, campShips: 3, campPods: 1, gangShips: 6, alert: true, feed: true, seen: {} },
  started: false, sov: null, sovAt: 0, sovTried: 0, sovFailed: false,
  flags: new Map(),          /* system index -> [{ type: camp|gang|fight, src: 'ESI hourly'|'live feed', text }] */
  zone: new Uint8Array(N),   /* 1 = inside a hunter zone */
  alerts: [],                /* newest first: { at, text, i } */
  feed: { mode: 'off', at: 0, data: null, err: '', seq: 0, kills: [], fails: 0 },
  ownFor: 0, timer: 0, feedTimer: 0,
};
const inUrl = () => (CONFIG.intelUrl || '').replace(/\/$/, '');
const esiQ = () => '?compatibility_date=' + CONFIG.esiDate + '&user_agent=' + enc('NORTH-BLACK-OPS/' + VERSION + ' (unofficial fan tool)');
const sysId = (i) => DATA.systems[i][0];

function saveIntel() { store.set('nbo.intel', JSON.stringify({ ...IN.cfg, harb: IN.cfg.harb.map((h) => [sysId(h.i), h.kind]), avoid: IN.cfg.avoid.map(sysId), marks: IN.cfg.marks.map((m) => [sysId(m.i), m.type, m.at]) }));  shChanged(); }
function loadIntel() {
  const o = readJson('nbo.intel'); if (!o || typeof o !== 'object') return;
  const c = IN.cfg, num = (v, a, b, d) => (Number.isFinite(+v) && +v >= a && +v <= b ? +v : d);
  c.auto = !!o.auto; c.alert = o.alert !== false; c.feed = o.feed !== false;
  c.reach = num(o.reach, 1, 20, 8); c.campShips = num(o.campShips, 1, 99, 3); c.campPods = num(o.campPods, 0, 99, 1); c.gangShips = num(o.gangShips, 1, 999, 6);
  c.blUp = !!o.blUp; if (Array.isArray(o.blues)) c.blues = o.blues.filter((b) => b && Number.isSafeInteger(+b.id) && typeof b.name === 'string').map((b) => ({ id: +b.id, name: b.name.slice(0, 60), kind: b.kind === 'corporation' ? 'corporation' : 'alliance', eve: !!b.eve })); c.bluesAt = Number.isFinite(+o.bluesAt) ? +o.bluesAt : 0;
  if (o.own && Number.isSafeInteger(+o.own.char)) c.own = { char: +o.own.char, alliance: +o.own.alliance || 0, corp: +o.own.corp || 0, name: String(o.own.name || '').slice(0, 60) };
  const idx = (id) => idById.get(+id);
  if (Array.isArray(o.harb)) for (const [id, k] of o.harb) { const i = idx(id); if (i !== undefined && HB_KIND[k]) c.harb.push({ i, kind: k }); }
  if (Array.isArray(o.avoid)) for (const id of o.avoid) { const i = idx(id); if (i !== undefined && !c.avoid.includes(i)) c.avoid.push(i); }
  if (Array.isArray(o.marks)) for (const [id, t, at] of o.marks) { const i = idx(id); if (i !== undefined && MK_TYPES[t] && Number.isFinite(+at)) c.marks.push({ i, type: t, at: +at }); }
  if (o.seen && typeof o.seen === 'object') for (const k in o.seen) if (Number.isFinite(+o.seen[k])) c.seen[k] = +o.seen[k];
}

/* ---------- blues and sovereignty ---------- */
function blueAlliances() { const s = new Set(IN.cfg.blues.filter((b) => b.kind === 'alliance').map((b) => b.id)); if (IN.cfg.own && IN.cfg.own.alliance) s.add(IN.cfg.own.alliance); return s; }
function sovOf(i) { return IN.sov ? IN.sov.get(sysId(i)) || 0 : 0; }
function harbourOf(i) { /* 'K' | 'F' | 'O' (pinned) | 'S' (blue sov) | '' */
  const h = IN.cfg.harb.find((x) => x.i === i); if (h) return h.kind;
  const sk = shHarbOf(i); if (sk) return sk; /* v0.17.2: alliance list */
  const a = sovOf(i); return a && blueAlliances().has(a) ? 'S' : '';
}
async function esiJson(path, opt) {
  let r = await fetch(ESI_BASE + path + esiQ(), opt);
  if (r.status === 404) r = await fetch(ESI_BASE + '/latest' + path + '/', opt);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
async function loadSov() {
  const now = Date.now();
  if ((IN.sovAt && now - IN.sovAt < 3600000) || (IN.sovTried && now - IN.sovTried < 300000)) return;
  IN.sovTried = now;
  try { const j = await esiJson('/sovereignty/map', { headers: { Accept: 'application/json' } }); IN.sov = new Map(j.filter((x) => x.alliance_id).map((x) => [x.system_id, x.alliance_id])); IN.sovAt = Date.now(); IN.sovFailed = false; }
  catch (_) { IN.sovFailed = true; }
  intelChanged();
  if (UI.tab === 'pulse') renderPulse(); /* v0.15.1: ratting hotspots leave blue space out */
}
async function loadOwn() { /* your own alliance is blue automatically (public character info, no extra permission) */
  if (LG.state !== 'in' || !LG.id || IN.ownFor === LG.id) return;
  IN.ownFor = LG.id;
  try {
    const c = await esiJson('/characters/' + LG.id, { headers: { Accept: 'application/json' } });
    let name = '';
    if (c.alliance_id) { try { const a = await esiJson('/alliances/' + c.alliance_id, { headers: { Accept: 'application/json' } }); name = a.name + (a.ticker ? ' [' + a.ticker + ']' : ''); } catch (_) { name = 'alliance ' + c.alliance_id; } }
    IN.cfg.own = { char: LG.id, alliance: +c.alliance_id || 0, corp: +c.corporation_id || 0, name };
    saveIntel(); intelChanged(); showBuildLink();
  } catch (_) { IN.ownFor = 0; }
}
/* ---------- blues: one list for everyone, kept on our server (0.17.81). IN.cfg.blues is this browser's copy of it ---------- */
const BL_KIND = { a: 'alliance', c: 'corporation' };
const bluesFrom = (rows) => rows.slice().sort((a, b) => String(a && a[2]).localeCompare(String(b && b[2]))).filter((x) => Array.isArray(x) && +x[0] > 0 && BL_KIND[x[1]]).map((x) => ({ id: +x[0], kind: BL_KIND[x[1]], name: String(x[2] || '#' + x[0]).slice(0, 60), eve: x[3] === 'e' }));
const bluesOut = () => IN.cfg.blues.map((b) => [b.id, b.kind === 'corporation' ? 'c' : 'a', b.name, b.eve ? 'e' : 'h']);
function setBlues(list, at) { IN.cfg.blues = list; if (at) IN.cfg.bluesAt = at; saveIntel(); intelChanged(); if (UI.tab === 'pulse') renderPulse(); }
async function blueOp(op, done) { /* the server makes the change; this page shows what the server answered */
  if (SH.loaded && !SH.canBlues) { bluesSay('The server does not share blues yet. Nothing was changed.'); return false; }
  const bad = await shOp({ blue: op }); bluesSay(bad ? 'Not saved: ' + bad + '.' : done); return !bad;
}
async function addBlue(name) {
  if (!advancedVisible()) { flash('Only an Admin of this page adds blues.'); return; } /* v0.15.1 */
  name = String(name || '').trim();
  if (name.length < 3) { flash('Type the full alliance or corporation name.'); return; }
  try {
    const j = await esiJson('/universe/ids', { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify([name]) });
    const hit = (j.alliances || [])[0] ? { ...(j.alliances[0]), kind: 'alliance' } : (j.corporations || [])[0] ? { ...(j.corporations[0]), kind: 'corporation' } : null;
    if (!hit) { flash('No alliance or corporation called "' + name + '". Check the spelling (full name, not ticker).'); return; }
    if (IN.cfg.blues.some((b) => b.id === hit.id)) { flash(hit.name + ' is already blue.'); return; }
    if (await blueOp({ add: [[hit.id, hit.kind === 'corporation' ? 'c' : 'a', hit.name, 'h']] }, hit.name + ' is blue for every pilot.')) $('inBlueName').value = '';
  } catch (_) { flash('Could not reach EVE (ESI) to look up that name. Try again later.'); }
}
function bluesSay(text) { if (!UI.open.has('settings')) openTool('settings'); $('blWrap').open = true; $('inBlueMsg').textContent = text; $('blWrap').scrollIntoView({ block: 'nearest' }); }
function bluesFail(why) { setStatus('', ''); bluesSay('Not read. ' + why); }
/* back from EVE with a pass for one thing: reading the alliance's contacts. Read once, then the pass is given back to EVE; nothing of it is kept */
async function bluesReturn(code, rec) {
  const bad = bluesFail;
  let rt = '';
  try {
    const j = await tokenCall({ grant_type: 'authorization_code', code, client_id: rec.cid, code_verifier: rec.v }), who = readIdentity(j.access_token, rec.cid); rt = j.refresh_token || '';
    for (let k = 0; k < 60 && !SH.loaded; k++) await new Promise((r) => setTimeout(r, 250)); /* the page has just been opened again */
    if (!SH.loaded || !SH.admin) { bad('Only an Admin of this page does this, logged in with their main.'); return; }
    const c = await esiJson('/characters/' + who.id, { headers: { Accept: 'application/json' } }), al = +c.alliance_id || 0;
    if (!al) { bad(who.name + ' is not in an alliance.'); return; }
    if (who.id !== LG.id && (+(await esiJson('/characters/' + LG.id, { headers: { Accept: 'application/json' } })).alliance_id || 0) !== al) { bad(who.name + ' is in another alliance. Pick ' + LG.name + ' on EVE\'s page.'); return; } /* another alliance\'s friends are not ours */
    const all = [];
    for (let page = 1, pages = 1; page <= pages; page++) {
      if (page > 20) { bad('EVE lists more contacts than this page can read.'); return; }
      const r = await fetch(ESI_BASE + '/alliances/' + al + '/contacts' + esiQ() + '&page=' + page, { headers: { Authorization: 'Bearer ' + j.access_token, Accept: 'application/json' }, cache: 'no-store' });
      if (!r.ok) { bad(r.status === 403 ? 'EVE did not allow it for ' + who.name + '.' : 'EVE answered ' + r.status + '. Try again later.'); return; } /* all pages or nothing: half a list would turn friends into targets */
      const rows = await r.json(), told = +r.headers.get('x-pages'); all.push(...rows); pages = told > 0 ? told : rows.length ? page + 1 : page; /* if EVE does not say how many pages: on until an empty one */
    }
    const good = all.filter((x) => +x.standing > 0 && (x.contact_type === 'alliance' || x.contact_type === 'corporation')).sort((a, b) => b.standing - a.standing), ids = good.map((x) => +x.contact_id), nm = new Map();
    for (let k = 0; k < ids.length; k += 900) for (const x of await esiJson('/universe/names', { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(ids.slice(k, k + 900)) })) nm.set(x.id, x.name);
    const eve = good.map((x) => ({ id: +x.contact_id, kind: x.contact_type, name: nm.get(+x.contact_id) || '#' + x.contact_id, eve: true }));
    if (!eve.length) { bad('EVE shows no contacts with good standing for this alliance. Your list stays as it was.'); return; }
    setStatus('', '');
    if (await blueOp({ eve: eve.slice(0, 1000).map((b) => [b.id, b.kind === 'corporation' ? 'c' : 'a', b.name]), at: Date.now() }, '')) { const kept = IN.cfg.blues.filter((b) => b.eve).length; bluesSay(kept + ' blues read from EVE and saved for every pilot.' + (kept < eve.length ? ' The list is full: ' + (eve.length - kept) + ' did not fit.' : '')); }
  } catch (e) { bad(String(e && e.message || e)); }
  finally { if (rt) revokeLogin(rt, rec.cid); }
}

/* ---------- flags: camp / gang from ESI hourly kills, plus the live feed ---------- */
function computeFlags() {
  IN.flags.clear();
  const add = (i, f) => { if (i === undefined || i < 0) return; const l = IN.flags.get(i) || []; if (!l.some((x) => x.type === f.type)) l.push(f); IN.flags.set(i, l); };
  const c = IN.cfg;
  if (ACT.at && ACT.kills) for (const [id, k] of ACT.kills) {
    const i = idById.get(id); if (i === undefined) continue;
    const ships = +k.ship_kills || 0, pods = +k.pod_kills || 0;
    if (ships >= c.gangShips) add(i, { type: 'gang', src: 'ESI hourly', text: ships + ' ship' + (ships === 1 ? '' : 's') + ', ' + pods + ' pod' + (pods === 1 ? '' : 's') + ' lost in the last hour' });
    else if (ships >= c.campShips && pods >= c.campPods) add(i, { type: 'camp', src: 'ESI hourly', text: ships + ' ship' + (ships === 1 ? '' : 's') + ', ' + pods + ' pod' + (pods === 1 ? '' : 's') + ' lost in the last hour' });
  }
  const d = IN.feed.data;
  if (d && IN.feed.at && Date.now() - IN.feed.at < 15 * 60000) {
    for (const x of d.camps || []) add(idById.get(+x.systemId), { type: 'camp', src: 'live feed', text: x.killmails + ' kills by ' + x.attackers + ' pilots (' + (x.repeatedAttackers || 0) + ' repeat)' });
    for (const x of d.fights || []) add(idById.get(+x.systemId), { type: 'fight', src: 'live feed', text: (x.phase || '').toLowerCase() + ' fight: ' + x.killmails + ' kills, ' + x.pilots + ' pilots' });
    for (const x of d.gangs || []) add(idById.get(+x.lastSystemId), { type: 'gang', src: 'live feed', text: x.attackers + ' pilots, ' + x.killmails + ' kills, last seen here' });
  }
}
function computeZone() {
  IN.zone.fill(0);
  const now = Date.now(), lim = IN.cfg.reach + 1e-9;
  for (const m of IN.cfg.marks) {
    if ((m.type !== 'lancer' && m.type !== 'caphunt') || now - m.at > MK_LIFE) continue;
    for (let i = 0; i < N; i++) { if (IN.zone[i]) continue; const dx = tX[i] - tX[m.i], dy = tY[i] - tY[m.i], dz = tZ[i] - tZ[m.i]; if (dx * dx + dy * dy + dz * dz <= lim * lim) IN.zone[i] = 1; }
  }
}
function pruneMarks() {
  const now = Date.now(), n = IN.cfg.marks.length;
  IN.cfg.marks = IN.cfg.marks.filter((m) => m.type === 'jammer' || now - m.at < MK_LIFE);
  for (const k in IN.cfg.seen) if (now - IN.cfg.seen[k] > 3 * 3600000) delete IN.cfg.seen[k];
  return n !== IN.cfg.marks.length;
}
const FLAG_NAME = { camp: 'Gate camp', gang: 'Gang', fight: 'Fight' };
const onRoute = () => new Set(plShown() ? PL.res.path : (TG.res && TG.res.path) || []); /* 0.17.98: the route the map draws */
function checkAlerts(was) { /* was: the route drawn before this news; the safe route may have moved away from it already.  once per system + type, and once more when it comes to lie on your route: remembered for 3 hours, also across reloads */
  if (!IN.cfg.alert || RG.origin < 0) return;
  const route = onRoute(), now = Date.now(), fresh = [];
  for (const [i, list] of IN.flags) {
    const left = !!was && was.has(i) && !route.has(i), where = route.has(i) || left ? 'on your route' : RG.inR[i] ? 'in range' : '';
    if (!where) continue;
    for (const f of list) {
      if (f.type === 'fight') continue;
      const key = f.type + ':' + sysId(i), onIt = where === 'on your route', S = IN.cfg.seen;
      if (S[key + ':route'] || (!onIt && S[key])) continue;
      S[key] = now; if (onIt) S[key + ':route'] = now;
      fresh.push({ at: now, i, text: FLAG_NAME[f.type] + ' ' + where + ': ' + sName[i] + ' (' + f.src + ')' + (left ? '. Your route now goes around it.' : '') });
    }
  }
  if (!fresh.length) return;
  fresh.sort((a, b) => b.text.includes('on your route') - a.text.includes('on your route'));
  IN.alerts = fresh.concat(IN.alerts).slice(0, 30); IN.alertCount = (IN.alertCount || 0) + 1;
  saveIntel();
  flash(fresh[0].text + (fresh.length > 1 ? '. And ' + (fresh.length - 1) + ' more: see Intel.' : ''), 9000);
  try { if (window.Notification && Notification.permission === 'granted' && document.hidden) new Notification('NØRTH-BLACK-OPS', { body: fresh[0].text }); } catch (_) { /* not available */ }
}
function intelChanged() { const was = onRoute(), had = plShown(); computeFlags(); computeZone(); if (TG.t >= 0) { computePlan(); renderPlan(); computeGates(); renderGates(); if (plShown() !== had || IN.fold !== TG.t) { IN.fold = TG.t; renderTarget(); } } checkAlerts(was); renderIntel(); renderHud();
  const sig = RG.list.filter((i) => dangerOf(i)).map((i) => i + dangerOf(i).type).join(); if (sig !== IN.rangeSig) { IN.rangeSig = sig; renderPanel(); } /* the Range list names the danger too */
  invalidateFx(); if (UI.open.has('system')) renderSystem(); }

/* ---------- live kill feed ---------- */
async function feedWorker() {
  const u = inUrl(); if (!u) throw new Error('no worker address');
  const r = await fetch(u + '/api/v1/intelligence', { headers: await intelHead(), cache: 'no-store' });
  if (!r.ok) throw new Error('worker HTTP ' + r.status);
  const j = await r.json();
  if (!j || !Array.isArray(j.camps)) throw new Error('worker sent no data');
  if (!j.generatedAt || Date.now() - j.generatedAt > 20 * 60000) throw new Error('worker data is stale');
  IN.feed.data = j; IN.feed.at = Date.now(); IN.feed.mode = 'worker'; IN.feed.err = '';
}
async function feedDirect() { /* zKillboard R2Z2 straight from the browser; camps worked out here from the last hour */
  const F = IN.feed, base = 'https://r2z2.zkillboard.com/ephemeral/';
  if (Date.now() - (F.readAt || 0) > 200000) F.seq = 0; F.readAt = Date.now(); /* after a pause: start at the newest, not hours behind */
  if (!F.seq) { const r = await fetch(base + 'sequence.json', { cache: 'no-store' }); if (!r.ok) throw new Error('R2Z2 HTTP ' + r.status); F.seq = +(await r.json()).sequence - 5; }
  for (let n = 0; n < 10; n++) {
    const r = await fetch(base + (F.seq + 1) + '.json', { cache: 'no-store' });
    if (r.status === 404) break;
    if (!r.ok) throw new Error('R2Z2 HTTP ' + r.status);
    const doc = await r.json(), k = doc && (doc.killmail || doc.esi || doc); F.seq++;
    kbPut(kbFromDoc(doc)); /* M11: keep the full killmail for the Kills window */
    if (k && k.solar_system_id) F.kills.push({ t: Date.parse(k.killmail_time) || Date.now(), s: +k.solar_system_id, chars: (k.attackers || []).map((a) => +a.character_id || 0).filter(Boolean).slice(0, 20) });
  }
  const now = Date.now(); F.kills = F.kills.filter((k) => now - k.t < 3600000);
  const by = new Map();
  for (const k of F.kills) { const g = by.get(k.s) || { n: 0, att: new Map() }; g.n++; for (const c of k.chars) g.att.set(c, (g.att.get(c) || 0) + 1); by.set(k.s, g); }
  const camps = [];
  for (const [s, g] of by) { const rep = [...g.att.values()].filter((x) => x >= 2).length; if (g.n >= 3 && g.att.size >= 3 && rep >= 2) camps.push({ systemId: s, killmails: g.n, attackers: g.att.size, repeatedAttackers: rep }); }
  F.data = { generatedAt: now, camps, fights: [], gangs: [] }; F.at = now; F.mode = 'direct'; F.err = '';
}
const wakesPilot = () => { try { return !!(IN.cfg.alert && window.Notification && Notification.permission === 'granted'); } catch (_) { return false; } }; /* an alert reaches a pilot who is in the game: then a hidden page may not be slow */
function stopIntel() { IN.started = false; clearInterval(IN.timer); clearTimeout(IN.feedTimer); IN.feedTimer = 0; IN.flags = new Map(); IN.feed.data = null; intelChanged(); } /* logged out: nothing more is asked */
async function feedTick() {
  clearTimeout(IN.feedTimer); IN.feedTimer = 0; IN.feedAt = Date.now();
  if (!IN.cfg.feed || !IN.started) { IN.feed.mode = 'off'; renderIntel(); return; }
  let next = 60000;
  try {
    if (IN.feed.mode !== 'direct' || IN.feed.fails % 10 === 9) await feedWorker(); /* retry the worker every 10th direct read */
    else throw new Error('use direct');
    IN.feed.fails = 0;
  } catch (e) {
    const why = e.message === 'use direct' ? '' : e.message;
    try { await feedDirect(); IN.feed.fails++; next = 6000; if (why) IN.feed.err = 'Our server: ' + why + '. Reading zKillboard directly.'; }
    catch (e2) { IN.feed.mode = 'failed'; IN.feed.err = 'Live feed unavailable (' + (why || 'server') + '; zKillboard: ' + e2.message + '). Using hourly ESI data only.'; IN.feed.fails++; next = 120000; }
  }
  intelChanged();
  if (IN.cfg.feed) IN.feedTimer = setTimeout(feedTick, IN.testDelay || (document.hidden && !wakesPilot() ? 300000 : next));
}

/* ---------- start / tick ---------- */
function startIntel(keep = true) { /* keep = false: for this visit only (PULSE needs it, but the pilot did not open Intel) */
  if (keep && !IN.cfg.auto) { IN.cfg.auto = true; saveIntel(); }
  if (IN.started) return;
  IN.started = true;
  intelTick(); feedTick();
  IN.timer = setInterval(intelTick, 60000);
}
async function intelTick() {
  if (document.hidden && Date.now() - (IN.tickAt || 0) < 290000) return; IN.tickAt = Date.now(); /* 0.17.98: a page nobody looks at asks every 5 minutes */
  if (pruneMarks()) saveIntel();
  if (LY.kills) kbStart(); /* M11: live kills on the map */
  loadOwn(); loadSov();
  await loadActivity();
  intelChanged();
}

/* ---------- map drawing (FX layer) ---------- */
function badge(x, y, txt, col, sq) {
  fxc.beginPath();
  if (sq) fxc.rect(x - 6, y - 6, 12, 12); else fxc.arc(x, y, 6.5, 0, 6.2832);
  fxc.fillStyle = 'rgba(7,11,18,0.88)'; fxc.fill(); fxc.strokeStyle = col; fxc.lineWidth = 1.6; fxc.stroke();
  fxc.font = 'bold 9px Bahnschrift,"Segoe UI",system-ui,sans-serif'; fxc.textAlign = 'center'; fxc.textBaseline = 'middle'; fxc.fillStyle = col; fxc.fillText(txt, x, y + 0.5);
  fxc.textAlign = 'left';
}
const onScreen = (x, y) => x > -14 && x < M.W + 14 && y > -14 && y < M.H + 14;
function drawIntel() {
  if (!IN.started) return;
  const r = Math.min(7, 1 + M.scale * 0.05), now = Date.now();
  if (LY.zones) {
    for (let i = 0; i < N; i++) if (IN.zone[i]) { const x = toScreenX(curX[i]), y = toScreenY(curY[i]); if (onScreen(x, y)) ring(x, y, r + 2.5, 'rgba(255,82,82,0.55)', 1.2); }
    if (M.t >= 1) for (const m of IN.cfg.marks) if ((m.type === 'lancer' || m.type === 'caphunt') && now - m.at < MK_LIFE) { /* true circle only in true-space mode */
      fxc.save(); fxc.setLineDash([6, 6]); ring(toScreenX(curX[m.i]), toScreenY(curY[m.i]), IN.cfg.reach * M.scale, 'rgba(255,82,82,0.6)', 1.4); fxc.restore();
    }
  }
  if (LY.harbours) {
    const blues = blueAlliances();
    if (IN.sov && blues.size) for (const [id, a] of IN.sov) { if (!blues.has(a)) continue; const i = idById.get(id); if (i === undefined) continue; const x = toScreenX(curX[i]), y = toScreenY(curY[i]); if (onScreen(x, y)) ring(x, y, r + 1.5, 'rgba(110,200,255,0.75)', 1.4); }
    for (const h of IN.cfg.harb) { const x = toScreenX(curX[h.i]), y = toScreenY(curY[h.i]); if (onScreen(x, y)) badge(x - r - 9, y, h.kind, h.kind === 'K' ? '#ffd24a' : h.kind === 'F' ? '#6fe0ff' : '#9fc3dc', true); }
  }
  for (const i of IN.cfg.avoid) { const x = toScreenX(curX[i]), y = toScreenY(curY[i]); if (!onScreen(x, y)) continue; fxc.beginPath(); fxc.moveTo(x - 6, y - 6); fxc.lineTo(x + 6, y + 6); fxc.moveTo(x + 6, y - 6); fxc.lineTo(x - 6, y + 6); fxc.strokeStyle = '#ff5252'; fxc.lineWidth = 2.2; fxc.stroke(); }
  if (LY.camps) for (const [i, list] of IN.flags) {
    const x = toScreenX(curX[i]), y = toScreenY(curY[i]); if (!onScreen(x, y)) continue;
    const t = list.some((f) => f.type === 'camp') ? 'camp' : list.some((f) => f.type === 'gang') ? 'gang' : 'fight';
    badge(x + r + 8, y - r - 6, t === 'camp' ? '!' : t === 'gang' ? 'G' : 'F', t === 'camp' ? '#ff5252' : t === 'gang' ? '#ffb84d' : '#c792ea', false);
  }
  if (LY.zones) for (const m of IN.cfg.marks) { const x = toScreenX(curX[m.i]), y = toScreenY(curY[m.i]); if (onScreen(x, y)) badge(x - r - 9, y + 12, MK_TYPES[m.type][1], MK_TYPES[m.type][2], false); }
}

/* ---------- System panel rows and right-click actions ---------- */
function intelRows(i, kv) {
  if (!IN.started) return;
  const a = sovOf(i), h = harbourOf(i);
  kv('Sovereignty', !IN.sov ? (IN.sovFailed ? 'could not be loaded' : 'loading…') : !a ? 'none' : blueAlliances().has(a) ? 'blue (friendly)' : 'foreign');
  if (h) kv('Harbour', h === 'S' ? 'blue sov' : HB_KIND[h]);
  for (const f of IN.flags.get(i) || []) kv(FLAG_NAME[f.type] + ' (' + f.src + ')', f.text);
  for (const m of IN.cfg.marks) if (m.i === i) kv('Marker', MK_TYPES[m.type][0] + (m.type === 'jammer' ? '' : ' · ' + Math.max(0, Math.ceil((MK_LIFE - Date.now() + m.at) / 60000)) + ' min left'));
  if (IN.zone[i]) kv('Hunter zone', 'inside reach of a hunter marker');
  if (IN.cfg.avoid.includes(i)) kv('Avoid list', 'yes');
}
const dangerOf = (i) => { const l = IN.flags.get(i) || []; return l.find((f) => f.type === 'camp') || l.find((f) => f.type === 'gang') || null; }; /* 0.17.98: what the card, the place pill and the Range list warn about */
function intelActions(i) {
  return [['Mark…', () => { startIntel(); $('inSys').value = sName[i]; setPanelOpen(true); showSub('intel'); const d = $('inType').closest('details'); if (d) d.open = true; $('inType').scrollIntoView({ block: 'center' }); $('inType').focus(); }],
    [IN.cfg.avoid.includes(i) ? 'Remove from avoid' : 'Avoid', () => toggleAvoid(i)], ...harbActions(i)];
}
/* v0.15.1: quick add of Keepstars, Fortizars and other citadels from the right-click (long-press) menu */
function harbActions(i) {
  const h = IN.cfg.harb.find((x) => x.i === i);
  if (h) return [['Remove ' + HB_KIND[h.kind], () => setHarb(i, '')]];
  return [['Add Keepstar', () => setHarb(i, 'K')], ['Add Fortizar', () => setHarb(i, 'F')], ['Add other citadel', () => setHarb(i, 'O')]];
}
function setHarb(i, kind) {
  IN.cfg.harb = IN.cfg.harb.filter((x) => x.i !== i);
  if (kind) IN.cfg.harb.push({ i, kind });
  saveIntel(); intelChanged(); flash(kind ? HB_KIND[kind] + ' added in ' + sName[i] + ' (a harbour for safe routes)' : 'Structure removed from ' + sName[i]);
}
function toggleAvoid(i) {
  const k = IN.cfg.avoid.indexOf(i);
  if (k >= 0) IN.cfg.avoid.splice(k, 1); else IN.cfg.avoid.push(i);
  saveIntel(); intelChanged(); flash(sName[i] + (k >= 0 ? ' removed from' : ' added to') + ' the avoid list');
}

/* ---------- Intel tab ---------- */
function sysFrom(inputId) { const v = $(inputId).value.trim().toLowerCase(); if (nameIdx.has(v)) return nameIdx.get(v); const l = sysMatches(v, 2); return l.length === 1 ? l[0] : -1; } /* a part of a name will do when only one system fits */
function inList(box, rows, empty) {
  box.textContent = '';
  if (!rows.length) { box.append(el('p', 'soon', empty)); return; }
  for (const [text, fn, x] of rows) {
    const d = el('div', 'il'), t = btn('ilt', text, fn); d.append(t);
    if (x) d.append(btn('ilx', '✕', x));
    box.append(d);
  }
}
function renderIntel() {
  if (!$('inStat')) return;
  const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m + ' min ago'; };
  const F = IN.feed;
  const st = [];
  st.push(ACT.at ? 'Kills/jumps: ESI, ' + ago(ACT.at) + ' (hourly data)' : ACT.failed ? 'Kills/jumps: could not be loaded' : 'Kills/jumps: loading…');
  st.push(IN.sovAt ? 'Sov: loaded ' + ago(IN.sovAt) : IN.sovFailed ? 'Sov: could not be loaded' : 'Sov: loading…');
  st.push(!IN.cfg.feed ? 'Live feed: off' : F.mode === 'worker' ? 'Live feed: our server, ' + ago(F.at) : F.mode === 'direct' ? 'Live feed: zKillboard direct (experimental), ' + ago(F.at) : F.mode === 'failed' ? 'Live feed: unavailable' : 'Live feed: starting…');
  $('inStat').textContent = st.join(' · ');
  $('inFeedErr').textContent = F.err || ''; $('inFeedErr').hidden = !F.err;
  const now = Date.now();
  { const ok = F.mode === 'worker' || F.mode === 'direct', top = $('inTop'); top.className = 'intop ' + (ok ? 'ok' : ACT.at ? 'part' : ''); top.textContent = ok ? 'Live · ' + ago(F.at) : ACT.at ? 'Hourly numbers only · ' + ago(ACT.at) : ACT.failed ? 'EVE could not be reached' : 'Loading…'; }
  const route = onRoute(), from = hereSys() >= 0 ? hereSys() : RG.origin, hops = from >= 0 && IN.flags.size ? gateHops(from) : null, far = (i) => (hops && hops[i] >= 0 ? hops[i] : 999), show = IN.shown || 6;
  const flags = [...IN.flags.entries()].map(([i, l]) => ({ i, l, w: !far(i) ? -1 : route.has(i) ? 0 : RG.inR[i] ? 1 : 2 })).sort((a, b) => a.w - b.w || far(a.i) - far(b.i) || sName[a.i].localeCompare(sName[b.i]));
  $('inFlagN').textContent = flags.length ? '(' + flags.length + ')' : '';
  const box = $('inFlags'); box.textContent = '';
  if (!flags.length) box.append(el('p', 'soon', ACT.at ? 'None right now.' : 'Waiting for data…'));
  for (const f of flags.slice(0, show)) { /* 0.17.81: name, what, how far on one line; the numbers under it */
    const b = btn('ifl', undefined, () => { focusSystem(f.i); select(f.i); }), t = el('div', 'iflt'); t.append(el('b', '', sName[f.i]));
    if (IN.alerts.some((a) => a.i === f.i && now - a.at < 15 * 60000)) t.append(el('i', 'ift new', 'new'));
    for (const k of new Set(f.l.map((x) => x.type))) t.append(el('i', 'ift ' + k, FLAG_NAME[k]));
    t.append(el('em', f.w === 0 ? 'rt' : '', f.w === 0 ? 'on your route' : (far(f.i) < 999 ? (far(f.i) ? far(f.i) + ' jump' + (far(f.i) === 1 ? '' : 's') : 'here') : '') + (f.w === 1 ? (far(f.i) < 999 ? ' · ' : '') + 'in range' : '')));
    b.append(t, el('span', '', f.l.map((x) => x.text).join(' · '))); box.append(b);
  }
  $('inMore').hidden = flags.length <= show; $('inMore').textContent = 'Show more (' + Math.max(0, flags.length - show) + ')';
  const past = IN.alerts.filter((a) => !IN.flags.has(a.i)).slice(0, 5); /* what is still on is in the rows, marked "new" */
  $('inAlerts').hidden = !past.length;
  if (past.length) inList($('inAlerts'), past.map((a) => [new Date(a.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + ' ' + a.text, () => focusSystem(a.i)]), '');
  inList($('inMarks'), IN.cfg.marks.map((m) => [MK_TYPES[m.type][0] + ' · ' + sName[m.i] + (m.type === 'jammer' ? ' · permanent' : ' · ' + Math.max(0, Math.ceil((MK_LIFE - now + m.at) / 60000)) + ' min left'), () => focusSystem(m.i), () => { IN.cfg.marks.splice(IN.cfg.marks.indexOf(m), 1); saveIntel(); intelChanged(); }]), 'No markers.');
  const shRows = SH.loaded && !SH.admin ? SH.harb.map(([id, k]) => [idById.get(+id), k]).filter(([i]) => i !== undefined && !IN.cfg.harb.some((h) => h.i === i)).map(([i, k]) => [HB_KIND[k] + ' · ' + sName[i] + ' (alliance)', () => focusSystem(i), null]) : [];
  inList($('inHarbs'), IN.cfg.harb.map((h) => [HB_KIND[h.kind] + ' · ' + sName[h.i], () => focusSystem(h.i), () => { IN.cfg.harb.splice(IN.cfg.harb.indexOf(h), 1); saveIntel(); intelChanged(); }]).concat(shRows), 'No pinned structures yet.');
  const blues = blueAlliances(); let sovN = 0; if (IN.sov) for (const a of IN.sov.values()) if (blues.has(a)) sovN++;
  $('inSovN').textContent = blues.size ? sovN + ' blue sov systems count as harbours (shown with a blue ring).' : 'Log in, or add your alliance as blue, to mark your sov systems as harbours.';
  { const e = IN.cfg.blues.filter((b) => b.eve).length, w = IN.cfg.blues.length - e; $('inBlueSum').textContent = (IN.cfg.blues.length ? e + ' from EVE' + (e && IN.cfg.bluesAt ? ' (' + new Date(IN.cfg.bluesAt).toISOString().slice(0, 10) + ')' : '') + ', ' + w + ' by hand. ' : 'No blues yet. ') + (SH.err ? 'Not saved for everyone: ' + SH.err + '.' : SH.loaded && !SH.canBlues ? 'Only on this browser until the server is updated.' : SH.loaded ? 'Every pilot gets this list; open pages within 5 minutes.' : 'Waiting for the server.'); $('inBlueAll').hidden = !IN.cfg.blues.length; }
  $('inOwn').textContent = IN.cfg.own && IN.cfg.own.alliance ? 'Your alliance (automatic): ' + (IN.cfg.own.name || IN.cfg.own.alliance) : 'Your alliance is added automatically after you log in.';
  const bEd = advancedVisible(); $('inBlueEdit').hidden = !bEd; $('blWrap').hidden = !bEd; /* 0.17.80: in Settings, Admin only */
  inList($('inBlues'), IN.cfg.blues.map((b) => [b.name + ' (' + b.kind + ')', () => {}, bEd ? () => blueOp({ del: b.id }, b.name + ' is no longer blue, for every pilot.') : null]), 'No extra blues.');
  inList($('inAvoids'), IN.cfg.avoid.map((i) => [sName[i], () => focusSystem(i), () => toggleAvoid(i)]), 'Nothing on the avoid list.');
}

function bindIntel() {
  loadIntel();
  const c = IN.cfg;
  $('inAlert').checked = c.alert; $('inFeed').checked = c.feed;
  $('inReach').value = c.reach; $('inCampShips').value = c.campShips; $('inCampPods').value = c.campPods; $('inGangShips').value = c.gangShips;
  $('inType').innerHTML = Object.entries(MK_TYPES).map(([k, v]) => '<option value="' + k + '">' + v[0] + (k === 'jammer' ? ' (permanent)' : ' (2 hours)') + '</option>').join('');
  $('inMark').addEventListener('click', () => {
    const i = sysFrom('inSys'); if (i < 0) { flash('Pick a system from the list.'); return; }
    const type = $('inType').value; IN.cfg.marks = IN.cfg.marks.filter((m) => !(m.i === i && m.type === type));
    IN.cfg.marks.push({ i, type, at: Date.now() }); saveIntel(); intelChanged(); flash(MK_TYPES[type][0] + ' marked in ' + sName[i]); $('inSys').value = '';
  });
  $('inHarbAdd').addEventListener('click', () => {
    const i = sysFrom('inHarbSys'); if (i < 0) { flash('Pick a system from the list.'); return; }
    IN.cfg.harb = IN.cfg.harb.filter((h) => h.i !== i); IN.cfg.harb.push({ i, kind: $('inHarbKind').value }); saveIntel(); intelChanged(); $('inHarbSys').value = '';
  });
  $('inAvoidAdd').addEventListener('click', () => { const i = sysFrom('inAvoidSys'); if (i < 0) { flash('Pick a system from the list.'); return; } if (!IN.cfg.avoid.includes(i)) toggleAvoid(i); $('inAvoidSys').value = ''; });
  $('inBlueAdd').addEventListener('click', () => addBlue($('inBlueName').value)); $('inBlueEve').addEventListener('click', () => startLogin('blues'));
  $('inMore').addEventListener('click', () => { IN.shown = (IN.shown || 6) + 20; renderIntel(); });
  $('inAlert').addEventListener('change', () => { c.alert = $('inAlert').checked; saveIntel(); });
  $('inFeed').addEventListener('change', () => { c.feed = $('inFeed').checked; saveIntel(); IN.feed.mode = c.feed ? 'starting' : 'off'; if (c.feed) feedTick(); else { clearTimeout(IN.feedTimer); IN.feed.data = null; intelChanged(); } });
  const numIn = (id, key, a, b) => $(id).addEventListener('change', () => { const v = +$(id).value; if (!(v >= a && v <= b)) { $(id).value = c[key]; flash('Use a number from ' + a + ' to ' + b + '.'); return; } c[key] = v; saveIntel(); intelChanged(); });
  numIn('inReach', 'reach', 1, 20); numIn('inCampShips', 'campShips', 1, 99); numIn('inCampPods', 'campPods', 0, 99); numIn('inGangShips', 'gangShips', 1, 999);
  $('subtabs').addEventListener('click', (e) => { const b = e.target.closest('[data-sub="intel"]'); if (b) startIntel(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && IN.started) { intelTick(); kbStart(true); if (Date.now() - (IN.feedAt || 0) > 60000) feedTick(); } });
  renderIntel();
  if (c.auto && !loggedOut()) startIntel();
}
