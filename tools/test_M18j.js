/* 0.17.114 test: the ROAM view. Hot spots, kills, NPC kills, jumps, capital pilots, Thera and Turnur beside it, the small window. EVE, our servers, the kills and the pilots are pretend. */
const { chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const fs = require('fs'), path = require('path');
const read = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', f), 'utf8')), CFG = read('config.json'), UNI = read('universe.json'), PIC = fs.readFileSync(path.join(__dirname, 'mock_logo.png'));
const ID = Object.fromEntries(UNI.systems.map((s) => [s[1], s[0]])), SEC = Object.fromEntries(UNI.systems.map((s) => [s[1], s[3]])), IX = Object.fromEntries(UNI.systems.map((s, i) => [s[1], i])), NAMES = UNI.systems.map((s) => s[1]);
const nextTo = (n) => UNI.gates.flatMap(([a, b]) => (a === IX[n] ? [NAMES[b]] : b === IX[n] ? [NAMES[a]] : []));
const SHOTS = path.join(__dirname, '..', 'dist', 'shots18j'); fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (fn, ms = 9000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn().catch(() => false)) return true; await sleep(70); } return false; };
const J = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type', 'content-type': 'application/json' }, b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = () => b64({ alg: 'RS256' }) + '.' + b64({ scp: ['esi-location.read_location.v1', 'esi-ui.write_waypoint.v1'], sub: 'CHARACTER:EVE:90000001', name: 'Test Pilot', aud: [CFG.clientId, 'EVE Online'], iss: 'https://login.eveonline.com', exp: Math.floor(Date.now() / 1000) + 1199 }) + '.x';
/* the scene: you are in Nakis (0.4, Khanid) */
const HERE = 'Nakis', G = nextTo(HERE), RIM = UNI.gates.map(([a, b]) => [NAMES[a], NAMES[b]]).flatMap(([a, b]) => [[a, b], [b, a]]);
const around = (from) => { const d = { [from]: 0 }, q = [from]; for (let i = 0; i < q.length; i++) for (const n of nextTo(q[i])) if (!(n in d)) { d[n] = d[q[i]] + 1; if (d[n] < 9) q.push(n); } return d; }, NEAR = around(HERE), OUT = around('Tama');
const EDGE = Object.keys(OUT).find((n) => SEC[n] >= 0.45 && nextTo(n).some((x) => SEC[x] < 0.45)), DEEP = Object.keys(OUT).find((n) => SEC[n] >= 0.45 && nextTo(n).every((x) => SEC[x] >= 0.45)), LOW = Object.keys(NEAR).filter((n) => SEC[n] < 0.45 && n !== HERE);
const [RAT, FALL, DEAD, CAP] = [G[0], G[1] || LOW[3], LOW.find((n) => !G.includes(n) && NEAR[n] === 2), LOW.find((n) => NEAR[n] === 3)];
const S = { sys: ID[HERE], role: true, down: false, caps: [], asked: {}, lag: 0, wp: [] }, NAGA = 4306, NAGL = 19722, NYX = 23913, VNI = 17843, HULK = 22544, sec = () => Math.floor(Date.now() / 1000);
const km = (id, min, sys, ship, isk, pilots, ships, vc = 5000 + id) => [id, sec() - min * 60, ID[sys], vc, ship, isk, pilots.length, pilots, [], 0, 1, 0, ships, []];
const kills = () => [km(1, 3 + S.lag, DEAD, VNI, 312, [71], [NAGA]), km(1, 3 + S.lag, DEAD, VNI, 312, [71], [NAGA]), km(2, 12 + S.lag, CAP, HULK, 450, [71], [NAGL]), km(3, 50 + S.lag, DEAD, 587, 1, [71, 72, 73, 74, 75, 76, 77], [587, 17715]), km(4, 5 + S.lag, HERE, VNI, 300, [], [24690]), km(5, 2 + S.lag, DEEP, VNI, 300, [71], [NAGA]), km(6, 65 + S.lag, RAT, VNI, 300, [71], [NAGA])];
const day = 86400, H0 = () => new Date().getUTCHours() * 3600 + 1800, dayAt = (d, h) => Math.floor(sec() / day) * day - d * day + h;
S.capRows = () => { const h = H0(), row = (id, t, sys, c, ship, lost, isk, n, corp = 5, ally = 55) => [id, Math.min(t, sec() - 60), ID[sys], c, ship, lost, isk, n, corp, ally]; return [
  row(2, sec() - 720, CAP, 801, NAGL, HULK, 450, 1), row(21, dayAt(1, h), CAP, 801, NAGL, VNI, 300, 1), row(22, dayAt(1, h) + 600, CAP, 801, NAGL, HULK, 400, 2), row(23, dayAt(3, h), LOW[5], 801, NAGL, VNI, 310, 1), /* 21 and 22: one bite */
  row(31, dayAt(5, 0), 'Jita', 802, NYX, 587, 5, 3), row(41, dayAt(2, 0), CAP, 803, NYX, VNI, 5, 12), row(51, dayAt(2, 0), CAP, 804, NAGL, VNI, 5, 1, 5, 99010468), row(61, dayAt(2, 0), CAP, 805, NAGL, 35832, 5, 1), row(71, sec() - 7200, RAT, 0, 87244, VNI, 280, 0, 0, 0)]; };
