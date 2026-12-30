/* 0.17.80 test: the map page for the phone. One REPORT tab, sharing shown on the portrait, four sub-tabs without overlapping text, layers that explain the signs,
   blues and Discord in Settings, and the intel folder that is remembered. */
const { asAdmin, chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const fs = require('fs'), path = require('path');
const CFG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'config.json'), 'utf8')), PIC = fs.readFileSync(path.join(__dirname, 'mock_logo.png'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn().catch(() => false)) return true; await sleep(100); } return false; };
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const SC = ['esi-location.read_location.v1', 'esi-characters.read_fatigue.v1', 'esi-location.read_ship_type.v1', 'esi-fleets.read_fleet.v1'];
const jwt = () => b64({ alg: 'RS256' }) + '.' + b64({ scp: SC, sub: 'CHARACTER:EVE:90000001', name: 'Test Pilot', aud: [CFG.clientId, 'EVE Online'], iss: 'https://login.eveonline.com', exp: Math.floor(Date.now() / 1000) + 1199 }) + '.x';
const JUMP = new Date(Date.now() - 36e5).toISOString().slice(0, 19) + 'Z'; /* one old jump: a new one would open the timers window */
const R = { admin: true, bodies: [], down: false };
const ro = (id, name, role, sys, me) => ({ id, name, role, sys, at: Date.now(), since: Date.now() - 6e5, hidden: false, ship: 22428, blue: Date.now() + 9e5, me });
const handle = async (route, rq) => {
  const u = rq.url(), f = (b, s = 200) => route.fulfill({ status: s, headers: J, body: JSON.stringify(b) });
  if (/go\.northblackops\.com[^/]*\/shared/.test(u)) { await f({ ok: true, member: true, admin: R.admin, ansi: '', harb: [], at: 0 }); return true; }
  const m = /go\.northblackops\.com[^/]*\/r\/([^/]+)\/(\w+)/.exec(u);
  if (m) { if (R.down) { await route.abort(); return true; } R.bodies.push([m[2], rq.postData()]);
    if (m[2] === 'admin') await f({ ok: true, users: [], fcs: [], approved: [], hunters: [], admins: [90000001], corps: [], alliances: [], settings: { discord: {} }, hook: false });
    else await f({ ok: true, now: Date.now(), me: { id: 90000001, name: 'Test Pilot', admin: R.admin, fc: R.admin, view: {} }, whoSees: { count: 0, kinds: [] }, op: null, fleet: null, fk: { names: ['Test Pilot'], mine: true, auto: [{ id: 'ABCDEFGHIJKLMNOP', t0: Date.now() - 9e6, t1: Date.now() - 6e6, byName: 'Test Pilot', kills: 12 }] }, roster: [ro(90000001, 'Test Pilot', 'fleet', 30003978, true), ro(90000002, 'Hunter One', 'hunter', 30003953), ro(90000003, 'Trouble Two', 'trouble', 30003954)] }); return true; }
  if (/oauth\/token/.test(u)) { await f({ access_token: jwt(), refresh_token: 'rt-2', expires_in: 1199 }); return true; }
  if (/characters\/90000001\/location/.test(u)) { await f({ solar_system_id: 30003978 }); return true; }
  if (/characters\/90000001\/ship/.test(u)) { await f({ ship_type_id: 22428, ship_name: 'x', ship_item_id: 1 }); return true; }
  if (/characters\/90000001\/fatigue/.test(u)) { await f({ jump_fatigue_expire_date: new Date(Date.now() + 9e5).toISOString(), last_jump_date: JUMP, last_update_date: JUMP }); return true; }
  if (/characters\/90000001(\?|$|\/\?)/.test(u)) { await f({ name: 'Test Pilot', corporation_id: 98335809, alliance_id: 99010468 }); return true; }
  if (/alliances\/99010468/.test(u)) { await f({ name: 'Our Alliance', ticker: 'OURS' }); return true; }
  if (/images\.evetech\.net/.test(u)) { await route.fulfill({ status: 200, headers: { 'content-type': 'image/png' }, body: PIC }); return true; }
  if (/intel\.northblackops\.com[^/]*\/api/.test(u)) { await f(/ours\?/.test(u) ? { days: 3, alliance: 1, kills: [] } : { ok: true, kills: [], list: [] }); return true; }
  return false;
};
/* text over a button, or a box squashed below its text, in what is on screen inside `root` */
const messy = (p, root) => p.evaluate((sel) => {
  const all = [...document.querySelector(sel).querySelectorAll('button,input:not([type=checkbox]):not([type=range]):not([type=file]),select,textarea,.sub,summary,h3,label,.tgs,.opr')].filter((e) => e.checkVisibility() && e.offsetWidth && e.offsetHeight), out = [];
  const R = all.map((e) => e.getBoundingClientRect());
  all.forEach((a, i) => { if (/^(INPUT|SELECT)$/.test(a.tagName) && R[i].height < 28) out.push('squashed: ' + a.id + ' ' + Math.round(R[i].height));
    all.forEach((b, j) => { if (j <= i || a.contains(b) || b.contains(a)) return; const x = Math.min(R[i].right, R[j].right) - Math.max(R[i].left, R[j].left), y = Math.min(R[i].bottom, R[j].bottom) - Math.max(R[i].top, R[j].top); if (x > 2 && y > 2) out.push((a.id || a.textContent.slice(0, 24)) + ' x ' + (b.id || b.textContent.slice(0, 24)) + ' ' + Math.round(y)); }); });
  return out;
}, root);
(async () => {
  const { srv, url } = await serve(asAdmin(90000001)), browser = await chromium.launch();
  const start = async (o) => { const c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle, ...o }), p = c.page; await p.goto(url + 'build.html'); await p.evaluate(([cid]) => { localStorage.setItem('nbo.landed', '1'); localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'rt-1', id: 90000001, name: 'Test Pilot', cid })); }, [CFG.clientId]); await p.goto(url, { waitUntil: 'load' }); await until(() => p.isVisible('#acctShare'), 15000); return c; };
  const c = await start({ viewport: { width: 390, height: 844 }, mobile: true, touch: true }), p = c.page;

  console.log('Phone: the frame');
  const g = await p.evaluate(() => { const b = (s) => document.querySelector(s).getBoundingClientRect(); return { top: b('#top').height, map: b('#rangePanel').top - b('#strip').bottom, tabs: [...document.querySelectorAll('#tabs > *')].filter((e) => e.offsetWidth).map((e) => [e.textContent, Math.round(e.getBoundingClientRect().height), Math.round(e.getBoundingClientRect().right)]), tools: [...document.querySelectorAll('#tools .tb')].map((e) => [e.textContent, e.offsetHeight, e.querySelector('span').scrollWidth > e.offsetWidth]) }; });
  check('the header is two rows (it was three)', g.top < 112, String(Math.round(g.top)));
  check('four tabs, REPORT looks like the others, all on screen and thumb high', g.tabs.map((x) => x[0]).join() === 'BLOPS,HUNTERS,PULSE,REPORT' && g.tabs.every((x) => x[1] >= 44 && x[2] <= 346), JSON.stringify(g.tabs));
  check('REPORT opens its own page', (await p.getAttribute('#buildLink', 'href')) === 'build.html' && (await p.getAttribute('#buildLink', 'target')) === '_blank' && (await p.$$('#tabs a')).length === 1);
  check('no tool name is cut off, and each is thumb high', g.tools.length === 7 && g.tools.every((x) => x[1] >= 44 && !x[2]), JSON.stringify(g.tools));
  check('the map keeps at least 470 px while the panel is folded', g.map >= 470, String(Math.round(g.map)));
  for (const w of [360, 390, 430]) { await p.setViewportSize({ width: w, height: 844 }); await sleep(120); check('nothing is wider than the screen at ' + w, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); }
  await p.setViewportSize({ width: 390, height: 844 });

  console.log('Sharing on the portrait');
  const ring = () => p.evaluate(() => { const b = document.getElementById('acctBtn'); return [getComputedStyle(b).borderTopColor, document.getElementById('acctShare').textContent, b.getAttribute('aria-label')].join(' '); });
  check('on: green with a tick', /rgb\(47, 191, 113\) ✓ .*Sharing ON/.test(await ring()), await ring());
  await p.click('#acctBtn'); await p.click('[data-share="hidden"]'); await sleep(200);
  check('hidden: amber with a half', /rgb\(255, 180, 84\) ◐ .*Sharing HIDDEN/.test(await ring()) && /shown to nobody/.test(await p.textContent('#shareTxt')), await ring());
  await p.click('[data-share="off"]'); await sleep(200); R.bodies.length = 0;
  check('off: red with a cross', /rgb\(255, 93, 93\) ✕ .*Sharing OFF/.test(await ring()), await ring());
  await p.evaluate(() => __nbo.hunters.poll()); await sleep(300);
  check('...and really nothing is reported', R.bodies.length > 0 && !R.bodies.some((b) => /"report"/.test(b[1] || '')));
  await p.click('[data-share="on"]'); await sleep(200);
  R.down = true; await p.evaluate(() => __nbo.hunters.poll()); await sleep(300);
  check('server not reachable: grey with a question mark, never a green tick', /rgb\(138, 160, 180\) \? .*unknown, no connection/.test(await ring()) && /may still see your last place/.test(await p.textContent('#shareTxt')), await ring());
  await p.click('[data-share="off"]'); await sleep(300);
  check('switched off while it is away: not shown as off, and it says why', /\? /.test(await ring()) && /has not been told yet/.test(await p.textContent('#shareTxt')) && !/taken off the map at once/.test(await p.textContent('#msg')), await p.textContent('#shareTxt'));
  await p.reload({ waitUntil: 'load' }); await until(() => p.evaluate(() => __nbo.me().state === 'in')); R.bodies.length = 0; R.down = false; await p.evaluate(() => __nbo.hunters.join()); await until(async () => R.bodies.some((b) => b[0] === 'leave'));
  check('the server is told as soon as it answers, even after a reload; then red', R.bodies.filter((b) => b[0] === 'leave').length === 1 && !R.bodies.some((b) => /"report"/.test(b[1] || '')) && await until(async () => /rgb\(255, 93, 93\) ✕/.test(await ring())), await ring());
  await p.evaluate(() => { __nbo.hunters.HU.alts.push({ id: 90000009, name: 'Second Pilot', share: 'on', role: 'fleet', rt: 'x', cid: 'x', sys: -1, busy: true }); if (document.getElementById('acct').hidden) document.getElementById('acctBtn').click(); }); await p.click('[data-share="off"]'); await sleep(200);
  check('off with another character still on: the text says so instead of "Nothing is sent"', /Off for Test Pilot\..*still share: Second Pilot/.test(await p.textContent('#shareTxt')), await p.textContent('#shareTxt'));
  await p.evaluate(() => { __nbo.hunters.HU.alts.pop(); }); await p.click('[data-share="on"]'); await sleep(200); await p.click('#acctBtn');

  console.log('The panel');
  await p.evaluate(() => document.querySelector('[data-tab=blops]').click());
  for (const s of ['range', 'route', 'fleet', 'intel']) { await p.click('[data-sub="' + s + '"]'); await sleep(200);
    let m = await messy(p, '[data-page="' + s + '"]'); check(s + ': no text over a button, no squashed box', m.length === 0, m.slice(0, 5).join(' | '));
    await p.evaluate((x) => document.querySelectorAll('[data-page="' + x + '"] details').forEach((d) => { d.open = true; }), s); await sleep(200);
    m = await messy(p, '[data-page="' + s + '"]'); check('...nor with everything folded open', m.length === 0, m.slice(0, 5).join(' | ')); }
  await p.click('[data-sub="fleet"]');
  const ft = (await p.innerText('#opFleet')).replace(/\s+/g, ' ');
  check('Fleet: says the record runs by itself, links the last report, and the buttons are under "By hand"', /records by itself/.test(ft) && /Report/.test(ft) && await p.evaluate(() => !!document.querySelector('#opHand #opFleetUp') && !!document.querySelector('#opHand #opFkStop')), ft.slice(0, 200));
  await p.evaluate(() => { document.getElementById('opHand').open = false; }); await sleep(100); await p.evaluate(() => __nbo.ops.render && __nbo.ops.render()); check('...folded stays folded', !(await p.isVisible('#opFleetUp')));
  await p.click('#tmOpen'); check('Fleet: one tap opens the jump timers', await p.isVisible('#timerWin')); await p.click('#twX');

  console.log('Layers explain the signs');
  await p.click('[data-tool="layers"] .tb'); await sleep(200);
  const ly = await p.evaluate(() => [...document.querySelectorAll('#win-layers .ly')].map((l) => [l.querySelector('input').dataset.layer, l.querySelector('.lyi').childElementCount + l.querySelector('.lyi').textContent.length]));
  const have = await p.evaluate(() => Object.keys(__nbo.shell.LY));
  check('every layer of the map has a switch with its sign next to it', have.every((k) => ly.some((x) => x[0] === k && x[1] > 0)), have.filter((k) => !ly.some((x) => x[0] === k)).join());
  check('the range signs are there too; on a phone the panel folds away for the window', await p.isVisible('#legend') && /In range/.test(await p.textContent('#legend')) && !(await p.isVisible('#rpBody')));

  console.log('Settings hold the Admin parts');
  await p.click('[data-tool="settings"] .tb'); await sleep(400);
  check('one window at a time on a phone', !(await p.isVisible('#win-layers')) && await p.isVisible('#win-settings'));
  check('blues and Discord are here for an Admin, not in Intel', await p.isVisible('#blWrap') && await p.isVisible('#opDiscord') && await p.evaluate(() => !document.querySelector('[data-page="intel"] #inBlues')));
  await p.evaluate(() => document.querySelectorAll('#win-settings details').forEach((d) => { d.open = true; })); await sleep(200);
  await p.fill('#opHookUrl', 'https://discord.com/api/webhooks/1/half'); await p.evaluate(() => __nbo.hunters.poll()); await sleep(400); check('the Discord address stays while you type', (await p.inputValue('#opHookUrl')) === 'https://discord.com/api/webhooks/1/half'); await p.evaluate(() => document.activeElement.blur());
  { const m = await messy(p, '#win-settings'); check('Settings: no text over a button, no squashed box', m.length === 0, m.slice(0, 5).join(' | ')); }
  check('the version is here on a phone', /^Version 0\.\d+\.\d+$/.test(await p.textContent('#stVer')));
  console.log('Log out with an OFF the server has not heard');
  await p.click('#win-settings .wx'); await p.click('#acctBtn'); R.down = true; await p.click('[data-share="off"]'); await sleep(300); R.down = false; R.bodies.length = 0;
  await p.evaluate(() => document.getElementById('logoutBtn').click()); await until(async () => R.bodies.some((b) => b[0] === 'leave'));
  check('the log out tells it, and nothing is owed any more', R.bodies.filter((b) => b[0] === 'leave').length === 1 && await until(() => p.evaluate(() => localStorage.getItem('nbo.owe') === null)));
  check('no page errors', realErrors(c.log).length === 0, realErrors(c.log).join(' | ')); await c.ctx.close();

  console.log('PC: the intel folder is remembered');
  const d = await start({ viewport: { width: 1280, height: 860 } }), q = d.page, now = () => { const t = new Date().toISOString(); return '[ ' + t.slice(0, 10).replace(/-/g, '.') + ' ' + t.slice(11, 19) + ' ] '; };
  /* a real folder of the browser's own (OPFS) stands in for Chatlogs; the picker hands it over */
  await d.ctx.addInitScript(() => { window.showDirectoryPicker = async () => { window.__picks = (window.__picks || 0) + 1; return navigator.storage.getDirectory(); };
    const FH = FileSystemHandle.prototype; FH.queryPermission = async () => localStorage.getItem('t.perm') || 'granted'; FH.requestPermission = async () => { window.__asks = (window.__asks || 0) + 1; const a = localStorage.getItem('t.answer') || 'granted'; if (a === 'granted') localStorage.setItem('t.perm', 'granted'); return a; }; });
  const write = (text) => q.evaluate(async (t) => { const r = await navigator.storage.getDirectory(), n = new Date().toISOString(), f = await r.getFileHandle('intel.WOMP_' + n.slice(0, 10).replace(/-/g, '') + '_000001_1.txt', { create: true }), w = await f.createWritable(); await w.write(t); await w.close(); }, text);
  const load = async () => { await q.goto(url, { waitUntil: 'load' }); await until(() => q.isVisible('#acctShare'), 15000); await q.evaluate(() => document.querySelector('[data-sub="intel"]').click()); await sleep(300); };
  await load(); await write(now() + 'Scout > P-ZMZV +3\n'); await q.click('#chDir');
  check('pick the folder once: the log is read', await until(async () => /Scout/.test(await q.textContent('#chList'))));
  await load();
  check('after a reload (as after a login) it carries on by itself, no picking', await until(async () => /Scout/.test(await q.textContent('#chList'))) && await q.evaluate(() => !window.__picks && !window.__asks));
  await q.evaluate(() => localStorage.setItem('t.perm', 'prompt')); await load();
  check('if the browser wants to be asked again: a message, and nothing is read yet', /click anywhere/.test(await q.textContent('#msg')) && !/Scout/.test(await q.textContent('#chList')) && /Carry on with my folder/.test(await q.textContent('#chDir')), await q.textContent('#msg'));
  await q.click('[data-sub="route"]');
  check('...the first click anywhere asks, and it carries on', await until(async () => /Scout/.test(await q.textContent('#chList'))) && await q.evaluate(() => window.__asks === 1 && !window.__picks));
  await q.evaluate(() => localStorage.setItem('t.perm', 'prompt')); await load(); await q.evaluate(() => document.getElementById('logoutBtn').click()); await until(() => q.isVisible('#land')); await q.mouse.click(5, 300); await sleep(300);
  check('logged out before that click: it does not ask', await q.evaluate(() => !window.__asks)); await q.evaluate(([cid]) => { localStorage.setItem('nbo.landed', '1'); localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'rt-1', id: 90000001, name: 'Test Pilot', cid })); }, [CFG.clientId]);
  await q.evaluate(() => { localStorage.setItem('t.perm', 'prompt'); localStorage.setItem('t.answer', 'denied'); }); await load(); await q.click('[data-sub="route"]'); await sleep(300); await q.click('[data-sub="intel"]'); await sleep(200);
  check('refused: it says so and does not ask on every click', /did not allow/.test(await q.textContent('#chStat')) && await q.evaluate(() => window.__asks === 1));
  await q.click('#chStop'); await until(() => q.evaluate(() => new Promise((ok) => { const r = indexedDB.open('nbo', 1); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('chatdir'); g.onsuccess = () => { r.result.close(); ok(g.result === undefined); }; }; }))); /* the browser deletes it in its own time; a reload before that would find it again */
  await q.evaluate(() => { localStorage.removeItem('t.perm'); localStorage.removeItem('t.answer'); }); await load(); await sleep(400);
  check('"Forget the folder" really forgets it', /Watch my Chatlogs folder/.test(await q.textContent('#chDir')) && !(await q.isVisible('#chStop')) && !/Scout/.test(await q.textContent('#chList')));
  { const a = await messy(q, '[data-page="intel"]'); await q.click('[data-sub="fleet"]'); await sleep(200); const b = await messy(q, '[data-page="fleet"]'); check('PC: no text over a button in Intel and Fleet', a.length + b.length === 0, a.concat(b).slice(0, 5).join(' | ')); }
  check('no page errors', realErrors(d.log).length === 0, realErrors(d.log).join(' | ')); await d.ctx.close();
  await browser.close(); srv.close(); process.exit(summary() ? 0 : 1);
})();
