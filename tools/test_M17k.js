/* 0.17.46 test: Build page date and time search and the custom-time route. Same mocks as test_M17i. */
const { chromium, serve, open, check, summary } = require('./harness');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(100); } return false; };
const txt = (page, sel) => page.$eval(sel, (e) => e.innerText).catch(() => '');
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
const OWN = 99001, FRAT = 99003581, THIRD = 99777, NOW = Math.floor(Date.now() / 1000), T0 = NOW - 7200;
const PZ = 30003978, VL = 30003953, JITA = 30000142; /* P-ZMZV, V-LEKM (next door), Jita */
const fk = (id, dt, s, v, a, isk) => ({ id, t: T0 + dt, s, isk, h: 'h' + id, v, a, n: a.length });
const MYCORP = 98335809; /* the page's own corporation: the P-ZMZV fight is ours, the Jita fight is another WOMP corp's */
const KILLS = [
  fk(801, 0, PZ, [5001, 6100, FRAT, 12015, 900], [[1, MYCORP, OWN, 22428, 900, 1]], 190e6),
  fk(802, 120, PZ, [5002, 6100, FRAT, 11978, 500], [[1, MYCORP, OWN, 22428, 500, 1], [3, 98000001, OWN, 12034, 100, 0]], 240e6),
  fk(803, 400, VL, [3, 98000001, OWN, 12034, 100], [[5001, 6100, FRAT, 12015, 100, 1]], 38e6),
  fk(804, 700, VL, [5003, 6100, FRAT, 19724, 2050], [[1, MYCORP, OWN, 22428, 2000, 1]], 900e6)];