const hours = () => { const t = Date.now() - 600000, k = (l) => l.map(([n, a, s = 0, p = 0]) => [ID[n], a, s, p]); return { now: { sampledAt: t, kills: k([[RAT, 500], [FALL, 300], [DEAD, 600, 2, 1], [CAP, 700], [LOW[6], 20], [DEEP, 900], [EDGE, 80]]), jumps: [[ID[HERE], 153], [ID[RAT], 40], [ID[EDGE], 420], [ID[DEEP], 900]] }, was: { sampledAt: t - 3600000, kills: k([[RAT, 200], [FALL, 520], [CAP, 700]]), jumps: [] } }; };
const holes = () => { const t = Date.now(), h = 3600000; return [[ID.Thera || 31000005, 'V898', 'JGG-365', ID[DEAD], 'GVB-240', t + 10 * h, 'x'], [31000005, 'T458', 'NUG-175', ID.Tama, 'GIZ-782', t + 7 * h, 'm'], [31000005, 'E587', 'JZQ-186', ID['9-980U'], 'VAO-431', t + 5 * h, 'x'], [31000005, 'V898', 'ABC-365', ID.Jita, 'GVB-241', t + 10 * h, 'x'], [30002086, 'S199', 'ANT-130', ID['9UY4-H'], 'IXV-788', t + 15 * h, 'c']]; };
const handle = async (route, rq) => {
  const u = rq.url(), f = (b, s = 200) => route.fulfill({ status: s, headers: J, body: JSON.stringify(b) }), m = /api\/v1\/([a-z]+)/.exec(u);
  if (m && ['recent', 'hours', 'capitals', 'holes'].includes(m[1])) {
    if (rq.method() === 'OPTIONS') { await f({}); return true; } S.asked[m[1]] = [...(S.asked[m[1]] || []), u]; if (!/^Bearer /.test(rq.headers().authorization || '')) { await f({ error: 'login' }, 401); return true; }
    if (S.down) await f({ error: 'x' }, 500); else if (m[1] === 'recent') await f({ at: Date.now(), kills: kills() }); else if (m[1] === 'holes') await f({ at: Date.now(), holes: holes() });
    else if (m[1] === 'capitals') await (S.role ? f({ at: Date.now(), days: 30, rows: S.capRows() }) : f({ error: 'not_allowed' }, 403)); else if (/sys=/.test(u)) await f({ sys: 1, hours: Array.from({ length: 48 }, (_, k) => [Date.now() - (47 - k) * 3600000, k, k * 10, k % 3]) }); else await f(hours()); return true;
  }
  if (/autopilot\/waypoint/.test(u)) { if (rq.method() !== 'OPTIONS') S.wp.push(+/destination_id=(\d+)/.exec(u)[1]); await route.fulfill({ status: 204, headers: J }); return true; }
  if (/universe\/names/.test(u)) { if (rq.method() === 'OPTIONS') { await f({}); return true; } await f(JSON.parse(rq.postData()).map((id) => ({ id, name: id === 801 ? 'Vexa Thorne' : id === 87244 ? 'Blood Dreadnought' : id === 55 ? 'Pretend Alliance' : 'Name ' + id, category: 'character' }))); return true; }
  if (/universe\/ids/.test(u)) { await f(rq.method() === 'OPTIONS' ? {} : { characters: [{ id: 801, name: 'Vexa Thorne' }, { id: 901, name: 'Someone Else' }] }); return true; }
  if (/affiliation/.test(u)) { await f(rq.method() === 'OPTIONS' ? {} : JSON.parse(rq.postData()).map((id) => ({ character_id: id, corporation_id: id === 90000001 ? 98335809 : 5, alliance_id: id === 90000001 ? 99010468 : 55 }))); return true; }
  if (/\/shared/.test(u)) { await f({ ok: true, member: true, admin: false, ansi: '', harb: [], at: 1 }); return true; }
  if (/\/r\/n8rth/.test(u)) { await f({ ok: true, now: Date.now(), me: { id: 90000001, name: 'Test Pilot', view: {} }, whoSees: { count: 0, kinds: [] }, op: null, fleet: null, roster: [] }); return true; }
  if (/oauth\/authorize/.test(u)) { const q = new URL(u).searchParams; await route.fulfill({ status: 302, headers: { location: q.get('redirect_uri') + '?code=c1&state=' + q.get('state') } }); return true; }
  if (/oauth\/token/.test(u)) { await f({ access_token: jwt(), refresh_token: 'rt', expires_in: 1199 }); return true; }
  if (/oauth\/revoke/.test(u)) { await f({}); return true; }
  if (/characters\/90000001\?/.test(u)) { await f({ name: 'Test Pilot', corporation_id: 98335809, alliance_id: 99010468 }); return true; }
  if (/characters\/\d+\/location/.test(u)) { await f({ solar_system_id: S.sys }); return true; }
  if (/images\.evetech\.net/.test(u)) { await route.fulfill({ status: 200, headers: { 'content-type': 'image/png' }, body: PIC }); return true; }
  if (/evetech\.net|northblackops\.com|zkillboard\.com/.test(u)) { await f(/system_|map|prices|camps/.test(u) ? [] : {}); return true; }
  return false;
};
const go = (page, fn, a) => page.evaluate(fn, a), txt = (page, s) => page.textContent(s), settle = (page) => until(() => go(page, () => __nbo.settled()));
async function login(b, url, o = {}) {
  const c = await open(b, { ...o, mocks: [LOGO_MOCK, PRICES_MOCK], handle }), p = c.page; await p.goto(url); await p.waitForFunction(() => window.__nbo);
  await p.click('#acctBtn'); await p.click('#loginBtn'); await until(() => go(p, () => !!window.__nbo && __nbo.me().state === 'in' && !!__nbo.me().sys)); await go(p, () => { __nbo.ownOrg(98335809, 99010468); __nbo.setPollMs(200); __nbo.pollNow(); }); return c;
}
const val = (p, n) => go(p, (x) => __nbo.roam.val(x), n), shot = async (p, n) => { await settle(p); await sleep(250); await p.screenshot({ path: path.join(SHOTS, n + '.jpg'), type: 'jpeg', quality: 88 }); };

