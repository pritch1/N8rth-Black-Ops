/* The report read aloud, in both looks: the beats of the fight, the words of the five presenters, the recordings of them that our server keeps, and the player at the bottom of the screen. */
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
/* every presenter's words for this report, as the voice maker reads them (tools/voice): s = how to say it, w = how to write it */
const voWords = () => ({ v: 2, words: Object.fromEntries(Object.keys(PRESENTERS).map((who) => [who, voScript(who).map((b) => ({ kind: b.kind, t: b.t, s: b.s.map(voSay), w: b.s, j: b.j }))])) });
async function voKey() { /* a recording is found by the number of every kill it tells and the side each one is on. One kill more, or a group moved to the other side, and it no longer fits */
  const t = ['1', D.kind === 'roam' ? 'roam' : '', landed() ? Math.round(N.arrive * 60) : '', D.K.map((k) => k.id + String(k.v).toLowerCase()).sort().join()].join('|');
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 32);
}
/* ---------- the recordings ---------- */
const voUrl = () => (CFG.intelUrl || '').replace(/\/$/, '') + '/api/v1/voice/';
const WORDS_ON = /[?&]words=1\b/.test(location.search); /* read now: the address becomes a short link once the report is there */
const VO = { on: false, open: false, ask: 0, key: '', have: null, who: '', line: [], n: -1, from: null, go: 0, raf: 0, late: 0, follow: true, lock: null, a: null, cfg: { who: 'jarvis', speed: 1 } }, VO_SPEEDS = [1, 1.15, 1.3, 0.9];
try { const o = JSON.parse(localStorage.getItem('nbo.presenter') || '{}'); if (PRESENTERS[o.who]) VO.cfg.who = o.who; if (VO_SPEEDS.includes(o.speed)) VO.cfg.speed = o.speed; } catch (_) { /* no storage */ }
const voSave = () => { try { localStorage.setItem('nbo.presenter', JSON.stringify(VO.cfg)); } catch (_) { /* no storage */ } };
const voHas = () => (VO.have ? Object.keys(PRESENTERS).filter((w) => VO.have[w]) : []), voNow = () => (VO.have && VO.have[VO.cfg.who] ? VO.cfg.who : voHas()[0]);
async function voFind() { /* has anybody recorded this report? Asked after it stands on the page; without an answer there is simply no Listen */
  const no = ++VO.ask, d = D; let key = '', v = null; if (d.demo || !d.K.length || !window.crypto || !crypto.subtle) return;
  try { key = await voKey(); v = (await jget(voUrl() + key, {}, 15000)).voices; } catch (_) { /* then without */ }
  if (no !== VO.ask || d !== D) return; if (WORDS_ON && $('voWords')) $('voWords').textContent = JSON.stringify(Object.assign({ key }, voWords())); /* the maker files the recording under this */
  VO.key = key; VO.have = v && typeof v === 'object' ? v : null; if (!voHas().length) VO.have = null; document.body.classList.toggle('no-voice', !VO.have); if (VO.have) voDraw();
}
function voReady() { /* another report, or a group moved: what was being read is no longer true */
  if (VO.open) voClose(); VO.ask++; VO.have = null; VO.who = ''; document.body.classList.add('no-voice');
  if (WORDS_ON) { const w = $('voWords') || document.body.appendChild(Object.assign(document.createElement('pre'), { id: 'voWords' })); w.textContent = JSON.stringify(voWords()); } /* for the voice maker */
  voFind();
}
/* ---------- the player ---------- */
function voBusy(text, f) { /* the voice is on its way: the bird in its ring of runes, in the player. f: how much is done, 0 to 1, when that is known; no text: it is here */
  const w = $('voWait'), r = w.firstElementChild, svg = r.firstElementChild; w.hidden = !text; $('voText').hidden = !!text; $('vo').classList.toggle('wait', !!text); if (!text) return;
  if (!svg.childElementCount) svg.innerHTML = runeRing('', LD_RUNES.filter((_, i) => i % 2 === 0)); if ($('voWaitT').textContent !== text) $('voWaitT').textContent = text;
  const known = f !== undefined; r.classList.toggle('any', !known); const arc = svg.querySelector('.arc'); if (known) arc.setAttribute('stroke-dasharray', (100 * Math.max(0.03, Math.min(1, f))).toFixed(1) + ' 100'); else arc.removeAttribute('stroke-dasharray');
}
function voLoad(who) { /* the sentences with their times, and the sound */
  const v = VO.have[who], src = voUrl() + VO.key + '/' + who + '.mp3?m=' + v.m; VO.who = who; VO.n = -1;
  VO.line = v.b.flatMap(([t, l], b) => l.map((x, s) => ({ b, s, t, a: x[1], z: x[2], l }))); if (VO.a.src !== src) VO.a.src = src;
}
function voSeek(sec) { VO.from = sec; try { VO.a.currentTime = sec; } catch (_) { /* some phones cannot before the sound is there: voThere does it then */ } }
function voThere() { VO.a.playbackRate = VO.cfg.speed; if (VO.from !== null && Math.abs(VO.a.currentTime - VO.from) > 0.3) try { VO.a.currentTime = VO.from; } catch (_) { /* from where it is, then */ } }
function voStart(again) {
  const who = voNow(); if (!who) return; if (S.playing) setPlaying(false); const at = !again && VO.line[VO.n] ? VO.line[VO.n].b : 0;
  if (VO.who !== who) { voLoad(who); const l = VO.line.find((x) => x.b >= at); voSeek(l ? l.a : 0); } else if (again || VO.a.ended) voSeek(0); /* another presenter goes on from the same moment: they all tell the same ones */
  if (again) VO.follow = true; VO.on = true; VO.open = true; VO.a.playbackRate = VO.cfg.speed; voLate(); const p = VO.a.play(); if (p) p.catch((e) => { if (VO.on && e.name !== 'AbortError') voFail(); }); /* straight from the press: phones allow a sound only then */
  voDraw(); voTick(); if (again && LOOK.hunt && $('hplay')) $('hplay').scrollIntoView({ block: 'start' }); voLock(); voCard();
}
function voLate() { clearTimeout(VO.late); VO.late = setTimeout(() => { if (VO.on && VO.a.readyState < 3) voBusy(PRESENTERS[VO.who].name + ' is on the way'); }, 350); } /* only when it takes a moment */
function voFail() { voPause(); $('voText').textContent = 'The recording did not come through. Press Listen to try again.'; VO.who = ''; VO.n = -1; VO.a.removeAttribute('src'); }
function voTick() { /* which sentence is being said: light it, and take the replay along when the story moves on */
  cancelAnimationFrame(VO.raf); if (!VO.open || !VO.line.length) return; const t = VO.a.currentTime + 0.05; let n = -1; if (VO.from === null || Math.abs(VO.a.currentTime - VO.from) < 1.5) { VO.from = null; for (let i = 0; i < VO.line.length && VO.line[i].a <= t; i++) n = i; if (n < 0) n = 0; }
  if (n >= 0 && n !== VO.n) { const was = VO.line[VO.n], x = VO.line[n]; VO.n = n; $('voText').innerHTML = x.l.map((y, i) => '<span' + (i === x.s ? ' class="now"' : '') + '>' + E(y[0]) + '</span>').join(' '); if (!was || was.b !== x.b) voFollow(x.t); document.body.style.setProperty('--vo', $('vo').offsetHeight + 'px'); }
  if (VO.on) VO.raf = requestAnimationFrame(voTick);
}
function voFollow(t) { /* The hunt's replay goes to the moment that is told, until the pilot takes it over */
  if (!LOOK.hunt || !VO.follow || !$('hlane') || S.playing) return;
  const no = ++VO.go, from = Math.min(S.P, HL.b), to = t < 0 ? HL.a : t >= N.t1 ? D.end : Math.max(HL.a, Math.min(HL.b, t)), t0 = performance.now(), ms = t < 0 || matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 900;
  const step = (now) => { if (no !== VO.go || !VO.follow || S.playing || !LOOK.hunt) return; const x = ms ? Math.min(1, Math.max(0, (now - t0) / ms)) : 1; S.P = x === 1 ? to : from + (Math.min(to, HL.b) - from) * x; huntDraw(); if (x < 1) requestAnimationFrame(step); }; step(t0);
}
function voLock() { /* the screen stays on while it reads; with the screen off the sound goes on */
  if (navigator.wakeLock && !VO.lock) navigator.wakeLock.request('screen').then((l) => { VO.lock = l; l.addEventListener('release', () => { if (VO.lock === l) VO.lock = null; }); if (!VO.on) voUnlock(); }).catch(() => { /* the screen may go dark, then */ });
}
function voUnlock() { const l = VO.lock; VO.lock = null; if (l) l.release().catch(() => { /* gone already */ }); }
function voCard() { /* what the lock screen of a phone shows, with its own Play and Pause */
  const m = navigator.mediaSession; if (!m || !window.MediaMetadata) return; m.metadata = new MediaMetadata({ title: 'Battle report, ' + (D.sys[0] || ''), artist: PRESENTERS[VO.who].name, album: 'NØRTH-BLACK-OPS' });
  try { m.setActionHandler('play', () => voStart()); m.setActionHandler('pause', voPause); } catch (_) { /* not on this phone */ }
}
function voPause() { VO.on = false; clearTimeout(VO.late); cancelAnimationFrame(VO.raf); VO.a.pause(); voBusy(''); voUnlock(); voDraw(); }
function voClose() { VO.open = false; VO.on = false; voSeek(0); VO.n = -1; voPause(); }
function voDraw() {
  const has = voHas(), now = voNow(), key = has.join(); $('vo').hidden = !VO.open; document.body.classList.toggle('voice-on', VO.open); $('voPlay').textContent = VO.on ? 'Pause' : VO.n > 0 ? 'Carry on' : 'Listen'; $('voBack').hidden = !(VO.n > 0); $('voSpeed').textContent = 'Speed ' + VO.cfg.speed + 'x';
  if ($('voWho').dataset.has !== key) { $('voWho').dataset.has = key; $('voWho').innerHTML = has.map((k) => '<button type="button" data-who="' + k + '">' + E(PRESENTERS[k].name) + '</button>').join(''); } /* only who has read this report */
  $('voWho').hidden = has.length < 2; for (const b of $('voWho').querySelectorAll('[data-who]')) b.setAttribute('aria-pressed', String(b.dataset.who === now)); document.body.style.setProperty('--vo', $('vo').offsetHeight + 'px');
}
function bindVoice() {
  document.body.classList.add('no-voice'); /* until there is a recording */ VO.a = new Audio(); VO.a.preload = 'none'; const a = VO.a;
  a.addEventListener('loadedmetadata', voThere); a.addEventListener('playing', () => { clearTimeout(VO.late); if (VO.on) voBusy(''); }); a.addEventListener('waiting', () => { if (VO.on) voLate(); }); a.addEventListener('error', () => { if (VO.on && a.getAttribute('src')) voFail(); });
  a.addEventListener('pause', () => { if (VO.on && !a.ended && !a.seeking) voPause(); }); /* a call, or the headphones came out */
  a.addEventListener('ended', () => { VO.on = false; VO.n = 0; voPause(); VO.n = -1; $('voText').textContent = 'That was the report. Listen again' + (voHas().length > 1 ? ', or try another presenter.' : '.'); voDraw(); });
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-listen]'); if (b) voStart(true); });
  $('voPlay').addEventListener('click', () => (VO.on ? voPause() : voStart())); $('voBack').addEventListener('click', () => voStart(true)); $('voX').addEventListener('click', voClose);
  $('voWho').addEventListener('click', (e) => { const b = e.target.closest('[data-who]'); if (!b || b.dataset.who === voNow()) return; VO.cfg.who = b.dataset.who; voSave(); if (VO.on) voStart(); else { voDraw(); $('voText').textContent = PRESENTERS[VO.cfg.who].name + ' is ready.'; } });
  $('voSpeed').addEventListener('click', () => { VO.cfg.speed = VO_SPEEDS[(VO_SPEEDS.indexOf(VO.cfg.speed) + 1) % VO_SPEEDS.length]; voSave(); a.playbackRate = VO.cfg.speed; voDraw(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && VO.on) { voLock(); voTick(); } }); window.addEventListener('pagehide', () => { if (VO.on) voPause(); });
}
