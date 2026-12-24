/* 0.17.85 test: the report read aloud. The voice here is a pretend one that writes down what it is asked to say: how it SOUNDS only an ear can tell. */
const { chromium, serve, open, check, summary } = require('./harness');
const fs = require('fs'), path = require('path');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn().catch(() => false)) return true; await sleep(50); } return false; };
const txt = (p, sel) => p.$eval(sel, (e) => e.innerText.replace(/\s+/g, ' ').trim()).catch(() => '');
const J = { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, PNG = fs.readFileSync(path.join(__dirname, 'mock_logo.png'));
const OWN = 99010468, OURS = 98335809, FOE = 99003581, FCORP = 6100, NOW = Math.floor(Date.now() / 1000), T0 = NOW - 9000, SYS = 30003978, SYS2 = 30002537;
const k = (id, dt, v, a, isk, s = SYS) => ({ id, t: T0 + dt, s, isk, h: 'h' + id, v, a, n: a.length }), us = (id, ship, dmg, fb) => [id, OURS, OWN, ship, dmg, fb ? 1 : 0], foe = (id, ship, dmg) => [id, FCORP, FOE, ship, dmg];
const NAMES = { 1: 'Bridger One', 2: 'Bomber Two', 3: 'Bomber Three', 11: 'Rival A', 12: 'Rival B', [SYS]: 'P-ZMZV', [SYS2]: 'Amamake', [OWN]: 'Our Alliance', [FOE]: 'Rival Inc.', [OURS]: 'The Northerners', [FCORP]: 'Rival Corp' };
const BIG = [k(1, 60, foe(11, 12015, 900), [us(1, 22428, 900, 1)], 340e6), k(2, 70, foe(11, 670, 10), [us(1, 22428, 900, 1)], 1e4), k(3, 80, foe(12, 670, 10), [us(1, 22428, 900, 1)], 1e4),
  ...[0, 1, 2, 3, 4].map((i) => k(10 + i, 200 + i * 8, foe(20 + i, 12003, 90), [us(2, 12034, 90, 1)], 200e6)), k(20, 700, foe(12, 19724, 9000), [us(1, 22428, 900, 1)], 4250e6),
  ...[0, 1, 2, 3].map((i) => k(30 + i, 900 + i * 10, [3 + i, OURS, OWN, 12038, 9], [[11, FCORP, FOE, 12015, 9, 1]], 90e6)), ...[0, 1, 2].map((i) => k(40 + i, 3000 + i * 60, foe(11, 11985, 9), [us(1, 22428, 9, 1)], 260e6, SYS2)), k(50, 3400, foe(12, 670, 9), [us(1, 22428, 9, 1)], 1e4, SYS2)];
const S = { kills: BIG, ally: OWN };
const handle = async (route, rq) => {
  const u = rq.url(), f = (b, s = 200, h = J) => route.fulfill({ status: s, headers: h, body: Buffer.isBuffer(b) ? b : JSON.stringify(b) });
  if (/images\.evetech\.net\//.test(u)) { await f(PNG, 200, { 'content-type': 'image/png' }); return true; }
  if (/\/api\/v1\/ours\/full/.test(u)) { await f({ alliance: S.ally, kills: S.kills }); return true; }
  if (/\/universe\/names\//.test(u)) { await f(JSON.parse(rq.postData() || '[]').filter((i) => NAMES[i]).map((i) => ({ id: i, name: NAMES[i], category: 'x' }))); return true; }
  if (/\/markets\/prices\//.test(u)) { await f([]); return true; } if (/\/corporations\/\d+/.test(u)) { await f({ palette: {} }); return true; } if (/workers\.dev\/(link|card)$/.test(u)) { await f({ ok: true, id: 'Code123456' }); return true; }
  if (/\/killmails\/\d+\/|zkillboard|universe\/types/.test(u)) { await f({}, 404); return true; } return false;
};
/* the pretend voice: says a sentence in SAY.ms milliseconds; SAY.mute = never ends, SAY.fail = refuses */
const FAKE = () => { const V = (name, lang) => ({ name, lang, voiceURI: name }); window.SAY = { ms: 15, log: [], cur: null, cancels: 0, voices: [V('Anna', 'de-DE'), V('Fred', 'en-US'), V('Daniel', 'en-GB'), V('Serena', 'en-GB'), V('Google UK English Female', 'en-GB')] };
  window.SpeechSynthesisUtterance = function (t) { this.text = t; };
  const syn = { speaking: false, pending: false, getVoices: () => window.SAY.voices, addEventListener() {}, cancel() { window.SAY.cancels++; clearTimeout(this.t); this.speaking = false; const u = window.SAY.cur; window.SAY.cur = null; if (u && u.onerror) setTimeout(() => u.onerror({ error: 'interrupted' }), 0); },
    speak(u) { window.SAY.log.push({ s: u.text, v: u.voice && u.voice.name, r: u.rate, p: u.pitch }); window.SAY.cur = u; this.speaking = true; if (window.SAY.fail) { setTimeout(() => { this.speaking = false; u.onerror({ error: 'not-allowed' }); }, 5); return; } if (u.onstart) u.onstart(); if (!window.SAY.mute) this.t = setTimeout(() => { this.speaking = false; window.SAY.cur = null; u.onend(); }, window.SAY.ms); } };
  Object.defineProperty(window, 'speechSynthesis', { value: syn, configurable: true }); };
(async () => {
  console.log('The lines');
  const P = new Function(fs.readFileSync(path.join(__dirname, '..', 'src', 'report', 'voice-lines.js'), 'utf8') + ';return PRESENTERS;')();
  const NEED = { open: ['sys', 't'], firstB: ['ship'], firstA: ['ship'], firstC: ['ship'], drop: ['span'], capB: ['ship', 'isk'], capA: ['ship', 'isk'], capN: ['n'], runB: ['n', 'isk', 'span'], runA: ['n', 'isk', 'span'], move: ['sys'], joinB: ['who', 'n'], joinA: ['who', 'n'], grind: ['span', 'n'], best: ['ship', 'isk', 'p'], ouch: ['ship', 'isk', 'p'], lobby: ['n'], tally: ['kn', 'k', 'ln', 'l'], bye: [] };
  const bad = [], all = []; for (const [w, L] of Object.entries(P)) for (const [kind, need] of Object.entries(NEED)) for (const line of L[kind] || [bad.push(w + ' has no ' + kind)]) { all.push(String(line)); const has = new Set([...String(line).matchAll(/\{(\w+)\}/g)].map((m) => m[1].replace(/^[Aa]ship$/, 'ship'))); if (need.some((n) => !has.has(n)) || [...has].some((n) => !need.includes(n))) bad.push(w + '/' + kind + ': ' + line); }
  check('four presenters; every line holds all facts of its beat and no others', Object.keys(P).length === 4 && bad.length === 0, bad.slice(0, 4).join(' | '));
  for (const L of Object.values(P)) for (const [, l] of L.end) all.push(...l);
  check('no labels, no greeting everybody shares, no real person\'s name, no quotes', !all.some((l) => /big swing|clean sweep|massacre:|greetings capsuleer|bombeldo|["“]/i.test(l)), all.filter((l) => /big swing|clean sweep|greetings capsuleer|bombeldo|["“]/i.test(l)).join(' | '));
  check('every verdict covers every result', Object.values(P).every((L) => L.end.length === 4 && L.end[3][0] === 0));

  const { srv, url } = await serve(), browser = await chromium.launch(), base = url + 'report.html?br=' + (T0 - 60) + '-' + (T0 + 5000) + '-' + SYS + '.' + SYS2, shot = process.env.SHOT;
  const c = await open(browser, { viewport: { width: 1300, height: 900 }, handle }), p = c.page; await p.addInitScript(FAKE);
  const log = () => p.evaluate(() => window.SAY.log), ended = () => until(async () => (await txt(p, '#voPlay')) === 'Listen' && /That was the report/.test(await txt(p, '#voText')), 40000), clear = () => p.evaluate(() => { window.SAY.log = []; }), gap = (g) => p.evaluate((x) => { VO.gap = x; }, g);
  console.log('Classic');
  await p.goto(base, { waitUntil: 'load' }); await until(() => p.isVisible('#hero [data-listen]')); check('a Listen button; the player is not in the way', await p.isVisible('#hero [data-listen]') && !(await p.isVisible('#vo')));
  await p.evaluate(() => { VO.gap = 0.05; }); await p.click('#hero [data-listen]'); check('one press: it speaks at once and shows the words, the sentence being read in white', (await log()).length === 1 && await p.isVisible('#vo') && (await p.$$('#voText .now')).length === 1 && (await txt(p, '#voPlay')) === 'Pause'); check('it reads to its end', await ended());
  const J1 = await log(), said = J1.map((x) => x.s).join(' '); if (process.env.PRINT) console.log(said);
  check('calm English male voice, its own pace', J1.every((x) => x.v === 'Daniel' && Math.abs(x.r - 0.94) < 1e-6 && Math.abs(x.p - 0.94) < 1e-6), JSON.stringify(J1[0]));
  check('system codes letter by letter, money and ISK in words', /P dash Z M Z V/.test(said) && /4\.25 billion isk/.test(said) && !/P-ZMZV|ISK|\d[bm]\b/.test(said), said.slice(0, 200));
  check('the facts: capital, the run of five, our run of four, the new system, pods, the count', /Moros/.test(said) && /\b5\b/.test(said) && /360 million isk/.test(said) && /Amamake/.test(said) && /3 (of their pilots|enemy pods)/.test(said) && /10 ships destroyed, worth 6\.37 billion isk/.test(said) && /4 lost, worth 360 million isk/.test(said), said);
  check('no empty places, no "a Eagle", short sentences', !/\{|\}|undefined|NaN|\ba [aeiou]/i.test(said.replace(/\ba (one|uni)/gi, '')) && J1.every((x) => x.s.length < 170), J1.filter((x) => x.s.length >= 170).map((x) => x.s).join(' | '));
  await clear(); await p.click('#voPlay'); await ended(); check('the same report always gets the same words', JSON.stringify((await log()).map((x) => x.s)) === JSON.stringify(J1.map((x) => x.s)));

  console.log('The others');
  const nums = (l) => [...new Set((l.map((x) => x.s).join(' ').match(/\d[\d.]*\d|\d/g) || []))].sort().join(); const base1 = nums(J1), voices = { wednesday: 'Google UK English Female', wizard: 'Daniel', correspondent: 'Daniel' };
  for (const w of ['wednesday', 'wizard', 'correspondent']) { await p.click('[data-who="' + w + '"]'); await clear(); await p.click('#voPlay'); await ended(); const l = await log(); if (process.env.PRINT) console.log('\n' + w + ': ' + l.map((x) => x.s).join(' ')); check(w + ': own voice, pitch and words, the same numbers', l.every((x) => x.v === voices[w] && x.p === P[w].pitch) && nums(l) === base1 && l.map((x) => x.s).join() !== J1.map((x) => x.s).join(), nums(l) + ' / ' + base1); }
  await p.evaluate(() => { window.SAY.ms = 250; }); await gap(1); await clear(); await p.click('#voPlay'); await until(async () => (await log()).length >= 4); await p.click('[data-who="jarvis"]'); await sleep(120); const sw = await log(); check('another presenter goes on from the same moment, does not start again', sw[sw.length - 1].v === 'Daniel' && sw[sw.length - 1].p === 0.94 && !J1.slice(0, 2).some((x) => x.s === sw[sw.length - 1].s), JSON.stringify(sw.slice(-2)));
  await p.click('#voPlay'); const n1 = (await log()).length; await sleep(700); check('Pause is quiet', (await log()).length === n1 && (await txt(p, '#voPlay')) === 'Carry on'); await p.click('#voPlay'); await sleep(50); const cont = await log(); check('...Carry on repeats that sentence and goes on', cont.length === n1 + 1 && cont[n1].s === cont[n1 - 1].s);
  await p.click('#voSet'); check('only English voices are offered', (await p.$$eval('#voVoice option', (o) => o.map((x) => x.textContent))).join() === 'Fred (en-US),Daniel (en-GB),Serena (en-GB),Google UK English Female (en-GB)'); await p.selectOption('#voVoice', 'Fred'); await sleep(50); check('a voice picked by hand is used at once', (await log()).pop().v === 'Fred');
  await p.evaluate(() => { const r = document.querySelector('#voSpeed'); r.value = '1.3'; r.dispatchEvent(new Event('change')); }); await sleep(50); check('...and so is the speed', Math.abs((await log()).pop().r - 0.94 * 1.3) < 1e-6);
  await p.click('#voX'); const n2 = (await log()).length; await sleep(500); check('✕ stops it and takes the bar away', (await log()).length === n2 && !(await p.isVisible('#vo')));

  console.log('The hunt');
  await p.goto(base, { waitUntil: 'load' }); await until(() => p.isVisible('#hero [data-listen]')); await p.click('[data-look="hunt"]'); await until(() => p.isVisible('#hplay [data-listen]')); await p.evaluate(() => { window.SAY.ms = 700; }); await p.click('#hplay [data-listen]'); await sleep(150);
  check('presenter, voice and speed are remembered', await p.getAttribute('[data-who="jarvis"]', 'aria-pressed') === 'true' && (await log())[0].v === 'Fred' && Math.abs((await log())[0].r - 0.94 * 1.3) < 1e-6);
  check('the replay goes back to the start of the fight', (await txt(p, '#hsA')) === '0' && /Nothing has died yet/.test(await txt(p, '#hnow')), await txt(p, '#hsA'));
  await p.evaluate(() => { window.SAY.ms = 60; }); check('...and follows the story: the Moros is on the card when it is told', await until(async () => /Moros/.test(await txt(p, '#voText .now')) && !!(await p.evaluate(() => { window.SAY.ms = 2500; return 1; })), 20000) && await until(async () => /Moros/.test(await txt(p, '#hnow')), 2500), (await txt(p, '#voText')) + ' / ' + (await txt(p, '#hnow')));
  await p.evaluate(() => { window.SAY.ms = 400; }); await p.focus('#hslider'); await p.keyboard.press('Home'); await sleep(1500); check('moving the replay by hand: it is yours, the voice goes on', /Nothing has died yet/.test(await txt(p, '#hnow')) && (await txt(p, '#voPlay')) === 'Pause');
  if (shot) await p.screenshot({ path: shot + '-pc.png' }); await p.click('#hplay [data-play="1"]'); check('Play the hunt stops the voice', (await txt(p, '#voPlay')) === 'Carry on' && /Pause/.test(await txt(p, '#hplayB'))); await p.click('#hplay [data-listen]'); check('Listen stops the replay and starts from the beginning', !/Pause/.test(await txt(p, '#hplayB')) && (await txt(p, '#hsA')) === '0'); await p.evaluate(() => { window.SAY.ms = 5; }); await gap(0.05); await ended(); await sleep(1000); check('at the end the whole score stands', (await txt(p, '#hsA')) === '10', await txt(p, '#hsA'));

  console.log('Trouble');
  await p.evaluate(() => { window.SAY.fail = true; }); await p.click('#voPlay'); check('a browser that refuses: it says so and stops', await until(async () => /would not speak/.test(await txt(p, '#voText'))) && (await txt(p, '#voPlay')) !== 'Pause');
  await p.evaluate(() => { window.SAY.fail = false; window.SAY.voices = []; }); await clear(); await p.click('#hplay [data-listen]'); check('no list of voices yet: it speaks with the one of the device', await until(async () => (await log()).length > 1) && !(await log())[0].v); await p.click('#voX');
  const pageErr = () => c.log.errors.filter((e) => !/^console: Failed to load resource/.test(e));
  S.kills = BIG.slice(0, 1); await p.goto(base, { waitUntil: 'load' }); await until(() => p.isVisible('#hplay [data-listen]')); await gap(0.05); await p.click('#hplay [data-listen]'); check('one single kill is a short report, not a broken one', await ended() && (await log()).length < 16 && !/undefined|\{/.test((await log()).map((x) => x.s).join())); const one = (await log()).map((x) => x.s).join(' '); if (process.env.PRINT) console.log('\none kill: ' + one); await p.click('#voX');
  S.kills = [k(1, 60, foe(11, 12015, 9), [[50, 7000, 99000777, 12003, 9, 1]], 3e8)]; await p.goto(base + '&all=1', { waitUntil: 'load' }); await until(() => p.isVisible('#hunt .htop')); check('a fight without us: no Listen, since "we" would be wrong', !(await p.$$eval('[data-listen]', (l) => l.some((x) => x.offsetWidth))) && /Not our fight/.test(await txt(p, '#hunt .htop')), await txt(p, '#hunt .htop'));
  S.kills = []; await p.goto(url + 'report.html', { waitUntil: 'load' }); await until(() => p.isVisible('#hplay [data-listen]')); await gap(0.05); await p.click('#hplay [data-listen]'); await ended(); const demo = (await log()).map((x) => x.s).join(' '); if (process.env.PRINT) console.log('\ndemo: ' + demo); check('the demo can be heard too, with the time from cyno to first kill', /D E M O dash 2/.test(demo) && /72 seconds/.test(demo), demo.slice(0, 300));
  check('no page errors', pageErr().length === 0, pageErr().slice(0, 3).join(' | ')); await c.ctx.close();

  console.log('On a phone');
  S.kills = BIG; const d = await open(browser, { viewport: { width: 390, height: 844 }, mobile: true, touch: true, handle, dpr: shot ? 2 : 1 }), q = d.page; await q.addInitScript(FAKE); await q.goto(base + '&look=hunt', { waitUntil: 'load' }); await until(() => q.isVisible('#hplay [data-listen]')); await q.evaluate(() => { window.SAY.ms = 900; }); await q.tap('#hplay [data-listen]'); await sleep(5500);
  if (shot) await q.screenshot({ path: shot + '-phone.png' });
  check('the player fits, buttons are big enough, and the ships stay in sight above it', await q.evaluate(() => { const v = document.querySelector('#vo').getBoundingClientRect(), l = document.querySelector('#hlane').getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && v.bottom <= innerHeight + 1 && v.height < 330 && l.top >= -5 && l.top < 200 && [...document.querySelectorAll('#vo button')].filter((b) => b.offsetWidth).every((b) => b.offsetHeight >= 44); }), await q.evaluate(() => [document.querySelector('#vo').offsetHeight, Math.round(document.querySelector('#hlane').getBoundingClientRect().top), Math.round(document.querySelector('#hlane').getBoundingClientRect().bottom)].join()));
  const n = await open(browser, { viewport: { width: 900, height: 800 }, handle }); await n.page.addInitScript(() => { Object.defineProperty(window, 'speechSynthesis', { value: undefined }); }); await n.page.goto(base, { waitUntil: 'load' }); await until(() => n.page.isVisible('#hero')); check('a browser without a voice: no button', !(await n.page.isVisible('[data-listen]')) && n.log.errors.filter((e) => !/Failed to load/.test(e)).length === 0, n.log.errors.join().slice(0, 200));
  await browser.close(); srv.close(); summary();
})();
