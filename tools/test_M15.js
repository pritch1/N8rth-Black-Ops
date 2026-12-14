/* M15 test: routing extras. Ansiblex hops in the jump and safe routes (and not for carriers), stargate route planner with warnings,
   ship class from the ship you fly, fleet from EVE, Ansiblex import, one permissions list. EVE and ESI are mocked; nothing here is a live check. */
const { chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const UNI = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'universe.json'), 'utf8'));
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
const ID = Object.fromEntries(UNI.systems.map((s) => [s[1], s[0]]));
const SHOTS = path.join(ROOT, 'dist', 'shots15'); fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name), type: 'jpeg', quality: 80 });
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (scp) => b64({ alg: 'RS256' }) + '.' + b64({ scp, sub: 'CHARACTER:EVE:90000001', name: 'Test Pilot', aud: [CFG.clientId], iss: 'https://login.eveonline.com', exp: Math.floor(Date.now() / 1000) + 1200 }) + '.sig';
const until = async (fn, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(50); } return false; };

(async () => {
  const { srv, url } = await serve();
  const browser = await chromium.launch();
  let c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK] }), page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(300);

  console.log('Ansiblex as free hops in the jump route');
  await page.evaluate(() => { __nbo.applyRange(__nbo.idx('Kuharah'), 0, 5); __nbo.target.set(__nbo.idx('MC6O-F')); });
  const base = await page.evaluate(() => { const r = __nbo.target.res(); return { st: r.status, path: r.path.map(__nbo.name), n: r.legs.length }; });
  check('without bridges: a multi-jump Black Ops route', base.st === 'multi' && base.n >= 3, JSON.stringify(base));
  const A = base.path[0], B = base.path[base.path.length - 2];
  await page.evaluate((t) => __nbo.gates.setAnsi(t), A + ' » ' + B);
  const withA = await page.evaluate(() => { const r = __nbo.target.res(); return { path: r.path.map(__nbo.name), ans: r.ans, hops: r.hops, legs: r.legs }; });
  check('an Ansiblex from the origin to the last landing shortens the route to 1 hop + 1 jump', withA.path.length === 3 && withA.ans[0] === true && withA.ans[1] === false && withA.hops === 1, JSON.stringify(withA));
  const fuel = await page.evaluate(() => { const r = __nbo.target.res(); return [__nbo.fuel.units(r.legs[1])]; });
  await page.click('#subtabs [data-sub="route"]');
  const tgText = await page.textContent('#tgtOut');
  check('Route says "1 jump + 1 Ansiblex hop" and the hop burns no fuel', /1 jump \+ 1 Ansiblex hop/.test(tgText) && /Ansiblex \(no fuel\)/.test(tgText) && tgText.includes(fuel[0].toLocaleString('en-GB')), tgText.slice(0, 200));
  const pl = await page.evaluate(() => { __nbo.plan.set('fastest'); const r = __nbo.plan.res(); return { st: r.status, hops: r.hops, legs: r.legs.length, fj: r.fastJumps, t: r.timing && r.timing.hops.map((h) => !!h.ansi) }; });
  check('safe route (Fastest) also takes the hop; fastest counts only jump-drive jumps', pl.st === 'ok' && pl.hops === 1 && pl.fj === 1 && pl.t[0] === true, JSON.stringify(pl));
  const tm = await page.evaluate(() => __nbo.plan.timing([3, 6], 0.75, 0, 0, null, 'fast', [true, false]));
  check('timing: an Ansiblex hop adds no fatigue and no wait, only 1 minute', tm.hops[0].wait === 0 && tm.hops[0].blue === 0 && tm.hops[1].at === 1 && Math.abs(tm.hops[1].blue - 25) < 0.01, JSON.stringify(tm.hops));
  await page.evaluate(() => __nbo.plan.set('balanced'));
  await shot(page, 'route-ansiblex.jpg');
  await page.evaluate(() => { __nbo.applyRange(__nbo.idx('Kuharah'), 1, 5); __nbo.target.set(__nbo.idx('MC6O-F')); });
  const car = await page.evaluate(() => { const r = __nbo.target.res(); return { hops: r.hops, ok: __nbo.gates.ansiOk() }; });
  const carText = await page.textContent('#tgtOut');
  check('a Carrier does not use Ansiblex (Sept 2026 rule) and the panel says why', car.hops === 0 && !car.ok && /cannot use them since the September 2026 update/.test(carText), JSON.stringify(car));
  check('bridge names from EVE split into two systems', JSON.stringify(await page.evaluate(() => __nbo.gates.nameSplit('1DQ1-A » T5ZI-S - Main Line'))) === '["1DQ1-A","T5ZI-S"]');

  console.log('Gate route planner');
  await page.evaluate(() => { __nbo.gates.setAnsi(''); __nbo.applyRange(__nbo.idx('Amamake'), 0, 5); __nbo.target.set(__nbo.idx('Tama')); });
  await page.click('#gtBox summary'); await sleep(100);
  const g0 = await page.evaluate(() => { const r = __nbo.gates.res(); const h = __nbo.target.gateHops(__nbo.idx('Amamake'))[__nbo.idx('Tama')]; return { st: r.status, jumps: r.jumps, h, path: r.path.map(__nbo.name) }; });
  check('gate route: Shortest jumps match a breadth-first count of the stargate map', g0.st === 'ok' && g0.jumps === g0.h, JSON.stringify(g0));
  const mid = g0.path[Math.floor(g0.path.length / 2)];
  await page.evaluate((m) => { const i = __nbo.idx(m); __nbo.intel.IN.flags.set(i, [{ type: 'camp', src: 'test', text: 'test camp' }]); __nbo.gates.compute(); __nbo.gates.render(); }, mid);
  const g1 = await page.evaluate((m) => { const r = __nbo.gates.res(); return { path: r.path.map(__nbo.name), jumps: r.jumps, short: r.shortJumps, has: r.path.map(__nbo.name).includes(m), flagged: r.flagged }; }, mid);
  check('Safer goes around a gate camp when it can (or says it cannot)', (!g1.has && g1.jumps >= g1.short) || (g1.has && g1.flagged >= 1), JSON.stringify(g1) + ' camp at ' + mid);
  await page.selectOption('#gtMode', 'short');
  const gtText = await page.textContent('#gtOut');
  check('Shortest lists every system with its warnings (camp shown on the camped system)', /gate camp \(test\)/.test(gtText) && /Shortest: \d+ gate jumps?/.test(gtText) && (await page.$$('#gtOut .pll li')).length === g0.jumps, gtText.slice(0, 160));
  check('the gate route is drawn on the map only while its box is open', await page.evaluate(() => __nbo.gates.GT.open));
  await shot(page, 'gate-route.jpg');
  const tgtB = g0.path[g0.path.length - 2];
  await page.evaluate((t) => __nbo.gates.setAnsi(t), 'Amamake » ' + tgtB);
  const g2 = await page.evaluate(() => { const r = __nbo.gates.res(); return { jumps: r.jumps, hops: r.hops }; });
  check('gate route uses an Ansiblex as one hop', g2.hops === 1 && g2.jumps === 1, JSON.stringify(g2));
  await page.uncheck('#gtAnsi');
  check('"Use Ansiblex bridges" off: plain stargates again', await page.evaluate(() => __nbo.gates.res().hops === 0));
  await page.check('#gtAnsi');
  await page.evaluate(() => { __nbo.applyRange(__nbo.idx('Amamake'), 1, 5); __nbo.target.set(__nbo.idx('Jita')); });
  await page.selectOption('#gtHull', 'class');
  const g3 = await page.evaluate(() => __nbo.gates.res().status);
  check('a Carrier gets no gate route into high-sec', g3 === 'highTarget' && /cannot enter high-sec/.test(await page.textContent('#gtOut')), g3);
  await page.selectOption('#gtHull', 'sub');
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(300);
  const kept = await page.evaluate(() => ({ m: __nbo.gates.GT.mode, h: __nbo.gates.GT.hull, a: __nbo.gates.GT.ansi, br: __nbo.pulse.ansi().length }));
  check('gate route choices and the bridges survive reload', kept.m === 'short' && kept.h === 'sub' && kept.a === true && kept.br === 1, JSON.stringify(kept));
  check('no page errors, no unexpected requests', !realErrors(c.log).length && !c.log.external.length, realErrors(c.log).concat(c.log.external).join(' | '));
  await c.ctx.close();

  console.log('Permissions list, ship class, fleet and Ansiblex import (EVE mocked)');
  const S = { authUrls: [], scopes: ['esi-location.read_location.v1'], ship: 23757, fleet: 200, members: 200, shipCalls: 0, structs: 0 };
  const MEMBERS = [[22428, ID.Amamake], [22428, ID.Amamake], [11176, ID.Amamake], [23757, ID.Tama], [99999999, ID.Tama]].map(([t, s], k) => ({ character_id: 100 + k, ship_type_id: t, solar_system_id: s, role: 'squad_member' }));
  const handle = async (route, rq) => {
    const u = rq.url(), f = (b, st = 200) => route.fulfill({ status: st, headers: J, body: JSON.stringify(b) });
    if (/oauth\/authorize/.test(u)) { S.authUrls.push(u); await route.fulfill({ status: 200, headers: { 'content-type': 'text/html' }, body: 'EVE' }); return true; }
    if (/oauth\/token/.test(u)) { await f({ access_token: jwt(S.scopes), refresh_token: 'r', expires_in: 1199 }); return true; }
    if (/characters\/90000001\/location/.test(u)) { await f({ solar_system_id: ID.Amamake }); return true; }
    if (/characters\/90000001\/ship/.test(u)) { S.shipCalls++; await f({ ship_type_id: S.ship, ship_name: 'x' }); return true; }
    if (/characters\/90000001\/fleet\?/.test(u)) { if (S.fleet === 200) await f({ fleet_id: 4242, role: 'fleet_commander', squad_id: 1, wing_id: 1 }); else await f({ error: 'not in fleet' }, S.fleet); return true; }
    if (/fleets\/4242\/members/.test(u)) { if (S.members === 200) await f(MEMBERS); else await f({ error: 'not boss' }, S.members); return true; }
    if (/characters\/90000001\/search/.test(u)) { await f({ structure: [1, 2, 3, 4] }); return true; }
    if (/characters\/90000001\?/.test(u)) { await f({ alliance_id: 99001, corporation_id: 1001, name: 'Test Pilot' }); return true; }
    if (/corporations\/1001\?/.test(u)) { await f({ alliance_id: 99001, name: 'Our Corp' }); return true; }
    if (/corporations\/2002\?/.test(u)) { await f({ alliance_id: 99002, name: 'Their Corp' }); return true; }
    if (/universe\/structures\/1\b/.test(u)) { S.structs++; await f({ name: 'Amamake » Tama - Line', solar_system_id: ID.Amamake, type_id: 35841, owner_id: 1001 }); return true; }
    if (/universe\/structures\/4\b/.test(u)) { S.structs++; await f({ name: '1DQ1-A » T5ZI-S - Not ours', solar_system_id: ID['1DQ1-A'], type_id: 35841, owner_id: 2002 }); return true; }
    if (/universe\/structures\/2\b/.test(u)) { S.structs++; await f({ error: 'forbidden' }, 403); return true; }
    if (/universe\/structures\/3\b/.test(u)) { S.structs++; await f({ name: 'Amamake - Keepstar', solar_system_id: ID.Amamake, type_id: 35834 }); return true; }
    if (/images\.evetech\.net\/characters/.test(u)) { await route.fulfill({ status: 200, headers: { 'content-type': 'image/png' }, body: fs.readFileSync(path.join(__dirname, 'mock_logo.png')) }); return true; }
    return false;
  };
  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }); page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await page.click('#acctBtn');
  const boxes = await page.$$eval('#perms input[type=checkbox]', (l) => l.map((x) => x.id || 'loc:' + x.checked + x.disabled));
  check('one permissions list: location (always) + fatigue, killmails, ship type, waypoints, fleet, structures', JSON.stringify(boxes) === JSON.stringify(['loc:truetrue', 'fatChk', 'kmChk', 'shipChk', 'wpChk', 'fleetChk', 'structChk']), JSON.stringify(boxes));
  check('each line says what it is for, and the EVE app note is there', /blue timer/.test(await page.textContent('#fleetRow, #fatRow')) && /fleet boss only/.test(await page.textContent('#fleetRow')) && /ticked on the EVE app first/.test(await page.textContent('#perms')));
  await page.click('#loginBtn'); await until(() => S.authUrls.length > 0);
  let sc = new URL(S.authUrls[0]).searchParams.get('scope');
  check('nothing ticked: only location is asked', sc === 'esi-location.read_location.v1', sc);
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await page.click('#acctBtn'); await page.check('#shipChk'); await page.check('#fleetChk'); await page.check('#structChk'); await page.click('#loginBtn'); await until(() => S.authUrls.length > 1);
  sc = new URL(S.authUrls[1]).searchParams.get('scope');
  check('ticked ship, fleet and structures: exactly those scopes are asked', sc === 'esi-location.read_location.v1 esi-location.read_ship_type.v1 esi-fleets.read_fleet.v1 esi-search.search_structures.v1 esi-universe.read_structures.v1', sc);
  await c.ctx.close();

  S.scopes = ['esi-location.read_location.v1', 'esi-location.read_ship_type.v1', 'esi-fleets.read_fleet.v1', 'esi-search.search_structures.v1', 'esi-universe.read_structures.v1'];
  const ACT_MOCKS = [{ match: /universe\/system_(jumps|kills)/, headers: J, body: [] }, { match: /workers\.dev\/api\/v1\/history/, headers: J, body: { hours: [] } }, { match: /sovereignty\/map/, headers: J, body: [] }];
  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK, ...ACT_MOCKS], handle }); page = c.page;
  await c.ctx.addInitScript((cid) => { localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'r', id: 90000001, name: 'Test Pilot', cid })); for (const k of ['nbo.ship', 'nbo.fleetperm', 'nbo.struct']) localStorage.setItem(k, '1'); }, CFG.clientId);
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo && __nbo.me().sys === 'Amamake');
  await until(() => page.evaluate(() => __nbo.RG.ship === 1), 8000);
  check('ship class follows the ship you fly (Archon → Carrier, from the Black Ops default)', await page.evaluate(() => __nbo.RG.ship === 1 && document.getElementById('shipSel').value === '1') && S.shipCalls >= 1, String(S.shipCalls));
  S.ship = 22428; await page.evaluate(() => __nbo.gates.shipRead());
  await until(() => page.evaluate(() => __nbo.RG.ship === 0), 4000);
  check('...and changes when you change ship (Redeemer → Black Ops)', await page.evaluate(() => __nbo.RG.ship === 0 && document.getElementById('shipSel').value === '0'));
  check('the Range tab says which ship you fly', /You fly a Redeemer \(Black Ops\)\. The class follows it\./.test(await page.textContent('#shipNow')));
  await page.selectOption('#shipSel', '2');
  check('choosing a class yourself turns "Follow the ship I fly" off', !(await page.isChecked('#shipFollowChk')) && await page.evaluate(() => __nbo.RG.ship === 2 && localStorage.getItem('nbo.followship') === '0'));
  const lan = await page.evaluate(() => [__nbo.gates.shipClass(11176).idx, __nbo.gates.shipClass(23757).idx]);
  check('an Interceptor has no jump class; an Archon is a Carrier', lan[0] === -1 && lan[1] === 1, JSON.stringify(lan));
  await page.click('#acctBtn');
  check('the permissions list marks what this login has', /✓ in use/.test(await page.textContent('#shipRow')) && /✓ in use/.test(await page.textContent('#fleetRow')) && !/✓/.test(await page.textContent('#fatRow')) && /location, ship type, fleet, structures/.test(await page.textContent('#permUse')), await page.textContent('#permUse'));
  await page.click('#acctBtn');

  await page.click('#subtabs [data-sub="fleet"]'); await page.click('#flEsi');
  await until(() => page.evaluate(() => /Read 5 pilots/.test(document.getElementById('flEsiMsg').textContent)));
  const fl = await page.evaluate(() => ({ rows: __nbo.fleet.FL.rows.map((r) => r.s[1] + ':' + r.n), ign: __nbo.fleet.FL.ignored, msg: document.getElementById('flEsiMsg').textContent, txt: document.getElementById('dscan').value }));
  check('fleet from EVE fills the Fleet tab (ship counts, unknown types set aside)', JSON.stringify(fl.rows) === JSON.stringify(['Redeemer:2', 'Archon:1', 'Crow:1']) && fl.ign === 1 && /3 in Amamake, 2 in Tama/.test(fl.msg) && /2 x Redeemer/.test(fl.txt), JSON.stringify(fl));
  await shot(page, 'fleet-esi.jpg');
  S.members = 403; await page.click('#flEsi');
  await until(() => page.evaluate(() => /fleet boss/.test(document.getElementById('flEsiMsg').textContent)));
  check('not the boss: says EVE gives the list to the fleet boss only', /only to the fleet boss/.test(await page.textContent('#flEsiMsg')));
  S.fleet = 404; await page.click('#flEsi');
  await until(() => page.evaluate(() => /not in a fleet/.test(document.getElementById('flEsiMsg').textContent)));
  check('not in a fleet: says so', /not in a fleet/.test(await page.textContent('#flEsiMsg')));

  await page.click('#tabs [data-tab="pulse"]'); await sleep(200);
  await page.evaluate(() => { document.getElementById('puAnsi').closest('details').open = true; });
  await page.evaluate(() => __nbo.gates.setAnsi('1DQ1-A » T5ZI-S')); /* an earlier import of another alliance's bridge */
  await page.click('#puAnsiImp');
  await until(() => page.evaluate(() => /Found/.test(document.getElementById('puAnsiMsg').textContent)));
  const imp = await page.evaluate(() => ({ msg: document.getElementById('puAnsiMsg').textContent, n: __nbo.pulse.ansi().length, txt: document.getElementById('puAnsi').value }));
  check('Ansiblex import: ours added, another alliance\'s skipped and removed from the list, a Keepstar skipped, a refused one counted', imp.n === 1 && /Amamake » Tama/.test(imp.txt) && !/1DQ1-A/.test(imp.txt) && /Found 1 Ansiblex bridge of your alliance \(1 new/.test(imp.msg) && /1 of other alliances skipped \(1 removed from the list\)/.test(imp.msg) && /1 structure could not be read/.test(imp.msg) && S.structs === 4, JSON.stringify(imp));
  await page.click('#puAnsiImp');
  await until(() => page.evaluate(() => /0 new/.test(document.getElementById('puAnsiMsg').textContent)));
  check('importing again adds nothing twice', (await page.evaluate(() => __nbo.pulse.ansi().length)) === 1);
  check('no page errors, no unexpected requests (logged in)', !realErrors(c.log).length && !c.log.external.length, realErrors(c.log).concat(c.log.external).join(' | '));
  await c.ctx.close();

  console.log('Phone');
  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], viewport: { width: 390, height: 844 }, mobile: true, touch: true }); page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(300);
  await page.evaluate(() => { __nbo.applyRange(__nbo.idx('Amamake'), 0, 5); __nbo.target.set(__nbo.idx('Tama')); });
  await page.click('#rpHead').catch(() => {}); await page.click('#subtabs [data-sub="route"]'); await page.click('#gtBox summary'); await sleep(200);
  check('phone: route tab with the gate route has no sideways scroll', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && document.getElementById('rpBody').scrollWidth <= document.getElementById('rpBody').clientWidth + 1));
  await shot(page, 'phone-gates.jpg');
  await page.click('#acctBtn'); await sleep(100);
  check('phone: the login box with the permissions list fits on screen (scrolls inside)', await page.evaluate(() => { const r = document.getElementById('acct').getBoundingClientRect(); return r.bottom <= window.innerHeight + 1 && r.right <= window.innerWidth + 1; }));
  await shot(page, 'phone-perms.jpg');
  check('no page errors (phone)', realErrors(c.log).length === 0, realErrors(c.log).join(' | '));
  await c.ctx.close();
  await browser.close(); srv.close();
  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
