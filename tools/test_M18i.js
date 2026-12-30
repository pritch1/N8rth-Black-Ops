/* 0.17.112 test: wormholes. The map of wormhole space, the beacons for open Thera and Turnur holes, the Wormholes window, and the plan to close a hole. EVE, our servers and the holes are pretend. */
const { chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const fs = require('fs'), path = require('path');
const CFG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'config.json'), 'utf8')), PIC = fs.readFileSync(path.join(__dirname, 'mock_logo.png'));
const UNI = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'universe.json'), 'utf8')), ID = Object.fromEntries(UNI.systems.map((s) => [s[1], s[0]])), WJ = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'jspace.json'), 'utf8'));
for (const [d, n] of WJ.systems) ID[/^\d{6}$/.test(n) ? 'J' + n : n] = 31000000 + d;
const SHOTS = path.join(__dirname, '..', 'dist', 'shots18i'); fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (fn, ms = 9000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn().catch(() => false)) return true; await sleep(70); } return false; };
const J = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type', 'content-type': 'application/json' }, b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = () => b64({ alg: 'RS256' }) + '.' + b64({ scp: ['esi-location.read_location.v1'], sub: 'CHARACTER:EVE:90000001', name: 'Test Pilot', aud: [CFG.clientId, 'EVE Online'], iss: 'https://login.eveonline.com', exp: Math.floor(Date.now() / 1000) + 1199 }) + '.x';
const H = 3600000, S = { sys: ID.Ahbazon, holes: 200, asked: 0, auth: '', age: 0 };
const list = () => { const t = Date.now(); return [[ID.Thera, 'V898', 'JGG-365', ID.Assez, 'GVB-240', t + 10 * H, 'x'], [ID.Thera, 'T458', 'NUG-175', ID.Merolles, 'GIZ-782', t + 7 * H, 'm'], [ID.Thera, 'E587', 'JZQ-186', ID['9-980U'], 'VAO-431', t + 10 * H, 'x'],
  [ID.Thera, 'F135', 'XHN-069', ID.J171334, 'JKL-041', t + 13 * H, 'l'], [ID.Turnur, '', 'OYY-970', ID.Somouh, 'KIB-466', t + 40 * 60000, 'x'], [ID.Turnur, 'S199', 'ANT-130', ID['9UY4-H'], 'IXV-788', t + 15 * H, 'c'], [ID.Thera, 'V898', 'AAA-111', ID.Tama, 'BBB-222', t - 1000, 'x']]; };
const handle = async (route, rq) => {
  const u = rq.url(), f = (b, s = 200) => route.fulfill({ status: s, headers: J, body: JSON.stringify(b) });
  if (/api\/v1\/holes/.test(u)) { if (rq.method() === 'OPTIONS') { await f({}); return true; } S.asked++; S.auth = rq.headers().authorization || ''; if (S.holes !== 200) await f({ error: 'x' }, S.holes); else await f({ at: Date.now() - S.age, holes: list() }); return true; }
  if (/\/shared/.test(u)) { await f({ ok: true, member: true, admin: false, ansi: '', harb: [], at: 1 }); return true; }
  if (/\/r\/n8rth/.test(u)) { await f({ ok: true, now: Date.now(), me: { id: 90000001, name: 'Test Pilot', view: {} }, whoSees: { count: 0, kinds: [] }, op: null, fleet: null, roster: [] }); return true; }
  if (/oauth\/authorize/.test(u)) { const q = new URL(u).searchParams; await route.fulfill({ status: 302, headers: { location: q.get('redirect_uri') + '?code=c1&state=' + q.get('state') } }); return true; }
  if (/oauth\/token/.test(u)) { await f({ access_token: jwt(), refresh_token: 'rt', expires_in: 1199 }); return true; }
  if (/oauth\/revoke/.test(u)) { await f({}); return true; }
  if (/characters\/\d+\/location/.test(u)) { await f({ solar_system_id: S.sys }); return true; }
  if (/images\.evetech\.net/.test(u)) { await route.fulfill({ status: 200, headers: { 'content-type': 'image/png' }, body: PIC }); return true; }
  if (/evetech\.net|northblackops\.com|zkillboard\.com/.test(u)) { await f(/system_|map|prices|camps/.test(u) ? [] : {}); return true; }
  return false;
};
const go = (page, fn, a) => page.evaluate(fn, a), txt = (page, s) => page.textContent(s), settle = (page) => until(() => go(page, () => __nbo.settled()));
async function login(b, url, o = {}) {
  const c = await open(b, { ...o, mocks: [LOGO_MOCK, PRICES_MOCK], handle }), p = c.page; await p.goto(url); await p.waitForFunction(() => window.__nbo);
  await p.click('#acctBtn'); await p.click('#loginBtn'); await until(() => go(p, () => !!window.__nbo && __nbo.me().state === 'in' && !!__nbo.me().kind && __nbo.me().kind !== 'none')); await go(p, () => { __nbo.setPollMs(200); __nbo.pollNow(); }); return c;
}
const fly = async (page, name) => { S.sys = ID[name]; await until(() => go(page, (id) => __nbo.me().kind === 'wh' ? __nbo.wh.WH.byId.get(id) && document.getElementById('hud').textContent.includes(__nbo.wh.WH.byId.get(id).n) : __nbo.me().sys && document.getElementById('hud').textContent.includes(__nbo.me().sys), S.sys)); await sleep(400); await settle(page); };
const seen = (page, id) => go(page, (i) => { const s = __nbo.wh.HO.spots.find((x) => x[2] === i); return s ? { x: s[0], y: s[1] } : null; }, id);
const paint = (page) => go(page, () => new Promise((r) => { dispatchEvent(new Event('resize')); requestAnimationFrame(() => requestAnimationFrame(r)); }));

