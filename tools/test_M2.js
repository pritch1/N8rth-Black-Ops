/* M2 acceptance test: jump range checked against an independent calculation from data/universe.json.
   Run: node tools/test_M2.js */
const { setView, chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const path = require('path'), fs = require('fs');
const SHOTS = process.env.SHOTS || path.join(__dirname, '..', 'dist', 'shots2');
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const settle = (page) => page.waitForFunction(() => window.__nbo.settled(), null, { timeout: 6000 });

/* ---- independent reference: plain distance maths, written separately from the page code ---- */
const U = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'universe.json'), 'utf8'));
const S = U.systems; /* [id, name, regionIdx, security, x, y, z, u, v] */
const byName = new Map(S.map((s, i) => [s[1].toLowerCase(), i]));
const SHIP_IDS = ['blops', 'carrier', 'dread', 'super', 'titan', 'fax', 'jf'];
const BASE = { blops: 4, carrier: 3.5, dread: 3.5, super: 3, titan: 3, fax: 3.5, jf: 5 };
const dist = (a, b) => Math.hypot(S[a][4] - S[b][4], S[a][5] - S[b][5], S[a][6] - S[b][6]);
function expected(o, ship, jdc) {
  const R = BASE[ship] * (1 + 0.2 * jdc), inR = [], high = [];
  for (let i = 0; i < S.length; i++) {
    if (i === o) continue;
    if (dist(o, i) <= R + 1e-9) (S[i][3] >= 0.45 ? high : inR).push(i);
  }
  return { inR, high };
}
const same = (a, b) => a.length === b.length && a.every((v, k) => v === b[k]);
const idx = (n) => byName.get(n.toLowerCase());

