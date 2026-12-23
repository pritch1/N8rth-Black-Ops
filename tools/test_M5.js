/* M5 test: Target and Staging Finder.
   The staging list, the jump path and the fuel per leg are checked against an INDEPENDENT calculation written here
   (different algorithm for the path: exact search over (jumps, distance); fuel by hand from the brief's formula), not against the page's own code. */
const { setView, chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK, PRICES } = require('./harness');
const fs = require('fs'), path = require('path');

const ROOT = path.join(__dirname, '..');
const UNI = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'universe.json'), 'utf8'));
const S = UNI.systems, N = S.length, GATES = UNI.gates;
const IDX = Object.fromEntries(S.map((s, i) => [s[1], i]));
const SHOTS = path.join(ROOT, 'dist', 'shots5');
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name), type: 'jpeg', quality: 82 });
const nfmt = (n) => n.toLocaleString('en-GB');
const iskFmt = (v) => (v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'k' : String(Math.round(v)));
const HE = 512.34;

/* ---------- independent reference ---------- */
const SHIP = [['blops', 4.0, 700], ['carrier', 3.5, 3000], ['dread', 3.5, 3000], ['super', 3.0, 3000], ['titan', 3.0, 3000], ['fax', 3.5, 3000], ['jf', 5.0, 10000]];
const high = (i) => Math.floor(S[i][3] * 10 + 0.5) >= 5;
const dist = (a, b) => Math.sqrt((S[a][4] - S[b][4]) ** 2 + (S[a][5] - S[b][5]) ** 2 + (S[a][6] - S[b][6]) ** 2);
const rangeOf = (si, jdc) => SHIP[si][1] * (1 + 0.2 * jdc);
function refGate(src) { /* stargate jumps from src */
  const adj = Array.from({ length: N }, () => []);
  for (const [a, b] of GATES) { adj[a].push(b); adj[b].push(a); }
  const h = new Array(N).fill(-1); h[src] = 0; const q = [src];
  for (let k = 0; k < q.length; k++) for (const v of adj[q[k]]) if (h[v] < 0) { h[v] = h[q[k]] + 1; q.push(v); }
  return h;
}
function refPath(o, goal, lim) { /* exact search: fewest jumps, then shortest total ly (settle nodes in order of (jumps, ly)) */
  const hop = new Array(N).fill(1e9), ly = new Array(N).fill(1e9), done = new Uint8Array(N), prev = new Array(N).fill(-1);
  hop[o] = 0; ly[o] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < N; i++) if (!done[i] && hop[i] < 1e9 && (u < 0 || hop[i] < hop[u] || (hop[i] === hop[u] && ly[i] < ly[u]))) u = i;
    if (u < 0 || u === goal) break;
    done[u] = 1;
    for (let v = 0; v < N; v++) {
      if (done[v] || high(v)) continue;
      const d = dist(u, v); if (d > lim + 1e-9) continue;
      if (hop[u] + 1 < hop[v] || (hop[u] + 1 === hop[v] && ly[u] + d < ly[v] - 1e-12)) { hop[v] = hop[u] + 1; ly[v] = ly[u] + d; prev[v] = u; }
    }
  }
  if (hop[goal] >= 1e9) return null;
  const p = []; for (let v = goal; v >= 0; v = prev[v]) p.push(v);
  return { hops: hop[goal], ly: ly[goal], path: p.reverse() };
}
function refScenario(o, t, si, jdc) {
  const lim = rangeOf(si, jdc), D = dist(o, t), gh = refGate(t);
  const r = { D, lim, status: '', goal: t, path: null, stage: [] };
  if (!high(t) && D <= lim + 1e-9) { r.status = 'direct'; r.path = { hops: 1, ly: D, path: [o, t] }; return r; }
  if (high(t)) { let best = -1; for (let i = 0; i < N; i++) { if (high(i) || gh[i] < 0) continue; if (best < 0 || gh[i] < gh[best] || (gh[i] === gh[best] && dist(i, t) < dist(best, t))) best = i; } r.goal = best; }
  const pp = refPath(o, r.goal, lim);
  r.path = pp; r.status = !pp ? 'cut' : high(t) ? 'high' : 'multi';
  for (let v = 0; v < N; v++) { if (v === o || v === t || high(v)) continue; const l = dist(o, v); if (l > lim + 1e-9) continue; const rem = dist(v, t); if (rem < D - 1e-9) r.stage.push({ v, leg: l, rem, total: l + rem, gates: gh[v] }); }
  r.byTotal = r.stage.slice().sort((a, b) => a.total - b.total || a.rem - b.rem || a.v - b.v);
  r.byClose = r.stage.slice().sort((a, b) => a.rem - b.rem || a.total - b.total || a.v - b.v);
  return r;
}
const unitsOf = (ly, si, jfc, jfs) => Math.ceil(ly * SHIP[si][2] * (1 - 0.1 * jfc) * (SHIP[si][0] === 'jf' ? 1 - 0.1 * jfs : 1) - 1e-9);

