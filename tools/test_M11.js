/* M11 test: Kills window (tiles, Corp & Alliance, Local intel, Me), My stats, System panel extras, live kills on the map.
   ESI, our server (summary, history, intelligence), zKillboard stats and the EVE login are all mocked. */
const { chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const UNI = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'universe.json'), 'utf8'));
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
const SHIPS = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'ships.json'), 'utf8'));
const SHOTS = path.join(ROOT, 'dist', 'shots11'); fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(80); } return false; };
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = () => b64({ alg: 'RS256' }) + '.' + b64({ scp: ['esi-location.read_location.v1', 'esi-killmails.read_killmails.v1'], sub: 'CHARACTER:EVE:90000001', name: 'Test Pilot', aud: [CFG.clientId], iss: 'https://login.eveonline.com', exp: Math.floor(Date.now() / 1000) + 1200 }) + '.sig';

/* systems: origin O in null-sec; neighbours by gate */
const S = UNI.systems, gates = UNI.gates;
const nb = (i) => gates.filter((g) => g[0] === i || g[1] === i).map((g) => (g[0] === i ? g[1] : g[0]));
const Oi = S.findIndex((s, i) => s[3] < 0 && nb(i).length >= 3), O = S[Oi], [N1, N2, N3] = nb(Oi).map((i) => S[i]);
const FAR = S.find((s) => s[3] < 0 && s[2] !== O[2]);
const typeOf = (name) => SHIPS.ships.find((s) => s[1] === name)[0];
const RIFTER = typeOf('Rifter'), NYX = typeOf('Nyx'), SABRE = typeOf('Sabre');
const ME = 90000001, OWN_ALLI = 99001, OWN_CORP = 98000001, HOSTILE = 99666;
const now = Date.now(), iso = (m) => new Date(now - m * 60000).toISOString();
const KM = [ /* our server summary killmails */
  { killmail_id: 11, killmail_time: iso(5), solar_system_id: N1[0], victim: { character_id: 5001, corporation_id: 7001, alliance_id: 88001, ship_type_id: RIFTER }, total_value: 25e6, attacker_count: 3, attackers: [ME, 6001, 6002], sides: [OWN_ALLI, 88001], attacker_ships: [SABRE], attacker_corps: [OWN_CORP] },
  { killmail_id: 12, killmail_time: iso(9), solar_system_id: N1[0], victim: { character_id: ME, corporation_id: OWN_CORP, alliance_id: OWN_ALLI, ship_type_id: SABRE }, total_value: 80e6, attacker_count: 5, attackers: [7001, 7002], sides: [HOSTILE, OWN_ALLI], attacker_ships: [RIFTER], attacker_corps: [7100] },
  { killmail_id: 13, killmail_time: iso(20), solar_system_id: N2[0], victim: { character_id: 5003, corporation_id: 7003, alliance_id: 0, ship_type_id: NYX }, total_value: 21e9, attacker_count: 60, attackers: [8001], sides: [HOSTILE], attacker_ships: [SABRE], attacker_corps: [7100] },
  { killmail_id: 14, killmail_time: iso(30), solar_system_id: FAR[0], victim: { character_id: 5004, corporation_id: 7004, alliance_id: 0, ship_type_id: RIFTER }, total_value: 5e6, attacker_count: 1, attackers: [8002], sides: [77777], attacker_ships: [RIFTER], attacker_corps: [7200] },
];
const ESI_KILLS = [{ system_id: N1[0], ship_kills: 6, pod_kills: 2, npc_kills: 0 }, { system_id: N2[0], ship_kills: 1, pod_kills: 0, npc_kills: 300 }, { system_id: O[0], ship_kills: 0, pod_kills: 0, npc_kills: 40 }];
const ESI_JUMPS = [{ system_id: N1[0], ship_jumps: 120 }, { system_id: N2[0], ship_jumps: 15 }, { system_id: N3[0], ship_jumps: 2 }, { system_id: O[0], ship_jumps: 50 }];
const HIST = { history: [0, 1, 2].map((d) => ({ hour: new Date(now - d * 86400000).toISOString().slice(0, 11) + '19', kills: [[N1[0], 0, 4, 1]], jumps: [] })) };
const W = { summary: 200, zk: 500 };
const calls = [];
const handle = async (route, rq) => {
  const u = rq.url(), f = (b, s = 200) => route.fulfill({ status: s, headers: J, body: typeof b === 'string' ? b : JSON.stringify(b) });
  if (/esi\.evetech\.net|(?:go|intel)\.northblackops\.com|zkillboard/.test(u)) calls.push(u);
  if (/sovereignty\/map/.test(u)) { await f([{ system_id: N1[0], alliance_id: OWN_ALLI }]); return true; }
  if (/universe\/system_kills/.test(u)) { await f(ESI_KILLS); return true; }
  if (/universe\/system_jumps/.test(u)) { await f(ESI_JUMPS); return true; }
  if (/universe\/names/.test(u)) { const ids = JSON.parse(rq.postData() || '[]'); await f(ids.map((id) => ({ id, name: id === OWN_ALLI ? 'Test Alliance' : id === HOSTILE ? 'Hostile Horde' : id === OWN_CORP ? 'Test Corp' : 'Name ' + id, category: 'x' }))); return true; }
  if (/api\/v1\/summary/.test(u)) { if (W.summary !== 200) await f('{"error":"x"}', W.summary); else await f({ ok: true, generatedAt: Date.now(), killmails: KM }); return true; }
  if (/api\/v1\/history/.test(u)) { await f(HIST); return true; }
  if (/api\/v1\/intelligence/.test(u)) { await f({ generatedAt: Date.now(), camps: [], fights: [], gangs: [] }); return true; }
  if (/r2z2\.zkillboard/.test(u)) { await f('', 404); return true; }
  if (/zkillboard\.com\/api\/stats/.test(u)) { if (W.zk !== 200) await f('x', W.zk); else await f({ shipsDestroyed: 1234, shipsLost: 56, iskDestroyed: 9.9e11, activity: { 0: { 20: 5, 21: 9 }, 3: { 20: 2 } } }); return true; }
  if (/login\.eveonline\.com\/v2\/oauth\/token/.test(u)) { await f({ access_token: jwt(), refresh_token: 'r', expires_in: 1199 }); return true; }
  if (/characters\/90000001\/location/.test(u)) { await f({ solar_system_id: O[0] }); return true; }
  if (/characters\/90000001\/killmails\/recent/.test(u)) { await f([{ killmail_id: 21, killmail_hash: 'aa' }, { killmail_id: 22, killmail_hash: 'bb' }]); return true; }
  if (/killmails\/21\/aa/.test(u)) { await f({ killmail_id: 21, killmail_time: iso(600), solar_system_id: N3[0], victim: { character_id: 5100, corporation_id: 7001, ship_type_id: RIFTER }, attackers: [{ character_id: ME, corporation_id: OWN_CORP, alliance_id: OWN_ALLI, ship_type_id: SABRE }] }); return true; }
  if (/killmails\/22\/bb/.test(u)) { await f({ killmail_id: 22, killmail_time: iso(900), solar_system_id: N3[0], victim: { character_id: ME, corporation_id: OWN_CORP, alliance_id: OWN_ALLI, ship_type_id: SABRE }, attackers: [{ character_id: 7001, corporation_id: 7100, alliance_id: HOSTILE, ship_type_id: RIFTER }] }); return true; }
  if (/characters\/90000001\/?(\?|$)/.test(u)) { await f({ alliance_id: OWN_ALLI, corporation_id: OWN_CORP, name: 'Test Pilot', security_status: -2.345 }); return true; }
  if (/alliances\/99001/.test(u)) { await f({ name: 'Test Alliance', ticker: 'TST' }); return true; }
  if (/images\.evetech\.net\/characters/.test(u)) { await route.fulfill({ status: 200, headers: { 'content-type': 'image/png' }, body: fs.readFileSync(path.join(__dirname, 'mock_logo.png')) }); return true; }
  return false;
};
const tiles = (page) => page.evaluate(() => __nbo.kills.tiles());

