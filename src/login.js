/* offers: SSO, SCOPE_FAT, SCOPE_KM, SCOPE_SHIP, PERMS, ESI_BASE, idById, store, LG, isAdmin, advancedVisible, defaultCallback, saveCfg, setStatus, enc, readIdentity, tokenCall, intelHead, ensureToken, startLogin, logout, revokeLogin, locUrls, pollNow, esiAuth, shipRead, bindLogin, initLogin */
/* login: EVE SSO (PKCE), tokens, location polling (M3). No client secret exists anywhere in this page. */
const SSO = { auth: 'https://login.eveonline.com/v2/oauth/authorize', token: 'https://login.eveonline.com/v2/oauth/token', revoke: 'https://login.eveonline.com/v2/oauth/revoke', scope: 'esi-location.read_location.v1' };
const SCOPE_FAT = 'esi-characters.read_fatigue.v1';
const SCOPE_KM = 'esi-killmails.read_killmails.v1'; /* optional (M11): My stats reads your recent killmails */
const SCOPE_SHIP = 'esi-location.read_ship_type.v1', SCOPE_WP = 'esi-ui.write_waypoint.v1'; /* optional (M12): ship shown to your room; set autopilot waypoints */ /* optional, chosen by a tick box in the login box (M8) */
const SCOPE_NOTE = 'esi-characters.read_notifications.v1'; /* 0.17.70: asked only for a locator character, in a login of its own */
const SCOPE_BLUES = 'esi-alliances.read_contacts.v1', SCOPE_FLEET = 'esi-fleets.read_fleet.v1', SCOPE_STRUCT = 'esi-search.search_structures.v1 esi-universe.read_structures.v1'; /* optional (M15): fleet list; Ansiblex import (two EVE scopes, one tick) */
/* M15: every optional permission in one list (login box). Order = order in the scope string. key -> LG.want<Key> / LG.has<Key> */
const PERMS = [
  { key: 'Fat', box: 'fatChk', st: 'nbo.fatigue', scope: SCOPE_FAT, name: 'Jump fatigue', why: 'your blue timer in the Timers window and the route timing' },
  { key: 'Km', box: 'kmChk', st: 'nbo.killmails', scope: SCOPE_KM, name: 'Killmails', why: 'your recent kills and losses in My stats' },
  { key: 'Ship', box: 'shipChk', st: 'nbo.ship', scope: SCOPE_SHIP, name: 'Ship type', why: 'the ship class follows the ship you fly; HUNTERS shows it to those who may see you' },
  { key: 'Wp', box: 'wpChk', st: 'nbo.wp', scope: SCOPE_WP, name: 'Waypoints', why: 'set your autopilot destination in the game from this page' },
  { key: 'Fleet', box: 'fleetChk', st: 'nbo.fleetperm', scope: SCOPE_FLEET, name: 'Fleet', why: 'read your fleet into the Fleet tab (EVE gives the list to the fleet boss only)' },
  { key: 'Struct', box: 'structChk', st: 'nbo.struct', scope: SCOPE_STRUCT, name: 'Structures', why: 'find the Ansiblex bridges you can see in the game (experimental)' },
];
const permGranted = (scopes, p) => p.scope.split(' ').every((x) => scopes.includes(x));
const permScopes = () => PERMS.filter((p) => LG['want' + p.key]).map((p) => ' ' + p.scope).join('');
const ESI_BASE = 'https://esi.evetech.net';
const POLL_MS = 6000;
const idById = new Map();
for (let i = 0; i < N; i++) idById.set(DATA.systems[i][0], i);

/* storage that never throws (the page must work with storage blocked) */
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return localStorage.getItem(k) === v; } catch (_) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (_) { /* ignore */ } },
  sget(k) { try { return sessionStorage.getItem(k); } catch (_) { return null; } },
  sset(k, v) { try { sessionStorage.setItem(k, v); return sessionStorage.getItem(k) === v; } catch (_) { return false; } },
  sdel(k) { try { sessionStorage.removeItem(k); } catch (_) { /* ignore */ } },
};

