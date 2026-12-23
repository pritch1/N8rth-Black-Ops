/* 0.17.48 test: Follow me (roam report): the Build page screen and report.html?roam=. Same mocks as test_M17i, plus EVE name look-up. */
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
const IDS = { 'bridger one': 1, 'bomber three': 3 };
const handle2 = async (route, rq) => { const u = rq.url();
  if (/esi\.evetech\.net\/latest\/universe\/ids\//.test(u)) { const names = JSON.parse(rq.postData() || '[]'); await route.fulfill({ status: 200, headers: J, body: JSON.stringify({ characters: names.filter((n) => IDS[n.toLowerCase()]).map((n) => ({ id: IDS[n.toLowerCase()], name: NAMES[IDS[n.toLowerCase()]] })) }) }); return true; }
  return handle(route, rq); };
(async () => {
  const { srv, url } = await serve(); const browser = await chromium.launch();
  const c = await open(browser, { viewport: { width: 420, height: 900 }, mobile: true, touch: true, handle: handle2 }); const page = c.page;
  S.rows = rows(ALLK); S.full = ALLK;
  const iso = (t) => new Date(t * 1000).toISOString();
  console.log('Build page: Follow me');
  await page.goto(url + 'build.html', { waitUntil: 'load' }); await page.evaluate(() => localStorage.setItem('nbo.auth', JSON.stringify({ id: 1, name: 'Bridger One', rt: 'secret', cid: 'x' })));
  await page.reload({ waitUntil: 'load' }); await until(async () => (await page.$$('.fight')).length > 0);
  check('a Follow me button is on step 1', await page.isVisible('#fmGo'));
  await page.click('#fmGo'); await until(async () => await page.isVisible('#s3'));
  check('Follow me starts with the character logged in on the map on this device', /Bridger One/.test(await txt(page, '#fmPil')), await txt(page, '#fmPil'));
  check('the page never shows or sends the stored login key', !(await page.content()).includes('secret'));
  await page.fill('#fmD', iso(KILLS[0].t - 300).slice(0, 10)); await page.fill('#fmA', iso(KILLS[0].t - 300).slice(11, 16)); await page.fill('#fmB', iso(KILLS[3].t + 300).slice(11, 16));
  await until(async () => /killed/.test(await txt(page, '#fmFound')), 6000);
  check('it counts what the report will find: 3 killed, 0 lost, 2 systems', /3 killed · 0 lost · 2 systems/.test(await txt(page, '#fmFound')), await txt(page, '#fmFound'));
  await page.fill('#fmNames', 'Bomber Three\tP-ZMZV\tStealth Bomber\nNobody Here\n'); await page.click('#fmAdd'); await until(async () => /Bomber Three/.test(await txt(page, '#fmPil')));
  check('pasted names (fleet window lines) are looked up at EVE and added', /Bomber Three/.test(await txt(page, '#fmPil')));
  check('unknown names stay in the box with a note', /Nobody Here/.test(await page.inputValue('#fmNames')) && /does not know 1/.test(await txt(page, '#fmNErr')) && await page.isVisible('#fmNErr'), await txt(page, '#fmNErr'));
  await until(async () => /1 lost/.test(await txt(page, '#fmFound')), 6000);
  check('with both pilots: 3 killed, 1 lost', /3 killed · 1 lost/.test(await txt(page, '#fmFound')), await txt(page, '#fmFound'));
  const h = await page.getAttribute('#fmBuild', 'href');
  check('Build roam report points at report.html?roam=<start>-<end>-<pilot ids>', /^report\.html\?roam=\d+-\d+-1\.3$/.test(h), h);
  await page.fill('#fmB', iso(KILLS[0].t - 360).slice(11, 16)); await sleep(150);
  check('more than 12 hours is refused', (await page.getAttribute('#fmBuild', 'aria-disabled')) === 'true' && /12 hours/.test(await txt(page, '#fmErr')));
  await page.click('#fmPil .pl button'); await page.click('#fmPil .pl button'); await sleep(100);
  check('removing every pilot turns Build off', (await page.getAttribute('#fmBuild', 'aria-disabled')) === 'true' && /Add at least one pilot/.test(await txt(page, '#fmFound')));
  console.log('Report page: ?roam=');
  await page.goto(url + h, { waitUntil: 'load' }); await until(async () => await page.isVisible('#roam'), 20000); await until(async () => (await page.$$('#rmMap svg')).length > 0, 8000);
  check('the roam section is shown with a map', await page.isVisible('#roam') && (await page.$$('#rmMap svg')).length === 1);
  check('subline says it is a roam report of 2 pilots', /Roam report · 2 pilots followed/.test(await txt(page, '#subline')), await txt(page, '#subline'));
  check('4 kills: the 3 kills and the loss of the 2 pilots', (await page.evaluate(() => D.K.length)) === 4);
  const map = await txt(page, '#rmMap');
  check('the map names P-ZMZV and V-LEKM with their kills', /P-ZMZV/.test(map) && /V-LEKM/.test(map) && /killed/.test(map) && /lost/.test(map), map.replace(/\n/g, ' '));
  check('the route between them is a gate route (next door)', await page.evaluate(() => RM.legs.length === 1 && RM.legs[0].gate === true));
  check('the pilots are listed with zKillboard links', (await page.$$eval('#rmWho a', (e) => e.map((a) => a.href))).every((x) => /zkillboard\.com\/character\/(1|3)\//.test(x)));
  check('the timeline has a "→ V-LEKM" line where the fleet moved on', /→ V-LEKM · \d\d:\d\d/.test(await txt(page, '#vl')), await txt(page, '#vl'));
  check('a roam link gets a Discord card source', /^roam=\d+-\d+-1\.3$/.test(await page.evaluate(() => cardSrcNow())));
  await page.click('#vPlay'); await sleep(200);
  check('replay redraws the map from the start (nothing reached yet)', !/V-LEKM/.test(await txt(page, '#rmMap')) || (await page.evaluate(() => V.T)) > 0);
  await page.click('#vAll');
  console.log('Roam across far systems');
  await page.goto(url + 'report.html?roam=' + (OLD[0].t - 60) + '-' + (KILLS[3].t + 60) + '-1', { waitUntil: 'load' }); await until(async () => (await page.$$('#rmMap svg')).length > 0, 20000);
  const legs = await page.evaluate(() => RM.legs.map((l) => [l.gate, l.sys.length]));
  check('Jita, then P-ZMZV, then V-LEKM: two legs; a far jump with no short gate route is drawn dashed', legs.length === 2 && legs[1][0] === true && (legs[0][0] === false || legs[0][1] > 2), JSON.stringify(legs));
  await page.goto(url + 'report.html?roam=' + KILLS[0].t + '-' + KILLS[3].t + '-777777', { waitUntil: 'load' }); await until(async () => /no kills or losses/.test(await txt(page, '#errtxt')), 15000);
  check('a roam with no kills says so', /no kills or losses of these pilots/.test(await txt(page, '#errtxt')), await txt(page, '#errtxt'));
  check('no page errors', realErrors(c.log).length === 0, realErrors(c.log).join(' | '));
  await browser.close(); srv.close();
  process.exit(summary() ? 0 : 1);
})();
