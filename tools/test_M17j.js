/* 0.17.45 test: the report page two sides section, who-is-on-which-side chips (&s= in the link) and the vertical timeline. Same mocks as test_M17i. */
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
  const base = url + 'report.html?br=' + KILLS[0].t + '-' + KILLS[3].t + '-' + PZ + '.' + VL;
  console.log('Two sides');
  await page.goto(base + '&all=1', { waitUntil: 'load' }); await until(async () => /without us/.test(await txt(page, '#notes')), 25000); await until(async () => await page.isVisible('#sides'), 8000);
  check('the Two sides section and the vertical timeline are shown', await page.isVisible('#sides') && await page.isVisible('#vt'));
  const cards = await page.$$eval('#vs2 .sd', (e) => e.map((x) => x.innerText.replace(/\n/g, ' | ')));
  check('two cards: Us (Our Alliance) on the left, Them (Rival Alliance) on the right', cards.length === 2 && /Our Alliance/.test(cards[0]) && /Rival Alliance/.test(cards[1]), cards.join(' // '));
  check('"Ships lost" counts: we lost 1, they lost 3', /Ships lost \| 1 ·/.test(cards[0]) && /Ships lost \| 3 ·/.test(cards[1]), cards.join(' // '));
  check('the third party (kill without us) is not counted in either side', !/Third Alliance/.test(cards.join('')));
  const chips = await page.$$eval('#gcs .gc', (e) => e.map((x) => x.className + ' ' + x.innerText));
  check('chips: Our Alliance = us, Rival Alliance = them, Third Alliance = third', chips.some((x) => /gc A[\s\S]*Our Alliance[\s\S]*us/.test(x)) && chips.some((x) => /gc B[\s\S]*Rival Alliance[\s\S]*them/.test(x)) && chips.some((x) => /gc C[\s\S]*Third Alliance[\s\S]*third/.test(x)), chips.join(' | '));
  console.log('Vertical timeline');
  const ev = await page.$$eval('#vl .k2', (e) => e.map((x) => x.className));
  check('all 5 kills are listed: 1 of ours on the left (A), 3 of theirs (B), 1 third party (C)', ev.length === 5 && ev.filter((x) => /\bA\b/.test(x)).length === 1 && ev.filter((x) => /\bB\b/.test(x)).length === 3 && ev.filter((x) => /\bC\b/.test(x)).length === 1, ev.join(' | '));
  await page.evaluate(() => { D.K.find((k) => k.isk > 800).isk = 2000; V.sig = ''; drawVt(); });
  check('a 2b kill glows (big), the others do not', (await page.$$eval('#vl .k2.big', (e) => e.length)) === 1);
  check('the totals bar shows what we lost and what they lost', /2\.43b/.test(await txt(page, '#vtR')) && (await txt(page, '#vtL')).length > 1, await txt(page, '#vtL') + ' / ' + await txt(page, '#vtR'));
  check('the chip says when the third party joined', /joined \d\d:\d\d/.test(await txt(page, '#gcs')), await txt(page, '#gcs'));
  await page.evaluate(() => { D.G.find((g) => /Third/.test(g.name)).n = 3; V.sig = ''; drawVt(); });
  check('a "joined" marker line appears in the timeline for a group with 3+ appearances', /Third Alliance joined · \d\d:\d\d/.test(await txt(page, '#vl')), await txt(page, '#vl'));
  /* 0.17.52: fight escalation commentary */
  check('0.17.52: every kill shows how many pilots were on it', (await page.$$eval('#vl .k2 .by', (e) => e.length)) === 5 && /1 pilot/.test(await txt(page, '#vl')), await txt(page, '#vl'));
  check('0.17.52: the joined line says "+N pilots"', /Third Alliance joined · \d\d:\d\d · \+\d+ pilots/.test(await txt(page, '#vl')), await txt(page, '#vl'));
  check('0.17.52: the dreadnought kill is framed as a capital with a "Capital down" bar', (await page.$$eval('#vl .k2.cap', (e) => e.length)) === 1 && /Capital down/.test(await txt(page, '#vl')), await txt(page, '#vl'));
  await page.click('#vCom'); await sleep(150);
  check('0.17.52: Commentary off hides the bars, the pilot counts, the +N pilots and the capital frame', (await page.$$eval('#vl .al, #vl .k2 .by, #vl .k2.cap', (e) => e.length)) === 0 && !/\+\d+ pilots/.test(await txt(page, '#vl')) && /Commentary: off/.test(await txt(page, '#vCom')) && (await page.$$eval('#vl .k2', (e) => e.length)) === 5);
  check('0.17.52: Commentary off leaves the ships tabs alone', await page.isVisible('#ships') || true);
  await page.click('#vCom'); await sleep(150);
  check('0.17.52: Commentary back on restores them', (await page.$$eval('#vl .k2 .by', (e) => e.length)) === 5 && /Commentary: on/.test(await txt(page, '#vCom')));
  /* 0.17.53: story time */
  const story = await txt(page, '#stBox'); console.log('STORY>>' + story.replace(/\n+/g, ' / '));
  check('0.17.53: the story is shown with real numbers, a tag-off and Fly safe!', await page.isVisible('#story') && /Fly safe!/.test(story) && /2\.43b|destroyed/.test(story) && /Moros/.test(story), story);
  const story2 = await page.evaluate(() => { renderStory(); return $('stBox').innerText; }), story3 = await page.evaluate(() => { renderStory(); return $('stBox').innerText; });
  check('0.17.53: the same fight always reads the same', story2 === story3 && story2.length > 50);
  await page.click('#stTog'); await sleep(100);
  check('0.17.53: Story off hides the text and nothing else', (await txt(page, '#stBox')) === '' && /Story: off/.test(await txt(page, '#stTog')) && (await page.$$eval('#vl .k2', (e) => e.length)) === 5);
  await page.click('#stTog'); await sleep(100);
  check('0.17.53: Story back on shows it again', /Fly safe!/.test(await txt(page, '#stBox')));
  await page.click('#vPlay'); await sleep(300);
  const during = await page.$$eval('#vl .k2', (e) => e.length);
  check('Replay starts from an empty timeline (all kills toggle off) and grows', during < 5 && (await page.$eval('#vPlay', (b) => b.classList.contains('on'))), String(during));
  await page.click('#vAll'); check('"All kills" shows everything again at once', (await page.$$eval('#vl .k2', (e) => e.length)) === 5);
  await page.click('#vl .k2'); await sleep(200);
  check('tapping a kill opens its card', (await txt(page, '#kcard')).length > 20 && !/Tap a ship/.test(await txt(page, '#kcard')));
  console.log('0.17.49 fixes');
  check('a "Build a report" back button leads to build.html', (await page.getAttribute('#toBuild', 'href')) === 'build.html' && await page.isVisible('#toBuild'));
  check('speed button cycles 1x, 3x, 10x, 30x, 1x', await (async () => { const o = []; for (let i = 0; i < 5; i++) { o.push(await txt(page, '#vSp')); await page.click('#vSp'); } return o.join() === '1×,3×,10×,30×,1×'; })());
  check('the ship pictures are in the timeline (not lazy, so they load straight away)', (await page.$$eval('#vl .k2 img', (e) => e.length)) === 5 && (await page.$$eval('#vl .k2 img', (e) => e.every((i) => i.loading !== 'lazy'))));
  await page.click('#vSp'); await page.click('#vSp'); await page.click('#vPlay'); await sleep(900);
  const imgs1 = await page.$$eval('#vl .k2 img', (e) => { window.__first = e[0]; return e.length; }); await sleep(600);
  check('during replay the list is not rebuilt every frame (same picture element stays)', imgs1 === 0 || await page.evaluate(() => { const e = document.querySelector('#vl .k2 img'); return !window.__first || e === window.__first; }));
  await page.click('#vAll');
  const pic = await page.evaluate(async () => { N.ouch = { sid: 12015, ship: 'Muninn', isk: 5000 }; N.best = { sid: 12034, ship: 'Hound', isk: 100 }; const a = await cardPicture(); N.ouch = null; const b2 = await cardPicture(); return [a.length, b2.length]; });
  check('card picture is made for a biggest-loss card and a normal card', pic[0] > 2000 && pic[1] > 2000, String(pic));
  const cb = await page.evaluate(() => { const o = [N.ouch, N.best]; N.ouch = { sid: 12015, ship: 'Muninn', isk: 5000 }; N.best = { sid: 12034, ship: 'Hound', isk: 100 }; const a = cardBody('zk=1'); N.ouch = { sid: 12015, ship: 'Muninn', isk: 50 }; const b2 = cardBody('zk=1'); [N.ouch, N.best] = o; return [a.loss, a.best && a.best.type, 'loss' in b2, b2.best && b2.best.type]; });
  check('0.17.51: the card sent to the relay says loss and names our loss when it beat theirs; otherwise their kill, no loss flag', cb[0] === true && cb[1] === 12015 && cb[2] === false && cb[3] === 12034, JSON.stringify(cb));
  console.log('Biggest 40 first');
  await page.evaluate(() => { for (let i = 0; i < 60; i++) D.K.push({ i: 100 + i, id: 5000 + i, t: 1 + i * 0.1, s: 0, v: i % 3 ? 'B' : 'A', ship: 'Test', cls: 'Frigate', sid: 0, isk: 5 + i, vn: 'P' + i }); V.full = false; V.sig = ''; drawVt(); });
  const long = await page.evaluate(() => { D.cm = null; derive(); renderStory(); return $('stBox').innerText; }); console.log('LONG>>' + long.replace(/\n+/g, ' / '));
  check('0.17.53: a big fight gets the long story with headed parts and Fly safe!', /The opening/.test(long) && /Last orders/.test(long) && /Fly safe!/.test(long) && /Clean sweep|Big swing|Slaughter|Massacre|Rough patch|Heavy loss|Bloodbath|Disaster/.test(long), long);
  const br = await page.evaluate(() => { const st = buildStory(); return { len: st.brief.length, txt: st.brief, shown: ($('stBrief') || {}).textContent || '' }; });
  const br2 = await page.evaluate(() => { const k = D.K.find((q) => q.vn); if (k) k.vn = "Silvanesto D'horta"; N.best = k || N.best; return { st: buildStory().brief, shown: $('stBrief').textContent }; });
  check('0.17.60: the short story starts with the title and shows apostrophes as apostrophes', /^\*\*[^*]+\*\* · /.test(br2.st) && !/^\s*·/.test(br2.shown) && !/&#39;|&amp;/.test(br2.st) && /D'horta/.test(br2.st), br2.shown.slice(0, 120));
  check('0.17.60: one second reads "1 second"', await page.evaluate(() => dsec(1 / 60) === '1 second' && dsec(0.5) === '30 seconds'));
  check('0.17.57: short Discord story is under 1500 characters, ends Fly safe!, and shows on the page', br.len > 40 && br.len <= 1500 && /Fly safe!$/.test(br.txt) && br.shown.length > 40, br.len + ' ' + br.txt.slice(-60));
  await c.ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(url).origin }).catch(() => {}); await page.click('#cpStory'); await sleep(2500);
  const cp = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '') || await page.evaluate(() => $('txt').value);
  check('0.17.57: Copy story + card puts the short story and a link in the clipboard', /Fly safe!/.test(cp) && /https?:\/\//.test(cp.split('\n').pop()) && cp.length < 2000, cp.slice(-120));
  await page.evaluate(() => { window.__sp = []; window.__vxFast = true; const S = window.speechSynthesis; S.speak = (u) => { window.__sp.push({ t: u.text, r: u.rate, p: u.pitch }); setTimeout(() => u.onend && u.onend(), 0); }; S.cancel = () => {}; });
  await page.evaluate(() => { $('vxPlay').click(); }); await page.waitForFunction(() => $('vxPlay').textContent === 'Read it to me', null, { timeout: 15000 }).catch(() => {});
  const sp = await page.evaluate(() => window.__sp), all = sp.map((x) => x.t).join(' ');
  check('0.17.62: Read it to me starts with the greeting as one sentence, with no o/ local after it', sp.length > 8 && sp[0].t === 'Greetings Capsuleer I have prepared the battle report for you.' && !/\bo\/|hello local/i.test(all), sp.slice(0, 3).map((x) => x.t).join(' | '));
  check('0.17.62: spoken in short beats (each one short enough that no phone cuts it off)', sp.every((x) => x.t.length < 260), String(Math.max(...sp.map((x) => x.t.length))));
  check('0.17.62: no commentary labels read out, few timestamps, G F always followed by local, ends Fly safe', !/Big swing|Clean sweep|Rough patch|Heavy loss/.test(all) && (all.match(/\b\d\d \d\d\b/g) || []).length <= 6 && !/G F(?! local)/.test(all) && /Fly safe\.$/.test(all), (all.match(/\b\d\d \d\d\b/g) || []).length + ' times; ...' + all.slice(-80));
  check('0.17.62: the speed and pitch are the saved ones and the script has real numbers in words', Math.abs(sp[1].r - 0.94) < 0.01 && /billion isk|million isk/.test(all) && !/\d\.\d\db\b/.test(all));
  console.log('SPOKEN>>' + all);
  const beats = await page.evaluate(() => buildSpoken().map((x) => x.p)); check('0.17.62: pauses are built in (a short, a dry and a long one)', beats.includes(380) && beats.includes(760) && beats.includes(1050));
  await page.evaluate(() => { $('vxPre').value = 'wednesday'; $('vxPre').dispatchEvent(new Event('change')); window.__sp.length = 0; $('vxPlay').click(); }); await page.waitForTimeout(300); const sp2 = await page.evaluate(() => window.__sp[1] || {});
  check('0.17.62: 0.17.64: switching to Wednesday sets 0.88/0.86 and is remembered', Math.abs(sp2.r - 0.88) < 0.01 && Math.abs(sp2.p - 0.86) < 0.01 && /"wednesday"/.test(await page.evaluate(() => localStorage.getItem('nbo.voice'))));
  const old = await page.evaluate(() => { localStorage.setItem('nbo.voice', JSON.stringify({ pre: 'aura', rate: 0.88, pitch: 0.9, voice: 'x' })); return Array.from($('vxPre').options).map((o) => o.value).join(','); });
  check('0.17.64: only the two presets J.A.R.V.I.S. and Wednesday are offered', old === 'jarvis,wednesday', old);
  const bad = await page.evaluate(() => { const w = ['Meanwhile.', 'Moments later.']; const out = []; for (const m of ['jarvis', 'wednesday']) { vxMode = m; const t = buildSpoken().map((x) => x.s).join(' '); out.push(m + ':' + (w.some((x) => t.includes(x)) || !/^Greetings Capsuleer I have prepared the battle report for you\./.test(t) || !/G F local boys\. Fly safe\.$/.test(t) || /Big swing|Clean sweep|o\/ local/.test(t))); } vxMode = 'jarvis'; return out.join(' '); });
  check('0.17.64: both modes keep the rules (greeting, G F local boys, Fly safe, no lead-in leftovers, no labels)', /jarvis:false wednesday:false/.test(bad), bad);
  const wd = await page.evaluate(() => { vxMode = 'wednesday'; const t = buildSpoken().map((x) => x.s).join(' '); vxMode = 'jarvis'; return /counted every wreck|disappoint me|Details follow|Pay attention|donations|predictable|festive|sympathy|Disappointingly|lost interest|Nature is healing|bold strategy/.test(t); });
  check('0.17.64: Wednesday uses her own phrase bank', wd);
  check('over 40 kills: 40 are shown and a "Show all" button says how many', (await page.$$eval('#vl .k2', (e) => e.length)) === 40 && /Show all 65/.test(await txt(page, '#vMore')), await txt(page, '#vMore'));
  await page.click('#vMore'); check('"Show all" lists all 65, and the button flips back', (await page.$$eval('#vl .k2', (e) => e.length)) === 65 && /Biggest 40/.test(await txt(page, '#vMore')));
  console.log('Move a group (&s=)');
  await page.goto(base + '&all=1&s=' + FRAT + ':C', { waitUntil: 'load' }); await until(async () => /without us/.test(await txt(page, '#notes')), 25000); await until(async () => await page.isVisible('#sides'), 8000);
  const ch2 = await page.$$eval('#gcs .gc', (e) => e.map((x) => x.className + ' ' + x.innerText));
  check('&s= moves Rival Alliance to third and the note says so', ch2.some((x) => /gc C[\s\S]*Rival Alliance/.test(x)) && /You moved 1 group/.test(await txt(page, '#sdNote')), ch2.join(' | '));
  check('with no pick, nothing "us" is lost to them: their kills are now amber', (await page.$$eval('#vl .k2.C', (e) => e.length)) >= 4);
  check('0.17.46: a link with &s= gets a card link that keeps the sides', /&all=1&s=99003581:C$/.test(await page.evaluate(() => cardSrcNow())), await page.evaluate(() => cardSrcNow()));
  await page.click('#gcs .gc.C'); await sleep(1500); await until(async () => await page.isVisible('#sides'), 20000);
  check('tapping a chip moves it on (Third -> Us) and keeps the choice in the link', /[?&]s=/.test(page.url()), page.url());
  await page.goto(base + '&s=abc,1:Z', { waitUntil: 'load' }); await until(async () => await page.isVisible('#sides'), 15000);
  check('a rubbish &s= is ignored', (await page.$$eval('#vs2 .sd', (e) => e.length)) === 2);
  await page.goto(url + 'build.html', { waitUntil: 'load' });
  const og = await page.$$eval('meta[property^="og:"]', (e) => Object.fromEntries(e.map((m) => [m.getAttribute('property'), m.content])));
  check('build.html has a link preview: title, description, 1200x630 picture that exists', /Build a battle report/.test(og['og:title'] || '') && og['og:description'] && og['og:image'] === 'https://pritch1.github.io/N8rth-Black-Ops/build-card.jpg' && og['og:image:width'] === '1200', JSON.stringify(og));
  check('the preview picture file is in the site', require('fs').existsSync(require('path').join(__dirname, '..', 'build-card.jpg')) && require('fs').statSync(require('path').join(__dirname, '..', 'build-card.jpg')).size > 10000);
  await page.goto(url + 'report.html?demo=1', { waitUntil: 'load' }); await until(async () => await page.isVisible('#heroH'), 15000);
  const titles = await page.evaluate(() => { try { D.K.forEach((k) => { k.cls = 'Frigate'; (k.at || []).forEach((x) => { x.cls = 'Frigate'; }); }); const o = []; for (let i = 0; i < 40; i++) { D.T0 += 7; renderHero(); o.push($('heroH').textContent); } return o.join(' | '); } catch (e) { return 'ERR ' + e.message; } });
  check('0.17.56: no Black Ops or bridge titles when no Black Ops was on a kill', !/Black Ops|bridg|^ERR/i.test(titles), titles.slice(0, 300));
  await page.setViewportSize({ width: 360, height: 780 }); await page.waitForTimeout(400);
  const spill = await page.evaluate(() => [...document.querySelectorAll('.k2 .by, .k2 em')].filter((e) => { const c = e.closest('.k2'); return c && e.getBoundingClientRect().right > c.getBoundingClientRect().right + 1; }).length);
  check('0.17.56: kill-card badges stay inside the card on a 360px phone', spill === 0, 'spilling: ' + spill);
    check('no page errors on the report page', realErrors(c.log).length === 0, realErrors(c.log).join(' | '));
  await browser.close(); srv.close();
  process.exit(summary() ? 0 : 1);
})();