const LG = {
  state: 'out',                 /* out | busy (on the way to EVE) | in */
  id: 0, name: '', rt: '', at: '', atExp: 0,   /* refresh token is also kept in localStorage; access token only in memory */
  clientId: '', callback: '',
  follow: true,                 /* origin follows my location */
  wantFat: false, hasFat: false, wantKm: false, hasKm: false, wantShip: false, hasShip: false, wantWp: false, hasWp: false, /* wantFat = the tick box; hasFat = the current login was granted the fatigue permission */
  wantFleet: false, hasFleet: false, wantStruct: false, hasStruct: false, ship: 0, shipT: 0, shipGen: -1, /* M15; ship = type ID you fly (Ship type permission) */
  loc: { sys: -1, kind: 'none', at: 0, id: 0 }, /* kind: none | ok | wh | abyss | other */
  msg: null,                    /* { level: info|warn|bad, text, more, src } */
  verified: false, setup: false, /* verified = name/ID read from a token received in this page session */
  gen: 0, pollMs: POLL_MS, fails: 0, timer: 0, busy: false, route: 0, polls: 0, stopped: false, first: true, off: false,
};

/* ---------- who may see the Advanced box (Client ID / callback) ----------
   Admins are the character IDs listed in data/config.json (names work in a copy of your own, but names can change hands). This only tidies the screen for ordinary pilots:
   it is NOT a security boundary (the Client ID is public anyway). Real server-checked roles come with M12.
   ?setup on the address unlocks the box on this browser (escape hatch, e.g. a wrong Client ID locks admins out of logging in). */
const adminIds = () => (CONFIG.admins || []).map((x) => String(x).trim().toLowerCase());
const isAdmin = () => LG.state === 'in' && LG.verified && (adminIds().includes(LG.name.toLowerCase()) || adminIds().includes(String(LG.id)));
const advancedVisible = () => LG.setup || isAdmin();
const adminOr = (withAdv, without) => (advancedVisible() ? withAdv : without);
const ASK = 'Tell the person who runs this page.';

/* ---------- settings (Client ID, callback) ---------- */
const defaultCallback = () => location.origin + location.pathname.replace(/index\.html?$/i, '');
function loadCfg() {
  let o = {};
  try { o = JSON.parse(store.get('nbo.sso') || '{}') || {}; } catch (_) { o = {}; }
  LG.clientId = String(o.clientId || CONFIG.clientId || '').trim();
  LG.callback = String(o.callback || defaultCallback()).trim();
}
function saveCfg(clientId, callback) {
  const o = {};
  if (clientId && clientId !== CONFIG.clientId) o.clientId = clientId;
  if (callback && callback !== defaultCallback()) o.callback = callback;
  if (Object.keys(o).length) store.set('nbo.sso', JSON.stringify(o)); else store.del('nbo.sso');
  LG.clientId = clientId || CONFIG.clientId || '';
  LG.callback = callback || defaultCallback();
}

/* ---------- status messages: short text (toast) + details (login box) ---------- */
function setStatus(level, text, more, src) {
  const same = LG.msg && LG.msg.text === text;
  LG.msg = text ? { level, text, more: more || '', src: src || '' } : null;
  if (text && !same && level !== 'info') flash(text);
  renderAcct();
}
const clearPollStatus = () => { if (LG.msg && LG.msg.src === 'poll') setStatus('', ''); };

/* ---------- PKCE helpers ---------- */
function b64u(buf) {
  const a = new Uint8Array(buf); let s = '';
  for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function rnd(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return b64u(a); }
async function challengeOf(verifier) { return b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))); }
const enc = encodeURIComponent;

/* The access token is a JWT. It came straight from EVE's token endpoint over https, so we only read it (no signature check here). */
function parseJwt(t) {
  const p = String(t).split('.');
  if (p.length !== 3) throw new Error('not a token');
  const b = p[1].replace(/-/g, '+').replace(/_/g, '/'), bin = atob(b + '='.repeat((4 - (b.length % 4)) % 4));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
}
function readIdentity(jwt, clientId) {
  const c = parseJwt(jwt), iss = String(c.iss || '').replace(/\/$/, '');
  if (iss !== 'https://login.eveonline.com' && iss !== 'login.eveonline.com') throw new Error('issuer ' + iss);
  const aud = [].concat(c.aud || []);
  if (aud.length && !aud.includes(clientId)) throw new Error('audience');
  const m = /^(?:EVE:CHARACTER|CHARACTER:EVE):(\d+)$/.exec(String(c.sub || ''));
  if (!m) throw new Error('subject');
  return { id: +m[1], name: String(c.name || 'Pilot'), scopes: [].concat(c.scp || []).map(String), exp: (+c.exp || 0) * 1000 };
}

