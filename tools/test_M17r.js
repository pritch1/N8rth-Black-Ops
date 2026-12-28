/* 0.17.78 test: the report page when a server is silent or fails. zKillboard here takes the question and never answers. */
const { chromium, serve, open, check, summary, LOGO_MOCK } = require('./harness');
const fs = require('fs'), path = require('path');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn().catch(() => false)) return true; await sleep(100); } return false; };
const realErrors = (log) => log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
const T1 = 1797000000, T0 = T1 - 12 * 3600, SYS = 30000142;
const kill = (id, t) => ({ id, t, s: SYS, isk: 5e8, h: 'a'.repeat(39) + (id % 10), v: [90000100 + id % 100, 98335809, 99010468, 22430, 1000], a: [[90000200, 98000002, 99000002, 11993, 900, 1], [90000201, 98000002, 99000002, 11993, 100, 0]] });
const ALL = [kill(1001, T0 - 20), kill(1002, T0 + 30), kill(1003, T1 - 600), kill(1004, T1 + 20)];
const R = { silent: true, zk: 0, win: [], winFail: false, partFail: false, names: 0, namesFail: 0, ev: 0, evSilent: false };
const handle = async (route, rq) => {
  const u = rq.url(), f = (b, s = 200) => route.fulfill({ status: s, headers: J, body: JSON.stringify(b) }).catch(() => {});
  if (/zkillboard\.com\/api/.test(u)) { R.zk++; if (R.silent) return true; if (R.zkList && /systemID/.test(u)) { await f([3001, 3002, 4404].map((id) => ({ killmail_id: id, zkb: { hash: 'd', totalValue: 5e8, droppedValue: 1e6, fittedValue: 1e6 } }))); return true; } await f([{ killmail_id: 1, zkb: { droppedValue: 1e6, fittedValue: 2e6 } }]); return true; } /* true without an answer = silence */
  if (/ours\/full/.test(u)) {
    const q = new URL(u).searchParams, a = +q.get('from'), b = +q.get('to'); R.win.push([a, b]);
    if (R.winFail) { await f({ error: 'internal_error' }, 500); return true; }
    if (R.partFail && b - a < 3600) { await f({ error: 'busy' }, 429); return true; }
    if (b - a > 12 * 3600) { await f({ error: 'bad_window' }, 400); return true; } /* the real server's rule */
    await f({ from: a, to: b, alliance: 99010468, kills: ALL.filter((k) => k.t >= a && k.t <= b) }); return true;
  }
  if (/go\.northblackops\.com[^/]*\/link/.test(u)) { await f({ id: 'abcdefghij' }); return true; }
  if (/\/killmails\//.test(u)) { R.ev++; if (R.evSilent) return true; if (R.evSlow && /\/30(05|06|07)\//.test(u)) await sleep(23000); if (/\/30\d\d\//.test(u)) { const id = +/killmails\/(\d+)/.exec(u)[1]; await f({ killmail_id: id, killmail_time: new Date(T0 * 1000).toISOString(), solar_system_id: SYS, victim: {}, attackers: [] }); return true; } }
  if (/\/killmails\/2002\//.test(u)) { await f({ killmail_id: 2002, killmail_time: new Date(T0 * 1000).toISOString(), solar_system_id: SYS, victim: {}, attackers: [] }); return true; }
  if (/\/killmails\//.test(u)) { await f({ error: 'x' }, 502); return true; }
  if (/markets\/prices/.test(u)) { await f([]); return true; }
  if (/universe\/names/.test(u)) { R.names++; if (R.namesFail > 0 && R.namesFail--) await f({ error: 'x' }, 502); else await f(JSON.parse(rq.postData()).map((id) => ({ id, name: 'N' + id, category: 'character' }))); return true; }
  if (/images\.evetech\.net/.test(u)) { await route.fulfill({ status: 200, headers: { 'content-type': 'image/png' }, body: fs.readFileSync(path.join(__dirname, 'mock_logo.png')) }); return true; }
  return false;
};
(async () => {
  const { srv, url } = await serve(), browser = await chromium.launch(), LINK = url + 'report.html?br=' + T0 + '-' + T1 + '-' + SYS;
  const c = await open(browser, { mocks: [LOGO_MOCK], handle }), p = c.page, shown = () => p.evaluate(() => !!D && !D.demo && document.getElementById('banner').hidden);
  console.log('zKillboard never answers');
  const t = Date.now(); await p.goto(LINK, { waitUntil: 'load' });
  check('0.17.100 the report is there without that answer, and says that the loot is still being read', await until(shown, 6000) && await p.evaluate(() => D.loot) && Date.now() - t < 8000, Math.round((Date.now() - t) / 1000) + ' s');
  check('it stops waiting for the loot after the time limit', await until(() => p.evaluate(() => !D.loot), 32000) && Date.now() - t > 15000, Math.round((Date.now() - t) / 1000) + ' s');
  check('...and zKillboard was asked once, not once per kill', R.zk === 1, String(R.zk));
  check('a full 12-hour window keeps the kills in its first and last minute', (await p.evaluate(() => D.K.map((k) => k.id).sort().join())) === '1001,1002,1003,1004' && R.win.every(([a, b]) => b - a <= 43200), JSON.stringify(R.win));
  console.log('An error, then Try again');
  R.silent = false; R.winFail = true; await p.goto(LINK + '&x=1', { waitUntil: 'load' }); await until(async () => /could not be read/.test(await p.textContent('#errtxt'))); check('the error is shown', await p.isVisible('#err'));
  R.winFail = false; await p.reload({ waitUntil: 'load' }); check('the next try is the full report, not lite mode', await until(shown, 20000) && !(await p.evaluate(() => LITE)) && !/lite mode/.test(await p.evaluate(() => document.body.innerText)));
  console.log('EVE fails');
  R.namesFail = 99; R.names = 0; await p.goto(LINK + '&x=2', { waitUntil: 'load' }); await until(shown, 20000);
  check('names: a failing EVE gets one more try, not ever smaller lists', await shown() && R.names === 2, String(R.names));
  R.namesFail = 1; R.names = 0; await p.goto(LINK + '&x=3', { waitUntil: 'load' }); await until(shown, 20000);
  check('...and after one passing error the names are there', await shown() && /^N9/.test(await p.evaluate(() => D.K[0].at[0].name || D.K[0].at[0].n)), await p.evaluate(() => JSON.stringify(D.K[0].at[0]).slice(0, 120)));
  await until(() => p.evaluate(() => !D.loot), 30000); /* the report's own reads are done */ R.evSilent = true; const e0 = R.ev, t2 = Date.now(), none = await p.evaluate(async () => (await esiKills(Array.from({ length: 40 }, (_, i) => [3000 + i, 'c']))).length);
  check('EVE silent on killmails: it stops asking after the first five, 40 kills cost one time limit', none === 0 && R.ev - e0 === 5 && Date.now() - t2 < 30000, (R.ev - e0) + ' asked, ' + Math.round((Date.now() - t2) / 1000) + ' s'); R.evSilent = false;
  R.evSlow = true; const slow = await p.evaluate(async () => { evLate = 0; evMiss.clear(); const l = await esiKills(Array.from({ length: 40 }, (_, i) => [3000 + i, 'c'])); return [l.length, evMiss.size]; }); R.evSlow = false;
  check('three slow kills in one group do not stop the others, and they are counted as missing', slow.join() === '37,3', slow.join());
  const Z = 'report.html?zk=' + SYS + '-' + new Date((T0 - 600) * 1000).toISOString().replace(/[-:T]/g, '').slice(0, 12); R.zkList = true; await p.goto(url + Z, { waitUntil: 'load' }); await until(() => p.isVisible('#notes'), 40000);
  check('a zKillboard report with a kill EVE does not give says so', /EVE could not give 1 kill just now, so this report may be incomplete/.test(await p.textContent('#notes')) && await p.isVisible('#notes'), await p.evaluate(() => [document.getElementById('notes').textContent, document.getElementById('banner').hidden].join())); R.zkList = false;
  console.log('A slow phone, a busy server');
  R.partFail = true; await p.goto(LINK + '&x=4', { waitUntil: 'load' }); check('the first minutes cannot be read: the rest of the window still opens', await until(shown, 20000) && (await p.evaluate(() => D.K.length)) === 2); R.partFail = false;
  await c.ctx.addInitScript((kills) => { const f0 = window.fetch; window.fetch = (u, o) => { /* a slow line: the answer arrives in eight pieces, one every 3.2 seconds */
    if (!/ours\/full/.test(String(u))) return f0(u, o);
    const b = new TextEncoder().encode(JSON.stringify({ alliance: 99010468, kills })), n = Math.ceil(b.length / 8); let i = 0;
    return Promise.resolve(new Response(new ReadableStream({ start(x) { const no = () => { i = 1e9; try { x.error(new DOMException('aborted', 'AbortError')); } catch (_) { /* closed */ } }; if (o && o.signal) o.signal.addEventListener('abort', no);
      const go = () => { if (i > 1e8) return; if (i >= b.length) return x.close(); x.enqueue(b.slice(i, i += n)); setTimeout(go, 3200); }; go(); } }), { status: 200 })); }; }, ALL.slice(2));
  const t3 = Date.now(), short = T0 + 3600; await p.goto(url + 'report.html?br=' + short + '-' + T1 + '-' + SYS, { waitUntil: 'load' });
  check('kills that keep arriving for longer than the limit are not cut off', await until(shown, 45000) && Date.now() - t3 > 21000, Math.round((Date.now() - t3) / 1000) + ' s');
  check('a kill EVE cannot give is judged by the next one', (await p.evaluate(async () => { const e = await timeFinder([[2001, 'b'], [2002, 'b'], [2003, 'b']])(0); return e && e.id; })) === 2002);
  check('the lines of a list of seven are all used', (await p.evaluate(() => new Set(Array.from({ length: 200 }, (_, i) => bant(ROAST_SPOON, 'seed' + i))).size)) === 7);
  check('no page errors', realErrors(c.log).length === 0, realErrors(c.log).join(' | ').slice(0, 300));
  await browser.close(); srv.close(); process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
