/* v0.15.1 test (fix batch after M15): Ansiblex names with "-", ratting hotspots without blue space, room join messages,
   HUNTERS after login, Admin label, quick structure add (right-click), intel chat feed (paste + UTF-16 log file). Mocked, not live. */
const { asAdmin, chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
let ADMIN = 1; /* the character ID of the page Admin, read each time a page is served */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const UNI = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'universe.json'), 'utf8'));
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8'));
const ID = Object.fromEntries(UNI.systems.map((s) => [s[1], s[0]]));
const SHOTS = path.join(ROOT, 'dist', 'shots15b'); fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (scp) => b64({ alg: 'RS256' }) + '.' + b64({ scp, sub: 'CHARACTER:EVE:90000001', name: 'pritch1', aud: [CFG.clientId], iss: 'https://login.eveonline.com', exp: Math.floor(Date.now() / 1000) + 1200 }) + '.sig';
const until = async (fn, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(50); } return false; };
const ts = (d) => { const p = (n) => String(n).padStart(2, '0'); return d.getUTCFullYear() + '.' + p(d.getUTCMonth() + 1) + '.' + p(d.getUTCDate()) + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds()); };

(async () => {
  const { srv, url } = await serve((h) => asAdmin(ADMIN)(h));
  const browser = await chromium.launch();
  const ACT_MOCKS = [{ match: /universe\/system_(jumps|kills)/, headers: J, body: [] }, { match: /workers\.dev\/api\/v1\/history/, headers: J, body: { hours: [] } }, { match: /sovereignty\/map/, headers: J, body: [] }, { match: /workers\.dev\/api\/v1\/(summary|intelligence)/, headers: J, body: {} }, { match: /r2z2\.zkillboard\.com/, status: 404, headers: J, body: {} }];
  let c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK, ...ACT_MOCKS] }), page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo); await sleep(300);

  console.log('Ansiblex lines with "-" in system names');
  await page.evaluate(() => __nbo.gates.setAnsi('1DQ1-A » T5ZI-S\nMJ-5F9 - 9-F0B2\n1DQ1-A > T5ZI-S - Main line\nNot A » System'));
  const an = await page.evaluate(() => ({ n: __nbo.pulse.PU.ansi.map(([a, b]) => __nbo.name(a) + '|' + __nbo.name(b)), bad: __nbo.pulse.PU.ansiBad }));
  check('null-sec names split right ("1DQ1-A » T5ZI-S", "MJ-5F9 - 9-F0B2", bridge name after " - " ignored; v0.17.2: the same bridge twice counts once)', JSON.stringify(an.n) === JSON.stringify(['1DQ1-A|T5ZI-S', 'MJ-5F9|9-F0B2']) && an.bad.length === 1, JSON.stringify(an));
  check('the Ansiblex layer is on, so the lines are drawn', await page.evaluate(() => __nbo.shell.LY.ansiblex === true));
  await page.fill('#q', '1DQ1-A'); await page.press('#q', 'Enter'); await sleep(1200);
  await page.screenshot({ path: path.join(SHOTS, 'ansiblex-lines.jpg'), type: 'jpeg', quality: 80 });

  console.log('Ratting hotspots leave blue space out');
  await page.evaluate(() => {
    __nbo.applyRange(__nbo.idx('1DQ1-A'), 0, 5);
    __nbo.intelSov([['1DQ1-A', 99001], ['T5ZI-S', 99001], ['MJ-5F9', 77777]], 99001);
  });
  await page.evaluate((ids) => { const A = __nbo.shell.ACT; A.kills = new Map(ids.map(([id, k]) => [id, { npc_kills: k, ship_kills: 0, pod_kills: 0 }])); A.jumps = new Map(); __nbo.pulse.PU.cfg.area = 'all'; A.at = Date.now(); /* only once the maps exist, as the app does */ }, [[ID['1DQ1-A'], 400], [ID['T5ZI-S'], 300], [ID['MJ-5F9'], 120]]);
  const rat = await page.evaluate(() => __nbo.pulse.ratting().map((r) => __nbo.name(r.i)));
  check('blue sov systems (own alliance) are not ratting hotspots; foreign ones are', !rat.includes('1DQ1-A') && !rat.includes('T5ZI-S') && rat[0] === 'MJ-5F9', JSON.stringify(rat));

  console.log('Quick add of structures (right-click)');
  await page.evaluate(() => { __nbo.shell.ctx(__nbo.idx('MJ-5F9'), 300, 300); });
  const items = await page.$$eval('#ctx button', (b) => b.map((x) => x.textContent));
  check('right-click menu offers Add Keepstar / Add Fortizar / Add other citadel', ['Add Keepstar', 'Add Fortizar', 'Add other citadel'].every((x) => items.includes(x)), items.join());
  await page.click('#ctx button:text-is("Add Fortizar")');
  check('one click adds a Fortizar harbour', await page.evaluate(() => __nbo.intel.IN.cfg.harb.some((h) => __nbo.name(h.i) === 'MJ-5F9' && h.kind === 'F') && __nbo.intel.harbour(__nbo.idx('MJ-5F9')) === 'F'));
  await page.evaluate(() => { __nbo.shell.ctx(__nbo.idx('MJ-5F9'), 300, 300); });
  check('...and the menu then offers "Remove Fortizar"', (await page.$$eval('#ctx button', (b) => b.map((x) => x.textContent))).includes('Remove Fortizar'));
  await page.keyboard.press('Escape');

  console.log('Intel chat feed');
  const now = new Date();
  const lines = [
    '[ ' + ts(new Date(now - 60000)) + ' ] Scout One > MJ-5F9 +3 nv',
    '[ ' + ts(new Date(now - 30000)) + ' ] Scout Two > 1dq red neut on gate',
    '[ ' + ts(new Date(now - 20000)) + ' ] Scout Two > T5ZI-S clr',
    '[ ' + ts(now) + ' ] EVE System > Channel changed',
  ];
  await page.click('#subtabs [data-sub="intel"]').catch(() => {});
  await page.evaluate(() => { document.querySelector('#chBox .chp').open = true; });
  await page.fill('#chPaste', lines.join('\n')); await page.click('#chPasteGo');
  const ch = await page.evaluate(() => ({ n: __nbo.chat.CH.msgs.length, sys: __nbo.chat.CH.msgs.map((m) => m.sys.map(__nbo.name).join('+') + (m.clear ? ':clr' : '')), rep: [...__nbo.chat.CH.rep.keys()].map(__nbo.name).sort() }));
  check('pasted lines: 3 messages (EVE System ignored), "1dq" matched to 1DQ1-A, "clr" marks clear', ch.n === 3 && JSON.stringify(ch.sys) === JSON.stringify(['MJ-5F9', '1DQ1-A', 'T5ZI-S:clr']) && ch.rep.join() === '1DQ1-A,MJ-5F9,T5ZI-S', JSON.stringify(ch));
  const listTxt = await page.textContent('#chList');
  check('the feed lists them newest first with gate jumps from you', /T5ZI-S/.test(listTxt.slice(0, 80)) && /MJ-5F9 · \d+j/.test(listTxt), listTxt.slice(0, 160));
  check('a report near you raises an alert', /Intel: (1DQ1-A|MJ-5F9) \(\d+ jumps? from you\)/.test(await page.textContent('#msg')), await page.textContent('#msg'));
  check('words that are not systems are not matched', JSON.stringify(await page.evaluate(() => __nbo.chat.systems('red neut on gate camping the bridge'))) === '[]');
  const lf = path.join(SHOTS, 'intel.WOMP_20261214_190000_90000001.txt');
  const body = '﻿\r\n\r\n  Channel ID:      -12345\r\n  Channel Name:    intel.WOMP\r\n\r\n' + '[ ' + ts(new Date(now - 5000)) + ' ] Scout Three > 9-F0B2 +10 bombers\r\n';
  fs.writeFileSync(lf, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(body.replace(/^﻿/, ''), 'utf16le')]));
  await page.setInputFiles('#chFileIn', lf); await until(() => page.evaluate(() => __nbo.chat.CH.msgs.length === 4));
  check('an EVE log file (UTF-16) is read', await page.evaluate(() => __nbo.chat.CH.msgs.some((m) => m.who === 'Scout Three' && __nbo.name(m.sys[0]) === '9-F0B2')) && /Read intel\.WOMP_/.test(await page.textContent('#chStat')));
  const dirRes = await page.evaluate(async () => { /* v0.16.1: folder watching with several logs, picked by the time in the name */
    const CH = __nbo.chat.CH, z = (n) => String(n).padStart(2, '0'), d = new Date(), day = d.getUTCFullYear() + z(d.getUTCMonth() + 1) + z(d.getUTCDate());
    const ts = () => { const x = new Date(); return x.getUTCFullYear() + '.' + z(x.getUTCMonth() + 1) + '.' + z(x.getUTCDate()) + ' ' + z(x.getUTCHours()) + ':' + z(x.getUTCMinutes()) + ':' + z(x.getUTCSeconds()); };
    const enc = (s) => { const u = new Uint8Array(2 + s.length * 2); u[0] = 0xff; u[1] = 0xfe; for (let i = 0; i < s.length; i++) { u[2 + 2 * i] = s.charCodeAt(i) & 255; u[3 + 2 * i] = s.charCodeAt(i) >> 8; } return u; };
    const files = { ['intel.WOMP_' + day + '_000100_111.txt']: { text: '[ ' + ts() + ' ] Old > Jita clr\r\n', mod: Date.now() }, /* an earlier session, closed recently: newest "last changed" */
      ['intel.WOMP_' + day + '_000500_111.txt']: { text: '\r\n Channel Name: intel.WOMP\r\n', mod: Date.now() - 3600000 }, /* the live one: stale "last changed" */
      ['intel.WOMP_' + day + '_000600_222.txt']: { text: '\r\n Channel Name: intel.WOMP\r\n', mod: Date.now() - 3600000 }, /* a second EVE client */
      ['intel.WOMP_20200101_000000_111.txt']: { text: 'ancient', mod: Date.now() }, ['local_' + day + '_000500_111.txt']: { text: 'x', mod: Date.now() } };
    const fh = (name) => ({ kind: 'file', name, getFile: async () => new File([enc(files[name].text)], name, { lastModified: files[name].mod }) });
    CH.dir = { values: async function* () { for (const n of Object.keys(files)) yield fh(n); } };
    CH.mode = 'dir'; CH.watch = new Map(); CH.scanAt = 0; const before = CH.msgs.length;
    await __nbo.chat.tick(); clearTimeout(CH.timer);
    const watched = [...CH.watch.keys()].sort();
    files['intel.WOMP_' + day + '_000500_111.txt'].text += '[ ' + ts() + ' ] Live > MJ-5F9 +2 dictor\r\n';
    await __nbo.chat.tick(); clearTimeout(CH.timer);
    files['intel.WOMP_' + day + '_000600_222.txt'].text += '[ ' + ts() + ' ] Live > MJ-5F9 +2 dictor\r\n[ ' + ts() + ' ] Other > 9-F0B2 clr\r\n';
    await __nbo.chat.tick(); clearTimeout(CH.timer); CH.mode = '';
    return { watched, added: CH.msgs.slice(before).map((m) => m.who + ':' + m.text), stat: document.getElementById('chStat').textContent };
  });
  check('folder watching: the newest session of each character is followed (by the time in the file name, not "last changed")', dirRes.watched.length === 2 && dirRes.watched.every((n) => /_000500_111|_000600_222/.test(n)), JSON.stringify(dirRes.watched));
  check('new lines are read as EVE writes them, from both clients, without repeats', JSON.stringify(dirRes.added) === JSON.stringify(['Live:MJ-5F9 +2 dictor', 'Other:9-F0B2 clr']), JSON.stringify(dirRes.added));
  check('the status line shows how many logs are watched and when it last checked', /2 live intel\.WOMP logs/.test(dirRes.stat) && /Checked \d\d:\d\d:\d\d, last new line \d\d:\d\d:\d\d/.test(dirRes.stat), dirRes.stat);
  check('reported systems ring on the map (layer "Intel chat reports" on)', await page.evaluate(() => __nbo.shell.LY.chat === true && __nbo.chat.CH.rep.size >= 4));
  await page.screenshot({ path: path.join(SHOTS, 'intel-chat.jpg'), type: 'jpeg', quality: 80 });
  check('no page errors, no unexpected requests', !realErrors(c.log).length && !c.log.external.length, realErrors(c.log).concat(c.log.external).join(' | '));
  await c.ctx.close();

  console.log('HUNTERS room messages and Admin label (EVE mocked)');
  const handle = async (route, rq) => {
    const u = rq.url(), f = (b, st = 200) => route.fulfill({ status: st, headers: J, body: JSON.stringify(b) });
    if (/oauth\/token/.test(u)) { await f({ access_token: jwt(['esi-location.read_location.v1']), refresh_token: 'r', expires_in: 1199 }); return true; }
    if (/characters\/90000001\/location/.test(u)) { await f({ solar_system_id: ID.Amamake }); return true; }
    if (/characters\/90000001\?/.test(u)) { await f({ alliance_id: 99001, corporation_id: 1001 }); return true; }
    if (/alliances\/99001\?/.test(u)) { await f({ name: 'Test Alliance', ticker: 'TA' }); return true; }
    if (/images\.evetech\.net\/characters/.test(u)) { await route.fulfill({ status: 200, headers: { 'content-type': 'image/png' }, body: fs.readFileSync(path.join(__dirname, 'mock_logo.png')) }); return true; }
    return false;
  };
  c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK, ...ACT_MOCKS], handle }); page = c.page;
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo);
  await page.click('#tabs [data-tab="hunters"]'); await sleep(200);
  check('logged out: HUNTERS asks you to log in', /Log in with EVE first/.test(await page.textContent('#huBody')));
  ADMIN = 90000001; await c.ctx.addInitScript((cid) => { localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'r', id: 90000001, name: 'pritch1', cid })); }, CFG.clientId);
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.__nbo && __nbo.me().sys === 'Amamake');
  await page.click('#tabs [data-tab="hunters"]'); await sleep(300);
  const hb = await page.textContent('#huBody');
  check('logged in: HUNTERS no longer says "log in", the room fields are open', !/Log in with EVE first/.test(hb) && await page.isEnabled('#huRoom') && await page.isEnabled('#huKey'), hb.slice(0, 120));
  await page.fill('#huRoom', 'The Northerners'); await page.fill('#huKey', 'short'); await page.click('#huJoin'); await sleep(200);
  const msg1 = await page.textContent('#huBody');
  check('a room name with a space is cleaned to "the-northerners"; a short key gets its own message', (await page.inputValue('#huRoom')) === 'the-northerners' && /Room key: 8 or more characters \(yours has 5\)/.test(msg1), msg1.slice(0, 200));
  await page.fill('#huRoom', 'ab'); await page.fill('#huKey', 'longenoughkey'); await page.click('#huCreate'); await sleep(200);
  check('a too-short room name says exactly that (no "log in")', /Room name: 3 to 40 letters/.test(await page.textContent('#huBody')) && !/Log in, then/.test(await page.textContent('#msg')));
  check('the Admin label reads "Admin" (no "Role:")', (await page.textContent('#whoRole')).trim() === 'Admin');
  check('no page errors (logged in)', !realErrors(c.log).length, realErrors(c.log).join(' | '));
  await c.ctx.close();
  await browser.close(); srv.close();
  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