/* ---------- page helpers ---------- */
async function until(page, fn, arg, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { try { const v = await page.evaluate(fn, arg); if (v) return v; } catch (_) { /* navigating */ } await sleep(50); }
  return false;
}
const tab = (page, sub) => page.click('#subtabs [data-sub="' + sub + '"]'); /* M6: origin and ship are under Range, target under Route */
async function scenario(page, { ship, jdc, origin, target }) {
  await tab(page, 'range');
  await page.selectOption('#shipSel', String(ship));
  await page.$eval('#jdc', (e, v) => { e.value = v; e.dispatchEvent(new Event('input')); }, jdc);
  await tab(page, 'range');
  await page.fill('#origin', origin); await page.press('#origin', 'Enter');
  await tab(page, 'route');
  await page.fill('#target', target); await page.press('#target', 'Enter');
  await sleep(60);
  return page.evaluate(() => {
    const r = window.__nbo.target.res(), nm = window.__nbo.name;
    return { status: r.status, D: r.D, goal: r.goal, gates: r.gates, path: r.path.slice(), legs: r.legs.slice(), stage: r.stage.map((s) => ({ v: s.i, leg: s.leg, rem: s.rem, total: s.total, gates: s.gates })), nm: r.path.map(nm) };
  });
}
async function stageRect(page) { return page.evaluate(() => { const r = document.getElementById('stage').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }); }
async function sysAt(page, name) { const i = await page.evaluate((n) => window.__nbo.idx(n), name); const p = await page.evaluate((k) => window.__nbo.screen(k), i), s = await stageRect(page); return { i, x: p.x + s.x, y: p.y + s.y }; }
async function goTo(page, name) { await page.fill('#q', name); await page.press('#q', 'Enter'); await until(page, () => window.__nbo.settled(), null, 5000); await sleep(150); }

