/* The report read aloud, in both looks: the beats of the fight, the words of the chosen presenter, the phone's own voice, and the player at the bottom of the screen. */
/* ---------- the beats: the same for every presenter ---------- */
const voIsk = (m) => { if (m < 1) return m ? 'next to nothing' : 'nothing at all'; const b = m >= 1000, v = b ? (m >= 10000 ? (m / 1000).toFixed(1) : (m / 1000).toFixed(2)) : String(Math.round(m)); return (b ? v.replace(/\.?0+$/, '') + ' billion' : v + ' million') + ' ISK'; };
/* how long: about 30 seconds for a small fight, up to 45 for a medium one, 90 to 120 for a long one, and longer when there is a story in it. VO_SEC: what a beat takes to say, measured on the made voices */
const VO_SEC = { open: 7, firstA: 4, firstB: 4, firstC: 5, firstT: 5, firstR: 4, drop: 5, capB: 6, capA: 7, capN: 4, runB: 6, runA: 6, move: 4, joinB: 5, joinA: 5, grind: 5, best: 7, ouch: 7, ouchR: 5, lobby: 4, tally: 9, tallyR: 9, end: 3, bye: 3 };
function voRoom(hulls, caps) { /* seconds for this fight, and how many quiet spells it may tell */
  const n = hulls.length, mins = N.t1 - hulls[0].t, long = n >= 40 || (n >= 25 && mins >= 45), small = n < 10, both = caps.some((k) => k.v === 'A') && caps.some((k) => k.v === 'B');
  const story = 1 + 0.12 * Math.min(3, caps.length) + (both ? 0.1 : 0) + (n >= 10 && N.eff >= 42 && N.eff <= 58 ? 0.1 : 0); /* capitals, on both sides, and a close fight */
  return { sec: long ? 105 * Math.min(1.25, story) : (small ? 30 : 45) * Math.min(1.5, story), grinds: long ? 2 : small ? 0 : 1 };
}
function voBeats() { /* [{ kind, t, v }]: what happened, worked out from the kills; no words yet */
  if (!D.cm && !D.demo) D.cm = buildCm(); /* the demo has no groups to work with */
  const out = [], add = (kind, t, v) => out.push({ kind, t, v: v || {} }), K = D.K, hulls = K.filter((k) => !isPod(k.sid)), first = hulls[0] || K[0], sys = (i) => D.sys[i] || 'the system', big = K.length >= 25, told = new Set(), roam = D.kind === 'roam', ours = (k) => k.at.some((x) => (x.side ? x.side === 'A' : !x.foe)), ship = (k, v) => Object.assign({ ship: k.ship, isk: voIsk(k.isk) }, v);
  add('open', -1, { sys: sys(first.s), t: clk(first.t) });
  add(roam ? 'firstR' : first.v === 'B' ? (ours(first) ? 'firstB' : 'firstT') : first.v === 'A' ? 'firstA' : 'firstC', first.t, { ship: first.ship });
  const fw = N.wins.find((k) => !isPod(k.sid) && ours(k)); if (landed() && fw && fw.t >= N.arrive) add('drop', Math.max(first.t, fw.t), { span: dsec(fw.t - N.arrive) });
  const ev = [], cm = D.cm ? D.cm.out : [], caps = cm.filter((c) => c.cls === 'cap' && c.k && c.k.v !== 'C').map((c) => c.k).sort((a, b) => b.isk - a.isk), top = caps.slice(0, big ? 4 : 2);
  const lostCap = caps.find((k) => k.v === 'A'); if (lostCap && !top.includes(lostCap)) top[top.length - 1] = lostCap;
  for (const k of top) { told.add(k); ev.push({ kind: k.v === 'B' ? 'capB' : 'capA', t: k.t, v: ship(k), w: k === top[0] ? 100 : k === lostCap ? 95 : 65 }); }
  const runs = cm.filter((c) => c.sl).map((c) => ({ c, n: c.sl.filter((k) => !isPod(k.sid)).length })).filter((r) => r.n >= 3).sort((a, b) => b.c.isk - a.c.isk), rs = runs.slice(0, big ? 3 : 1), lost = runs.find((r) => r.c.sd === 'A'); if (lost && !rs.includes(lost)) rs.push(lost);
  for (const { c, n } of rs) ev.push({ kind: c.sd === 'B' ? 'runB' : 'runA', t: c.sl[c.sl.length - 1].t, v: { n, isk: voIsk(c.isk), span: dsec(c.span) }, w: rs[0].c === c ? 90 : c === (lost && lost.c) ? 85 : 55 });
  for (const c of cm.filter((x) => x.cls === 'move').slice(0, 2)) ev.push({ kind: 'move', t: c.k0.t - 0.01, v: { sys: sys(c.to) } });
  for (const g of (D.G || []).filter((x) => x.side !== 'C' && x.first > first.t + 1.5 && x.first < 1e8 && x.pil && x.pil.size >= 8 && D.G.some((y) => y !== x && y.side === x.side && y.first < x.first)).sort((a, b) => b.pil.size - a.pil.size).slice(0, 2)) ev.push({ kind: g.side === 'B' ? 'joinB' : 'joinA', t: g.first, v: { who: g.name.replace(/[.\s]+$/, ''), n: g.pil.size }, w: 50 });
  const b = N.wins.filter(ours).sort((x, y) => y.isk - x.isk)[0], o = N.ouch, who = (k) => ({ p: k.vid || D.demo ? k.vn : '' }), wonCaps = caps.filter((k) => k.v === 'B').length, pods = N.wins.filter((k) => isPod(k.sid)).length, late = [];
  if (wonCaps > 3) late.push({ kind: 'capN', t: N.t1, v: { n: wonCaps }, w: 40 });
  if (b && !told.has(b) && b !== first && !isPod(b.sid)) late.push({ kind: 'best', t: b.t, v: ship(b, who(b)), w: 75 }); if (o && !told.has(o) && o !== first && !isPod(o.sid)) late.push({ kind: roam ? 'ouchR' : 'ouch', t: o.t, v: ship(o, who(o)), w: 70 });
  if (pods >= 3) late.push({ kind: 'lobby', t: D.end, v: { n: pods }, w: 20 });
  /* what fits: the fixed parts first, then the moments that matter most; the biggest thing that happened is always told, and our own worst moment may run a little over */
  const room = voRoom(hulls.length ? hulls : [first], caps); let left = room.sec - out.reduce((x, e) => x + (VO_SEC[e.kind] || 6), 0) - VO_SEC.tally - (roam ? 0 : VO_SEC.end) - VO_SEC.bye, any = false;
  const moves = ev.filter((e) => e.kind === 'move'), kept = new Set(), groups = ev.concat(late).filter((e) => e.kind !== 'move').map((e) => ({ w: e.w, l: [e] })); if (moves.length) groups.push({ w: 45, l: moves }); /* all the moves or none: half of them would put the fight in the wrong system */
  for (const g of groups.sort((x, y) => y.w - x.w)) { const c = g.l.reduce((x, e) => x + VO_SEC[e.kind], 0); if (any && c > left + (g.w >= 85 ? 10 : 0)) continue; any = true; left -= c; g.l.forEach((e) => kept.add(e)); }
  const all = ev.concat(late.filter((e) => e.kind === 'ouch' || e.kind === 'best' || e.kind === 'ouchR')); ev.sort((x, y) => x.t - y.t); let last = first.t; const quiet = [];
  for (const e of ev.filter((x) => kept.has(x))) { const gap = e.t - last, gk = hulls.filter((k) => k.t > last && k.t < e.t).length; if (gap >= 25 && gk > 1 && !all.some((x) => !kept.has(x) && x.t > last && x.t < e.t)) quiet.push({ e, gap, gk }); last = Math.max(last, e.t); } /* never "quiet" over something that was left out */
  const calm = new Map(quiet.sort((x, y) => y.gap - x.gap).slice(0, Math.min(room.grinds, Math.max(0, Math.floor(left / VO_SEC.grind)))).map((q) => [q.e, q]));
  for (const e of ev) if (kept.has(e)) { const q = calm.get(e); if (q) add('grind', e.t - 0.02, { span: dsec(q.gap), n: q.gk }); add(e.kind, e.t, e.v); }
  for (const kind of ['capN', 'best', 'ouch', 'ouchR', 'lobby']) for (const e of late) if (e.kind === kind && kept.has(e)) add(kind, e.t, e.v);
  const cnt = (a) => { const n = shipsOnly(a); return n + (n === 1 ? ' ship' : ' ships'); }; add(roam ? 'tallyR' : 'tally', D.end, { kn: cnt(N.wins), k: voIsk(N.iskK), ln: shipsOnly(N.losses), l: voIsk(N.iskL) }); if (!roam) add('end', D.end); add('bye', D.end); /* a roam reads these pilots only: no verdict on the fight */
  return out;
}
const VO_FUN = { capA: 0.9, grind: 0.7, capB: 0.7, runA: 0.65, ouch: 0.4, runB: 0.4, best: 0.3, joinB: 0.2, lobby: 0.2, joinA: 0.15 }; /* how often a moment of this kind is worth a joke at all */
function voScript(who) { /* the beats in a presenter's words: [{ t, s: [sentences] }]; no line twice while there are others, and a fight always gets the same words */
  const L = PRESENTERS[who], rnd = seeded((D.T0 | 0) ^ (D.K.length * 2654435761)), used = new Set(), had = {};
  const pick = (a, more) => { const ok = a.filter((x) => more || x[0] !== '+'), f = ok.filter((x) => !used.has(x)), r = f.length ? f : ok, x = r[Math.floor(rnd() * r.length)]; used.add(x); return x; }, an = (s) => (/^[aeiou]/i.test(s) ? 'an ' : 'a ') + s;
  const parts = (x) => x.replace(/([.!?])\s+/g, '$1\n').split('\n');
  const said = voBeats().map(({ kind, t, v }) => {
    const line = pick(kind === 'end' ? L.end.find((x) => N.eff >= x[0])[1] : L[kind], had[kind]).replace(/^\+/, '').replace(/\[(.*?)\]/g, v.p ? '$1' : ''), w = Object.assign(v.ship ? { aship: an(v.ship), Aship: an(v.ship)[0].toUpperCase() + an(v.ship).slice(1) } : {}, v);
    const s = parts(line).map((x) => { const y = x.replace(/\{(\w+)\}/g, (m, k) => (w[k] === undefined ? m : String(w[k]))); return y[0].toUpperCase() + y.slice(1); });
    had[kind] = true; return { kind, t, s };
  });
  /* the jokes: only where the moment is worth one, never two in a row, one for each kind of beat. A quiet report may have none. b.j: the sentence where the joke starts, for the pause before it */
  const turn = Math.floor(D.T0 / 86400) + 3 * Math.floor((D.T0 % 86400) / 10800); /* the jokes take turns, by day and time of day: two evenings in a row never share one, other fights seldom do */
  const cap = said.some((b) => /^cap[AB]$/.test(b.kind)), max = Math.min(L.jokes - (rnd() < 0.4 ? 1 : 0), said.length <= 7 ? +cap : said.length <= 11 ? 1 : 3), on = new Set(); /* four evenings in ten: one fewer */
  const spots = said.map((b, i) => [i, VO_FUN[b.kind] || 0, rnd()]).filter(([i, w, r]) => r < w && L.aside[said[i].kind]).sort((a, b) => b[1] - a[1] || a[2] - b[2]);
  for (const [i] of spots) { if (on.size >= max || on.has(i - 1) || on.has(i + 1) || [...on].some((j) => said[j].kind === said[i].kind)) continue; on.add(i); const l = L.aside[said[i].kind]; said[i].j = said[i].s.length; said[i].s.push(...parts(l[turn % l.length])); }
  return said;
}
/* how the voice must say it: system codes letter by letter, EVE's short words, times */
function voSay(s) {
  for (const n of (D.sys || []).filter((x) => /\d|-/.test(x)).sort((a, b) => b.length - a.length)) s = s.split(n).join(n.toUpperCase().split('-').map((x) => x.split('').join(' ')).join(' dash '));
  return s.replace(/\bo7\b/gi, 'oh seven').replace(/\bSRP\b/g, 'S R P').replace(/\bFC\b/g, 'fleet commander').replace(/\bISK\b/g, 'isk').replace(/\b(\d\d):(\d\d)\b/g, (m, h, x) => +h + (x === '00' ? ' hundred' : x[0] === '0' ? ' oh ' + x[1] : ' ' + x));
}
/* every presenter's words for this report, as the voice maker reads them (tools/voice) */
const voWords = () => ({ v: 1, words: Object.fromEntries(Object.keys(PRESENTERS).map((who) => [who, voScript(who).map((b) => ({ kind: b.kind, t: b.t, s: b.s.map(voSay), j: b.j }))])) });
/* ---------- the voice ---------- */
const WORDS_ON = /[?&]words=1\b/.test(location.search); /* read now: the address becomes a short link once the report is there */
const VOICE_ON = /[?&]listen=1\b/.test(location.search); /* the presenters' own voices are not built in yet; the phone's voices were turned down, so Listen shows only when asked for in the address */
const VO = { on: false, open: false, b: 0, s: 0, run: 0, go: 0, script: null, follow: true, gap: 1, bad: 0, u: null, lock: null, cfg: { who: 'jarvis', speed: 1, voice: {} } }, SYN = window.speechSynthesis;
try { const o = JSON.parse(localStorage.getItem('nbo.presenter') || '{}'); if (PRESENTERS[o.who]) VO.cfg.who = o.who; if (o.speed >= 0.7 && o.speed <= 1.4) VO.cfg.speed = o.speed; if (o.voice && typeof o.voice === 'object') VO.cfg.voice = o.voice; } catch (_) { /* no storage */ }
const voSave = () => { try { localStorage.setItem('nbo.presenter', JSON.stringify(VO.cfg)); } catch (_) { /* no storage */ } };
const voVoices = () => { try { return SYN.getVoices().filter((v) => /^en/i.test(v.lang)); } catch (_) { return []; } };
const HE = /\b(daniel|arthur|oliver|james|ryan|george|alfie|thomas|aaron|alex|fred|gordon|rishi|guy|david|mark|christopher|eric|brian)\b/i, SHE = /\b(serena|hazel|libby|sonia|kate|samantha|victoria|ava|martha|stephanie|karen|moira|tessa|zira|susan|jenny|aria|allison|fiona|maisie)\b/i;
function voBest(who) { /* the pilot's own choice, else the best English voice on this device for the presenter */
  const L = PRESENTERS[who], vs = voVoices(), own = vs.find((v) => v.voiceURI === VO.cfg.voice[who]); if (own) return own;
  const isShe = (v) => SHE.test(v.name) || /female/i.test(v.name), isHe = (v) => !isShe(v) && (HE.test(v.name) || /\bmale\b/i.test(v.name));
  const score = (v) => ((L.male ? isHe(v) : isShe(v)) ? 8 : (L.male ? isShe(v) : isHe(v)) ? -8 : 0) + (/^en[-_]GB/i.test(v.lang) ? 4 : /^en[-_](US|IE|AU)/i.test(v.lang) ? 1 : 0) + (/natural|premium|enhanced|neural|google/i.test(v.name) ? 3 : 0) - (/compact|espeak|eloquence|novelty/i.test(v.name + v.voiceURI) ? 3 : 0);
  return vs.map((v) => [score(v), v]).sort((a, b) => b[0] - a[0]).map((x) => x[1])[0] || null;
}
function voBusy(text, f) { /* the voice is on its way: the bird in its ring of runes, in the player. f: how much is done, 0 to 1, when that is known; no text: it is here */
  const w = $('voWait'), r = w.firstElementChild, svg = r.firstElementChild; w.hidden = !text; $('voText').hidden = !!text; $('vo').classList.toggle('wait', !!text); if (!text) return;
  if (!svg.childElementCount) svg.innerHTML = runeRing('', LD_RUNES.filter((_, i) => i % 2 === 0)); if ($('voWaitT').textContent !== text) $('voWaitT').textContent = text;
  const known = f !== undefined; r.classList.toggle('any', !known); const arc = svg.querySelector('.arc'); if (known) arc.setAttribute('stroke-dasharray', (100 * Math.max(0.03, Math.min(1, f))).toFixed(1) + ' 100'); else arc.removeAttribute('stroke-dasharray');
}
function voStep() { /* one sentence at a time, and the pauses are ours: phones cut long texts off */
  const run = ++VO.run, beat = VO.script[VO.b]; voBusy(''); if (!beat) { VO.b = VO.s = 0; voPause(); $('voText').textContent = 'That was the report. Listen again, or try another presenter.'; return; }
  const L = PRESENTERS[VO.cfg.who], say = voSay(beat.s[VO.s]), u = new SpeechSynthesisUtterance(say), v = voBest(VO.cfg.who), rate = L.rate * VO.cfg.speed; let done = false, begun = false, t = 0;
  if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-GB'; u.rate = rate; u.pitch = L.pitch; $('voText').innerHTML = beat.s.map((x, i) => '<span' + (i === VO.s ? ' class="now"' : '') + '>' + E(x) + '</span>').join(' '); if (!VO.s) voFollow(beat.t);
  const next = (ok) => { if (done || run !== VO.run) return; done = true; clearTimeout(t); if (ok) VO.bad = 0; else if (++VO.bad >= 2) { VO.bad = 0; voPause(); $('voText').textContent = 'This browser would not speak. Press Listen again, or choose another voice.'; return; }
    const end = ++VO.s >= beat.s.length; if (end) { VO.b++; VO.s = 0; } setTimeout(() => { if (run === VO.run && VO.on) voStep(); }, (end ? 750 : 260) * VO.gap); };
  u.onstart = () => { begun = true; if (run === VO.run) voBusy(''); }; setTimeout(() => { if (!done && !begun && run === VO.run) voBusy(L.name + ' is getting ready'); }, 400); u.onend = () => next(true); u.onerror = () => next(false);
  document.body.style.setProperty('--vo', $('vo').offsetHeight + 'px');
  t = setTimeout(() => { if (done || run !== VO.run) return; if (document.hidden) { voPause(); $('voText').textContent = 'Paused while the screen was off.'; return; } SYN.cancel(); next(false); }, 5000 + say.length * 170 / rate); /* some phones forget to say that they are done */
  setTimeout(() => { if (!done && !begun && run === VO.run && !SYN.speaking && !SYN.pending) SYN.speak(u); }, 1200); /* some drop what comes right after a stop */
  VO.u = u; SYN.speak(u); /* kept in VO: a browser may otherwise throw it away while it speaks */
}
function voFollow(t) { /* The hunt's replay goes to the moment that is told, until the pilot takes it over */
  if (!LOOK.hunt || !VO.follow || !$('hlane') || S.playing) return;
  const no = ++VO.go, from = Math.min(S.P, HL.b), to = t < 0 ? HL.a : t >= N.t1 ? D.end : Math.max(HL.a, Math.min(HL.b, t)), t0 = performance.now(), ms = t < 0 || matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 900;
  const step = (now) => { if (no !== VO.go || !VO.follow || S.playing || !LOOK.hunt) return; const x = ms ? Math.min(1, Math.max(0, (now - t0) / ms)) : 1; S.P = x === 1 ? to : from + (Math.min(to, HL.b) - from) * x; huntDraw(); if (x < 1) requestAnimationFrame(step); }; step(t0);
}
function voStart(again) {
  if (!SYN || !D || !D.K.length) return; if (S.playing) setPlaying(false);
  if (again || !VO.script) { VO.b = VO.s = 0; VO.follow = true; } VO.script = voScript(VO.cfg.who); VO.on = true; VO.open = true; VO.bad = 0;
  if (SYN.speaking || SYN.pending) SYN.cancel(); voDraw(); voStep(); /* straight from the press: iPhones allow the first word only then */
  if (LOOK.hunt && $('hplay') && !VO.b) $('hplay').scrollIntoView({ block: 'start' });
  voLock();
}
function voLock() { /* the screen stays on while it reads */
  if (navigator.wakeLock && !VO.lock) navigator.wakeLock.request('screen').then((l) => { VO.lock = l; if (!VO.on) voUnlock(); }).catch(() => { /* the screen may go dark, then */ });
}
function voUnlock() { const l = VO.lock; VO.lock = null; if (l) l.release().catch(() => { /* gone already */ }); }
function voPause() { VO.on = false; VO.run++; voBusy(''); if (SYN) SYN.cancel(); voUnlock(); voDraw(); }
function voClose() { VO.open = false; VO.script = null; VO.b = VO.s = 0; voPause(); }
function voDraw() {
  $('vo').hidden = !VO.open; document.body.classList.toggle('voice-on', VO.open); $('voPlay').textContent = VO.on ? 'Pause' : VO.b || VO.s ? 'Carry on' : 'Listen'; $('voBack').hidden = !(VO.b || VO.s);
  for (const b of document.querySelectorAll('[data-who]')) b.setAttribute('aria-pressed', String(b.dataset.who === VO.cfg.who));
}
function voFill() { /* the voices this device has */
  const sel = $('voVoice'), vs = voVoices(), cur = voBest(VO.cfg.who); sel.textContent = ''; const opt = (v, n) => { const o = document.createElement('option'); o.value = v; o.textContent = n; sel.append(o); };
  if (!vs.length) opt('', 'The voice of this device'); for (const v of vs) opt(v.voiceURI, v.name + ' (' + v.lang + ')'); if (cur) sel.value = cur.voiceURI; $('voSpeed').value = VO.cfg.speed;
}
function voReady() { /* another report, or a group moved: what was being read is no longer true */
  if (VO.open) voClose();
  if (WORDS_ON) { const w = $('voWords') || document.body.appendChild(Object.assign(document.createElement('pre'), { id: 'voWords' })); w.textContent = JSON.stringify(voWords()); } /* for the voice maker */
  document.body.classList.toggle('no-voice', !VOICE_ON || !SYN || !window.SpeechSynthesisUtterance || !D.K.length || !!D.neutral || !(N.losses.length || N.wins.some((k) => k.at.some((x) => !x.foe)))); /* a fight without us: "we" would be wrong */
}
function bindVoice() {
  document.body.classList.add('no-voice'); /* until there is a report to read */
  $('voWho').innerHTML = Object.entries(PRESENTERS).map(([k, x]) => '<button type="button" data-who="' + k + '">' + E(x.name) + '</button>').join('');
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-listen]'); if (b) voStart(true); });
  $('voPlay').addEventListener('click', () => (VO.on ? voPause() : voStart())); $('voBack').addEventListener('click', () => voStart(true)); $('voX').addEventListener('click', voClose);
  $('voWho').addEventListener('click', (e) => { const b = e.target.closest('[data-who]'); if (!b || b.dataset.who === VO.cfg.who) return; VO.cfg.who = b.dataset.who; voSave(); voFill(); VO.s = 0; if (VO.on) { VO.run++; voStart(); } else { voDraw(); $('voText').textContent = PRESENTERS[VO.cfg.who].name + ' is ready.'; } }); /* the other one goes on from the same moment */
  $('voSet').addEventListener('click', () => { const m = $('voMore'); m.hidden = !m.hidden; $('voSet').setAttribute('aria-expanded', String(!m.hidden)); if (!m.hidden) voFill(); });
  $('voVoice').addEventListener('change', () => { VO.cfg.voice[VO.cfg.who] = $('voVoice').value; voSave(); if (VO.on) { VO.run++; voStart(); } }); $('voSpeed').addEventListener('change', () => { VO.cfg.speed = +$('voSpeed').value; voSave(); if (VO.on) { VO.run++; voStart(); } });
  if (SYN) { voVoices(); if (SYN.addEventListener) SYN.addEventListener('voiceschanged', () => { if (!$('voMore').hidden) voFill(); }); } document.addEventListener('visibilitychange', () => { if (!document.hidden && VO.on) { VO.lock = null; voLock(); } }); window.addEventListener('pagehide', () => { if (VO.on) voPause(); });
}