(async () => {
  const { srv, url } = await serve(), b = await chromium.launch();
  console.log('The data');
  check('2,604 systems, 33 regions, 96 hole types', WJ.systems.length === 2604 && WJ.regions.length === 33 && WJ.holes.length === 96);
  const hole = Object.fromEntries(WJ.holes.map((h) => [h[0], h]));
  check('mass and time are EVE\'s own, not the player list\'s (V898, E587, S199)', hole.V898[2] === 1000 && hole.V898[3] === 2000 && hole.E587[4] === 16 && hole.S199[2] === 2000);

  let c = await open(b, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }), p = c.page; await p.goto(url); await p.waitForFunction(() => window.__nbo); await sleep(300);
  check('logged out: our server is not asked for holes, and the window says why there are none', S.asked === 0 && await go(p, () => { document.querySelector('[data-tool="wh"] .tb').click(); return /Log in to see the open holes/.test(document.getElementById('whList').textContent); }));
  await p.click('#whJ'); await sleep(500); check('...the map of wormhole space opens all the same', await go(p, () => __nbo.wh.WH.on && __nbo.M.scale > 1) && /Wormhole space/.test(await txt(p, '#note'))); await c.ctx.close();

  console.log('Open holes on New Eden');
  c = await login(b, url); p = c.page; await until(() => go(p, () => __nbo.wh.HO.l.length > 0)); await settle(p);
  check('read once after the login, with the login', S.asked === 1 && /^Bearer /.test(S.auth), String(S.asked));
  check('a hole whose time is up is left out', await go(p, () => __nbo.wh.HO.l.length) === 6);
  const jumps = await go(p, (i) => [__nbo.wh.away(i.a), __nbo.wh.near(i.a), __nbo.wh.away(i.b), __nbo.wh.near(i.b)], { a: ID.Assez, b: ID['9-980U'] });
  check('gate jumps from the pilot: Assez 6 and near, 9-980U far', jumps[0] === 6 && jumps[1] && jumps[2] > 10 && !jumps[3], jumps.join());
  await go(p, () => { document.getElementById('fitBtn').click(); }); await sleep(700); await paint(p);
  check('every one has a beacon, Turnur too', (await go(p, () => __nbo.wh.HO.spots.length)) === 6, String(await go(p, () => __nbo.wh.HO.spots.length)));
  check('near you it pulses, and the page still counts as at rest', await until(() => go(p, () => __nbo.wh.HO.anim && !__nbo.M.busy)));
  const d0 = await go(p, () => __nbo.M.draws); await sleep(600); check('...the map under it is not drawn again for that', (await go(p, () => __nbo.M.draws)) === d0);
  await p.screenshot({ path: path.join(SHOTS, 'eden.jpg'), type: 'jpeg', quality: 85 });
  await p.click('[data-tool="wh"] .tb'); let t = await txt(p, '#whList');
  check('the window lists the near ones, nearest first, with size and time', /Assez0\.4\s*6 jumps.*Thera.*freighters and smaller.*Merolles.*battlecruisers and smaller.*Somouh/s.test(t) && !/9-980U/.test(t), t.slice(0, 200));
  check('...a hole without a reported type goes by its reported size', /Somouh[^A]*freighters and smaller · (39|40) min left/.test(t), t.slice(0, 400)); check('...credits EVE-Scout and tells the age', /EVE-Scout \(Signal Cartel\)/.test(t) && /List of just now/.test(t));
  await p.selectOption('#whNear', '5'); check('within 5 jumps: none, and which is the nearest', /None\. The nearest is Assez, 6 jumps away/.test(await txt(p, '#whList'))); await p.selectOption('#whNear', '10');

  console.log('Switch and style');
  await p.click('[data-hs="ring"]'); await sleep(200); check('Ring: stands still', !(await go(p, () => __nbo.wh.HO.anim)) && await go(p, () => __nbo.wh.HO.spots.length) === 6);
  await p.click('[data-hs="dot"]'); await sleep(200); check('Dot: a small dot', !(await go(p, () => __nbo.wh.HO.anim)) && await p.getAttribute('[data-hs="dot"]', 'aria-pressed') === 'true');
  await p.click('#whLive [data-layer="holes"]'); await sleep(200); check('switched off: no beacons, the style buttons go, the list stays', await go(p, () => __nbo.wh.HO.spots.length) === 0 && !(await p.isVisible('#whStyle')) && /Assez/.test(await txt(p, '#whList')));
  await p.click('[data-tool="layers"] .tb'); check('...the same switch stands in the Map window, and follows', !(await p.isChecked('#win-layers [data-layer="holes"]'))); await p.click('#win-layers [data-layer="holes"]'); await sleep(200);
  check('...switched on there: on here too', await p.isChecked('#whLive [data-layer="holes"]') && await go(p, () => __nbo.wh.HO.spots.length) === 6); await p.click('[data-tool="layers"] .tb');
  check('style and switch are remembered', await go(p, () => JSON.parse(localStorage.getItem('nbo.wh')).style === 'dot' && JSON.parse(localStorage.getItem('nbo.layers')).holes === true)); await p.click('[data-hs="pulse"]');

  console.log('Where a hole leads');
  await sleep(200); let q = await seen(p, ID.Assez), sr = await p.locator('#stage').boundingBox(); await p.mouse.click(sr.x + q.x, sr.y + q.y); await sleep(200);
  check('a press on a beacon opens that system\'s card, with the hole on it', /Assez/.test(await txt(p, '#tip .tn')) && /Open to Thera, (9 h|10 h).*left/.test(await txt(p, '#tip .th')), await txt(p, '#tip'));
  await p.click('#tipHole'); await sleep(700); t = await txt(p, '#whSel');
  await p.click('#whSel .hole summary:has-text("Ships that fit")'); check('Ships that fit: capitals do not, a freighter once', /Freighters1 jump/.test(await txt(p, '#whSel .ships')) && /over 99 jumps/.test(await txt(p, '#whSel .ships')) && !/Carriers/.test(await txt(p, '#whSel .ships')));
  check('Where it leads: signature, what fits, time, and the other ways out', /scan down GVB-240/.test(t) && /Biggest shipFreighters, Rorqual/.test(t) && /Black OpsFit, 11 jumps safely/.test(t) && /Thera leads on to.*Merolles.*9-980U.*J171334/s.test(t) && /NUG-175 in Thera/.test(t), t.slice(0, 500));
  check('...an exit is no bigger than the hole you go in by, and lasts no longer', /JZQ-186 in Thera · freighters and smaller · (9 h|10 h)/.test(t)); await p.screenshot({ path: path.join(SHOTS, 'leads.jpg'), type: 'jpeg', quality: 85 });
  await p.click('#whK'); check('Map: the list of near holes again', /Assez/.test(await txt(p, '#whList')) && (await txt(p, '#whSel')) === '');
  await go(p, (i) => __nbo.openSystem(__nbo.idx('Assez')), 0); check('the System window names it too', /Hole to Thera/.test(await txt(p, '#sysBody'))); await p.click('#win-system .wx');

  console.log('The tabs: Map, Thera, Turnur, J-space');
  const cam = () => go(p, () => [__nbo.M.cx, __nbo.M.cy, __nbo.M.scale].map((n) => +n.toFixed(2)).join()), on = () => p.$$eval('#whTabs button', (l) => l.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent).join('|'));
  await go(p, () => __nbo.focus && __nbo.focus(__nbo.idx('Ahbazon'))); await sleep(800); await settle(p); if (!(await p.isVisible('#win-wh'))) await p.click('[data-tool="wh"] .tb');
  check('WH offers all four at once, with how many are open', await go(p, () => document.getElementById('whTabs').textContent) === 'MapThera4Turnur2J-space' && await on() === 'Map', await go(p, () => document.getElementById('whTabs').textContent)); const c0 = await cam();
  await p.click('[data-hub="31000005"]'); await sleep(900); t = await txt(p, '#whSel');
  check('Thera: every way out, nearest to you first, those into wormholes apart', await on() === 'Thera4' && /^Thera4 holes open now.*Assez0\.4\s*6 jumps.*Genesis.*Merolles.*9-980U.*Into wormhole space.*J171334/s.test(t), t.slice(0, 200)); check('...still on New Eden, the switch and the near list make room', !(await go(p, () => __nbo.wh.WH.on)) && !(await p.isVisible('#whLive')) && !(await p.isVisible('#whAuto')));
  const line = await go(p, () => { const w = __nbo.wh.HO.spots, h = w.find((e) => e[2] === 31000005), win = document.getElementById('win-wh').getBoundingClientRect().left - document.getElementById('stage').getBoundingClientRect().left; return { h: !!h, n: w.length, inside: w.every((e) => e[0] > 330 && e[0] < win && e[1] > 60 && e[1] < __nbo.M.H) }; });
  check('...Thera has a mark there, only its own ways out show, all in view', line.h && line.n === 4 && line.inside, JSON.stringify(line));
  const free = await go(p, () => { const h = __nbo.wh.HO.spots.find((e) => e[2] === 31000005), n = __nbo.D ? 0 : 0; let d = 1e9; for (let i = 0; i < 5400; i++) { const s = __nbo.screen(i); if (s && Number.isFinite(s.x)) d = Math.min(d, Math.hypot(s.x - h[0], s.y - h[1])); } return d; }); check('...and it hides no system', free > 6, String(free)); await p.screenshot({ path: path.join(SHOTS, 'tab-thera.jpg'), type: 'jpeg', quality: 85 });
  await p.click('[data-hub="30002086"]'); await sleep(900); t = await txt(p, '#whSel'); check('one press to Turnur', await on() === 'Turnur2' && /^Turnur.*2 holes open now.*Somouh/s.test(t) && !/Assez/.test(t) && await go(p, () => __nbo.wh.HO.spots.length) === 3, t.slice(0, 120));
  await p.click('#whSel .ifl'); await sleep(300); check('a way out of it: its card, still under Turnur', await on() === 'Turnur2' && /scan down KIB-466/.test(await txt(p, '#whSel'))); await p.click('[data-hub="30002086"]'); check('...Turnur again: the whole list', /2 holes open now/.test(await txt(p, '#whSel')));
  await p.click('#whJ'); await sleep(700); check('J-space: the other map', await on() === 'J-space' && await go(p, () => __nbo.wh.WH.on) && /Find systems/.test(await txt(p, '#whMore')));
  await p.click('#whK'); await sleep(900); check('Map: back where you were looking, everything as before', await on() === 'Map' && await cam() === c0 && await go(p, () => __nbo.wh.HO.spots.length <= 6 && !__nbo.wh.WH.sel), c0 + ' / ' + await cam());
  await p.click('[data-hub="31000005"]'); await sleep(700); await p.click('#win-wh .wx'); check('window closed: the lines stay, and a button leads back', await p.isVisible('#whBack')); await p.click('#whBack'); await sleep(900); check('...and it does', !(await p.isVisible('#whBack')) && await cam() === c0);
  await p.click('[data-tool="wh"] .tb'); await p.click('#whLive [data-layer="holes"]'); await p.click('[data-hub="30002086"]'); await sleep(200); check('switched off, but asked for by name: Turnur shows', await go(p, () => __nbo.wh.HO.spots.length) === 3); await p.click('#whK'); await sleep(700); check('...and Map shows none', await go(p, () => __nbo.wh.HO.spots.length) === 0); await p.click('#whLive [data-layer="holes"]');
  await p.click('[data-hub="31000005"]'); await p.fill('#q', ''); await p.type('#q', 'Jita'); await p.keyboard.press('Enter'); await sleep(900); check('searching a system leaves it', await on() === 'Map'); await p.fill('#q', '');
  check('no colour of a hole is the trouble makers\'', await go(p, () => { const hue = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255), M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m; return d < 0.12 ? -1 : 60 * (M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4); }; return __nbo.wh.colours.every((c) => { const h = hue(c); return h < 0 || Math.abs(h - hue('#c084fc')) > 45; }); }));

  console.log('Into a wormhole');
  await fly(p, 'J235321'); t = await txt(p, '#whSel');
  check('flying in opens the other map on you, by itself', await go(p, () => __nbo.wh.WH.on) && await p.isVisible('#mePin') && /J235321C2You are here/.test(t), t.slice(0, 80));
  check('...statics with where they lead, and the effect', /High-secB274/.test(t) && /C3O477/.test(t) && /Cataclysmic Variable/.test(t)); check('...the pill and the login box say where', /J235321/.test(await txt(p, '#hud')) && await go(p, () => __nbo.me().msg === null));
  check('...New Eden\'s panel is folded, its pins are gone', !(await p.isVisible('#rpBody'))); await p.screenshot({ path: path.join(SHOTS, 'inside.jpg'), type: 'jpeg', quality: 85 });
  await fly(p, 'J114342'); check('the next one: the way in, newest first', /Your way in.*J114342.*You are here.*J235321.*Ahbazon/s.test(await txt(p, '#whMore')), (await txt(p, '#whMore')).slice(0, 160));
  await fly(p, 'Tama'); check('out again: New Eden, on you, and the way is kept', !(await go(p, () => __nbo.wh.WH.on)) && await go(p, () => __nbo.wh.WH.trail.length) === 4 && await p.isVisible('#rpBody'));
  const at = await go(p, () => { const s = __nbo.screen(__nbo.idx('Tama')); return s.x > 0 && s.x < __nbo.M.W && s.y > 0 && s.y < __nbo.M.H; }); check('...Tama is in view', at);
  check('jumping through holes starts no jump timer', await go(p, () => !(__nbo.timers.TM.redEnd > Date.now())));
  if (!(await p.isVisible('#win-wh'))) await p.click('[data-tool="wh"] .tb'); await p.click('#whAuto'); await fly(p, 'J111613'); check('switched off: the map stays, the pill tells', !(await go(p, () => __nbo.wh.WH.on)) && /J111613/.test(await txt(p, '#hud')));
  await p.click('#locBtn'); await sleep(700); check('...My location goes there', await go(p, () => __nbo.wh.WH.on) && /J111613/.test(await txt(p, '#whSel'))); await fly(p, 'Ahbazon'); await p.click('#whAuto');

  console.log('Search and finding');
  await p.fill('#q', ''); await p.type('#q', '1716'); await sleep(150); const sug = await p.$$eval('.sbo', (l) => l.map((e) => e.textContent)); check('digits alone suggest wormhole systems', sug.length > 0 && sug.every((s) => /^J1716\d\d/.test(s)), sug.join('|'));
  await p.fill('#q', ''); await p.type('#q', 'J171334'); await p.keyboard.press('Enter'); await sleep(900); t = await txt(p, '#whSel'); check('a J-code goes there, with its open hole first', await go(p, () => __nbo.wh.WH.on) && /J171334C4.*scan down JKL-041.*Always has/s.test(t), t.slice(0, 120));
  const other = await p.$$eval('#origin', (l) => l.length); await p.fill('#q', ''); await p.type('#q', 'Jita'); await p.keyboard.press('Enter'); await sleep(900); check('a known-space name goes back to New Eden', other === 1 && !(await go(p, () => __nbo.wh.WH.on)));
  await p.click('#whJ'); await sleep(500); await p.click('#whMore summary:has-text("Find systems")'); await p.click('.whchips button:has-text("C5")'); await p.selectOption('#whTo', 'ls'); check('finding: C5 with a static to low-sec', /^9 match/.test(await txt(p, '.cnt:visible')) || /9 match/.test(await txt(p, '#whMore')), await txt(p, '#whMore .cnt'));
  await p.click('#whMore .fb > button:has-text("Clear")'); check('Clear', /2,604 systems/.test(await txt(p, '#whMore .cnt')));
  { const sys = await go(p, () => { const w = __nbo.wh.WH.byId.get(31000005), M = __nbo.M; return { x: (w.x - M.cx) * M.scale + M.W / 2, y: M.H / 2 - (w.y - M.cy) * M.scale }; }); await p.mouse.move(sr.x + sys.x, sr.y + sys.y); await sleep(150); check('the mouse over a system names it', /Thera/.test(await txt(p, '#tip .tn')) && /4 holes open now/.test(await txt(p, '#tip')), await txt(p, '#tip'));
    const cx = await go(p, () => __nbo.M.cx); await p.mouse.click(sr.x + sys.x, sr.y + sys.y); await sleep(700); check('...a press leaves the map where it is', cx === await go(p, () => __nbo.M.cx)); check('...and shows its open holes, nearest to Jita first', /Thera.*4 holes open now.*Assez/s.test(await txt(p, '#whSel'))); await p.screenshot({ path: path.join(SHOTS, 'thera.jpg'), type: 'jpeg', quality: 85 }); }
  await p.click('#homeBtn'); await sleep(400); check('Home is New Eden', !(await go(p, () => __nbo.wh.WH.on)));

  console.log('The server');
  const n0 = S.asked; S.holes = 503; await go(p, () => { __nbo.wh.HO.tried = 0; __nbo.wh.load(); }); await until(() => go(p, () => !!__nbo.wh.HO.err)); check('out of reach: the last list stays and it says so', S.asked === n0 + 1 && await go(p, () => __nbo.wh.HO.l.length) === 6 && /could not be reached/.test(await go(p, () => { const w = document.getElementById('win-wh'); if (w.hidden) document.querySelector('[data-tool="wh"] .tb').click(); return document.getElementById('whList').textContent; })));
  for (let k = 0; k < 5; k++) await go(p, () => __nbo.wh.load()); await sleep(200); check('...and it is not asked again and again', S.asked === n0 + 1, String(S.asked - n0));
  S.holes = 200; S.age = 40 * 60000; await go(p, () => { __nbo.wh.HO.tried = 0; __nbo.wh.load(); }); await until(() => go(p, () => !__nbo.wh.HO.err)); check('an old list tells its age', /List of 40 min ago/.test(await txt(p, '#whList'))); S.age = 0;
  await go(p, () => document.getElementById('logoutBtn').click()); await sleep(200); check('log out: holes and the way in are gone from the page', await go(p, () => __nbo.wh.HO.l.length === 0 && __nbo.wh.WH.trail.length === 0));
  check('no script errors', c.log.errors.filter((e) => !/Failed to load resource/.test(e)).length === 0, c.log.errors.join(' | ').slice(0, 300)); check('nothing outside was asked but what the test answers', c.log.external.length === 0, c.log.external.slice(0, 3).join()); await c.ctx.close();

  console.log('Phone');
  S.sys = ID.Ahbazon; c = await login(b, url, { viewport: { width: 390, height: 844 }, touch: true, mobile: true, dpr: 2 }); p = c.page; await until(() => go(p, () => __nbo.wh.HO.l.length > 0)); await settle(p);
  check('seven tools fit side by side', await go(p, () => { const l = [...document.querySelectorAll('#tools .tool')].map((e) => e.getBoundingClientRect()); return l.every((r) => r.right <= innerWidth && r.width > 48) && document.documentElement.scrollWidth <= innerWidth; }));
  await fly(p, 'J235321'); const lay = await go(p, () => { const w = document.getElementById('win-wh').getBoundingClientRect(), s = document.getElementById('stage').getBoundingClientRect(), pin = document.getElementById('mePin').getBoundingClientRect(), pan = document.getElementById('rangePanel').getBoundingClientRect(), M = __nbo.M, j = __nbo.wh.WH.byId.get(31000000) , h = __nbo.wh.WH.byId.get(__nbo.wh.WH.sel), y = s.top + M.H / 2 - (h.y - M.cy) * M.scale; return { ok: y > w.bottom && y < pan.top, y, wb: w.bottom, pt: pan.top }; });
  check('flying in: you are in view, between the window and the panel', lay.ok, JSON.stringify(lay)); await p.screenshot({ path: path.join(SHOTS, 'phone-inside.jpg'), type: 'jpeg', quality: 85 });
  await fly(p, 'Ahbazon'); await p.tap('[data-tool="wh"] .tb'); await go(p, () => { document.getElementById('fitBtn').click(); }); await sleep(700); if (await p.isVisible('#win-wh')) await p.tap('#win-wh .wx'); await sleep(300); await p.screenshot({ path: path.join(SHOTS, 'phone-eden.jpg'), type: 'jpeg', quality: 85 });
  check('phone: no script errors', c.log.errors.filter((e) => !/Failed to load resource/.test(e)).length === 0, c.log.errors.join(' | ').slice(0, 300));

  console.log('Closing a hole');
  const plan = (n, st, a, h) => go(p, ([x, y, z, w]) => __nbo.wh.plan(__nbo.wh.row(x), y, z, w), [n, st, a, h]); let r = await plan('B274', 'fresh', 200, 300);
  check('the well-known 2,000m hole: twice cold and hot, look, twice more; hot if it is not under half', r.need === '1,800m to 2,200m' && /^2 × out cold, back hot \(1,000m\)/.test(r.steps[0]) && /2 × out cold, back hot\. It shuts/.test(r.steps[1]) && /2 × out hot, back hot\. It shuts/.test(r.steps[2]) && r.trips === 4, JSON.stringify(r));
  check('too heavy, or no weight: it says so', /Too heavy/.test((await plan('Z060', 'fresh', 200, 300)).bad) && /both weights/.test((await plan('B274', 'fresh', 0, 300)).bad)); check('critical: a heavy interdictor only', /heavy interdictor/.test((await plan('B274', 'crit', 200, 300)).steps[0]));
  const play = await go(p, () => { /* every type, 300 real totals each: does it ever shut while you are out? */
    const { trips, WH } = __nbo.wh, out = { shut: [], none: [], n: 0 }; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const h of WH.data.holes) { if (h[5] || h[2] < 20) continue; for (const [c, hot] of h[2] < 200 ? [[10, 60], [30, 62]] : [[200, 300], [100, 150], [180, 270]]) { const T0 = h[3], lo = T0 * 0.9, hi = T0 * 1.1, one = __nbo.wh.plan(h, 'fresh', c, hot), sum = +(/\(([\d,]+)m\)/.exec(one.steps[0]) || [0, '0'])[1].replace(/,/g, ''); if (!sum) { out.none.push(h[0] + c); continue; }
      const A = trips(sum, lo, Math.min(2 * sum, hi), c, hot), B = trips(sum, Math.max(lo, 2 * sum), hi, c, hot), first = trips(0, lo, sum, c, hot);
      for (let k = 0; k < 300; k++) { const T = lo + rnd() * (hi - lo); let u = 0, dead = 0; const run = (b) => { for (let i = 0; b && i < b.hh + b.cold && !dead; i++) { u += i < b.hh ? hot : c; if (u >= T) { dead = 1; out.shut.push(h[0] + '/' + c + '/' + Math.round(T)); return; } u += hot; if (u >= T) dead = 2; } }; run(first); if (Math.abs(u - sum) > 1 && !dead) { u = sum; } if (!dead) run(T - u < T / 2 ? A : B); if (dead === 2) out.n++; } } }
    return out; });
  check('played through on every hole type: it never shuts behind the pilot', play.shut.length === 0 && play.n > 1000, JSON.stringify({ shut: play.shut.slice(0, 5), closed: play.n, noPlan: play.none.length }));
  await b.close(); srv.close(); process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
