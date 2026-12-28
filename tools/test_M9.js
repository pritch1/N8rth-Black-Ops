/* M9 test: Threat intel. ESI (sov, kills, jumps, ids, character), our intel server and zKillboard R2Z2 are all mocked. */
const { chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const UNI = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'universe.json'), 'utf8'));
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
const SHOTS = path.join(ROOT, 'dist', 'shots9'); fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(60); } return false; };
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = () => b64({ alg: 'RS256' }) + '.' + b64({ scp: ['esi-location.read_location.v1'], sub: 'CHARACTER:EVE:90000001', name: 'Test Pilot', aud: [CFG.clientId], iss: 'https://login.eveonline.com', exp: Math.floor(Date.now() / 1000) + 1200 }) + '.sig';

/* pick systems from the real data: an origin in null-sec, four null-sec systems in 8 ly range, one far away */
const S = UNI.systems, d3 = (a, b) => Math.hypot(a[4] - b[4], a[5] - b[5], a[6] - b[6]);
const nul = S.filter((s) => s[3] < 0);
let O, near;
for (const o of nul) { near = nul.filter((s) => s !== o && d3(o, s) <= 7.5).sort((a, b) => d3(o, a) - d3(o, b)); if (near.length >= 6) { O = o; break; } }
const [A, B, C, D, E, H] = near, FAR = nul.find((s) => d3(O, s) > 40);
const zoneNear = nul.find((s) => s !== FAR && d3(FAR, s) > 0.5 && d3(FAR, s) <= 3.5), zoneMid = nul.find((s) => d3(FAR, s) > 5 && d3(FAR, s) <= 7.5);
const KILLS = [{ system_id: A[0], ship_kills: 4, pod_kills: 1, npc_kills: 0 }, { system_id: B[0], ship_kills: 7, pod_kills: 0, npc_kills: 0 }, { system_id: C[0], ship_kills: 3, pod_kills: 0, npc_kills: 5 }];
const W = { status: 200, camps: [{ systemId: D[0], killmails: 5, attackers: 4, repeatedAttackers: 3 }], gen: () => Date.now() };
const R = { status: 200, seq: 500, kills: new Map() };
for (let n = 1; n <= 3; n++) R.kills.set(500 - 5 + n, { killmail_id: n, killmail_time: new Date(Date.now() - 120000).toISOString(), solar_system_id: H[0], attackers: [1, 2, 3, 4].map((c) => ({ character_id: c })) });
const calls = [];
const handle = async (route, rq) => {
  const u = rq.url(), f = (b, s = 200) => route.fulfill({ status: s, headers: J, body: typeof b === 'string' ? b : JSON.stringify(b) });
  if (/esi\.evetech\.net|(?:go|intel)\.northblackops\.com|r2z2\.zkillboard/.test(u)) calls.push(u);
  if (/sovereignty\/map/.test(u)) { await f([{ system_id: E[0], alliance_id: 99001 }, { system_id: FAR[0], alliance_id: 555 }]); return true; }
  if (/universe\/system_kills/.test(u)) { await f(KILLS); return true; }
  if (/universe\/system_jumps/.test(u)) { await f([{ system_id: A[0], ship_jumps: 30 }]); return true; }
  if (/universe\/ids/.test(u)) { const n = JSON.parse(rq.postData() || '[]')[0]; await f(n === 'Test Alliance' ? { alliances: [{ id: 99001, name: 'Test Alliance' }] } : {}); return true; }
  if (/api\/v1\/(summary|history)/.test(u)) { await f(/summary/.test(u) ? { ok: true, killmails: [] } : { history: [] }); return true; } /* M11: live kills on the map + System panel history */
  if (/api\/v1\/intelligence/.test(u)) { if (W.status !== 200) await f('{"error":"x"}', W.status); else await f({ generatedAt: W.gen(), camps: W.camps, fights: [], gangs: [] }); return true; }
  if (/r2z2\.zkillboard\.com\/ephemeral\/sequence\.json/.test(u)) { if (R.status !== 200) await f('x', R.status); else await f({ sequence: R.seq }); return true; }
  const m = /r2z2\.zkillboard\.com\/ephemeral\/(\d+)\.json/.exec(u);
  if (m) { if (R.status !== 200) await f('x', R.status); else if (R.kills.has(+m[1])) { const k = R.kills.get(+m[1]); await f(+m[1] % 2 ? { killmail: k, zkb: {} } : { killmail_id: k.killmail_id, hash: 'h', esi: k, zkb: {}, sequence_id: +m[1] }); } /* v0.16.4: both packet shapes */ else await f('', 404); return true; }
  if (/login\.eveonline\.com\/v2\/oauth\/token/.test(u)) { await f({ access_token: jwt(), refresh_token: 'r', expires_in: 1199 }); return true; }
  if (/characters\/90000001\/location/.test(u)) { await f({ solar_system_id: O[0] }); return true; }
  if (/characters\/90000001\/?(\?|$)/.test(u)) { await f({ alliance_id: 99001, corporation_id: 98000001, name: 'Test Pilot' }); return true; }
  if (/alliances\/99001/.test(u)) { await f({ name: 'Test Alliance', ticker: 'TST' }); return true; }
  if (/images\.evetech\.net\/characters/.test(u)) { await route.fulfill({ status: 200, headers: { 'content-type': 'image/png' }, body: fs.readFileSync(path.join(__dirname, 'mock_logo.png')) }); return true; }
  return false;
};
const flagsOf = (page) => page.evaluate(() => Object.fromEntries(__nbo.intel.flags()));

