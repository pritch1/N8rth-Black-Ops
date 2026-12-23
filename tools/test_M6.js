/* M6 test: UI shell (tabs, tools bar modes, layers, HUD, System panel, pins, right-click menu). ESI and EVE login are mocked. */
const { setView, chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const UNI = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'universe.json'), 'utf8'));
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
const ID = Object.fromEntries(UNI.systems.map((s) => [s[1], s[0]]));
const VERSION = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim();
const SHOTS = path.join(ROOT, 'dist', 'shots6'); fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name), type: 'jpeg', quality: 82 });
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
const act = (p, rows) => ({ match: new RegExp('esi\\.evetech\\.net/universe/' + p), headers: J, body: rows });
const ACT = [act('system_jumps', [{ system_id: ID.Amamake, ship_jumps: 41 }, { system_id: ID.Jita, ship_jumps: 999 }]),
  act('system_kills', [{ system_id: ID.Amamake, ship_kills: 7, pod_kills: 3, npc_kills: 12 }])];
const MOCKS = [LOGO_MOCK, PRICES_MOCK, ...ACT, { match: /workers\.dev\/api\/v1\/summary/, headers: J, body: { ok: true, killmails: [] } }, { match: /workers\.dev\/api\/v1\/history/, headers: J, body: { history: [] } }, { match: /sovereignty\/map/, headers: J, body: [] }, { match: /workers\.dev\/(api\/v1\/)?health/, headers: J, body: { ok: true, version: "0.16.0" } }]; /* M16: Settings checks the servers */ /* v0.15.1: PULSE reads the sov map to leave blue space out */ /* M11: opening the Kills window reads live killmails */
const TOOLS = ['me', 'view', 'layers', 'kills', 'system', 'links', 'pin', 'settings'];
const settle = async (page) => { for (let n = 0; n < 100; n++) { if (await page.evaluate(() => __nbo.settled())) break; await sleep(50); } await sleep(120); };
const goTo = async (page, name) => { await page.fill('#q', name); await page.press('#q', 'Enter'); await settle(page); };
const at = async (page, name) => { const p = await page.evaluate((n) => __nbo.screen(__nbo.idx(n)), name), b = await page.locator('#stage').boundingBox(); return { x: p.x + b.x, y: p.y + b.y }; };
const emptySpot = (page) => page.evaluate(() => { const s = document.getElementById('stage').getBoundingClientRect(); for (let y = s.bottom - 120; y > s.top + 100; y -= 23) for (let x = s.left + 380; x < s.right - 320; x += 37) { const e = document.elementFromPoint(x, y); if (!e || e.tagName !== 'CANVAS') continue; let near = false; for (let i = 0; i < __nbo.N; i++) { const p = __nbo.screen(i); if (Math.hypot(p.x + s.left - x, p.y + s.top - y) < 16) { near = true; break; } } if (!near) return { x, y }; } return null; });
const isOpen = (page, id) => page.isVisible('#win-' + id);
const tool = (page, id) => page.click('[data-tool="' + id + '"] .tb');
const badge = (page, id) => page.textContent('[data-tool="' + id + '"] .md');
async function setMode(page, id, mode) { for (let n = 0; n < 3 && (await badge(page, id)) !== mode; n++) await page.click('[data-tool="' + id + '"] .md'); }
const inkCount = (page) => page.evaluate(() => { const c = document.getElementById('cMain'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let k = 3; k < d.length; k += 4) if (d[k] > 20) n++; return n; });

