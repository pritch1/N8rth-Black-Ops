/* 0.17.70 test: LOCATOR. The page against the real relay (tools/e2e.js): role, target list, markers, killmails, linking a locator character. */
const { chromium, serve, check, summary } = require('./harness');
const fs = require('fs'), path = require('path');
const { e2e, sleep, until, ROOT, CFG } = require('./e2e');
const UNI = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'universe.json'), 'utf8'));
const SHOT = process.env.SHOT || '';
const sysId = (n) => UNI.systems.find((s) => s[1] === n)[0], D = sysId('1DQ1-A');
const OWN = 1086224349, P = { [OWN]: 'pritch1', 301: 'Holly Holder', 302: 'Fern Command', 303: 'Pat Pilot', 399: 'Hidden Alt (out)' };
const LOC = { [OWN]: D, 301: D, 302: D, 303: D }, NYX = 23913, SABRE = 22456, NOTE = 'esi-characters.read_notifications.v1';
const TARGETS = { 501: 'Alpha Quarry', 502: 'Bravo Quarry' };

(async () => {
  const { srv, url } = await serve();
  const browser = await chromium.launch(), js = (d, s = 200) => new Response(JSON.stringify(d), { status: s });
  let notes = [], asked = '', deny = false;
  const { rooms, stores, env, sent, pilot, all } = await e2e({ P, LOC, OWN, browser, url, scopes: { 399: [NOTE] },
    server: async (u, o, token) => {
      if (/oauth\/token/.test(u)) { const id = +/refresh_token=rt-(\d+)/.exec(o.body)[1]; return js({ access_token: await token(id), refresh_token: 'rt-' + id + '-secret', expires_in: 1199 }); }
      if (/universe\/ids/.test(u)) { const q = JSON.parse(o.body)[0].toLowerCase(), e = Object.entries(TARGETS).find(([, n]) => n.toLowerCase() === q); return js(e ? { characters: [{ id: +e[0], name: e[1] }] } : {}); }
      if (/characters\/399\/notifications/.test(u)) return js(notes);
      return null;
    },
    client: async (u, route, rq, token) => {
      if (/oauth\/authorize/.test(u)) { const q = new URL(u).searchParams; asked = q.get('scope'); await route.fulfill({ status: 302, headers: { location: q.get('redirect_uri') + (deny ? '?error=access_denied' : '?code=c399') + '&state=' + q.get('state') } }); return true; }
      if (/oauth\/token/.test(u) && /code=c399/.test(rq.postData() || '')) { await route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify({ access_token: await token(399), refresh_token: 'rt-399-secret', expires_in: 1199 }) }); return true; }
      return false;
    } });
  const shot = async (c, n) => { if (SHOT) await c.page.screenshot({ path: path.join(SHOT, n + '.png') }); };
  const lstore = () => env.ROOMS.get('__locator'), door = (p, d) => lstore().fetch(new Request('https://room/' + p, d ? { method: 'POST', body: JSON.stringify(d) } : {})).then((r) => r.json());
  const sec = (m) => Math.floor(Date.now() / 1000 - m * 60), load = async (c) => { await c.page.evaluate(() => __nbo.locator.load()); };
  const has = (c, sel) => c.page.locator(sel).count(), text = (c, sel) => c.page.textContent(sel).catch(() => '');
  const noTrace = async (c) => c.page.evaluate(() => { const vis = (e) => !!e && e.getClientRects().length > 0; return { tab: !!document.querySelector('[data-tab="locator"]'), pins: document.querySelectorAll('.lcpin').length, about: [...document.querySelectorAll('.lconly')].some((e) => !e.hidden), win: !!document.getElementById('win-target'), stored: JSON.stringify({ ...localStorage }).match(/quarry|locator/i) !== null }; });

  console.log('Without the role');
  const pat = await pilot(303), fern = await pilot(302), holly = await pilot(301), own = await pilot(OWN);
  await own.settings(); await own.page.click('#urOpen'); await until(() => has(own, '[data-pilot="302"]'));
  const give = async (id, key, yes) => { const r = own.page.locator('[data-pilot="' + id + '"]'); if (!(await r.locator('.ured').count())) await r.locator('.urh').click(); await r.locator('[data-ur="' + key + '"]').click(); if (yes) await r.locator('[data-ur="yes"]').click(); };
  await give(302, 'fc'); await until(async () => /FC/.test(await text(own, '[data-pilot="302"] .urtags')));
  await fern.poll(); await pat.poll(); await holly.poll(); await sleep(300);
  for (const [n, c, id] of [['a pilot', pat, 303], ['an FC', fern, 302]]) { const t = await noTrace(c); check(n + ': no tab, no marker, no window, nothing in About, no word in the server\'s answer', !t.tab && !t.pins && !t.win && !t.about && !t.stored && !/locator/i.test(sent[id]), JSON.stringify(t)); }
  await pat.settings(); await pat.page.click('#huAddAlt'); await sleep(300); check('"+ Add character" goes straight to EVE for them, asking the usual permissions', /read_location/.test(asked) && !asked.includes(NOTE), asked);

  console.log('The owner gives the role');
  await give(301, 'locator'); check('it asks first', /Give Locator to Holly Holder\?/.test(await text(own, '[data-pilot="301"] .urask'))); await own.page.click('[data-pilot="301"] [data-ur="yes"]');
  await until(async () => /Locator/.test(await text(own, '[data-pilot="301"] .urtags')));
  await fern.settings(); await fern.page.click('#urOpen'); await until(() => has(fern, '[data-pilot="301"]')); await fern.page.click('[data-pilot="301"] .urh');
  check('an FC sees the Locator tag but has no button for it', /Locator/.test(await text(fern, '[data-pilot="301"] .urtags')) && !(await has(fern, '[data-ur="locator"]')));
  await own.page.click('#usersX'); await fern.page.click('#usersX'); await holly.poll();
  check('the LOCATOR tab appears for the holder without a reload', await until(() => has(holly, '#tabs [data-tab="locator"]')));
  await holly.page.click('#tabs [data-tab="locator"]'); await until(async () => /No targets yet/.test(await text(holly, '.lcp')));

  console.log('Targets and killmails');
  await holly.page.fill('#lcName', 'Nobody'); await holly.page.click('.lcp form button'); check('an unknown name is refused in plain words', await until(async () => /EVE knows no pilot with that exact name/.test(await text(holly, '#msg'))));
  await holly.page.fill('#lcName', 'alpha quarry'); await holly.page.click('.lcp form button'); await until(() => has(holly, '[data-target="501"]'));
  check('a target is added by name and opens', await holly.page.isVisible('#win-target') && /Alpha Quarry/.test(await text(holly, '#win-target h2')));
  await holly.page.fill('#lcWant', 'nyx'); await holly.page.press('#lcWant', 'Enter'); await until(() => (stores.get('__locator').get('loc').t[501] || {}).want === NYX);
  check('"Ship we want" is saved', stores.get('__locator').get('loc').t[501].want === NYX);
  check('the intel server is given just the ID', JSON.stringify(await door('loc-ids')) === '{"ids":[501]}');
  await door('loc-hits', { hits: [{ c: 501, t: sec(200), s: sysId('T5ZI-S'), ship: SABRE, lost: 0 }] }); await load(holly);
  await until(() => has(holly, '.lcpin')); const row = () => text(holly, '[data-target="501"]');
  check('a killmail: system, ship and age in the list, "OTHER SHIP"', /OTHER SHIP/.test(await row()) && /Sabre · T5ZI-S · 3 h/.test(await row()), await row());
  check('...a marker with name and age on the map', /Alpha Quarry · 3 h/.test(await text(holly, '.lcpin')));
  await door('loc-hits', { hits: [{ c: 501, t: sec(4), s: sysId('8QT-H4'), ship: NYX, lost: 0 }] }); await load(holly);
  check('seen in the wanted ship: "IN NYX", red marker, flashes once', await until(async () => /IN NYX/.test(await row())) && await holly.page.evaluate((i) => { __nbo.locator.show(i); __nbo.locator.draw(); return document.querySelector('.lcpin').classList.contains('hot') && document.querySelector('.lcpin').classList.contains('ping'); }, 501));
  await holly.page.click('#fitBtn'); await sleep(900);
  check('...still marked with the whole universe in view, and on every tab', await holly.page.isVisible('.lcpin .lcface') && await (async () => { await holly.page.click('#tabs [data-tab="blops"]'); await sleep(200); return holly.page.isVisible('.lcpin .lcface'); })());
  await sleep(3800); check('...then the marker stands still', await holly.page.evaluate(() => { __nbo.locator.draw(); return !document.querySelector('.lcpin').classList.contains('ping'); }));
  await holly.page.locator('.lcpin').dispatchEvent('click'); check('a click on the marker opens the target in LOCATOR', (await holly.page.getAttribute('#tabs [data-tab="locator"]', 'aria-pressed')) === 'true' && await holly.page.isVisible('#win-target'));
  await until(async () => /History[\s\S]*T5ZI-S/.test(await text(holly, '#win-target'))); check('...with the history', /8QT-H4kill in Nyx · 4 min ago/.test(await text(holly, '#win-target')), (await text(holly, '#win-target')).slice(-220));
  await holly.page.evaluate(() => { const i = document.getElementById('lcSeen'); i.focus(); i.value = 'Red'; }); await load(holly); await sleep(200); check('the minute refresh does not wipe what you are typing', (await holly.page.inputValue('#lcSeen')) === 'Red');
  await holly.page.fill('#lcSeen', 'Redeemer'); await holly.page.press('#lcSeen', 'Enter'); check('the ship can be corrected by hand; it says who did', await until(async () => /Redeemer \(Black Ops\)[\s\S]*set by Holly Holder/.test(await text(holly, '#win-target'))));
  await holly.page.fill('#lcPlace', 'Nowhere'); await holly.page.press('#lcPlace', 'Enter'); await sleep(300); check('0.17.119: seen somewhere else: a name that is no system is not taken', /Pick a system/.test(await text(holly, '#msg')) && (stores.get('__locator').get('loc').t[501] || {}).how !== 'hand');
  await holly.page.fill('#lcPlace', 'tama'); await holly.page.press('#lcPlace', 'Enter'); check('...Enter takes the name from the list, nothing is sent yet', (await holly.page.inputValue('#lcPlace')) === 'Tama' && (stores.get('__locator').get('loc').t[501] || {}).how !== 'hand'); await holly.page.press('#lcPlace', 'Enter'); check('...the system typed: the panel, the list and the history say so, and who saw him', await until(async () => /Last seenTama · just now[\s\S]*Howseen by Holly Holder[\s\S]*Tamaseen by Holly Holder/.test((await holly.page.textContent('#win-target')))), (await holly.page.textContent('#win-target')).slice(0, 300)); check('...and the marker on the map stands there', await holly.page.evaluate((id) => { const T = __nbo.locator.LC.T.find((x) => x.id === 501); return T.sys === id; }, sysId('Tama')) && /Tama · now/.test(await row()), await row());
  await door('loc-hits', { hits: [{ c: 501, t: sec(3), s: sysId('8QT-H4'), ship: NYX, lost: 0 }] }); await load(holly); check('...a killmail from before that comes in late: the marker stays', await until(async () => /Tama/.test(await row())));
  await shot(holly, 'loc-place'); await holly.page.click('#lcHere'); check('..."They are here": the system you are in', await until(async () => /Last seen1DQ1-A · just now/.test(await holly.page.textContent('#win-target')))); await load(holly);
  await door('loc-hits', { hits: [{ c: 501, t: sec(-1), s: sysId('8QT-H4'), ship: NYX, lost: 1 }] }); await load(holly); check('loses it: "WANTED SHIP DESTROYED"', await until(async () => /WANTED SHIP DESTROYED/.test(await row())));

  console.log('A locator character');
  await holly.settings(); await holly.page.click('#huAddAlt'); check('a holder is asked: normal or locator, with what the permission means', await holly.page.isVisible('#huAddNormal') && /all of that character's notifications/.test(await text(holly, '#acctAlts')));
  await shot(holly, 'loc-desktop');
  deny = true; await holly.page.click('#huAddLoc'); await holly.page.waitForFunction(() => window.__nbo && __nbo.me().state === 'in'); check('cancelled at EVE: still logged in as the main, nothing added', await until(async () => /locator character was not added/i.test(await holly.page.evaluate(() => document.body.innerText)))); deny = false;
  await until(() => holly.page.evaluate(() => __nbo.hunters.HU.st === 'in')); await until(() => has(holly, '#tabs [data-tab="locator"]')); await holly.settings(); if (!(await has(holly, '#huAddLoc'))) await holly.page.click('#huAddAlt');
  await holly.page.click('#huAddLoc'); await holly.page.waitForFunction(() => window.__nbo && __nbo.me().state === 'in');
  check('EVE is asked for that one permission only', asked === NOTE, asked);
  check('the character is linked: the server has its key, encrypted; this browser keeps nothing of it', await until(() => ((stores.get('__locator').get('lk') || {})[399] || {}).c) && !(await holly.page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).includes('399') && !JSON.stringify([...stores.get('__locator')]).includes('rt-399'));
  notes = [{ notification_id: 5, type: 'LocateCharMsg', timestamp: new Date(Date.now() + 120000).toISOString(), text: 'agentLocation:\n  3: 1\n  5: 30000142\ncharacterID: 501\nmessageIndex: 0\ntargetLocation:\n  3: 1\n  4: 2\n  5: ' + sysId('49-U6U') + '\n  15: 60000001\n' }];
  await lstore().alarm(); await until(() => has(holly, '#tabs [data-tab="locator"]')); await load(holly); await holly.settings();
  check('My characters lists it with its last check', await until(async () => { await load(holly); await holly.page.evaluate(() => __nbo.hunters.poll()); return /Hidden Alt \(out\) · locator · last checked/.test(await text(holly, '#acctAlts')); }), (await text(holly, '#acctAlts')).slice(0, 200));
  await holly.page.click('#tabs [data-tab="locator"]'); check('...and its locate result moved the target', await until(async () => /49-U6U/.test(await row())), await row());
  await own.poll(); await own.settings(); await own.page.click('#urOpen'); await until(() => has(own, '[data-pilot="301"]')); await sleep(400); if (!(await has(own, '[data-pilot="301"] .ured'))) await own.page.click('[data-pilot="301"] .urh');
  check('the owner sees whose it is', await until(async () => /Locator characters: Hidden Alt \(out\)/.test(await text(own, '[data-pilot="301"]'))));

  console.log('On a phone');
  await holly.page.click('#win-settings .wx'); await holly.page.setViewportSize({ width: 390, height: 780 }); await sleep(400);
  check('the list and one target share the panel under the map', await holly.page.isVisible('.lclist')); await holly.page.click('[data-target="501"]'); await sleep(300);
  check('...the target takes the place of the list, inside the panel; nothing sticks out', !(await holly.page.isVisible('.lclist')) && await holly.page.evaluate(() => { const w = document.getElementById('win-target'), p = document.getElementById('rpBody'); return p.contains(w) && p.scrollWidth <= p.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth; }));
  check('...the four tabs fit', await holly.page.evaluate(() => { const r = document.querySelector('[data-tab="locator"]').getBoundingClientRect(); return r.right <= innerWidth && r.left >= 0; }));
  await shot(holly, 'loc-phone'); await holly.page.click('#win-target .wx'); await sleep(200); check('✕ goes back to the list', await holly.page.isVisible('.lclist')); await shot(holly, 'loc-phone-list');

  console.log('Taking it away');
  const r301 = own.page.locator('[data-pilot="301"]'); await r301.locator('[data-ur="locator"]').click(); check('it says what will be deleted', /keys of their locator characters are deleted/.test(await r301.locator('.urask').textContent())); await r301.locator('[data-ur="yes"]').click();
  await until(() => !(stores.get('__locator').get('lk') || {})[399]); check('the key is gone from the server at once', !(stores.get('__locator').get('lk') || {})[399]);
  await holly.poll(); await until(async () => !(await noTrace(holly)).tab); const e = await noTrace(holly); check('the open page drops everything: tab, markers, window', !e.tab && !e.pins && !e.win && !e.about && (await holly.page.evaluate(() => __nbo.locator.LC.T.length)) === 0, JSON.stringify(e));
  const err = all.flatMap((c) => c.log.errors.filter((x) => !/^console: Failed to load resource/.test(x))); check('no page errors', err.length === 0, err.join(' | ').slice(0, 300));
  await browser.close(); srv.close(); for (const r of rooms.values()) clearTimeout(r.keep);
  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