(async () => {
  const { srv, url } = await serve();
  const browser = await chromium.launch();
  let c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }), page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await page.evaluate(() => { for (const k of ['mkBox', 'inSet', 'blWrap']) document.getElementById(k).open = true; }); await sleep(500);
  console.log('Quiet start, then the Intel tab');
  check('nothing intel-related is requested before the Intel tab is opened', calls.length === 0, calls.join(' | '));
  await page.fill('#origin', O[1]); await page.press('#origin', 'Enter');
  await page.evaluate(() => { for (let k = 0; k < 40 && !document.getElementById('rpMore').hidden; k++) document.getElementById('rpMore').click(); }); /* the whole Range list, before any news */
  await page.click('#subtabs [data-sub="intel"]');
  await until(async () => (await page.textContent('#inStat')).includes('our server'));
  check('opening Intel loads sov, kills, jumps and the live feed (our server)', calls.some((u) => /sovereignty/.test(u)) && calls.some((u) => /system_kills/.test(u)) && calls.some((u) => /api\/v1\/intelligence/.test(u)) && /Live feed: our server/.test(await page.textContent('#inStat')), await page.textContent('#inStat'));
  let fl = await flagsOf(page);
  check('camp flag: 4 ships + 1 pod in the last hour (ESI)', (fl[A[1]] || []).includes('camp/ESI hourly'), JSON.stringify(fl[A[1]]));
  check('gang flag: 7 ships (ESI)', (fl[B[1]] || []).includes('gang/ESI hourly'));
  const rowOf = (n) => page.evaluate((x) => { const r = [...document.querySelectorAll('#rpList .rw')].find((e) => e.querySelector('.n').textContent === x); return r ? r.textContent : ''; }, n);
  check('3 ships, 0 pods: no flag with default thresholds', !fl[C[1]]);
  check('the Range list names the camp instead of the fuel, by itself, and only there (0.17.98)', /Gate camp/.test(await rowOf(A[1])) && /Gang/.test(await rowOf(B[1])) && !/camp|Gang/i.test(await rowOf(C[1])), await rowOf(A[1]) + ' | ' + await rowOf(B[1]) + ' | ' + await rowOf(C[1]));
  check('camp from the live feed (our server)', (fl[D[1]] || []).includes('camp/live feed'));
  await page.fill('#inCampPods', '0'); await page.press('#inCampPods', 'Tab'); await sleep(100);
  fl = await flagsOf(page);
  check('thresholds are editable: camp pods 0 flags the 3-ship system', (fl[C[1]] || []).includes('camp/ESI hourly')); check('...and its row in the Range list follows', /Gate camp/.test(await rowOf(C[1])));
  await page.fill('#inCampPods', 'x'); await page.press('#inCampPods', 'Tab');
  check('bad threshold refused with a message', /Use a number/.test(await page.textContent('#msg')));
  await page.fill('#inCampPods', '1'); await page.press('#inCampPods', 'Tab');
  check('the list says which systems are in range', /in range/.test(await page.textContent('#inFlags .ifl')));

  console.log('Alerts: new camps in range, once each');
  const alerts = await page.evaluate(() => __nbo.intel.IN.alerts.map((a) => a.text));
  check('alerts for the camps/gangs in range (each once)', alerts.some((t) => t.includes(A[1])) && alerts.some((t) => t.includes(B[1])) && alerts.some((t) => t.includes(D[1])), alerts.join(' | '));
  const n1 = await page.evaluate(() => __nbo.intel.IN.alerts.length);
  await page.evaluate(() => { __nbo.intel.changed(); __nbo.intel.changed(); });
  check('recomputing does not repeat them', (await page.evaluate(() => __nbo.intel.IN.alerts.length)) === n1);

  console.log('Live feed fallback');
  W.status = 500; await page.evaluate(() => __nbo.intel.feedTick()); await until(async () => /zKillboard direct/.test(await page.textContent('#inStat')));
  fl = await flagsOf(page);
  check('our server down: reads zKillboard directly and finds the camp there', /zKillboard direct/.test(await page.textContent('#inStat')) && (fl[H[1]] || []).includes('camp/live feed') && /Our server: worker HTTP 500/.test(await page.textContent('#inFeedErr')), JSON.stringify(fl[H[1]]));
  R.status = 503; await page.evaluate(() => { __nbo.intel.IN.feed.mode = 'worker'; __nbo.intel.feedTick(); }); await until(async () => /unavailable/.test(await page.textContent('#inStat')));
  check('both down: plain message, hourly ESI flags remain, no crash', /Live feed: unavailable/.test(await page.textContent('#inStat')) && /Using hourly ESI data only/.test(await page.textContent('#inFeedErr')) && ((await flagsOf(page))[A[1]] || []).length > 0);
  W.status = 200; R.status = 200; await page.evaluate(() => { __nbo.intel.IN.feed.mode = 'worker'; __nbo.intel.feedTick(); }); await until(async () => /our server/.test(await page.textContent('#inStat')));
  check('recovers when our server is back', /Live feed: our server/.test(await page.textContent('#inStat')));
  W.gen = () => Date.now() - 3600000; await page.evaluate(() => __nbo.intel.feedTick()); await until(async () => /stale/.test(await page.textContent('#inFeedErr')));
  check('stale server data is not trusted (falls back)', /stale/.test(await page.textContent('#inFeedErr')));
  W.gen = () => Date.now(); await page.uncheck('#inFeed'); await sleep(100);
  check('feed can be switched off', /Live feed: off/.test(await page.textContent('#inStat')));

  console.log('Markers, hunter zones, harbours, blues, avoid');
  await page.fill('#inSys', FAR[1]); await page.selectOption('#inType', 'lancer'); await page.click('#inMark');
  check('Lancer marker: systems within 8 ly are in the hunter zone, far ones are not', await page.evaluate(([a, b, c]) => __nbo.intel.zone(a) && __nbo.intel.zone(b) && !__nbo.intel.zone(c), [zoneNear[1], zoneMid[1], O[1]]));
  await page.fill('#inReach', '4'); await page.press('#inReach', 'Tab'); await sleep(100);
  check('reach is editable: 4 ly keeps the near system, drops the 5-7.5 ly one', await page.evaluate(([a, b]) => __nbo.intel.zone(a) && !__nbo.intel.zone(b), [zoneNear[1], zoneMid[1]]));
  await page.fill('#inSys', A[1]); await page.selectOption('#inType', 'jammer'); await page.click('#inMark');
  await page.evaluate(() => { for (const m of __nbo.intel.IN.cfg.marks) m.at -= 2 * 3600000 + 1000; return __nbo.intel.tick(); }); await sleep(200);
  const mk = await page.evaluate(() => __nbo.intel.IN.cfg.marks.map((m) => m.type));
  check('after 2 hours the Lancer marker expires, the cyno jammer stays', mk.length === 1 && mk[0] === 'jammer', mk.join());
  check('...and the hunter zone is gone', !(await page.evaluate((a) => __nbo.intel.zone(a), zoneNear[1])));
  await page.fill('#q', A[1]); await page.press('#q', 'Enter'); await sleep(900); await page.mouse.move(800, 400); await page.mouse.wheel(0, 900); await sleep(500);
  await page.screenshot({ path: path.join(SHOTS, 'NBO-M9-desktop-map-flags.jpg'), type: 'jpeg', quality: 82 });
  await page.fill('#inHarbSys', C[1]); await page.selectOption('#inHarbKind', 'K'); await page.click('#inHarbAdd');
  await page.fill('#inHarbSys', B[1]); await page.selectOption('#inHarbKind', 'F'); await page.click('#inHarbAdd');
  check('Keepstar and Fortizar pins are kept apart', /Keepstar · /.test(await page.textContent('#inHarbs')) && /Fortizar · /.test(await page.textContent('#inHarbs')) && await page.evaluate(([k, f]) => { const h = __nbo.intel.IN.cfg.harb; return h.length === 2 && h[0].kind === 'K' && h[1].kind === 'F'; }, [C[1], B[1]]));
  await page.click('[data-tool="settings"] .tb'); check('blues: in Settings, and only for an Admin', await page.isHidden('#blWrap'));
  await page.evaluate(() => __nbo.setup(true));
  await page.fill('#inBlueName', 'Nobody Here'); await page.click('#inBlueAdd'); await sleep(200);
  check('unknown blue name: plain message', /No alliance or corporation called/.test(await page.textContent('#msg')));
  await page.fill('#inBlueName', 'Test Alliance'); await page.click('#inBlueAdd'); await until(async () => /Not saved/.test(await page.textContent('#inBlueMsg')));
  check('0.17.81: without the server a blue is not saved, and it says so', /Not saved: the server has not answered/.test(await page.textContent('#inBlueMsg')) && await page.evaluate(() => __nbo.intel.IN.cfg.blues.length === 0));
  await page.evaluate(() => { __nbo.intel.IN.cfg.blues = [{ id: 99001, name: 'Test Alliance', kind: 'alliance' }]; __nbo.intel.changed(); });
  check('a blue on the list turns its systems into harbours', /Test Alliance \(alliance\)/.test(await page.textContent('#inBlues')) && /1 blue sov systems count as harbours/.test(await page.textContent('#inSovN')));
  await page.click('#win-settings .wx');
  await page.fill('#inAvoidSys', A[1]); await page.click('#inAvoidAdd');
  check('avoid list', (await page.textContent('#inAvoids')).includes(A[1]));
  await page.fill('#q', E[1]); await page.press('#q', 'Enter'); await sleep(300);
  await page.click('[data-tool="system"] .tb'); await sleep(300);
  const sp = await page.textContent('#sysBody');
  check('System panel shows sovereignty (blue) and harbour', /Sovereigntyblue/.test(sp) && /Harbourblue sov/.test(sp), sp.slice(0, 300));
  await page.click('[data-tool="system"] .tb');
  await page.screenshot({ path: path.join(SHOTS, 'NBO-M9-desktop-intel.jpg'), type: 'jpeg', quality: 82 });
  check('no page errors so far, no unexpected requests', !realErrors(c.log).length && !c.log.external.length, realErrors(c.log).concat(c.log.external).join(' | '));

  console.log('Reload: settings kept, alerts not repeated; login adds own alliance');
  calls.length = 0;
  await page.evaluate((cid) => localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'r', id: 90000001, name: 'Test Pilot', cid })), CFG.clientId);
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await page.evaluate(() => { for (const k of ['mkBox', 'inSet', 'blWrap']) document.getElementById(k).open = true; });
  check('intel starts with the page once you have used it (remembered)', await until(() => calls.some((u) => /sovereignty/.test(u))));
  await until(async () => /Test Alliance \[TST\]/.test(await page.evaluate(() => (__nbo.intel.IN.cfg.own || {}).name || '')));
  await page.click('#subtabs [data-sub="intel"]');
  check('logged in: own alliance is blue automatically', /Your alliance \(automatic\): Test Alliance \[TST\]/.test(await page.textContent('#inOwn')));
  check('markers, harbours, blues, avoid list survive a reload', /Cyno jammer/.test(await page.textContent('#inMarks')) && /Keepstar/.test(await page.textContent('#inHarbs')) && (await page.textContent('#inAvoids')).includes(A[1]));
  await sleep(800);
  check('alerts already shown are not repeated after reload', (await page.evaluate(() => __nbo.intel.IN.alertCount || 0)) === 0);
  check('Layers has the three new map layers', await page.locator('[data-layer="camps"]').count() === 1 && await page.locator('[data-layer="harbours"]').count() === 1 && await page.locator('[data-layer="zones"]').count() === 1);
  check('no page errors, no unexpected requests', !realErrors(c.log).length && !c.log.external.length, realErrors(c.log).concat(c.log.external).join(' | '));
  await c.ctx.close();

  console.log('Everything failing, storage blocked, phone');
  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], blockStorage: true, handle: async (route, rq) => { const u = rq.url(); if (/esi\.evetech|(?:go|intel)\.northblackops\.com|r2z2/.test(u)) { await route.fulfill({ status: 503, headers: J, body: '{}' }); return true; } return false; } }); page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await page.evaluate(() => { for (const k of ['mkBox', 'inSet', 'blWrap']) document.getElementById(k).open = true; });
  await page.click('#subtabs [data-sub="intel"]'); await until(async () => /could not be loaded/.test(await page.textContent('#inStat')) && /unavailable/.test(await page.textContent('#inStat')));
  check('ESI and feeds all down, storage blocked: messages, no crash', /Kills\/jumps: could not be loaded/.test(await page.textContent('#inStat')) && /Sov: could not be loaded/.test(await page.textContent('#inStat')) && !realErrors(c.log).length, (await page.textContent('#inStat')) + realErrors(c.log).join(' | '));
  await c.ctx.close();
  c = await open(browser, { viewport: { width: 390, height: 844 }, dpr: 2, touch: true, mobile: true, mocks: [LOGO_MOCK, PRICES_MOCK], handle }); page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await page.evaluate(() => { for (const k of ['mkBox', 'inSet', 'blWrap']) document.getElementById(k).open = true; });
  await page.tap('#rpHead'); await page.tap('#subtabs [data-sub="intel"]'); await sleep(800);
  { await page.tap('#subtabs [data-sub="route"]'); await page.evaluate(() => { __nbo.RG.origin = -1; }); await page.fill('#target', FAR[1]); await page.press('#target', 'Enter'); await sleep(900); check('phone: a target without an origin leaves the panel open, which says what is missing (0.17.98)', await page.isVisible('#tgtOut') && /origin/i.test(await page.textContent('#tgtOut')), (await page.textContent('#tgtOut')).slice(0, 90)); await page.tap('#subtabs [data-sub="intel"]'); await sleep(300); }
  check('phone: Intel tab fits, no sideways scroll', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: path.join(SHOTS, 'NBO-M9-phone-intel.jpg'), type: 'jpeg', quality: 82 });
  check('phone: no page errors', !realErrors(c.log).length, realErrors(c.log).join(' | '));
  await c.ctx.close();
  await browser.close(); srv.close(); process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
