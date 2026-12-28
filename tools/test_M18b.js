/* 0.17.100 test: a report is shown before EVE has said what dropped; the loot comes in behind it and disturbs nothing. EVE is pretended, and slow on purpose. */
const { chromium, serve, open, check, summary } = require('./harness');
const fs = require('fs'), path = require('path');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await Promise.resolve().then(fn).catch(() => false)) return true; await sleep(40); } return false; };
const txt = (p, sel) => p.$eval(sel, (e) => e.innerText.replace(/\s+/g, ' ').trim()).catch(() => '');
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, PNG = fs.readFileSync(path.join(__dirname, 'mock_logo.png'));
const OWN = 99010468, OURS = 98335809, FOE = 99003581, FCORP = 6100, T0 = Math.floor(Date.now() / 1000) - 9000, SYS = 30003978;
const NAMES = { 1: 'Bridger One', 2: 'Bomber Two', 11: 'Rival A', [SYS]: 'P-ZMZV', [OWN]: 'Our Alliance', [FOE]: 'Rival Inc.', [OURS]: 'The Northerners', [FCORP]: 'Rival Corp', 2048: 'Damage Control II' };
const KILLS = Array.from({ length: 40 }, (_, i) => ({ id: 100 + i, t: T0 + i * 30, s: SYS, isk: i === 20 ? 2000e6 : 100e6, h: 'h' + i, v: i % 4 === 3 ? [2, OURS, OWN, 12034, 90] : [11 + i, FCORP, FOE, i === 20 ? 19724 : 12003, 90], a: i % 4 === 3 ? [[11, FCORP, FOE, 12015, 90, 1]] : [[1, OURS, OWN, 22428, 90, 1]], n: 1 }));
const S = { hold: null, asked: [], now: 0, most: 0, names: 0, holdNames: false, fail: new Map() }; /* hold: ids EVE does not answer until let go; fail: id -> [status, how often] */
const handle = async (route, rq) => {
  const u = rq.url(), f = (b, s = 200, h = J) => route.fulfill({ status: s, headers: h, body: Buffer.isBuffer(b) ? b : JSON.stringify(b) }).catch(() => {});
  if (/images\.evetech\.net\//.test(u)) { await f(PNG, 200, { 'content-type': 'image/png', 'access-control-allow-origin': '*' }); return true; }
  if (/\/api\/v1\/ours\/full/.test(u)) { await f({ alliance: OWN, kills: KILLS }); return true; }
  if (/\/api\/v1\/voice\//.test(u)) { await f({ voices: {} }); return true; }
  if (/\/universe\/names\//.test(u)) { S.names++; await until(() => !S.holdNames, 20000); await f(JSON.parse(rq.postData() || '[]').filter((i) => NAMES[i]).map((i) => ({ id: i, name: NAMES[i], category: 'x' }))); return true; }
  if (/\/markets\/prices\//.test(u)) { await f([{ type_id: 2048, average_price: 5e6 }, { type_id: 12003, average_price: 60e6 }, { type_id: 19724, average_price: 1500e6 }, { type_id: 12034, average_price: 50e6 }]); return true; }
  const m = /\/killmails\/(\d+)\//.exec(u);
  if (m) { const id = +m[1], k = KILLS.find((x) => x.id === id); S.asked.push(id); S.now++; S.most = Math.max(S.most, S.now);
    await until(() => !S.hold || !S.hold(id), 60000); S.now--;
    const bad = S.fail.get(id); if (bad && bad[1]-- > 0) { await f({ error: 'x' }, bad[0]); return true; }
    await f({ killmail_id: id, killmail_time: new Date(k.t * 1000).toISOString(), solar_system_id: SYS, victim: { character_id: k.v[0], corporation_id: k.v[1], alliance_id: k.v[2], ship_type_id: k.v[3], damage_taken: 90, items: [{ item_type_id: 2048, flag: 11, quantity_dropped: 1, singleton: 0 }] }, attackers: [] }); return true; }
  if (/\/corporations\/\d+/.test(u)) { await f({ palette: {} }); return true; }
  if (/(?:go|intel)\.northblackops\.com\/(link|card)$/.test(u)) { await f({ ok: true, id: 'Code123456' }); return true; }
  if (/zkillboard|universe\/types/.test(u)) { await f({}, 404); return true; } return false;
};
const reset = (hold) => { S.hold = hold; S.asked = []; S.most = 0; };
(async () => {
  const { srv, url } = await serve(), browser = await chromium.launch(), base = url + 'report.html?br=' + (T0 - 60) + '-' + (T0 + 2000) + '-' + SYS;
  const errs = (l) => l.errors.filter((e) => !/Failed to load resource/.test(e)), fresh = async (view) => open(browser, { viewport: view || { width: 1200, height: 900 }, handle });
  console.log('The hunt, EVE silent');
  reset(() => true); let c = await fresh(), p = c.page; await p.goto(base + '&look=hunt', { waitUntil: 'load' });
  check('the report is there while EVE has not answered for one single kill', await until(() => p.isVisible('#hplates .plate'), 6000) && await until(async () => !(await p.isVisible('#load')), 2000) && S.asked.length > 0, S.asked.length + ' asked');
  check('result and score are right without the loot', (await txt(p, '#hsA')) === '30' && (await txt(p, '#hsB')) === '10' && /4\.90b/.test(await txt(p, '#hiska')), (await txt(p, '#hiska')));
  check('it says that the loot is being read', /reading the loot from EVE/.test(await txt(p, '#hdeb .dtiles')) && !/of loot dropped/.test(await txt(p, '#hdeb')));
  await p.click('#hdeb [data-kill]'); check('an open kill card says so too', /Reading what dropped/.test(await txt(p, '#kcard')) && /Reading the fit/.test(await txt(p, '#kcard')) && !/could not be read/.test(await txt(p, '#kcard')), (await txt(p, '#kcard')).slice(0, 120));
  await p.evaluate(() => { S.P = 5; huntDraw(); }); const spot = () => p.evaluate(() => Math.round(document.getElementById('hplay').getBoundingClientRect().top)); await p.evaluate(() => scrollTo(0, 900)); await sleep(100); const y0 = await spot(), kills = await p.evaluate(() => { window.K0 = D.K; return D.K.length; });
  S.hold = null; check('the loot comes in by itself', await until(async () => /of loot dropped/.test(await txt(p, '#hdeb .dtiles'))) && /150m/.test(await txt(p, '#hdeb .dtiles')) && !/reading the loot/.test(await txt(p, '#hdeb')), await txt(p, '#hdeb .dtiles'));
  check('...and the award for the best drop', /Best drop/i.test(await txt(p, '#hawards')) && /Damage Control II/.test(await txt(p, '#hawards')));
  check('...and the open kill card, still open on the same kill, with its fit', await p.isVisible('#ksheet') && /Dropped/i.test(await txt(p, '#kcard')) && /Show the fit/.test(await txt(p, '#kcard')) && !/Reading what/.test(await txt(p, '#kcard')));
  check('the replay and the place on the page have not moved', await p.evaluate(() => S.P === 5 && D.K === window.K0) && Math.abs(await spot() - y0) < 3 && kills === 40, y0 + ' -> ' + await spot());
  check('every kill asked for once, eight at a time at most', S.asked.length === 40 && new Set(S.asked).size === 40 && S.most <= 8, S.asked.length + ', ' + S.most); check('no page errors', !errs(c.log).length, errs(c.log).join(' | ')); await c.ctx.close();

  console.log('One slow kill, one that fails once, one that EVE does not know');
  S.fail.set(105, [502, 1]); reset((id) => id === 100); c = await fresh(); p = c.page; await p.goto(base + '&look=hunt', { waitUntil: 'load' });
  check('a slow kill holds up nobody: all the others are read meanwhile', await until(() => new Set(S.asked).size === 40), new Set(S.asked).size + ' of 40'); S.hold = null;
  check('a kill that failed gets one more try, and nothing is missing', await until(async () => /of loot dropped/.test(await txt(p, '#hdeb .dtiles'))) && S.asked.filter((x) => x === 105).length === 2); await c.ctx.close();
  S.fail.set(106, [404, 9]); reset(null); c = await fresh(); p = c.page; await p.goto(base + '&look=hunt', { waitUntil: 'load' }); await until(() => p.isVisible('#hplates .plate'));
  check('a kill EVE does not know: not asked again, no loot total rather than a wrong one, the rest stays', await until(async () => !/reading the loot/.test(await txt(p, '#hdeb')), 15000) && !/of loot dropped/.test(await txt(p, '#hdeb')) && S.asked.filter((x) => x === 106).length === 1 && (await txt(p, '#hsA')) === '30'); await c.ctx.close(); S.fail.clear();
  S.fail = new Map(KILLS.map((k) => [k.id, [429, 9]])); reset(null); c = await fresh(); p = c.page; await p.goto(base + '&look=hunt', { waitUntil: 'load' }); await until(() => p.isVisible('#hplates .plate')); await until(async () => !/reading the loot/.test(await txt(p, '#hdeb')), 15000);
  check('EVE says it is too much: we stop asking', S.asked.length <= 16, S.asked.length + ' asked'); await c.ctx.close(); S.fail = new Map();

  S.fail = new Map(KILLS.map((k) => [k.id, [502, 9]])); reset(null); c = await fresh(); p = c.page; await p.goto(base + '&look=hunt', { waitUntil: 'load' }); await until(() => p.isVisible('#hplates .plate')); await until(async () => !/reading the loot/.test(await txt(p, '#hdeb')), 15000);
  check('EVE is broken: we stop after a few failures, and the report stays', S.asked.length <= 16 && (await txt(p, '#hsA')) === '30', S.asked.length + ' asked'); await c.ctx.close(); S.fail = new Map();

  console.log('Classic, on a phone, and a group moved meanwhile');
  reset(() => true); c = await fresh({ width: 390, height: 800 }); p = c.page; await p.goto(base + '&look=classic', { waitUntil: 'load' });
  check('classic is there too, and says the loot is being read', await until(() => p.isVisible('#hero'), 6000) && /Reading the loot/.test(await txt(p, '#tro')) && !/could not be read/.test(await txt(p, '#trophies')), (await txt(p, '#tro')).slice(-120));
  await p.evaluate((g) => moveGroup(g), FOE); await until(() => p.evaluate((g) => D.G.find((x) => x.id === g).side === 'C', FOE)); await p.evaluate(() => showSides([])); await until(() => p.evaluate((g) => D.G.find((x) => x.id === g).side === 'B', FOE));
  S.hold = null; check('a group moved while it was read: the loot still arrives', await until(async () => /150m/.test(await txt(p, '#tro'))) && /Damage Control II/.test(await txt(p, '#tro')) && await p.evaluate(() => !D.loot && D.dropsKnown), (await txt(p, '#tro')).slice(-160));
  check('no page errors', !errs(c.log).length, errs(c.log).join(' | ')); await c.ctx.close();
  reset(() => true); c = await fresh(); p = c.page; await p.goto(base + '&look=classic', { waitUntil: 'load' }); await until(() => p.isVisible('#hero'));
  await p.evaluate(() => { NAMES.delete(11); }); S.names = 0; S.holdNames = true; await p.evaluate((g) => { moveGroup(g); }, FOE); await until(() => S.names > 0); S.hold = null; await until(() => p.evaluate(() => !GOT.loot)); await sleep(200); S.holdNames = false;
  check('the loot lands while a moved group is still being added up: its prices are not lost', await until(() => p.evaluate((g) => D.G.find((x) => x.id === g).side === 'C' && !D.loot && D.calc && D.K[20].hull === 1500 && D.K[20].fi.length === 1, FOE)), JSON.stringify(await p.evaluate(() => [D.loot, D.calc, D.K[20].hull]))); await c.ctx.close();
  await browser.close(); srv.close(); process.exit(summary() ? 0 : 1);
})();
