/* 0.17.80 test: the report page built for the phone first. Order of the sections, neutral ISK labels, list or timeline, a kill opened while the replay runs, both sides' ships. */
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
const OURS = [22428, 22436, 22430, 29990, 11969, 12034], THEIRS = [12015, 11978, 19724, 24702, 22456, 11567, 670];
const KILLS = Array.from({ length: 56 }, (_, i) => { const mine = i % 4 === 1, s = i < 30 ? PZ : VL, dt = i * 45 + (i > 29 ? 600 : 0);
  return mine ? fk(800 + i, dt, s, [1 + i % 6, MYCORP, OWN, OURS[i % 6], 9000], [[5001, 6100, FRAT, 12015, 6000, 1], [5002, 6100, FRAT, 24702, 3000, 0]], (200 + i * 9) * 1e6)
    : fk(800 + i, dt, s, [5000 + i % 23, 6100, FRAT, THEIRS[i % 7], 9000], [1, 2, 3, 4, 5, 6].map((p, n) => [p, MYCORP, OWN, OURS[p - 1], 3000 - n * 400, n ? 0 : 1]), THEIRS[i % 7] === 19724 ? 2.1e9 : THEIRS[i % 7] === 670 ? 1e4 : (90 + i * 7) * 1e6); });
const last = KILLS[KILLS.length - 1].t;
const NAMES = { [OWN]: 'Our Alliance', [FRAT]: 'Rival Alliance', [THIRD]: 'Third Alliance', 1: 'Bridger One', 3: 'Bomber Three', 5001: 'Rival A', 5002: 'Rival B', 5003: 'Rival C', 7001: 'Victim X', 7002: 'Hunter Y', [PZ]: 'P-ZMZV', [VL]: 'V-LEKM', [JITA]: 'Jita', 98000001: 'Other Corp', [MYCORP]: 'Our Corp', 6100: 'Rival Corp', 7100: 'Third Corp', 22436: 'Widow', 22430: 'Sin', 29990: 'Loki', 11969: 'Arazu', 24702: 'Hurricane', 22456: 'Sabre', 11567: 'Avatar', 670: 'Capsule', 22428: 'Redeemer', 12034: 'Hound', 12015: 'Muninn', 11978: 'Scimitar', 19724: 'Moros' };
const S = { rows: [], full: [], zk: [], esi: [], intelDown: false, zkDown: false, fullHits: 0, rowsHits: 0 };
const handle = async (route, rq) => {
  const u = rq.url(), f = (b, s = 200) => route.fulfill({ status: s, headers: J, body: typeof b === 'string' ? b : JSON.stringify(b) });
  if (/north-black-ops-relay\.northblackops\.workers\.dev\/link(\/\w+)?$/.test(u)) { /* 0.17.66: codes for report links */
    const L = S.links = S.links || new Map(), id = (/link\/(\w+)$/.exec(u) || [])[1]; if (id) { await f(L.has(id) ? { ok: true, src: L.get(id) } : { error: 'not_found' }, L.has(id) ? 200 : 404); return true; }
    const src = JSON.parse(rq.postData()).src; let c = [...L].find((e) => e[1] === src); if (!c) { c = ['Code' + (100001 + L.size), src]; L.set(...c); } await f({ ok: true, id: c[0] }); return true; }
  if (/north-black-ops-intel\.northblackops\.workers\.dev\/api\/v1\/ours\/full/.test(u)) { S.fullHits++; if (S.intelDown) await f({ error: 'x' }, 500); else { const m = /from=(\d+)&to=(\d+)/.exec(u); await f({ alliance: OWN, kills: S.full.filter((k) => k.t >= +m[1] && k.t <= +m[2]) }); } return true; }
  if (/north-black-ops-intel\.northblackops\.workers\.dev\/api\/v1\/ours\?days=(\d+)/.test(u)) { S.rowsHits++; if (S.intelDown) await f({ error: 'x' }, 500); else await f({ alliance: OWN, kills: [] }); return true; }
  if (/zkillboard\.com\/api\/systemID\/(\d+)\/(pastSeconds\/\d+|year\/\d+\/month\/\d+)\//.test(u)) { S.zk.push(u); if (S.zkDown) { await f({ error: 'x' }, 500); return true; } const sid = +/systemID\/(\d+)/.exec(u)[1];
    await f(KILLS.filter((k) => k.s === sid).sort((a, b) => b.id - a.id).map((k) => ({ killmail_id: k.id, zkb: { hash: k.h, totalValue: k.isk, droppedValue: 0, fittedValue: 0 } }))); return true; }
  if (/zkillboard\.com\//.test(u)) { await f([]); return true; }
  if (/images\.evetech\.net\//.test(u)) { await route.fulfill({ status: 200, headers: { 'content-type': 'image/png', 'access-control-allow-origin': '*' }, body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64') }); return true; }
  if (/esi\.evetech\.net\/latest\/universe\/names\//.test(u)) { const ids = JSON.parse(rq.postData() || '[]'); await f(ids.filter((i) => NAMES[i]).map((i) => ({ id: i, name: NAMES[i], category: 'x' }))); return true; }
  if (/esi\.evetech\.net\/latest\/markets\/prices\//.test(u)) { await f([{ type_id: 20280, average_price: 4e6 }]); return true; }
  const em = /esi\.evetech\.net\/latest\/killmails\/(\d+)\/(\w+)\//.exec(u);
  if (em) { S.esi.push(u); const k = KILLS.find((x) => x.id === +em[1]); if (!k) { await f({}, 404); return true; }
    await f({ killmail_id: k.id, killmail_time: new Date(k.t * 1000).toISOString().replace('.000', ''), solar_system_id: k.s, victim: { character_id: k.v[0], corporation_id: k.v[1], alliance_id: k.v[2], ship_type_id: k.v[3], damage_taken: k.v[4], items: [{ item_type_id: 20280, flag: 11, quantity_dropped: 1, singleton: 0 }] }, attackers: k.a.map((x) => ({ character_id: x[0], corporation_id: x[1], alliance_id: x[2], ship_type_id: x[3], damage_done: x[4], final_blow: !!x[5] })) }); return true; }
  return false;
};
const hh = (s) => new Date(s * 1000).toISOString().slice(11, 16);
(async () => {
  const { srv, url } = await serve(), browser = await chromium.launch(); S.full = KILLS;
  const link = url + 'report.html?br=' + KILLS[0].t + '-' + last + '-' + PZ + '.' + VL, shot = process.env.SHOT;
  const c = await open(browser, { viewport: { width: 390, height: 844 }, mobile: true, touch: true, dpr: shot ? 1.5 : 1, handle }), p = c.page;
  await p.goto(link, { waitUntil: 'load' }); await until(() => p.isVisible('#sides'), 20000); await sleep(300);
  if (shot) await p.screenshot({ path: shot + '/phone.png', fullPage: true });
  console.log('Phone');
  const order = await p.evaluate(() => [...document.querySelectorAll('#hero,#sides,#trophies,#fight,#ships,#bridge,#camp,#share')].filter((e) => e.offsetHeight).map((e) => e.id).join());
  check('the two sides come straight after the result; no empty Bridge or Campaign section', order === 'hero,sides,trophies,fight,ships,share', order);
  check('...and the menu has the same sections', await p.evaluate(() => [...document.querySelectorAll('#mini a')].filter((a) => a.offsetWidth).map((a) => a.hash.slice(1)).join()) === order);
  const sd = await p.$$eval('#vs2 .sd', (e) => e.map((x) => x.innerText.replace(/\n+/g, ' ')));
  const sum = await p.evaluate(() => [N.iskL, N.iskK].map(iskS));
  check('each side shows the ISK that side lost, in neutral words', sd.length === 2 && sd[0].includes(sum[0]) && sd[1].includes(sum[1]) && sd.every((x) => /ISK lost/.test(x) && !/\b(we|they)\b/i.test(x)), sd.join(' / '));
  check('the list is the first view of the fight, the timeline is one tap away, the long story is off', await p.isVisible('#vt') && !(await p.isVisible('#tl')) && await p.isVisible('#vt [data-fv="line"]') && (await txt(p, '#stBox')) === '' && await p.isVisible('#stBrief'));
  for (const w of [360, 390, 430]) { await p.setViewportSize({ width: w, height: 844 }); await sleep(150); check('nothing is wider than the screen at ' + w, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), String(await p.evaluate(() => document.documentElement.scrollWidth))); }
  await p.setViewportSize({ width: 390, height: 844 });
  const small = await p.evaluate(() => [...document.querySelectorAll('main button, header a.chip, nav.mini a')].filter((b) => b.offsetWidth && b.getBoundingClientRect().height < 40).map((b) => b.id || b.textContent.slice(0, 20)));
  check('every button is big enough for a thumb (40 px or more)', small.length === 0, small.join());
  const top = await p.evaluate(() => Math.round(document.getElementById('fight').getBoundingClientRect().top + scrollY));
  check('the fight starts within three screens, give or take two lines: the jokes above it are drawn by lot, some are longer', top < 3 * 844 + 54, String(top));
  console.log('A kill while the replay runs');
  await p.click('#vSp'); await p.click('#vPlay'); await until(async () => (await p.$$('#vl .k2')).length >= 3, 15000);
  const at0 = await p.evaluate(() => V.T); await p.evaluate(() => document.querySelector('#vl .k2').scrollIntoView({ block: 'center' })); await sleep(700);
  const box = await (await p.$('#vl .k2')).boundingBox(), name = await p.$eval('#vl .k2 .t b', (e) => e.textContent), n0 = (await p.$$('#vl .k2')).length;
  await p.mouse.move(box.x + 40, box.y + 20); await p.mouse.down(); await until(async () => (await p.$$('#vl .k2')).length > n0, 15000); await p.mouse.up(); /* the list grows under the finger */
  check('list: the kill card opens while it plays', await p.isVisible('#ksheet') && (await txt(p, '#kcard')).toLowerCase().includes(name.toLowerCase()), name);
  check('...and the replay carries on', await p.evaluate(() => V.playing) && await until(() => p.evaluate((t) => V.T > t + 0.5, at0), 5000));
  if (shot) await p.screenshot({ path: shot + '/sheet.png' });
  await p.click('#ksX'); check('the card closes', !(await p.isVisible('#ksheet')));
  await p.click('#vt [data-fv="line"]');
  check('the timeline takes over the running replay at the same moment', await p.isVisible('#tl') && !(await p.isVisible('#vt')) && await p.evaluate(() => S.playing && !V.playing && S.P > 1));
  await p.click('[data-sp="60"]'); await p.evaluate(() => document.querySelector('#tlsvg').scrollIntoView({ block: 'center' })); await until(async () => (await p.$$('#tlsvg .mk')).length > 3); await sleep(500);
  const m = await p.evaluate(() => { const r = document.querySelectorAll('#tlsvg .mk')[2].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }), P0 = await p.evaluate(() => S.P);
  await p.mouse.move(m[0], m[1]); await p.mouse.down(); await sleep(250); await p.mouse.up();
  check('timeline: the kill card opens while it plays, and it does not jump back', await p.isVisible('#ksheet') && await p.evaluate((t) => S.P > t && S.playing, P0));
  if (shot) await p.screenshot({ path: shot + '/line.png' });
  await p.keyboard.press('Escape'); await p.reload({ waitUntil: 'load' }); await until(() => p.isVisible('#sides'), 20000);
  check('the choice is remembered on this device', await p.isVisible('#tl') && !(await p.isVisible('#vt')));
  await p.click('#tl [data-fv="list"]'); check('back to the list', await p.isVisible('#vt') && (await p.$$('#vl .k2')).length === 40);
  console.log('Ships');
  check('phone: our ships first', /Redeemer/.test(await txt(p, '#shipsOurs')) && !(await p.isVisible('#shipsTheirs')));
  await p.click('[data-sh="B"]'); const th = await txt(p, '#shipsTheirs');
  check('...and one tap shows theirs, without pods', !(await p.isVisible('#shipsOurs')) && /Moros/.test(th) && /Muninn/.test(th) && !/Capsule|Redeemer/.test(th), th.replace(/\n+/g, ' ').slice(0, 160));
  check('every ship lost is counted once on each side', await p.evaluate(() => { const lost = (id) => [...document.querySelectorAll(id + ' .role > div:first-child > div')].reduce((t, e) => t + (+(/lost (\d+)/.exec(e.textContent) || [0, 0])[1]), 0), real = (v) => D.K.filter((k) => k.v === v && k.sid !== 670).length; return lost('#shipsOurs') === real('A') && lost('#shipsTheirs') === real('B'); }));
  const odd = await p.evaluate(() => { const keep = [D.K, D.P]; const k = (vid, sid, ship, t) => ({ i: 0, id: t, t, s: 0, v: 'A', vid, sid, ship, cls: sid === 670 ? 'Capsule' : 'X', isk: 1, vn: 'n', at: [] });
    D.K = [k(1, 670, 'Capsule', 1), k(1, 29990, 'Loki', 2), k(0, 35832, 'Astrahus', 3), k(0, 35832, 'Astrahus', 4), k(2, 33328, 'Capsule - Genolution', 5)]; D.P = [{ id: 1, sid: 670, ship: 'Capsule', cls: 'Capsule', d: 1 }, { id: 2, sid: 33328, ship: 'Capsule - Genolution', cls: 'Capsule', d: 5 }];
    renderShips(); const t = document.getElementById('shipsOurs').innerText.replace(/\n+/g, ' '), n = ships(D.K); [D.K, D.P] = keep; renderShips(); return [t, n]; });
  check('odd losses: a ship after a pod, two structures, the golden pod', /1× Loki/.test(odd[0]) && /2× Astrahus/.test(odd[0]) && !/Capsule/.test(odd[0]) && odd[1] === '3 ships + 2 pods', odd.join(' // '));
  if (shot) await p.locator('#ships').screenshot({ path: shot + '/ships.png' });
  check('no page errors', realErrors(c.log).length === 0, realErrors(c.log).join(' | '));
  await p.goto(url + 'report.html?zk=nonsense', { waitUntil: 'load' }); await until(() => p.isVisible('#err'));
  check('a report that cannot open has no menu to nowhere', !(await p.isVisible('nav.mini'))); await c.ctx.close();
  console.log('PC');
  const d = await open(browser, { viewport: { width: 1280, height: 900 }, handle }), q = d.page;
  await q.goto(link, { waitUntil: 'load' }); await until(() => q.isVisible('#sides'), 20000);
  check('both sides\' ships are next to each other, no switch needed', await q.isVisible('#shipsOurs') && await q.isVisible('#shipsTheirs') && !(await q.isVisible('#shSeg')));
  await q.click('#vl .k2'); check('the kill card opens in the corner and the list stays in view', await q.evaluate(() => { const r = document.getElementById('ksheet').getBoundingClientRect(); return r.width < 500 && r.right <= innerWidth && r.bottom <= innerHeight; }));
  if (shot) { await q.screenshot({ path: shot + '/pc_sheet.png' }); await q.click('#ksX'); await q.screenshot({ path: shot + '/pc.png', fullPage: true }); }
  check('no page errors', realErrors(d.log).length === 0, realErrors(d.log).join(' | '));
  await browser.close(); srv.close(); process.exit(summary() ? 0 : 1);
})();