(async () => {
  const { srv, url } = await serve();
  const browser = await chromium.launch();
  const boot = async (o = {}) => { const c = await open(browser, { mocks: MOCKS, ...o }); await c.page.goto(url, { waitUntil: 'load' }); await c.page.waitForFunction(() => window.__nbo); await sleep(200); return c; };
  let c = await boot(), page = c.page;

  console.log('Version and tabs');
  check('version ' + VERSION + ' in the header (the tab title is just the name since 0.17.18)', (await page.textContent('#verBtn')) === 'v' + VERSION && (await page.title()) === 'NØRTH-BLACK-OPS');
  await page.click('#verBtn'); check('...and at the top of Version history', RegExp('v' + VERSION.replace(/\./g, '\\.')).test(await page.textContent('#histList li:first-child'))); await page.click('#histX');
  check('disclaimer kept', /Unofficial fan tool\. Not affiliated with Fenris Creations \(formerly CCP Games\)\./.test(await page.textContent('#foot')));
  check('top tabs BLOPS | HUNTERS | PULSE and six sub-tabs (M17: Ops)', (await page.$$eval('#tabs button', (b) => b.map((x) => x.textContent).join('|'))) === 'BLOPS|HUNTERS|PULSE' && (await page.$$eval('#subtabs button', (b) => b.map((x) => x.textContent).join('|'))) === 'Range|Route|Fleet|Timers|Intel|Ops');
  check('starts on Range with the range controls', await page.isVisible('#origin') && !(await page.isVisible('#target')));
  await page.click('[data-sub="route"]'); check('Route holds target and staging', await page.isVisible('#target') && !(await page.isVisible('#origin')) && /No origin/.test(await page.textContent('#routeFrom')));
  await page.click('#routeEdit'); check('"Change in Range" goes back to Range', await page.isVisible('#origin'));
  await page.click('[data-sub="timers"]'); /* Fleet (M7), Timers (M8), Intel (M9) are built; opening Intel would start network intel, see test_M9 */
  for (const s of []) { await page.click('[data-sub="' + s + '"]'); check(s + ' is a labelled placeholder', /not built yet/.test(await page.textContent('[data-page="' + s + '"]')) && await page.isVisible('[data-page="' + s + '"]')); }
  await page.click('[data-tab="hunters"]'); check('HUNTERS (built in M12) is private before login, sub-tabs hidden', /HUNTERS is private/.test(await page.textContent('[data-page="hunters"]')) && !(await page.isVisible('#subtabs')));
  await page.click('[data-tab="pulse"]'); check('PULSE (built in M13) opens with its own page, sub-tabs hidden', await page.isVisible('#puArea') && !(await page.isVisible('#subtabs')));
  await page.click('[data-tab="blops"]'); check('BLOPS returns to the sub-tab you left', await page.isVisible('[data-page="timers"]'));
  await page.click('[data-sub="range"]');

  console.log('Tool modes (all 8 tools, all 3 modes)');
  check('eight tools in order', (await page.$$eval('#tools .tool', (t) => t.map((x) => x.dataset.tool).join())) === TOOLS.join());
  await goTo(page, 'Amamake');
  const empty = await emptySpot(page);
  const mapClick = async () => { await page.mouse.click(empty.x, empty.y); await sleep(80); };
  for (const id of TOOLS) {
    const bad = [];
    await setMode(page, id, 'TOGGLE');
    await tool(page, id); if (!(await isOpen(page, id))) bad.push('toggle did not open');
    await mapClick(); await page.keyboard.press('Escape'); if (!(await isOpen(page, id))) bad.push('toggle closed by map/Esc');
    await tool(page, id); if (await isOpen(page, id)) bad.push('toggle did not close on second click');
    await setMode(page, id, 'STAY');
    await tool(page, id); await tool(page, id); await mapClick(); await page.keyboard.press('Escape');
    if (!(await isOpen(page, id))) bad.push('stay closed early');
    await page.click('#win-' + id + ' .wx'); if (await isOpen(page, id)) bad.push('stay X failed');
    await setMode(page, id, 'ONCE');
    await tool(page, id); await mapClick(); if (await isOpen(page, id)) bad.push('once not closed by map click');
    await tool(page, id); await page.keyboard.press('Escape'); if (await isOpen(page, id)) bad.push('once not closed by Esc');
    check(id + ': TOGGLE, STAY and ONCE behave as described', !bad.length, bad.join(', '));
  }
  await setMode(page, 'layers', 'ONCE'); await tool(page, 'layers');
  await page.mouse.move(empty.x, empty.y); await page.mouse.down(); await page.mouse.move(empty.x + 60, empty.y, { steps: 5 }); await page.mouse.up();
  check('dragging the map is not a "map click": ONCE stays open', await isOpen(page, 'layers'));
  await page.click('#win-layers .wx');
  await setMode(page, 'me', 'STAY'); await setMode(page, 'view', 'ONCE'); await setMode(page, 'layers', 'TOGGLE'); await setMode(page, 'kills', 'STAY');
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  check('mode choices survive a reload', [await badge(page, 'me'), await badge(page, 'view'), await badge(page, 'layers'), await badge(page, 'kills')].join() === 'STAY,ONCE,TOGGLE,STAY');

  console.log('Layers');
  await page.evaluate(() => { const n = __nbo; n.applyRange(n.idx('Amamake'), 0, 5); }); await sleep(200);
  await tool(page, 'layers');
  let prev = await inkCount(page);
  for (const k of ['gates', 'glow', 'regions']) {
    await page.click('[data-layer="' + k + '"]'); await sleep(200);
    const now = await inkCount(page); check('switching off "' + k + '" removes it from the map', now < prev, prev + ' > ' + now); prev = now;
  }
  await page.click('#win-layers .wx');
  await goTo(page, 'Amamake'); await sleep(2800); prev = await inkCount(page);
  await tool(page, 'layers'); await page.click('[data-layer="labels"]'); await sleep(200);
  check('switching off "labels" removes system names', (await inkCount(page)) < prev);
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  const r0 = c.log.mocked.length; /* requests from here on belong to this page load */
  check('layer choices survive a reload', await page.evaluate(() => ['gates', 'labels', 'glow', 'regions'].every((k) => __nbo.shell.LY[k] === false && !document.querySelector('[data-layer="' + k + '"]').checked)));
  await tool(page, 'layers'); for (const k of ['gates', 'labels', 'glow', 'regions']) await page.click('[data-layer="' + k + '"]'); await page.click('#win-layers .wx');

  console.log('HUD and System panel (not logged in)');
  check('HUD with nothing selected says so', /No system/.test(await page.textContent('#hud')));
  check('no kills/jumps request before it is needed', !c.log.mocked.slice(r0).some((u) => /universe\/system_/.test(u)));
  await goTo(page, 'Amamake');
  check('HUD shows the selected system and security', /Selected/.test(await page.textContent('#hud')) && /Amamake/.test(await page.textContent('#hud')) && /0\.4/.test(await page.textContent('#hud')));
  await setMode(page, 'system', 'STAY');
  await page.click('#hud'); await sleep(400);
  let t = await page.textContent('#sysBody');
  check('clicking the HUD opens the System panel with name, region, security', await isOpen(page, 'system') && /Amamake/.test(t) && /Heimatar/.test(t) && /Low-sec/.test(t), t.slice(0, 80));
  check('...with last-hour jumps and kills from ESI (mocked)', /Jumps, last hour41/.test(t) && /Ship kills, last hour7/.test(t) && /Kills 7/.test(await page.textContent('#hud')) && /Jumps 41/.test(await page.textContent('#hud')));
  check('...requested once each', c.log.mocked.slice(r0).filter((u) => /system_jumps/.test(u)).length === 1 && c.log.mocked.slice(r0).filter((u) => /system_kills/.test(u)).length === 1);
  await goTo(page, 'Jita');
  check('a STAY System panel follows the system you select; unlisted numbers are 0', /Jita/.test(await page.textContent('#sysBody')) && /Ship kills, last hour0/.test(await page.textContent('#sysBody')));
  await page.click('#win-system .wx');

  console.log('Right-click menu and pins');
  await goTo(page, 'Amamake'); let p = await at(page, 'Amamake');
  const menu = async () => { p = await at(page, 'Amamake'); await page.mouse.click(p.x, p.y, { button: 'right' }); await sleep(100); };
  const item = async (label) => { await menu(); await page.click('#ctx button:text-is("' + label + '")'); await sleep(150); await settle(page); };
  await menu();
  check('menu: Inspect, Pin, Set origin, Set target, Mark…, Avoid, Add Keepstar/Fortizar/other, Centre', (await page.$$eval('#ctx button', (b) => b.map((x) => x.textContent).join())) === 'Inspect,Pin,Set origin,Set target,Mark…,Avoid,Add Keepstar,Add Fortizar,Add other citadel,Centre');
  await shot(page, 'NBO-M6-menu.jpg');
  await page.keyboard.press('Escape'); check('Esc closes the menu', !(await page.isVisible('#ctx')));
  await item('Inspect'); check('Inspect opens the System panel', await isOpen(page, 'system') && /Amamake/.test(await page.textContent('#sysBody')));
  await page.click('#win-system .wx');
  await item('Pin'); check('Pin: chip appears, toast says so', /Amamake/.test(await page.textContent('#pins')) && /Pinned Amamake/.test(await page.textContent('#msg')));
  const star = await page.evaluate(() => { const i = __nbo.idx('Amamake'), s = __nbo.screen(i), g = document.getElementById('cFx').getContext('2d'), r = Math.min(7, 1 + __nbo.M.scale * 0.05), d = g.getImageData(Math.round(s.x), Math.round(s.y - r - 9), 1, 1).data; return [...d]; });
  check('...and a gold star is drawn on the map', star[0] > 220 && star[1] > 180 && star[2] < 120, star.join());
  await tool(page, 'layers'); await page.click('[data-layer="pins"]'); await sleep(200);
  check('the "Pin stars" layer hides the star', await page.evaluate(() => { const i = __nbo.idx('Amamake'), s = __nbo.screen(i), r = Math.min(7, 1 + __nbo.M.scale * 0.05), d = document.getElementById('cFx').getContext('2d').getImageData(Math.round(s.x), Math.round(s.y - r - 9), 1, 1).data; return !(d[0] > 220 && d[1] > 180 && d[2] < 120 && d[3] > 100); }));
  await page.click('[data-layer="pins"]'); await page.click('#win-layers .wx');
  await menu(); check('menu now offers Unpin', /Unpin/.test(await page.textContent('#ctx'))); await page.keyboard.press('Escape');
  await item('Set origin'); check('Set origin', await page.evaluate(() => __nbo.RG.origin === __nbo.idx('Amamake')));
  await menu(); check('menu of the origin has no origin/target items', !/Set origin|Set target/.test(await page.textContent('#ctx'))); await page.keyboard.press('Escape');
  await page.evaluate(() => __nbo.applyRange(__nbo.idx('Y-2ANO'), 0, 5)); await goTo(page, 'Amamake');
  await item('Set target'); check('Set target sets it and switches to Route', await page.evaluate(() => __nbo.target.TG.t === __nbo.idx('Amamake')) && await page.isVisible('#tgtOut'));
  await goTo(page, 'Jita'); await page.click('#pins .pn'); await settle(page);
  p = await at(page, 'Amamake'); let b = await page.locator('#stage').boundingBox();
  check('clicking a chip centres on the pin', Math.abs(p.x - b.x - b.width / 2) < 4 && Math.abs(p.y - b.y - b.height / 2) < 4);
  await tool(page, 'pin'); check('Pin tool lists the count', /1 pinned/.test(await page.textContent('#pinBody'))); await goTo(page, 'Jita');
  await page.click('#pinBody button'); check('Pin tool pins the selected system', (await page.$$('#pins li')).length === 2);
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  check('pins survive a reload', (await page.evaluate(() => __nbo.shell.pins().join())) === 'Amamake,Jita');
  await page.click('#pins li:first-child .px'); check('X on a chip unpins', (await page.evaluate(() => __nbo.shell.pins().join())) === 'Jita');
  check('no page errors, no unexpected requests', !realErrors(c.log).length && !c.log.external.length, realErrors(c.log).concat(c.log.external).join(' | '));
  await c.ctx.close();

  console.log('Pictures');
  c = await boot(); page = c.page;
  await page.evaluate(() => __nbo.applyRange(__nbo.idx('Y-2ANO'), 0, 5));
  await page.click('[data-sub="route"]'); await page.fill('#target', 'Amamake'); await page.press('#target', 'Enter'); await settle(page); await sleep(400);
  await goTo(page, 'Amamake'); await page.evaluate(() => __nbo.target.fit()); await settle(page);
  await goTo(page, 'Amamake'); p = await at(page, 'Amamake'); await page.mouse.click(p.x, p.y, { button: 'right' }); await page.click('#ctx button:text-is("Pin")');
  await page.evaluate(() => __nbo.target.fit()); await settle(page);
  await setMode(page, 'system', 'STAY'); await tool(page, 'system'); await sleep(3500);
  await shot(page, 'NBO-M6-desktop-route.jpg');
  await page.click('#win-system .wx'); await page.click('[data-sub="range"]'); await tool(page, 'layers'); await tool(page, 'view'); await sleep(300);
  await shot(page, 'NBO-M6-desktop-tools.jpg');
  await page.setViewportSize({ width: 800, height: 700 }); await sleep(300);
  check('800 px wide: the tools bar does not cover the panel', await page.evaluate(() => document.querySelector('#tools .tool').getBoundingClientRect().left >= document.getElementById('rangePanel').getBoundingClientRect().right));
  await c.ctx.close();

  console.log('Logged in (mocked EVE), activity failure, storage blocked');
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const jwt = b64({ alg: 'RS256' }) + '.' + b64({ scp: ['esi-location.read_location.v1'], sub: 'CHARACTER:EVE:90000001', name: 'Test Pilot', aud: [CFG.clientId], iss: 'https://login.eveonline.com', exp: Math.floor(Date.now() / 1000) + 1200 }) + '.sig';
  c = await open(browser, { mocks: [...MOCKS, { match: /login\.eveonline\.com\/v2\/oauth\/token/, headers: J, body: { access_token: jwt, refresh_token: 'r', expires_in: 1199 } },
    { match: /characters\/90000001\/location/, headers: J, body: { solar_system_id: ID.Amamake } }, { match: /images\.evetech\.net\/characters/, headers: { 'content-type': 'image/png' }, body: fs.readFileSync(path.join(__dirname, 'mock_logo.png')) }] });
  await c.ctx.addInitScript((cid) => localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'r', id: 90000001, name: 'Test Pilot', cid })), CFG.clientId);
  page = c.page; await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo && __nbo.me().sys === 'Amamake'); await sleep(900);
  t = await page.textContent('#hud');
  check('logged in: HUD shows where you are with kills and jumps', /You are in/.test(t) && /Amamake/.test(t) && /Kills 7/.test(t) && /Jumps 41/.test(t), t);
  await goTo(page, 'Jita'); check('...and keeps showing you, not the clicked system', /You are in\s*Amamake/.test(await page.textContent('#hud')));
  await tool(page, 'me'); await settle(page);
  p = await at(page, 'Amamake'); b = await page.locator('#stage').boundingBox();
  check('Me tool centres on you and shows where you are', /Test Pilot: Amamake/.test(await page.textContent('#meTxt')) && Math.abs(p.y - b.y - b.height / 2) < 4 && await page.isChecked('#meFollow'));
  await page.click('#meFollow'); check('follow switch in Me and in Range stay in step', !(await page.isChecked('#followChk')));
  await shot(page, 'NBO-M6-logged-in.jpg');
  check('no page errors', !realErrors(c.log).length, realErrors(c.log).join(' | '));
  await c.ctx.close();

  c = await boot({ mocks: [LOGO_MOCK, PRICES_MOCK, { match: /universe\/system_/, status: 503, headers: J, body: '{}' }, { match: /sovereignty\/map/, headers: J, body: [] }] }); page = c.page;
  await goTo(page, 'Amamake'); await tool(page, 'system'); await sleep(500);
  check('if ESI fails the panel says so and nothing breaks', /could not be loaded/.test(await page.textContent('#sysBody')) && !realErrors(c.log).length, realErrors(c.log).join(' | '));
  await c.ctx.close();

  c = await boot({ blockStorage: true }); page = c.page;
  await setMode(page, 'layers', 'STAY'); await tool(page, 'layers'); await page.click('[data-layer="gates"]');
  await goTo(page, 'Amamake'); p = await at(page, 'Amamake'); await page.mouse.click(p.x, p.y, { button: 'right' }); await page.click('#ctx button:text-is("Pin")');
  await setView(page, '3d'); await settle(page);
  check('storage blocked: modes, layers, pins and 2D/3D all work', (await badge(page, 'layers')) === 'STAY' && (await page.evaluate(() => !__nbo.shell.LY.gates && __nbo.shell.pins()[0] === 'Amamake' && __nbo.M.mode === '3d')) && !realErrors(c.log).length, realErrors(c.log).join(' | '));
  await c.ctx.close();

  console.log('Phone 390x844');
  c = await boot({ viewport: { width: 390, height: 844 }, dpr: 2, touch: true, mobile: true }); page = c.page;
  const fits = (sel) => page.$$eval(sel, (els) => els.every((e) => { const r = e.getBoundingClientRect(); return r.left >= -0.5 && r.right <= 390.5 && r.top >= 0 && r.bottom <= 844; }));
  check('tools, tabs and HUD are on screen, no sideways scroll', await fits('#tools .tool, #tabs button, #hud') && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.evaluate(() => __nbo.applyRange(__nbo.idx('Y-2ANO'), 0, 5));
  await goTo(page, 'Amamake'); p = await at(page, 'Amamake');
  const cdp = await c.ctx.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] }); await sleep(800);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(200);
  check('long press opens the menu, and it stays on screen', await page.isVisible('#ctx') && await fits('#ctx'));
  await page.tap('#ctx button:text-is("Pin")'); await sleep(200);
  await page.tap('[data-tool="layers"] .tb'); await sleep(200);
  check('a tool window fits', await isOpen(page, 'layers') && await fits('#win-layers'));
  await sleep(3200); await shot(page, 'NBO-M6-phone.jpg');
  check('phone: no page errors', !realErrors(c.log).length, realErrors(c.log).join(' | '));
  await c.ctx.close();

  await browser.close(); srv.close();
  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
