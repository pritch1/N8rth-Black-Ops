/* 0.17.81 test: blues are one list for every pilot and can be read from EVE; the tab that is open folds the panel away; Intel, PULSE and the timers on a phone. */
const { asAdmin, chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const fs = require('fs'), path = require('path');
const CFG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'config.json'), 'utf8')), PIC = fs.readFileSync(path.join(__dirname, 'mock_logo.png'));
const UNI = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'universe.json'), 'utf8')), ID = Object.fromEntries(UNI.systems.map((s) => [s[1], s[0]]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn().catch(() => false)) return true; await sleep(80); } return false; };
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const J = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'x-pages', 'content-type': 'application/json' }, b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (scp) => b64({ alg: 'RS256' }) + '.' + b64({ scp, sub: 'CHARACTER:EVE:90000001', name: 'Test Pilot', aud: [CFG.clientId, 'EVE Online'], iss: 'https://login.eveonline.com', exp: Math.floor(Date.now() / 1000) + 1199 }) + '.x';
const NAMES = { 1001: 'Alpha Friends', 1002: 'Bravo Corp', 1003: 'Charlie Friends', 1004: 'Delta Foes', 1005: 'Some Pilot' };
const S = {}; let clean; const __n = (k) => UNI.systems[k][1] + ' » ' + UNI.systems[k + 1000][1];
const reset = (o) => Object.assign(S, { knows: true, at: 1, foe: [], ansi: '', harb: [], postFails: false, slow: 0, alt: 0, admin: true, blues: null, bluesAt: 0, posts: [], scope: '', deny: '', contacts: 200, revoked: [], tokens: 0, pages: [
  [{ contact_id: 1001, contact_type: 'alliance', standing: 10 }, { contact_id: 1004, contact_type: 'alliance', standing: -10 }, { contact_id: 1005, contact_type: 'character', standing: 10 }],
  [{ contact_id: 1002, contact_type: 'corporation', standing: 5 }, { contact_id: 1003, contact_type: 'alliance', standing: 0.5 }]] }, o);
