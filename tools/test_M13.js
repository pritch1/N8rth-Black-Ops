/* M13 test: PULSE. ESI (kills/jumps), our server (history, summary) are mocked; history is also recorded and injected in the page. */
const { chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const UNI = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'universe.json'), 'utf8'));
const SHOTS = path.join(ROOT, 'dist', 'shots13'); fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(100); } return false; };
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
const S = UNI.systems, G = UNI.gates;
const nb = (i) => G.filter((g) => g[0] === i || g[1] === i).map((g) => (g[0] === i ? g[1] : g[0]));
const Oi = S.findIndex((s, i) => s[3] < 0 && nb(i).filter((j) => S[j][3] < 0).length >= 3), O = S[Oi];
const [N1, N2, N3] = nb(Oi).filter((j) => S[j][3] < 0).map((i) => S[i]);
const ESI = { kills: [{ system_id: N1[0], npc_kills: 400, ship_kills: 0, pod_kills: 0 }, { system_id: N2[0], npc_kills: 500, ship_kills: 8, pod_kills: 4 }, { system_id: N3[0], npc_kills: 0, ship_kills: 5, pod_kills: 1 }],
  jumps: [{ system_id: O[0], ship_jumps: 200 }, { system_id: N1[0], ship_jumps: 150 }, { system_id: N2[0], ship_jumps: 10 }, { system_id: N3[0], ship_jumps: 20 }] };
let histMode = 'empty';
const handle = async (route, rq) => {
  const u = rq.url(), f = (b, s = 200) => route.fulfill({ status: s, headers: J, body: JSON.stringify(b) });
  if (/universe\/system_kills/.test(u)) { await f(ESI.kills); return true; }
  if (/universe\/system_jumps/.test(u)) { await f(ESI.jumps); return true; }
  if (/api\/v1\/history/.test(u)) { await f(histMode === 'empty' ? { history: [] } : { history: [0, 1, 2, 3].map((d) => ({ hour: new Date(Date.now() - d * 86400000).toISOString().slice(0, 11) + '19', kills: [[N1[0], 900, 0, 0]], jumps: [[O[0], 600], [N1[0], 500]] })) }); return true; }
  if (/api\/v1\/(summary|intelligence)/.test(u)) { await f(/summary/.test(u) ? { ok: true, killmails: [] } : { generatedAt: Date.now(), camps: [], fights: [], gangs: [] }); return true; }
  if (/sovereignty\/map/.test(u)) { await f([]); return true; }
  return false;
};
const txt = (page, sel) => page.textContent(sel);

