/* 0.17.69 test: Users and roles, hunters protected. The page talks to the REAL relay code here (relay/index.js, in this process), with
   logins signed by a test key and EVE mocked, so page and server are tested together. */
const { chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const fs = require('fs'), path = require('path'), os = require('os'), { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..');
const UNI = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'universe.json'), 'utf8'));
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(100); } return false; };
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
const SHOT = process.env.SHOT || ''; /* a folder: keep pictures of the new screens */
const { subtle } = globalThis.crypto, b64u = (x) => Buffer.from(x).toString('base64url');
const sysId = (n) => UNI.systems.find((s) => s[1] === n)[0], D = sysId('1DQ1-A');
const OWN = 1086224349, P = { [OWN]: 'pritch1', 201: 'Fern Command', 202: 'Hugo Hunter', 203: 'Hanna Hunter', 204: 'Tom Trouble', 205: 'Lina Line', 206: 'Lina Alt' };
const LOC = { [OWN]: D, 201: D, 202: sysId('T5ZI-S'), 203: sysId('8QT-H4'), 204: sysId('49-U6U'), 205: D, 206: sysId('319-3D') };

(async () => {
  /* the relay */
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nbo-')), 'relay.mjs');
  fs.writeFileSync(tmp, fs.readFileSync(path.join(ROOT, 'relay', 'index.js'), 'utf8') + '\nexport { handle };\n');
  const { handle: relay, Room } = await import(pathToFileURL(tmp).href);
  const kp = await subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const pub = await subtle.exportKey('jwk', kp.publicKey);
  const token = async (id) => {
    const t = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1' })) + '.' + b64u(JSON.stringify({ sub: 'CHARACTER:EVE:' + id, name: P[id], iss: 'https://login.eveonline.com', aud: [CFG.clientId, 'EVE Online'], scp: ['esi-location.read_location.v1'], iat: Math.floor(Date.now() / 1000) - 5, exp: Math.floor(Date.now() / 1000) + 1200 }));
    return t + '.' + b64u(new Uint8Array(await subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, new TextEncoder().encode(t))));
  };
  globalThis.fetch = async (u, o = {}) => /oauth\/jwks/.test(u) ? new Response(JSON.stringify({ keys: [{ ...pub, kid: 'k1', alg: 'RS256' }] })) : /affiliation/.test(u) ? new Response(JSON.stringify(JSON.parse(o.body).map((i) => ({ character_id: i, corporation_id: 98335809, alliance_id: 99010468 })))) : new Response('', { status: 404 });
  const stores = new Map(), rooms = new Map(), env = { MEMBER_CORPS: '98335809', CREATORS: '98335809', SHARED_ADMINS: String(OWN), CLIENT_IDS: CFG.clientId };
  env.ROOMS = { idFromName: (n) => n, get: (n) => { if (!rooms.has(n)) { const s = new Map(); stores.set(n, s); rooms.set(n, new Room({ storage: { get: async (k) => structuredClone(s.get(k)), put: async (k, v) => { s.set(k, structuredClone(v)); }, delete: async (k) => s.delete(k), list: async ({ prefix }) => new Map([...s].filter(([k]) => k.startsWith(prefix))) } }, env)); } return rooms.get(n); } };
  const sent = {}; /* what the relay answered to each pilot's roster requests */
  const handle = async (route, rq) => {
    const u = rq.url(), f = (b, s = 200) => route.fulfill({ status: s, headers: J, body: JSON.stringify(b) });
    if (/north-black-ops-relay/.test(u)) {
      if (rq.method() === 'OPTIONS') { await route.fulfill({ status: 204, headers: { ...J, 'access-control-allow-headers': '*, Authorization, X-Room-Key, Content-Type', 'access-control-allow-methods': 'GET,POST' } }); return true; }
      const h = rq.headers(), r = await relay(new Request(u, { method: rq.method(), headers: { Origin: 'https://pritch1.github.io', ...(h.authorization ? { Authorization: h.authorization } : {}), ...(h['x-room-key'] ? { 'X-Room-Key': h['x-room-key'] } : {}) }, body: rq.postData() || undefined }), env);
      const t = await r.text(); if (/\/sync/.test(u) && r.status === 200) { const j = JSON.parse(t); sent[j.me.id] = t; }
      await route.fulfill({ status: r.status, headers: J, body: t }); return true;
    }
    if (/workers\.dev\//.test(u)) { await f({}, 404); return true; }
    if (/oauth\/token/.test(u)) { const id = +/refresh_token=rt-(\d+)/.exec(rq.postData())[1]; await f({ access_token: await token(id), refresh_token: 'rt-' + id, expires_in: 1199 }); return true; }
    const l = /characters\/(\d+)\/location/.exec(u); if (l) { await f({ solar_system_id: LOC[l[1]] }); return true; }
    if (/characters\/\d+\/?(\?|$)/.test(u)) { await f({ alliance_id: 99010468, corporation_id: 98335809, name: 'x' }); return true; }
    if (/universe\/names/.test(u)) { await f([]); return true; }
    if (/images\.evetech\.net\/characters/.test(u)) { await route.fulfill({ status: 200, headers: { 'content-type': 'image/png' }, body: fs.readFileSync(path.join(__dirname, 'mock_logo.png')) }); return true; }
    return false;
  };
  const { srv, url } = await serve();
  const browser = await chromium.launch(), all = [];
  const pilot = async (id, opt = {}) => {
    const c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle, home: true, ...opt }); all.push(c);
    await c.ctx.addInitScript(([id, name, cid, hu, alts]) => { if (localStorage.getItem('nbo.auth')) return; localStorage.setItem('nbo.landed', '1'); localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'rt-' + id, id, name, cid })); if (hu) localStorage.setItem('nbo.hunters', JSON.stringify(hu)); if (alts) localStorage.setItem('nbo.alts', JSON.stringify(alts)); }, [id, P[id], CFG.clientId, opt.hu, opt.alts]);
    await c.page.goto(url, { waitUntil: 'load' }); await c.page.waitForFunction(() => window.__nbo);
    c.ok = await until(() => c.page.evaluate(() => __nbo.hunters.HU.st === 'in' && __nbo.shared.SH.loaded), 15000);
    c.poll = async () => { const at = await c.page.evaluate(() => __nbo.hunters.HU.at); await sleep(20); await c.page.evaluate(() => __nbo.hunters.poll()); await until(() => c.page.evaluate((a) => __nbo.hunters.HU.at > a, at)); };
    c.names = () => c.page.evaluate(() => __nbo.hunters.HU.roster.filter((e) => !e.me).map((e) => e.name).sort().join());
    c.body = () => c.page.textContent('#huBody');
    c.settings = async () => { await c.page.evaluate(() => { if (document.getElementById('win-settings').hidden) document.querySelector('.tool[data-tool="settings"] .tb').click(); }); };
    return c;
  };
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
  await until(() => stores.get('__shared') && stores.get('__shared').has('seen:206') && stores.get('__shared').has('seen:204'));
  const own = await pilot(OWN);
  await own.settings(); await own.page.click('#urOpen'); await until(() => row(own, 204).count());
  check('the list opens from Settings: the owner on top, Admin and FC, marked Owner', (await own.page.locator('#urRows .ur').first().getAttribute('data-pilot')) === String(OWN) && /Owner/.test(await row(own, OWN).textContent()) && (await tags(own, OWN)) === 'Admin,FC,Fleet');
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
  await fc.poll(); check('"Revoke all FC": the owner keeps it; the open list closes on the former FC\'s page', /FC/.test(await tags(own, OWN)) && await until(async () => !(await fc.page.isVisible('#users')) && !(await fc.page.isVisible('#urWrap'))));
  await own.page.click('#usersX'); await own.page.click('#tabs [data-tab="hunters"]'); await own.page.click('#huAdmin summary'); await until(async () => /Allow rules/.test(await own.body()));
  check('Room admin has no role buttons or "Who sees what" any more; it points to Settings', !/Grant FC|Who sees what|Make Admin/.test(await own.body()) && /Users and roles/.test(await own.body()));
  check('invite links: fleet and trouble maker, no hunter link', (await own.page.$$eval('#huInvite [data-invite]', (l) => l.map((x) => x.dataset.invite).join())) === 'fleet,trouble');
  const err = all.flatMap((c) => c.log.errors.filter((e) => !/^console: Failed to load resource/.test(e))); check('no page errors', err.length === 0, err.join(' | ').slice(0, 300));
  await browser.close(); srv.close(); for (const r of rooms.values()) clearTimeout(r.keep);
  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