/* ---------- token calls ---------- */
async function tokenCall(params) {
  const body = Object.keys(params).map((k) => enc(k) + '=' + enc(params[k])).join('&');
  let r;
  try { r = await fetch(SSO.token, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body }); }
  catch (_) { const x = new Error('network'); x.kind = 'net'; throw x; }
  let j = null;
  try { j = await r.json(); } catch (_) { /* not json */ }
  if (!r.ok || !j || !j.access_token) {
    const x = new Error((j && (j.error_description || j.error)) || 'HTTP ' + r.status);
    x.kind = 'http'; x.status = r.status; x.code = (j && j.error) || ''; throw x;
  }
  return j;
}
/* read + keep the tokens; throws kind 'scope' / 'jwt' */
function applyTokens(j, clientId) {
  let who;
  try { who = readIdentity(j.access_token, clientId); } catch (e) { const x = new Error(e.message); x.kind = 'jwt'; throw x; }
  for (const p of PERMS) LG['has' + p.key] = permGranted(who.scopes, p);
  if (!who.scopes.includes(SSO.scope)) { const x = new Error('scope'); x.kind = 'scope'; throw x; }
  const ttl = (+j.expires_in || 1200) * 1000, until = Date.now() + ttl;
  LG.at = j.access_token; LG.atExp = Math.min(until, who.exp || until) - 30000;
  if (j.refresh_token) LG.rt = j.refresh_token;
  LG.id = who.id; LG.name = who.name; LG.verified = true;
  return who;
}
function saveAuth() {
  return store.set('nbo.auth', JSON.stringify({ rt: LG.rt, id: LG.id, name: LG.name, cid: LG.clientId }));
}
/* 0.17.67: our intel server answers pilots of the corporation only, so its reads carry the login */
async function intelHead() {
  const h = { Accept: 'application/json' };
  if (LG.state === 'in') { try { h.Authorization = 'Bearer ' + await ensureToken(false); } catch (_) { /* the server then says "login" */ } }
  return h;
}
function newestRt() { /* the build page can renew the same login: use the newest key, not the one this page started with */
  try { const o = JSON.parse(store.get('nbo.auth') || 'null'); if (o && +o.id === LG.id && o.cid === LG.clientId && o.rt) LG.rt = String(o.rt); } catch (_) { /* keep ours */ }
  return LG.rt;
}
let refreshing = null;
function ensureToken(force) {
  if (!force && LG.at && Date.now() < LG.atExp) return Promise.resolve(LG.at);
  if (!LG.rt) { const x = new Error('no refresh token'); x.kind = 'expired'; return Promise.reject(x); }
  if (!refreshing) {
    const gen = LG.gen; /* 0.17.68: an answer that arrives after a log out must not log you back in */
    refreshing = tokenCall({ grant_type: 'refresh_token', refresh_token: newestRt(), client_id: LG.clientId })
      .then((j) => { if (gen !== LG.gen) throw new Error('logged out'); applyTokens(j, LG.clientId); saveAuth(); renderAcct(); return LG.at; })
      .catch((e) => { if (e.kind === 'http' && (e.code === 'invalid_grant' || e.status === 400 || e.status === 401 || e.status === 403)) e.kind = 'expired'; throw e; })
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}

/* ---------- start the login ---------- */
function loginBlocker() {
  if (location.protocol === 'file:') return ['Login needs a web address.', 'This page was opened as a file from your computer. EVE can only send you back to an https:// address (or http://localhost). The map itself works fine.'];
  if (!window.crypto || !crypto.subtle) return ['This browser cannot do a secure login here.', 'Secure login needs the page to be on https:// (or http://localhost).'];
  if (!LG.clientId) return ['No Client ID yet.', adminOr('Open Advanced below and paste your app\'s Client ID (from developers.eveonline.com).', 'Login is not set up on this copy yet. ' + ASK)];
  if (!/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/)/i.test(LG.callback)) return ['The callback address is not allowed.', adminOr('It must start with https:// (or http://localhost) and be this page\'s own address.', ASK)];
  let cbOrigin = '';
  try { cbOrigin = new URL(LG.callback).origin; } catch (_) { return ['The callback address is not a valid web address.', adminOr('Press "Use this page\'s address" in Advanced.', ASK)]; }
  if (cbOrigin !== location.origin) return ['The callback address is on a different site than this page.', adminOr('EVE would send you there instead of back here. Press "Use this page\'s address" in Advanced.', ASK)];
  return null;
}
async function startLogin(mode) { /* mode 'alt' (v0.12.2): add another character for HUNTERS; your main login is kept */
  const bad = loginBlocker();
  if (bad) { setStatus('bad', bad[0], bad[1], 'login'); if (!LG.clientId && advancedVisible()) openAdvanced(); return; }
  GATE.msg = '';
  try {
    const verifier = rnd(48), state = rnd(24), challenge = await challengeOf(verifier);
    const rec = JSON.stringify({ v: verifier, s: state, cb: LG.callback, cid: LG.clientId, t: Date.now(), alt: mode === 'alt', fk: mode === 'fleetkey', loc: mode === 'loc', bl: mode === 'blues', so: mode === 'send' });
    const a = store.sset('nbo.pkce', rec), b = store.set('nbo.pkce', rec);
    if (!a && !b) { setStatus('bad', 'Your browser is blocking site storage.', 'The login cannot finish after EVE sends you back. Allow site data for this page and try again.', 'login'); return; }
    if (mode !== 'alt' && mode !== 'fleetkey' && mode !== 'loc' && mode !== 'blues' && mode !== 'send') LG.state = 'busy';
    setStatus('info', mode === 'send' ? 'Sending you to EVE: allow your FC to set your destination… Pick ' + LG.name + (HU.alts.length ? ' or the extra character it is for' : '') + ' on EVE\'s page.' : mode === 'blues' ? 'Sending you to EVE to read the alliance contacts (one permission)… Pick ' + LG.name + ' on EVE\'s page.' : mode === 'loc' ? 'Sending you to EVE to add a locator character (one permission, its notifications)… Pick that character on EVE\'s page; for another EVE account, log out there first.' : mode === 'fleetkey' ? 'Sending you to EVE: allow the server to read your fleet (one permission, fleet only)… Pick ' + LG.name + ' on EVE\'s page.' : mode === 'alt' ? 'Sending you to EVE to add a character… (pick the character on EVE\'s page; for another EVE account, log out there first)' : 'Sending you to EVE to log in…', adminOr('If EVE says "redirect URL does not match", the callback address in Advanced must be identical to the one on your EVE app, including the final "/".', 'If EVE says "redirect URL does not match", ' + ASK.toLowerCase().replace('tell', 'tell')), 'login');
    const q = ['response_type=code', 'redirect_uri=' + enc(LG.callback), 'client_id=' + enc(LG.clientId), 'scope=' + enc(mode === 'send' ? SCOPE_SEND : mode === 'blues' ? SCOPE_BLUES : mode === 'loc' ? SCOPE_NOTE : mode === 'fleetkey' ? SCOPE_FLEET : SSO.scope + permScopes()),
      'state=' + enc(state), 'code_challenge=' + enc(challenge), 'code_challenge_method=S256'].join('&');
    location.assign(SSO.auth + '?' + q);
  } catch (e) {
    LG.state = 'out';
    setStatus('bad', 'The login could not be started.', String(e && e.message || e), 'login');
  }
}

