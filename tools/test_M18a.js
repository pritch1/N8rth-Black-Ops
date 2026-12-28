/* 0.17.99, from the review of 0.17.98: a server in trouble is not flooded; camp signs when the relay is down; the right heading after a change of plan mode;
   a logged-out page asks our server nothing; one alert per camp, and once more when it comes to lie on the route. */
const fs = require('fs'), path = require('path');
const { chromium, serve, open, check, summary, LOGO_MOCK, PRICES_MOCK } = require('./harness');
const { e2e, sleep, until, ROOT, CFG } = require('./e2e');
const UNI = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'universe.json'), 'utf8')), S = (n) => UNI.systems.find((s) => s[1] === n)[0], nameOf = (i) => UNI.systems[i][1];
const OWN = 1086224349, P = { [OWN]: 'Owner', 302: 'Fern Pilot' }, LOC = { [OWN]: S('1DQ1-A'), 302: S('1DQ1-A') };
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json', 'access-control-allow-headers': '*' };
const F = { hang: false, down: false, camps: [], act: [], n: {} };
const errs = (l) => l.errors.filter((x) => !/Failed to load resource|50[03]|404/.test(x));
const camp = (n) => ({ systemId: S(n), killmails: 5, attackers: 6, repeatedAttackers: 3 });

