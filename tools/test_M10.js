/* M10 test: Safe jump route planner. ESI (sov, kills, jumps) and the intel server are mocked; harbours, flags, zones and markers are set in the page. */
const { chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const SHOTS = path.join(ROOT, 'dist', 'shots10'); fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(60); } return false; };
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
const handle = async (route, rq) => {
  const u = rq.url(), f = (b) => route.fulfill({ status: 200, headers: J, body: JSON.stringify(b) });
  if (/sovereignty\/map/.test(u)) { await f([]); return true; }
  if (/universe\/system_kills/.test(u)) { await f([]); return true; }
  if (/universe\/system_jumps/.test(u)) { await f([]); return true; }
  if (/api\/v1\/intelligence/.test(u)) { await f({ generatedAt: Date.now(), camps: [], fights: [], gangs: [] }); return true; }
  return false;
};

(async () => {
  const { srv, url } = await serve();
  const browser = await chromium.launch();
  let c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }), page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(400);

  /* origin and target: two null-sec systems 28-34 ly apart, Black Ops JDC V */
  const sys = await page.evaluate(() => {
    const n = __nbo, U = JSON.parse(document.getElementById('nbo-data').textContent).systems;
    const nul = U.map((s, i) => [s, i]).filter(([s]) => s[3] < -0.2);
    for (const [o, oi] of nul) for (const [t, ti] of nul) { const d = n.target.tdist(oi, ti); if (d > 28 && d < 34) return { o: o[1], t: t[1] }; }
    return null;
  });
  await page.fill('#origin', sys.o); await page.press('#origin', 'Enter');
  await page.click('#subtabs [data-sub="route"]');
  await page.evaluate((t) => __nbo.target.set(__nbo.idx(t)), sys.t);
  await sleep(200);
  console.log('Planner basics (' + sys.o + ' > ' + sys.t + ')');
  check('safe route box shows in the Route tab', await page.isVisible('#plBox') && await page.isVisible('#plOut'));
  check('with intel off it says landings cannot be judged and offers "Load intel"', /Intel is off/.test(await page.textContent('#plOut')) && await page.isVisible('[data-pl-intel]'));
  await page.click('[data-pl-intel]');
  await until(async () => page.evaluate(() => __nbo.intel.IN.sov !== null));
  await sleep(300);
  let r = await page.evaluate(() => { const x = __nbo.plan.res(); return { st: x.status, n: x.legs.length, fast: x.fastJumps, legs: x.legs, ms: x.ms }; });
  check('balanced route found', r.st === 'ok' && r.n >= 4, JSON.stringify({ st: r.st, n: r.n, fast: r.fast }));
  check('every leg is within range (8.0 ly)', r.legs.every((d) => d <= 8.0 + 1e-6), r.legs.map((d) => d.toFixed(2)).join(' '));
  check('balanced jumps <= fastest + extra allowed (2)', r.n <= r.fast + 2, r.n + ' vs ' + r.fast);
  const times = await page.evaluate(() => { const t = []; for (let k = 0; k < 5; k++) { const a = performance.now(); __nbo.plan.compute(); t.push(performance.now() - a); } return t; });
  check('planner under 100 ms (5 runs)', Math.max(...times) < 100, times.map((x) => x.toFixed(1)).join(', ') + ' ms');
  const cold = await page.evaluate(() => { __nbo.plan.PL.adjKey = ''; const a = performance.now(); __nbo.plan.compute(); return performance.now() - a; });
  check('first plan for a new range (graph build included) under 120 ms', cold < 120, cold.toFixed(1) + ' ms');
  for (const m of ['fastest', 'balanced']) for (const ex of [0, 1, 3]) {
    const q = await page.evaluate(([m, ex]) => { __nbo.plan.set(m, ex); const x = __nbo.plan.res(); return { n: x.legs.length, fast: x.fastJumps, over: x.over }; }, [m, ex]);
    check(m + ', extra ' + ex + ': jumps within the limit', m === 'fastest' ? q.n === q.fast : q.n <= q.fast + ex || q.over > 0, JSON.stringify(q));
  }

  console.log('Penalties and avoidance');
  await page.evaluate(() => __nbo.plan.set('fastest', 2));
  const fastNames = await page.evaluate(() => __nbo.plan.names());
  const mid = fastNames[1];
  await page.evaluate((m) => { const n = __nbo, i = n.idx(m); n.intel.IN.flags.set(i, [{ type: 'camp', src: 'ESI hourly', text: 'test' }]); n.plan.set('balanced', 3); }, mid);
  let names = await page.evaluate(() => __nbo.plan.names());
  check('balanced route goes around a gate camp on the fastest route', !names.slice(1, -1).includes(mid), mid + ' | ' + names.join(' > '));
  check('the camp shows as a flag in the planner when it cannot be avoided in Fastest', await page.evaluate((m) => { __nbo.plan.set('fastest', 3); const x = __nbo.plan.res(); const k = x.path.indexOf(__nbo.idx(m)); return k > 0 && x.cls[k - 1].why.includes('gate camp'); }, mid));
  await page.evaluate((m) => { const n = __nbo; n.intel.IN.flags.clear(); n.intel.IN.cfg.avoid.push(n.idx(m)); n.plan.set('balanced', 3); }, mid);
  names = await page.evaluate(() => __nbo.plan.names());
  check('a system on the avoid list is never a landing', !names.slice(1, -1).includes(mid));
  await page.evaluate((m) => { const n = __nbo; n.intel.IN.cfg.avoid.length = 0; n.intel.IN.cfg.marks.push({ i: n.idx(m), type: 'jammer', at: Date.now() }); n.plan.set('fastest', 3); }, mid);
  names = await page.evaluate(() => __nbo.plan.names());
  check('a cyno jammer is never a landing, even in Fastest', !names.slice(1, -1).includes(mid));
  await page.evaluate(() => { __nbo.intel.IN.cfg.marks.length = 0; });
  const z = await page.evaluate((m) => {
    const n = __nbo, i = n.idx(m); n.intel.IN.zone[i] = 1;
    const cb = n.plan.cls(m); n.applyRange(n.RG.origin, 4, 5); n.intel.IN.zone[i] = 1; const ct = n.plan.cls(m); n.applyRange(n.RG.origin, 0, 5); n.intel.IN.zone[i] = 0;
    return { bo: cb, ti: ct };
  }, mid);
  check('hunter zone: avoided by Black Ops, only a +45 penalty for a Titan', z.bo.soft && !z.ti.soft && z.ti.why.includes('hunter zone'), JSON.stringify(z));

  console.log('Tiers');
  const tiers = await page.evaluate(() => {
    const n = __nbo, U = JSON.parse(document.getElementById('nbo-data').textContent), npc = new Set(U.npc);
    const ni = U.systems.findIndex((s) => s[3] < 0 && npc.has(s[0])), qi = U.systems.findIndex((s, i) => s[3] < 0 && !npc.has(s[0]));
    const out = { npcBo: n.plan.cls(n.name(ni)).k };
    n.applyRange(n.RG.origin, 1, 5); out.npcCarrier = n.plan.cls(n.name(ni)).k; n.applyRange(n.RG.origin, 0, 5);
    out.quiet = n.plan.cls(n.name(qi)).k;
    n.intel.IN.sov = new Map([[U.systems[qi][0], 777]]); out.foreign = n.plan.cls(n.name(qi)).k;
    n.intel.IN.cfg.harb.push({ i: qi, kind: 'F' }); out.fortBo = n.plan.cls(n.name(qi)).k;
    n.applyRange(n.RG.origin, 4, 5); out.fortTitan = n.plan.cls(n.name(qi)).k; n.intel.IN.cfg.harb[0].kind = 'K'; out.ksTitan = n.plan.cls(n.name(qi)).k; n.applyRange(n.RG.origin, 0, 5);
    n.intel.IN.cfg.harb.length = 0; n.intel.IN.sov = new Map();
    const hi = U.systems.findIndex((s) => s[3] >= 0.5); out.high = n.plan.cls(n.name(hi));
    return out;
  });
  check('NPC station counts for Black Ops, not for a Carrier', tiers.npcBo === 'npc' && tiers.npcCarrier !== 'npc', JSON.stringify(tiers));
  check('no kills and no foreign sov = Quiet; foreign sov = Foreign', tiers.quiet === 'quiet' && tiers.foreign === 'foreign');
  check('a Fortizar is a harbour for Black Ops; a Titan needs a Keepstar', tiers.fortBo === 'harbour' && tiers.fortTitan === 'friendly' && tiers.ksTitan === 'harbour');
  check('high-sec is blocked', tiers.high.hard && tiers.high.why.includes('high-sec'));

  console.log('Harbours only');
  await page.evaluate(() => __nbo.plan.set('harbour', 2));
  r = await page.evaluate(() => __nbo.plan.res().status);
  check('strict mode with no harbours says so plainly', r === 'noHarbours' && /no harbours yet/.test(await page.textContent('#plOut')), r);
  const hb = await page.evaluate(() => { /* make every landing of the fastest route a pinned Keepstar */
    const n = __nbo; n.plan.set('fastest', 2); const p = n.plan.res().path.slice(1, -1); for (const i of p) n.intel.IN.cfg.harb.push({ i, kind: 'K' });
    n.plan.set('harbour', 2); const x = n.plan.res(); return { st: x.status, ok: x.cls.slice(0, -1).every((c) => c.k === 'harbour'), n: x.legs.length, p: p.length };
  });
  check('harbours-only route lands only in harbours', hb.st === 'ok' && hb.ok, JSON.stringify(hb));
  await page.evaluate(() => { __nbo.intel.IN.cfg.harb.splice(1, 1); __nbo.plan.set('harbour', 2); });
  r = await page.evaluate(() => __nbo.plan.res().status);
  check('harbours-only with a gap in the chain says there is no such route (or finds another)', r === 'noHarbourRoute' || r === 'ok', r);
  await page.evaluate(() => { __nbo.intel.IN.cfg.harb.length = 0; __nbo.plan.set('balanced', 2); });

  console.log('Timing (brief Part 10)');
  const tm = await page.evaluate(() => {
    const a = __nbo.plan.timing([6], 0.75, 0, 0), b = __nbo.plan.timing([8, 8, 8, 8, 8], 0.75, 0, 0), c = { hops: [__nbo.timers.calc(25, 5, 0)] };
    return { a: a.hops[0], b: { T: b.T, fresh: b.fresh, qFresh: b.quick.fresh, arrive: b.arrive, qArrive: b.quick.arrive, blue: b.blueEnd, qBlue: b.quick.blueEnd }, c: c.hops[0] };
  });
  check('6 ly Black Ops from zero: blue 25 min, red 2.5 min', Math.abs(tm.a.blue - 25) < 1e-9 && Math.abs(tm.a.red - 2.5) < 1e-9, JSON.stringify(tm.a));
  check('5 ly (no bonus) from 25 min blue: blue 2 h 30, red 6 min', Math.abs(tm.c.blue - 150) < 1e-9 && Math.abs(tm.c.red - 6) < 1e-9, JSON.stringify(tm.c));
  check('optimiser keeps blue lower than rushing, and is never slower to be fresh', tm.b.blue <= tm.b.qBlue && tm.b.fresh <= tm.b.qFresh, JSON.stringify(tm.b));
  check('panel shows total time, blue on arrival and per-hop waits', /(Low blue|Fastest arrival): .* to arrive/.test(await page.textContent('#plOut')) && /blue/.test(await page.textContent('#plOut .pll')));
  const sf = await page.evaluate(() => { const legs = [8, 8, 8, 8, 8], safe = [true, false, true, false, false];
    const low = __nbo.plan.timing(legs, 0.75, 0, 0, safe, 'low'), fast = __nbo.plan.timing(legs, 0.75, 0, 0, safe, 'fast');
    return { low: { arrive: low.arrive, blue: low.blueEnd, hops: low.hops.map((h) => [Math.round(h.wait * 100) / 100, h.safe]) }, fast: { arrive: fast.arrive, blue: fast.blueEnd }, redOnly: low.hops.every((h, k) => h.safe || k === 0 || Math.abs(h.wait - Math.max(0, (k ? low.hops[k - 1].red - 1 : 0))) < 1e-6) }; });
  check('Low blue: extra waits only at the start and in safe stops; elsewhere only the red timer', sf.redOnly && sf.low.hops.some((h) => h[0] > 3 && h[1]), JSON.stringify(sf.low));
  check('Fastest arrival arrives no later than Low blue, Low blue ends with less blue', sf.fast.arrive <= sf.low.arrive && sf.low.blue <= sf.fast.blue, JSON.stringify(sf));
  await page.click('#plAim [data-aim="fast"]');
  check('the timing switch changes the plan and the text', /Fastest arrival: /.test(await page.textContent('#plOut')) && (await page.evaluate(() => __nbo.plan.res().timing.aim)) === 'fast');
  await page.click('#plAim [data-aim="low"]');
  check('Low blue says where the waits happen', /Extra waits only at your start|extra waits happen at your start only/.test(await page.textContent('#plOut')));

  console.log('High-sec target');
  const hs = await page.evaluate(() => {
    const n = __nbo, U = JSON.parse(document.getElementById('nbo-data').textContent).systems;
    const o = n.RG.origin; let t = -1;
    for (let i = 0; i < n.N; i++) if (U[i][3] >= 0.5 && n.target.tdist(o, i) > 10 && n.target.tdist(o, i) < 30) { t = i; break; }
    n.target.set(t); const x = n.plan.res(); return { st: x.status, high: x.high, goalHigh: U[x.goal][3] >= 0.5, gates: x.gates, t: n.name(t) };
  });
  check('high-sec destination: land in low/null-sec nearby, gate the rest', hs.st === 'ok' && hs.high && !hs.goalHigh && hs.gates > 0 && /High-sec target: land at/.test(await page.textContent('#plOut')), JSON.stringify(hs));
  await page.evaluate((t) => __nbo.target.set(__nbo.idx(t)), sys.t);

  console.log('Map, persistence, layout');
  await page.evaluate(() => __nbo.target.fit()); await sleep(900);
  await page.screenshot({ path: path.join(SHOTS, 'm10-route.jpg'), type: 'jpeg', quality: 80 });
  check('legend explains the safe route', /Safe route/.test(await page.textContent('#legend')));
  await page.selectOption('#plMode', 'balanced'); await page.fill('#plExtra', '4'); await page.dispatchEvent('#plExtra', 'input'); await page.selectOption('#plMode', 'fastest');
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(300);
  check('mode, extra jumps and timing survive reload', await page.evaluate(() => __nbo.plan.PL.mode === 'fastest' && __nbo.plan.PL.extra === 4 && __nbo.plan.PL.aim === 'low'));
  check('no page errors (laptop)', realErrors(c.log).length === 0, realErrors(c.log).join(' | '));
  await c.ctx.close();

  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle, viewport: { width: 390, height: 844 }, mobile: true, touch: true }); page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(300);
  await page.evaluate(([o, t]) => { __nbo.applyRange(__nbo.idx(o), 0, 5); __nbo.target.set(__nbo.idx(t)); }, [sys.o, sys.t]);
  await page.evaluate(() => { const b = document.querySelector('#panelToggle, #rpToggle'); if (b && document.getElementById('rpBody') && document.getElementById('rpBody').hidden) b.click(); });
  await page.click('#subtabs [data-sub="route"]').catch(() => {});
  await sleep(300);
  await page.screenshot({ path: path.join(SHOTS, 'm10-phone.jpg'), type: 'jpeg', quality: 80 });
  const ov = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  check('phone width: no sideways scrolling', ov);
  check('no page errors (phone)', realErrors(c.log).length === 0, realErrors(c.log).join(' | '));
  await c.ctx.close();

  const blocked = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle, blockStorage: true });
  await blocked.page.goto(url, { waitUntil: 'load' }); await blocked.page.waitForFunction(() => window.__nbo); await sleep(300);
  await blocked.page.evaluate(([o, t]) => { __nbo.applyRange(__nbo.idx(o), 0, 5); __nbo.target.set(__nbo.idx(t)); __nbo.plan.set('balanced', 1); }, [sys.o, sys.t]);
  check('works with storage blocked', (await blocked.page.evaluate(() => __nbo.plan.res().status)) === 'ok' && realErrors(blocked.log).length === 0, realErrors(blocked.log).join(' | '));
  await blocked.ctx.close();

  await browser.close(); srv.close();
  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
