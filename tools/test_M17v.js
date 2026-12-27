/* 0.17.83 test: "The hunt", the second look of the battle report: the switch, the result, the steps, the replay, the awards with "Back to the lobby",
   the debrief (0.17.86), what we killed and flew by faction, a wide fight on a phone, and Classic untouched. */
const { chromium, serve, open, check, summary } = require('./harness');
const fs = require('fs'), path = require('path');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn().catch(() => false)) return true; await sleep(80); } return false; };
const txt = (p, sel) => p.$eval(sel, (e) => e.innerText.replace(/\s+/g, ' ').trim()).catch(() => '');
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const OWN = 99010468, OURS = 98335809, FOE = 99003581, FCORP = 6100, NOW = Math.floor(Date.now() / 1000), T0 = NOW - 7200, SYS = 30003978;
const BAD = '<img src=x onerror=alert(1)>Evil';
const NAMES = { 1: 'Bridger One', 2: 'Bomber Two', 3: 'Bomber Three', 11: 'Rival A', 12: 'Rival B', 13: BAD, 14: 'Rival D', [SYS]: 'P-ZMZV', [OWN]: 'Our Alliance', [FOE]: 'Rival Alliance', [OURS]: 'The Northerners', [FCORP]: 'Rival Corp', 3074: 'Neutron Blaster Cannon II', 2977: 'Siege Module II', 5012: 'Null L', 99: 'Heavy Warp Scrambler', 98: 'Focused Warp Script', 34: 'Tritanium' };
const ITEMS = [[2977, 29, 1, 0], [3074, 27, 0, 1], [5012, 27, 80, 0], [3074, 28, 0, 1], [5012, 28, 80, 0], [2048, 11, 1, 0], [98, 12, 1, 0], [99, 12, 1, 0], [34, 5, 1000, 0]].map(([t, flag, a, b]) => ({ item_type_id: t, flag, singleton: 0, ...(a ? { quantity_destroyed: a } : { quantity_dropped: b }) }));
const k = (id, dt, v, a, isk) => ({ id, t: T0 + dt, s: SYS, isk, h: 'h' + id, v, a, n: a.length });
const us = (id, ship, dmg, fb) => [id, OURS, OWN, ship, dmg, fb ? 1 : 0], foe = (id, ship, dmg) => [id, FCORP, FOE, ship, dmg];
const SMALL = [
  k(1, 60, foe(11, 12015, 900), [us(1, 22428, 900, 1), us(2, 12034, 300)], 340e6), k(2, 70, foe(11, 670, 100), [us(2, 12034, 100, 1)], 1e4),
  k(3, 200, foe(12, 17918, 900), [us(1, 22428, 900), us(2, 12034, 500, 1)], 620e6), k(4, 210, foe(12, 670, 100), [us(2, 12034, 100, 1)], 1e4),
  k(5, 400, foe(13, 19724, 9000), [us(1, 22428, 8000, 1), us(3, 12038, 100)], 1900e6), k(6, 500, [3, OURS, OWN, 12038, 100], [[14, FCORP, FOE, 12015, 100, 1]], 85e6),
  k(7, 900, foe(14, 73792, 900), [us(1, 22428, 900, 1)], 3100e6)];
