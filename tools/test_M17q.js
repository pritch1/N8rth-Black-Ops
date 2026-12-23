/* 0.17.71 test: LOCATOR alerts, habits, company, range, route, "due a locate". The page against the real relay (tools/e2e.js). */
const { chromium, serve, check, summary } = require('./harness');
const fs = require('fs'), path = require('path');
const { e2e, sleep, until, ROOT } = require('./e2e');
const UNI = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'universe.json'), 'utf8'));
const SHOT = process.env.SHOT || '', sysId = (n) => UNI.systems.find((s) => s[1] === n)[0], D = sysId('1DQ1-A');
const OWN = 1086224349, P = { [OWN]: 'pritch1', 301: 'Holly Holder', 302: 'Fern Command' }, LOC = { [OWN]: D, 301: D, 302: D }, NYX = 23913, SABRE = 22456, HOOK = 'https://discord.com/api/webhooks/123456789012345678/' + 'k'.repeat(68);
const TARGETS = { 501: 'Alpha Quarry', 502: 'Bravo Quarry' }, NAMES = { 4001: 'Mate One', 4002: 'Mate Two' }, H40 = 'a'.repeat(40);

(async () => {
  const { srv, url } = await serve(), browser = await chromium.launch(), js = (d, s = 200) => new Response(JSON.stringify(d), { status: s }), posts = [], day0 = Math.floor(Date.now() / 86400000) * 86400000 - 86400000;
  const kills = Array.from({ length: 24 }, (_, i) => ({ id: 9000 - i, t: day0 - i * 86400000 + (18 + i % 4) * 3600000, s: sysId(i % 3 ? 'T5ZI-S' : '49-U6U'), m: i % 2 ? [4001] : [4001, 4002] }));
  const { relay, token, rooms, stores, env, pilot, all } = await e2e({ P, LOC, OWN, browser, url, server: async (u, o) => {
    if (/discord\.com/.test(u)) { posts.push(JSON.parse(o.body)); return new Response(null, { status: 204 }); }
    if (/universe\/ids/.test(u)) { const q = JSON.parse(o.body)[0].toLowerCase(), e = Object.entries(TARGETS).find(([, n]) => n.toLowerCase() === q); return js(e ? { characters: [{ id: +e[0], name: e[1] }] } : {}); }
    if (/universe\/names/.test(u)) return js(JSON.parse(o.body).map((i) => ({ id: i, name: i === NYX ? 'Nyx' : NAMES[i] || (UNI.systems.find((s) => s[0] === i) || [])[1] || 'x', category: 'x' })));
    if (/zkillboard\.com\/api\/characterID\/501/.test(u)) return js(kills.map((k) => ({ killmail_id: k.id, zkb: { hash: H40 } })));
    if (/zkillboard\.com\/api\/characterID\/502/.test(u)) return js([]);
    const m = /killmails\/(\d+)\//.exec(u); if (m) { const k = kills.find((x) => x.id === +m[1]); return js({ killmail_id: k.id, killmail_time: new Date(k.t).toISOString(), solar_system_id: k.s, victim: { character_id: 1, ship_type_id: 587 }, attackers: [501, ...k.m].map((c) => ({ character_id: c, ship_type_id: SABRE })) }); }
    return null;
  } });
  const shot = async (c, n) => { if (SHOT) await c.page.screenshot({ path: path.join(SHOT, n + '.png') }); };
  const lstore = () => env.ROOMS.get('__locator'), hits = (h) => lstore().fetch(new Request('https://room/loc-hits', { method: 'POST', body: JSON.stringify({ hits: h }) }));
  const sec = (m) => Math.floor(Date.now() / 1000 - m * 60), load = (c) => c.page.evaluate(() => __nbo.locator.load()), text = (c, sel) => c.page.textContent(sel).catch(() => ''), vis = (c, sel) => c.page.isVisible(sel);

  const own = await pilot(OWN), holly = await pilot(301), fern = await pilot(302);
  const role = async (op, id) => (await relay(new Request('https://relay.example/roles', { method: 'POST', headers: { Origin: 'https://pritch1.github.io', Authorization: 'Bearer ' + await token(OWN), 'Content-Type': 'application/json' }, body: JSON.stringify({ op, id }) }), env)).status;
  for (const [op, id] of [['grantLocator', 301], ['grantLocator', 302], ['grantFC', 302]]) check('(' + op + ' ' + id + ')', (await role(op, id)) === 200);
  for (const r of rooms.values()) r.siteAt = 0;
  for (const c of [own, holly, fern]) { await c.poll(); await until(() => c.page.locator('#tabs [data-tab="locator"]').count()); await c.page.click('#tabs [data-tab="locator"]'); }

  console.log('Habits, company, due a locate');
  await fern.page.fill('#lcName', 'Bravo Quarry'); await fern.page.click('.lcp form button'); await until(() => vis(fern, '[data-target="502"]'));
  check('a target never seen is due a locate: in the list, on the tab and in the window', /1 target · 1 due a fresh locate/.test(await text(fern, '.lcp')) && /Due a fresh locate/.test(await text(fern, '[data-target="502"]')) && (await text(fern, '.lcdue')) === '1' && /Not seen yet: due a locate/.test(await text(fern, '#win-target')));
  await fern.page.fill('#lcName', 'Alpha Quarry'); await fern.page.click('.lcp form button'); await until(() => vis(fern, '[data-target="501"]'));
  check('while older killmails are read, it says so', await until(async () => /Still reading older killmails \(19 to go\)/.test(await text(fern, '#win-target'))), await text(fern, '#win-target'));
  await lstore().alarm(); await load(fern); check('...then the window fills in by itself', await until(async () => /from 24 killmails/.test(await text(fern, '#win-target'))));
  const w = await text(fern, '#win-target');
  check('usual hours, in EVE time', /Usual hours18:00 to 22:00 EVE \(100% of their active hours\)/.test(w) && (await fern.page.locator('#win-target .hbar i').count()) === 24, w);
  check('home systems by days seen', /Seen most inT5ZI-S \(16 days\), 49-U6U \(8 days\)/.test(w)); check('company by name', /Mate Oneon 24 of 24 killsMate Twoon 12 of 24 kills/.test(w));

  console.log('In range? and Route');
  await fern.page.evaluate(() => __nbo.applyRange(__nbo.idx('1DQ1-A'), 0, 5));
  await fern.page.click('#lcInRange'); const rg = await text(fern, '#lcRangeOut'); check('"In range?" answers with the distance, my origin and the ship chosen in Range', /^(In|Out of) range: \d+\.\d ly from 1DQ1-A \(Black Ops reaches 8\.0 ly\)/.test(rg), rg);
  await hits([{ c: 501, t: sec(30), s: sysId('Jita'), ship: SABRE, lost: 0, k: 1, m: [] }]); await load(fern); check('...high-sec: says nobody can jump in', await until(async () => /^No: Jita is high-sec/.test(await text(fern, '#lcRangeOut'))), await text(fern, '#lcRangeOut'));
  await hits([{ c: 501, t: sec(20), s: sysId('T5ZI-S'), ship: SABRE, lost: 0, k: 2, m: [4001] }]); await load(fern); await until(async () => /T5ZI-S/.test(await text(fern, '[data-target="501"]')));
  await shot(fern, 'r3-detail'); await fern.page.click('#lcRoute'); await sleep(400);
  check('"Route" opens BLOPS › Route with their system as the target', (await fern.page.getAttribute('#tabs [data-tab="blops"]', 'aria-pressed')) === 'true' && (await fern.page.getAttribute('#subtabs [data-sub="route"]', 'aria-pressed')) === 'true' && /T5ZI-S/.test(await fern.page.evaluate(() => [...document.querySelectorAll('[data-page="route"] input')].map((i) => i.value).join())));

  await fern.page.evaluate(() => { __nbo.locator.show(501); __nbo.locator.LC.sel = 0; }); await sleep(900); await fern.page.evaluate(() => __nbo.locator.draw());
  { const b = await fern.page.locator('.lcpin .lcface').first().boundingBox(); await fern.page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); }
  check('a real mouse click on a marker opens that target', await until(async () => (await fern.page.getAttribute('#tabs [data-tab="locator"]', 'aria-pressed')) === 'true' && await vis(fern, '#win-target')));

  console.log('Alerts');
  await fern.page.click('#tabs [data-tab="locator"]'); await fern.page.fill('#lcWant', 'nyx'); await fern.page.press('#lcWant', 'Enter'); await until(() => (stores.get('__locator').get('loc').t[501] || {}).want === NYX);
  await load(own); await own.page.click('.lcalbox summary'); check('the owner has the Discord fields', await vis(own, '#lcHook')); await load(fern); check('...an FC with Locator has the alert text but no Discord fields', /You get an alert here/.test(await text(fern, '.lcalbox')) && !(await fern.page.locator('#lcHook').count())); await load(holly); check('...a holder who is not FC has neither', !(await vis(holly, '.lcalbox')));
  await own.page.fill('#lcHook', 'https://example.com/x'); await own.page.click('.lchook .pri'); check('a wrong address is refused in plain words', await until(async () => /not a Discord webhook address/.test(await text(own, '#msg'))));
  await until(() => own.page.locator('#lcHook').count()); await own.page.fill('#lcHook', HOOK); await own.page.fill('#lcHookRole', '998877665544332211'); await own.page.click('.lchook .pri'); check('saved; the page does not show it again', await until(async () => /Discord on/.test(await text(own, '.lcalbox summary'))) && !(await own.page.inputValue('#lcHook')) && (await own.page.inputValue('#lcHookRole')) === '998877665544332211');
  await own.page.click('.lchook button:has-text("Send a test")'); check('a test message', await until(() => posts.length === 1) && await until(async () => /Last message just now: sent/.test(await text(own, '.lcalbox'))), await text(own, '.lcalbox')); await own.page.locator('.lcalbox').scrollIntoViewIfNeeded(); await shot(own, 'r3-owner');
  await hits([{ c: 501, t: sec(3), s: sysId('49-U6U'), ship: NYX, lost: 0, k: 77, m: [4001] }]); for (const c of [own, holly, fern]) await load(c);
  check('a target in the wanted ship: the FC gets an alert on the map', await until(() => vis(fern, '#lcAlert')) && /Alpha Quarry is on a kill in a Nyx, 49-U6U · 3 min ago/.test(await text(fern, '#lcAlert')), await text(fern, '#lcAlert'));
  check('...a holder who is not FC sees IN NYX in the list, but no alert', /IN NYX/.test(await text(holly, '[data-target="501"]')) && !(await vis(holly, '#lcAlert')));
  check('...and Discord got it, with the role', posts.length === 2 && /^<@&998877665544332211> \*\*Alpha Quarry\*\* is on a kill in a \*\*Nyx\*\*, 49-U6U, 3 min ago\./.test(posts[1].content), posts[1] && posts[1].content);
  await fern.page.click('#win-target .wx').catch(() => {}); await fern.page.click('#tabs [data-tab="blops"]'); await shot(fern, 'r3-alert'); await fern.page.click('#lcAlert button:has-text("View")'); check('View opens the target', await vis(fern, '#win-target') && (await fern.page.getAttribute('#tabs [data-tab="locator"]', 'aria-pressed')) === 'true');
  await fern.page.setViewportSize({ width: 390, height: 780 }); await sleep(400); check('on a phone the alert fits', await fern.page.evaluate(() => { const r = document.getElementById('lcAlert').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; })); await shot(fern, 'r3-phone');
  check('...the tabs fit with the number', await fern.page.evaluate(() => { const r = document.querySelector('[data-tab="locator"]').getBoundingClientRect(); return r.right <= innerWidth && r.left >= 0; }));
  await fern.page.click('#lcAlert button:has-text("Dismiss")'); await until(async () => !(await vis(fern, '#lcAlert'))); await load(fern); await sleep(300); check('Dismiss closes it, and it stays closed after the next refresh', !(await vis(fern, '#lcAlert')) && (stores.get('__locator').get('loc').seen || {})[302] === 1);
  check('...the owner still has theirs', await vis(own, '#lcAlert'));
  await fern.page.locator('#win-target .hbar').scrollIntoViewIfNeeded(); check('...the target window does not stick out', await fern.page.evaluate(() => { const p = document.getElementById('rpBody'); return p.scrollWidth <= p.clientWidth + 1; })); await shot(fern, 'r3-phone-habits');
  check('nothing about targets is kept in the browser', !(await fern.page.evaluate(() => /quarry/i.test(JSON.stringify({ ...localStorage, ...sessionStorage })))));
  await role('revokeLocator', 302); for (const r of rooms.values()) r.siteAt = 0; await fern.poll(); check('role taken away: tab, window and alert are gone', await until(() => fern.page.evaluate(() => !document.getElementById('lcAlert') && !document.querySelector('[data-tab="locator"]') && !__nbo.locator.LC.al)));
  const err = all.flatMap((c) => c.log.errors.filter((x) => !/^console: Failed to load resource/.test(x))); check('no page errors', err.length === 0, err.join(' | ').slice(0, 300));
  await browser.close(); srv.close(); for (const r of rooms.values()) clearTimeout(r.keep);
  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
