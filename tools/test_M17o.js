/* 0.17.69 test: Users and roles, hunters protected. The page talks to the REAL relay code here (relay/index.js, in this process), with
   logins signed by a test key and EVE mocked, so page and server are tested together. */
const { chromium, serve, check, summary } = require('./harness');
const fs = require('fs'), path = require('path');
const { e2e, sleep, until, ROOT, CFG } = require('./e2e');
const UNI = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'universe.json'), 'utf8'));
const SHOT = process.env.SHOT || ''; /* a folder: keep pictures of the new screens */
const sysId = (n) => UNI.systems.find((s) => s[1] === n)[0], D = sysId('1DQ1-A');
const OWN = 1086224349, P = { [OWN]: 'pritch1', 201: 'Fern Command', 202: 'Hugo Hunter', 203: 'Hanna Hunter', 204: 'Tom Trouble', 205: 'Lina Line', 206: 'Lina Alt' };
const LOC = { [OWN]: D, 201: D, 202: sysId('T5ZI-S'), 203: sysId('8QT-H4'), 204: sysId('49-U6U'), 205: D, 206: sysId('319-3D') };

(async () => {
  const { srv, url } = await serve();
  const browser = await chromium.launch();
  const { rooms, stores, sent, pilot, all } = await e2e({ P, LOC, OWN, browser, url });
  const row = (c, id) => c.page.locator('[data-pilot="' + id + '"]');
  const press = async (c, id, key) => { if (!(await row(c, id).locator('.ured').count())) await row(c, id).locator('.urh').click(); const t = await row(c, id).locator('.urtags').textContent(); await row(c, id).locator('[data-ur="' + key + '"]').click(); return t; };
  const tags = (c, id) => row(c, id).locator('.urtag').allTextContents().then((l) => l.join());
  const shot = async (c, n) => { if (SHOT) await c.page.screenshot({ path: path.join(SHOT, n + '.png') }); };

  console.log('An old browser that had chosen HUNTER');
  const hugo = await pilot(202, { hu: { room: 'n8rth', role: 'hunter', share: 'on', joined: true } });
  check('the pilot is in N8RTH; the old choice counts as FLEET, on the page and on the server', hugo.ok && (await hugo.page.evaluate(() => __nbo.hunters.HU.me.role)) === 'fleet' && JSON.parse(sent[202]).roster[0].role === 'fleet');
  await hugo.page.click('#tabs [data-tab="hunters"]');
  check('HUNTER is not among the roles to choose', (await hugo.page.$$eval('#huBody [data-role]', (l) => l.map((x) => x.dataset.role).join())) === 'fleet,trouble');
  await hugo.settings(); check('an ordinary pilot has no "Users and roles"', !(await hugo.page.isVisible('#urWrap')));
  check('My characters with one "+ Add character" is in Settings, not in the login box', await hugo.page.isVisible('#win-settings #huAddAlt') && (await hugo.page.$$('#huAddAlt')).length === 1);

  console.log('The owner');
  const tom = await pilot(204, { hu: { room: 'n8rth', role: 'trouble', share: 'on', joined: true } });
  const fern = await pilot(201), lina = await pilot(205, { alts: [{ id: 206, name: P[206], rt: 'rt-206', cid: CFG.clientId, share: 'on', role: 'hunter' }] });
  await until(async () => { /* an extra character read before its main was in the room is only told to the relay 20 s later: ask now */
    if (stores.get('__shared') && stores.get('__shared').has('seen:206') && stores.get('__shared').has('seen:204')) return true;
    await lina.page.evaluate(() => __nbo.hunters.altTick()); return false;
  });
  const own = await pilot(OWN);
  await own.settings(); await own.page.click('#urOpen'); await until(() => row(own, 204).count());
  check('the list opens from Settings: the owner on top, Admin and FC, marked Owner', (await own.page.locator('#urRows .ur').first().getAttribute('data-pilot')) === String(OWN) && /Owner/.test(await row(own, OWN).textContent()) && (await tags(own, OWN)) === 'Admin');
  check('...with every pilot who opened the page, extra characters too, and what they chose', (await tags(own, 204)) === 'Trouble maker' && (await tags(own, 205)) === 'Fleet' && (await tags(own, 206)) === 'Fleet');
  await press(own, 201, 'fc'); await until(async () => /FC/.test(await tags(own, 201)));
  check('one tap gives FC', (await tags(own, 201)) === 'FC,Fleet');
  await press(own, 201, 'admin'); const n0 = (await tags(own, 201)), ask = await row(own, 201).locator('.urask').textContent();
  await shot(own, 'users-owner');
  check('Admin asks first', n0 === 'FC,Fleet' && /Make Fern Command an Admin\?/.test(ask));
  await row(own, 201).locator('[data-ur="no"]').click(); check('...Cancel changes nothing', !/Admin/.test(await tags(own, 201)) && !stores.get('n8rth').get('cfg').admins.includes(201));
  await own.page.fill('#urFind', 'tom'); check('filter by name (the owner stays on top)', (await own.page.$$eval('#urRows .ur', (l) => l.map((x) => x.dataset.pilot).join())) === OWN + ',204');
  await own.page.fill('#urFind', ''); await own.page.click('#urFilters >> text=FC'); check('filter by role', (await own.page.$$eval('#urRows .ur', (l) => l.map((x) => x.dataset.pilot).join())) === OWN + ',201');
  await own.page.click('#urFilters >> text=All'); await own.page.keyboard.press('Escape'); check('Esc closes it', !(await own.page.isVisible('#users')));

  console.log('An FC, on a phone');
  const fc = fern; await fc.page.setViewportSize({ width: 390, height: 780 }); await fc.poll(); await fc.settings();
  check('"Users and roles" appears for the FC without a reload', await until(() => fc.page.isVisible('#urWrap')));
  await fc.page.click('#urOpen'); await until(() => row(fc, 202).count());
  await row(fc, 202).locator('.urh').click();
  check('an FC is offered Hunter only, not Admin or FC, and no "Revoke all FC"', (await row(fc, 202).locator('[data-ur]').evaluateAll((l) => l.map((x) => x.dataset.ur).join())) === 'hunter' && !(await fc.page.$('[data-ur="allfc"]')));
  check('...and cannot open the owner', await row(fc, OWN).locator('.urh').isDisabled());
  await press(fc, 202, 'hunter'); await until(async () => /Hunter/.test(await tags(fc, 202)));
  await press(fc, 206, 'hunter'); await until(async () => /Hunter/.test(await tags(fc, 206)));
  await shot(fc, 'users-fc-phone');
  check('the list fits a phone: nothing sticks out', await fc.page.evaluate(() => { const d = document.querySelector('#users .dialog'); return d.scrollWidth <= d.clientWidth + 1 && d.getBoundingClientRect().right <= innerWidth && document.querySelector('.users').scrollWidth <= document.querySelector('.users').clientWidth + 1; }));

  console.log('Who sees whom');
  for (const c of [hugo, tom, lina]) await c.poll();
  await lina.page.evaluate(() => __nbo.hunters.altTick()); await sleep(600); await hugo.poll();
  check('the hunter\'s page says so and offers no role buttons', /You are a HUNTER \(given by an FC or Admin\)/.test(await hugo.body()) && !(await hugo.page.$('#huBody [data-role]')));
  await shot(hugo, 'hunter-tab');
  await tom.poll(); check('a trouble maker nobody approved sees no hunter, and none was sent', (await tom.names()) === '' && !/Hugo|Lina|"id":202/.test(sent[204]));
  check('...nor does the hunter see that trouble maker', (await hugo.names()) === '');
  await lina.poll(); check('a fleet pilot sees only themselves', (await lina.names()) === '' || (await lina.names()) === P[206], await lina.names());
  await lina.settings(); check('the extra character that was given Hunter shows it, without role buttons', await until(async () => { await lina.page.evaluate(() => __nbo.hunters.altTick()); return /Hunter/.test(await lina.page.textContent('#acctAlts .urtag').catch(() => '')); }) && !(await lina.page.$('[data-alt-role^="206"]')));
  await shot(lina, 'settings-characters');
  await fc.poll(); check('the FC still sees everyone', (await fc.names()) === [P[202], P[204], P[205], P[206], P[OWN]].sort().join(), await fc.names());
  await press(fc, 204, 'approved'); await until(async () => /approved to see hunters/.test(await row(fc, 204).textContent()));
  await tom.poll(); await hugo.poll();
  check('approved by the FC: the trouble maker sees the hunters', (await tom.names()) === [P[202], P[206]].sort().join(), await tom.names());
  check('...and the hunter sees that trouble maker, not the other hunter', (await hugo.names()) === P[204], await hugo.names());
  await press(fc, 202, 'approved'); await until(async () => /approved/.test(await row(fc, 202).textContent()));
  await press(fc, 206, 'approved'); await until(async () => /approved/.test(await row(fc, 206).textContent()));
  await hugo.poll(); check('two approved hunters see each other', (await hugo.names()) === [P[204], P[206]].sort().join(), await hugo.names());
  await tom.page.click('#tabs [data-tab="hunters"]'); await tom.page.click('#huBody [data-role="fleet"]'); await until(async () => (await tom.names()) === '');
  check('the approved trouble maker goes back to FLEET: the hunters are gone from their page', (await tom.names()) === '' && JSON.parse(sent[204]).me.role === 'fleet');

  console.log('Taking it away');
  await press(fc, 202, 'hunter'); await until(async () => !/Hunter/.test(await tags(fc, 202)));
  await hugo.poll(); check('Hunter taken away: back to FLEET, and nobody else is sent', (await hugo.names()) === '' && (await hugo.page.evaluate(() => __nbo.hunters.HU.me.role)) === 'fleet' && !/approved/.test(await row(fc, 202).textContent()));
  await own.page.click('#urOpen'); await until(() => own.page.locator('[data-ur="allfc"]').count()); await own.page.click('[data-ur="allfc"]'); await own.page.click('#urAll [data-ur="yes"]'); await until(async () => !/FC/.test(await tags(own, 201)));
  await fc.poll(); check('"Revoke all FC": the owner stays Admin; the open list closes on the former FC\'s page', /Admin/.test(await tags(own, OWN)) && await until(async () => !(await fc.page.isVisible('#users')) && !(await fc.page.isVisible('#urWrap'))));
  await own.page.click('#usersX'); await own.page.click('#tabs [data-tab="hunters"]'); await own.page.click('#huAdmin summary'); await until(async () => /Audit trail/.test(await own.body()));
  check('Room admin has no role buttons or "Who sees what" any more; it points to Settings', !/Grant FC|Who sees what|Make Admin/.test(await own.body()) && /Users and roles/.test(await own.body()));
  await own.page.click('#huBody [data-role="hunter"]'); check('0.17.76: an Admin can show as Hunter: the server lists them as one', await until(async () => stores.get('n8rth').get('cfg').hunters.includes(OWN) && (await own.page.evaluate(() => __nbo.hunters.HU.me.role)) === 'hunter' && (await own.page.getAttribute('#huBody [data-role="hunter"]', 'aria-pressed')) === 'true'));
  await own.page.click('#huBody [data-role="trouble"]'); check('...and go back to Trouble maker in one press', await until(async () => !stores.get('n8rth').get('cfg').hunters.includes(OWN) && (await own.page.evaluate(() => __nbo.hunters.HU.me.role)) === 'trouble'));
  await own.settings(); await own.page.click('#urOpen'); await until(() => row(own, OWN).count()); await row(own, OWN).locator('.urh').click(); check('the Admin row has one tag and no list of roles to tick', (await tags(own, OWN)) === 'Admin' && !(await row(own, OWN).locator('[data-ur]').count()) && /has every role/.test(await row(own, OWN).textContent())); await own.page.click('#usersX'); await own.page.click('#tabs [data-tab="hunters"]');
  check('invite links: fleet and trouble maker, no hunter link', (await own.page.$$eval('#huInvite [data-invite]', (l) => l.map((x) => x.dataset.invite).join())) === 'fleet,trouble');
  const err = all.flatMap((c) => c.log.errors.filter((e) => !/^console: Failed to load resource/.test(e))); check('no page errors', err.length === 0, err.join(' | ').slice(0, 300));
  await browser.close(); srv.close(); for (const r of rooms.values()) clearTimeout(r.keep);
  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
