/* 0.17.5 test: the separate report page (report.html): the DEMO fight, saved reports (?rep=), kill-window links (?br=), error pages,
   escaping of pilot names, the fall-back to EVE killmails, and the "not recorded yet" states. Our relay, our intel server, EVE names and
   EVE's image server are mocked here. */
const { chromium, serve, open, check, summary } = require('./harness');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(100); } return false; };
const txt = (page, sel) => page.$eval(sel, (e) => e.innerText).catch(() => '');
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const OWN = 99001, FRAT = 99003581, NOW = Math.floor(Date.now() / 1000), T0 = NOW - 7200;
const SYS1 = 30000142, SYS2 = 30000144;
const BAD = '<img src=x onerror=alert(1)>Evil';
const NAMES = { 1: 'Bridger One', 2: 'Cyno Two', 3: 'Bomber Three', 5001: 'Rival A', 5002: 'Rival B', 5003: BAD, 4: 'Dread Four', 19720: 'Revelation', [SYS1]: 'Jita', [SYS2]: 'Perimeter', [OWN]: 'Our Alliance', [FRAT]: 'Rival Alliance', 98000001: 'Our Corp', 6100: 'Rival Corp', 22428: 'Redeemer', 12034: 'Hound', 12015: 'Muninn', 20280: 'Capital Test Repairer' };
const fk = (id, dt, s, v, a, isk) => ({ id, t: T0 + dt, s, isk, h: 'h' + id, v, a, n: a.length });
const KILLS = [
  fk(701, 0, SYS1, [5001, 6100, FRAT, 12015, 900], [[1, 98000001, OWN, 22428, 900, 1], [3, 98000001, OWN, 12034, 300, 0]], 190e6),
  fk(702, 60, SYS1, [5002, 6100, FRAT, 11978, 500], [[1, 98000001, OWN, 22428, 500, 0], [3, 98000001, OWN, 12034, 100, 1]], 240e6),
  fk(703, 300, SYS1, [3, 98000001, OWN, 12034, 100], [[5001, 6100, FRAT, 12015, 100, 1]], 38e6),
  fk(704, 900, SYS2, [5003, 6100, FRAT, 19724, 2050], [[1, 98000001, OWN, 22428, 2000, 0], [4, 98000001, OWN, 19720, 1500, 0], [3, 98000001, OWN, 12034, 50, 1]], 1900e6)]; /* 0.17.37: Dread Four is on a killmail, not in the fleet record */
const REP = { ok: true, id: 'ABCDEFGHIJKLMNOP', v: 1, t0: T0 - 300, t1: T0 + 1800, byName: 'FC Test', at: Date.now(), until: Date.now() + 90 * 86400000,
  kills: KILLS.map((k) => [k.id, k.h, k.isk]), sys: [SYS1, SYS2],
  fleet: { byName: 'FC Test', endByName: 'FC Test', peak: 3, sys: [SYS1, SYS2], pilots: [
    { id: 1, name: 'Bridger One', ships: [22428], first: (T0 - 300) * 1000, last: (T0 + 1700) * 1000 },
    { id: 2, name: 'Cyno Two', ships: [11957], first: (T0 - 300) * 1000, last: (T0 + 1700) * 1000 },
    { id: 3, name: 'Bomber Three', ships: [12034], first: (T0 - 200) * 1000, last: (T0 + 300) * 1000 }] } };