/* ---------- coming back from EVE: ?code=...&state=... (or ?error=...) ---------- */
async function handleReturn() {
  const sp = new URLSearchParams(location.search);
  if (!sp.has('code') && !sp.has('error')) return false;
  const code = sp.get('code'), st = sp.get('state'), err = sp.get('error'), desc = sp.get('error_description') || '';
  for (const k of ['code', 'state', 'error', 'error_description']) sp.delete(k);
  try { history.replaceState(null, '', location.pathname + (sp.toString() ? '?' + sp : '') + location.hash); } catch (_) { /* not fatal */ }
  let rec = null;
  try { rec = JSON.parse(store.sget('nbo.pkce') || store.get('nbo.pkce') || 'null'); } catch (_) { rec = null; }
  store.sdel('nbo.pkce'); store.del('nbo.pkce');
  if (err && rec && rec.bl) { restoreSession(); bluesFail(err === 'access_denied' ? 'Cancelled at EVE. Nothing was changed.' : err === 'invalid_scope' ? 'Tick ' + SCOPE_BLUES + ' for this EVE app on developers.eveonline.com, save, then try again.' : 'EVE said: ' + err + '.'); return true; }
  if (err && rec && rec.loc) { restoreSession(); setStatus('bad', 'The locator character was not added.', err === 'access_denied' ? 'Cancelled at EVE. Nothing was changed.' : err === 'invalid_scope' ? 'The EVE app behind this page does not have the permission esi-characters.read_notifications.v1. ' + adminOr('Tick it on developers.eveonline.com and save, then try again.', ASK) : 'EVE said: ' + err + '.', 'login'); return true; }
  if (err && rec && rec.so) { restoreSession(); setStatus('bad', 'Nothing was changed.', err === 'access_denied' ? 'Cancelled at EVE.' : err === 'invalid_scope' ? 'The EVE app behind this page is missing a permission. ' + adminOr('On developers.eveonline.com tick ' + SCOPE_SEND.split(' ').join(', ') + ', save, then try again.', ASK) : 'EVE said: ' + err + '.', 'login'); return true; }
  const fail = (t, m) => { LG.state = 'out'; setStatus('bad', t, m, 'login'); openAcct(); return true; };
  if (err) {
    if (err === 'access_denied') return fail('Login cancelled at EVE.', 'Nothing was changed. Press "Log in with EVE" to try again.');
    if (err === 'invalid_scope') { const ex = permScopes().trim().split(' ').filter(Boolean); return fail('EVE says this app does not have one of the permissions this page asks for (location and the others in the list).', adminOr('On developers.eveonline.com open your application, tick esi-location.read_location.v1' + (ex.length ? ' and ' + ex.join(' and ') : '') + ' under scopes, save, then log in again.', 'The EVE app behind this page is missing a permission. ' + ASK)); }
    return fail('EVE login error: ' + err + '.', desc);
  }
  if (!rec) return fail('The login could not be matched to this browser.', 'The page may have been reloaded or storage cleared while you were at EVE. Press "Log in with EVE" again.');
  if (!st || st !== rec.s) return fail('The login was rejected: the security check did not match.', 'Press "Log in with EVE" again. If it keeps happening, clear this site\'s data and retry.');
  if (Date.now() - rec.t > 20 * 60 * 1000) return fail('The login took too long.', 'Press "Log in with EVE" again.');
  if (rec.alt) { await altReturn(code, rec); restoreSession(); return true; } /* v0.12.2: an extra character for HUNTERS */
  if (rec.bl) { restoreSession(); await bluesReturn(code, rec); return true; } /* 0.17.81 */
  if (rec.loc) { restoreSession(); await lcKeyReturn(code, rec); return true; } /* 0.17.70 */
  if (rec.so) { restoreSession(); await soKeyReturn(code, rec); return true; } /* 0.17.87 */
  if (rec.fk) { restoreSession(); await opFleetKeyReturn(code, rec); return true; } /* 0.17.9: a fleet-only key for the server */
  LG.state = 'busy'; setStatus('info', 'Finishing your login…', '', 'login'); openAcct();
  try {
    const j = await tokenCall({ grant_type: 'authorization_code', code, client_id: rec.cid, code_verifier: rec.v });
    applyTokens(j, rec.cid);
  } catch (e) {
    LG.at = ''; LG.rt = ''; LG.id = 0; LG.name = '';
    if (e.kind === 'net') return fail('Could not reach EVE\'s login server.', 'Check your connection (or an ad-blocker) and try again.');
    if (e.kind === 'scope') return fail('Logged in, but without the location permission.', adminOr('On developers.eveonline.com open your application, tick esi-location.read_location.v1 under scopes, save, then log in again.', 'The EVE app behind this page is missing the location permission. ' + ASK));
    if (e.kind === 'jwt') return fail('EVE sent a login token this tool could not accept.', 'Detail: ' + e.message + '. ' + adminOr('Check the Client ID in Advanced.', ASK));
    if (e.code === 'invalid_client') return fail('EVE does not recognise this Client ID.', adminOr('Check the Client ID in Advanced matches your application at developers.eveonline.com.', 'The Client ID baked into this page is not accepted. ' + ASK));
    if (e.code === 'invalid_grant') return fail('EVE rejected the login code.', 'It may have expired or been used already. Press "Log in with EVE" again.');
    return fail('EVE login failed.', e.message);
  }
  beginSession(true);
  return true;
}

