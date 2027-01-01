/* 0.17.42 test: build.html (the page that builds a report: pick a fight, check it, build) and the report page's &all=1
   ("also kills without us", from zKillboard). Our intel server, EVE (names, killmails) and zKillboard are mocked here. */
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
  if (/intel\.northblackops\.com\/api\/v1\/ours\/full/.test(u)) { S.fullHits++; if (S.intelDown) await f({ error: 'x' }, 500); else { const m = /from=(\d+)&to=(\d+)/.exec(u); await f({ alliance: OWN, kills: S.full.filter((k) => k.t >= +m[1] && k.t <= +m[2]) }); } return true; }
  if (/intel\.northblackops\.com\/api\/v1\/ours\?days=(\d+)/.test(u)) { S.rowsHits++; if (S.intelDown) await f({ error: 'x' }, 500); else await f({ alliance: OWN, kills: S.rows }); return true; }
  if (/intel\.northblackops\.com\/api\/v1\/battle\?/.test(u)) { S.feedAsk = u; await (S.feed ? f({ kills: S.feed, without: S.without || 0 }) : f({ error: 'not_found' }, 404)); return true; }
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

  console.log('Step 1: pick the fight');
  await page.goto(url + 'build.html', { waitUntil: 'load' }); await until(async () => (await page.$$('.fight')).length > 0);
  check('0.17.103: it opens on the fights of our corp', (await page.$eval('#who button:nth-child(1)', (b) => b.textContent + b.getAttribute('aria-pressed'))) === 'Our corptrue' && (await page.$$('.fight')).length === 1);
  await page.click('#who button:nth-child(2)'); await until(async () => (await page.$$('.fight')).length === 2);
  const fights = await page.$$eval('.fight', (e) => e.map((x) => x.innerText.replace(/\n/g, ' | ')));
  check('the page opens with our recent fights, newest first: the P-ZMZV + V-LEKM fight, then the Jita fight', fights.length === 2 && /P-ZMZV \+ V-LEKM|V-LEKM \+ P-ZMZV/.test(fights[0]) && /Jita/.test(fights[1]), fights.join(' // '));
  check('each fight shows its time in EVE time and killed / lost / ISK', new RegExp(hh(KILLS[0].t) + ', 12 min').test(fights[0]) && /3–1/.test(fights[0].replace(/\s/g, '')) && /1\.4b|1\.3b|1\.5b/.test(fights[0]), fights[0]);
  check('a lone single kill is kept out of the list until "Show 1 smaller fights" is tapped', await page.isVisible('#more') && /Show 1 smaller one$/.test(await txt(page, '#more')));
  await page.click('#more'); check('"Show smaller fights" adds it', (await page.$$('.fight')).length === 3 && !(await page.isVisible('#more')));
  check('0.17.43: an Our corp / Alliance switch is shown, on Alliance', await page.isVisible('#who') && (await page.$eval('#who button:nth-child(2)', (b) => b.getAttribute('aria-pressed'))) === 'true');
  await page.click('#who button:nth-child(1)');
  const cf = await page.$$eval('.fight', (e) => e.map((x) => x.innerText.replace(/\n/g, ' | ')));
  check('"Our corp" keeps only fights our corporation was in (P-ZMZV; the Jita fight was another corp\'s), without asking the server again', cf.length === 1 && /P-ZMZV/.test(cf[0]) && S.rowsHits === 1, cf.join(' // '));
  check('...counted by our corp\'s kills: the V-LEKM loss of another corp\'s pilot drops out (3 killed, 0 lost)', /3–0/.test(cf[0].replace(/\s/g, '')), cf[0]);
  await page.reload({ waitUntil: 'load' }); await until(async () => (await page.$$('.fight')).length > 0);
  check('the choice is remembered on this device', (await page.$eval('#who button:nth-child(1)', (b) => b.getAttribute('aria-pressed'))) === 'true' && (await page.$$('.fight')).length === 1);
  await page.click('#who button:nth-child(2)'); await until(async () => (await page.$$('.fight')).length === 2);
  check('"Alliance" brings every fight back', (await page.$$('.fight')).length === 2);
  { const keep = S.rows; S.rows = keep.map((r) => r.slice(0, 5)); await page.reload({ waitUntil: 'load' }); await until(async () => (await page.$$('.fight')).length > 0);
    check('an older intel server (no corps in the list): the switch is hidden and the list still works', !(await page.isVisible('#who')) && (await page.$$('.fight')).length === 2); S.rows = keep; await page.reload({ waitUntil: 'load' }); await until(async () => (await page.$$('.fight')).length > 0); }
  check('the page holds a Content-Security-Policy with a pinned script and reads no server but ours, EVE and zKillboard', await page.$eval('meta[http-equiv="Content-Security-Policy"]', (m) => /script-src 'sha256-[A-Za-z0-9+/=]+'/.test(m.content) && /connect-src[^;]*(?:go|intel)\.northblackops\.com/.test(m.content)));
  await page.click('#days button:nth-child(2)'); await until(async () => S.rowsHits >= 2);
  check('"Last 7 days" asks the intel server again', S.rowsHits >= 2 && (await page.$eval('#days button:nth-child(2)', (e) => e.getAttribute('aria-pressed'))) === 'true');

  console.log('Paste a zKillboard link');
  await page.click('#wZkGo'); await page.fill('#zkin', 'https://example.com/nothing'); await page.click('#zkgo');
  check('a link that is not zKillboard gets a plain message and nothing happens', /not a zKillboard link/.test(await txt(page, '#zkErr')) && /build\.html/.test(page.url()));
  await page.fill('#zkin', 'https://zkillboard.com/related/30003978/202612132000/'); await page.click('#zkgo'); await page.waitForURL(/report\.html/, { timeout: 8000 }).catch(() => {});
  check('a zKillboard related link opens the report page with ?zk=<system>-<time>', /report\.html\?zk=30003978-202612132000$/.test(page.url()), page.url());

  console.log('Step 2: check it');
  await page.goto(url + 'build.html', { waitUntil: 'load' }); await until(async () => (await page.$$('.fight')).length > 0);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-pick.png', fullPage: true });
  S.fullHits = 0; await page.click('.fight'); await page.click('.fx button'); await until(async () => page.isVisible('#s2'));
  check('a fight, then "Change systems or time": the check screen, without the list', await page.isVisible('#s2') && !(await page.isVisible('#s1')));
  const chips = await page.$$eval('#sysChips .sc', (e) => e.map((x) => x.innerText.replace(/\n/g, ' ')));
  check('the fight\'s systems are chips with their kill counts', chips.length === 2 && chips.some((x) => /P-ZMZV/.test(x) && /2 kills/.test(x)) && chips.some((x) => /V-LEKM/.test(x) && /2 kills/.test(x)), chips.join(' // '));
  const nx = await page.$$eval('#nxChips .nx', (e) => e.map((x) => x.innerText.replace(/\n/g, ' ')));
  check('"Next door" offers gate neighbours not yet picked (K7D-II, 9CG6-H, UYU-VV...), never a system already chosen', nx.length >= 4 && nx.some((x) => /9CG6-H/.test(x)) && nx.some((x) => /K7D-II/.test(x)) && !nx.some((x) => /P-ZMZV|V-LEKM/.test(x)), nx.join(' // '));
  await until(async () => /Our Alliance/.test(await txt(page, '#sides')));
  check('the sides line names us and the other side', /Our Alliance\s+vs\s+Rival Alliance/.test(await txt(page, '#sides')) && !/Third/.test(await txt(page, '#sides')), await txt(page, '#sides'));
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-check.png', fullPage: true });
  const a0 = await page.getAttribute('#build', 'href'), want = 'report.html?br=' + KILLS[0].t + '-' + KILLS[3].t + '-';
  check('Build report points at report.html?br=<start>-<end>-<system ids>', a0.startsWith(want) && /30003978/.test(a0) && /30003953/.test(a0) && !/all=1/.test(a0), a0);
  await page.click('#nxChips .nx:has-text("9CG6-H")'); const a1 = await page.getAttribute('#build', 'href');
  check('tapping a Next door chip adds that system to the chips and to the link', (await page.$$('#sysChips .sc')).length === 3 && /\.30003979/.test(a1), a1);
  await page.click('#sysChips .sc:has-text("9CG6-H") button');
  check('× removes a system again', (await page.$$('#sysChips .sc')).length === 2 && !/30003979/.test(await page.getAttribute('#build', 'href')));
  await page.fill('#addIn', 'uyu'); await until(async () => (await page.$$('#sug button')).length > 0);
  check('+ Add: typing part of a name offers matching systems', /UYU-VV/.test(await txt(page, '#sug')));
  await page.click('#sug button:has-text("UYU-VV")');
  check('picking a suggestion adds the system', (await page.$$('#sysChips .sc')).length === 3 && /30003981/.test(await page.getAttribute('#build', 'href')));
  await page.click('#sysChips .sc:has-text("UYU-VV") button'); await page.click('#sysChips .sc:has-text("V-LEKM") button');
  check('the last system cannot be removed (the × is disabled)', (await page.$$('#sysChips .sc')).length === 1 && await page.$eval('#sysChips .sc button', (b) => b.disabled));
  await page.click('#nxChips .nx:first-child');
  const t0txt = await txt(page, '#t0t'); await page.click('[data-t="0,-900"]');
  check('Start −15 min moves the start back a quarter hour and the link follows', (await txt(page, '#t0t')) !== t0txt && (await page.getAttribute('#build', 'href')).includes('br=' + (KILLS[0].t - 900) + '-'), await txt(page, '#t0t'));
  await page.click('[data-t="1,900"]');
  check('End +15 min moves the end later', (await page.getAttribute('#build', 'href')).includes('-' + (KILLS[3].t + 900) + '-'));
  for (let i = 0; i < 48; i++) await page.click('[data-t="1,900"]');
  check('a window over 12 hours is refused: message shown and Build report is switched off', /at most 12 hours/.test(await txt(page, '#s2err')) && (await page.getAttribute('#build', 'aria-disabled')) === 'true' && (await page.getAttribute('#build', 'href')) === '#');
  for (let i = 0; i < 48; i++) await page.click('[data-t="1,-900"]');
  check('moving it back in turns Build report on again', (await page.getAttribute('#build', 'aria-disabled')) === 'false' && !(await page.isVisible('#s2err')));
  check('the intel server was not asked more than a handful of times for all that clicking', S.fullHits <= 6, String(S.fullHits));
  await page.check('#allK'); const a2 = await page.getAttribute('#build', 'href');
  check('the "also kills without us" switch adds &all=1 to the link', /&all=1$/.test(a2), a2);
  await page.click('#back');
  check('Back goes back to the list', await page.isVisible('#s1') && !(await page.isVisible('#s2')));
  S.intelDown = true; await page.reload({ waitUntil: 'load' }); await until(async () => page.isVisible('#s1err')); await page.click('#wZkGo');
  check('intel server down: a plain message, the paste box still there', /could not be read/.test(await txt(page, '#s1err')) && await page.isVisible('#zkin'));
  S.intelDown = false;
  check('no page errors on the build page', realErrors(c.log).length === 0, realErrors(c.log).join(' | '));

  console.log('Build report: the report page with and without &all=1');
  const base = url + 'report.html?br=' + KILLS[0].t + '-' + KILLS[3].t + '-' + PZ + '.' + VL;
  S.zk.length = 0; S.esi.length = 0;
  await page.goto(base, { waitUntil: 'load' }); await until(async () => /P-ZMZV|V-LEKM/.test(await txt(page, '#kick')), 15000);
  const nPlain = await page.evaluate(() => D.K.length);
  check('without &all=1 zKillboard is never asked', S.zk.length === 0 && !(await page.isVisible('#notes')), String(S.zk.length));
  S.zk.length = 0; S.esi.length = 0;
  await page.goto(base + '&all=1', { waitUntil: 'load' }); await until(async () => /without us/.test(await txt(page, '#notes')), 25000);
  check('with &all=1 zKillboard is asked for each system, and the kill without us is read from EVE', S.zk.filter((u) => /systemID\/30003978\//.test(u)).length >= 1 && S.zk.filter((u) => /systemID\/30003953\//.test(u)).length >= 1 && S.esi.some((u) => /killmails\/9001\//.test(u)), S.zk.length + ' zk, ' + S.esi.length + ' esi');
  check('a note says how many kills without us were added', /1 kill without us added/.test(await txt(page, '#notes')), await txt(page, '#notes'));
  const nAll = await page.evaluate(() => ({ n: D.K.length, ids: D.K.map((k) => k.id) }));
  check('the extra kill is in the report: 5 kills instead of 4, and it is the one from zKillboard', nPlain === 4 && nAll.n === 5 && nAll.ids.includes(9001), nPlain + ' -> ' + nAll.n);
  check('0.17.46: a report with &all=1 gets a card link that keeps &all=1', (await page.evaluate(() => cardSrcNow())) === 'br=' + KILLS[0].t + '-' + KILLS[3].t + '-' + PZ + '.' + VL + '&all=1', await page.evaluate(() => cardSrcNow()));
  await page.goto(url + 'report.html?br=' + (EXTRA.t - 30) + '-' + (EXTRA.t + 30) + '-' + PZ + '&all=1', { waitUntil: 'load' }); await until(async () => /not in this fight/.test(await txt(page, '#banner')), 25000);
  check('0.17.115: a battle of others (from the map): it opens, the biggest side is drawn as "us", and the page says so', (await page.evaluate(() => D.neutral && D.K.length === 1 && D.K[0].id === 9001)) && /Our alliance is not in this fight.*Third Alliance/.test(await txt(page, '#banner')), await txt(page, '#banner'));
  { const B = url + 'report.html?br=' + (EXTRA.t - 30) + '-' + (EXTRA.t + 30) + '-' + PZ + '&all=1'; S.feed = [[9001, 'h9001', 55e6]]; S.zk.length = 0; await page.goto(B, { waitUntil: 'load' }); await until(async () => /our kill feed/.test(await txt(page, '#notes')), 25000);
    check('0.17.115: our own server knows its kills: zKillboard is not asked', S.zk.length === 0 && /1 kill without us added from our kill feed/.test(await txt(page, '#notes')) && /sys=30003978&from=/.test(S.feedAsk) && (await page.evaluate(() => D.K[0].isk)) > 50, await txt(page, '#notes'));
    S.without = 2; S.zkDown = true; await page.goto(B, { waitUntil: 'load' }); await until(async () => /some kills are missing/.test(await txt(page, '#notes')), 60000); check('...some of them without a hash, and zKillboard down: it opens with what there is, and says so', (await page.evaluate(() => D.K.length)) === 1); S.without = 0;
    S.feed = null; await page.goto(B, { waitUntil: 'load' }); await until(async () => /Try again in a minute/.test(await txt(page, 'main')), 60000); check('...nothing to be had: it says why, not "no kills found"', /we were not in this fight, and zKillboard could not be read/.test(await txt(page, 'main'))); S.zkDown = false; }
  S.zkDown = true; S.zk.length = 0;
  await page.goto(base + '&all=1', { waitUntil: 'load' }); await until(async () => /missing|could not/.test(await txt(page, '#notes')), 60000);
  check('zKillboard down: the report still opens with our kills, and a note says kills without us are missing', /kills without us are missing/.test(await txt(page, '#notes')) && /P-ZMZV|V-LEKM/.test(await txt(page, '#kick')), await txt(page, '#notes'));
  S.zkDown = false;
  check('no page errors on the report page', realErrors(c.log).length === 0, realErrors(c.log).join(' | '));

  await browser.close(); srv.close();
  process.exit(summary() ? 0 : 1);
})();
