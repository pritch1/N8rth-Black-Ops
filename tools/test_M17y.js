/* 0.17.87 test: Send out. The page against the real relay (tools/e2e.js), EVE pretended: planning, sending, the pilot's card, the switch, the key for a closed browser, who hears what. */
const { chromium, serve, check, summary } = require('./harness');
const fs = require('fs'), path = require('path');
const { e2e, sleep, until, ROOT } = require('./e2e');
const UNI = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'universe.json'), 'utf8')), SHOT = process.env.SHOT || '';
const sysId = (n) => UNI.systems.find((s) => s[1] === n)[0], D = sysId('1DQ1-A'), Y = sysId('Y-OMTZ'), K4 = sysId('4K-TRB'), M2 = sysId('M2-XFE');
const OWN = 1086224349, P = { [OWN]: 'pritch1', 301: 'Hanna Hunter', 302: 'Fern Command', 303: 'Tom Trouble', 304: 'Pat Pilot', 305: 'Holly Closed' };
const LOC = { [OWN]: D, 301: D, 302: D, 303: D, 304: D, 305: D }, WP = 'esi-ui.write_waypoint.v1', L0 = 'esi-location.read_location.v1', ON = 'esi-location.read_online.v1';

(async () => {
  const SC = { 301: [L0, WP], 305: [L0, WP, ON] };
  const { srv, url } = await serve(), browser = await chromium.launch(), js = (d, s = 200) => new Response(d === null ? null : JSON.stringify(d), { status: s });
  const way = [], game = { 305: true }, look = [], ours = new Set(), left = new Set(), slow = {}, spent = new Set(); let asked = '', eveNo = false, revoked = false, strict = false, sovDown = false, nrt = 0;
  const DR = UNI.systems.find((x) => x[0] === D)[2];
  const { rooms, stores, relay, env, sent, token, pilot, all } = await e2e({ P, LOC, OWN, browser, url, scopes: SC,
    server: async (u, o, token) => {
      if (/affiliation/.test(u) && left.size) return js(JSON.parse(o.body).map((i) => ({ character_id: i, corporation_id: left.has(i) ? 555 : 98335809, alliance_id: 99010468 })));
      if (/oauth\/token/.test(u)) {
        const rt = decodeURIComponent(/refresh_token=([^&]+)/.exec(o.body)[1]), id = +/rt-(\d+)/.exec(rt)[1]; if (revoked || (strict && spent.has(rt))) return js({ error: 'invalid_grant' }, 400); if (strict) spent.add(rt);
        if (slow.token) await sleep(slow.token); return js({ access_token: await token(id), refresh_token: strict ? 'rt-' + id + '-secret' + ++nrt : 'rt-' + id + '-secret', expires_in: 1199 });
      }
      const c = o.headers && o.headers.Authorization ? JSON.parse(Buffer.from(o.headers.Authorization.split('.')[1], 'base64url')).sub.split(':')[2] : '';
      if (/\/online\//.test(u)) { look.push(c); if (slow.online) await sleep(slow.online); return js({ online: !!game[c] }); }
      if (/characters\/\d+\/location/.test(u)) return js({ solar_system_id: LOC[c] });
      if (/autopilot\/waypoint/.test(u)) { if (eveNo) return js({}, 502); if (slow.way) { const ms = slow.way; slow.way = 0; await sleep(ms); } way.push('server ' + c + ' ' + new URL(u).searchParams.get('destination_id')); return js(null, 204); }
      return null;
    },
    client: async (u, route, rq, token) => {
      const H = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
      if (/oauth\/authorize/.test(u)) { const q = new URL(u).searchParams; asked = q.get('scope'); await route.fulfill({ status: 302, headers: { location: q.get('redirect_uri') + '?code=c305&state=' + q.get('state') } }); return true; }
      if (/oauth\/token/.test(u) && /code=c305/.test(rq.postData() || '')) { await route.fulfill({ status: 200, headers: H, body: JSON.stringify({ access_token: await token(305), refresh_token: 'rt-305-secret', expires_in: 1199 }) }); return true; }
      if (/autopilot\/waypoint/.test(u)) { const c = JSON.parse(Buffer.from(rq.headers().authorization.split('.')[1], 'base64url')).sub.split(':')[2]; way.push('page ' + c + ' ' + new URL(u).searchParams.get('destination_id')); await route.fulfill({ status: 204, headers: H, body: '' }); return true; }
      if (/universe\/system_kills/.test(u)) { await route.fulfill({ status: 200, headers: H, body: JSON.stringify(UNI.systems.filter((s) => s[2] === UNI.systems.find((x) => x[0] === D)[2]).map((s, i) => ({ system_id: s[0], npc_kills: 100 + (i * 37) % 900, ship_kills: 0, pod_kills: 0 }))) }); return true; }
      if (/sovereignty\/map/.test(u)) { await route.fulfill({ status: sovDown ? 502 : 200, headers: H, body: JSON.stringify([...ours].map((i) => ({ system_id: i, alliance_id: 99010468 }))) }); return true; }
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
  const near = UNI.systems.filter((s) => s[2] === DR && s[0] !== D && s[3] < 0.45); for (const s of near) if (!near.slice(0, 14).includes(s)) ours.add(s[0]); /* all of the region but 14 systems is ours, and busy */
  await fern.page.fill('#soFrom', '1DQ1-A'); sovDown = true; await fern.page.evaluate(() => { __nbo.intel.IN.sov = null; __nbo.intel.IN.sovAt = __nbo.intel.IN.sovTried = 0; }); /* intel read the sov at login */ await fern.page.click('#soSug'); check('EVE does not say who owns what: nothing is suggested, it could be our own space', await until(async () => /could be our own/.test(await text(fern, '#msg'))) && !(await fern.page.$$eval('.sob', (l) => l.some((x) => x.value)))); sovDown = false; await fern.page.evaluate(() => { __nbo.intel.IN.sovTried = 0; });
  await fern.page.click('#soSug'); const boxes = () => fern.page.$$eval('.sob', (l) => l.map((x) => x.value));
  check('Suggest a spread fills every box, no two the same', await until(async () => { const b = await boxes(); return b.length === 2 && b.every(Boolean) && b[0] !== b[1]; }), (await boxes()).join());
  { const s = (await boxes()).map((n) => UNI.systems.find((x) => x[1] === n)), d = UNI.systems.find((x) => x[0] === D), ly = (a) => Math.hypot(a[6 - 2] - d[4], a[5] - d[5], a[6] - d[6]); void ly; check('...none of them the staging or high-sec', s.every((x) => x && x[0] !== D && x[3] < 0.45)); check('...nor our own space, on a page that never opened Pulse', s.every((x) => !ours.has(x[0])), s.map((x) => x[1]).join()); }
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

  { const h = await pilot(301, { viewport: { width: 1280, height: 800 } }); const over = (c) => c.page.evaluate(() => { const r = (e) => e.getBoundingClientRect(), k = r(document.getElementById('soCard')); return [...document.querySelectorAll('#top button,#top input,#top a,#tools button')].filter((e) => e.offsetParent).filter((e) => { const b = r(e); return k.left < b.right && b.left < k.right && k.top < b.bottom && b.top < k.bottom; }).map((e) => e.id || e.textContent).join(); });
    check('the card covers no tab, no search and no tool, on a PC and on a phone', await h.page.isVisible('#soCard') && (await shot(h, 'so-pc'), !(await over(h))) && await tom.page.isVisible('#soCard') && !(await over(tom)) && (await tom.page.setViewportSize({ width: 360, height: 740 }), await sleep(200), await shot(tom, 'so-360'), !(await over(tom))), await over(h) + '|' + await over(tom)); await h.ctx.close(); all.splice(all.indexOf(h), 1); await tom.page.setViewportSize({ width: 1400, height: 900 }); }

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

  console.log('At the same moment');
  slow.way = 700; const a1 = as(302, { op: 'go', list: [[305, K4]] }); await sleep(200); const a2 = as(302, { op: 'go', list: [[305, M2]] }); await a1; r = await a2; check('a new order while EVE is still busy with the last: EVE gets the newest one last', way[way.length - 1] === 'server 305 ' + M2 && r.j.pilots.find((x) => x.id === 305).order.st === 'set' && r.j.pilots.find((x) => x.id === 305).order.sys === M2, way.slice(-3).join());
  strict = true; R.fkTok.clear(); R.seenAt.clear(); await Promise.all([as(302, {}, 'GET'), as(302, { op: 'go', list: [[305, Y]] }), as(302, {}, 'GET')]); check('EVE that takes every key once only: two askers share one renewal, the key lives', !!room().get('wk')[305] && room().get('send').o[305].st === 'set'); strict = false;
  game[305] = false; await as(302, { op: 'go', list: [[305, K4]] }); game[305] = true; way.length = 0; await R.sendTick(Date.now()); check('nobody looks any more: an order that waited is still set when she logs in', way.join() === 'server 305 ' + K4);

  { /* the alarm really is set, and stops for who logged out */ const S = R.state.storage, al = []; S.setAlarm = async (t) => { al.push(Math.round((t - Date.now()) / 1000)); };
    game[305] = false; await as(302, { op: 'go', list: [[305, Y]] }); check('an order that waits wakes the server in a minute', al.some((x) => x > 0 && x <= 60), al.join()); eveNo = true; game[305] = true; al.length = 0; await as(302, { op: 'go', list: [[305, M2]] }); check('...also when EVE refused it once', al.some((x) => x > 0 && x <= 60)); eveNo = false;
    game[305] = false; await as(302, { op: 'go', list: [[305, Y]] }); await relay(new Request('https://x.example/r/n8rth/leave', { method: 'POST', headers: { Origin: 'https://pritch1.github.io', Authorization: 'Bearer ' + await token(305) }, body: '{}' }), env); look.length = 0; way.length = 0; game[305] = true; const next = await R.sendTick(Date.now()); check('logged out here while the order waits: EVE is not asked and nothing is set', !look.length && !way.length && next > 3600000, next + ' ' + look.length + ' ' + way.join());
    await R.sendQuiet(305, false); await R.sendTick(Date.now()); check('...back again: it is', way.join() === 'server 305 ' + Y); 
    game[305] = true; await as(302, { op: 'go', list: [[305, M2]] }); R.so.o[305].st = 'out'; slow.online = 500; al.length = 0; const run = R.alarm(); await sleep(200); await S.put('fk', { 302: { name: P[302], cid: env.CLIENT_IDS, c: 'x', iv: 'x' } }); await run; slow.online = 0; check('a fleet key given while the server is busy with Send out: the fleet watch goes on', al[al.length - 1] <= 120, al.join()); await S.delete('fk'); S.setAlarm = async () => {}; }

  console.log('Promises');
  await as(305, { op: 'off' }); check('switching it off deletes the key', !(room().get('wk') || {})[305] && (await as(302, { op: 'go', list: [[305, Y]] })).j.error === 'nobody');
  look.length = 0; await as(305, { op: 'on' }); await as(305, { op: 'key', rt: 'rt-305-secret', cid: env.CLIENT_IDS, share: 'off' }); check('a character that shares nothing: its key is kept, but it is not looked up and not listed', !!room().get('wk')[305] && !look.length && !(await as(302, {}, 'GET')).j.pilots.some((x) => x.id === 305)); await as(305, { op: 'key', rt: 'rt-305-secret', cid: env.CLIENT_IDS, share: 'on' }); check('...and it can be allowed again', !!room().get('wk')[305]);
  await relay(new Request('https://x.example/r/n8rth/leave', { method: 'POST', headers: { Origin: 'https://pritch1.github.io', Authorization: 'Bearer ' + await token(305) }, body: '{}' }), env); look.length = 0; R.seenAt.clear(); r = await as(302, {}, 'GET'); check('sharing OFF or logged out: not looked up at EVE, not on the FC\'s list', !look.length && !r.j.pilots.some((x) => x.id === 305));
  check('a made-up key, another app or a plain pilot is refused', (await as(305, { op: 'key', rt: 'rt-301-xxxxx', cid: env.CLIENT_IDS })).j.error === 'bad_key' && (await as(305, { op: 'key', rt: 'rt-305-secret', cid: 'other' })).j.error === 'bad_key' && (await as(304, { op: 'key', rt: 'rt-304-secret', cid: env.CLIENT_IDS })).j.error === 'not_a_hunter');
  check('a pilot cannot be sent by a hunter, nor a fleet pilot by an FC', (await as(301, { op: 'go', list: [[303, Y]] })).s === 404 && (await as(302, { op: 'go', list: [[304, Y]] })).j.error === 'nobody');
  slow.token = 600; { const k = as(305, { op: 'key', rt: 'rt-305-secret', cid: env.CLIENT_IDS, share: 'on' }); await sleep(250); await relay(new Request('https://x.example/r/n8rth/leave', { method: 'POST', headers: { Origin: 'https://pritch1.github.io', Authorization: 'Bearer ' + await token(305) }, body: '{}' }), env); look.length = 0; await k; check('logged out while the key is being checked: she stays off the list', !look.length && !(await as(302, {}, 'GET')).j.pilots.some((x) => x.id === 305)); } slow.token = 0;
  { /* the FC's page has just started a look-up; it is still renewing her login when she logs out */
    await as(305, { op: 'key', rt: 'rt-305-secret', cid: env.CLIENT_IDS, share: 'on' }); await sleep(100); R.seenAt.clear(); R.fkTok.clear(); slow.token = 600; const q = as(302, {}, 'GET'); await sleep(250); const mid = R.reach.has(305);
    await relay(new Request('https://x.example/r/n8rth/leave', { method: 'POST', headers: { Origin: 'https://pritch1.github.io', Authorization: 'Bearer ' + await token(305) }, body: '{}' }), env); look.length = 0; await q; await until(() => !R.reach.has(305)); slow.token = 0;
    check('logged out in the middle of a look-up: EVE is not asked any more', mid && !look.length, mid + ' ' + look.join()); }
  left.add(305); room().get('wk')[305].corpAt = 0; R.wk[305].corpAt = 0; (await import(require('url').pathToFileURL(path.join(ROOT, 'server', 'eve.js')).href)).whereCache.clear(); await R.sendTick(Date.now()); check('left the corporation while logged out here: the key goes too', !(room().get('wk') || {})[305]); left.clear(); (await import(require('url').pathToFileURL(path.join(ROOT, 'server', 'eve.js')).href)).whereCache.clear();
  await as(305, { op: 'key', rt: 'rt-305-secret', cid: env.CLIENT_IDS, share: 'on' }); R.wk[305].used = Date.now() - 31 * 86400000; await R.sendTick(Date.now()); check('30 days unused: the key goes', !(room().get('wk') || {})[305]);
  SC[305] = [L0, WP]; check('a key without all three permissions is not taken', (await as(305, { op: 'key', rt: 'rt-305-secret', cid: env.CLIENT_IDS, share: 'on' })).j.error === 'bad_key'); SC[305] = [L0, WP, ON];
  slow.token = 600; for (const [what, act] of [['Hunter is taken away', () => role('revokeHunter', 305)], ['she switches it off', () => as(305, { op: 'off' })]]) { await role('grantHunter', 305); await as(305, { op: 'on' }); const k = as(305, { op: 'key', rt: 'rt-305-secret', cid: env.CLIENT_IDS, share: 'on' }); await sleep(250); await act(); check('while EVE checks a new key, ' + what + ': it is not stored', (await k).j.error === 'not_a_hunter' && !(room().get('wk') || {})[305]); } slow.token = 0; await as(305, { op: 'on' });
  await role('grantHunter', 305); await as(305, { op: 'key', rt: 'rt-305-secret', cid: env.CLIENT_IDS, share: 'on' }); check('(a key again)', !!room().get('wk')[305]);
  await role('revokeHunter', 305); check('no Hunter any more: the key goes', !(room().get('wk') || {})[305]);
  await role('grantHunter', 305); await as(305, { op: 'key', rt: 'rt-305-secret', cid: env.CLIENT_IDS, share: 'on' }); R.so.quiet = []; revoked = true; R.fkTok.clear(); R.seenAt.clear(); await as(302, {}, 'GET'); check('taken back on EVE\'s own page: the key goes', !(room().get('wk') || {})[305]); revoked = false;
  await as(305, { op: 'key', rt: 'rt-305-secret', cid: env.CLIENT_IDS, share: 'on' }); await R.fetch(new Request('https://room/gone', { method: 'POST', headers: { 'X-NBO-Who': JSON.stringify({ id: 305, name: P[305] }) } })); check('left the corporation: key and order go', !(room().get('wk') || {})[305] && !room().get('send').o[305]);

  console.log('Home');
  LOC[301] = Y; await as(302, { op: 'go', list: [[301, Y], [303, K4]] }); await fern.page.evaluate(() => __nbo.send.poll()); await until(() => fern.page.isVisible('#soBack')); await fern.page.click('#soBack'); check('Recall all sends everybody to the staging', await until(() => { const o = room().get('send').o; return o[301].sys === D && o[303].sys === D; }), JSON.stringify(room().get('send').o));
  await as(301, { op: 'on' }); await as(302, { op: 'go', list: [[301, M2]] }); await hanna.poll(); await until(() => room().get('send').o[301].st === 'set'); const was = room().get('send').o[301].at; await fern.page.evaluate(() => __nbo.send.poll()); await until(async () => /M2-XFE/.test(await text(fern, '.sor[data-pilot="301"]')));
  await until(() => fern.page.evaluate((at) => { const p = __nbo.send.SO.L.find((x) => x.id === 301); return !__nbo.send.SO.busy && !!p && !!p.order && p.order.at === at; }, was)); await until(() => fern.page.isEnabled('#soBack')); /* the page has its answers: the recall's and the new list */
  await fern.page.click('#soEdit'); check('Change, and nothing changed: Back', (await text(fern, '#soGo')) === 'Back' && await fern.page.isEnabled('#soGo')); await fern.page.click('#soGo'); check('...and it is the same list again', await fern.page.isVisible('#soBack') && room().get('send').o[301].at === was);
  await fern.page.click('#soEdit'); await box(303).fill('4K-TRB'); check('one changed: only that one is sent', (await text(fern, '#soGo')) === 'Send 1'); await fern.page.click('#soGo'); await until(() => room().get('send').o[303].sys === K4); check('...the others keep their order and hear nothing', room().get('send').o[301].at === was);
  await until(() => fern.page.isVisible('#soBack')); await until(() => fern.page.isEnabled('#soBack')); /* the page has its answer */
  await fern.page.evaluate(() => { const f = window.fetch; let one = true; window.fetch = async (...x) => { const r = await f(...x); if (one && /\/send\b/.test(String(x[0].url || x[0])) && !(x[1] && x[1].method === 'POST')) { one = false; await new Promise((d) => setTimeout(d, 1500)); window.__late = 1; } return r; }; __nbo.send.poll(); });
  await sleep(300); await fern.page.click('#soEdit'); await box(303).fill('Y-OMTZ'); await fern.page.click('#soGo'); await until(() => fern.page.isVisible('#soBack')); const late0 = await fern.page.evaluate(() => !!window.__late); await until(() => fern.page.evaluate(() => !!window.__late)); await sleep(200); 
  check('an answer asked for before Send, but heard after it, does not bring the old orders back', !late0 && /Y-OMTZ/.test(await text(fern, '.sor[data-pilot="303"]')), await text(fern, '.sor[data-pilot="303"]'));
  await fern.page.click('#soEdit'); await box(301).fill(''); await box(303).fill(''); check('empty boxes take the orders back', /Take back 2/.test(await text(fern, '#soGo'))); await fern.page.click('#soGo'); await until(() => !Object.keys(room().get('send').o).length); check('...and they are gone', !Object.keys(room().get('send').o).length);
  check('phone: nothing wider than the screen, thumbs fit', await fern.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('#soBody .btn:not([hidden]),.sob,.sotabs button')].filter((e) => e.offsetParent).every((e) => e.getBoundingClientRect().height >= 40)));
  for (const [n, c] of [['Hanna', hanna], ['Fern', fern], ['Tom', tom], ['Pat', pat], ['the owner', own]]) { const e = c.log.errors.filter((x) => !/^console: Failed to load resource/.test(x)); check('no page errors: ' + n, !e.length, e.slice(0, 3).join(' | ')); }
  for (const r of rooms.values()) clearTimeout(r.keep); await browser.close(); srv.close(); process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
