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

const U = require('../data/universe.json'), idx = new Map(U.systems.map((x, i) => [x[0], i])), adj = U.systems.map(() => []); for (const [a, b] of U.gates) { adj[a].push(b); adj[b].push(a); }
/* a made-up roam: P-ZMZV, 2 jumps on, 3 more, then back next door to V-LEKM */
const walk = [idx.get(PZ)]; let cur = idx.get(PZ); const used = new Set([cur]); for (let n = 0; n < 7; n++) { const nx = adj[cur].find((v) => !used.has(v)); if (nx === undefined) break; used.add(nx); walk.push(nx); cur = nx; }
const stops = [walk[0], walk[2], walk[3], walk[6] !== undefined ? walk[6] : walk[walk.length - 1]];
let kid = 9100; const R = [];
stops.forEach((si, n) => { for (let j = 0; j < [3, 2, 4, 5][n]; j++) R.push(fk(kid++, 600 * n * 2 + j * 70, U.systems[si][0], j === 1 && n === 2 ? [1, MYCORP, OWN, 22428, 900] : [5001 + j, 6100, FRAT, [12015, 11978, 19724, 12034][j % 4], 900], j === 1 && n === 2 ? [[5001, 6100, FRAT, 12015, 900, 1]] : [[1, MYCORP, OWN, 22428, 900, 1], [3, 98000001, OWN, 12034, 300, 0]], (j + 1) * 80e6 + n * 150e6)); });
(async () => {
  const { srv, url } = await serve(); const browser = await chromium.launch();
  const c = await open(browser, { viewport: { width: 420, height: 900 }, mobile: true, touch: true, handle: handle2 }); const page = c.page;
  S.full = [...ALLK, ...R]; S.rows = rows(S.full); for (const k of R) NAMES[k.v[0]] = NAMES[k.v[0]] || 'Pilot ' + k.v[0];
  const iso = (t) => new Date(t * 1000).toISOString(), out = process.env.SHOT || '/tmp/roamshots';
  require('fs').mkdirSync(out, { recursive: true });
  await page.goto(url + 'build.html', { waitUntil: 'load' }); await page.evaluate(() => localStorage.setItem('nbo.auth', JSON.stringify({ id: 1, name: 'Bridger One', rt: 'x', cid: 'x' })));
  await page.reload({ waitUntil: 'load' }); await until(async () => (await page.$$('.fight')).length > 0);
  await page.screenshot({ path: out + '/1-step1.png' });
  await page.click('#fmGo'); await until(async () => await page.isVisible('#s3'));
  await page.fill('#fmD', iso(T0 - 300).slice(0, 10)); await page.fill('#fmA', iso(T0 - 300).slice(11, 16)); await page.fill('#fmB', iso(T0 + 3600).slice(11, 16));
  await page.fill('#fmNames', 'Bomber Three'); await page.click('#fmAdd'); await until(async () => /killed/.test(await txt(page, '#fmFound')), 6000); await sleep(300);
  await page.screenshot({ path: out + '/2-followme.png', fullPage: true });
  await page.goto(url + await page.getAttribute('#fmBuild', 'href'), { waitUntil: 'load' }); await until(async () => (await page.$$('#rmMap svg')).length > 0, 20000); await sleep(1200);
  await (await page.$('#roam')).screenshot({ path: out + '/3-roam-map.png' });
  await (await page.$('#vt')).screenshot({ path: out + '/4-timeline.png' });
  console.log(await txt(page, '#rmSub'), '|', await txt(page, '#notes'));
  await browser.close(); srv.close(); process.exit(0);
})();