const handle = async (route, rq) => {
  const u = rq.url(), f = (b, s = 200, h = {}) => route.fulfill({ status: s, headers: { ...J, ...h }, body: JSON.stringify(b) });
  if (/go\.northblackops\.com[^/]*\/shared/.test(u)) {
    if (rq.method() === 'POST') { const b = JSON.parse(rq.postData()); S.posts.push(b); if (S.slow) await sleep(S.slow); if (S.postFails) { await f({ error: 'x' }, 500); return true; } Object.assign(S, S.knows ? clean(b, S) : { ansi: b.ansi, harb: b.harb }); S.at++; } /* the relay's own code works the change in */
    if (/ping=1/.test(u)) { await f(S.knows ? { ok: true, at: S.at } : { ok: true }); return true; }
    await f({ ok: true, member: true, admin: S.admin, ansi: S.ansi || '', harb: S.harb || [], at: S.at, byName: 'Test Pilot', ...(S.knows ? { blues: S.blues, bluesAt: S.bluesAt, foe: S.foe || [] } : {}) }); return true;
  }
  if (/go\.northblackops\.com[^/]*\/r\//.test(u)) { await f({ ok: true, now: Date.now(), me: { id: 90000001, name: 'Test Pilot', admin: S.admin, fc: S.admin, view: {} }, whoSees: { count: 0, kinds: [] }, op: null, fleet: null, roster: [] }); return true; }
  if (/oauth\/authorize/.test(u)) { const q = new URL(u).searchParams; S.scope = q.get('scope'); await route.fulfill({ status: 302, headers: { location: q.get('redirect_uri') + (S.deny ? '?error=' + S.deny : '?code=c1') + '&state=' + q.get('state') } }); return true; }
  if (/oauth\/revoke/.test(u)) { S.revoked.push(rq.postData()); await f({}); return true; }
  if (/oauth\/token/.test(u)) { const one = /authorization_code/.test(rq.postData()); S.tokens++; await f({ access_token: one && S.alt ? jwt(S.scope).replace(/\.[^.]+\./, '.' + b64({ scp: S.scope, sub: 'CHARACTER:EVE:90000009', name: 'Alt Char', aud: [CFG.clientId, 'EVE Online'], iss: 'https://login.eveonline.com', exp: Math.floor(Date.now() / 1000) + 1199 }) + '.') : jwt(one ? S.scope : ['esi-location.read_location.v1']), refresh_token: one ? 'rt-blues' : 'rt-main', expires_in: 1199 }); return true; }
  if (/alliances\/99010468\/contacts/.test(u)) { const n = +new URL(u).searchParams.get('page') || 1; if (S.contacts !== 200 && n >= (S.failAt || 1)) { await f({ error: 'no' }, S.contacts); return true; } await f(S.pages[n - 1] || [], 200, { 'x-pages': String(S.pages.length) }); return true; }
  if (/(?:go|intel)\.northblackops\.com\/health/.test(u)) { await f({ ok: true, version: '0.17.28' }); return true; }
  if (/universe\/names/.test(u)) { await f(JSON.parse(rq.postData()).map((id) => ({ id, name: NAMES[id], category: 'alliance' }))); return true; }
  if (/universe\/ids/.test(u)) { await f({ alliances: [{ id: 1009, name: 'By Hand' }] }); return true; }
  if (/universe\/system_kills/.test(u)) { await f([['Amamake', 4, 2], ['Osoggur', 15, 0], ['Dal', 4, 1], ['Siseide', 5, 1], ['Vard', 16, 3], ['Hofjaldgund', 4, 1], ['Lasleinur', 4, 1], ['Bosboger', 5, 2]].map(([n, s, p]) => ({ system_id: ID[n], ship_kills: s, pod_kills: p, npc_kills: 300 }))); return true; }
  if (/universe\/system_jumps/.test(u)) { await f([{ system_id: ID.Amamake, ship_jumps: 90 }]); return true; }
  if (/characters\/90000001\/location/.test(u)) { await f({ solar_system_id: ID.Amamake }); return true; }
  if (/characters\/90000009(\?|$|\/\?)/.test(u)) { await f({ name: 'Alt Char', corporation_id: 1, alliance_id: 99000666 }); return true; }
  if (/characters\/90000001(\?|$|\/\?)/.test(u)) { await f({ name: 'Test Pilot', corporation_id: 98335809, alliance_id: 99010468 }); return true; }
  if (/alliances\/99010468/.test(u)) { await f({ name: 'Our Alliance', ticker: 'OURS' }); return true; }
  if (/sovereignty/.test(u)) { await f([]); return true; }
  if (/images\.evetech\.net/.test(u)) { await route.fulfill({ status: 200, headers: { 'content-type': 'image/png' }, body: PIC }); return true; }
  if (/intel\.northblackops\.com[^/]*\/api|r2z2/.test(u)) { await f({}, 503); return true; }
  return false;
};
(async () => {
  clean = (await import(path.join(__dirname, '..', 'relay', 'shared.js'))).cleanShared;
  const { srv, url } = await serve(asAdmin(90000001)), browser = await chromium.launch();
  const start = async (local, o = {}) => { const c = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], handle, ...o }), p = c.page; await p.goto(url + 'build.html');
    await p.evaluate(([cid, l]) => { localStorage.setItem('nbo.landed', '1'); localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'rt-1', id: 90000001, name: 'Test Pilot', cid })); if (l) localStorage.setItem('nbo.intel', JSON.stringify(l)); }, [CFG.clientId, local]);
    await p.goto(url, { waitUntil: 'load' }); await until(() => p.evaluate(() => __nbo.me().state === 'in' && __nbo.me().sys === 'Amamake'), 15000); await sleep(400); return c; };
  const blues = (p) => p.evaluate(() => __nbo.intel.IN.cfg.blues.map((b) => b.name + ':' + b.kind[0] + (b.eve ? ':e' : '')).join());
  const HAND = { blues: [{ id: 1008, name: 'Local Friend', kind: 'alliance' }] };

  console.log('Blues for everyone');
  reset({ blues: [[1001, 'a', 'Alpha Friends', 'e']], bluesAt: 5, admin: false });
  let c = await start(HAND), p = c.page;
  check('a pilot gets the list of the corporation, in place of what this browser had', (await blues(p)) === 'Alpha Friends:a:e', await blues(p));
  await p.click('#tabs [data-tab="pulse"]'); await until(() => p.evaluate(() => __nbo.intel.IN.started));
  check('...sends nothing; and opening PULSE does not switch the live intel on for good', S.posts.length === 0 && await p.evaluate(() => __nbo.intel.IN.started && !__nbo.intel.IN.cfg.auto && !(JSON.parse(localStorage.getItem('nbo.intel')) || {}).auto)); await c.ctx.close();
  const names = () => (S.blues || []).map((x) => x[2] + ':' + x[3]).join();
  reset({ blues: null }); c = await start(HAND); p = c.page; await until(async () => S.posts.length > 0, 5000);
  check('Admin, and nobody ever saved a list: what this browser had is added, once', S.posts.length === 1 && names() === 'Local Friend:h', JSON.stringify(S.posts));
  await p.reload({ waitUntil: 'load' }); await until(() => p.evaluate(() => __nbo.shared.SH.loaded), 15000); await sleep(400); check('...and not again', S.posts.length === 1); await c.ctx.close();
  reset({ blues: [[1001, 'a', 'Alpha Friends', 'e']], bluesAt: 5 }); c = await start(HAND); await until(async () => S.posts.length > 0, 5000);
  check('the Admin\'s second computer joins its blues to the list; it does not replace it', names() === 'Local Friend:h,Alpha Friends:e' && (await blues(c.page)) === 'Alpha Friends:a:e,Local Friend:a', names()); await c.ctx.close();
  reset({ blues: [], ansi: '1DQ1-A » T5ZI-S\nMJ-5F9 » JP4-AA', harb: [[30004759, 'K']], slow: 2600 }); c = await start(HAND); await until(async () => (S.blues || []).length === 1, 9000); await sleep(2200);
  check('the Admin on a new device with old blues of its own, and a slow server: no shared bridge or structure is lost', /1DQ1-A/.test(S.ansi) && /MJ-5F9/.test(S.ansi) && S.harb.length === 1 && S.posts.length === 1 && (await c.page.evaluate(() => __nbo.pulse.PU.ansi.length)) === 2, JSON.stringify([S.ansi, S.harb, S.posts])); await c.ctx.close();
  reset({ blues: null }); c = await start(null); await sleep(1200); check('nothing here: nothing is sent', !S.posts.length, JSON.stringify(S.posts)); await c.ctx.close();
  reset({ knows: false }); c = await start(HAND); await sleep(1200);
  check('a server that does not know blues yet is not sent any, and the browser\'s list stays', !S.posts.some((b) => 'blue' in b || 'blues' in b) && (await blues(c.page)) === 'Local Friend:a', JSON.stringify(S.posts)); await c.ctx.close();
  reset({ blues: [[1001, 'a', 'Alpha Friends', 'e']] }); c = await start(null); p = c.page;

  console.log('Settings: by hand');
  await p.click('[data-tool="settings"] .tb'); await p.evaluate(() => { document.getElementById('blWrap').open = true; });
  S.blues = [[1001, 'a', 'Alpha Friends', 'e'], [1002, 'c', 'Bravo Corp', 'e']]; /* read again on another computer; this page has not heard */
  await p.fill('#inBlueName', 'By Hand'); await p.click('#inBlueAdd'); await until(async () => /blue for every pilot/.test(await p.textContent('#inBlueMsg')));
  check('a blue typed on a page with an older list: added, and nothing of the newer list is lost', names() === 'By Hand:h,Alpha Friends:e,Bravo Corp:e' && (await blues(p)).split(',').length === 3 && S.posts.length === 1, names());
  S.postFails = true; await p.evaluate(() => { document.getElementById('inBlueAll').open = true; }); await p.locator('#inBlues button', { hasText: '✕' }).first().click(); await until(async () => /Not saved/.test(await p.textContent('#inBlueMsg')));
  check('the server fails: it says "Not saved" and the list on the page stays as it is on the server', /Not saved: the server answered 500/.test(await p.textContent('#inBlueMsg')) && (await blues(p)).split(',').length === 3, await p.textContent('#inBlueMsg')); S.postFails = false;
  S.posts.length = 0; await p.evaluate(() => __nbo.gates.setAnsi('1DQ1-A » T5ZI-S')); await until(async () => S.posts.length > 0, 5000);
  check('a bridge change sends bridges only', S.posts.length === 1 && Object.keys(S.posts[0]).sort().join() === 'ansi,harb' && S.blues.length === 3, JSON.stringify(S.posts));
  S.blues = [[1009, 'a', 'By Hand', 'h']]; S.at = 50; await p.evaluate(() => __nbo.shared.pingMs(200)); const heard = await until(async () => (await blues(p)) === 'By Hand:a'); await p.evaluate(() => __nbo.shared.pingMs(300000));
  check('a page left open gets a changed list at its next check-in, without a reload', heard, await blues(p));

  console.log('Enemy Ansiblex bridges');
  S.posts.length = 0; await p.click('#win-settings .wx').catch(() => {}); await p.click('#tabs [data-tab="pulse"]'); await p.evaluate(() => { document.getElementById('foeBox').open = true; });
  await p.fill('#foeIn', '1DQ1-A » T5ZI-S\nNowhere » Jita'); await p.click('#foeAdd'); check('a line that is not two systems: says so, saves nothing', /Not understood: Nowhere/.test(await p.textContent('#foeMsg')) && !S.posts.length);
  const had = await p.evaluate(() => __nbo.pulse.PU.ansi.length); await p.fill('#foeIn', '1DQ1-A » T5ZI-S'); await p.click('#foeAdd'); await until(async () => S.foe.length === 1 && /saved for every pilot/.test(await p.textContent('#foeMsg')));
  check('the Admin\'s enemy bridge is saved for every pilot and listed as Enemy', S.foe.length === 1 && /Enemy(1DQ1-A » T5ZI-S|T5ZI-S » 1DQ1-A)/.test(await p.textContent('#foeList')) && /saved for every pilot/.test(await p.textContent('#foeMsg')), await p.textContent('#foeList'));
  check('...and is not used in a route, even when it was typed as one of ours', had === 1 && (await p.evaluate(() => __nbo.pulse.PU.ansi.length)) === 0 && (await p.evaluate(() => __nbo.gates.ansiAdj().size === undefined || __nbo.gates.ansiAdj().size === 0)));
  await p.evaluate(() => __nbo.openSystem(__nbo.idx('T5ZI-S'))); check('the System panel names it', /ENEMY Ansiblexto 1DQ1-A \(\d+\.\d ly\)/.test(await p.textContent('#sysBody')), (await p.textContent('#sysBody')).slice(0, 200));
  const redPx = () => p.evaluate(() => { const c = document.getElementById('cFx'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k] > 220 && d[k + 1] > 60 && d[k + 1] < 105 && d[k + 2] > 60 && d[k + 2] < 105 && d[k + 3] > 150) n++; return n; });
  await p.click('#win-system .wx'); await p.fill('#q', '1DQ1-A'); await p.press('#q', 'Enter'); await until(async () => (await redPx()) > 40); const on = await redPx();
  await p.click('[data-tool="layers"] .tb'); await p.uncheck('[data-layer="foe"]'); await sleep(300); const off = await redPx();
  check('drawn in red on the map, with a switch of its own', on > 40 && off < on / 2, on + ' -> ' + off); await p.check('[data-layer="foe"]'); await p.click('#win-layers .wx');
  await p.evaluate(() => __nbo.shell.ctx(__nbo.idx('Amamake'), 300, 300)); await p.click('#ctx button:text-is("Enemy Ansiblex from here")'); await p.evaluate(() => __nbo.shell.ctx(__nbo.idx('Osoggur'), 300, 300)); await p.click('#ctx button:text-is("Enemy Ansiblex: Amamake » here")');
  check('or two right-clicks on the map', await until(async () => S.foe.length === 2 && JSON.stringify(await p.evaluate(() => __nbo.foe.of('Osoggur'))) === '["Amamake"]'));
  { /* found by the reviewer: a second Admin page that hears of it by its own save, not by the check-in */
    const n0 = await p.evaluate(() => __nbo.pulse.PU.ansi.length); await p.evaluate(() => __nbo.gates.setAnsi('1DQ1-A » T5ZI-S\nMJ-5F9 » JP4-AA')); await until(async () => /MJ-5F9/.test(S.ansi)); const one = await p.evaluate(() => __nbo.pulse.PU.ansi.length);
    S.foe = [...S.foe, [ID['MJ-5F9'], ID['JP4-AA']].sort((a, b) => a - b)]; S.blues = [...S.blues, [1003, 'a', 'Charlie Friends', 'h']]; S.at += 5;
    await p.evaluate(() => __nbo.gates.setAnsi('1DQ1-A » T5ZI-S\nMJ-5F9 » JP4-AA\nAmamake » Tama')); await until(async () => /Tama/.test(S.ansi)); await sleep(400);
    check('a bridge marked as enemy on another computer leaves the routes here with the next save, and its blue arrives too', n0 === 0 && one === 1 && JSON.stringify(await p.evaluate(() => __nbo.pulse.PU.ansi.map((x) => x.map((i) => __nbo.name(i)).join()))) === '["Amamake,Tama"]' && /Charlie/.test(await blues(p)), await p.evaluate(() => JSON.stringify(__nbo.pulse.PU.ansi)) + ' ' + await blues(p));
    S.foe = S.foe.filter((x) => x[0] !== ID['MJ-5F9'] && x[1] !== ID['MJ-5F9']); S.blues = S.blues.filter((x) => x[0] !== 1003); S.at += 5; await p.evaluate(() => __nbo.shared.pingMs(200)); await until(async () => !/Charlie/.test(await blues(p))); await p.evaluate(() => __nbo.shared.pingMs(300000)); await p.evaluate(() => __nbo.gates.setAnsi('1DQ1-A » T5ZI-S')); await sleep(1800); S.posts.length = 0;
  }
  await p.click('#foeList .foer:has-text("1DQ1-A") .x'); check('taken off again for everyone; ours counts again', await until(async () => S.foe.length === 1) && await until(async () => (await p.evaluate(() => __nbo.pulse.PU.ansi.length)) === 1));
  await p.click('[data-tool="settings"] .tb'); await p.evaluate(() => { document.getElementById('blWrap').open = true; });

  console.log('Read from EVE');
  S.posts.length = 0; await p.click('#inBlueEve');
  const got = await until(async () => S.blues.length === 4, 15000); await sleep(300);
  check('one press: asks EVE for one permission only', S.scope === 'esi-alliances.read_contacts.v1', S.scope);
  check('both pages are read; only alliances and corporations with good standing; the one typed by hand stays', got && (await blues(p)) === 'Alpha Friends:a:e,Bravo Corp:c:e,By Hand:a,Charlie Friends:a:e', await blues(p));
  check('...saved for every pilot, with the time', S.blues.length === 4 && Math.abs(S.bluesAt - Date.now()) < 60000);
  check('...and the pass is given back to EVE, the pilot\'s own login stays', await until(async () => S.revoked.some((x) => /rt-blues/.test(x))) && !S.revoked.some((x) => /rt-main|rt-1/.test(x)) && await p.evaluate(() => __nbo.me().state === 'in' && !/rt-blues/.test(JSON.stringify(localStorage))));
  await until(() => p.isVisible('#inBlueSum')); check('Settings opens again and says how many and when', /3 blues read/.test(await p.textContent('#inBlueMsg')) && /3 from EVE \(\d{4}-\d\d-\d\d\), 1 by hand/.test(await p.textContent('#inBlueSum')), await p.textContent('#inBlueSum'));
  const same = async (what, o, msg) => { Object.assign(S, { deny: '', contacts: 200, failAt: 1 }, o); const n = S.posts.length = 0; await p.click('[data-tool="settings"] .tb').catch(() => {}); if (!(await p.isVisible('#win-settings'))) await p.click('[data-tool="settings"] .tb'); await p.evaluate(() => { document.getElementById('blWrap').open = true; }); await p.click('#inBlueEve');
    let t = ''; await until(async () => { t = await p.evaluate(() => document.body.innerText); return msg.test(t); }, 12000); check(what, msg.test(t) && (await blues(p)).split(',').length === 4 && (o.postFails || !S.posts.some((b) => 'blue' in b)) && S.blues.length === 4 && (await p.evaluate(() => __nbo.me().state)) === 'in', (msg.exec(t) || [''])[0] + ' | ' + await blues(p)); return n; };
  await same('EVE says no (403): the list stays, and it says so', { contacts: 403 }, /EVE did not allow it for Test Pilot/);
  await same('the second page fails: half a list is never used', { contacts: 502, failAt: 2 }, /EVE answered 502/);
  await same('a character of another alliance: refused, its friends do not become ours', { alt: 1 }, /Alt Char is in another alliance\. Pick Test Pilot/); S.alt = 0;
  await same('the server does not save it: says so, the list stays', { postFails: true }, /Not saved: the server answered 500/); S.postFails = false;
  await same('cancelled at EVE: nothing changed', { deny: 'access_denied' }, /Cancelled at EVE\. Nothing was changed/);
  await same('the EVE app misses the permission: says which one to tick', { deny: 'invalid_scope' }, /Tick esi-alliances\.read_contacts\.v1/);
  check('no page errors', !realErrors(c.log).length && !c.log.external.length, realErrors(c.log).concat(c.log.external).join(' | ')); await c.ctx.close();

  console.log('Phone: the same button opens and folds');
  reset({ blues: [] }); c = await start(null, { viewport: { width: 390, height: 844 }, mobile: true, touch: true }); p = c.page;
  const tap = async (s) => { await p.locator(s).tap(); await sleep(120); }, openNow = () => p.evaluate(() => !document.getElementById('rpBody').hidden);
  if (await openNow()) await tap('#tabs [data-tab="blops"]');
  await tap('#tabs [data-tab="blops"]'); const a1 = await openNow(); await tap('#tabs [data-tab="blops"]'); const a2 = await openNow();
  check('BLOPS opens it, BLOPS again folds it', a1 && !a2);
  await tap('#tabs [data-tab="hunters"]'); const b1 = await openNow(); await tap('#tabs [data-tab="pulse"]'); const b2 = await openNow(); await tap('#tabs [data-tab="pulse"]');
  check('another tab switches without folding, then folds', b1 && b2 && !(await openNow()));
  await tap('#tabs [data-tab="blops"]'); await tap('#subtabs [data-sub="route"]'); const d1 = await openNow() && await p.isVisible('#target'); await tap('#subtabs [data-sub="route"]');
  check('Range, Route, Fleet and Intel do the same', d1 && !(await openNow()));

  console.log('Phone: Intel');
  await tap('#subtabs [data-sub="intel"]'); if (!(await openNow())) await tap('#subtabs [data-sub="intel"]'); await until(async () => (await p.$$('#inFlags .ifl')).length > 0);
  const I = await p.evaluate(() => { const l = [...document.querySelectorAll('#inFlags .ifl')], w = document.getElementById('rangePanel').clientWidth; return { n: l.length, wide: l.filter((e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth).length, low: l.filter((e) => e.offsetHeight < 44).length, first: l[0].textContent, small: Math.min(...l.map((e) => parseFloat(getComputedStyle(e.lastElementChild).fontSize))), w }; });
  check('six rows at first, each thumb high, none cut off, text of 11 px or more', I.n === 6 && !I.wide && !I.low && I.small >= 11, JSON.stringify(I));
  check('...nearest first, with what it is and how far', /Amamake/.test(I.first) && /Gate camp/.test(I.first) && /here/.test(I.first), I.first);
  await tap('#inMore'); check('"Show more" shows the rest', (await p.$$('#inFlags .ifl')).length === 8, String((await p.$$('#inFlags .ifl')).length));

  console.log('Phone: PULSE and timers');
  await tap('#tabs [data-tab="pulse"]'); await until(async () => (await p.$$('#puTiles .putile')).length === 3);
  check('PULSE: system, three numbers and the chart are in view without scrolling', await p.evaluate(() => { const r = document.querySelector('#puAct').getBoundingClientRect(); return r.top < innerHeight && r.bottom < innerHeight + 40; }), await p.evaluate(() => JSON.stringify(document.querySelector('#puAct').getBoundingClientRect())));
  await tap('#puSeg [data-pv="camp"]'); check('Camps lists the camp you are in', /Amamake/.test(await p.textContent('#puCamps')) && /here/.test(await p.textContent('#puCamps')));
  check('no page errors (phone)', !realErrors(c.log).length && !c.log.external.length, realErrors(c.log).concat(c.log.external).join(' | ')); await c.ctx.close();
  console.log('0.17.82: the list under every system box');
  for (const [name, o] of [['PC', {}], ['phone', { viewport: { width: 390, height: 844 }, mobile: true, touch: true }]]) {
    reset({ blues: [] }); c = await start(null, o); p = c.page; const list = () => p.evaluate(() => (document.getElementById('sysBox').hidden ? '' : [...document.querySelectorAll('.sbo b')].map((e) => e.textContent).join()));
    await p.click('#q'); await p.keyboard.type('am'); const two = await list(); await p.keyboard.type('am'); const four = await list();
    check(name + ': it narrows with every letter, names that begin with it first', /^Amafi,Amamake,/.test(two) && two.split(',').length === 8 && four.split(',')[0] === 'Amamake' && four.split(',').length < 8, two + ' | ' + four);
    check('...with security and region, inside the screen, thumb high on a phone', /0\.4.*Heimatar/.test(await p.textContent('.sbo')) && await p.evaluate(() => { const r = document.getElementById('sysBox').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }) && (await p.evaluate(() => document.querySelector('.sbo').offsetHeight)) >= (o.mobile ? 44 : 36));
    await p.click('.sbo'); check('...a pick goes there and closes the list', (await p.inputValue('#q')) === 'Amamake' && (await list()) === '' && await p.evaluate(() => __nbo.shell.UI.sel === __nbo.idx('Amamake')));
    await p.fill('#q', ''); await p.click('#q'); await p.keyboard.type('1dq1a'); check('...dashes may be left out', (await list()) === '1DQ1-A', await list()); await p.keyboard.press('Enter'); check('...Enter takes it', await until(() => p.evaluate(() => __nbo.shell.UI.sel === __nbo.idx('1DQ1-A'))));
    if (!o.mobile) {
      await p.click('#tabs [data-tab="blops"]'); await p.click('#subtabs [data-sub="route"]'); await p.click('#target'); await p.keyboard.type('jit'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter');
      check('the target box: arrows and Enter', (await p.inputValue('#target')) === 'Jita' && await p.evaluate(() => __nbo.name(__nbo.target.TG.t)) === 'Jita');
      await p.click('#target'); await p.keyboard.press('End'); await p.keyboard.press('Backspace'); await p.keyboard.press('Escape'); check('...Esc closes the list only', (await list()) === '' && await p.evaluate(() => __nbo.name(__nbo.target.TG.t)) === 'Jita');
      check('every box that asks for a system has it', await p.evaluate(() => ['q', 'origin', 'target', 'inSys', 'inHarbSys', 'inAvoidSys', 'puSys'].every((id) => document.getElementById(id).getAttribute('aria-controls') === 'sysBox')));
      await p.click('#tabs [data-tab="pulse"]'); await p.click('#puSys'); await p.keyboard.type('hek'); await p.click('.sbo'); check('PULSE shows the picked system at once', await until(async () => /Hek/.test(await p.textContent('#puBody'))));

      console.log('0.17.82: two Admin pages open at once');
      reset({ blues: [], ansi: '1DQ1-A » T5ZI-S', harb: [[ID.Amamake, 'K']] }); await p.reload({ waitUntil: 'load' }); await until(() => p.evaluate(() => __nbo.shared.SH.joined), 15000); await sleep(1800);
      S.ansi = '1DQ1-A » T5ZI-S\nMJ-5F9 » JP4-AA'; S.harb = [[ID.Amamake, 'K'], [ID.Dal, 'F']]; S.at += 5; S.posts.length = 0; /* the phone added a bridge and a Fortizar; this page has not heard */
      await p.evaluate(() => { __nbo.shell.ctx(__nbo.idx('Vard'), 300, 300); }); await p.click('#ctx button:text-is("Add Keepstar")'); await until(async () => S.posts.length > 0, 6000); await sleep(300);
      check('adding a Keepstar here keeps the bridge and the Fortizar added on the other one', /MJ-5F9 » JP4-AA/.test(S.ansi) && S.harb.length === 3 && (await p.evaluate(() => __nbo.pulse.PU.ansi.length)) === 2, JSON.stringify([S.ansi, S.harb]));
      S.harb = S.harb.filter((h) => h[0] !== ID.Dal); S.ansi = 'MJ-5F9 » JP4-AA'; S.at += 5; await p.evaluate(() => __nbo.shared.pingMs(200)); const got2 = await until(() => p.evaluate(() => __nbo.pulse.PU.ansi.length === 1 && __nbo.intel.IN.cfg.harb.length === 2)); await p.evaluate(() => __nbo.shared.pingMs(300000)); S.posts.length = 0; await sleep(1900);
      check('what the other one takes off goes here too, and is not put back', got2 && S.posts.length === 0 && S.ansi === 'MJ-5F9 » JP4-AA', JSON.stringify([S.ansi, S.posts]));
      await p.evaluate(() => __nbo.gates.setAnsi('')); await until(async () => S.ansi === '', 6000); check('taking off the last bridge here works', S.ansi === '' && S.harb.length === 2, JSON.stringify([S.ansi, S.harb]));
      { /* found by the reviewer */
        S.posts.length = 0; S.postFails = true; await p.evaluate(() => { __nbo.shell.ctx(__nbo.idx('Hofjaldgund'), 300, 300); }); await p.click('#ctx button:text-is("Add Keepstar")'); await until(async () => S.posts.length > 0, 6000); await sleep(5200);
        check('the server fails: tried once, then again after a minute, not without end', S.posts.length === 1, S.posts.length + ' posts'); S.postFails = false;
        await p.evaluate(() => __nbo.shared.SH.err = ''); await p.evaluate(() => { __nbo.shell.ctx(__nbo.idx('Bosboger'), 300, 300); }); await p.click('#ctx button:text-is("Add Keepstar")'); await until(async () => S.harb.length === 4, 6000); check('...and both are saved once it answers again', S.harb.length === 4, JSON.stringify(S.harb));
        await p.click('#tabs [data-tab="pulse"]'); await p.evaluate(() => { document.getElementById('puAnsi').closest('details').open = true; }); await p.click('#puAnsi'); await p.keyboard.type('Bosboger » Dal'); await p.click('#puAnsiSave'); await p.click('#puAnsi'); await p.keyboard.press('Control+End'); await p.keyboard.press('Enter'); await until(async () => /Bosboger/.test(S.ansi), 6000); await sleep(500); await p.keyboard.type('Lasleinur » Dal');
        check('typing the next bridge while the first is being saved: two lines, not one', (await p.inputValue('#puAnsi')) === 'Bosboger » Dal\nLasleinur » Dal', JSON.stringify(await p.inputValue('#puAnsi'))); await p.click('#puAnsiSave'); await until(async () => /Lasleinur/.test(S.ansi), 6000);
        { const three = 'Bosboger » Dal\nAmamake » Vard\nLasleinur » Dal'; await p.fill('#puAnsi', three); await p.focus('#puAnsi'); await p.click('#puAnsiSave'); await p.focus('#puAnsi'); await p.keyboard.press('Control+End'); await p.keyboard.press('Enter'); await until(async () => /Amamake/.test(S.ansi), 6000); await sleep(500); await p.keyboard.type('Vard » Dal');
          const got = await p.inputValue('#puAnsi'); check('a bridge put in the middle, saved, then the next one typed: still one line each', got.split('\n').filter(Boolean).sort().join() === (three + '\nVard » Dal').split('\n').sort().join(), JSON.stringify(got)); await p.fill('#puAnsi', 'Bosboger » Dal\nLasleinur » Dal'); await p.click('#puAnsiSave'); await until(async () => !/Amamake|Vard/.test(S.ansi), 6000); await sleep(300); }
        S.ansi += '\nAmamake » Vard'; S.at += 5; await p.evaluate(() => { document.getElementById('foeBox').open = true; }); await p.fill('#foeIn', '1DQ1-A » T5ZI-S'); await p.click('#foeAdd'); check('a bridge from the other device comes along with an enemy bridge added here', await until(() => p.evaluate(() => __nbo.pulse.PU.ansi.length === 3)), S.ansi);
        await p.fill('#puAnsi', 'x'.repeat(9000) + '\nBosboger » Dal'); await p.click('#puAnsiSave'); check('one endless line does not take the bridges after it with it', await p.evaluate(() => /Bosboger » Dal/.test(__nbo.pulse.PU.cfg.ansi) && __nbo.pulse.PU.cfg.ansi.length < 8000));
        const long = Array.from({ length: 700 }, (_, k) => __n(k)).join('\n'); await p.fill('#puAnsi', long); await p.click('#puAnsiSave'); check('a list that is too long: whole lines only, and it says so (' + await p.textContent('#puAnsiMsg') + await p.evaluate(() => __nbo.pulse.PU.cfg.ansi.length + ' ' + JSON.stringify(__nbo.pulse.PU.cfg.ansi.split('\n').filter((l) => !/^.+ » .+$/.test(l)).map((l) => l.slice(0, 40)))) + ')', /The list is full/.test(await p.textContent('#puAnsiMsg')) && await p.evaluate(() => __nbo.pulse.PU.cfg.ansi.length <= 8000 && __nbo.pulse.PU.cfg.ansi.split('\n').every((l) => /^.+ » .+$/.test(l))));
      }
      await p.evaluate(() => __nbo.timers.setEnds(5, 0.4)); await p.click('#tabs [data-tab="blops"]'); await p.click('#subtabs [data-sub="fleet"]'); await p.click('#tmOpen'); const soon = await p.evaluate(() => document.getElementById('gRed').classList.contains('low')); await p.evaluate(() => { __nbo.timers.setEnds(5, 2); }); check('Jump Reactivation pulses for its last 30 seconds only', soon && !(await p.evaluate(() => document.getElementById('gRed').classList.contains('low'))));
    }
    check('no page errors (' + name + ')', !realErrors(c.log).length && !c.log.external.length, realErrors(c.log).concat(c.log.external).join(' | ')); await c.ctx.close();
  }
  await browser.close(); srv.close(); process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