/* ---------- session ---------- */
function beginSession(fresh) {
  gateStart(); /* 0.17.67: the landing page stays until the corporation is confirmed */
  LG.gen++; LG.state = 'in'; LG.first = true; LG.fails = 0; LG.stopped = false; LG.loc = { sys: -1, kind: 'none', at: 0, id: 0 };
  if (fresh) {
    LG.follow = store.get('nbo.follow') !== '0';
    if (!saveAuth()) setStatus('warn', 'Your browser is blocking site storage.', 'You are logged in for now, but you will have to log in again after reloading this page.', 'login');
    else setStatus('', '');
    closeAcct(); flash('Logged in as ' + LG.name);
  }
  portraitSet();
  if (IN.started) loadOwn(); /* M9: your alliance becomes blue automatically */
  renderAcct();
  pollNow();
}
function restoreSession() {
  if (store.get('nbo.landed') !== '1') { store.set('nbo.landed', '1'); store.del('nbo.auth'); return false; } /* 0.17.55: once, everyone logged in before the landing page is logged out so they see it (new logins are kept) */
  let o = null;
  try { o = JSON.parse(store.get('nbo.auth') || 'null'); } catch (_) { o = null; }
  if (!o || !o.rt || !o.id) return false;
  if (o.cid !== LG.clientId) { store.del('nbo.auth'); return false; }
  LG.rt = o.rt; LG.id = +o.id; LG.name = String(o.name || 'Pilot'); LG.follow = store.get('nbo.follow') !== '0';
  beginSession(false);
  return true;
}
function logout(reason) {
  const keep = { tok: LG.at && Date.now() < LG.atExp ? LG.at : '', rt: reason === 'expired' ? '' : LG.rt, cid: LG.clientId, id: LG.id }; /* v0.16.2: for the HUNTERS leave */
  LG.gen++; clearTimeout(LG.timer); LG.timer = 0;
  LG.state = 'out'; LG.at = ''; LG.atExp = 0; LG.rt = ''; LG.id = 0; LG.name = ''; LG.busy = false; LG.stopped = false; LG.verified = false; for (const p of PERMS) LG['has' + p.key] = false; LG.ship = 0; clearTimeout(LG.shipT); LG.shipT = 0;
  LG.loc = { sys: -1, kind: 'none', at: 0, id: 0 };
  store.del('nbo.auth'); if (IN.started) stopIntel();
  if (reason === 'expired') setStatus('bad', 'Your EVE login expired.', 'Please log in again.', 'login'); else setStatus('', '');
  renderAcct(); invalidateFx();
  huLoggedOut(keep.tok, keep.rt, keep.cid, keep.id).catch(() => {}).then(() => revokeLogin(keep.rt, keep.cid)); /* v0.16.2: leave the HUNTERS room (every character on this browser) and stop reporting; only then, as leaving may need the login */
}
/* 0.17.74 (S7): cancel a login at EVE, so a copied one is worthless after Log out. EVE's answer cannot be read from a web page (no-cors), and
   logging out works the same without it. */