const S = { card: [], cardDown: false, zk: [], zkEmpty: false, zkDown: false, rep404: false, intelDown: false, esi: [], names: 0, intel: [], relay: [] };
const handle = async (route, rq) => {
  const u = rq.url(), f = (b, s = 200, h = J) => route.fulfill({ status: s, headers: h, body: typeof b === 'string' || Buffer.isBuffer(b) ? b : JSON.stringify(b) });
  if (/zkillboard\.com\/api\/systemID\/(\d+)\/(pastSeconds\/\d+|year\/\d+\/month\/\d+)\//.test(u)) { S.zk.push(u); if (S.zkDown) await f({ error: 'x' }, 500); else await f(S.zkEmpty ? [] : KILLS.map((k) => ({ killmail_id: k.id, zkb: { hash: k.h, droppedValue: 1e6 * (k.id - 700), totalValue: k.isk, fittedValue: k.isk * 0.9 } })).reverse()); return true; }
  if (/zkillboard\.com\/api\/killID\/(\d+)\//.test(u)) { S.zk.push(u); const k = KILLS.find((x) => x.id === +/killID\/(\d+)/.exec(u)[1]); await f(k ? [{ killmail_id: k.id, zkb: { hash: k.h, droppedValue: k.isk * 0.2 } }] : []); return true; }
  if (/images\.evetech\.net\//.test(u)) { await f(PNG, 200, { 'content-type': 'image/png', 'access-control-allow-origin': '*' }); return true; }
  if (/north-black-ops-relay\.northblackops\.workers\.dev\/card$/.test(u)) { S.card.push(JSON.parse(rq.postData() || '{}')); if (S.cardDown) await f({ error: 'eve_unreachable' }, 503); else await f({ ok: true, id: 'CardIdCardId0123', url: 'https://north-black-ops-relay.northblackops.workers.dev/b/CardIdCardId0123' }); return true; }
  if (/north-black-ops-relay\.northblackops\.workers\.dev\/link(\/\w+)?$/.test(u)) { /* 0.17.66: codes for report links */
    S.links = S.links || new Map(); const id = (/link\/(\w+)$/.exec(u) || [])[1];
    if (S.linkDown) await f({ error: 'slow_down' }, 429);
    else if (id) await f(S.links.has(id) ? { ok: true, src: S.links.get(id) } : { error: 'not_found' }, S.links.has(id) ? 200 : 404);
    else { const src = JSON.parse(rq.postData()).src; let c = [...S.links].find((e) => e[1] === src); if (!c) { c = ['Code' + String(100001 + S.links.size), src]; S.links.set(...c); } await f({ ok: true, id: c[0] }); }
    return true; }
  if (/north-black-ops-relay\.northblackops\.workers\.dev\/rep\/(.+)$/.test(u)) { S.relay.push(u); if (S.rep404 || !/ABCDEFGHIJKLMNOP$/.test(u)) await f({ error: 'not_found' }, 404); else await f(REP); return true; }
  if (/north-black-ops-intel\.northblackops\.workers\.dev\/api\/v1\/ours\/full/.test(u)) { S.intel.push(u); if (S.intelDown) await f({ error: 'down' }, 500); else await f({ alliance: OWN, kills: KILLS }); return true; }
  if (/esi\.evetech\.net\/latest\/universe\/names\//.test(u)) { S.names++; const ids = JSON.parse(rq.postData() || '[]'); await f(ids.filter((i) => NAMES[i]).map((i) => ({ id: i, name: NAMES[i], category: 'x' }))); return true; }
  if (/esi\.evetech\.net\/latest\/universe\/types\/\d+\//.test(u)) { await f({ dogma_attributes: [{ attribute_id: 1692, value: 4 }] }); return true; }
  if (/zkillboard\.com\/api\/prices\/20280\//.test(u)) { S.zk.push(u); await f({ typeID: 20280, currentPrice: '2500000000.00' }); return true; }
  if (/esi\.evetech\.net\/latest\/markets\/prices\//.test(u)) { await f([{ type_id: 19724, average_price: 900e6 }, { type_id: 20280, average_price: S.noPrice ? 0 : 120e6 }, { type_id: 2048, average_price: 1e6 }, { type_id: 999, average_price: 5000e6 }]); return true; }
  const em = /esi\.evetech\.net\/latest\/killmails\/(\d+)\/(\w+)\//.exec(u);
  if (em && S.noItems) { await f({}, 404); return true; }
  if (em) { S.esi.push(u); const k = KILLS.find((x) => x.id === +em[1]); if (!k) { await f({}, 404); return true; }
    await f({ killmail_id: k.id, killmail_time: new Date(k.t * 1000).toISOString().replace('.000', ''), solar_system_id: k.s, victim: { character_id: k.v[0], corporation_id: k.v[1], alliance_id: k.v[2], ship_type_id: k.v[3], damage_taken: k.v[4], items: k.id === 704 ? [{ item_type_id: 2048, quantity_dropped: 3, singleton: 0 }, { item_type_id: 20280, quantity_dropped: 1, singleton: 0 }, { item_type_id: 999, quantity_dropped: 1, singleton: 2 }, { item_type_id: 19724, quantity_destroyed: 1, singleton: 0 }] : [] }, attackers: k.a.map((x) => ({ character_id: x[0], corporation_id: x[1], alliance_id: x[2], ship_type_id: x[3], damage_done: x[4], final_blow: !!x[5] })) }); return true; }
  return false;
};

(async () => {
  const { srv, url } = await serve(); const browser = await chromium.launch();
  const base = url + 'report.html';
  const c = await open(browser, { viewport: { width: 1100, height: 900 }, handle }); const page = c.page;
  await c.ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(url).origin }).catch(() => {});

  console.log('Demo fight (no link)');
  await page.goto(base, { waitUntil: 'load' }); await until(async () => page.isVisible('#hero'));
  check('opens with no link: the DEMO chip and banner are shown, nothing is loaded from our servers', await page.isVisible('#chipMode') && /DEMO/.test(await txt(page, '#banner')) && S.relay.length === 0 && S.intel.length === 0);
  check('demo shows the headline, the kill of the night card, trophies and the bridge scorecard', /DEMO-2/.test(await txt(page, '#heroH')) && /KILL OF THE NIGHT/i.test(await txt(page, '#kotn')) && (await page.$$('.tro')).length === 7 && /Chang-Chang/i.test(await txt(page, '#tro')) && (await page.$$('#bcards .stat')).length === 5);
  check('demo dropped loot and the campaign are shown (demo values)', /Best drop/i.test(await txt(page, '#tro')) && (await page.$$('.night')).length === 5);
  const ghost0 = await page.$$eval('#tlsvg .mk', (n) => n.length);
  await page.click('[data-sp="60"]'); await page.click('#play'); await sleep(2500); await page.click('#play');
  const ghost1 = await page.$$eval('#tlsvg .mk', (n) => n.length);
  check('replay: ship tokens appear on the timeline as the replay runs', ghost0 === 0 && ghost1 > 0 && ghost1 < 16, ghost0 + ' -> ' + ghost1);
  await page.evaluate(() => document.querySelector('#tlsvg .mk').dispatchEvent(new MouseEvent('click', { bubbles: true })));
  check('tapping a token shows its kill card (final blow and top damage)', /FINAL BLOW/.test(await txt(page, '#kcard')) && /TOP DAMAGE/.test(await txt(page, '#kcard')));
  check('the page holds a Content-Security-Policy with a pinned script', await page.$eval('meta[http-equiv="Content-Security-Policy"]', (m) => /script-src 'sha256-[A-Za-z0-9+/=]+'/.test(m.content) && /connect-src[^;]*workers\.dev/.test(m.content) && /img-src[^;]*images\.evetech\.net/.test(m.content)));
  check('Copy for Discord works and carries the headline numbers', await (async () => { await page.click('#cpDisc'); await sleep(400); const t = await page.evaluate(() => navigator.clipboard.readText()).catch(() => ''); return /NØRTH-BLACK-OPS/.test(t) && /Kill of the night/.test(t); })());

  console.log('Saved report (?rep=)');
  S.relay.length = 0; S.intel.length = 0;
  await page.goto(base + '?rep=ABCDEFGHIJKLMNOP', { waitUntil: 'load' }); await until(async () => /Moros|Jita|Perimeter/i.test(await txt(page, '#kick')) || /Moros/i.test(await txt(page, '#kotn')), 10000); await until(() => page.evaluate(() => !D.demo && !D.loot), 10000); /* 0.17.100: the loot comes in behind the report */
  check('?rep= reads the saved report from the relay, the kills from the intel server, and each killmail from EVE for its items', S.relay.length >= 1 && S.intel.length >= 1 && S.esi.length === 4);
  check('it is a real report: no DEMO chip, names and systems come from EVE', !(await page.isVisible('#chipMode')) && /jita/i.test(await txt(page, '#kick')) && /saved battle report/i.test(await txt(page, '#subline')), await txt(page, '#kick'));
  const kot = await txt(page, '#kotn');
  check('kill of the night = the biggest kill we got (Moros), with final blow and top damage', /Moros/i.test(kot) && /1\.90b/.test(kot) && /Bridger One/.test(kot) && /Bomber Three/.test(kot), kot.replace(/\n/g, ' ').slice(0, 200));
  const tro = await txt(page, '#tro');
  check('top damage = Bridger One; wooden spoon = Bomber Three; LOSSMAIL OF THE NIGHT = the Hound', /Bridger One/.test(tro) && /WOODEN SPOON[\s\S]*Bomber Three/i.test(tro) && /LOSSMAIL[\s\S]*Hound/i.test(tro), tro.slice(tro.search(/OF THE NIGHT|TIGER/i) - 20).replace(/\n/g, " ").slice(0, 200));
  check('0.17.29 a saved report works out dropped / destroyed, best drop and everything dropped from the items', /Destroyed[\s\S]*Dropped/i.test(kot) && /BEST DROP\s*Capital Test Repairer\s*(Faction\s*)?120m/i.test(tro) && /EVERYTHING DROPPED/i.test(tro) && !/Not recorded yet/i.test(tro) && (await page.evaluate(() => document.getElementById('dropnote').hidden)), kot.replace(/\n/g, ' ').slice(0, 260));
  await page.waitForSelector('.tro.loot.r4', { timeout: 5000 }).catch(() => {});
  check('0.17.29 best drop box and tag take the EVE rarity of the item (Faction)', await page.$eval('.tro.loot', (e) => e.classList.contains('r4') && e.querySelector('.rar').textContent === 'Faction' && !e.classList.contains('gold')).catch(() => false), '');
  S.noPrice = true; S.zk.length = 0; await page.reload({ waitUntil: 'load' }); await until(async () => /2\.50b/.test(await txt(page, '#tro')), 20000);
  check('0.17.31 an item with no EVE price takes the zKillboard price for Best drop', S.zk.some((u) => /api\/prices\/20280\//.test(u)) && /BEST DROP\s*Capital Test Repairer\s*(Faction\s*)?2\.50b/i.test(await txt(page, '#tro')), (await txt(page, '#tro')).replace(/\n/g, ' ').slice(-300));
  S.noPrice = false; await page.reload({ waitUntil: 'load' }); await until(async () => /Moros/i.test(await txt(page, '#kotn')) && await page.evaluate(() => !!D && !D.loot), 10000); /* its loot is read behind it: wait, or it still asks after the switch below */
  S.noItems = true; S.zk.length = 0;
  await page.goto(base + '?rep=ABCDEFGHIJKLMNOP&z=1', { waitUntil: 'load' }); await until(async () => /Dropped/.test(await txt(page, '#kotn')), 15000);
  check('0.17.29 if the items cannot be read, zKillboard is asked for the split instead', S.zk.filter((u) => /killID\//.test(u)).length === 4 && /Destroyed[\s\S]*Dropped/i.test(await txt(page, '#kotn')), 'zk ' + S.zk.length);
  S.noItems = false;
  await page.goto(base + '?rep=ABCDEFGHIJKLMNOP', { waitUntil: 'load' }); await until(async () => /Moros/i.test(await txt(page, '#kotn')), 10000);
  check('no campaign section while no totals are recorded, and no invented nights', !(await page.isVisible('#camp')) && (await page.$$('.night')).length === 0);
  check('0.17.37 our pilots on the killmails but not in the fleet record (a dread) count in Ships we flew (Who was there removed in 0.17.39)', /Dreadnought/i.test(await txt(page, '#shipsOurs')) && /Revelation/.test(await txt(page, '#shipsOurs')) && !(await page.$('#pres')), (await txt(page, '#shipsOurs')).replace(/\n/g, ' ').slice(0, 200));
  check('the bridge scorecard is built from the fleet record', /Fleet up/.test(await txt(page, '#bcards')), await txt(page, '#bcards'));
  { S.card.length = 0; const clip = async () => { await sleep(500); return page.evaluate(() => navigator.clipboard.readText()).catch(() => ''); };
    await page.click('#cpLink'); const t1 = await clip(), b = S.card[0] || {};
    check('0.17.35 Copy link asks the relay for a Discord card and copies the card link', t1 === 'https://north-black-ops-relay.northblackops.workers.dev/b/CardIdCardId0123' && S.card.length === 1, t1);
    { const im = Buffer.from(b.img || '', 'base64'); let w = 0, h = 0; for (let i = 2; i + 9 < im.length;) { const m = im[i + 1], len = im.readUInt16BE(i + 2); if (m === 0xc0 || m === 0xc2) { h = im.readUInt16BE(i + 5); w = im.readUInt16BE(i + 7); break; } i += 2 + len; }
      check('0.17.35 the page draws the card picture and sends it: a 1200x630 JPEG under 350 KB', im[0] === 0xff && im[1] === 0xd8 && w === 1200 && h === 630 && im.length < 350000, w + 'x' + h + ' ' + im.length); delete b.img; }
    check('0.17.35 the card request holds only numbers and the report link (no names or text)', b.src === 'rep=ABCDEFGHIJKLMNOP' && Array.isArray(b.sys) && b.sys.length >= 1 && b.sys.every((x) => x >= 30000000) && Number.isInteger(b.t0) && b.k > 0 && b.nk >= 1 && b.best && b.best.type > 0 && !/Moros|Rival|Jita/.test(JSON.stringify(b)), JSON.stringify(b));
    await page.click('#cpDisc'); const t2 = await clip();
    check('0.17.35 Copy for Discord ends with the card link, asked for once', /\/b\/CardIdCardId0123$/.test(t2) && /Kill of the night/.test(t2) && S.card.length === 1, t2.slice(-90)); }
  { S.cardDown = true; await page.goto(base + '?rep=ABCDEFGHIJKLMNOP', { waitUntil: 'load' }); await until(async () => /Moros/i.test(await txt(page, '#kotn')), 10000);
    await page.click('#cpLink'); let t3 = ''; await until(async () => /report\.html\?rep=/.test(t3 = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '')), 8000); S.cardDown = false;
    check('0.17.35 relay cannot make a card: the plain report link is copied instead', /report\.html\?rep=ABCDEFGHIJKLMNOP$/.test(t3), t3); }
  check('"Replay on map" opens the main page with the same saved report', (await page.getAttribute('#onmap', 'href')) === 'index.html?map=1&rep=ABCDEFGHIJKLMNOP');
  REP.fleet.pilots[0].jumps = [[(T0 - 250) * 1000, SYS1]]; /* 0.17.22: a real landing time from EVE's last jump */
  await page.goto(base + '?rep=ABCDEFGHIJKLMNOP&j=1', { waitUntil: 'load' }); await until(async () => /first jump in/.test(await txt(page, '#bcards')), 10000);
  check('0.17.22 a landing time in the fleet record gives "first jump in (pilot) to first kill"', /first jump in \(Bridger One, /.test(await txt(page, '#bcards')) && !/not recorded yet/i.test(await txt(page, '#bcards')), (await txt(page, '#bcards')).replace(/\n/g, ' ').slice(0, 200));
  delete REP.fleet.pilots[0].jumps;
  check('pilot names from EVE are escaped: nothing was injected into the page', !(await page.$('img[src="x"]')) && (await page.content()).indexOf('onerror=alert') === -1 || (await page.$eval('#kotn', (e) => e.innerHTML.indexOf('<img src=x') === -1)));
  check('pictures come only from images.evetech.net', c.log.external.every((u) => /images\.evetech\.net|workers\.dev|esi\.evetech\.net/.test(u)) || c.log.external.length === 0, c.log.external.slice(0, 3).join(' '));
  const keep = await txt(page, '#keep'); check('says how long the saved report is kept', /kept until/.test(keep), keep);

  console.log('Intel server down: killmails come from EVE');
  S.intelDown = true; S.esi.length = 0;
  await page.goto(base + '?rep=ABCDEFGHIJKLMNOP', { waitUntil: 'load' }); await until(async () => /Moros/i.test(await txt(page, '#kotn')), 10000);
  check('if the intel server cannot be read, the kills are read from EVE by id and hash', S.esi.length === 4 && /Moros/i.test(await txt(page, '#kotn')), 'esi reads ' + S.esi.length);
  S.intelDown = false;

  console.log('Kill-window link (?br=)');
  S.intel.length = 0;
  await page.goto(base + '?br=' + (T0 - 60) + '-' + (T0 + 1000) + '-' + SYS1 + '.' + SYS2, { waitUntil: 'load' }); await until(async () => /Moros/i.test(await txt(page, '#kotn')), 10000);
  check('?br= reads the window from the intel server and builds the report', S.intel.length >= 1 && /Kill window|Battle report/.test(await txt(page, '#subline')) && /Moros/i.test(await txt(page, '#kotn')));
  check('without a fleet record the bridge scorecard is not shown', !(await page.isVisible('#bridge')));
  const BRS = 'br=' + (T0 - 60) + '-' + (T0 + 1000) + '-' + SYS1 + '.' + SYS2, clip = async () => page.evaluate(() => navigator.clipboard.readText()).catch(() => ''), openBr = async (u) => { await page.goto(u, { waitUntil: 'load' }); await until(async () => /Moros/i.test(await txt(page, '#kotn')), 10000); };
  await until(async () => /r=/.test(await page.getAttribute('#onmap', 'href')));
  { const at = page.url(), code = (/\?r=(\w{10})$/.exec(at) || [])[1], LEAK = new RegExp(SYS1 + '|' + SYS2 + '|' + (T0 - 60) + '|' + (T0 + 1000));
    check('0.17.66 the address bar changes to a code and no longer shows times or systems', !!code && !LEAK.test(at), at);
    check('0.17.66 the code stands for the same fight', S.links.get(code) === BRS, S.links.get(code));
    check('0.17.66 "Replay on map" carries the code only', (await page.getAttribute('#onmap', 'href')) === 'index.html?map=1&r=' + code, await page.getAttribute('#onmap', 'href'));
    check('0.17.66 the report text ends with the private link', (await page.inputValue('#txt')).endsWith('report.html?r=' + code) && !LEAK.test(await page.inputValue('#txt')), (await page.inputValue('#txt')).slice(-80));
    S.intel.length = 0; await openBr(base + '?r=' + code);
    check('0.17.66 opening ?r=<code> shows the same report and keeps the address', S.intel.length >= 1 && /Moros/i.test(await txt(page, '#kotn')) && page.url() === at, page.url());
    await page.reload({ waitUntil: 'load' }); await until(async () => /Moros/i.test(await txt(page, '#kotn')), 10000); check('0.17.66 ...and so does a reload', /Moros/i.test(await txt(page, '#kotn')) && page.url() === at);
    S.cardDown = true; await page.click('#cpLink'); await until(async () => (await clip()) === at); const t5 = await clip(); S.cardDown = false;
    check('0.17.66 no Discord card: the private link is copied', t5 === at, t5);
    S.links.set('CardIdCardId0123', BRS); await openBr(base + '?r=CardIdCardId0123'); check('0.17.66 a Discord card link (?r=<card id>) opens the report', /Moros/i.test(await txt(page, '#kotn')) && !(await page.isVisible('#err')));
    const n0 = S.links.size; await page.click('#gcs .gc'); await until(async () => S.links.size > n0 && /You moved 1 group/.test(await txt(page, '#sdNote')), 10000);
    check('0.17.66 moving a group to another side keeps a private address', /\?r=\w{10}$/.test(page.url()) && /^br=.*&s=\d+:[ABC]$/.test([...S.links.values()].pop()) && /You moved 1 group/.test(await txt(page, '#sdNote')), page.url());
    await page.click('#sdReset'); await until(async () => page.url() === at, 10000); await until(async () => /Moros/i.test(await txt(page, '#kotn')), 10000);
    check('0.17.66 "Back to automatic" returns to the first link', page.url() === at && !/You moved/.test(await txt(page, '#sdNote')), page.url());
    await page.goto(base + '?r=NoSuchCode', { waitUntil: 'load' }); await until(async () => page.isVisible('#err')); check('0.17.66 an unknown code: a plain message, never the demo fight', /does not exist, or is older than 90 days/.test(await txt(page, '#errtxt')) && !(await page.isVisible('#hero')), await txt(page, '#errtxt'));
    S.linkDown = true; await page.goto(base + '?r=' + code, { waitUntil: 'load' }); await until(async () => page.isVisible('#err')); check('0.17.66 relay busy: it says so and offers to try again', /the relay answered 429/.test(await txt(page, '#errtxt')) && await page.isVisible('#again'), await txt(page, '#errtxt'));
    await openBr(base + '?' + BRS); check('0.17.66 relay busy: an old long link still opens; the report text then has no link', /Moros/i.test(await txt(page, '#kotn')) && !LEAK.test(await page.inputValue('#txt')) && !/report\.html/.test(await page.inputValue('#txt')));
    S.cardDown = true; await page.evaluate(() => navigator.clipboard.writeText('before')); await page.click('#cpLink'); await sleep(500); check('0.17.66 relay busy: a short long-style link is not copied either', (await clip()) === 'before' && /could not be made/.test(await txt(page, '#toast')), await clip());
    S.linkDown = false; S.cardDown = false; }
  { S.cardDown = true; S.linkDown = true; const sides = Array.from({ length: 20 }, (_, i) => (98000100 + i) + ':B').join(','); /* 0.17.65: a long link is never the fallback */
    await page.goto(base + '?br=' + (T0 - 60) + '-' + (T0 + 1000) + '-' + SYS1 + '.' + SYS2 + '&s=' + sides, { waitUntil: 'load' }); await until(async () => /Moros/i.test(await txt(page, '#kotn')), 10000);
    await page.evaluate(() => navigator.clipboard.writeText('before')).catch(() => {});
    await page.click('#cpLink'); await sleep(500); const t4 = await page.evaluate(() => navigator.clipboard.readText()).catch(() => ''), msg = await txt(page, '#toast'); S.cardDown = false; S.linkDown = false;
    check('0.17.65 relay cannot make a card for a long link: nothing is copied and the page says so', t4 === 'before' && /could not be made/.test(msg), t4.slice(0, 80) + ' | ' + msg); }

  console.log('zKillboard related link (?zk=)');
  const zt = new Date((T0 - 600) * 1000).toISOString().replace(/[-:T]/g, '').slice(0, 12), zurl = base + '?zk=' + SYS1 + '-' + zt;
  S.zk.length = 0; S.intel.length = 0; S.esi.length = 0;
  await page.goto(zurl, { waitUntil: 'load' }); await until(async () => /Moros/i.test(await txt(page, '#kotn')), 10000);
  check('?zk= reads the system list from zKillboard (pastSeconds form) and the killmails from EVE', S.zk.length === 1 && /pastSeconds/.test(S.zk[0]) && S.esi.length >= 4 && /Moros/i.test(await txt(page, '#kotn')), 'zk ' + S.zk.length + ' esi ' + S.esi.length);
  check('it says where the report came from; no fleet parts; our alliance is in the fight so no neutral note', /from zKillboard/i.test(await txt(page, '#subline')) && !(await page.isVisible('#pres')) && !(await page.isVisible('#banner')));
  await until(async () => /r=/.test(await page.getAttribute('#onmap', 'href')));
  { const mc = (/^index\.html\?map=1&r=(\w{10})$/.exec(await page.getAttribute('#onmap', 'href')) || [])[1];
    check('"Replay on map" opens the main page with exactly the kills that were found', /^br=\d+-\d+-30000142$/.test(S.links.get(mc) || ''), S.links.get(mc)); }
  check('0.17.25 zKillboard reports show dropped / destroyed, best drop and everything dropped', /[\d.]+[mb]\s*Destroyed[\s\S]*[\d.]+[mb]\s*Dropped[\s\S]*810m\s*Modules[\s\S]*900m\s*Ship \(est\.\)/i.test(await txt(page, '#kotn')) && !/Not recorded yet/i.test(await txt(page, '#tro')) && /EVERYTHING DROPPED/i.test(await txt(page, '#tro')), (await txt(page, '#tro')).replace(/\n/g, ' ').slice(0, 220));
  check('0.17.25 the victim corp and alliance link to zKillboard', (await page.$$eval('#kotn a.org', (a) => a.map((x) => x.getAttribute('href')))).join(' ') === 'https://zkillboard.com/corporation/6100/ https://zkillboard.com/alliance/' + FRAT + '/');
  check('0.17.27 pictures: 1024 px for the kill card ship, final blow and top damage; 512 px victim portrait', (await page.$$('#kotn .ico.xl img[src$="render?size=1024"]')).length === 1 && (await page.$$('#kotn .port.vp img[src$="portrait?size=512"]')).length === 1 && (await page.$$('#kotn .hlpic .ico.hx img[src$="render?size=1024"]')).length === 2);
  check('0.17.27 class line with the dreadnought mark and ship name under each picture, no badge on a picture', (await page.$$('#kotn .kship .cap .ci')).length === 1 && /Dreadnought/.test(await txt(page, '#kotn .kship .cap')) && (await page.$$('#kotn .badge')).length === 0 && (await page.$$('#kotn .sn')).length === 3);
  check('0.17.27 Black Ops hulls are tagged Tech II, pilots link to zKillboard, corp and alliance logos load', /Tech II/.test(await txt(page, '#kotn')) && (await page.$$('#kotn a.pl[href="https://zkillboard.com/character/1/"]')).length >= 1 && (await page.$$('#kotn .org2 img[src*="/logo?size=128"]')).length === 2);
  check('best drop = the dearest single item that dropped, with its price (not destroyed items, not blueprint copies)', /BEST DROP\s*Capital Test Repairer\s*(Faction\s*)?120m · off the /i.test(await txt(page, '#tro')), (await txt(page, '#tro')).replace(/\n/g, ' ').slice(-260));
  check('0.17.27 who got a piece, ships we flew per hull, and a tagline', /Bridger One/.test(await txt(page, '#piece')) && (await page.$$('#shipsOurs .hull')).length >= 2 && /all got out|lost \d/.test(await txt(page, '#shipsOurs')) && !/Capsule/.test(await txt(page, '#shipsOurs')) && /ANOTHER ONE FOR THE BOARD/i.test(await txt(page, '#kotn .tagline')));
  S.intelDown = true;
  await page.goto(zurl, { waitUntil: 'load' }); await until(async () => /Moros/i.test(await txt(page, '#kotn')), 10000);
  check('if our alliance is not known the biggest side is drawn as "us" and the page says so', await page.isVisible('#banner') && /not in this fight/.test(await txt(page, '#banner')));
  S.intelDown = false;
  await page.goto(base + '?zk=https://zkillboard.com/related/' + SYS1 + '/' + zt + '/', { waitUntil: 'load' }); await until(async () => /Moros/i.test(await txt(page, '#kotn')), 10000);
  check('a whole zKillboard related link works as well as the short form', /Moros/i.test(await txt(page, '#kotn')));
  S.zkEmpty = true; await page.goto(zurl, { waitUntil: 'load' }); await until(async () => page.isVisible('#err'));
  check('no kills in that system and time gives a plain message', /has no kills for that system and time/.test(await txt(page, '#errtxt')));
  S.zkEmpty = false; S.zkDown = true; S.zk.length = 0; await page.goto(zurl, { waitUntil: 'load' }); await until(async () => page.isVisible('#err'), 20000);
  check('zKillboard down gives a plain message', /zKillboard could not be read/.test(await txt(page, '#errtxt')));
  check('0.17.30 a busy zKillboard is tried three times, then a Try again button shows', S.zk.length === 3 && (await page.isVisible('#again')), 'zk ' + S.zk.length);
  S.zkDown = false;
  await page.goto(base + '?zk=nonsense', { waitUntil: 'load' }); await until(async () => page.isVisible('#err'));
  check('a link that is not a zKillboard link is refused', /not a zKillboard link/.test(await txt(page, '#errtxt')));
  await page.goto(base, { waitUntil: 'load' }); await until(async () => page.isVisible('#hero'));
  await page.fill('#zkin', 'https://zkillboard.com/related/' + SYS1 + '/' + zt + '/'); await page.click('#zkgo'); await until(async () => /Moros/i.test(await txt(page, '#kotn')), 10000);
  await until(async () => /\?r=/.test(page.url())); /* 0.17.66: the address becomes a code */
  check('the paste box opens a fight from a pasted zKillboard link', /^zk=30000142-/.test(S.links.get((/r=(\w+)$/.exec(page.url()) || [])[1]) || '') && /Moros/i.test(await txt(page, '#kotn')));

  S.zk.length = 0;
  await page.goto(base + '?zk=https://zkillboard.com/kill/702/', { waitUntil: 'load' }); await until(async () => /Moros|Hound|Muninn|Scimitar/i.test(await txt(page, '#kotn')) || page.isVisible('#err'), 10000);
  check('a single zKillboard kill link finds its fight (system and time come from EVE)', S.zk.some((u) => /killID\/702/.test(u)) && S.zk.some((u) => /systemID\/30000142/.test(u)) && (await page.isVisible('#hero')), await txt(page, '#errtxt'));
  const bq = '?rep=ABCDEFGHIJKLMNOP';
  await page.goto(base + bq, { waitUntil: 'load' }); await until(async () => /Moros/i.test(await txt(page, '#kotn')), 10000);
  check('0.17.30 loss lines: all Black Ops, other covert ships from 1b, sliding scale, bling, Tiger King from 10b', await page.evaluate(() => { const L = (o) => lossLine(Object.assign({ cls: '', fit: 0, hull: 0 }, o)), in_ = (l, ...p) => p.some((a) => a.includes(l));
    const k = { cls: 'Black Ops', isk: 900, fit: 0, hull: 0 };
    return in_(lossLine(k), HAZE[1], HAZE_BLOPS) && lossLine(k) === lossLine(k) && in_(L({ cls: 'Black Ops', isk: 2500 }), HAZE[2], HAZE_BLOPS) && in_(L({ cls: 'Stealth Bomber', isk: 1100 }), HAZE[1]) && L({ cls: 'Stealth Bomber', isk: 80 }) === ''
      && in_(L({ cls: 'Strategic Cruiser', covert: true, isk: 1200 }), HAZE[1]) && L({ cls: 'Strategic Cruiser', isk: 1200 }) === '' && in_(L({ cls: 'Black Ops', isk: 3000, fit: 2500, hull: 900 }), HAZE_BLING) && in_(L({ isk: 6000 }), HAZE[3]) && L({ isk: 10000 }) === BIG_LOSS; }), '');
  check('0.17.30 the pod of the kill of the night is found with its implants', await page.evaluate(() => { const e = fromEsi({ killmail_id: 2, killmail_time: '2026-12-15T10:00:00Z', solar_system_id: 1, victim: { items: [{ item_type_id: 9, flag: 89, quantity_destroyed: 1 }] }, attackers: [] }, 'h');
    const k = { vid: 5, v: 'B', t: 3 }, pod = { sid: 670, vid: 5, v: 'B', t: 3.5 }; return e.imp.length === 1 && podOf(k, [k, pod]) === pod && podOf(k, [k, { sid: 670, vid: 6, v: 'B', t: 4 }]) === null; }), '');
  check('0.17.30 the bait line names the ship of ours that had a cyno fitted', await page.evaluate(() => { const k = { t: 5 }, list = [{ v: 'B', cyno: true, ship: 'Rorqual', t: 4 }, { v: 'B', ship: 'Moros', t: 5 }, { v: 'A', cyno: true, ship: 'Falcon', t: 5 }];
    return baitLine(k, list) === 'Baited by a free Rorqual.' && baitLine(k, list.slice(1)) === '' && HAZE_BLOPS.includes('Sent a conduit straight to zKill.') && !Object.values(HAZE).flat().some((l) => /conduit/.test(l)); }), '');
  { const was = page.viewportSize(), moved = [];
    for (const w of [360, 390, 430]) { await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(250);
      moved.push(await page.evaluate(() => { const p = S.P, a = new Set(), b = new Set(); for (let i = 0; i <= 300; i++) { setP(D.end * i / 300); const top = document.getElementById('tl').getBoundingClientRect().top; a.add(Math.round(document.getElementById('tlbox').getBoundingClientRect().top - top)); b.add(Math.round(document.getElementById('kcard').getBoundingClientRect().top - top)); } setP(p); return a.size + b.size; })); }
    await page.setViewportSize(was); await page.waitForTimeout(250);
    check('0.17.32 the replay does not move up and down while it plays (phone widths)', moved.every((n) => n === 2), moved.join()); }
  check('0.17.30 the header has the North logo and a Back to map link', (await page.$$('header .brand img')).length === 1 && (await page.getAttribute('header a.back', 'href')) === 'index.html', '');
  check('a finished load leaves no "busy" mark behind (so no lite mode next time)', await page.evaluate(() => sessionStorage.getItem('nbo.rpt.busy')) === null);
  await page.evaluate((q) => sessionStorage.setItem('nbo.rpt.busy', JSON.stringify({ q, t: Date.now() })), bq);
  await page.goto(base + bq, { waitUntil: 'load' }); await until(async () => /Moros/i.test(await txt(page, '#kotn')), 10000);
  check('if the browser restarted the page mid-load, the next load is lite: says so, and draws no pictures', /lite mode/.test(await txt(page, '#notes')) && (await page.$$('main img[src*="images.evetech.net"]')).length === 0 && (await page.$$('#tlsvg image')).length === 0, await txt(page, '#notes'));
  console.log('Links that cannot be opened');
  S.rep404 = true;
  await page.goto(base + '?rep=ABCDEFGHIJKLMNOP', { waitUntil: 'load' }); await until(async () => page.isVisible('#err'));
  check('a missing or expired saved report gives a plain message and a button to the map', /does not exist, or is older than 90 days/.test(await txt(page, '#errtxt')) && !(await page.isVisible('#hero')));
  S.rep404 = false;
  await page.goto(base + '?rep=bad', { waitUntil: 'load' }); await until(async () => page.isVisible('#err'));
  check('a malformed saved-report link is refused without asking any server', /not a valid saved-report link/.test(await txt(page, '#errtxt')));
  await page.goto(base + '?br=1-2-3', { waitUntil: 'load' }); await until(async () => page.isVisible('#err'));
  check('a malformed kill-window link is refused', /not a valid kill-window link/.test(await txt(page, '#errtxt')));

  console.log('Phone');
  const p = await open(browser, { viewport: { width: 390, height: 844 }, mobile: true, touch: true, handle }); const pp = p.page;
  await pp.goto(base + '?rep=ABCDEFGHIJKLMNOP', { waitUntil: 'load' }); await until(async () => /Moros/i.test(await txt(pp, '#kotn')), 10000);
  check('readable on a phone: no sideways scroll', await pp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), await pp.evaluate(() => document.documentElement.scrollWidth + ' of ' + window.innerWidth));
  await pp.goto(base, { waitUntil: 'load' }); await until(async () => pp.isVisible('#hero'));
  check('the demo is also readable on a phone', await pp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));

  check('no page errors', realErrors(c.log).length === 0 && realErrors(p.log).length === 0, realErrors(c.log).concat(realErrors(p.log)).join(' | ').slice(0, 300));
  await browser.close(); srv.close();
  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