(async () => {
  const { srv, url } = await serve();
  const browser = await chromium.launch();
  let c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }), page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(300);
  console.log('Empty history: assumed shape, clearly labelled');
  check('PULSE stays quiet until opened', !c.log.mocked.some((u) => /system_kills|history/.test(u)));
  await page.evaluate((o) => __nbo.applyRange(__nbo.idx(o), 0, 5), O[1]);
  await page.click('#tabs [data-tab="pulse"]');
  await until(async () => (await page.$('#puTiles')) && (await page.evaluate(() => __nbo.pulse.PU.n.reduce((a, b) => a + b, 0))) === 1);
  check('it opens on one system: three numbers, one chart, the best gate (0.17.81)', (await page.$$('#puTiles .putile')).length === 3 && (await page.$$('#puAct .pbar')).length === 1 && (await page.$('#puBubble .kbr[data-gate]')) !== null && !(await page.$('#puRat')) && !(await page.$('#puGates')));
  const st = await txt(page, '#puStat');
  check('opening PULSE records one hourly sample from ESI', (await page.evaluate(() => __nbo.pulse.PU.n.reduce((a, b) => a + b, 0))) === 1, st);
  await page.evaluate(() => { const P = __nbo.pulse.PU; P.n.fill(0); P.sums.clear(); P.last = Date.now() / 3600000 + 1; __nbo.pulse.render(); });
  check('no history: says so and uses the ASSUMED daily shape (labelled)', /No history yet: ASSUMED daily shape/.test(await txt(page, '#puStat')) && /ASSUMED daily shape/.test(await txt(page, '#puAct')));
  const p0 = await page.evaluate((n) => [__nbo.pulse.predict(__nbo.idx(n), 0, 19), __nbo.pulse.predict(__nbo.idx(n), 0, 6)], N1[1]);
  check('assumed shape: evening (19 UTC) above early morning (06 UTC), flagged assumed', p0[0].assumed && p0[0].v > p0[1].v, JSON.stringify(p0));
  check('predictions are never presented as certain', /Estimates only|heuristics|likely|guess/i.test(await txt(page, '#puBody')));

  console.log('Recorded history and the prediction formula');
  const pr = await page.evaluate((n) => {
    const P = __nbo.pulse.PU, i = __nbo.idx(n);
    P.n.fill(0); P.sums.clear(); P.n[19] = 2; const a = new Float64Array(96); a[19 * 4 + 0] = 1000; P.sums.set(i, a); /* 2 samples at 19 UTC, 500 NPC average */
    return { p: __nbo.pulse.predict(i, 0, 19), shape: __nbo.pulse.shape };
  }, N1[1]);
  const nowH = await page.evaluate(() => { const P = __nbo.pulse; return null; });
  check('prediction = w x average + (1-w) x current-scaled, w = n/(n+2)', pr.p.n === 2 && !pr.p.assumed && pr.p.v > 250 && pr.p.v < 500 + 400 * 1.2, JSON.stringify(pr.p));
  /* v0.16.2: samples in every hour, so the busiest hour always has a sample count (before, the check failed near midnight UTC,
     when the assumed shape beat hour 19) */
  await page.evaluate(() => { __nbo.pulse.PU.n.fill(2); __nbo.pulse.render(); });
  check('the chart says how much history it stands on', /From 2 recorded days/.test(await txt(page, '#puAct')), (await txt(page, '#puAct')).slice(-80));
  await page.click('#puSeg [data-pv="hunt"]'); await until(async () => /NPCs/.test(await txt(page, '#puRat')), 8000);
  check('rankings: NPCs now, how far, the busiest hour; the source in the fold', /Source: 48 hourly samples recorded in this browser/.test(await txt(page, '#puStat')) && /NPCs/.test(await txt(page, '#puRat')) && /jumps?/.test(await txt(page, '#puRat')) && /busiest \d\d:00 EVE/.test(await txt(page, '#puRat')) && !(await page.$('#puAct')), (await txt(page, '#puRat')).slice(0, 120));

  console.log('Rankings');
  const rat = await page.evaluate(() => __nbo.pulse.ratting().map((r) => __nbo.name(r.i)));
  check('ratting hotspots: high NPC kills, discounted when ships die', rat[0] === N1[1] && rat.indexOf(N2[1]) > 0, rat.slice(0, 3).join(', '));
  const th = await page.evaluate(() => __nbo.pulse.third().map((x) => __nbo.name(x.i) + '|' + x.src));
  check('third-party: hourly hint when the live feed is off, labelled', th.some((x) => x.startsWith(N2[1]) && /hourly hint/.test(x)), th.join(' ; '));
  await page.evaluate((n) => { const k = __nbo.kills; const now = Date.now(); for (let j = 0; j < 4; j++) k.put({ killmail_id: 900 + j, killmail_time: new Date(now - 300000).toISOString(), solar_system_id: n, victim: { character_id: 1, corporation_id: 10 + (j % 2), alliance_id: 20 + (j % 2), ship_type_id: 587 }, attackers: [{ character_id: 2, corporation_id: 11 - (j % 2), alliance_id: 21 - (j % 2) }], zkb: { totalValue: 1e7 } }); }, N3[0]);
  const th2 = await page.evaluate(() => __nbo.pulse.third().map((x) => __nbo.name(x.i) + '|' + x.src));
  check('third-party: live fight with 2+ sides in the last 30 min comes first', th2[0] && th2[0].startsWith(N3[1] + '|live feed'), th2.join(' ; '));

  console.log('Bubble camp and Ansiblex');
  const bs = await page.evaluate((n) => __nbo.pulse.bubbleSys(n).map((g) => ({ u: __nbo.name(g.u), v: __nbo.name(g.v), flow: g.flow, start: g.start, end: g.end >= 0 ? __nbo.name(g.end) : null })), O[1]);
  check('gates of a system ranked by predicted flow; busiest is towards the busiest neighbour', bs[0] && [bs[0].u, bs[0].v].includes(N1[1]), JSON.stringify(bs[0]));
  check('each gate gets a 3-hour window and the quieter non-high-sec end', bs.every((g) => g.start >= 0 && g.start < 24 && g.end), JSON.stringify(bs.map((g) => g.end)));
  const f0 = await page.evaluate(([a, b]) => __nbo.pulse.flow(a, b, 19), [O[1], N1[1]]);
  await page.click('#puSeg [data-pv="sys"]'); await page.evaluate(() => { const d = document.querySelector('#puAnsi').closest('details'); d.open = true; });
  await page.fill('#puAnsi', N1[1] + ' » ' + N2[1] + '\nNot A System » Nowhere'); await page.click('#puAnsiSave');
  const f1 = await page.evaluate(([a, b]) => __nbo.pulse.flow(a, b, 19), [O[1], N1[1]]);
  check('Ansiblex typed as "A » B"; bad lines are reported', (await page.evaluate(() => __nbo.pulse.ansi().length)) === 1 && /1 bridge saved; not understood: Not A System/.test(await txt(page, '#puAnsiMsg')));
  check('Ansiblex adjusts gate flow (exit funnel x1.3 and parallel x0.7)', Math.abs(f1 / f0 - 1.3 * 0.7) < 1e-6 || Math.abs(f1 / f0 - 1.3) < 1e-6 || Math.abs(f1 / f0 - 1.3 * 1.3 * 0.7) < 1e-6, (f1 / f0).toFixed(3));
  check('gate text: when, set up 30 min before, and which side', /\d\d:00–\d\d:00 EVE/.test(await txt(page, '#puBubble')) && /set up from \d\d:30 EVE/.test(await txt(page, '#puBubble')) && /bubble on the \S+ side/.test(await txt(page, '#puBubble')));
  check('high-sec never suggested as the bubble end', await page.evaluate(() => __nbo.pulse.bubbleArea().every((g) => g.end < 0 || JSON.parse(document.getElementById('nbo-data').textContent).systems[g.end][3] < 0.45)));
  await page.click('#puBubble .kbr[data-gate]'); await sleep(200);
  check('clicking a gate marks it on the map', await page.evaluate(() => !!__nbo.pulse.PU.bubble));

  console.log('Charts, server history, persistence');
  check('one 24-hour chart, and a tile switches what it shows', (await page.$$('#puAct .bars i')).length === 24 && /Ratting through the day/.test(await txt(page, '#puAct')) && await (async () => { await page.click('[data-pm="1"]'); return /Moving through the day/.test(await txt(page, '#puAct')) && (await page.$$('#puAct .bars i')).length === 24; })());
  await page.click('#puSeg [data-pv="camp"]');
  check('Camps: who is camped now, and the busiest gates', (await page.$('#puCamps')) !== null && (await page.$$('#puGates .kbr[data-gate]')).length > 0 && (await page.$$('#puGates .kbr[data-gate]')).length <= 5);
  histMode = 'full';
  await page.evaluate(() => { __nbo.kills.KB.histAt = 0; __nbo.kills.KB.histTried = 0; });
  await page.evaluate(() => __nbo.pulse.start()); await until(async () => /from our server/.test(await txt(page, '#puStat')));
  check('our server\'s hourly history is added as a labelled second source', /4 from our server \(busiest 150 systems per hour\)/.test(await txt(page, '#puStat')), await txt(page, '#puStat'));
  await page.screenshot({ path: path.join(SHOTS, 'm13-pulse.jpg'), type: 'jpeg', quality: 80 });
  await page.evaluate(() => { __nbo.pulse.PU.last = 0; __nbo.pulse.record(); });
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(400);
  const kept = await page.evaluate(() => ({ n: __nbo.pulse.PU.n.reduce((a, b) => a + b, 0), auto: __nbo.pulse.PU.cfg.auto, ansi: __nbo.pulse.ansi().length }));
  check('the chosen view survives a reload', await page.evaluate(() => __nbo.pulse.PU.cfg.view) === 'camp');
  check('history, Ansiblex lines and "keep recording" survive reload', kept.n >= 1 && kept.auto && kept.ansi === 1, JSON.stringify(kept));
  check('Layers has "Ansiblex lines"', (await page.$('[data-layer="ansiblex"]')) !== null);
  check('no page errors', realErrors(c.log).length === 0, realErrors(c.log).join(' | '));
  await c.ctx.close();

  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle, viewport: { width: 390, height: 844 }, mobile: true, touch: true }); page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(300);
  await page.evaluate((o) => __nbo.applyRange(__nbo.idx(o), 0, 5), O[1]);
  await page.click('#tabs [data-tab="pulse"]'); await sleep(1200);
  await page.screenshot({ path: path.join(SHOTS, 'm13-phone.jpg'), type: 'jpeg', quality: 80 });
  check('phone: the system answer needs no long scroll (under two screens)', await page.evaluate(() => document.getElementById('puBody').offsetHeight) < 1000, String(await page.evaluate(() => document.getElementById('puBody').offsetHeight)));
  check('phone width: no sideways scrolling', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  check('no page errors (phone)', realErrors(c.log).length === 0, realErrors(c.log).join(' | '));
  await c.ctx.close();
  const bl = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle, blockStorage: true });
  await bl.page.goto(url, { waitUntil: 'load' }); await bl.page.waitForFunction(() => window.__nbo); await sleep(300);
  await bl.page.click('#tabs [data-tab="pulse"]'); await sleep(1200);
  check('works with storage blocked', realErrors(bl.log).length === 0 && /Ratting|Tap a system/.test(await bl.page.textContent('#puBody')), realErrors(bl.log).join(' | '));
  await bl.ctx.close();
  await browser.close(); srv.close();
  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