(async () => {
  const { srv, url } = await serve(), browser = await chromium.launch();
  const client = async (u, route, rq) => {
    const f = async (d, s = 200) => { await route.fulfill({ status: s, headers: J, body: JSON.stringify(d) }); return true; };
    const m = /intel\.northblackops\.com[^/]*(\/[^?]*)/.exec(u);
    if (m) {
      if (rq.method() === 'OPTIONS') return f({}, 204);
      const k = m[1].split('/').pop(); F.n[k] = (F.n[k] || 0) + 1;
      if (F.down) return f({ error: 'x' }, 503);
      if (k === 'intelligence') return f({ generatedAt: Date.now(), camps: F.camps, fights: [], gangs: [] });
      if (k === 'summary') return f({ ok: true, killmails: [] });
      return f({}, 404);
    }
    if (/r2z2/.test(u)) return /sequence/.test(u) ? f({ sequence: 1000 }) : f({}, 404);
    if (/system_kills/.test(u)) return f(F.act);
    if (/system_jumps|sovereignty/.test(u)) return f([]);
    return false;
  };
  const { pilot } = await e2e({ P, LOC, OWN, browser, url, client });
  const ev = (c, f, a) => c.page.evaluate(f, a), log = [];
  const feed = (c) => ev(c, () => __nbo.intel.feedTick()), tick = (c) => ev(c, () => __nbo.intel.tick()), alerts = (c, n) => ev(c, (x) => __nbo.intel.IN.alerts.filter((a) => a.text.includes(x)).map((a) => a.text), n);
  const tool = (c, id) => ev(c, (x) => { if (document.getElementById('win-' + x).hidden) document.querySelector('.tool[data-tool="' + x + '"] .tb').click(); }, id);

  console.log('A server in trouble');
  let c = await pilot(302); await until(() => ev(c, () => !!__nbo.intel.IN.feed.at));
  F.down = true; await tool(c, 'system'); await tool(c, 'kills'); await sleep(300);
  await ev(c, () => { __nbo.kills.KB.at = __nbo.kills.KB.tried = Date.now() - 70000; }); F.n = {};
  await ev(c, () => document.dispatchEvent(new Event('visibilitychange'))); await sleep(2500);
  check('System and Kills open, every answer an error: asked once, not in a loop', F.n.summary === 1, JSON.stringify(F.n));
  F.down = false; await ev(c, () => { __nbo.kills.KB.tried = Date.now() - 61000; document.dispatchEvent(new Event('visibilitychange')); });
  check('...a minute later it asks again, and gets its answer', await until(() => ev(c, () => __nbo.kills.KB.err === '' && Date.now() - __nbo.kills.KB.at < 5000)));
  log.push(...errs(c.log));

  console.log('Alerts: once per camp, once more on the route');
  await ev(c, () => { for (const id of ['system', 'kills']) if (!document.getElementById('win-' + id).hidden) document.querySelector('.tool[data-tool="' + id + '"] .tb').click(); });
  const near = await ev(c, () => __nbo.RG.list.slice(0, 40)), A = nameOf(near[3]);
  F.camps = [camp(A)]; await feed(c);
  check('a camp in range is told once', (await alerts(c, A)).length === 1 && /in range/.test((await alerts(c, A))[0]), JSON.stringify(await alerts(c, A)));
  await ev(c, ([id]) => { __nbo.shell.ACT.kills.set(id, { ship_kills: 4, pod_kills: 2 }); __nbo.shell.ACT.at = Date.now(); __nbo.intel.changed(); }, [S(A)]).catch((e) => check('(the hourly numbers can be set)', false, String(e)));
  const src = await ev(c, (n) => __nbo.intel.flags().filter((x) => x[0] === n), A);
  check('the same camp from EVE\'s hourly numbers is not told a second time', /ESI hourly/.test(JSON.stringify(src)) && (await alerts(c, A)).length === 1, JSON.stringify(src) + JSON.stringify(await alerts(c, A)));
  await ev(c, () => document.querySelector('#subtabs [data-sub="route"]').click());
  await ev(c, (i) => __nbo.target.set(i), near[3]);
  let l = await alerts(c, A); check('...but it is told again at once when it becomes the target', l.length === 2 && /on your route/.test(l[0]), JSON.stringify(l));
  await ev(c, () => __nbo.intel.changed()); await ev(c, () => __nbo.target.clear()); await ev(c, (i) => __nbo.target.set(i), near[3]);
  check('...and then not again', (await alerts(c, A)).length === 2);

  console.log('Which route is folded away');
  F.camps = []; await feed(c); await ev(c, () => { __nbo.shell.ACT.kills.clear(); __nbo.intel.changed(); });
  const head = () => ev(c, () => { const f = document.querySelector('#tgtOut .tgfold'), sh = __nbo.plan.shown(); return { fold: !!f, sh }; });
  let seen = [];
  await ev(c, () => __nbo.plan.set('balanced', 6)); await ev(c, (i) => __nbo.target.set(i), UNI.systems.findIndex((x) => x[1] === 'Jita')); seen.push(await head());
  for (const mode of ['harbour', 'balanced', 'fastest', 'balanced']) { await ev(c, (m) => __nbo.plan.set(m), mode); await sleep(100); seen.push(await head()); }
  check('the shortest route is folded away only while the safe route is on the map, in every plan mode', seen.every((x) => x.fold === x.sh) && seen.some((x) => x.sh) && seen.some((x) => !x.sh), JSON.stringify(seen));
  await c.ctx.close();

  console.log('The relay is down at login');
  F.camps = [camp(A)];
  const c2 = await open(browser, { mocks: [LOGO_MOCK, PRICES_MOCK], home: true, handle: async (route, rq) => {
    const u = rq.url(), f = async (d, s = 200) => { await route.fulfill({ status: s, headers: J, body: JSON.stringify(d) }); return true; };
    if (/go\.northblackops\.com/.test(u)) { if (rq.method() === 'OPTIONS') return f({}, 204); if (F.hang) await sleep(20000); return f({ error: 'x' }, 503).catch(() => true); }
    if (await client(u, route, rq)) return true;
    if (/oauth\/token/.test(u)) return f({ access_token: 'h.' + Buffer.from(JSON.stringify({ sub: 'CHARACTER:EVE:302', name: 'Fern Pilot', exp: Math.floor(Date.now() / 1000) + 1199, iss: 'https://login.eveonline.com', aud: [CFG.clientId, 'EVE Online'], azp: CFG.clientId, scp: [] })).toString('base64url') + '.s', refresh_token: 'rt', expires_in: 1199 });
    if (/location/.test(u)) return f({ solar_system_id: LOC[302] });
    if (/(?:go|intel)\.northblackops\.com/.test(u)) return f({}, 404);
    return false;
  } });
  const login = (cid) => { if (sessionStorage.getItem('x')) return; sessionStorage.setItem('x', '1'); localStorage.setItem('nbo.landed', '1'); localStorage.setItem('nbo.auth', JSON.stringify({ rt: 'rt', id: 302, name: 'Fern Pilot', cid })); };
  await c2.ctx.addInitScript(login, CFG.clientId);
  await c2.page.goto(url + '?land=1', { waitUntil: 'load' }); await c2.page.waitForFunction(() => window.__nbo);
  check('the map opens, and the camp is on it although the relay does not answer', await until(() => ev(c2, (n) => document.getElementById('land').hidden && __nbo.intel.flags().some((x) => x[0] === n), A), 15000), JSON.stringify(await ev(c2, () => [document.getElementById('land').hidden, __nbo.intel.IN.started])));

  F.hang = true; await ev(c2, () => localStorage.setItem('nbo.member', '302')); await c2.page.reload({ waitUntil: 'load' }); await c2.page.waitForFunction(() => window.__nbo);
  check('a known pilot, and a relay that never answers: the camp is there within seconds', await until(() => ev(c2, (n) => __nbo.intel.flags().some((x) => x[0] === n), A), 9000)); F.hang = false;

  console.log('Logged out');
  await ev(c2, () => { __nbo.intel.start(); const o = JSON.parse(localStorage.getItem('nbo.ops') || '{}'); o.watch = [{ kind: 'char', id: 5, name: 'x' }]; o.watchOn = true; localStorage.setItem('nbo.ops', JSON.stringify(o)); });
  await c2.page.reload({ waitUntil: 'load' }); await c2.page.waitForFunction(() => window.__nbo);
  check('(a watch list is on and asks while logged in)', await until(async () => await ev(c2, () => __nbo.ops.OP.cfg.watch.length) === 1 && F.n.summary > 0));
  await tool(c2, 'system'); await sleep(300); await ev(c2, () => { __nbo.kills.KB.histAt = __nbo.kills.KB.histTried = 0; }); F.n = {};
  await ev(c2, () => document.getElementById('logoutBtn').click()); await until(() => ev(c2, () => !document.getElementById('land').hidden)); await sleep(400);
  await ev(c2, () => { __nbo.kills.KB.tried = 0; document.dispatchEvent(new Event('visibilitychange')); return __nbo.kills.tick(); }); await sleep(600);
  check('after logging out our server is asked nothing, watch list or System window or not', !Object.keys(F.n).length, JSON.stringify(F.n));
  F.n = {}; await c2.page.reload({ waitUntil: 'load' }); await c2.page.waitForFunction(() => window.__nbo); await sleep(3000);
  check('...nor by a page opened while logged out, although Intel was opened before', !Object.keys(F.n).length && !(await ev(c2, () => __nbo.intel.IN.started)), JSON.stringify(F.n));
  log.push(...errs(c2.log)); check('no page errors', !log.length, log.join(' | '));
  await c2.ctx.close(); await browser.close(); srv.close(); process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