(async () => {
  const { srv, url } = await serve();
  const browser = await chromium.launch();
  try {
    console.log('Desktop 1280x800');
    const { ctx, page, log } = await open(browser, { dpr: 2, mocks: [LOGO_MOCK, PRICES_MOCK] });
    await page.goto(url); await page.waitForFunction(() => window.__nbo); await sleep(250);
    const setJdc = (v) => page.evaluate((x) => { const e = document.getElementById('jdc'); e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); }, v);
    const setShip = (k) => page.selectOption('#shipSel', String(k));
    const setOrigin = async (name) => { await page.fill('#origin', name); await page.press('#origin', 'Enter'); await settle(page); };

    /* 1. the numbers from the acceptance list */
    const rangeText = async () => (await page.textContent('#rangeBig')).trim();
    const nums = {};
    for (let k = 0; k < 7; k++) { await setShip(k); nums[SHIP_IDS[k]] = await rangeText(); }
    check('JDC V: Black Ops 8.0, Carrier 7.0, Super 6.0, Titan 6.0, Jump Freighter 10.0 ly',
      nums.blops === '8.0 ly' && nums.carrier === '7.0 ly' && nums.super === '6.0 ly' && nums.titan === '6.0 ly' && nums.jf === '10.0 ly', JSON.stringify(nums));
    check('JDC V: Dreadnought 7.0, FAX 7.0 ly', nums.dread === '7.0 ly' && nums.fax === '7.0 ly');
    await setShip(0); await setJdc(3);
    check('+20% per level: Black Ops at JDC III = 6.4 ly', (await rangeText()) === '6.4 ly' && /III/.test(await page.textContent('#jdcOut')), await page.textContent('#jdcOut'));
    await setJdc(5);
    check('Black Ops is the default class', await page.evaluate(() => __nbo.RG.ship === 0 && __nbo.RG.jdc === 5));

    /* 2. every class x every JDC level x several origins equals the independent calculation */
    const origins = ['Jita', 'Y-2ANO', '1DQ1-A', 'Tanoo', 'Amamake', 'Rens'].filter((n) => idx(n) !== undefined);
    let combos = 0, bad = [], highsecLeak = 0, selfIncluded = 0;
    for (const on of origins) {
      const o = idx(on);
      for (let sh = 0; sh < 7; sh++) for (let j = 0; j <= 5; j++) {
        const got = await page.evaluate(([o, sh, j]) => { __nbo.applyRange(o, sh, j); return { set: __nbo.rangeSet(), hollow: Array.from(__nbo.RG.hollow).reduce((a, v, i) => (v ? a.concat(i) : a), []) }; }, [o, sh, j]);
        const exp = expected(o, SHIP_IDS[sh], j); combos++;
        if (!same(got.set, exp.inR) || !same(got.hollow, exp.high)) bad.push(on + '/' + SHIP_IDS[sh] + '/' + j);
        highsecLeak += got.set.filter((i) => S[i][3] >= 0.45).length;
        selfIncluded += got.set.includes(o) ? 1 : 0;
      }
    }
    check('in-range sets match the independent calculation (' + combos + ' combinations)', bad.length === 0, bad.slice(0, 4).join(', '));
    check('high-sec is never counted as a destination', highsecLeak === 0);
    check('the origin is never listed as its own destination', selfIncluded === 0);
    await page.evaluate(() => __nbo.applyRange(-1, 0, 5));

    /* 3. origin by search, list, count equals highlight, show more */
    const o1 = idx('Y-2ANO'), exp1 = expected(o1, 'blops', 5);
    await setOrigin('Y-2ANO');
    await page.waitForFunction(() => __nbo.M.draws > 0); await sleep(150);
    const c1 = await page.evaluate(() => ({ n: +document.getElementById('rpCount').dataset.n, glow: __nbo.RG.glowCount, rows: document.querySelectorAll('#rpList .rw').length, more: !document.getElementById('rpMore').hidden, ori: document.getElementById('origin').value }));
    check('origin by search sets the origin and fits the view to the range', c1.ori === 'Y-2ANO' && c1.n === exp1.inR.length, 'in range: ' + c1.n);
    check('list count equals highlighted (glowing) count', c1.n === c1.glow && c1.glow === exp1.inR.length, c1.n + ' = ' + c1.glow);
    check('list shows 15 rows first with a "Show more" button', c1.rows === Math.min(15, c1.n) && (c1.n <= 15 || c1.more));
    for (let k = 0; k < 40 && !(await page.evaluate(() => document.getElementById('rpMore').hidden)); k++) await page.click('#rpMore');
    const allRows = await page.$$eval('#rpList .rw', (els) => els.map((e) => +e.dataset.i));
    check('"Show more" reaches every system, sorted nearest first', allRows.length === exp1.inR.length && same(allRows.slice().sort((a, b) => a - b), exp1.inR) &&
      allRows.every((v, k) => k === 0 || dist(o1, allRows[k - 1]) <= dist(o1, v) + 1e-9));
    check('no high-sec system appears in the list', allRows.every((i) => S[i][3] < 0.45));

    /* 4. filter by system name and by region name */
    const region = U.regions[S[exp1.inR[0]][2]];
    await page.fill('#rpFilter', region.toLowerCase()); await sleep(100);
    for (let k = 0; k < 40 && !(await page.evaluate(() => document.getElementById('rpMore').hidden)); k++) await page.click('#rpMore');
    const fr = await page.$$eval('#rpList .rw', (els) => els.map((e) => +e.dataset.i));
    const expRegion = exp1.inR.filter((i) => U.regions[S[i][2]].toLowerCase().includes(region.toLowerCase()) || S[i][1].toLowerCase().includes(region.toLowerCase()));
    check('filter works on region names ("' + region + '")', fr.length === expRegion.length && fr.length > 0 && fr.every((i) => U.regions[S[i][2]].toLowerCase().includes(region.toLowerCase()) || S[i][1].toLowerCase().includes(region.toLowerCase())), fr.length + ' rows');
    const part = S[exp1.inR[Math.min(5, exp1.inR.length - 1)]][1].slice(0, 3).toLowerCase();
    await page.fill('#rpFilter', part); await sleep(100);
    for (let k = 0; k < 40 && !(await page.evaluate(() => document.getElementById('rpMore').hidden)); k++) await page.click('#rpMore');
    const fn = await page.$$eval('#rpList .rw', (els) => els.map((e) => +e.dataset.i));
    const expName = exp1.inR.filter((i) => S[i][1].toLowerCase().includes(part) || U.regions[S[i][2]].toLowerCase().includes(part));
    check('filter works on system names ("' + part + '")', same(fn.slice().sort((a, b) => a - b), expName) && fn.length > 0, fn.length + ' rows');
    await page.fill('#rpFilter', '');

    /* 5. hide out-of-range */
    await page.check('#hideOut'); await sleep(150);
    const hv = await page.evaluate(() => ({ vis: __nbo.visCount(), n: __nbo.RG.count, h: __nbo.RG.highCount }));
    check('"Hide out-of-range" keeps only origin + in-range + high-sec in range', hv.vis === hv.n + hv.h + 1, hv.vis + ' visible');
    await page.uncheck('#hideOut'); await sleep(100);
    check('turning it off shows every system again', (await page.evaluate(() => __nbo.visCount())) === S.length);

    /* 6. all-classes overlay: each system takes the colour of the shortest-range group that reaches it */
    await page.check('#allCls'); await sleep(150);
    const tiers = await page.evaluate(() => Array.from(__nbo.RG.tier));
    const gr = [3, 3.5, 4, 5].map((b) => b * 2);
    let tierBad = 0;
    for (let i = 0; i < S.length; i++) {
      let t = -1; if (i !== o1 && S[i][3] < 0.45) { const d = dist(o1, i); for (let g = 0; g < 4; g++) if (d <= gr[g] + 1e-9) { t = g; break; } }
      if (tiers[i] !== t) tierBad++;
    }
    const legendTxt = await page.textContent('#legend');
    check('overlay tiers match the distances; legend names all four groups', tierBad === 0 && /Supercarrier/.test(legendTxt) && /Carrier/.test(legendTxt) && /Black Ops/.test(legendTxt) && /Jump Freighter/.test(legendTxt), tierBad + ' differences');
    await page.screenshot({ path: path.join(SHOTS, '3-desktop-2D-all-classes.png') });
    await page.uncheck('#allCls');

    /* 6b. screenshots: 2D glow and true-space circle */
    await page.click('#rpZoom'); await settle(page); await sleep(200);
    await page.screenshot({ path: path.join(SHOTS, '1-desktop-2D-range-glow.png') });
    await setView(page, '3d'); await settle(page); await page.click('#rpZoom'); await settle(page); await sleep(250);
    await page.screenshot({ path: path.join(SHOTS, '2-desktop-true-space-circle.png') });
    const circ = await page.evaluate(() => {
      const M = __nbo.M, o = __nbo.screen(__nbo.RG.origin), R = __nbo.RG.range * M.scale * M.dpr, cv = document.getElementById('cMain'), c = cv.getContext('2d');
      let hits = 0;
      for (let a = 0; a < 360; a += 3) { const x = Math.round(o.x * M.dpr + Math.cos(a * Math.PI / 180) * R), y = Math.round(o.y * M.dpr + Math.sin(a * Math.PI / 180) * R); if (x < 3 || y < 3 || x > cv.width - 4 || y > cv.height - 4) continue; const d = c.getImageData(x - 2, y - 2, 5, 5).data; for (let k = 0; k < d.length; k += 4) if (d[k + 1] > 140 && d[k] < 130 && d[k + 2] < 170) { hits++; break; } }
      return hits;
    });
    check('true-space mode draws the range circle (pixels found along the circle)', circ > 20, circ + ' of 120 sample points on the circle');
    await setView(page, '2d'); await settle(page);

    /* 7. tooltip shows distance and in/out of range */
    const nearIn = exp1.inR[3], far = S.findIndex((s, i) => dist(o1, i) > 25 && s[3] < 0.45);
    const hover = async (i) => {
      await page.fill('#q', S[i][1]); await page.press('#q', 'Enter'); await settle(page);
      const sc = await page.evaluate((i) => __nbo.screen(i), i), box = await page.locator('#stage').boundingBox();
      await page.mouse.move(box.x + 5, box.y + box.height - 5); await page.mouse.move(box.x + sc.x + 1, box.y + sc.y + 1);
      await page.waitForSelector('#tip:not([hidden])'); return page.textContent('#tip .td');
    };
    const tIn = await hover(nearIn), tOut = await hover(far), tO = await hover(o1);
    check('tooltip: distance + "in range" / "out of range" / "Your origin"', /ly from origin · in range$/.test(tIn) && /ly from origin · out of range$/.test(tOut) && /Your origin/.test(tO), [tIn, tOut, tO].join(' | '));

    /* 8. pick origin on the map; Esc cancels */
    await page.fill('#q', 'Jita'); await page.press('#q', 'Enter'); await settle(page);
    await page.click('#pickBtn');
    check('"Pick on map" arms the crosshair', await page.evaluate(() => __nbo.RG.pick && document.getElementById('stage').classList.contains('pick')));
    await page.keyboard.press('Escape');
    check('Esc cancels picking', await page.evaluate(() => !__nbo.RG.pick));
    await page.click('#pickBtn');
    const per = idx('Perimeter'), sp = await page.evaluate((i) => __nbo.screen(i), per), bx = await page.locator('#stage').boundingBox();
    await page.mouse.click(bx.x + sp.x, bx.y + sp.y); await sleep(200);
    const pk = await page.evaluate(() => ({ name: document.getElementById('origin').value, pick: __nbo.RG.pick, o: __nbo.RG.origin }));
    check('clicking a system while picking sets it as origin and ends picking', pk.name === 'Perimeter' && pk.o === per && !pk.pick);
    check('picked origin gives the right in-range list (high-sec origin allowed)', same(await page.evaluate(() => __nbo.rangeSet()), expected(per, 'blops', 5).inR));
    await page.click('#pickBtn');
    const free = await page.evaluate(() => { const M = __nbo.M; for (const [fx, fy] of [[0.9, 0.2], [0.85, 0.8], [0.7, 0.15], [0.95, 0.5], [0.6, 0.9]]) { const x = fx * M.W, y = fy * M.H; let ok = true; for (let i = 0; i < __nbo.N; i++) { const s = __nbo.screen(i); if (Math.abs(s.x - x) < 30 && Math.abs(s.y - y) < 30) { ok = false; break; } } if (ok) return { x, y }; } return null; });
    await page.mouse.click(bx.x + free.x, bx.y + free.y); await sleep(150);
    check('clicking empty space while picking keeps picking and says so', (await page.evaluate(() => __nbo.RG.pick)) && /Click right on a system/.test(await page.textContent('#msg')));
    await page.keyboard.press('Escape');

    /* 9. hollow high-sec picture: pick an origin with high-sec close by for the screenshot */
    const hollowOrigin = ['Amamake', 'Rens', 'Perimeter'].map(idx).find((i) => i !== undefined && expected(i, 'blops', 5).high.length > 5);
    await setOrigin(S[hollowOrigin][1]); await page.click('#rpZoom'); await settle(page); await sleep(200);
    await page.fill('#q', ''); await sleep(3500); /* let the last toast fade before the picture */
    await page.screenshot({ path: path.join(SHOTS, '4-desktop-hollow-highsec.png') });
    const hexp = expected(hollowOrigin, 'blops', 5), hh = hexp.high[0];
    const hsc = await page.evaluate((i) => { __nbo.M.hover = -1; return i; }, hh);
    await page.fill('#q', S[hh][1]); await page.press('#q', 'Enter'); await settle(page);
    const hp = await page.evaluate((i) => __nbo.screen(i), hh), hb = await page.locator('#stage').boundingBox();
    await page.mouse.move(hb.x + 5, hb.y + hb.height - 5); await page.mouse.move(hb.x + hp.x + 1, hb.y + hp.y + 1);
    await page.waitForSelector('#tip:not([hidden])');
    const tH = await page.textContent('#tip .td');
    check('tooltip: high-sec in range says it cannot be jumped to', /in range, but high-sec: cannot jump/.test(tH), tH);
    const hollowNow = await page.evaluate(() => Array.from(__nbo.RG.hollow).reduce((a, v) => a + v, 0));
    check('hollow high-sec count matches the independent calculation', hollowNow === hexp.high.length && hollowNow > 5, hollowNow + ' high-sec in range');

    /* 10. heaviest case frame rate: overlay on + origin set, panning (1x screen, headless software drawing) */
    const pf = await open(browser, { dpr: 1, mocks: [LOGO_MOCK, PRICES_MOCK] });
    await pf.page.goto(url); await pf.page.waitForFunction(() => window.__nbo); await sleep(250);
    await pf.page.evaluate((o) => { __nbo.applyRange(o, 6, 5); const e = document.getElementById('allCls'); e.checked = true; e.dispatchEvent(new Event('change', { bubbles: true })); }, idx('Y-2ANO'));
    await sleep(200);
    const pan = () => pf.page.evaluate(async () => {
      const st = document.getElementById('stage'), rc = st.getBoundingClientRect();
      const ev = (t, x, y) => st.dispatchEvent(new PointerEvent(t, { pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1 }));
      const fr = []; let last = performance.now(), run = true; const loop = (n) => { fr.push(n - last); last = n; if (run) requestAnimationFrame(loop); }; requestAnimationFrame(loop);
      ev('pointerdown', rc.left + 700, rc.top + 300);
      for (let k = 0; k < 90; k++) { ev('pointermove', rc.left + 700 + k * 3, rc.top + 300 + k * 2); await new Promise((q) => requestAnimationFrame(q)); }
      ev('pointerup', rc.left + 900, rc.top + 480); run = false; fr.shift(); fr.sort((a, b) => a - b); return fr[fr.length >> 1];
    });
    const runs = [await pan(), await pan(), await pan()], fps = Math.min(...runs); /* the best of three: it measures the page, and another program on this computer can only make a run slower */
    console.log('  info  panning with range + overlay on, whole universe, 1x screen: ' + fps.toFixed(1) + ' ms per frame');
    check('panning with range + overlay stays smooth (headless, no GPU)', fps < 20, runs.map((x) => x.toFixed(1)).join(', ') + ' ms per frame');
    await pf.ctx.close();

    check('desktop: no page/console errors', log.errors.length === 0, log.errors.join(' | '));
    check('desktop: no outside requests except the logo image', log.external.length === 0, log.external.join(' | '));
    await ctx.close();

    /* ---------- phone ---------- */
    console.log('Phone 390x844');
    const ph = await open(browser, { viewport: { width: 390, height: 844 }, dpr: 2, touch: true, mobile: true, mocks: [LOGO_MOCK, PRICES_MOCK] });
    await ph.page.goto(url); await ph.page.waitForFunction(() => window.__nbo); await sleep(300);
    const p0 = await ph.page.evaluate(() => { const b = document.getElementById('rpBody'), p = document.getElementById('rangePanel').getBoundingClientRect(); return { collapsed: b.hidden, inside: p.left >= 0 && p.right <= innerWidth + 0.5 && p.bottom <= innerHeight + 0.5, overflow: document.documentElement.scrollWidth > innerWidth + 1 }; });
    check('phone: range panel starts collapsed at the bottom, inside the screen', p0.collapsed && p0.inside && !p0.overflow);
    await ph.page.tap('#rpHead'); await sleep(150);
    await ph.page.fill('#origin', 'Y-2ANO'); await ph.page.press('#origin', 'Enter'); await settle(ph.page); await sleep(300);
    const p1 = await ph.page.evaluate(() => { const p = document.getElementById('rangePanel').getBoundingClientRect(); return { open: !document.getElementById('rpBody').hidden, n: +document.getElementById('rpCount').dataset.n, fits: p.top >= 0 && p.bottom <= innerHeight + 0.5, overflow: document.documentElement.scrollWidth > innerWidth + 1 }; });
    check('phone: panel opens, origin works, panel fits the screen', p1.open && p1.n === exp1.inR.length && p1.fits && !p1.overflow, 'in range: ' + p1.n);
    await ph.page.screenshot({ path: path.join(SHOTS, '5-phone-range-open.png') });
    await ph.page.tap('#rpHead'); await sleep(200);
    await ph.page.screenshot({ path: path.join(SHOTS, '6-phone-range-collapsed.png') });
    check('phone: no page/console errors', ph.log.errors.length === 0, ph.log.errors.join(' | '));
    await ph.ctx.close();
  } catch (e) {
    check('test run completed without a crash', false, e.stack || e.message);
  } finally {
    await browser.close(); srv.close();
  }
  process.exit(summary() ? 0 : 1);
})();