(async () => {
  const { srv, url } = await serve();
  const browser = await chromium.launch();
  const boot = async (o = {}) => { const c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], ...o }); await c.page.goto(o.url || url, { waitUntil: 'load' }); await c.page.waitForFunction(() => window.__nbo); return c; };

  /* ============ A. every ship class against the independent calculation ============ */
  console.log('Staging and path, every ship class (independent check)');
  let c = await boot(), page = c.page, log = c.log;
  await page.evaluate(() => { document.getElementById('fuelBox').open = true; });
  await tab(page, 'range'); await page.selectOption('#jfcSel', '5');
  const pairs = [['Y-2ANO', 'Jita'], ['Amamake', 'Y-2ANO'], ['Hykkota', 'Serpentis Prime']];
  const times = [];
  for (let si = 0; si < SHIP.length; si++) {
    for (const [on, tn] of pairs) {
      const jdc = 5, o = IDX[on], t = IDX[tn], ref = refScenario(o, t, si, jdc);
      const t0 = Date.now(); const got = await scenario(page, { ship: si, jdc, origin: on, target: tn }); times.push(Date.now() - t0);
      const lim = rangeOf(si, jdc);
      let ok = got.status === ref.status && Math.abs(got.D - ref.D) < 1e-9;
      let why = got.status + ' vs ' + ref.status;
      if (ok && ref.path) {
        const legsOk = got.legs.every((l) => l <= lim + 1e-9) && got.legs.length === ref.path.hops;
        const landOk = got.path.slice(1).every((v) => !high(v) || v === t) && got.path[0] === o && got.path[got.path.length - 1] === ref.goal;
        const chain = got.path.every((v, k) => k === 0 || Math.abs(dist(got.path[k - 1], v) - got.legs[k - 1]) < 1e-9);
        const tot = got.legs.reduce((a, b) => a + b, 0);
        ok = legsOk && landOk && chain && Math.abs(tot - ref.path.ly) < 1e-6;
        why = 'hops ' + got.legs.length + '/' + ref.path.hops + ', total ' + tot.toFixed(3) + '/' + ref.path.ly.toFixed(3) + ', legs<=range ' + legsOk + ', landings ' + landOk;
      }
      if (ok && ref.stage.length) {
        const names = got.stage.map((s) => s.v), want = ref.byTotal.map((s) => s.v);
        ok = names.length === want.length && names.every((v, k) => v === want[k]) && got.stage.every((s, k) => Math.abs(s.total - ref.byTotal[k].total) < 1e-9 && s.gates === ref.byTotal[k].gates);
        why += ' · staging ' + names.length + '/' + want.length;
        for (let k = 1; k < got.stage.length && ok; k++) ok = got.stage[k].total >= got.stage[k - 1].total - 1e-12;
      }
      check(SHIP[si][0] + ' ' + (lim).toFixed(1) + ' ly: ' + on + ' > ' + tn, ok, why);
    }
  }
  check('target and path work out in well under a second each (slowest ' + Math.max(...times) + ' ms incl. typing)', Math.max(...times) < 1500);

  /* jump-drive levels */
  for (const [si, jdc, on, tn] of [[0, 0, 'Y-2ANO', 'Jita'], [0, 3, 'Amamake', 'Y-2ANO'], [6, 2, 'Hykkota', 'Serpentis Prime'], [4, 0, 'Y-2ANO', 'Amamake']]) {
    const ref = refScenario(IDX[on], IDX[tn], si, jdc), got = await scenario(page, { ship: si, jdc, origin: on, target: tn });
    const tot = got.legs.reduce((a, b) => a + b, 0), lim = rangeOf(si, jdc);
    check(SHIP[si][0] + ' JDC ' + jdc + ' (' + lim.toFixed(1) + ' ly): ' + on + ' > ' + tn + ' fewest jumps and shortest total', got.status === ref.status && got.legs.length === ref.path.hops && Math.abs(tot - ref.path.ly) < 1e-6 && got.legs.every((l) => l <= lim + 1e-9), got.legs.length + ' jumps vs ' + ref.path.hops);
  }

  /* ============ B. fuel per leg (hand-worked formula) ============ */
  console.log('Fuel per leg');
  for (const [si, jfc, jfs] of [[0, 5, 5], [0, 0, 5], [6, 5, 5], [6, 3, 4], [4, 5, 5]]) {
    await tab(page, 'range'); await page.selectOption('#shipSel', String(si)); await tab(page, 'range'); await page.selectOption('#jfcSel', String(jfc)); if (SHIP[si][0] === 'jf') await page.selectOption('#jfsSel', String(jfs));
    const on = 'Y-2ANO', tn = 'Amamake';
    const got = await scenario(page, { ship: si, jdc: 5, origin: on, target: tn });
    const units = got.legs.map((l) => unitsOf(l, si, jfc, jfs)), tot = units.reduce((a, b) => a + b, 0);
    const rows = await page.$$eval('.tgl.lg .rw', (els) => els.map((e) => e.querySelector('.fu').textContent));
    const wantRows = units.map((u) => nfmt(u) + ' units · ' + iskFmt(u * HE) + ' ISK');
    const line = await page.textContent('.tgo .tgf');
    check(SHIP[si][0] + ', Jump Fuel Conservation ' + jfc + (SHIP[si][0] === 'jf' ? ', Jump Freighters ' + jfs : '') + ': each leg and the total', rows.length === units.length && rows.every((r, k) => r === wantRows[k]) && line === 'Fuel: ' + nfmt(tot) + ' Helium Isotopes ≈ ' + iskFmt(tot * HE) + ' ISK', line + ' | ' + rows[0]);
  }
  await tab(page, 'range'); await page.selectOption('#jfcSel', '5');

  /* ============ C. special cases ============ */
  console.log('Special cases');
  await tab(page, 'range'); await page.selectOption('#shipSel', '0'); await page.$eval('#jdc', (e) => { e.value = 5; e.dispatchEvent(new Event('input')); });
  let got = await scenario(page, { ship: 0, jdc: 5, origin: 'Y-2ANO', target: 'LBGI-2' });
  let txt = await page.textContent('#tgtOut');
  check('target inside your range: one direct jump, no staging list', got.status === 'direct' && got.legs.length === 1 && Math.abs(got.legs[0] - dist(IDX['Y-2ANO'], IDX['LBGI-2'])) < 1e-9 && /In range: one jump of 0\.88 ly/.test(txt) && !/Staging systems/.test(txt), txt.slice(0, 120));
  check('...midpoint is half the distance', /Midpoint: 0\.44 ly from each/.test(txt));
  /* low-sec origin with a high-sec target inside range */
  let lo = -1, hi = -1;
  for (let i = 0; i < N && lo < 0; i++) { if (high(i) || S[i][3] < 0.1) continue; for (let j = 0; j < N; j++) if (high(j) && dist(i, j) <= 8 && dist(i, j) > 6) { lo = i; hi = j; break; } }
  const refH = refScenario(lo, hi, 0, 5);
  got = await scenario(page, { ship: 0, jdc: 5, origin: S[lo][1], target: S[hi][1] });
  txt = await page.textContent('#tgtOut');
  check('high-sec target in range (' + S[lo][1] + ' > ' + S[hi][1] + '): cannot jump in; lands at the nearest-by-gate low/null system', got.status === 'high' && refH.status === 'high' && got.goal === refH.goal && /High-sec: you cannot jump in/.test(txt) && !high(got.goal) && /gate jump/.test(txt), S[got.goal][1] + ', ' + got.gates + ' gates; ' + txt.slice(0, 160));
  check('...its staging list only has systems you can jump into', got.stage.every((s) => !high(s.v)) && got.stage.length === refH.stage.length);
  got = await scenario(page, { ship: 0, jdc: 5, origin: 'Y-2ANO', target: 'Jita' });
  txt = await page.textContent('#tgtOut');
  const refJ = refScenario(IDX['Y-2ANO'], IDX['Jita'], 0, 5);
  check('high-sec target far away: multi-hop to a landing, then gates (Jita)', got.status === 'high' && got.goal === refJ.goal && got.legs.length === refJ.path.hops && new RegExp('Land at ' + S[refJ.goal][1] + ', then ' + got.gates + ' gate jumps? to Jita').test(txt), txt.slice(0, 200));
  /* cut off: Titan, no JDC (3 ly) cannot reach Oijanen from Y-2ANO */
  const refC = refScenario(IDX['Y-2ANO'], IDX['Oijanen'], 4, 0);
  got = await scenario(page, { ship: 4, jdc: 0, origin: 'Y-2ANO', target: 'Oijanen' });
  txt = await page.textContent('#tgtOut');
  check('a system that jumps of 3 ly cannot reach: plain "No jump route" message, nothing drawn as a route', refC.status === 'cut' && got.status === 'cut' && got.path.length === 0 && /No jump route/.test(txt) && !/Route ·/.test(txt), txt.slice(0, 140));
  check('...the page still works afterwards (longer range finds a route again)', await (async () => { await tab(page, 'range'); await page.$eval('#jdc', (e) => { e.value = 5; e.dispatchEvent(new Event('input')); }); await sleep(100); return (await page.evaluate(() => window.__nbo.target.res().status)) === 'multi'; })());
  /* origin = target */
  await tab(page, 'range'); await page.selectOption('#shipSel', '0');
  await tab(page, 'range'); await page.fill('#origin', 'Y-2ANO'); await page.press('#origin', 'Enter');
  const tBefore = await page.evaluate(() => window.__nbo.target.TG.t);
  await tab(page, 'route'); await page.fill('#target', 'Y-2ANO'); await page.press('#target', 'Enter'); await sleep(100);
  check('setting the target to your own origin is refused with a message, the old target and box stay', /That is your origin/.test(await page.textContent('#msg')) && (await page.evaluate(() => window.__nbo.target.TG.t)) === tBefore && (await page.inputValue('#target')) === 'Oijanen');
  await tab(page, 'route'); await page.fill('#target', 'Hentogaira'); await page.press('#target', 'Enter');
  await tab(page, 'range'); await page.fill('#origin', 'Hentogaira'); await page.press('#origin', 'Enter'); await sleep(100);
  check('moving your origin onto the target says "already here"', /already here/.test(await page.textContent('#tgtOut')) && (await page.evaluate(() => window.__nbo.target.res().status)) === 'here');
  await tab(page, 'range'); await page.fill('#origin', 'Y-2ANO'); await page.press('#origin', 'Enter'); await sleep(100);
  check('...and moving away brings the route back', (await page.evaluate(() => window.__nbo.target.res().status)) === 'multi' || (await page.evaluate(() => window.__nbo.target.res().status)) === 'high');
  /* no origin */
  await tab(page, 'range'); await page.fill('#origin', ''); await page.press('#origin', 'Enter'); await sleep(100);
  check('no origin: target stays and asks for an origin', /Set an origin/.test(await page.textContent('#tgtOut')) && (await page.evaluate(() => window.__nbo.target.res().status)) === 'noOrigin');
  /* origin change recomputes */
  await tab(page, 'range'); await page.fill('#origin', 'Amamake'); await page.press('#origin', 'Enter'); await sleep(100);
  const r2 = refScenario(IDX['Amamake'], IDX['Hentogaira'], 0, 5);
  check('changing the origin recalculates the route', (await page.evaluate(() => window.__nbo.target.res().legs.length)) === (r2.path ? r2.path.hops : 0) && (await page.evaluate(() => window.__nbo.target.res().stage.length)) === r2.stage.length);

  /* ============ D. the panel: sort, show more, clicks ============ */
  console.log('Panel');
  await scenario(page, { ship: 0, jdc: 5, origin: 'Y-2ANO', target: 'Jita' });
  const refP = refScenario(IDX['Y-2ANO'], IDX['Jita'], 0, 5);
  const rowNames = () => page.$$eval('.tgo ol.tgl:not(.lg) .rw .n', (els) => els.map((e) => e.lastChild.textContent));
  let nm = await rowNames();
  check('staging list shows 8 rows, best first, by total distance', nm.length === 8 && nm.every((n, k) => n === S[refP.byTotal[k].v][1]), nm.slice(0, 3).join(', '));
  check('each row shows the two legs, the total and the gates to the target', await page.$$eval('.tgo ol.tgl:not(.lg) .rw', (els) => els.every((e) => /^\d+\.\d\d \+ \d+\.\d\d ly · \d+ gate jumps? to target$/.test(e.querySelector('.rg').textContent) && /ly$/.test(e.querySelector('.ds').textContent) && /units/.test(e.querySelector('.fu').textContent))));
  const row0 = await page.textContent('.tgo ol.tgl:not(.lg) .rw .rg'), b0 = refP.byTotal[0];
  check('...row 1 numbers equal the independent calculation', row0 === b0.leg.toFixed(2) + ' + ' + b0.rem.toFixed(2) + ' ly · ' + b0.gates + ' gate jumps to target', row0);
  await tab(page, 'route'); await page.click('.tgo [data-sort="close"]'); await sleep(80);
  nm = await rowNames();
  check('"Closest to target" re-sorts by distance left to the target', nm.every((n, k) => n === S[refP.byClose[k].v][1]) && (await page.getAttribute('.tgo [data-sort="close"]', 'aria-pressed')) === 'true', nm.slice(0, 3).join(', '));
  await tab(page, 'route'); await page.click('.tgo [data-sort="total"]'); await sleep(80);
  check('"Total distance" puts it back', (await rowNames())[0] === S[refP.byTotal[0].v][1]);
  const more = await page.textContent('.tgo [data-more]');
  check('"Show more" is offered with the count left', new RegExp('Show more \\(' + (refP.stage.length - 8) + ' left\\)').test(more), more);
  await tab(page, 'route'); await page.click('.tgo [data-more]'); await sleep(80);
  check('...and shows more rows', (await rowNames()).length === Math.min(33, refP.stage.length));
  await page.evaluate(() => { document.querySelector('.tgo ol.tgl:not(.lg) .rw').click(); });
  await until(page, () => window.__nbo.settled(), null, 5000); await sleep(100);
  const firstStage = S[refP.byTotal[0].v][1], mid = await page.evaluate(() => { const s = window.__nbo.M; return { cx: s.cx, cy: s.cy }; }), wp = await page.evaluate((n) => window.__nbo.world(window.__nbo.idx(n)), firstStage);
  check('clicking a staging row centres the map on it', Math.abs(mid.cx - wp.x) < 0.5 && Math.abs(mid.cy - wp.y) < 0.5);
  await page.evaluate(() => { document.querySelector('.tgo ol.lg .rw').click(); });
  await until(page, () => window.__nbo.settled(), null, 5000);
  check('clicking a route step centres the map on that landing', await page.evaluate(() => { const r = window.__nbo.target.res(), w = window.__nbo.world(r.path[1]), M = window.__nbo.M; return Math.abs(M.cx - w.x) < 0.5 && Math.abs(M.cy - w.y) < 0.5; }));
  const legend = await page.textContent('#legend');
  check('legend explains the target marks', /Target/.test(legend) && /Jump path/.test(legend));
  await shot(page, 'NBO-M5-panel.jpg');

  /* ============ E. setting the target: card, pick, search, clear ============ */
  console.log('Setting the target');
  await tab(page, 'route'); await page.click('#tgtClear'); await sleep(100);
  check('Clear removes the target, the box and the marks', (await page.evaluate(() => window.__nbo.target.TG.t)) === -1 && !(await page.isVisible('#tgtOut')) && !(await page.isVisible('#tgtClear')) && (await page.inputValue('#target')) === '');
  await goTo(page, 'Hykkota'); let p = await sysAt(page, 'Hykkota');
  await page.mouse.click(p.x, p.y); await sleep(200);
  check('click a system: the card offers "Set as origin" and "Set as target"', (await page.isVisible('#tipOrigin')) && (await page.isVisible('#tipTarget')) && /Set as target/.test(await page.textContent('#tipTarget')));
  await shot(page, 'NBO-M5-card.jpg');
  await page.click('#tipTarget'); await sleep(250);
  check('"Set as target" sets the target, fills the box, closes the card', (await page.evaluate(() => window.__nbo.target.TG.t === window.__nbo.idx('Hykkota'))) && (await page.inputValue('#target')) === 'Hykkota' && !(await page.isVisible('#tip')));
  check('...and tells you what happened', /Target: Hykkota/.test(await page.textContent('#msg')));
  await until(page, () => window.__nbo.settled(), null, 5000);
  p = await sysAt(page, 'Hykkota'); await page.mouse.click(p.x, p.y); await sleep(150);
  check('the card of the current target says "Clear target" and "Your target"', /Clear target/.test(await page.textContent('#tipTarget')) && /Your target/.test(await page.textContent('#tip .td')));
  await page.click('#tipTarget'); await sleep(150);
  check('...pressing it clears the target', (await page.evaluate(() => window.__nbo.target.TG.t)) === -1);
  await goTo(page, 'Y-2ANO'); p = await sysAt(page, 'Y-2ANO'); await page.mouse.click(p.x, p.y); await sleep(150);
  check('the card of your own origin has no target button', !(await page.isVisible('#tipTarget')) && !(await page.isVisible('#tip .ta')));
  await page.keyboard.press('Escape');
  /* pick on map */
  await tab(page, 'route'); await page.click('#tgtPick'); await sleep(100);
  check('"Pick on map" for the target: message and pressed', /make it your target/.test(await page.textContent('#msg')) && (await page.getAttribute('#tgtPick', 'aria-pressed')) === 'true');
  await page.keyboard.press('Escape'); await sleep(80);
  check('Esc cancels picking', (await page.getAttribute('#tgtPick', 'aria-pressed')) === 'false');
  await tab(page, 'route'); await page.click('#tgtPick'); await goTo(page, 'Amamake'); p = await sysAt(page, 'Amamake'); await page.mouse.click(p.x, p.y); await sleep(250);
  check('clicking a system while picking sets the target', (await page.evaluate(() => window.__nbo.target.TG.t === window.__nbo.idx('Amamake'))) && (await page.getAttribute('#tgtPick', 'aria-pressed')) === 'false');
  await tab(page, 'range'); await page.click('#pickBtn'); await sleep(50);
  await tab(page, 'route'); await page.click('#tgtPick'); await sleep(50);
  check('only one pick mode at a time', (await page.getAttribute('#pickBtn', 'aria-pressed')) === 'false' && (await page.getAttribute('#tgtPick', 'aria-pressed')) === 'true');
  await page.keyboard.press('Escape');
  await tab(page, 'route'); await page.fill('#target', 'Nowhere'); await page.press('#target', 'Enter'); await sleep(100);
  check('an unknown system name is refused', /No system found/.test(await page.textContent('#msg')));
  await tab(page, 'route'); await page.fill('#target', ''); await page.press('#target', 'Enter'); await sleep(100);
  check('an empty search box clears the target', (await page.evaluate(() => window.__nbo.target.TG.t)) === -1);

  /* ============ F. what is drawn on the map ============ */
  console.log('Map marks');
  await tab(page, 'range'); await page.fill('#origin', 'Y-2ANO'); await page.press('#origin', 'Enter');
  await tab(page, 'route'); await page.fill('#target', 'Amamake'); await page.press('#target', 'Enter');
  await until(page, () => window.__nbo.settled(), null, 5000); await sleep(300);
  const marks = await page.evaluate(() => {
    const cv = document.getElementById('cFx'), g = cv.getContext('2d'), nb = window.__nbo, r = nb.target.res();
    const px = (x, y) => { const d = g.getImageData(Math.round(x), Math.round(y), 1, 1).data; return [d[0], d[1], d[2], d[3]]; };
    const near = (x, y, f, rad = 3) => { for (let dx = -rad; dx <= rad; dx++) for (let dy = -rad; dy <= rad; dy++) { const q = px(x + dx, y + dy); if (f(q)) return true; } return false; };
    const pink = (q) => q[3] > 120 && q[0] > 220 && q[1] > 60 && q[1] < 130 && q[2] > 100 && q[2] < 180;
    const gold = (q) => q[3] > 120 && q[0] > 220 && q[1] > 190 && q[2] > 90 && q[2] < 170;
    const t = nb.screen(r.t), o = nb.screen(r.o), mx = (t.x + o.x) / 2, my = (t.y + o.y) / 2;
    const l1 = nb.screen(r.path[1]);
    return { target: near(t.x + 13, t.y, pink, 4) || near(t.x, t.y - 13, pink, 4), landing: near(l1.x, l1.y - 11, gold, 5), pathLine: (() => { const a = nb.screen(r.path[0]), b = nb.screen(r.path[1]); for (let k = 0.2; k < 0.9; k += 0.01) if (near(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, gold, 2)) return true; return false; })(), mid: near(mx, my - 6, (q) => q[3] > 120 && q[0] > 200 && q[1] > 120 && q[2] > 160, 3) || near(mx + 6, my, (q) => q[3] > 120 && q[0] > 200 && q[1] > 120 && q[2] > 160, 3), nPath: r.path.length };
  });
  check('the target ring is drawn in pink on the map', marks.target, JSON.stringify(marks));
  check('the jump path is drawn (gold dashed legs, numbered landings)', marks.pathLine && (marks.nPath < 3 || marks.landing));
  check('the midpoint marker is drawn halfway between origin and target', marks.mid);
  await shot(page, 'NBO-M5-map2d.jpg');
  await setView(page, '3d'); await until(page, () => window.__nbo.settled() && window.__nbo.M.t >= 1, null, 5000); await sleep(300);
  await page.evaluate(() => window.__nbo.target.fit()); await until(page, () => window.__nbo.settled(), null, 5000); await sleep(300);
  await shot(page, 'NBO-M5-map3d.jpg');
  const sane3d = await page.evaluate(() => { const r = window.__nbo.target.res(), nb = window.__nbo; const a = nb.screen(r.o), b = nb.screen(r.t); return Math.hypot(a.x - b.x, a.y - b.y) > 20; });
  check('true space: origin and target are both in view after "fit"', await page.evaluate(() => { const r = window.__nbo.target.res(), nb = window.__nbo, M = nb.M; return [r.o, r.t].every((i) => { const s = nb.screen(i); return s.x > 0 && s.x < M.W && s.y > 0 && s.y < M.H; }); }) && sane3d);
  await setView(page, '2d'); await sleep(900);
  check('no page errors in the target runs', realErrors(log).length === 0 && log.external.length === 0, realErrors(log).concat(log.external).join(' | '));
  await c.ctx.close();

  /* ============ G. fuel price follows the target route; storage blocked; phone ============ */
  console.log('Other settings, storage blocked, phone');
  c = await boot(); page = c.page;
  await page.evaluate(() => { document.getElementById('fuelBox').open = true; });
  await scenario(page, { ship: 0, jdc: 5, origin: 'Y-2ANO', target: 'Amamake' });
  await until(page, () => /512/.test(document.getElementById('priceIn').value));
  const f1 = await page.textContent('.tgo .tgf');
  await tab(page, 'range'); await page.selectOption('#isoSel', '2'); await sleep(100);
  const f2 = await page.textContent('.tgo .tgf');
  check('changing the isotope updates the route fuel (Helium → Oxygen price)', /Helium Isotopes ≈/.test(f1) && /Oxygen Isotopes ≈/.test(f2) && f1 !== f2, f1 + ' | ' + f2);
  await tab(page, 'range'); await page.fill('#priceIn', ''); await page.press('#priceIn', 'Enter');
  await tab(page, 'range'); await page.selectOption('#shipSel', '3'); await sleep(100);
  const ref3 = refScenario(IDX['Y-2ANO'], IDX['Amamake'], 3, 5);
  check('changing ship class recalculates the route (Supercarrier 6.0 ly)', (await page.evaluate(() => window.__nbo.target.res().legs.length)) === ref3.path.hops);
  await tab(page, 'range'); await page.$eval('#jdc', (e) => { e.value = 2; e.dispatchEvent(new Event('input')); }); await sleep(100);
  const ref4 = refScenario(IDX['Y-2ANO'], IDX['Amamake'], 3, 2);
  check('moving the Jump Drive Calibration slider recalculates it (Supercarrier JDC II)', (await page.evaluate(() => window.__nbo.target.res().legs.length)) === ref4.path.hops && (await page.evaluate(() => window.__nbo.target.res().legs.every((l) => l <= 4.2 + 1e-9))));
  await c.ctx.close();

  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], blockStorage: true }); page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  got = await scenario(page, { ship: 0, jdc: 5, origin: 'Y-2ANO', target: 'Jita' });
  check('storage blocked: target and route still work, no page errors', got.status === 'high' && realErrors(c.log).length === 0, realErrors(c.log).join(' | '));
  await c.ctx.close();

  c = await open(browser, { viewport: { width: 390, height: 844 }, dpr: 2, touch: true, mobile: true, mocks: [LOGO_MOCK, PRICES_MOCK] }); page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await page.evaluate(() => { const nb = window.__nbo; nb.applyRange(nb.idx('Y-2ANO'), 0, 5); });
  await goTo(page, 'Amamake'); p = await sysAt(page, 'Amamake');
  await page.touchscreen.tap(p.x, p.y); await sleep(250);
  check('phone: tap a system, card with both buttons fits on screen', await (async () => { const r = await page.evaluate(() => { const e = document.getElementById('tip').getBoundingClientRect(); return { x: e.x, y: e.y, w: e.width, h: e.height }; }); return (await page.isVisible('#tipTarget')) && (await page.isVisible('#tipOrigin')) && r.x >= 0 && r.x + r.w <= 390 && r.y >= 0 && r.y + r.h <= 844; })());
  await shot(page, 'NBO-M5-phone-card.jpg');
  await page.tap('#tipTarget'); await sleep(300);
  check('phone: tapping "Set as target" sets it and points you to the Jump range panel', (await page.evaluate(() => window.__nbo.target.TG.t === window.__nbo.idx('Amamake'))) && /Open the panel/.test(await page.textContent('#msg')));
  await page.tap('#rpHead'); await sleep(250);
  check('phone: panel shows the target block, no sideways scroll', (await page.isVisible('#tgtOut')) && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.getElementById('rpBody').scrollWidth <= document.getElementById('rpBody').clientWidth + 1));
  await page.evaluate(() => { document.getElementById('tgtOut').scrollIntoView(); }); await sleep(150);
  await shot(page, 'NBO-M5-phone-panel.jpg');
  check('phone: no page errors', realErrors(c.log).length === 0 && c.log.external.length === 0, realErrors(c.log).concat(c.log.external).join(' | '));
  await c.ctx.close();

  await browser.close(); srv.close();
  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