function revokeLogin(rt, cid) {
  if (!rt || !cid) return;
  fetch(SSO.revoke, { method: 'POST', mode: 'no-cors', keepalive: true, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'token_type_hint=refresh_token&token=' + enc(rt) + '&client_id=' + enc(cid) }).catch(() => { /* offline: nothing more to do */ });
}

/* 0.17.68: log out in one tab or window and every other one goes back to the landing page too. The page is reloaded, so nothing
   the old login put on screen or in memory stays behind, and a login made since is picked up (and checked) afresh. */
window.addEventListener('storage', (e) => {
  if (LG.state !== 'in' || (e.key !== null && e.key !== 'nbo.auth')) return;
  let o = null;
  try { o = JSON.parse(store.get('nbo.auth') || 'null'); } catch (_) { o = null; }
  if (o && +o.id === LG.id) return; /* the same login, renewed */
  LG.gen++; clearTimeout(LG.timer); LG.state = 'out'; landSync();
  location.reload();
});

/* ---------- location polling ---------- */
function locUrls(id) {
  const ua = 'user_agent=' + enc('NORTH-BLACK-OPS/' + VERSION + ' (unofficial fan tool)');
  return [
    ESI_BASE + '/characters/' + id + '/location?compatibility_date=' + CONFIG.esiDate + '&' + ua, /* current style: no version in the path */
    ESI_BASE + '/latest/characters/' + id + '/location/?' + ua,                                      /* older style, still accepted by ESI for now */
  ];
}
async function esiGet(tok) {
  const urls = locUrls(LG.id);
  let last = null;
  for (let n = 0; n < 2; n++) {
    const k = (LG.route + n) % 2;
    const r = await fetch(urls[k], { headers: { Authorization: 'Bearer ' + tok, Accept: 'application/json' }, cache: 'no-store' });
    if (r.status !== 404) { LG.route = k; return r; }
    last = r;
  }
  return last;
}
const HIDDEN_POLL_MS = 30000; /* v0.16.1: while the page is hidden (EVE in front), keep checking every 30 s so a jump is noticed and the
   timers window is already open when you look back (before, polling stopped while hidden) */
