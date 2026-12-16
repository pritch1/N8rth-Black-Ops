/* M1 acceptance test (headless Chromium, no real network). Run: node tools/test_M1.js */
const { setView, chromium, serve, open, check, summary, LOGO_MOCK } = require('./harness');
const path = require('path'), fs = require('fs');
const SHOTS = process.env.SHOTS || path.join(__dirname, '..', 'dist', 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const VER = fs.readFileSync(path.join(__dirname, '..', 'VERSION'), 'utf8').trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const settle = (page) => page.waitForFunction(() => window.__nbo.settled(), null, { timeout: 5000 });

(async () => {
  const { srv, url } = await serve();
  const browser = await chromium.launch();
  try {
    /* ---------- desktop ---------- */
    console.log('Desktop 1280x800');
    const { ctx, page, log } = await open(browser, { dpr: 2, mocks: [LOGO_MOCK] });
    await page.goto(url); await page.waitForFunction(() => window.__nbo);
    check('tab title is just the name (v0.17.18: version only in the header)', (await page.title()) === 'NØRTH-BLACK-OPS', await page.title());
    check('tab icon is the NØRTH logo', /images\.evetech\.net\/corporations\/98335809\/logo/.test(await page.getAttribute('link[rel=icon]', 'href')));
    check('header chip shows version', (await page.textContent('#verBtn')) === 'v' + VER);
    const d = await page.evaluate(() => ({ N: __nbo.N, G: __nbo.G, R: __nbo.R, mode: __nbo.M.mode, inView: __nbo.allInView(), pressed: document.getElementById('m2d').getAttribute('aria-pressed') }));
    check('5,432 systems / 6,888 gates / 69 regions', d.N === 5432 && d.G === 6888 && d.R === 69, d.N + '/' + d.G + '/' + d.R);
    check('whole universe visible on load', d.inView);
    check('2D schematic is the default', d.mode === '2d' && d.pressed === 'true');
    await sleep(150);
    await page.screenshot({ path: path.join(SHOTS, '1-desktop-2D-universe.png') });

    /* orientation numbers (informational: the real check is by an EVE player) */
    const orient = async (tag) => {
      const o = await page.evaluate(() => { const c = (n) => __nbo.regionCenter(n); return { dek: c('Deklein'), del: c('Delve'), cat: c('Catch'), jita: __nbo.screen(__nbo.idx('Jita')) }; });
      console.log('  info  ' + tag + ' screen y (smaller = further north): Deklein ' + o.dek.y.toFixed(0) + ', Jita ' + o.jita.y.toFixed(0) + ', Delve ' + o.del.y.toFixed(0) + ', Catch ' + o.cat.y.toFixed(0) + ' | x (smaller = further west): Catch ' + o.cat.x.toFixed(0) + ', Jita ' + o.jita.x.toFixed(0));
      return o;
    };
    const o2 = await orient('2D');

    /* tooltip on hover (zoomed in so neighbours are apart) */
    await page.fill('#q', 'Jita'); await page.press('#q', 'Enter'); await settle(page);
    const j = await page.evaluate(() => { const i = __nbo.idx('Jita'); return { s: __nbo.screen(i), w: __nbo.world(i), cx: __nbo.M.cx, cy: __nbo.M.cy, scale: __nbo.M.scale, W: __nbo.M.W, H: __nbo.M.H }; });
    check('search centres on Jita', Math.abs(j.cx - j.w.x) < 0.01 && Math.abs(j.cy - j.w.y) < 0.01 && j.scale >= 79, 'scale ' + j.scale.toFixed(0) + ' px/ly');
    const box = await page.locator('#stage').boundingBox();
    await page.mouse.move(box.x + j.s.x + 2, box.y + j.s.y + 2);
    await page.waitForSelector('#tip:not([hidden])');
    const tip = await page.evaluate(() => ({ n: document.querySelector('#tip .tn').textContent, r: document.querySelector('#tip .tr').textContent, s: document.querySelector('#tip .ts span').textContent }));
    check('tooltip shows name, region, security', tip.n === 'Jita' && tip.r === 'The Forge' && /Security 0\.9/.test(tip.s), JSON.stringify(tip));
    await sleep(2800);
    await page.screenshot({ path: path.join(SHOTS, '2-desktop-2D-zoomed-Jita.png') });
    await page.mouse.move(box.x + 5, box.y + 5);
    check('tooltip hides off a system', await page.evaluate(() => document.getElementById('tip').hidden));

    /* search variants */
    await page.fill('#q', 'amarr'); await page.press('#q', 'Enter'); await settle(page);
    const am = await page.evaluate(() => ({ cx: __nbo.M.cx, cy: __nbo.M.cy, w: __nbo.world(__nbo.idx('Amarr')), q: document.getElementById('q').value }));
    check('search is case-insensitive and moves the view', Math.abs(am.cx - am.w.x) < 0.01 && Math.abs(am.cy - am.w.y) < 0.01 && am.q === 'Amarr');
    await page.fill('#q', 'Zzzzqq'); await page.press('#q', 'Enter'); await sleep(250);
    check('unknown system gives a message', /No system found/.test(await page.textContent('#msg')));

    /* every system can be found by its exact name; suggestion list holds all of them */
    const all = await page.evaluate(() => { let bad = 0; for (let i = 0; i < __nbo.N; i++) if (__nbo.find(__nbo.name(i)) !== i) bad++; return { bad, opts: document.querySelectorAll('#sysList option').length }; });
    check('search finds all 5,432 systems by name', all.bad === 0 && all.opts === 5432, all.bad + ' misses, ' + all.opts + ' suggestions');
    await page.evaluate(() => { const q = document.getElementById('q'); q.value = 'Rens'; q.dispatchEvent(new InputEvent('input', { inputType: 'insertReplacementText', bubbles: true })); });
    await settle(page);
    check('picking a suggestion jumps to the system', await page.evaluate(() => { const w = __nbo.world(__nbo.idx('Rens')); return Math.abs(__nbo.M.cx - w.x) < 0.01 && Math.abs(__nbo.M.cy - w.y) < 0.01; }));

    /* wheel zoom + drag pan */
    const before = await page.evaluate(() => ({ s: __nbo.M.scale, cx: __nbo.M.cx, cy: __nbo.M.cy }));
    await page.mouse.move(box.x + 600, box.y + 400); await page.mouse.wheel(0, -400); await sleep(100);
    const afterZ = await page.evaluate(() => __nbo.M.scale);
    check('wheel zooms in', afterZ > before.s * 1.3, before.s.toFixed(0) + ' -> ' + afterZ.toFixed(0));
    await page.mouse.move(box.x + 600, box.y + 400); await page.mouse.down(); await page.mouse.move(box.x + 700, box.y + 460, { steps: 6 }); await page.mouse.up(); await sleep(100);
    const afterP = await page.evaluate(() => ({ cx: __nbo.M.cx, cy: __nbo.M.cy }));
    check('drag pans the map', Math.abs(afterP.cx - before.cx) > 0.2 || Math.abs(afterP.cy - before.cy) > 0.2);

    /* synthetic two-finger pinch on the stage */
    const pinch = await page.evaluate(async () => {
      const st = document.getElementById('stage'), rc = st.getBoundingClientRect(), cx = rc.left + rc.width / 2, cy = rc.top + rc.height / 2;
      const ev = (type, id, x, y) => st.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, isPrimary: id === 1, button: 0 }));
      const s0 = __nbo.M.scale;
      ev('pointerdown', 1, cx - 40, cy); ev('pointerdown', 2, cx + 40, cy);
      for (let k = 1; k <= 8; k++) { ev('pointermove', 1, cx - 40 - k * 10, cy); ev('pointermove', 2, cx + 40 + k * 10, cy); }
      ev('pointerup', 1, cx - 120, cy); ev('pointerup', 2, cx + 120, cy);
      return { s0, s1: __nbo.M.scale };
    });
    check('pinch zooms in (synthetic touch events)', pinch.s1 > pinch.s0 * 1.8, pinch.s0.toFixed(0) + ' -> ' + pinch.s1.toFixed(0));

    /* projection toggle: zoomed view keeps the focus system, fitted view stays fitted */
    await page.fill('#q', 'Jita'); await page.press('#q', 'Enter'); await settle(page);
    await setView(page, '3d'); await settle(page); await sleep(100);
    const t3 = await page.evaluate(() => { const i = __nbo.idx('Jita'), s = __nbo.screen(i); return { mode: __nbo.M.mode, t: __nbo.M.t, dx: s.x - __nbo.M.W / 2, dy: s.y - __nbo.M.H / 2, pressed: document.getElementById('m3d').getAttribute('aria-pressed') }; });
    check('true-space toggle works, Jita stays centred', t3.mode === '3d' && t3.t === 1 && t3.pressed === 'true' && Math.abs(t3.dx) < 2 && Math.abs(t3.dy) < 2, 'offset ' + t3.dx.toFixed(1) + ',' + t3.dy.toFixed(1) + ' px');
    await page.click('#fitBtn'); await settle(page); await sleep(150);
    check('Fit returns to the whole universe (3D)', await page.evaluate(() => __nbo.allInView()));
    await page.screenshot({ path: path.join(SHOTS, '3-desktop-true-space-universe.png') });
    const o3 = await orient('3D');
    await setView(page, '2d'); await settle(page); await sleep(150);
    check('toggling back from fitted view stays fitted (2D)', await page.evaluate(() => __nbo.M.mode === '2d' && __nbo.allInView()));

    /* logo home button + Nordic font */
    const lg = await page.evaluate(() => { const i = document.getElementById('logo'); return { ok: i.complete && i.naturalWidth > 0, nologo: document.getElementById('homeBtn').classList.contains('nologo'), src: i.currentSrc, font: getComputedStyle(document.querySelector('h1')).fontFamily, fontOk: document.fonts.check('20px "NBO Nord"', 'NØRTH'), label: document.getElementById('homeBtn').getAttribute('aria-label') }; });
    check('The Northerners logo loads (corporation 98335809) and replaces the old icon', lg.ok && !lg.nologo && /corporations\/98335809\/logo/.test(lg.src), lg.src.replace(/^https:\/\//, ''));
    check('wordmark uses the embedded Nordic font', /NBO Nord/.test(lg.font) && lg.fontOk);
    await page.fill('#q', 'Jita'); await page.press('#q', 'Enter'); await settle(page);
    await page.click('#homeBtn'); await settle(page); await sleep(100);
    const hm = await page.evaluate(() => ({ inView: __nbo.allInView(), marker: __nbo.M.marker, fitted: __nbo.M.fitted }));
    check('home button returns to the whole universe and clears the marker', hm.inView && hm.marker === -1 && hm.fitted);

    /* version history dialog */
    await page.click('#verBtn');
    const hist = await page.evaluate(() => ({ open: !document.getElementById('hist').hidden, text: document.getElementById('histList').textContent }));
    check('version history lists the current version and v0.1.0', hist.open && hist.text.includes('v' + VER) && /v0\.1\.0/.test(hist.text) && /current/.test(hist.text));
    await page.screenshot({ path: path.join(SHOTS, '4-desktop-version-history.png') });
    await page.keyboard.press('Escape');
    check('Esc closes version history', await page.evaluate(() => document.getElementById('hist').hidden));

    check('desktop: no page/console errors', log.errors.length === 0, log.errors.join(' | '));
    check('desktop: no requests to outside servers except the logo image', log.external.length === 0 && log.mocked.length >= 1 && log.mocked.every((u) => /images\.evetech\.net\/corporations\/98335809\/logo/.test(u)), (log.external.concat(log.mocked)).join(' | '));
    await ctx.close();

    /* ---------- pan frame rate (headless = software drawing, no GPU) ---------- */
    console.log('Performance');
    const panTest = async (dpr) => {
      const pf = await open(browser, { dpr });
      await pf.page.goto(url); await pf.page.waitForFunction(() => window.__nbo); await sleep(300);
      const r = await pf.page.evaluate(async () => {
        const st = document.getElementById('stage'), rc = st.getBoundingClientRect();
        const ev = (t, x, y) => st.dispatchEvent(new PointerEvent(t, { pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1 }));
        const frames = []; let last = performance.now(), run = true;
        const loop = (n) => { frames.push(n - last); last = n; if (run) requestAnimationFrame(loop); }; requestAnimationFrame(loop);
        ev('pointerdown', rc.left + 400, rc.top + 300);
        for (let k = 0; k < 90; k++) { ev('pointermove', rc.left + 400 + k * 3, rc.top + 300 + k * 2); await new Promise((q) => requestAnimationFrame(q)); }
        ev('pointerup', rc.left + 700, rc.top + 480); run = false;
        frames.shift(); frames.sort((x, y) => x - y);
        return { median: frames[frames.length >> 1], p95: frames[Math.floor(frames.length * 0.95)] };
      });
      await pf.ctx.close(); return r;
    };
    const p1 = await panTest(1), p2 = await panTest(2);
    console.log('  info  panning whole universe, frame time median/95th: 1x screen ' + p1.median.toFixed(1) + '/' + p1.p95.toFixed(1) + ' ms, 2x screen ' + p2.median.toFixed(1) + '/' + p2.p95.toFixed(1) + ' ms');
    check('panning the whole universe holds about 60 fps at 1x (headless, no GPU)', p1.median < 20, p1.median.toFixed(1) + ' ms per frame');

    /* ---------- phone ---------- */
    console.log('Phone 390x844');
    const ph = await open(browser, { viewport: { width: 390, height: 844 }, dpr: 2, touch: true, mobile: true, mocks: [LOGO_MOCK] });
    await ph.page.goto(url); await ph.page.waitForFunction(() => window.__nbo); await sleep(200);
    const lay = await ph.page.evaluate(() => {
      const r = (id) => document.getElementById(id).getBoundingClientRect();
      const within = (b) => b.left >= 0 && b.right <= innerWidth + 0.5;
      return { overflow: document.documentElement.scrollWidth > innerWidth + 1, q: within(r('q')), seg: within(r('m3d')), fit: within(r('fitBtn')), ver: within(r('verBtn')), foot: within(r('foot')), inView: __nbo.allInView(), stageH: r('stage').height };
    });
    check('phone: no horizontal scroll', !lay.overflow);
    check('phone: search, 2D/3D, Fit and version are on screen', lay.q && lay.seg && lay.fit && lay.ver && lay.foot);
    check('phone: whole universe visible, map has room', lay.inView && lay.stageH > 500, 'map height ' + lay.stageH.toFixed(0) + ' px');
    await ph.page.screenshot({ path: path.join(SHOTS, '5-phone-2D-universe.png') });
    await ph.page.fill('#q', 'Jita'); await ph.page.press('#q', 'Enter'); await settle(ph.page); await sleep(300);
    const ps = await ph.page.evaluate(() => __nbo.screen(__nbo.idx('Jita')));
    const pb = await ph.page.locator('#stage').boundingBox();
    await ph.page.touchscreen.tap(pb.x + ps.x, pb.y + ps.y); await sleep(200);
    check('phone: tapping a system shows its tooltip', await ph.page.evaluate(() => !document.getElementById('tip').hidden && /Jita/.test(document.getElementById('tip').textContent)));
    await ph.page.screenshot({ path: path.join(SHOTS, '6-phone-zoomed-tooltip.png') });
    check('phone: no page/console errors', ph.log.errors.length === 0, ph.log.errors.join(' | '));
    await ph.ctx.close();


    /* ---------- logo cannot load ---------- */
    console.log('Logo blocked');
    const nl = await open(browser, { viewport: { width: 390, height: 844 }, dpr: 2, touch: true, mobile: true });
    await nl.page.goto(url); await nl.page.waitForFunction(() => window.__nbo); await sleep(400);
    const fl = await nl.page.evaluate(() => { const b = document.getElementById('homeBtn'), i = document.getElementById('logo'), m = b.querySelector('.mark'); return { nologo: b.classList.contains('nologo'), imgHidden: getComputedStyle(i).display === 'none', markShown: getComputedStyle(m).display !== 'none' }; });
    await nl.page.click('#homeBtn'); await settle(nl.page);
    check('logo failure falls back to the route icon, home button still works', fl.nologo && fl.imgHidden && fl.markShown && await nl.page.evaluate(() => __nbo.allInView()));
    const onlyLogoErr = nl.log.errors.every((e) => /Failed to load resource|ERR_/.test(e));
    check('logo failure causes no page errors (only the failed image request)', onlyLogoErr, nl.log.errors.join(' | '));
    await nl.ctx.close();

    /* ---------- storage blocked ---------- */
    console.log('Storage blocked');
    const sb = await open(browser, { blockStorage: true, mocks: [LOGO_MOCK] });
    await sb.page.goto(url); await sb.page.waitForFunction(() => window.__nbo); await sleep(150);
    check('works with browser storage blocked', sb.log.errors.length === 0 && await sb.page.evaluate(() => __nbo.allInView()), sb.log.errors.join(' | '));
    await sb.ctx.close();
  } catch (e) {
    check('test run completed without a crash', false, e.message);
  } finally {
    await browser.close(); srv.close();
  }
  process.exit(summary() ? 0 : 1);
})();