const EXTRA = fk(9001, 300, PZ, [7001, 7100, THIRD, 12015, 300], [[7002, 7100, THIRD, 12034, 300, 1]], 55e6); /* a kill without us */
const OLD = [fk(701, -3 * 3600, JITA, [5001, 6100, FRAT, 12015, 900], [[1, 98000001, OWN, 22428, 900, 1]], 100e6), fk(702, -3 * 3600 + 60, JITA, [5002, 6100, FRAT, 11978, 900], [[1, 98000001, OWN, 22428, 900, 1]], 100e6), fk(703, -3 * 3600 + 120, JITA, [5003, 6100, FRAT, 11978, 900], [[1, 98000001, OWN, 22428, 900, 1]], 100e6)];
const SINGLE = fk(601, -6 * 3600, 30000144, [5001, 6100, FRAT, 12015, 900], [[1, 98000001, OWN, 22428, 900, 1]], 20e6); /* one lonely kill */
const ALLK = [SINGLE, ...OLD, ...KILLS];
const rows = (list) => list.map((k) => [k.id, k.t, k.s, k.isk, k.v[2] === OWN ? 1 : 0, [...new Set([...(k.v[2] === OWN ? [k.v[1]] : []), ...k.a.filter((x) => x[2] === OWN).map((x) => x[1])])]]); /* 0.17.3 server: our corps on each kill */
const NAMES = { [OWN]: 'Our Alliance', [FRAT]: 'Rival Alliance', [THIRD]: 'Third Alliance', 1: 'Bridger One', 3: 'Bomber Three', 5001: 'Rival A', 5002: 'Rival B', 5003: 'Rival C', 7001: 'Victim X', 7002: 'Hunter Y', [PZ]: 'P-ZMZV', [VL]: 'V-LEKM', [JITA]: 'Jita', 98000001: 'Other Corp', [MYCORP]: 'Our Corp', 6100: 'Rival Corp', 7100: 'Third Corp', 22428: 'Redeemer', 12034: 'Hound', 12015: 'Muninn', 11978: 'Scimitar', 19724: 'Moros' };
const S = { rows: [], full: [], zk: [], esi: [], intelDown: false, zkDown: false, fullHits: 0, rowsHits: 0 };
const handle = async (route, rq) => {
  const u = rq.url(), f = (b, s = 200) => route.fulfill({ status: s, headers: J, body: typeof b === 'string' ? b : JSON.stringify(b) });
  if (/north-black-ops-intel\.northblackops\.workers\.dev\/api\/v1\/ours\/full/.test(u)) { S.fullHits++; if (S.intelDown) await f({ error: 'x' }, 500); else { const m = /from=(\d+)&to=(\d+)/.exec(u); await f({ alliance: OWN, kills: S.full.filter((k) => k.t >= +m[1] && k.t <= +m[2]) }); } return true; }
  if (/north-black-ops-intel\.northblackops\.workers\.dev\/api\/v1\/ours\?days=(\d+)/.test(u)) { S.rowsHits++; if (S.intelDown) await f({ error: 'x' }, 500); else await f({ alliance: OWN, kills: S.rows }); return true; }
  if (/zkillboard\.com\/api\/systemID\/(\d+)\/(pastSeconds\/\d+|year\/\d+\/month\/\d+)\//.test(u)) { S.zk.push(u); if (S.zkDown) { await f({ error: 'x' }, 500); return true; } const sid = +/systemID\/(\d+)/.exec(u)[1];
    await f([...KILLS, EXTRA].filter((k) => k.s === sid).sort((a, b) => b.id - a.id).map((k) => ({ killmail_id: k.id, zkb: { hash: k.h, totalValue: k.isk, droppedValue: 0, fittedValue: 0 } }))); return true; }
  if (/zkillboard\.com\//.test(u)) { await f([]); return true; }
  if (/images\.evetech\.net\//.test(u)) { await route.fulfill({ status: 200, headers: { 'content-type': 'image/png', 'access-control-allow-origin': '*' }, body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64') }); return true; }
  if (/esi\.evetech\.net\/latest\/universe\/names\//.test(u)) { const ids = JSON.parse(rq.postData() || '[]'); await f(ids.filter((i) => NAMES[i]).map((i) => ({ id: i, name: NAMES[i], category: 'x' }))); return true; }
  if (/esi\.evetech\.net\/latest\/markets\/prices\//.test(u)) { await f([]); return true; }
  const em = /esi\.evetech\.net\/latest\/killmails\/(\d+)\/(\w+)\//.exec(u);
  if (em) { S.esi.push(u); const k = [...ALLK, EXTRA].find((x) => x.id === +em[1]); if (!k) { await f({}, 404); return true; }
    await f({ killmail_id: k.id, killmail_time: new Date(k.t * 1000).toISOString().replace('.000', ''), solar_system_id: k.s, victim: { character_id: k.v[0], corporation_id: k.v[1], alliance_id: k.v[2], ship_type_id: k.v[3], damage_taken: k.v[4], items: [] }, attackers: k.a.map((x) => ({ character_id: x[0], corporation_id: x[1], alliance_id: x[2], ship_type_id: x[3], damage_done: x[4], final_blow: !!x[5] })) }); return true; }
  return false;
};
const hh = (s) => new Date(s * 1000).toISOString().slice(11, 16);
(async () => {
  const { srv, url } = await serve(); const browser = await chromium.launch();
  const c = await open(browser, { viewport: { width: 420, height: 900 }, mobile: true, touch: true, handle }); const page = c.page;
  S.rows = rows(ALLK); S.full = ALLK;
  const day = (s) => new Date(s * 1000).toISOString().slice(0, 10), setR = async (d, a, b) => { await page.fill('#fD', d || ''); await page.fill('#fA', a || ''); await page.fill('#fB', b || ''); await sleep(150); };
  const nF = async () => (await page.$$('.fight')).length;
  console.log('Step 1: date and time');
  await page.goto(url + 'build.html', { waitUntil: 'load' }); await until(async () => (await nF()) > 0);
  check('the date and time row is shown', await page.isVisible('#fD') && await page.isVisible('#fA') && await page.isVisible('#fB'));
  check('no filter set: Clear is hidden, both fights listed', !(await page.isVisible('#fX')) && (await nF()) === 2);
  await setR(day(KILLS[0].t), hh(KILLS[0].t - 120), hh(KILLS[3].t + 120)); await until(async () => (await nF()) === 1);
  const f1 = await page.$$eval('.fight', (e) => e.map((x) => x.innerText));
  check('a time window around the P-ZMZV fight lists only that fight, and the line says so', f1.length === 1 && /P-ZMZV/.test(f1[0]) && /1 fight between/.test(await txt(page, '#s1sub')) && await page.isVisible('#fX'), f1.join('|') + ' / ' + await txt(page, '#s1sub'));
  await setR(day(OLD[0].t), hh(OLD[0].t - 120), hh(OLD[1].t + 120)); await sleep(200);
  const f2 = await page.$$eval('.fight', (e) => e.map((x) => x.innerText));
  check('a window around the older fight lists the Jita fight', f2.length === 1 && /Jita/.test(f2[0]), f2.join('|'));
  await setR(day(KILLS[0].t), '03:00', '03:05');
  check('a window with no fight says so and offers the custom route', (await nF()) === 0 && /No fights in that time/.test(await txt(page, '#s1sub')), await txt(page, '#s1sub'));
  await setR(day(NOW - 20 * 86400), '', '');
  check('a date older than 14 days says it is older than the list', /older than the 14 days/.test(await txt(page, '#s1sub')), await txt(page, '#s1sub'));
  await page.click('#fX'); await until(async () => (await nF()) === 2);
  check('Clear brings every fight back', (await nF()) === 2 && !(await page.isVisible('#fX')));
  await setR(day(KILLS[0].t), '', ''); check('a date alone covers that whole day (the P-ZMZV fight is in it)', /P-ZMZV/.test(await page.$$eval('.fight', (e) => e.map((x) => x.innerText).join('|'))));
  console.log('Custom time');
  check('0.17.49: the Build-from-date button is in the top box, right under the date row (above the fight list)', await page.evaluate(() => { const c = document.getElementById('custom').getBoundingClientRect().top, f = document.getElementById('fights').getBoundingClientRect().top, r = document.getElementById('fD').getBoundingClientRect().top; return c > r && c <= f + 1; }));
  await setR(day(KILLS[0].t), '03:00', '04:30'); await page.click('#custom'); await until(async () => await page.isVisible('#s2'));
  check('the custom route opens the check screen with that time and no systems', (await txt(page, '#t0t')).includes('03:00') && (await txt(page, '#t1t')).includes('04:30') && (await page.$$('#sysChips .sc')).length === 0, await txt(page, '#t0t'));
  check('Build report is off until a system is added', (await page.getAttribute('#build', 'aria-disabled')) === 'true' && await page.isVisible('#s2err'));
  await page.fill('#addIn', 'P-ZMZV'); await page.click('#sug button'); await sleep(200);
  const h = await page.getAttribute('#build', 'href');
  check('after adding P-ZMZV the link is report.html?br=<start>-<end>-<system>', (await page.getAttribute('#build', 'aria-disabled')) === 'false' && /^report\.html\?br=\d+-\d+-30003978$/.test(h), h);
  await page.click('#back'); await until(async () => await page.isVisible('#s1'));
  await setR('', '', ''); await page.click('#custom'); await until(async () => await page.isVisible('#s2'));
  check('with nothing set, the custom route starts with the last 2 hours', (await page.$$eval('.trow .t', (e) => e.length)) === 2 && !(await page.isVisible('#s2err')) === false);
  check('no page errors on the build page', realErrors(c.log).length === 0, realErrors(c.log).join(' | '));
  await browser.close(); srv.close();
  process.exit(summary() ? 0 : 1);
})();