(async () => {
  const { srv, url } = await serve(), b = await chromium.launch(); let t;
  let c = await open(b, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }), p = c.page; await p.goto(url); await p.waitForFunction(() => window.__nbo); await p.click('[data-tool="roam"] .tb');
  check('logged out: it asks for the login, and our server is asked nothing', !(await go(p, () => __nbo.roam.RO.on)) && /Log in first/.test(await txt(p, '#msg')) && !S.asked.recent); await c.ctx.close();

  console.log('The view');
  c = await login(b, url); p = c.page; await settle(p); const cam0 = await go(p, () => [__nbo.M.cx, __nbo.M.scale]);
  check('before the button is pressed nothing of it is asked for', !S.asked.recent && !S.asked.hours && !S.asked.capitals);
  await p.click('[data-tool="roam"] .tb'); await until(() => go(p, () => __nbo.roam.RO.npc && __nbo.roam.RO.kAt && __nbo.roam.RO.cAt && __nbo.wh.HO.l.length > 0)); await settle(p);
  check('one press opens it: the panel, the bar and the live list; the button says so', await go(p, () => __nbo.roam.RO.on && !document.getElementById('roBody').hidden && !document.getElementById('roViews').hidden && !document.getElementById('roSide').hidden && document.querySelector('[data-tool="roam"] .tb').getAttribute('aria-expanded') === 'true') && (await txt(p, '#rpTitle')) === 'Roam');
  check('...with the login, each thing once', S.asked.recent.length === 1 && S.asked.hours.length === 1 && S.asked.capitals.length === 1 && /days=30/.test(S.asked.capitals[0]), JSON.stringify(S.asked).slice(0, 300));
  { const v = await go(p, (i) => { const s = document.getElementById('stage').getBoundingClientRect(), q = __nbo.screen(__nbo.idx(i)), l = document.getElementById('rangePanel').getBoundingClientRect().right - s.left, r = document.getElementById('roSide').getBoundingClientRect().left - s.left; return q.x > l && q.x < r; }, HERE); check('you are in the middle of what the panels leave free', v); }
  check('Hunting: ratters where nobody died, rising and falling', JSON.stringify([await val(p, RAT), await val(p, FALL)].map((v) => v && v[1])) === '["500 ▲","300 ▼"]', JSON.stringify([await val(p, RAT), await val(p, FALL)]));
  check('...not where somebody died in the last hour, by EVE\'s count or ours', (await val(p, DEAD)) === null && (await val(p, CAP)) === null); check('...nor where only a few rats died', (await val(p, LOW[6])) === null);
  check('high-sec says nothing, but a busy way out of it does, in blue', (await val(p, DEEP)) === null && JSON.stringify(await val(p, EDGE)) === '[420,"420 jumps",0,1]', EDGE + JSON.stringify(await val(p, EDGE)));
  t = await txt(p, '#roBody'); check('the panel: where you are, its numbers, every gate from here', t.includes('NakisX'.slice(0, 5)) && /You are here/.test(t) && /153jumps/.test(t) && G.every((n) => t.includes(n)), t.slice(0, 260));
  check('...what is hot near you', new RegExp('Hunting near you.*' + RAT).test(t.replace(/\n/g, ' ')));
  await shot(p, 'hunting');

  console.log('Kills and the live list');
  t = await txt(p, '#roFeed'); check('the live list: newest first, how long ago, worth, how many, how far', /3 minVexor Navy Issue, 312mSolo/.test(t) && t.indexOf('3 min') < t.indexOf('12 min') && /7 pilots/.test(t) && /2 jumps/.test(t), t.slice(0, 300));
  check('...one killmail once; no deep high-sec; not what only rats killed', (t.match(/Vexor Navy Issue/g) || []).length === 1 && !t.includes(DEEP + ',') && !t.includes(HERE + ','));
  await until(() => go(p, () => document.querySelector('#roBody .rgt'))); check('no table is wider than the panel', await go(p, () => [...document.querySelectorAll('#roBody table,#roSide table')].every((e) => e.getBoundingClientRect().right <= e.parentElement.getBoundingClientRect().right + 1)));
  await p.click('#roV button:has-text("Kills")'); check('Kills: how many in the hour and how long ago', (await val(p, DEAD))[1] === '2 · 3 min' && (await val(p, CAP))[1] === '1 · 12 min' && (await val(p, RAT)) === null); await shot(p, 'kills');
  await p.click('#roViews button:has-text("5 min")'); check('...of the last 5 minutes', (await val(p, DEAD))[1] === '1 · 3 min' && (await val(p, CAP)) === null); await p.click('#roViews button:has-text("1 hour")');
  await p.click('#roV button:has-text("NPC kills")'); check('NPC kills: the number', (await val(p, DEAD))[1] === '600' && (await val(p, DEEP)) === null); await p.click('#roViews button:has-text("Up or down")'); check('...up or down: more or fewer than the hour before', (await val(p, RAT))[1] === '+300' && (await val(p, FALL))[1] === '−220' && (await val(p, CAP)) === null);
  await p.click('#roV button:has-text("Jumps")'); check('Jumps', (await val(p, RAT))[1] === '40' && (await val(p, EDGE))[1] === '420' && (await val(p, DEEP)) === null);
  check('nothing on the canvas or in the panels made a fault', c.errors ? c.errors.length === 0 : true);

  console.log('Capitals');
  check('marks on the map for six hours: a pilot\'s, and EVE\'s own', await go(p, ([a, r]) => { const m = __nbo.roam.RO.marks, x = m.get(__nbo.idx(a)), y = m.get(__nbo.idx(r)); return !!x && x.pilot && !!y && !y.pilot && m.size === 2; }, [CAP, RAT]));
  await p.click('#roFeedSeg button:has-text("Capitals")'); await until(async () => /Blood Dreadnought/.test(await txt(p, '#roFeed'))); t = await txt(p, '#roFeed'); check('the list of capitals: the pilot by name and his ship; EVE\'s own says NPC', /Vexa Thorne in a Naglfar/.test(t) && /Blood Dreadnought \(NPC\)/.test(t) && !/Name 7\d/.test(t), t);
  await p.click('#roFeedSeg button:has-text("20 jumps")'); await p.click('#roV button:has-text("Capitals")'); await until(async () => /Vexa Thorne/.test(await txt(p, '#roBody'))); t = await txt(p, '#roBody');
  const RC = await go(p, () => __nbo.roam.RC.l.map((o) => [o.id, o.b.length, o.took]));
  check('capital pilots: kills within 20 minutes are one bite', JSON.stringify(RC.find((x) => x[0] === 801).slice(0, 2)) === '[801,3]', JSON.stringify(RC));
  check('...left out: only in a big gang, our own alliance, only a structure or a depot', RC.map((x) => x[0]).sort().join() === '801,802', RC.map((x) => x[0]).join() + JSON.stringify(await go(p, () => __nbo.intel.IN.cfg.own)));
  check('the list: what they fly and take, the nearest place, around now', /Vexa Thorne/.test(t) && /Naglfar\. Takes (miners, cruisers|cruisers, miners)/.test(t) && /around now/.test(t) && /Neda, 2 jumps/.test(t), t.slice(0, 500));
  await p.selectOption('#roBait', '6'); t = await txt(p, '#roBody'); check('what you bring: miners', /Have bitten miners1/.test(t) && !/Name 802/.test(t), t.slice(0, 300)); await p.selectOption('#roBait', '-1'); await shot(p, 'capitals');
  await p.click('#roBody .rkl button:has-text("Vexa Thorne")'); await settle(p); t = await txt(p, '#roBody'); check('one pilot: bites, alone, flies, has taken with the worth, when, where', /Pretend Alliance/.test(t) && /3bites/.test(t) && /2 of 3alone/.test(t) && /Naglfar ×3/.test(t) && /Miners2about 4[05]0m/.test(t) && /Cruisers2about 3\d0m/.test(t) && t.includes(CAP), t.slice(0, 700)); await shot(p, 'pilot'); check('...no table is wider than the panel', await go(p, () => [...document.querySelectorAll('#roBody table')].every((e) => e.getBoundingClientRect().right <= e.parentElement.getBoundingClientRect().right + 1)));
  check('...and only his places are on the map', (await val(p, CAP))[1] === '2 bites' && (await val(p, 'Jita')) === null);
  await p.click('#roBody button:has-text("Watch this pilot")'); check('watched: on the watchlist of BLOPS, Intel', await go(p, () => __nbo.ops.OP.cfg.watch.some((w) => w.id === 801 && w.kind === 'char' && w.name === 'Vexa Thorne')) && await until(async () => /Watched/.test(await txt(p, '#roBody')))); await p.click('#roBody button:has-text("Watched")'); check('...and off again', await go(p, () => __nbo.ops.OP.cfg.watch.length === 0));
  await p.click('#roBody button:has-text("All pilots")'); await p.click('#roBody .rkl button:has-text("Name 802")'); check('fewer than three bites: it says so', await until(async () => /Only 1 bite on record/.test(await txt(p, '#roBody')))); await p.click('#roV button:has-text("Hunting")');

  console.log('A system, Thera, Local');
  await go(p, () => document.getElementById('locBtn').click()); await sleep(100); await settle(p); { const q = await go(p, (n) => __nbo.screen(__nbo.idx(n)), RAT), s = await p.locator('#stage').boundingBox(); await p.mouse.click(s.x + q.x, s.y + q.y); } await until(async () => /Set destination/.test(await txt(p, '#roBody'))); t = await txt(p, '#roBody');
  check('a press on a plate: that system in the panel, with the capital that killed there', t.includes(RAT) && /1 jump/.test(t) && /Capitals here, last 6 hours/.test(t) && /\(NPC\)/.test(t), t.slice(0, 300)); await p.click('#roBody button:has-text("Set destination")'); await until(async () => S.wp.length > 0); check('...and set as destination in EVE', S.wp[0] === ID[RAT]);
  await p.click('#roBody summary'); await until(() => go(p, () => document.querySelectorAll('.rgr figure').length === 3)); check('48 hours of it: NPC kills, jumps, kills', /NPC killsmost 470/.test(await txt(p, '.rgr')) && S.asked.hours.some((u) => u.endsWith('sys=' + ID[RAT]))); await p.click('#roBody summary'); await p.click('#roBody button:has-text("Close")');
  t = await txt(p, '#roHoles'); check('Thera beside it: the way in, the ways out with what is around them; none deep in high-sec', new RegExp('Your way in: ' + DEAD + ', 2 jumps').test(t) && /Tama/.test(t) && /9-980U/.test(t) && !/Jita/.test(t) && /1 more come out deep in high-sec/.test(t), t);
  check('jumps through a hole count when they save more than two', await go(p, () => __nbo.roam.byHole('Tama') && __nbo.roam.far('Tama') === 4), String(await go(p, () => __nbo.roam.far('Tama')))); await p.click('#roHoles .rgs button:has-text("Turnur")'); check('...Turnur', await until(async () => /9UY4-H/.test(await txt(p, '#roHoles'))));
  await p.fill('#roPaste', 'Vexa Thorne\nSomeone Else\nNobody'); await p.click('#roBody button:has-text("Look them up")'); await until(async () => /2 pilots, 0 blue, 1 names not known/.test(await txt(p, '#roBody'))); t = await txt(p, '#roBody'); check('names from Local: the capital pilot among them is named first', /Capital pilot\./.test(t) && /Pretend Alliance2 pilots/.test(t), t.slice(-600));

  console.log('Three characters, the small window');
  await go(p, ([a]) => { const HU = __nbo.hunters.HU; HU.alts.push({ id: 90000002, name: 'Alt Pilot', sys: __nbo.idx(a), ship: 0, scopes: [], share: 'off', role: 'fleet', busy: true, rt: 'x' }); __nbo.roam.start(); }, [CAP]); await until(async () => /Alt Pilot/.test(await txt(p, '#roBody'))); await p.click('#roBody .chars button:has-text("Alt Pilot")'); await settle(p);
  t = await txt(p, '#roBody'); check('a press on another character: the panel is about where that one is', new RegExp(CAP).test(t) && /You are here/.test(t) && (await go(p, (n) => __nbo.roam.far(n), CAP)) === 0); await p.click('#roBody .chars button:has-text("Test Pilot")');
  if (await go(p, () => 'documentPictureInPicture' in window)) {
    const [w] = await Promise.all([c.ctx.waitForEvent('page', { timeout: 6000 }).catch(() => null), p.click('#roBody button:has-text("Small window")')]); await until(() => go(p, () => !!__nbo.roam.RO.pip)); const pip = () => go(p, () => (__nbo.roam.RO.pip ? __nbo.roam.RO.pip.document.body.textContent : ''));
    t = await pip(); check('the small window: every character, the nearest kill, capital pilots nearby', /Test Pilot/.test(t) && /Alt Pilot/.test(t) && /Alt PilotChitiamem[\d.]+Vexor Navy Issue died 1 jump away, 3 min, one pilot/.test(t) && /1 capital pilot bites within 5 jumps/.test(t), t); if (w) await w.screenshot({ path: path.join(SHOTS, 'small.png') }).catch(() => {});
    await p.click('[data-tool="roam"] .tb'); await go(p, () => __nbo.roam.load()); check('...it goes on when you leave the ROAM view', !(await go(p, () => __nbo.roam.RO.on)) && /Test Pilot/.test(await pip())); check('...and the Black Ops map stands as you left it', JSON.stringify(await go(p, () => [__nbo.M.cx, __nbo.M.scale])) === JSON.stringify(cam0), JSON.stringify(cam0)); await p.click('[data-tool="roam"] .tb'); await p.click('#roBody button:has-text("Close small window")'); check('...and closes', await until(() => go(p, () => !__nbo.roam.RO.pip)));
  } else { console.log('  (this browser has no always-on-top window: that part is not tried here)'); await p.click('[data-tool="roam"] .tb'); await p.click('[data-tool="roam"] .tb'); }

  console.log('Coming and going');
  S.sys = ID[RAT]; await until(async () => new RegExp(RAT + '[^]*You are here').test((await txt(p, '#roBody')).slice(0, 200))); check('you jump: the panel follows', new RegExp(RAT).test((await txt(p, '#roBody .rl b')))); S.sys = 31000005; await until(() => go(p, () => __nbo.wh.WH.on)); check('into Thera: the map of wormhole space opens', !(await go(p, () => __nbo.roam.RO.on)));
  S.sys = ID.Tama; await until(() => go(p, () => __nbo.roam.RO.on)); check('out again: the ROAM view comes back by itself', await until(async () => /Tama/.test(await txt(p, '#roBody .rl b')))); check('...and here a busy way out of high-sec is near: it is listed', new RegExp('Busy ways out of high-sec.*' + EDGE).test((await txt(p, '#roBody')).replace(/\n/g, ' ')), EDGE); S.sys = ID[HERE]; await until(async () => /Nakis/.test(await txt(p, '#roBody .rl b')));
  S.lag = 30; await go(p, () => __nbo.roam.load()); await until(async () => /seems to stand still/.test(await txt(p, '#roBody'))); check('no kill for 32 minutes: it says the feed stands still', /No kill has come in for 32 min/.test(await txt(p, '#roBody'))); S.lag = 0; S.down = true; await go(p, () => __nbo.roam.load()); check('our server is down: what was there stays', await go(p, () => __nbo.roam.RO.k.length > 0 && !!__nbo.roam.RO.npc)); S.down = false;
  await p.click('#tabs [data-tab="blops"]'); check('BLOPS: the Black Ops map is back, as it was', await go(p, () => !__nbo.roam.RO.on && document.getElementById('roBody').hidden && document.getElementById('roSide').hidden && document.getElementById('roViews').hidden && !document.querySelector('[data-page="range"]').hidden));
  await go(p, () => { document.getElementById('acctBtn').click(); }); await p.click('#logoutBtn'); check('logged out: nothing of it stays', await until(() => go(p, () => __nbo.roam.RO.rows.size === 0 && __nbo.roam.RO.k.length === 0 && __nbo.roam.RC.l.length === 0 && !__nbo.roam.RO.npc))); await c.ctx.close();

  console.log('Without the role, and on a phone');
  S.role = false; c = await login(b, url); p = c.page; await p.click('[data-tool="roam"] .tb'); await until(() => go(p, () => __nbo.roam.RO.may === false)); await until(() => go(p, () => __nbo.roam.RO.k.length > 0)); await sleep(200);
  check('not a Hunter, FC or Admin: no list of capital pilots, no names; kills by capitals of the last hour are still marked', !/Capitals/.test(await txt(p, '#roV')) && !/Vexa/.test(await txt(p, '#wrap')) && await go(p, (n) => __nbo.roam.RO.marks.has(__nbo.idx(n)), CAP)); await c.ctx.close(); S.role = true;
  c = await login(b, url, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); p = c.page; await p.click('[data-tool="roam"] .tb'); await until(() => go(p, () => __nbo.roam.RO.npc && __nbo.roam.RO.cAt)); await shot(p, 'phone');
  check('phone: nothing runs off the side; the panel is below the map', await go(p, () => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#roViews button,#tools .tool,#roBody *')].every((e) => { const r = e.getBoundingClientRect(); return !r.width || !e.checkVisibility() || (r.left >= -1 && r.right <= innerWidth + 1); }))); await p.click('#roViews button:has-text("Live")'); await shot(p, 'phone-live'); check('...Live takes the place of the panel', await p.isVisible('#roSide') && !(await p.isVisible('#rangePanel'))); await c.ctx.close();
  await b.close(); srv.close(); summary();
})().catch((e) => { console.error(e); process.exit(1); });