function schedule(ms) {
  clearTimeout(LG.timer); LG.timer = 0;
  if (LG.state !== 'in' || LG.stopped) return;
  LG.timer = setTimeout(pollOnce, document.hidden ? Math.max(ms, HIDDEN_POLL_MS) : ms);
}
function pollNow() { if (LG.state === 'in' && !LG.stopped) { clearTimeout(LG.timer); LG.timer = 0; pollOnce(); } }
async function pollOnce() {
  if (LG.state !== 'in' || LG.busy || LG.stopped) return;
  const gen = LG.gen;
  LG.busy = true; LG.polls++;
  let next = LG.pollMs;
  const slow = (n) => Math.min(60000, LG.pollMs * Math.pow(2, Math.min(n, 4)));
  try {
    let r = await esiGet(await ensureToken(false));
    if (gen !== LG.gen) return;
    if (r.status === 401) r = await esiGet(await ensureToken(true));
    if (gen !== LG.gen) return;
    const st = r.status, left = +(r.headers.get('x-esi-error-limit-remain') || 100);
    if (st === 200) {
      let j = null;
      try { j = await r.json(); } catch (_) { j = null; }
      if (gen !== LG.gen) return;
      LG.fails = 0; onLocation(j);
      if (left < 20) next = 30000;
    } else if (st === 401) {
      logout('expired'); return;
    } else if (st === 403) {
      LG.stopped = true;
      setStatus('bad', 'EVE did not allow reading your location.', adminOr('This login is missing the location permission. Log out, make sure esi-location.read_location.v1 is ticked on your EVE app, then log in again.', 'This login is missing the location permission. Log out and log in again; if it keeps happening, ' + ASK.toLowerCase()), 'poll');
    } else if (st === 404) {
      LG.fails++; next = slow(LG.fails);
      setStatus('warn', 'EVE has no location for your character right now.', 'You may be offline in game. The map keeps your last known system and keeps checking.', 'poll');
    } else if (st === 420 || st === 429) {
      LG.fails++; next = Math.max(30000, slow(LG.fails));
      setStatus('warn', 'EVE asked this tool to slow down.', 'Waiting a little before checking your location again.', 'poll');
    } else {
      LG.fails++; next = slow(LG.fails);
      setStatus('warn', 'EVE\'s servers (ESI) are having trouble (error ' + st + ').', 'Retrying automatically.', 'poll');
    }
  } catch (e) {
    if (gen !== LG.gen) return;
    if (e.kind === 'expired') { logout('expired'); return; }
    LG.fails++; next = slow(LG.fails);
    if (e.kind === 'http') setStatus('warn', 'EVE\'s login server refused the renewal (' + (e.code || e.status) + ').', 'Retrying automatically.', 'poll');
    else setStatus('warn', 'Cannot reach EVE\'s servers (ESI).', 'Your connection may be down, or a browser add-on is blocking the request. Retrying automatically.', 'poll');
  } finally {
    if (gen === LG.gen) { LG.busy = false; schedule(next); }
  }
}
function onLocation(j) {
  if (LG.hasShip && LG.shipGen !== LG.gen) { LG.shipGen = LG.gen; shipRead(); } /* M15: start reading the ship you fly */
  const id = j && +j.solar_system_id;
  if (!id) { setStatus('warn', 'EVE sent a location this tool did not understand.', 'Retrying automatically.', 'poll'); return; }
  const idx = idById.get(id), prev = LG.loc.sys, now = Date.now(), was = LG.loc.kind === 'wh' ? LG.loc.id : 0, fresh = LG.first; /* 0.17.112 */
  LG.loc.at = now; LG.loc.id = id;
  if (idx !== undefined) {
    LG.loc.kind = 'ok'; LG.loc.sys = idx; clearPollStatus();
    const first = LG.first; LG.first = false; if (was || WH.byItself) whLeave(id); /* also by way of abyssal space */
    if (first || idx !== prev) {
      if (!first && prev >= 0 && idx !== prev) onJumpDetected(idx, prev); /* timers.js */
      if (LG.follow) setOrigin(idx, 'follow');
      if (first) locateMe(); else { mePulses.push(performance.now()); if (prev >= 0) flash('You are now in ' + sName[idx]); }
    }
  } else {
    LG.loc.sys = -1; LG.first = false;
    if (WH.byId.has(id)) { LG.loc.kind = 'wh'; clearPollStatus(); if (id !== was) whEnter(id, prev >= 0 ? DATA.systems[prev][0] : 0, fresh); }
    else if (id >= 31000000 && id < 32000000) { LG.loc.kind = 'wh'; setStatus('info', 'You are in a wormhole system.', 'Wormhole space is not on this map. Your marker returns when you are back in known space.', 'poll'); }
    else if (id >= 32000000 && id < 33000000) { LG.loc.kind = 'abyss'; setStatus('info', 'You are in abyssal space.', 'Abyssal pockets are not on this map. Your marker returns when you are back in known space.', 'poll'); }
    else { LG.loc.kind = 'other'; setStatus('info', 'Your system (' + id + ') is not on this map.', 'Your marker returns when you are in a system this map knows.', 'poll'); }
  }
  renderAcct(); invalidateFx();
}