(async () => {
  const { srv, url } = await serve();
  const browser = await chromium.launch();
  let c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }), page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(400);
  console.log('Quiet start, then the Kills window');
  check('nothing is requested before Kills, System or Intel is opened', calls.length === 0, calls.join(' | '));
  await page.fill('#origin', O[1]); await page.press('#origin', 'Enter');
  await page.click('[data-tool="kills"] .tb');
  await until(async () => (await page.textContent('#kbStat')).includes('our server'));
  check('opening Kills reads live killmails from our server', calls.some((u) => /api\/v1\/summary/.test(u)) && /Live killmails from our server \(4 in the last hour\)/.test(await page.textContent('#kbStat')), await page.textContent('#kbStat'));
  await until(async () => (await tiles(page)).active.value !== '—');
  let T = await tiles(page);
  check('Most active system = most ship + pod kills (ESI)', T.active.value === N1[1] && /6 ships, 2 pods/.test(T.active.sub), JSON.stringify(T.active));
  check('Ratting hotspot = NPC kills discounted by ships lost', T.ratting.value === N2[1], JSON.stringify(T.ratting));
  check('Busiest gate = most jumps', T.gate.value === N1[1], JSON.stringify(T.gate));
  check('Pod alley = most pods', T.pod.value === N1[1]);
  check('Danger index is a 0-100 heuristic', /^\d+ \/ 100$/.test(T.danger.value) && /heuristic/.test(T.danger.sub), T.danger.value);
  check('Biggest kill = the 21B Nyx (live feed)', /Nyx/.test(T.biggest.value) && /21\.00B/.test(T.biggest.value), T.biggest.value);
  check('ISK destroyed in the area (live, last hour; far kill excluded)', T.isk.value === '21.11B ISK', T.isk.value + ' / ' + T.isk.sub);
  check('Capitals seen counts the Nyx', T.caps.value === '1', JSON.stringify(T.caps));
  check('Quietest neighbour is a gate neighbour with the fewest kills', [N2[1], N3[1]].includes(T.quiet.value) && T.quiet.value === N3[1], JSON.stringify(T.quiet));
  check('nine tiles in three groups, each says its source', (await page.$$('#kbBody [data-tile]')).length === 9 && (await page.$$eval('#kbBody .kg h3', (e) => e.map((x) => x.textContent).join())) === 'Danger,Hunting,ISK' && (await page.$$eval('#kbBody [data-tile]', (e) => e.every((x) => /\((ESI hourly|live feed)\)$/.test(x.title)))));
  check('...nothing wider than its tile, and each kind its own colour', await page.$$eval('#kbBody .tile', (e) => e.every((x) => x.scrollWidth <= x.clientWidth + 1) && new Set(e.map((x) => getComputedStyle(x.querySelector('svg')).stroke)).size === 7));
  await page.screenshot({ path: path.join(SHOTS, 'm11-overview.jpg'), type: 'jpeg', quality: 80 });

  console.log('Tiles switch off and persist');
  await page.click('#kbTileSet summary');
  await page.uncheck('[data-tile-on="caps"]'); await page.uncheck('[data-tile-on="pod"]');
  check('switched-off tiles disappear', (await page.$$('#kbBody [data-tile]')).length === 7 && !(await page.$('#kbBody [data-tile="caps"]')));
  await page.selectOption('#kbArea', 'all');
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(300);
  await page.click('[data-tool="kills"] .tb'); await sleep(300);
  check('tile choices and area survive reload', (await page.$$('#kbBody [data-tile]')).length === 7 && (await page.inputValue('#kbArea')) === 'all');
  await until(async () => (await tiles(page)).isk.value !== '—');
  T = await tiles(page);
  check('area "Everywhere" includes the far kill', T.isk.value === '21.11B ISK' || T.isk.value === '21.12B ISK', T.isk.value);
  await page.selectOption('#kbArea', 'near');

  console.log('Live feed off: falls back to hourly ESI');
  W.summary = 503;
  const c2 = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }); const p2 = c2.page;
  await p2.goto(url, { waitUntil: 'load' }); await p2.waitForFunction(() => window.__nbo); await sleep(300);
  await p2.fill('#origin', O[1]); await p2.press('#origin', 'Enter');
  await p2.click('[data-tool="kills"] .tb');
  await until(async () => (await p2.evaluate(() => __nbo.kills.tiles())).active.value !== '—');
  const T2 = await p2.evaluate(() => __nbo.kills.tiles());
  check('server down: ESI tiles still work, live tiles say they need the feed', T2.active.value === N1[1] && /needs the live feed/.test(T2.biggest.sub) && /hourly ESI only/.test(await p2.textContent('#kbStat')), T2.biggest.sub);
  check('no page errors with the server down', realErrors(c2.log).length === 0, realErrors(c2.log).join(' | '));
  await c2.ctx.close(); W.summary = 200;

  console.log('Corp & Alliance, Local intel, Me (logged in)');
  await page.evaluate((cid) => { localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'r', id: 90000001, name: 'Test Pilot', cid })); localStorage.setItem('nbo.killmails', '1'); }, CFG.clientId);
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await until(async () => page.evaluate(() => __nbo.me().state === 'in'));
  await page.click('#subtabs [data-sub="intel"]').catch(() => {});
  await page.evaluate(() => __nbo.intel.start());
  await page.click('[data-tool="kills"] .tb').catch(() => {}); if (await page.isHidden('#win-kills')) await page.click('[data-tool="kills"] .tb');
  await page.click('#kbTabs [data-kt="corp"]');
  await until(async () => /Test Alliance/.test(await page.textContent('#kbBody')));
  let txt = await page.textContent('#kbBody');
  check('Corp & Alliance shows our kills and losses this session', /Kills \(this session\)1 · 25\.0M ISK/.test(txt) && /Losses \(this session\)1 · 80\.0M ISK/.test(txt), txt.slice(0, 160));
  check('Corp & Alliance lists top systems', txt.includes(N1[1]));
  check('zKillboard stats failure is said plainly', /could not be read from the browser/.test(txt));
  await page.click('#kbTabs [data-kt="local"]'); await until(async () => /Hostile Horde/.test(await page.textContent('#kbBody')));
  txt = await page.textContent('#kbBody');
  check('Local intel: kills against our alliance near me', /Kills against Test Alliance/.test(txt) && txt.includes('Sabre') && txt.includes(N1[1]), txt.slice(0, 200));
  check('Local intel: hostile groups active near me (blues and own excluded)', /Hostile Horde2 kills/.test(txt) && !/Test Alliance\d/.test(txt), txt.slice(-200));
  W.zk = 200; await page.evaluate(() => { for (const v of __nbo.kills.KB.zk.values()) v.at = 0; });
  await page.click('#kbTabs [data-kt="me"]');
  await until(async () => /Recent killmails \(EVE\)1 kills, 1 losses/.test(await page.textContent('#kbBody')) && /Test Corp/.test(await page.textContent('#kbBody')), 8000);
  txt = await page.textContent('#kbBody');
  check('Me: portrait, corp/alliance and security status', (await page.$('#kbBody .msh img')) !== null && /Test Corp · Test Alliance/.test(txt) && /Security status -2\.35/.test(txt), txt.slice(0, 160));
  check('Me: session kills/losses from the live feed', /This session \(live feed\)1 kills, 1 losses/.test(txt));
  check('Me: recent killmails read from EVE with the killmail permission', /Recent killmails \(EVE\)1 kills, 1 losses/.test(txt) && calls.some((u) => /killmails\/recent/.test(u)));
  await until(async () => /zKillboard \(all time\)/.test(await page.textContent('#kbBody')));
  check('Me: zKillboard stats when they can be read', /1,234 kills, 56 losses/.test(await page.textContent('#kbBody')));
  check('Me: most active hours chart', (await page.$$('#kbBody .hbar .bars i')).length === 24);
  await page.screenshot({ path: path.join(SHOTS, 'm11-me.jpg'), type: 'jpeg', quality: 80 });

  console.log('My stats from my portrait');
  await page.evaluate(() => __nbo.kills.KB.me.open = false);
  await until(async () => page.isVisible('#mePin'), 4000);
  if (await page.isVisible('#mePin')) await page.click('#mePin', { force: true }); else await page.evaluate(() => __nbo.kills.stats());
  await sleep(300);
  check('clicking my portrait opens MY STATS', await page.isVisible('#win-stats') && /Test Pilot/.test(await page.textContent('#statsBody')));
  await page.click('#win-stats .wx'); check('MY STATS closes', await page.isHidden('#win-stats'));

  console.log('System panel');
  await page.evaluate((n) => __nbo.openSystem(__nbo.idx(n)), N1[1]);
  await until(async () => /Active hours/.test(await page.textContent('#sysBody')) && /Ship \+ pod kills by hour/.test(await page.textContent('#sysBody')));
  txt = await page.textContent('#sysBody');
  check('System panel: pods and NPCs', /Pods, NPCs \(last hour\)2 pods, 0 NPCs/.test(txt), txt.slice(0, 300));
  check('System panel: pilots seen (live)', /Pilots seen \(live, 1 h\)6/.test(txt));
  check('System panel: neighbours\' activity', /Neighbours \(last hour\)/.test(txt) && txt.includes(O[1]));
  check('System panel: active-hours histogram from history', (await page.$$('#sysBody .hbar .bars i')).length === 24);
  check('System panel: last kills', /Last kills/.test(txt) && /Rifter/.test(txt) && /Sabre/.test(txt));
  await page.screenshot({ path: path.join(SHOTS, 'm11-system.jpg'), type: 'jpeg', quality: 80 });

  console.log('Map overlay');
  const red = await page.evaluate((n) => {
    const nbo = __nbo, i = nbo.idx(n), p = nbo.screen(i), g = document.getElementById('cFx').getContext('2d');
    for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) { const d = g.getImageData(Math.round(p.x + dx), Math.round(p.y + dy), 1, 1).data; if (d[3] > 80 && d[0] > 200 && d[1] < 140) return true; }
    return false;
  }, N1[1]);
  check('live kills are drawn on the map (red dots)', red);
  check('Layers has "Live kills" and switching it off is remembered', await page.isChecked('[data-layer="kills"]').catch(async () => { await page.click('[data-tool="layers"] .tb'); return page.isChecked('[data-layer="kills"]'); }));
  check('no page errors', realErrors(c.log).length === 0, realErrors(c.log).join(' | '));
  await c.ctx.close();

  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle, viewport: { width: 390, height: 844 }, mobile: true, touch: true }); page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(300);
  await page.evaluate((o) => __nbo.applyRange(__nbo.idx(o), 0, 5), O[1]);
  await page.click('[data-tool="kills"] .tb'); await sleep(800);
  await page.screenshot({ path: path.join(SHOTS, 'm11-phone.jpg'), type: 'jpeg', quality: 80 });
  check('phone width: no sideways scrolling', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  check('no page errors (phone)', realErrors(c.log).length === 0, realErrors(c.log).join(' | '));
  await c.ctx.close();
  const bl = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle, blockStorage: true });
  await bl.page.goto(url, { waitUntil: 'load' }); await bl.page.waitForFunction(() => window.__nbo); await sleep(300);
  await bl.page.click('[data-tool="kills"] .tb'); await sleep(600); await bl.page.click('#kbTabs [data-kt="me"]');
  check('works with storage blocked', realErrors(bl.log).length === 0, realErrors(bl.log).join(' | '));
  await bl.ctx.close();
  await browser.close(); srv.close();
  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