const S = { kills: SMALL, palette: { main_color: '#0d0d0d', secondary_color: '#5fb4d6', tertiary_color: '#0d0d0d' }, pal: [], art: [], hang: false, held: [] };
const FLEET = () => ({ byName: 'FC Test', endByName: 'FC Test', peak: 3, sys: [SYS], pilots: [{ id: 1, name: 'Bridger One', ships: [22428], first: (T0 - 300) * 1000, last: (T0 + 1100) * 1000, jumps: [[(T0 - 12) * 1000, SYS]] }, { id: 2, name: 'Bomber Two', ships: [12034], first: (T0 - 300) * 1000, last: (T0 + 1100) * 1000 }, { id: 3, name: 'Bomber Three', ships: [12038], first: (T0 - 300) * 1000, last: (T0 + 500) * 1000 }] });
const handle = async (route, rq) => {
  const u = rq.url(), f = (b, s = 200, h = J) => route.fulfill({ status: s, headers: h, body: Buffer.isBuffer(b) ? b : JSON.stringify(b) });
  if (S.hang && /universe\/names/.test(u) && !JSON.parse(rq.postData()).includes(FOE)) await new Promise((r) => { S.held.push(r); });
  if (/images\.evetech\.net\//.test(u)) { await f(PNG, 200, { 'content-type': 'image/png' }); return true; }
  if (/\/rep\/ABCDEFGHIJKLMNOP$/.test(u)) { await f({ ok: true, id: 'ABCDEFGHIJKLMNOP', t0: T0 - 300, t1: T0 + 1100, byName: 'FC Test', at: Date.now(), until: Date.now() + 9e9, kills: S.kills.map((x) => [x.id, x.h, x.isk]), sys: [SYS], fleet: FLEET() }); return true; }
  if (/relay\.northblackops\.workers\.dev\/link$/.test(u)) { await f({ ok: true, id: 'Code123456' }); return true; }
  if (/relay\.northblackops\.workers\.dev\/card$/.test(u)) { await f({ ok: true, id: 'CardIdCardId0123', url: 'https://north-black-ops-relay.northblackops.workers.dev/b/CardIdCardId0123' }); return true; }
  if (/\/api\/v1\/ours\/full/.test(u)) { await f({ alliance: OWN, kills: S.kills }); return true; }
  if (/\/universe\/names\//.test(u)) { const ids = JSON.parse(rq.postData() || '[]'); await f(ids.filter((i) => NAMES[i]).map((i) => ({ id: i, name: NAMES[i], category: 'x' }))); return true; }
  if (/\/markets\/prices\//.test(u)) { await f([{ type_id: 3074, average_price: 4e6 }, { type_id: 2977, average_price: 5e6 }, { type_id: 2048, average_price: 7e5 }, { type_id: 12, average_price: 900 }, { type_id: 98, average_price: 3e5 }]); return true; }
  const c = /esi\.evetech\.net\/corporations\/(\d+)\?compatibility_date/.exec(u); if (c) { S.pal.push(+c[1]); await f({ name: 'x', palette: S.palette }); return true; }
  const km = /\/killmails\/(7)\//.exec(u), x7 = km && S.kills.find((x) => x.id === 7); if (x7) { await f({ killmail_id: 7, killmail_time: new Date(x7.t * 1000).toISOString(), solar_system_id: SYS, victim: { character_id: x7.v[0], corporation_id: x7.v[1], alliance_id: x7.v[2], ship_type_id: x7.v[3], damage_taken: 900, items: ITEMS }, attackers: x7.a.map((a) => ({ character_id: a[0], corporation_id: a[1], alliance_id: a[2], ship_type_id: a[3], damage_done: a[4], final_blow: !!a[5] })) }); return true; }
  if (/\/killmails\/\d+\//.test(u) || /zkillboard/.test(u)) { await f({}, 404); return true; }
  if (/\/universe\/types\//.test(u)) { await f({ dogma_attributes: [] }); return true; }
  return false;
};
(async () => {
  const { srv, url } = await serve(), browser = await chromium.launch(), base = url + 'report.html';

  console.log('The data');
  const hulls = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'hulls.json'), 'utf8')).hulls, ships = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'ships.json'), 'utf8')).ships, by = new Map(hulls.map((h) => [h[0], h]));
  check('every ship the tool knows has its faction', ships.every((s) => by.has(s[0]) && by.get(s[0])[1] >= 500001 && by.get(s[0]).length === 3), ships.filter((s) => !by.has(s[0])).map((s) => s[1]).join());
  const art = fs.readdirSync(path.join(__dirname, '..', 'art')), src = fs.readFileSync(path.join(__dirname, '..', 'src', 'report', 'hunt.js'), 'utf8');
  const facts = [...src.matchAll(/\b(5000\d\d): \[/g)].map((m) => m[1]), cut = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'hulls.json'), 'utf8')).cut;
  check('a picture is there for every emblem, shape, cut-out and corner the page can ask for', facts.length === 17 && cut.length > 400 && facts.every((f) => art.includes('f' + f + '.png') && art.includes('b' + f + '.png')) && cut.every((m) => art.includes('s' + m + '.webp')) && ['navy', 'tech2', 'tech3'].every((x) => art.includes(x + '.png')), facts.length + ' ' + cut.length);

  console.log('Classic first, then the switch');
  const c = await open(browser, { viewport: { width: 1440, height: 900 }, handle }), p = c.page; p.on('request', (q) => { if (/\/art\/(?!phoenix|runic)/.test(q.url())) S.art.push(q.url()); }); await c.ctx.route('**/hulls.json', async (r) => { if (S.hang) await new Promise((d) => { S.held.push(d); }); await r.continue(); }); /* our own files pass the harness by, so they are watched here */ await c.ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(url).origin }).catch(() => {});
  await p.goto(base + '?rep=ABCDEFGHIJKLMNOP', { waitUntil: 'load' }); await until(async () => /Moros/i.test(await txt(p, '#kotn')));
  check('a report opens in the look everybody knows, and none of the new pictures are read', await p.isVisible('#hero') && !(await p.isVisible('#hunt')) && S.art.length === 0 && await p.getAttribute('[data-look="classic"]', 'aria-pressed') === 'true', S.art.join());
  await p.click('[data-look="hunt"]'); check('one click: The hunt', await until(() => p.isVisible('#hplates .plate')) && S.art.length > 0 && !(await p.isVisible('#hero')) && !(await p.isVisible('#fight')) && !(await p.isVisible('nav.mini')));
  check('the result: who won, by name, and the score without pods', /The Northerners won the night/.test(await txt(p, '#hunt .htop')) && (await txt(p, '#hsA')) === '4' && (await txt(p, '#hsB')) === '1' && /Rival Alliance/.test(await txt(p, '#hunt .hside.b')) && /5\.96b/.test(await txt(p, '#hiska')), await txt(p, '#hunt .htop'));
  check("the winner's logo stands faded behind the result, under the words", await p.evaluate(() => { const i = document.querySelector('#hunt .htop>.wlogo'); return !!i && /\/logo\?size=512$/.test(i.src) && i === i.parentNode.firstElementChild && +getComputedStyle(i).opacity < 0.3; }));
  check('the stripe has the winner\'s own colour, without asking EVE for ours', await until(async () => (await p.$eval('#hunt', (e) => e.style.getPropertyValue('--win'))) === '#5fb4d6') && S.pal.length === 0);
  const st = await p.$$eval('#hsteps li', (l) => l.map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
  check('the steps: cloaked, the landing from the fleet record, first blood, the big one, gone', st.length === 5 && /Cloaked 3 in fleet/.test(st[0]) && /Cyno up Bridger One jumps first/.test(st[1]) && /First blood 1m 12s after the cyno/.test(st[2]) && /The big one Moros Navy Issue, 3\.10b/.test(st[3]) && /Gone 2 of 3 home/.test(st[4]), st.join(' | '));

  console.log('The debrief');
  const deb = await txt(p, '#hdeb');
  check('the numbers: efficiency, pilots, home, cyno to first kill, length, capitals', /99% ISK efficiency/.test(deb) && /3 v 4 our fleet v their pilots on killmails/.test(deb) && /2 of 3 came home/.test(deb) && /1m 12s from the cyno to our first kill/.test(deb) && /14m from the first kill/.test(deb) && /2 – 0 capitals/.test(deb), deb.slice(0, 400));
  check('...before the steps and the replay, right under the result', await p.evaluate(() => { const y = (s) => document.querySelector(s).getBoundingClientRect().top; return y('.htop') < y('#hdeb') && y('#hdeb') < y('#hsteps') && y('#hsteps') < y('#hplay'); }));
  const kl = await p.$$eval('#hdeb .dl.k li', (l) => l.map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
  check('what we killed: the dearest first, pods only counted', kl.length === 4 && /^Moros Navy Issue Rival D, \d\d:\d\d 3\.10b$/.test(kl[0]) && /^Muninn .*340m$/.test(kl[3]) && /4 ships and 2 pods/.test(deb), kl.join(' | '));
  check('what we lost', /We lost 85m 1 ship Purifier Bomber Three, \d\d:\d\d 85m/.test(deb), deb);
  check('who brought what, by class, with what was lost', /We brought .*2 Stealth Bomber lost 1 /.test(deb) && /1 Black Ops 1 Redeemer/.test(deb) && /They brought Rival Alliance 4 2 Dreadnought lost 2/.test(deb), deb.slice(-500));
  const skies = await p.evaluate(() => { const r = (n) => { const li = [...document.querySelectorAll('#hdeb .dl li')].find((x) => x.innerText.startsWith(n)); return li ? [...li.querySelectorAll('img')].map((i) => i.getAttribute('src').replace(/^.*\/(?=[^/]*$)/, '')).join() : ''; }; return [r('Rattlesnake'), r('Moros'), r('Purifier'), ...['#hawards', '#hplates'].map((s) => [...document.querySelectorAll(s + ' .fac img[src$=webp]')].map((i) => i.getAttribute('src')).join())]; });
  check("every ship stands before its faction's emblem, on the faction's colour, everywhere the same", skies[0] === 'b500010.png,s17918.webp' && skies[1] === 'b500004.png,s73792.webp' && skies[2] === 'b500003.png,s12038.webp' && skies[3].split(',').length >= 2 && skies[4].split(',').length === 4, JSON.stringify(skies));
  await p.focus('#hdeb .dl.k [data-kill]'); await p.keyboard.press('Enter'); check('the keyboard goes to the card and back to the row', await p.evaluate(() => document.activeElement.id === 'ksX') && (await p.keyboard.press('Escape'), await p.evaluate(() => !!document.activeElement.dataset.kill))); await p.click('#hdeb .dl.k [data-kill]'); await p.click('#kcard .fitb summary');
  const fit = async () => txt(p, '#kcard .fitb'); await until(async () => /High slots/.test(await fit()));
  check('a press opens the kill card, and there the fit: by slot, ammunition with its gun, what dropped', /High slots 2 x Neutron Blaster Cannon II Null L dropped 8m Siege Module II 5m/.test(await fit()) && /Low slots Item 2048 1m Heavy Warp Scrambler Focused Warp Script/.test(await fit()) && !/Mid slots|Cargo|Tritanium/.test(await fit()), await fit());
  check('...and a link to zKillboard', await p.getAttribute('#kcard .tools a', 'href') === 'https://zkillboard.com/kill/7/'); await p.click('#ksX');

  console.log('Awards');
  const aw = await txt(p, '#hawards');
  check('Back to the lobby goes to the most pods, next to the most final blows', /Back to the lobby Bomber Two 2 pods sent home/.test(aw) && /Most final blows Bomber Two|Most final blows Bridger One/.test(aw), aw.slice(0, 500));
  check('kill and lossmail of the night; nothing says who built a ship', /Kill of the night 3\.10b Moros Navy Issue, Rival D /.test(aw) && /Lossmail of the night 85m Purifier, Bomber Three /.test(aw) && !/Built by/i.test(await txt(p, '#hunt')), aw.slice(0, 400));
  check('no faction emblem lies on a ship: they are all outside the pictures', await p.evaluate(() => { const r = (e) => e.getBoundingClientRect(), pics = [...document.querySelectorAll('#hunt .pc,#hunt .nowpic,#hunt .tk')].map(r).filter((a) => a.width), em = [...document.querySelectorAll('#hunt img[src*="art/f5"]')].map(r); return em.length > 8 && em.every((a) => pics.every((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) < 3 || Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) < 3)); }));
  await p.click('#hawards .card'); check('a click on it opens the kill card', await p.isVisible('#ksheet') && /Moros Navy Issue/i.test(await txt(p, '#kcard'))); await p.click('#ksX');

  console.log('What we killed, what we flew');
  const plates = () => p.$$eval('#hplates .plate', (l) => l.map((x) => x.innerText.replace(/\s+/g, ' ').trim() + ' | ' + [...x.querySelectorAll('img')].map((i) => i.getAttribute('src').replace(/.*\//, '')).filter((s) => /png/.test(s)).join(' ')));
  let pl = await plates();
  check('by faction, the most ISK first, pods not counted', pl.length === 3 && /^Gallente 5\.00b 2 /.test(pl[0]) && /^Angel|^Guristas|^Blood/.test(pl[1] + '') === /^Guristas/.test(pl[1]) && pl.some((x) => /^Minmatar 340m 1 Muninn 340m/.test(x)) && !pl.some((x) => /Capsule/.test(x)), pl.join(' || '));
  check('the corners: green for a navy ship, nothing for Tech I, orange for Tech II', /navy\.png/.test(pl[0]) && /tech2\.png/.test(pl.find((x) => /^Minmatar/.test(x))) && !/tech/.test(pl[0]), pl[0]);
  const w = await p.$$eval('#hplates .plate', (l) => l.map((x) => x.getBoundingClientRect().width)); check('...and the panel is wider where more ISK died', w[0] > w[2], w.join());
  await p.click('[data-flew="1"]'); pl = await plates();
  check('what we flew: counted, with who came home', pl.length === 2 && /^Amarr 1 of 2 came home 2 /.test(pl[0]) && /Purifier 1, lost 1/.test(pl[0]) && /^Minmatar Came home 1 Hound 1, home/.test(pl[1]), pl.join(' || '));

  console.log('The replay');
  await p.click('[data-play="1"]'); await sleep(700); const s1 = await txt(p, '#hunt .hscore'), lit1 = (await p.$$('#hlane .tk.on')).length; await p.click('[data-play="1"]');
  check('it plays: the score starts again and ships light up as they die', /^0/.test(s1) && lit1 < 5 && /Carry on/.test(await txt(p, '#hplayB')), s1 + ' ' + lit1);
  await p.click('#hsteps li:nth-child(4) button'); check('a step takes you there: the last kill is on the card, the score is whole', /We killed it Moros Navy Issue 3\.10b Rival D\. Bridger One got the final blow, in a Redeemer\./.test(await txt(p, '#hnow')) && (await txt(p, '#hsA')) === '4', await txt(p, '#hnow'));
  await p.click('#hlane .tk.l'); check('a ship on the line does too; losses say so', /We lost it Purifier 85m/.test(await txt(p, '#hnow')) && (await txt(p, '#hsA')) === '3', await txt(p, '#hnow'));
  await p.click('[data-play="3"]'); check('the whole fight at once: the card shows the kill of the night, and the button says Play', /Kill of the night, \d\d:\d\d/.test(await txt(p, '#hnow')) && (await txt(p, '#hplayB')) === 'Play the hunt', await txt(p, '#hnow'));
  await p.focus('#hslider'); await p.keyboard.press('Home'); check('the slider at the start: nothing has died yet', /Nothing has died yet/.test(await txt(p, '#hnow')) && (await txt(p, '#hiska')) === '0 ISK');
  await p.click('[data-play="2"]'); await p.click('[data-play="2"]'); await p.click('[data-play="1"]'); check('at 4x it runs to the end by itself, and can be played again', await until(async () => /Play the hunt/.test(await txt(p, '#hplayB')), 12000) && (await txt(p, '#hsA')) === '4'); await p.click('[data-play="1"]'); await sleep(200); check('...from the start', /Pause/.test(await txt(p, '#hplayB')) && /^[01]$/.test(await txt(p, '#hsA'))); await p.click('[data-play="3"]');
  check('names from EVE are escaped', !(await p.$('img[src="x"]')));
  await p.click('#hunt [data-do="cpLink"]'); await sleep(500); check('Copy the link copies the same link as Classic', /\/b\/CardIdCardId0123$/.test(await p.evaluate(() => navigator.clipboard.readText()).catch(() => '')));

  console.log('Remembered, and back');
  { const z = await open(browser, { viewport: { width: 390, height: 844 }, mobile: true, touch: true, handle }), y = z.page; await y.goto(base + '?look=hunt&br=' + (T0 - 60) + '-' + (T0 + 1000) + '-' + SYS, { waitUntil: 'load' }); await until(() => y.isVisible('#hplates .plate')); await y.tap('#hlane .tk');
    check('on a phone a line under the clock says what just died, and opens its kill card', /^(We killed|We lost) ?\S+.* ?[\d.]+[bm]$/.test((await txt(y, '#hline')).replace(/\s+/g, ' ')) && await y.evaluate(() => { const l = document.querySelector('#hline').getBoundingClientRect(), c = document.querySelector('.hclock').getBoundingClientRect(); return l.height >= 44 && l.top >= c.bottom && l.top - c.bottom < 20; }), await txt(y, '#hline')); await y.tap('#hline'); check('...the card is there', await until(() => y.isVisible('#ksheet')));
    for (const w of [768, 900, 1000]) { await y.setViewportSize({ width: w, height: 900 }); await sleep(120); check('the score has its own row at ' + w + ' wide, and no name runs into a logo', await y.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), s = r('#hunt .hsc'), a = r('#hunt .hside.a'); return s.bottom <= a.top + 1 && [...document.querySelectorAll('#hunt .hside')].every((x) => { const n = x.lastElementChild; return n.scrollWidth <= n.clientWidth + 1; }) && document.documentElement.scrollWidth <= innerWidth; })); }
    await z.ctx.close(); }
  await p.reload({ waitUntil: 'load' }); check('the look is remembered', await until(() => p.isVisible('#hplates .plate')));
  /* 0.17.103: sides, set in The hunt itself */
  { const G = () => p.evaluate(() => D.G.map((g) => [g.id, g.side, g.auto])), side = async (id) => (await G()).find((g) => g[0] === id)[1], a0 = await txt(p, '#hsA'), b0 = await txt(p, '#hsB');
    check('sides: a button under the score, closed at first', await p.isVisible('#hsGo') && !(await p.isVisible('#hsides')) && (await p.getAttribute('#hsGo', 'aria-expanded')) === 'false');
    await p.click('#hsGo'); check('...opens the list: every group with Us, Them and Neither, the right one lit', await p.isVisible('#hsides') && (await p.getAttribute('#hs' + FOE + 'B', 'aria-pressed')) === 'true' && (await p.getAttribute('#hs' + OWN + 'A', 'aria-pressed')) === 'true' && /pilot/.test(await txt(p, '#hsides li')), await txt(p, '#hsides'));
    if (process.env.SHOT) { await p.setViewportSize({ width: 390, height: 844 }); await p.screenshot({ path: process.env.SHOT + '-sides.png' }); await p.setViewportSize({ width: 1200, height: 900 }); }
    await p.focus('#hs' + FOE + 'C'); await p.keyboard.press('Enter'); await until(async () => (await side(FOE)) === 'C' && (await txt(p, '#hsA')) !== a0);
    check('a press moves the group: the report is counted again at once, still in The hunt', (await side(FOE)) === 'C' && (await txt(p, '#hsA')) !== a0 && await p.isVisible('#hunt') && await p.isVisible('#hsides') && (await p.getAttribute('#hs' + FOE + 'C', 'aria-pressed')) === 'true', a0 + ' -> ' + await txt(p, '#hsA'));
    check('...the keyboard stays on the button', await p.evaluate(() => document.activeElement.id) === 'hs' + FOE + 'C'); check('...and the link keeps it', new RegExp(FOE + ':C').test(await p.evaluate(() => cardSrcNow())));
    await p.click('[data-look="classic"]'); check('Classic shows the same sides', /third/.test(await txt(p, '#gcs .gc.C')) && await p.isVisible('#sides')); await p.click('[data-look="hunt"]'); await until(() => p.isVisible('#hsAuto'));
    await p.click('#hsAuto'); await until(async () => (await txt(p, '#hsA')) === a0); check('Back to automatic', (await txt(p, '#hsA')) === a0 && (await txt(p, '#hsB')) === b0 && !/&s=/.test(await p.evaluate(() => cardSrcNow())) && !(await p.isVisible('#hsAuto'))); check('...and the keyboard is on Done, not nowhere', await p.evaluate(() => document.activeElement.id) === 'hsDone');
    await p.click('#hsDone'); check('Done closes it', !(await p.isVisible('#hsides'))); await p.click('#hunt .hend [data-hs="open"]'); const top = () => p.$eval('#hsides', (e) => e.getBoundingClientRect().top); check('the line at the end of the report opens it too', await until(async () => (await top()) > -5 && (await top()) < 130, 3000), String(await top())); await p.click('#hsDone');
    { await p.setViewportSize({ width: 390, height: 844 }); await p.click('#hsGo'); await sleep(900); const at = () => p.$eval('#hsides', (e) => Math.round(e.getBoundingClientRect().top)), y0 = await at(); await p.click('#hs' + FOE + 'C'); await until(async () => (await txt(p, '#hsA')) !== a0); await sleep(100); const y1 = await at(); check('the list does not move under the finger while the heading changes', Math.abs(y1 - y0) <= 1, y0 + ' ' + y1); await p.click('#hsAuto'); await until(async () => (await txt(p, '#hsA')) === a0); await p.click('#hsDone');
      check('a group seen on one kill only is in the list too', await p.evaluate(() => { const g = D.G, h = HS.open; D.G = [{ ...g[0], n: 1 }, { ...g[1], n: 1 }]; HS.open = true; const t = huntSides(); D.G = g; HS.open = h; return (t.match(/class="s3"/g) || []).length === 2; })); }
    for (const w of [320, 390, 768]) { await p.setViewportSize({ width: w, height: 844 }); await p.click('#hsGo'); await sleep(80); check('sides at ' + w + ': nothing wider than the screen, buttons for a finger', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.s3 button')].every((x) => x.getBoundingClientRect().height >= 44 && x.scrollWidth <= x.clientWidth + 1))); await p.click('#hsDone'); } await p.setViewportSize({ width: 1200, height: 900 }); }
  await p.click('[data-look="classic"]'); await until(() => p.isVisible('#gcs .gc'));
  await p.click('[data-fv="line"]'); await p.click('[data-sp="60"]'); await p.click('#play'); check('Classic: the timeline plays to its end', await until(async () => /▶/.test(await txt(p, '#play')), 40000)); await p.click('#play'); await sleep(400); check('...and starts again when the fleet went on after the last kill', /Pause/.test(await txt(p, '#play'))); await p.click('#play');

  console.log('They win, no pods, no fleet record');
  S.kills = [SMALL[0], k(8, 300, [2, OURS, OWN, 22430, 100], [[14, FCORP, FOE, 12015, 100, 1]], 1050e6)]; S.palette = { main_color: '#ff0000', secondary_color: '#101010' };
  await p.goto(base + '?look=hunt&br=' + (T0 - 60) + '-' + (T0 + 1000) + '-' + SYS, { waitUntil: 'load' }); await until(() => p.isVisible('#hplates .plate'));
  check('?look=hunt opens it; the other side won and gives the stripe its colour', /Rival Alliance won the night/.test(await txt(p, '#hunt .htop')) && await until(async () => (await p.$eval('#hunt', (e) => e.style.getPropertyValue('--win'))) === '#ff0000') && S.pal.join() === String(FCORP), await txt(p, '#hunt .htop'));
  const a2 = await txt(p, '#hawards'); check('without a pod the lobby award goes to the most final blows, once', /Back to the lobby Bridger One 1 final blow, Redeemer/.test(a2) && !/Most final blows/.test(a2), a2.slice(0, 300));
  const s2 = await txt(p, '#hsteps'); check('no landing is claimed that nobody recorded', !/Cloaked|Cyno/.test(s2) && /First blood/.test(s2), s2); check('...nor that anybody came home', /1 of \d+ of our pilots lost a ship/.test(await txt(p, '#hdeb')) && !/home|cyno/.test(await txt(p, '#hdeb')), await txt(p, '#hdeb'));

  check('without a fleet record nobody is said to be home; each side has what it destroyed under its own name', await until(async () => { await p.click('[data-flew="1"]'); const t = await txt(p, '#hplates'); return /None lost here/.test(t) && /lost 1/.test(t) && !/home/i.test(t); }) && /1\.05b destroyed/.test(await txt(p, '#hunt .hside.b')), await txt(p, '#hplates'));
  check('?look=hunt counts for that page only: nothing is remembered', (await p.evaluate(() => localStorage.getItem('nbo.look'))) === 'classic');

  console.log('Slow or silent servers, odd fights');
  const go = async (q = '') => { await p.goto(base + '?look=hunt&br=' + (T0 - 60) + '-' + (T0 + 1000) + '-' + SYS + q, { waitUntil: 'load' }); };
  S.hang = true; await go(); check('EVE and our list of builders do not answer: the page is there within 3 seconds, with what is known', await until(() => p.isVisible('#hplay'), 3000) && /won the night/.test(await txt(p, '#hunt .htop')));
  await p.focus('#hslider'); await p.keyboard.press('Home'); S.hang = false; for (const f of S.held.splice(0)) f(); check('...when they do, the emblems appear and the replay stays where it was', await until(async () => !!(await p.$('#hplates img[src*="art/f5"]'))) && /Nothing has died yet/.test(await txt(p, '#hnow')) && await p.evaluate(() => document.activeElement.id === 'hslider'));
  { /* the ring of runes */ let n = 0; const z = await open(browser, { viewport: { width: 390, height: 844 }, mobile: true, handle: async (r, q) => { if (/\/ours\/full/.test(q.url()) && n++ === 0) await new Promise((x) => { S.held.push(x); }); return handle(r, q); } }), y = z.page; S.kills = SMALL; S.held = [];
    y.goto(base + '?look=hunt&br=' + (T0 - 60) + '-' + (T0 + 1000) + '-' + SYS).catch(() => {}); const lit = () => y.$$eval('#ldRing text.lit', (l) => l.length).catch(() => -1);
    check('while our server is asked: the phoenix and a ring of runes; no page under it', await until(async () => S.held.length === 1 && await y.isVisible('#load')) && await lit() > 0 && await lit() < 24 && !(await y.isVisible('#hero')), await txt(y, '#load') + ' ' + await lit());
    const was = await lit(); await until(async () => { for (const f of S.held.splice(0)) f(); return y.isVisible('#hplates .plate'); }, 15000); check('...the runes light up as it goes on, then the ring is gone', await lit() > was && await until(async () => !(await y.isVisible('#load'))), was + ' ' + await lit()); await z.ctx.close(); }
  { /* the reviewer's cases */ const crowd = Array.from({ length: 100 }, (_, i) => [2000 + i, FCORP, FOE, 12015, 100 - i, i ? 0 : 1]);
    S.kills = [k(50, 100, [2, OURS, OWN, 22430, 100], crowd, 1050e6), k(51, 130, [3, OURS, OWN, 670, 100], [foe(11, 12015, 9)], 1e4), k(52, 200, foe(12, 19724, 9), [[77, 6200, 99000001, 12015, 9, 1]], 3400e6)]; await go(); await until(() => p.isVisible('#hplay')); const t = await txt(p, '#hdeb');
    check('100 pilots on one kill (and 2 they lost) all count, not only the 40 the page keeps; and it says so for the ships', /v 102 pilots on killmails, ours v theirs/.test(t) && /Rival Alliance 102/.test(t) && /only the 40 who did the most damage/.test(t), t);
    check('a pod alone is not a lost ship; a kill without us says so', /\b1 of \d+ of our pilots lost a ship/.test(t) && /Moros Rival B, \d\d:\d\d, not by us/.test(t), t);
    const z = await open(browser, { handle }), y = z.page; await y.addInitScript(() => { const g = Document.prototype.getElementById; Document.prototype.getElementById = function (id) { if (id === 'subline') throw new Error('broken on purpose'); return g.call(this, id); }; });
    await y.goto(base + '?look=hunt&br=' + (T0 - 60) + '-' + (T0 + 1000) + '-' + SYS, { waitUntil: 'load' }); check('when drawing fails the ring goes away and the page says so', await until(async () => /Page error: .*broken on purpose/.test(await y.textContent('#banner')) && !(await y.isVisible('#load')), 8000), await y.textContent('#banner')); await z.ctx.close(); }
  S.kills = [k(20, 100, [2, OURS, OWN, 22430, 100], [[0, 1000125, 0, 0, 100, 1]], 1050e6)]; await go(); await until(() => p.isVisible('#hplay')); check('lost to pirates: nobody "won", so no winner\'s logo', /A bad night/.test(await txt(p, '#hunt .htop')) && !(await p.$('#hunt .wlogo')), await txt(p, '#hunt .htop'));
  S.kills = [k(21, 50, [2, OURS, OWN, 12034, 100], [[14, FCORP, FOE, 12015, 100, 1]], 40e6), k(22, 90, foe(11, 670, 10), [us(1, 22428, 10, 1)], 1e4), k(23, 200, foe(12, 12015, 10), [us(1, 22428, 10, 1)], 300e6)]; await go(); await until(() => p.isVisible('#hplay'));
  { const t = await txt(p, '#hsteps'); check('they killed first: ours is the first kill, not first blood, and it is a ship, not a pod', /First kill Muninn/.test(t) && !/First blood/.test(t), t); }

  console.log('No kills at all'); /* a saved fleet record without a kill */
  S.kills = []; await p.goto(base + '?look=hunt&rep=ABCDEFGHIJKLMNOP', { waitUntil: 'load' }); check('a quiet night is still a page', await until(async () => /A quiet night/.test(await txt(p, '#hunt'))) && !(await p.$('#hplay')) && /3 of 3 came home/.test(await txt(p, '#hdeb')) && !/ISK efficiency/.test(await txt(p, '#hdeb')), await txt(p, '#hunt'));
  await p.goto(base + '?look=hunt&rep=nonsense', { waitUntil: 'load' }); check('a wrong link says so in this look too', await until(() => p.isVisible('#err')) && !(await p.isVisible('#hunt')));
  await p.goto(base + '?look=hunt', { waitUntil: 'load' }); check('the demo has the look as well', await until(() => p.isVisible('#hplates .plate')) && /Demo Alliance B/.test(await txt(p, '#hunt')) && await p.isVisible('#banner'));
  check('no page errors', realErrors(c.log).length === 0, realErrors(c.log).slice(0, 4).join(' | ')); check('nothing unexpected was contacted', c.log.external.filter((u) => !/images\.evetech|esi\.evetech|workers\.dev|zkillboard/.test(u)).length === 0, c.log.external.slice(0, 3).join(' ')); await c.ctx.close();

  { /* what the real fight of 17 December showed */ const z = await open(browser, { viewport: { width: 1300, height: 900 }, handle }), y = z.page, keep = { ...NAMES }; NAMES[1] = 'PackSacksProtection'; NAMES[2] = 'angiotensin'; NAMES[OWN] = 'Weapons Of Mass Production.'; NAMES[OURS] = 'Weapons Of Mass Production.';
    S.kills = [k(31, 60, foe(11, 47466, 9), [us(2, 12034, 9, 1)], 320e6), k(32, 900, [3, OURS, OWN, 19722, 9], [[11, FCORP, FOE, 12015, 9, 1]], 7130e6), ...Array.from({ length: 9 }, (_, i) => k(40 + i, 1000 + i * 1500, foe(12, [12015, 12005, 22442, 29990, 19724, 17715, 12003, 11985, 34828][i], 9), [us(1, 22428, 9, 1)], 900e6))];
    await y.goto(base + '?look=hunt&br=' + (T0 - 60) + '-' + (T0 + 14000) + '-' + SYS, { waitUntil: 'load' }); await until(() => y.isVisible('#hplates .plate')); const t = await txt(y, '#hunt');
    check('a name that ends in a full stop does not stop the headline; hours are hours', !/Production\. won/.test(t) && /3h \d+m from the first kill/.test(t), t.slice(0, 200)); check('our biggest loss is a step when it is bigger than our best kill', /The bad one Naglfar, 7\.13b/.test(await txt(y, '#hsteps')), await txt(y, '#hsteps'));
    const cut = await y.evaluate(() => { const out = []; for (const e of document.querySelectorAll('#hunt .sm .w,#hunt .plate .nm')) { const n = e.firstChild; if (!n || n.nodeType !== 3) continue; const s = n.data; for (const m of s.matchAll(/\S+/g)) { const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); if (new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size > 1) out.push(m[0]); } } return out; }); check('long names are never broken in the middle of a word', cut.length === 0, cut.join()); if (process.env.SHOT) await y.screenshot({ path: process.env.SHOT + '-names.png', fullPage: true });
    Object.assign(NAMES, keep); await z.ctx.close(); }

  console.log('A fight of 160 kills on a phone');
  const hs = [12015, 12005, 22442, 29990, 19724, 17715, 12003, 11985, 670, 47466, 34828, 45647]; S.kills = Array.from({ length: 160 }, (_, i) => (i % 4 === 3 ? k(100 + i, 20 * i, [1 + (i % 3), OURS, OWN, [22428, 12034, 12038][i % 3], 9], [[11, FCORP, FOE, 12015, 9, 1]], (50 + i) * 1e6) : k(100 + i, 20 * i, foe(11 + (i % 4), hs[i % hs.length], 90), [us(1 + (i % 3), [22428, 12034, 12038][i % 3], 90, 1)], (20 + (i * 37) % 900) * 1e6)));
  const d = await open(browser, { viewport: { width: 390, height: 844 }, mobile: true, touch: true, handle }), q = d.page;
  await q.goto(base + '?look=hunt&br=' + (T0 - 60) + '-' + (T0 + 4000) + '-' + SYS, { waitUntil: 'load' }); await until(() => q.isVisible('#hplates .plate'), 20000);
  const wide = () => q.evaluate(() => [document.documentElement.scrollWidth, innerWidth, [...document.querySelectorAll('#hunt *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + 2 && !e.closest('.lane,.plate,.htop,.hend'); }).length]);
  let o = await wide(); check('nothing is wider than the phone', o[0] <= o[1] + 1 && o[2] === 0, o.join()); await q.tap('[data-flew="1"]'); await sleep(200); o = await wide(); check('...what we flew too', o[0] <= o[1] + 1 && o[2] === 0, o.join());
  check('ships on the line never hide each other wholly; the others are small marks', await q.evaluate(() => { const t = [...document.querySelectorAll('#hlane .tk')]; const r = t.map((e) => [e.classList.contains('l'), e.getBoundingClientRect()]); return t.length > 6 && document.querySelectorAll('#hlane .dt').length + t.length === 160 && r.every(([l, a], i) => r.every(([m, b], j) => i === j || l !== m || Math.abs((a.left + a.right) / 2 - (b.left + b.right) / 2) > 8)); }));
  check('buttons are big enough for a thumb', await q.evaluate(() => [...document.querySelectorAll('#hunt .hb,#hsteps button,#lookSeg button')].filter((e) => e.offsetWidth).every((e) => e.getBoundingClientRect().height >= 43)), await q.evaluate(() => [...document.querySelectorAll('#hunt .hb,#hsteps button,#lookSeg button')].map((e) => Math.round(e.getBoundingClientRect().height)).join()));
  await q.tap('[data-play="1"]'); await sleep(1500); check('it plays there too', Number(await txt(q, '#hsA')) > 0 && /Pause/.test(await txt(q, '#hplayB')), await txt(q, '#hsA')); await q.tap('[data-play="1"]');
  check('no page errors on the phone', realErrors(d.log).length === 0, realErrors(d.log).slice(0, 4).join(' | ')); await d.ctx.close();
  await browser.close(); srv.close(); summary();
})();