/* ---------- M15: any ESI call with your token (one retry with a fresh token on 401) -> { status, json } ---------- */
async function esiAuth(path, opt) {
  const url = ESI_BASE + path + (path.includes('?') ? '&' : '?') + 'compatibility_date=' + CONFIG.esiDate;
  const go = async (force) => fetch(url, { method: (opt && opt.method) || 'GET', headers: { Authorization: 'Bearer ' + await ensureToken(force), Accept: 'application/json' }, cache: 'no-store' });
  let r = await go(false);
  if (r.status === 401) r = await go(true);
  let json = null;
  try { json = await r.json(); } catch (_) { json = null; }
  return { status: r.status, json };
}
/* ---------- M15: the ship you fly (Ship type permission), every 30 s while the page is visible ---------- */
async function shipRead() {
  clearTimeout(LG.shipT); LG.shipT = 0;
  if (LG.state !== 'in' || !LG.hasShip) return;
  const gen = LG.gen;
  if (!document.hidden) {
    try {
      const { status, json } = await esiAuth('/characters/' + LG.id + '/ship');
      if (gen !== LG.gen) return;
      if (status === 200 && json && +json.ship_type_id) onShip(+json.ship_type_id);
    } catch (_) { /* keep the last one */ }
  }
  if (gen === LG.gen) LG.shipT = setTimeout(shipRead, 30000);
}
function onShip(typeId) {
  const changed = typeId !== LG.ship;
  LG.ship = typeId;
  HU.ship = typeId; /* HUNTERS reports it to your room */
  if (changed) shipFollow(true);
}

function bindLogin() {
  loadCfg();
  LG.setup = store.get('nbo.setup') === '1';
  for (const p of PERMS) LG['want' + p.key] = true; /* 0.17.5 (user FIX): every permission is asked at login; no tick boxes */
  const sp = new URLSearchParams(location.search);
  if (sp.has('setup')) {
    LG.setup = true; store.set('nbo.setup', '1'); sp.delete('setup');
    try { history.replaceState(null, '', location.pathname + (sp.toString() ? '?' + sp : '') + location.hash); } catch (_) { /* not fatal */ }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pollNow(); else if (LG.state === 'in' && !LG.stopped && !LG.busy) schedule(HIDDEN_POLL_MS); });
  window.addEventListener('online', () => { if (LG.state === 'in') { LG.fails = 0; pollNow(); } });
}
async function initLogin() {
  const returned = await handleReturn();
  if (!returned && LG.state === 'out') restoreSession();
  renderAcct();
}
