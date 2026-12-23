/* M8 test: Jump timers. Formulas are checked against hand-worked values from the brief (Part 10), not against the page's code. EVE and ESI are mocked. */
const { chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const UNI = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'universe.json'), 'utf8'));
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
const ID = Object.fromEntries(UNI.systems.map((s) => [s[1], s[0]]));
const SHOTS = path.join(ROOT, 'dist', 'shots8'); fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name), type: 'jpeg', quality: 82 });
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (scp) => b64({ alg: 'RS256' }) + '.' + b64({ scp, sub: 'CHARACTER:EVE:90000001', name: 'Test Pilot', aud: [CFG.clientId], iss: 'https://login.eveonline.com', exp: Math.floor(Date.now() / 1000) + 1200 }) + '.sig';
const until = async (fn, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(50); } return false; };
const near = (a, b, t = 0.01) => Math.abs(a - b) <= t;

(async () => {
  const { srv, url } = await serve();
  const browser = await chromium.launch();
  const boot = async (o = {}) => { const c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], ...o }); await c.page.goto(url, { waitUntil: 'load' }); await c.page.waitForFunction(() => window.__nbo); return c; };
  let c = await boot(), page = c.page;
  const calc = (b, ly, h) => page.evaluate(([b, ly, h]) => __nbo.timers.calc(b, ly, h), [b, ly, h]);

  console.log('Formulas (hand-worked, brief Part 10)');
  let r = await calc(0, 6, 0.75);
  check('6 ly Black Ops from zero: blue 25 min, red 2.5 min', near(r.blue, 25) && near(r.red, 2.5), JSON.stringify(r));
  r = await calc(25, 5, 0);
  check('5 ly, no bonus, from 25 min blue: blue 2 h 30 (150), red 6 min', near(r.blue, 150) && near(r.red, 6), JSON.stringify(r));
  r = await calc(0, 10, 0.9);
  check('Jump Freighter 10 ly (-90%): counts as 1 ly: blue 20, red 2', near(r.blue, 20) && near(r.red, 2));
  r = await calc(290, 8, 0);
  const red = (a, z, l) => page.evaluate(([x, y, m]) => { const r = __nbo.timers.red(x, y === null ? undefined : y, m || undefined); return r.red + (r.most ? 1000 : 0); }, [a, z, l]); /* 1000 + = "at most" */
  const rr = [await red(25, 0), await red(62.5, 25), await red(150, 100), await red(240, 60), await red(300, null), await red(300, 50, 8), await red(300, 50, 4), await red(0, 5)];
  check('reactivation from EVE\'s fatigue: from nothing, 25, 100 and 60 min; "at most" when the fatigue before is not known, or when 5 hours hides the distance', near(rr[0], 2.5) && near(rr[1], 2.5) && near(rr[2], 10) && near(rr[3], 6) && near(rr[4], 1030) && near(rr[5], 1008) && near(rr[6], 6) && rr[7] === 0, rr.join());
  check('blue is capped at 5 hours (300) and red at 30', near(r.blue, 300) && near(r.red, 29) && near((await calc(300, 8, 0)).red, 30));
  r = await calc(8, 4, 0.75);
  check('under 10 minutes of blue a further jump does not stack: blue = 10 x (1+L)', near(r.blue, 10 * 2) && near(r.red, 2), JSON.stringify(r));
  check('time formatting', await page.evaluate(() => { const f = __nbo.timers.fmt; return f(25) === '25:00' && f(2.5) === '2:30' && f(150) === '2h 30m' && f(0) === '0:00' && f(9.999) === '10:00'; }));

  console.log('Tab, window, "I just jumped"');
  await page.click('[data-sub="fleet"]');
  check('Timers sub-tab has an "Open timers window" button and says nothing is running', await page.isVisible('#tmOpen') && /No timers running/.test(await page.textContent('#tmSum')) && !(await page.isVisible('#timerWin')));
  await page.click('#tmOpen');
  check('the floating window opens with both gauges clear', await page.isVisible('#timerWin') && (await page.textContent('#gBlueT')) === 'clear' && (await page.textContent('#gRedT')) === 'clear');
  await page.click('#twManBox summary');
  await page.fill('#twLy', '6'); await page.selectOption('#twHull', '0.75'); await page.click('#twJumped');
  check('"I just jumped" (6 ly Black Ops) sets blue 25:00 and red 2:30', (await page.textContent('#gBlueT')) === '00:25:00' && (await page.textContent('#gRedT')) === '00:02:30', (await page.textContent('#gBlueT')) + ' ' + (await page.textContent('#gRedT')));
  await sleep(2200);
  const live = await page.textContent('#gBlueT');
  check('the gauges count down live', live !== '00:25:00' && /^00:24:5\d$/.test(live), live);
  check('the calculator says what it did', /counts as 1\.50 ly of fatigue/.test(await page.textContent('#twCalc')));
  await page.fill('#twLy', '5'); await page.selectOption('#twHull', '0'); await page.click('#twJumped');
  const bl = await page.textContent('#gBlueT');
  check('a second jump uses the blue you still have (24:5x, 5 ly, no bonus: about 2h 30m)', /^02:(29|30):\d\d$/.test(bl), bl);
  await page.fill('#twLy', 'abc'); await page.click('#twJumped');
  check('a bad distance is refused with a message', /jump distance/.test(await page.textContent('#msg')));
  
  await page.fill('#twBlueIn', '1:30'); await page.fill('#twRedIn', '2.5'); await page.click('#twSet');
  check('set by hand: 1:30 = 1h 30m, red 2:30', (await page.textContent('#gBlueT')) === '01:30:00' && /^00:02:(30|29)$/.test(await page.textContent('#gRedT')), await page.textContent('#gBlueT'));
  await page.fill('#twBlueIn', '999'); await page.click('#twSet');
  check('more than 5 hours of blue is refused', /at most 5 hours/.test(await page.textContent('#msg')) && (await page.textContent('#gBlueT')) === '01:30:00');
  await page.fill('#twBlueIn', 'soon'); await page.click('#twSet');
  check('nonsense is refused', /Type minutes/.test(await page.textContent('#msg')));
  const ft = await page.inputValue('#twFleet');
  check('the fleet chat text has both timers and the 10-minute point', /Jump fatigue 1h 30m, reactivation 2:\d\d\./.test(ft) && /Fatigue under 10 min in 1h 20m/.test(ft), ft);
  await page.click('#twCopy'); await sleep(100);
  check('Copy does not break (copied, or tells you to press Ctrl+C)', /Copied|Ctrl\+C/.test(await page.textContent('#msg')));
  await page.evaluate(() => { const T = __nbo.timers; T.setEnds(90, 2.5); });
  check('"Clear" is always in view and wipes both at once', await page.isVisible('#twClear') && await (async () => { await page.click('#twClear'); return (await page.textContent('#gBlueT')) === 'clear' && (await page.textContent('#gRedT')) === 'clear' && /^Cleared/.test(await page.textContent('#twSrc')); })());
  await page.evaluate(() => __nbo.timers.setEnds(90, 2.5));
  /* 0.17.81: the ring and the clock count like EVE's own timers. The owner's screenshot: 00:06:27 of blue, "next jump reactivation timer between 01:00 and 03:00" */
  await page.evaluate(() => { const T = __nbo.timers.TM, n = Date.now() + T.skew; T.blueEnd = n + 387000; T.blueTot = 774000; T.redEnd = 0; __nbo.timers.tick(); });
  const rg = await page.evaluate(() => ({ t: document.getElementById('gBlueT').textContent, rot: +/rotate\(([\d.]+)/.exec(document.querySelector('#gBlueR .trn').getAttribute('transform'))[1], arc: parseFloat(document.querySelector('#gBlueR .arc').getAttribute('stroke-dasharray')), next: document.getElementById('twNext').textContent, off: getComputedStyle(document.querySelector('#gRedR .trn')).display }));
  check('half the time gone: 00:06:27, half a ring left, the hand at the bottom; the other ring is empty', /^00:06:2[67]$/.test(rg.t) && near(rg.rot, 180, 1.5) && near(rg.arc, 50, 0.5) && rg.off === 'none', JSON.stringify(rg));
  check('"Jump now" gives the span EVE gives for a Black Ops: 1:00 to 3:00', /reactivation 1:00 to 3:00 \(Black Ops\)/.test(rg.next), rg.next);
  await page.evaluate(() => __nbo.timers.setEnds(90, 2.5));
  await page.click('#twX'); check('X closes the window', !(await page.isVisible('#timerWin')));
  check('the tab summary shows the timers while closed', /Fatigue 1h 30m · reactivation 2:/.test(await page.textContent('#tmSum')));

  console.log('Movable window');
  await page.click('#tmOpen'); await page.click('#twManBox summary'); await page.click('#twX');
  await page.click('#tmOpen');
  const b0 = await page.locator('#timerWin').boundingBox(), h0 = await page.locator('#twHead').boundingBox();
  await page.mouse.move(h0.x + 60, h0.y + 12); await page.mouse.down(); await page.mouse.move(h0.x + 200, h0.y + 160, { steps: 8 }); await page.mouse.up();
  const b1 = await page.locator('#timerWin').boundingBox();
  check('dragging the title bar moves the window', near(b1.x - b0.x, 140, 3) && near(b1.y - b0.y, 148, 3), (b1.x - b0.x) + ',' + (b1.y - b0.y));
  await page.mouse.move(b1.x + 60, b1.y + 12); await page.mouse.down(); await page.mouse.move(-500, -500, { steps: 5 }); await page.mouse.up();
  const b2 = await page.locator('#timerWin').boundingBox();
  check('it cannot be dragged off the map', b2.x >= -1 && b2.y >= 50);
  await page.mouse.move(b2.x + 60, b2.y + 12); await page.mouse.down(); await page.mouse.move(b2.x + 200, b2.y + 200, { steps: 5 }); await page.mouse.up();
  const before = await page.locator('#timerWin').boundingBox();
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await page.click('[data-sub="fleet"]'); await page.click('#tmOpen');
  const after = await page.locator('#timerWin').boundingBox();
  check('position and timers survive a reload', near(after.x, before.x, 2) && near(after.y, before.y, 2) && /^01:(2\d:\d\d|30:00)$/.test(await page.textContent('#gBlueT')), after.x + ',' + after.y + ' ' + await page.textContent('#gBlueT'));
  await shot(page, 'NBO-M8-desktop-window.jpg');

  console.log('Alert: once per crossing under 10 minutes');
  await page.evaluate(() => { __nbo.timers.TM.alerts = 0; __nbo.timers.setEnds(10.01, 1, 'test'); });
  await page.click('#twX'); await sleep(2200);
  const a1 = await page.evaluate(() => __nbo.timers.TM.alerts);
  check('crossing under 10 min fires the alert once: toast, window pops up', a1 === 1 && /under 10 minutes/.test(await page.textContent('#msg')) && await page.isVisible('#timerWin'), 'alerts=' + a1);
  await sleep(2500);
  check('it does not repeat while blue stays under 10', (await page.evaluate(() => __nbo.timers.TM.alerts)) === 1);
  await page.evaluate(() => __nbo.timers.setEnds(10.02, 0, 'test')); await sleep(2800);
  check('it re-arms once blue is back above 10 and fires again on the next crossing', (await page.evaluate(() => __nbo.timers.TM.alerts)) === 2);
  await page.uncheck('#twAlert'); await page.evaluate(() => __nbo.timers.setEnds(10.01, 0, 'test')); await sleep(2200);
  check('with the alert switched off nothing fires', (await page.evaluate(() => __nbo.timers.TM.alerts)) === 2);
  await page.check('#twAlert');
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(1500);
  check('reloading with blue already under 10 does not fire an alert', (await page.evaluate(() => __nbo.timers.TM.alerts)) === 0);
  check('no page errors, no unexpected requests', !realErrors(c.log).length && !c.log.external.length, realErrors(c.log).concat(c.log.external).join(' | '));
  await c.ctx.close();

  console.log('Login scope choice and reading fatigue from EVE (mocked)');
  const S = { sys: ID.Amamake, exp: Date.now() + 95 * 60000, lj: Date.now() - 7200000, status: 200, calls: [], authUrls: [], scopes: ['esi-location.read_location.v1', 'esi-characters.read_fatigue.v1'] };
  const handle = async (route, rq) => {
    const u = rq.url();
    if (/login\.eveonline\.com\/v2\/oauth\/authorize/.test(u)) { S.authUrls.push(u); await route.fulfill({ status: 200, headers: { 'content-type': 'text/html' }, body: 'EVE' }); return true; }
    if (/login\.eveonline\.com\/v2\/oauth\/token/.test(u)) { await route.fulfill({ status: 200, headers: J, body: JSON.stringify({ access_token: jwt(S.scopes), refresh_token: 'r', expires_in: 1199 }) }); return true; }
    if (/characters\/90000001\/location/.test(u)) { await route.fulfill({ status: 200, headers: { ...J, 'x-esi-error-limit-remain': '100' }, body: JSON.stringify({ solar_system_id: S.sys }) }); return true; }
    if (/characters\/90000001\/fatigue/.test(u)) {
      S.calls.push({ u, auth: rq.headers().authorization || '' });
      if (S.status !== 200) { await route.fulfill({ status: S.status, headers: J, body: '{"error":"mock"}' }); return true; }
      await route.fulfill({ status: 200, headers: J, body: JSON.stringify({ jump_fatigue_expire_date: new Date(S.exp).toISOString(), last_jump_date: new Date(S.lj).toISOString(), last_update_date: new Date().toISOString() }) }); return true;
    }
    if (/images\.evetech\.net\/characters/.test(u)) { await route.fulfill({ status: 200, headers: { 'content-type': 'image/png' }, body: fs.readFileSync(path.join(__dirname, 'mock_logo.png')) }); return true; }
    return false;
  };
  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }); page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await page.click('#acctBtn');
  check('login box: jump fatigue is listed (no tick box since 0.17.5)', await page.isVisible('#fatRow') && !(await page.$('#fatChk')));
  await page.click('#loginBtn'); await until(() => S.authUrls.length > 0);
  const sc = new URL(S.authUrls[0]).searchParams.get('scope');
  check('login asks for location and jump fatigue (with the other permissions)', sc.startsWith('esi-location.read_location.v1 esi-characters.read_fatigue.v1'), sc);
  await c.ctx.close();

  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }); page = c.page;
  await c.ctx.addInitScript((cid) => { localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'r', id: 90000001, name: 'Test Pilot', cid })); localStorage.setItem('nbo.fatigue', '1'); }, CFG.clientId);
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo && __nbo.me().sys === 'Amamake');
  await page.evaluate(() => { __nbo.timers.TM.delay = 100; __nbo.setPollMs(250); });
  await until(() => S.calls.length > 0);
  check('logged in with the permission: blue is read from ESI with the bearer token (no window pops up on first read)', S.calls.length >= 1 && /^Bearer eyJ/.test(S.calls[0].auth) && /compatibility_date=2026-12-10/.test(S.calls[0].u) && !(await page.isVisible('#timerWin')), S.calls[0] && S.calls[0].u);
  await page.click('[data-sub="fleet"]'); await page.click('#tmOpen');
  const bt = await page.textContent('#gBlueT');
  check('the blue gauge shows what EVE says (about 1h 35m) and says where it came from', /^01:3[45]:\d\d$/.test(bt) && /^From EVE \d\d:\d\d$/.test(await page.textContent('#twSrc')) && (await page.textContent('#gRedT')) === 'clear', bt);
  check('the "read again" button sits next to Clear', await page.isVisible('#twRead'));
  await page.click('#twX');
  S.exp = Date.now(); await page.evaluate(() => __nbo.timers.fetch('manual')); await sleep(1100);
  S.lj = Date.now(); S.exp = S.lj + 25 * 60000; S.sys = ID.Jita; const n0 = S.calls.length;
  await page.evaluate(() => __nbo.pollNow());
  await until(() => page.isVisible('#timerWin'));
  check('after a jump the fatigue is read again and the window pops up with the new blue (about 25:00)', await page.isVisible('#timerWin') && S.calls.length > n0 && /^00:2[45]:\d\d$/.test(await page.textContent('#gBlueT')), await page.textContent('#gBlueT'));
  check('...red is worked out from it by itself (25 min of blue from nothing = 2:30 of red) and marked as an estimate (0.17.81)', /^00:02:([012]\d|30)$/.test(await page.textContent('#gRedT')) && (await page.textContent('#gRedE')) === 'estimate', (await page.textContent('#gRedT')) + ' ' + (await page.textContent('#gRedE')));
  await page.click('#twClear'); await page.click('#twRead'); await until(async () => /^From EVE/.test(await page.textContent('#twSrc')));
  check('Clear, then read again: the blue EVE still has comes back, the worked-out red does not', /^00:2[45]:\d\d$/.test(await page.textContent('#gBlueT')) && (await page.textContent('#gRedT')) === 'clear', (await page.textContent('#gBlueT')) + ' ' + (await page.textContent('#gRedT')));
  check('...and the fleet text names the system', /In Jita\./.test(await page.inputValue('#twFleet')));
  await shot(page, 'NBO-M8-desktop-jump-popup.jpg');
  { /* v0.16.1: EVE in front (page hidden): the jump is still noticed (one check per 30 s) and the window opens by itself */
    await page.click('#twX');
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    S.lj = Date.now(); S.exp = S.lj + 40 * 60000; S.sys = ID.Amarr; const n1 = S.calls.length;
    await until(() => page.isVisible('#timerWin'), 40000);
    check('page hidden (EVE in front): a jump is still noticed and the timers window is open when you look back', await page.isVisible('#timerWin') && S.calls.length > n1 && /^00:(39|40):\d\d$/.test(await page.textContent('#gBlueT')), await page.textContent('#gBlueT'));
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  }
  { /* 0.17.81: what the reviewer found. m(x) = x minutes from now */
    const m = (x) => Date.now() + x * 60000, rd = async (lj, exp) => { S.lj = lj; S.exp = exp; await page.evaluate(() => __nbo.timers.fetch('manual')); return page.evaluate(() => { const T = __nbo.timers.TM; return [(T.redEnd - T.eveJump) / 60000, T.redMost ? 'most' : 'est']; }); };
    const old = m(-90); await rd(old, m(60)); await rd(old, m(60)); /* EVE still gives its old answer after the jump */
    let r = await rd(m(0), m(120)); check('EVE answers late: the fatigue before the jump is still known (4 ly, 60 before: 6 min, not 12)', near(r[0], 6, 0.1) && r[1] === 'est', r.join());
    await page.evaluate(() => { const T = __nbo.timers.TM; T.eveAt -= 20 * 60000; }); r = await rd(m(0.1), m(146));
    check('a reading from long before the jump: perhaps another jump in between, so the longest it can be, marked "at most"', near(r[0], 14.6, 0.1) && (await page.textContent('#gRedE')) === 'at most', r.join() + ' ' + await page.textContent('#gRedE'));
    await page.evaluate(() => { document.getElementById('twManBox').open = true; }); await page.fill('#twBlueIn', '100'); await page.fill('#twRedIn', '4'); const lj = Date.now() - 1000; await page.click('#twSet'); r = await rd(lj, m(120));
    check('set by hand after a jump: the next reading leaves the reactivation timer alone', await page.evaluate(() => Math.abs(__nbo.timers.TM.redEnd - Date.now() - 240000) < 3000), r.join());
    check('...and does not call it an estimate', (await page.textContent('#gRedE')) === '');
    await page.evaluate(() => { document.getElementById('twManBox').open = false; __nbo.timers.TM.delay = 1e8; }); await rd(m(1), m(31)); const hop = (a, b) => page.evaluate(([x, y]) => __nbo.timers.jumped(__nbo.idx(y), __nbo.idx(x)), [a, b]);
    await hop('Amamake', 'Jita'); await rd(S.lj, S.exp); await hop('Jita', '1DQ1-A'); r = await rd(m(2), m(2) + 110 * 60000);
    check('two jumps before EVE told of the first: the longest it can be, "at most"', near(r[0], 11, 0.1) && r[1] === 'most', r.join());
    r = await rd(m(3), m(3) + 218 * 60000); check('...the next single jump is an estimate again', r[1] === 'est' && near(r[0], 10.9, 0.3), r.join());
    await hop('1DQ1-A', 'Amamake'); await page.evaluate(() => { __nbo.timers.TM.hopAt -= 7 * 60000; }); await rd(S.lj, S.exp); r = await rd(m(4), m(4) + 260 * 60000);
    check('an Ansiblex hop or clone jump a while ago does not turn the next jump into "at most"', r[1] === 'est', r.join());
    await page.evaluate(() => { __nbo.timers.TM.delay = 100; });
  }
  S.status = 403; await page.click('#twRead'); await sleep(300);
  check('403 from ESI: plain message about the missing permission, page keeps working', /did not allow reading your jump fatigue/.test(await page.textContent('#twSrc')) && !realErrors(c.log).length, realErrors(c.log).join(' | '));
  S.status = 404; await page.click('#twRead'); await sleep(300);
  check('404 (no fatigue): blue shows clear', (await page.textContent('#gBlueT')) === 'clear');
  S.status = 503; await page.click('#twRead'); await sleep(300);
  check('ESI trouble: message, no crash', /answered 503/.test(await page.textContent('#twSrc')));
  check('no page errors', !realErrors(c.log).length, realErrors(c.log).join(' | '));
  await c.ctx.close();

  S.status = 200; S.scopes = ['esi-location.read_location.v1']; S.sys = ID.Amamake;
  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle }); page = c.page;
  await c.ctx.addInitScript((cid) => localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'r', id: 90000001, name: 'Test Pilot', cid })), CFG.clientId);
  const nc = S.calls.length;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo && __nbo.me().sys === 'Amamake'); await page.click('[data-sub="fleet"]'); await page.click('#tmOpen'); await sleep(1500);
  check('logged in without the permission: ESI fatigue is never called, and the window explains how to turn it on', S.calls.length === nc && !(await page.isVisible('#twRead')) && /no Jump fatigue permission/.test(await page.textContent('#twSrc')));
  await c.ctx.close();

  console.log('Storage blocked, phone');
  c = await boot({ blockStorage: true }); page = c.page;
  await page.click('[data-sub="fleet"]'); await page.click('#tmOpen'); await page.click('#twManBox summary'); await page.click('#twJumped'); await sleep(200);
  check('storage blocked: timers work, no errors', (await page.textContent('#gBlueT')) === '00:25:00' && !realErrors(c.log).length, realErrors(c.log).join(' | '));
  await c.ctx.close();
  c = await open(browser, { viewport: { width: 390, height: 844 }, dpr: 2, touch: true, mobile: true, mocks: [LOGO_MOCK, PRICES_MOCK] }); page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await page.tap('#rpHead'); await page.tap('[data-sub="fleet"]'); await page.tap('#tmOpen'); await page.tap('#twManBox summary'); await page.tap('#twJumped'); await sleep(300);
  const fit = await page.evaluate(() => { const r = document.getElementById('timerWin').getBoundingClientRect(); return r.left >= 0 && r.right <= 390 && r.top >= 0 && r.bottom <= 844 && document.documentElement.scrollWidth <= innerWidth; });
  check('phone: the timers window fits the screen, no sideways scroll', fit);
  await shot(page, 'NBO-M8-phone-window.jpg');
  check('phone: no page errors', !realErrors(c.log).length, realErrors(c.log).join(' | '));
  await c.ctx.close();
  await browser.close(); srv.close(); process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
