/* 0.17.87 test: Send out. The page against the real relay (tools/e2e.js), EVE pretended: planning, sending, the pilot's card, the switch, the key for a closed browser, who hears what. */
const { chromium, serve, check, summary } = require('./harness');
const fs = require('fs'), path = require('path');
const { e2e, sleep, until, ROOT } = require('./e2e');
const UNI = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'universe.json'), 'utf8')), SHOT = process.env.SHOT || '';
const sysId = (n) => UNI.systems.find((s) => s[1] === n)[0], D = sysId('1DQ1-A'), Y = sysId('Y-OMTZ'), K4 = sysId('4K-TRB'), M2 = sysId('M2-XFE');
const OWN = 1086224349, P = { [OWN]: 'pritch1', 301: 'Hanna Hunter', 302: 'Fern Command', 303: 'Tom Trouble', 304: 'Pat Pilot', 305: 'Holly Closed' };
const LOC = { [OWN]: D, 301: D, 302: D, 303: D, 304: D, 305: D }, WP = 'esi-ui.write_waypoint.v1', L0 = 'esi-location.read_location.v1', ON = 'esi-location.read_online.v1';

(async () => {
  const { srv, url } = await serve(), browser = await chromium.launch(), js = (d, s = 200) => new Response(d === null ? null : JSON.stringify(d), { status: s });
  const way = [], game = { 305: true }, look = []; let asked = '', eveNo = false, revoked = false;
  const { rooms, stores, relay, env, sent, token, pilot, all } = await e2e({ P, LOC, OWN, browser, url, scopes: { 301: [L0, WP], 305: [L0, WP, ON] },
    server: async (u, o, token) => {
      if (/oauth\/token/.test(u)) { if (revoked) return js({ error: 'invalid_grant' }, 400); const id = +/refresh_token=rt-(\d+)/.exec(o.body)[1]; return js({ access_token: await token(id), refresh_token: 'rt-' + id + '-secret', expires_in: 1199 }); }
      const c = o.headers && o.headers.Authorization ? JSON.parse(Buffer.from(o.headers.Authorization.split('.')[1], 'base64url')).sub.split(':')[2] : '';
      if (/\/online\//.test(u)) { look.push(c); return js({ online: !!game[c] }); }
      if (/characters\/\d+\/location/.test(u)) return js({ solar_system_id: LOC[c] });
      if (/autopilot\/waypoint/.test(u)) { if (eveNo) return js({}, 502); way.push('server ' + c + ' ' + new URL(u).searchParams.get('destination_id')); return js(null, 204); }
      return null;
    },
    client: async (u, route, rq, token) => {
      const H = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
      if (/oauth\/authorize/.test(u)) { const q = new URL(u).searchParams; asked = q.get('scope'); await route.fulfill({ status: 302, headers: { location: q.get('redirect_uri') + '?code=c305&state=' + q.get('state') } }); return true; }
      if (/oauth\/token/.test(u) && /code=c305/.test(rq.postData() || '')) { await route.fulfill({ status: 200, headers: H, body: JSON.stringify({ access_token: await token(305), refresh_token: 'rt-305-secret', expires_in: 1199 }) }); return true; }
      if (/autopilot\/waypoint/.test(u)) { const c = JSON.parse(Buffer.from(rq.headers().authorization.split('.')[1], 'base64url')).sub.split(':')[2]; way.push('page ' + c + ' ' + new URL(u).searchParams.get('destination_id')); await route.fulfill({ status: 204, headers: H, body: '' }); return true; }
      if (/universe\/system_kills/.test(u)) { await route.fulfill({ status: 200, headers: H, body: JSON.stringify(UNI.systems.filter((s) => s[2] === UNI.systems.find((x) => x[0] === D)[2]).map((s, i) => ({ system_id: s[0], npc_kills: 100 + (i * 37) % 900, ship_kills: 0, pod_kills: 0 }))) }); return true; }
      if (/universe\/system_jumps/.test(u)) { await route.fulfill({ status: 200, headers: H, body: '[]' }); return true; }
      return false;
    } });
  const as = async (id, body, m) => { for (const r of rooms.values()) r.rate.clear(); const r = await relay(new Request('https://north-black-ops-relay.northblackops.workers.dev/r/n8rth/send', { method: m || 'POST', headers: { Origin: 'https://pritch1.github.io', Authorization: 'Bearer ' + await token(id) }, body: m === 'GET' ? undefined : JSON.stringify(body) }), env); return { s: r.status, j: await r.json() }; };
  const role = async (op, id) => relay(new Request('https://x.example/roles', { method: 'POST', headers: { Origin: 'https://pritch1.github.io', Authorization: 'Bearer ' + await token(OWN) }, body: JSON.stringify({ op, id, name: P[id] }) }), env);
  const text = (c, s) => c.page.$eval(s, (e) => e.innerText.replace(/\s+/g, ' ').trim()).catch(() => ''), shot = async (c, n) => { if (SHOT) await c.page.screenshot({ path: path.join(SHOT, n + '.png') }); };
  const room = () => stores.get('n8rth');

  console.log('Told once, on by default');
  const own = await pilot(OWN), phone = { viewport: { width: 390, height: 844 }, mobile: true, touch: true }, hanna = await pilot(301, phone), fern = await pilot(302, phone), tom = await pilot(303, { hu: { role: 'trouble', share: 'on' } }), pat = await pilot(304);
  check('nobody is told anything before', !(await hanna.page.isVisible('#soCard')) && !(await tom.page.isVisible('#soCard')));
  await role('grantFC', 302); await role('grantHunter', 301); await hanna.poll();
  check('made a Hunter: a card says the FC can set the destination, and has Turn off', await until(async () => /Hanna Hunter is a Hunter now Your FC can set your destination in EVE\. Turn it off here, or any time in Settings › My characters\./.test(await text(hanna, '#soCard'))) && await hanna.page.isVisible('#soCard [data-a="off"]') && await hanna.page.isVisible('#soCard [data-a="allow"]'), await text(hanna, '#soCard')); await shot(hanna, 'so-hunter');
  check('it fits a phone', await hanna.page.evaluate(() => { const r = document.getElementById('soCard').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth + 1; }));
  await hanna.page.click('#soCard [data-a="ok"]'); await until(async () => !(await hanna.page.isVisible('#soCard'))); await hanna.poll(); check('OK: not told again', !(await hanna.page.isVisible('#soCard')) && room().get('send').told.includes(301));

  console.log('The FC plans');
  await fern.poll(); await fern.page.click('#tabs [data-tab="hunters"]'); await until(() => fern.page.isVisible('#soTabs')); await pat.page.click('#tabs [data-tab="hunters"]');
  check('only an FC or Admin has the tab', !(await pat.page.isVisible('#soTabs')) && (await as(304, {}, 'GET')).s === 404 && (await as(304, { op: 'go', list: [[301, Y]] })).s === 404);
  await fern.page.click('[data-so="send"]'); await until(async () => /Hanna Hunter/.test(await text(fern, '#soRows')));
  check('hunters and trouble makers are listed, fleet is not', /Hanna Hunter.*Tom Trouble/.test(await text(fern, '#soRows')) && !/Pat Pilot|pritch1/.test(await text(fern, '#soRows')), await text(fern, '#soRows'));
  await fern.page.fill('#soFrom', '1DQ1-A'); await fern.page.click('#soSug'); const boxes = () => fern.page.$$eval('.sob', (l) => l.map((x) => x.value));
  check('Suggest a spread fills every box, no two the same', await until(async () => { const b = await boxes(); return b.length === 2 && b.every(Boolean) && b[0] !== b[1]; }), (await boxes()).join());
  { const s = (await boxes()).map((n) => UNI.systems.find((x) => x[1] === n)), d = UNI.systems.find((x) => x[0] === D), ly = (a) => Math.hypot(a[6 - 2] - d[4], a[5] - d[5], a[6] - d[6]); void ly; check('...none of them the staging or high-sec', s.every((x) => x && x[0] !== D && x[3] < 0.45)); }
  await fern.page.click('#soSave'); check('a plan can be saved', await until(async () => (await fern.page.$$eval('#soLoad option', (l) => l.length)) === 2));
  const box = (n) => fern.page.locator('.sor[data-pilot="' + n + '"] .sob');
  await box(301).fill('nonsense'); await box(303).fill('4K-TRB'); await box(303).blur(); check('a system EVE does not know cannot be sent', await fern.page.isDisabled('#soGo') && await box(301).getAttribute('aria-invalid') === 'true');
  await box(301).click(); await box(301).fill(''); await box(301).pressSequentially('y-om'); await fern.page.click('.sbo'); check('the same search as every system box, and the jumps beside it', (await box(301).inputValue()) === 'Y-OMTZ' && /3 jumps/.test(await text(fern, '.sor[data-pilot="301"] .soj')), await text(fern, '.sor[data-pilot="301"]')); await shot(fern, 'so-plan');

  console.log('Sent');
  await fern.page.click('#soGo'); await until(async () => /Change/.test(await text(fern, '.soft'))); await hanna.poll(); await tom.poll();
  check('Hanna: her own page sets it in EVE and says so', await until(() => way.includes('page 301 ' + Y)) && await until(async () => /Fern Command wants you in Y-OMTZ ✓ Destination set in EVE, 3 jumps/.test(await text(hanna, '#soCard'))), way.join() + ' ' + await text(hanna, '#soCard')); await shot(hanna, 'so-order');
  check('Tom has no permission: he still sees where, and can allow it', await until(async () => /wants you in 4K-TRB Not set in EVE: no permission yet/.test(await text(tom, '#soCard'))) && await tom.page.isVisible('#soCard [data-a="allow"]') && await tom.page.isVisible('#soCard [data-a="off"]'), await text(tom, '#soCard'));
  check('NOBODY HEARS WHERE ANOTHER IS SENT: not in the server\'s answers to Hanna, Tom or Pat', !sent[301].includes(String(K4)) && !sent[303].includes(String(Y)) && !sent[304].includes(String(Y)) && !sent[304].includes(String(K4)) && sent[301].includes(String(Y)));
  await fern.page.evaluate(() => __nbo.send.poll()); check('the FC sees how far, and who could not', await until(async () => /Y-OMTZ 3 jumps/.test(await text(fern, '.sor[data-pilot="301"]')) && /4K-TRB No permission/.test(await text(fern, '.sor[data-pilot="303"]'))), await text(fern, '#soRows'));
  LOC[301] = Y; await hanna.page.evaluate(() => __nbo.pollNow()); await until(() => hanna.page.evaluate(() => __nbo.me().sys === 'Y-OMTZ')); await hanna.poll(); await fern.page.evaluate(() => __nbo.send.poll()); check('...and who is there', await until(async () => /Y-OMTZ ✓ There/.test(await text(fern, '.sor[data-pilot="301"]')))); await shot(fern, 'so-watch');
  check('the audit trail says how many, never where', room().get('cfg').audit.some((a) => a.what === 'sent 2 pilots out') && !JSON.stringify(room().get('cfg').audit).includes('OMTZ'));
  await hanna.page.click('#soCard [data-a="ok"]'); await hanna.page.reload(); await until(() => hanna.page.evaluate(() => window.__nbo && __nbo.hunters.HU.st === 'in')); await sleep(300); check('OK closes the order for good, also after a reload; it is set once', !(await hanna.page.isVisible('#soCard')) && way.filter((x) => /page 301/.test(x)).length === 1);

  console.log('Switched off');
  await hanna.settings(); await until(() => hanna.page.isVisible('[data-so-sw="301"]')); check('Settings, My characters has the switch, ON', (await text(hanna, '.socr')) === 'FC may set my destination Hanna Hunter: while this page is open Allow with the browser closed ON', await text(hanna, '.socr'));
  await hanna.page.click('[data-so-sw="301"]'); await until(async () => /OFF/.test(await text(hanna, '[data-so-sw="301"]'))); way.length = 0;
  await fern.page.evaluate(() => __nbo.send.poll()); await fern.page.click('#soEdit'); await box(301).fill('M2-XFE'); await fern.page.click('#soGo'); await until(async () => /M2-XFE Switched off/.test(await text(fern, '.sor[data-pilot="301"]'))); await hanna.poll(); await sleep(400);
  check('OFF: nothing is set in EVE; the FC sees it; the pilot still sees where they are wanted', !way.some((x) => /301/.test(x)) && /wants you in M2-XFE Not set in EVE: you switched that off/.test(await text(hanna, '#soCard')), way.join() + await text(hanna, '#soCard'));
  await hanna.page.evaluate(() => document.querySelector('#soCard [data-a="set"]').click()); check('...and can set it by hand', await until(() => way.includes('page 301 ' + M2)));

  console.log('With the browser closed');
  await role('grantHunter', 305); let holly = await pilot(305); await until(async () => /Holly Closed is a Hunter now/.test(await text(holly, '#soCard')));
  await holly.page.click('#soCard [data-a="allow"]'); check('one login at EVE, asking three permissions only', await until(() => asked === WP + ' ' + ON + ' ' + L0), asked);
  check('back: allowed', await until(async () => !!(room().get('wk') || {})[305]) && await until(() => holly.page.evaluate(() => (__nbo.send.SO.mine.get(305) || {}).key === true)));
  check('the key is stored sealed and never sent to a page', !JSON.stringify([...room()]).includes('rt-305') && !/"c":|"iv":|rt-305/.test(sent[305]));
  await holly.ctx.close(); all.splice(all.indexOf(holly), 1); const R = rooms.get('n8rth'); R.roster.delete(305); way.length = 0; LOC[305] = K4; R.seenAt.clear();
  let r = await as(302, {}, 'GET'), h = r.j.pilots.find((x) => x.id === 305); check('nothing open: the server still finds her in the game, and where', h && !h.live && h.key && h.game === true && h.sys === K4, JSON.stringify(h));
  r = await as(302, { op: 'go', list: [[305, Y]] }); h = r.j.pilots.find((x) => x.id === 305); check('sent: our server sets it in EVE at once', way.join() === 'server 305 ' + Y && h.order.st === 'set', way.join() + JSON.stringify(h));
  game[305] = false; r = await as(302, { op: 'go', list: [[305, M2]] }); h = r.j.pilots.find((x) => x.id === 305); check('not in the game: said so, nothing sent', h.order.st === 'out' && way.length === 1);
  game[305] = true; R.seenAt.get(305).at = 0; r = await as(302, {}, 'GET'); h = r.j.pilots.find((x) => x.id === 305); check('...and set as soon as she logs in, once', h.order.st === 'set' && way[1] === 'server 305 ' + M2 && way.length === 2, way.join());
  eveNo = true; r = await as(302, { op: 'go', list: [[305, Y]] }); check('EVE refuses: the FC hears it', r.j.pilots.find((x) => x.id === 305).order.st === 'err'); eveNo = false;
  look.length = 0; await as(302, {}, 'GET'); await as(302, {}, 'GET'); check('EVE is not asked more than twice a minute', look.length === 0);

  console.log('Promises');
  await as(305, { op: 'off' }); check('switching it off deletes the key', !(room().get('wk') || {})[305] && (await as(302, { op: 'go', list: [[305, Y]] })).j.error === 'nobody');
  await as(305, { op: 'on' }); await as(305, { op: 'key', rt: 'rt-305-secret', cid: env.CLIENT_IDS }); check('...and it can be allowed again', !!room().get('wk')[305]);
  await relay(new Request('https://x.example/r/n8rth/leave', { method: 'POST', headers: { Origin: 'https://pritch1.github.io', Authorization: 'Bearer ' + await token(305) }, body: '{}' }), env); look.length = 0; R.seenAt.clear(); r = await as(302, {}, 'GET'); check('sharing OFF or logged out: not looked up at EVE, not on the FC\'s list', !look.length && !r.j.pilots.some((x) => x.id === 305));
  check('a made-up key, another app or a plain pilot is refused', (await as(305, { op: 'key', rt: 'rt-301-xxxxx', cid: env.CLIENT_IDS })).j.error === 'bad_key' && (await as(305, { op: 'key', rt: 'rt-305-secret', cid: 'other' })).j.error === 'bad_key' && (await as(304, { op: 'key', rt: 'rt-304-secret', cid: env.CLIENT_IDS })).j.error === 'not_a_hunter');
  check('a pilot cannot be sent by a hunter, nor a fleet pilot by an FC', (await as(301, { op: 'go', list: [[303, Y]] })).s === 404 && (await as(302, { op: 'go', list: [[304, Y]] })).j.error === 'nobody');
  await role('revokeHunter', 305); check('no Hunter any more: the key goes', !(room().get('wk') || {})[305]);
  await role('grantHunter', 305); await as(305, { op: 'key', rt: 'rt-305-secret', cid: env.CLIENT_IDS }); R.so.quiet = []; revoked = true; R.fkTok.clear(); R.seenAt.clear(); await as(302, {}, 'GET'); check('taken back on EVE\'s own page: the key goes', !(room().get('wk') || {})[305]); revoked = false;
  await as(305, { op: 'key', rt: 'rt-305-secret', cid: env.CLIENT_IDS }); await R.fetch(new Request('https://room/gone', { method: 'POST', headers: { 'X-NBO-Who': JSON.stringify({ id: 305, name: P[305] }) } })); check('left the corporation: key and order go', !(room().get('wk') || {})[305] && !room().get('send').o[305]);

  console.log('Home');
  LOC[301] = Y; await as(302, { op: 'go', list: [[301, Y], [303, K4]] }); await fern.page.evaluate(() => __nbo.send.poll()); await until(() => fern.page.isVisible('#soBack')); await fern.page.click('#soBack'); check('Recall all sends everybody to the staging', await until(() => { const o = room().get('send').o; return o[301].sys === D && o[303].sys === D; }), JSON.stringify(room().get('send').o));
  await fern.page.click('#soEdit'); await box(301).fill(''); await box(303).fill(''); check('empty boxes take the orders back', /Take back 2/.test(await text(fern, '#soGo'))); await fern.page.click('#soGo'); await until(() => !Object.keys(room().get('send').o).length); check('...and they are gone', !Object.keys(room().get('send').o).length);
  check('phone: nothing wider than the screen, thumbs fit', await fern.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('#soBody .btn:not([hidden]),.sob,.sotabs button')].filter((e) => e.offsetParent).every((e) => e.getBoundingClientRect().height >= 40)));
  for (const [n, c] of [['Hanna', hanna], ['Fern', fern], ['Tom', tom], ['Pat', pat], ['the owner', own]]) { const e = c.log.errors.filter((x) => !/^console: Failed to load resource/.test(x)); check('no page errors: ' + n, !e.length, e.slice(0, 3).join(' | ')); }
  for (const r of rooms.values()) clearTimeout(r.keep); await browser.close(); srv.close(); process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
