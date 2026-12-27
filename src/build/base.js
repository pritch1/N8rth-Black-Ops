/* What every part of the page uses: settings, the login, names, times and money, and the screens. */
const $ = (id) => document.getElementById(id), ESI = 'https://esi.evetech.net/latest';
const GAP = 15 * 60, HOPS = 2, MAXWIN = 12 * 3600;
let U = null, CFG = null, ALLI = 0, ALLROWS = [], ROWS = [], FIGHTS = [], DAYS = 3, SHOWALL = false, WHO = 'corp', CORP = 98335809, HASCORP = false;
try { if (localStorage.getItem('nbo.build.who') === 'alli') WHO = 'alli'; } catch (_) { /* storage blocked */ }
const byId = new Map(), nameOf = [], idOf = [], adj = [];
const C = { f: null, sys: [], t0: 0, t1: 0, all: false, full: null, fullFrom: 0, fullTo: 0, fullBusy: false, names: new Map(), side: 0 };
const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const jget = async (url, opts) => { const r = await fetch(url, Object.assign({ headers: { Accept: 'application/json' }, cache: 'no-store' }, opts || {})); if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; } return r.json(); };
/* 0.17.67: the fight list is for pilots of the corporation. The login made on the map (this browser) is renewed here for a short pass, kept in memory only; a new key goes back where the map keeps it. */
const PASS = { t: '', exp: 0 };
function intelHead() { PASS.ask = PASS.ask || eveHead().finally(() => { PASS.ask = null; }); return PASS.ask.then((h) => ({ ...h })); } /* one renewal at a time: a login key works once */
async function eveHead() {
  const h = { Accept: 'application/json' };
  if (!PASS.t || Date.now() > PASS.exp) {
    PASS.t = ''; let o = null; try { o = JSON.parse(localStorage.getItem('nbo.auth') || 'null'); } catch (_) { o = null; }
    if (!o || !o.rt || !o.cid) return h;
    try {
      const r = await fetch('https://login.eveonline.com/v2/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: o.rt, client_id: o.cid }).toString() }), j = r.ok ? await r.json() : null;
      if (!j || !j.access_token) return h;
      PASS.t = String(j.access_token); PASS.exp = Date.now() + Math.max(60, (+j.expires_in || 1200) - 60) * 1000;
      if (j.refresh_token && j.refresh_token !== o.rt) { const n = JSON.parse(localStorage.getItem('nbo.auth') || 'null'); if (n && +n.id === +o.id && n.rt === o.rt) localStorage.setItem('nbo.auth', JSON.stringify({ ...n, rt: j.refresh_token })); }
    } catch (_) { return h; }
  }
  h.Authorization = 'Bearer ' + PASS.t; return h;
}
const hh = (s) => new Date(s * 1000).toISOString().slice(11, 16), dd = (s) => new Date(s * 1000).toUTCString().slice(0, 11).replace(',', '');
const iskText = (v) => (v >= 1e9 ? (v / 1e9).toFixed(1) + 'b' : v >= 1e6 ? Math.round(v / 1e6) + 'm' : Math.round(v / 1e3) + 'k');
/* 0.17.103: one screen at a time; the phone's own Back goes to the landing page, not off the site */
const SCREENS = ['home', 's2', 's3', 'kl', 'cf'];
function show(id) { /* the reader goes along: to the heading of the new screen, and back to the button that was pressed */
  const gone = $('home').hidden, el = document.activeElement; if (!gone) { show.y = window.scrollY; show.el = el; show.c = el && el.dataset && el.dataset.c; } if (id !== 'home') history[history.state && history.state.v ? 'replaceState' : 'pushState']({ v: id }, ''); /* before anything moves: the browser notes the place with it */
  for (const s of SCREENS) $(s).hidden = s !== id; window.scrollTo(0, id === 'home' ? show.y || 0 : 0);
  let to = $(id).querySelector('h2'); if (id === 'home') { if (!gone) return; to = show.c ? document.querySelector('[data-c="' + show.c + '"]') : show.el; if (!to || !to.isConnected || to === document.body || !to.offsetParent) to = $('campH').offsetParent ? $('campH') : $('hunts').querySelector('h2'); }
  if (/^H/.test(to.tagName)) to.tabIndex = -1; to.focus({ preventScroll: true });
}
function home() { show('home'); if (history.state && history.state.v) history.back(); }
window.addEventListener('popstate', () => { if ($('home').hidden) show('home'); });
const NAMES = new Map(), NONAME = new Set(); let badAsks = []; const bad = () => (badAsks = badAsks.filter((t) => Date.now() - t < 60000)).length; /* EVE counts wrong questions per address, the map's too, and stops it at 100 a minute: 40 at most from here */
async function namesFor(ids) { /* names at EVE, 900 at a time; without an answer the numbers stay */
  const want = [...new Set(ids.map(Number))].filter((x) => x > 0 && !NAMES.has(x) && !NONAME.has(x));
  const ask = async (l) => { try { const r = await fetch(ESI + '/universe/names/', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(l) }); if (r.ok) for (const x of await r.json()) NAMES.set(+x.id, String(x.name));
    else if (r.status === 404 && badAsks.push(Date.now()) && bad() < 40) { if (l.length === 1) { NONAME.add(l[0]); return; } const h = l.length >> 1; await ask(l.slice(0, h)); await ask(l.slice(h)); } /* one that EVE does not know spoils the whole answer */ } catch (_) { /* names are a nicety */ } };
  for (let i = 0; i < want.length; i += 900) if (bad() < 45) await ask(want.slice(i, i + 900));
}
const FACT = __FACT__, facLight = (f) => '#' + [1, 3, 5].map((i) => Math.min(255, Math.round(1.75 * parseInt(FACT[f][1].slice(i, i + 2), 16))).toString(16).padStart(2, '0')).join('');
/* the ships: name, class, and the picture on its faction's colour (the same as in The hunt) */
const SHIPS = new Map(); let HULL = new Map(), CUT = new Set();
async function shipsRead() { const [t, h] = await Promise.all([jget('data/ships.json'), jget('data/hulls.json')]); for (const x of t.ships) SHIPS.set(x[0], [x[1], t.groups[x[3]]]); HULL = new Map(h.hulls.map((x) => [x[0], x[1]])); CUT = new Set(h.cut || []); }
const shipName = (id) => (SHIPS.get(+id) || ['Ship ' + id])[0], isPod = (id) => (SHIPS.get(+id) || [])[1] === 'Capsule';
function pic(cls, id) { const f = HULL.get(+id), e = mk('span', cls), img = (src, c) => { const i = mk('img', c); i.alt = ''; i.loading = 'lazy'; i.src = src; return i; }; if (!id) return e;
  const b = mk('span', 'fac'); if (FACT[f]) { b.style.setProperty('--g', facLight(f)); b.append(img('art/b' + f + '.png', 'fb f' + f)); } b.append(img(CUT.has(+id) ? 'art/s' + (+id) + '.webp' : 'https://images.evetech.net/types/' + (+id) + '/render?size=512')); e.append(b); return e; }
const longDay = (t) => new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const iskBig = (v) => (v >= 999.5e9 ? (v / 1e12).toFixed(2) + 't' : v >= 99.95e9 ? Math.round(v / 1e9) + 'b' : iskText(v));
const count = (n) => n.toLocaleString('en-GB'), many = (n, w) => count(n) + ' ' + w + (n === 1 ? '' : 's');
function press(box, list, cur, set) { box.textContent = ''; for (const [v, label] of list) { const b = mk('button', '', label); b.type = 'button'; b.setAttribute('aria-pressed', String(v === cur)); b.addEventListener('click', () => { set(v); const f = [...box.children].find((x) => x.getAttribute('aria-pressed') === 'true'); if (f) f.focus({ preventScroll: true }); }); box.append(b); } }
const reportHref = (t0, t1, sys) => 'report.html?br=' + t0 + '-' + t1 + '-' + sys.join('.');
