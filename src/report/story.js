/* The story told in words. */
/* ---------- 0.17.53: story time. Template text only, picked with a fixed seed so a link always reads the same. ---------- */
const ST = {
  open: ['Curious capsuleers, o/ Local was quiet in {sys} at {t}. Then it wasn\'t.', 'Another night, another Black Ops roam, and somehow nobody was AFK. {sys}, {t}.', 'o/ local. We show up in {sys} at {t} and immediately start making friends.'],
  bye: ['gf local, all round.', 'gf local boys!', 'Back to the lobby.', 'o7', 'RIP to everyone who bought the ship.'],
  eff: [[75, 'Local went very quiet.'], [55, 'A good night\'s work.'], [45, 'A proper brawl, nobody gets the high ground.'], [0, 'We have had better nights. We will not be discussing this in the lobby.']],
  ours: ['{p}, o7. You will be remembered, mostly as a lossmail.', '{p} says it was lag. It is always lag.'], theirs: ['{p} will be explaining that one to the corp.', '{p} did not, in the end, get away with it.'],
  winb: ['The tide turns, and fast.', 'Then it all goes our way at once.'], lostb: ['It goes wrong, and fast.', 'Somebody blinks and the fleet melts.'], winEnd: ['Somebody\'s FC on the other side is typing a very long apology.', 'Zerg tears are the sweetest tears.'], lostEnd: ['Our FC is composing a very long message to fleet chat.', 'Lesson learned. Probably.']
};
function seeded(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function buildStory() {
  const rnd = seeded((D.T0 | 0) ^ (D.K.length * 2654435761)), pick = (a) => a[Math.floor(rnd() * a.length)], fill = (t, o) => t.replace(/\{(\w+)\}/g, (m, k) => (o[k] == null ? m : o[k]));
  const K = D.K.slice().sort((a, b) => a.t - b.t), sys = (i) => E(D.sys[i] || '?'), pn = (k) => E(k.vn || 'a pilot'), sh = (k) => E(k.ship), tot = iskS, eff = N.eff;
  if (!K.length) return null;
  const short = !!D.roam || K.length < 25, cm = D.cm.out.slice(), parts = [];
  const opener = fill(pick(ST.open), { sys: sys(K[0].s), t: clk(K[0].t) });
  const f = K[0], first = 'First blood goes to ' + (f.v === 'A' ? 'them' : f.v === 'B' ? 'us' : 'a third party') + ': ' + sh(f) + ' (' + pn(f) + ') at ' + clk(f.t) + '.' + (f.v === 'A' ? ' Apparently we were the bait.' : '');
  const effLine = ST.eff.find((x) => eff >= x[0])[1], bye = pick(ST.bye), bye2 = pick(ST.bye.filter((x) => x !== bye));
  const tally = tot(N.iskK) + ' destroyed (' + N.wins.length + ' ships), ' + tot(N.iskL) + ' lost (' + N.losses.length + '), ' + eff + '% win. ' + effLine;
  const best = N.best, ouch = N.ouch, foot = bye + ' ' + bye2 + ' Fly safe!';
  const bestL = best ? sh(best) + ' (' + pn(best) + ', ' + tot(best.isk) + ') was the kill of the night' + (natk(best) >= 10 ? ', with ' + natk(best) + ' pilots on it' : '') + '. ' + fill(pick(ST.theirs), { p: pn(best) }) : '';
  const ouchL = ouch ? 'Our biggest bill: ' + sh(ouch) + ' (' + pn(ouch) + ', ' + tot(ouch.isk) + '). ' + fill(pick(ST.ours), { p: pn(ouch) }) : '';
  const bur0 = cm.filter((c) => c.sl).sort((a, b) => b.isk - a.isk)[0], caps = cm.filter((c) => c.cls === 'cap' && c.k), capL = caps.length ? caps.length + ' capital' + (caps.length === 1 ? '' : 's') + ' went down (' + caps.filter((c) => c.k.v === 'A').length + ' ours).' : '';
  const midB = bur0 ? bur0.tier + ': ' + bur0.sl.length + ' ships, ' + tot(bur0.isk) + ', ' + dsec(bur0.span) + ' (from ' + clk(bur0.sl[0].t) + ').' : '';
  /* 0.17.57: the short version for Discord (2000 character limit): opener, the biggest swing, capitals, kill of the night, our biggest bill, the tally */
  const une = (x) => x.replace(/&(amp|lt|gt|quot|#39);/g, (m, k) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[k])); /* 0.17.60: plain text, not page markup */
  let bits = [opener + ' ' + first, [midB, capL].filter(Boolean).join(' '), bestL, ouchL, tally + ' ' + foot].filter(Boolean).map(une);
  const head = '**' + $('heroH').textContent + '** · ' + dayTxt(), mk = () => head + '\n' + bits.join('\n');
  for (const drop of [3, 1, 2]) { if (mk().length <= 1500) break; bits = bits.filter((x, i) => !(i === drop && bits.length > 2)); } /* long ones lose our bill first */
  let brief = mk(); if (brief.length > 1500) brief = brief.slice(0, 1490).replace(/\s+\S*$/, '') + '… Fly safe!';
  if (short) { const bur = bur0;
    const mid = bur ? 'At ' + clk(bur.sl[0].t) + ' ' + (bur.sd === 'B' ? fill(pick(ST.winb), {}) : fill(pick(ST.lostb), {})) + ' ' + bur.sl.length + ' ships, ' + tot(bur.isk) + ', ' + dsec(bur.span) + '. ' : '';
    return { short: true, brief, parts: [{ p: opener + ' ' + first }, { p: mid + bestL + ' ' + ouchL }, { p: tally + ' ' + foot }] }; }
  parts.push({ h: 'The opening (' + clk(K[0].t) + ')', p: opener + ' ' + first });
  const items = [];
  for (const c of cm) { if (c.cls === 'cap' && c.k) items.push({ t: c.t, h: c.k.v === 'A' ? sh(c.k) + ', o7' : sh(c.k) + ' down', p: c.k.v === 'A' ? sh(c.k) + ' (' + pn(c.k) + ') goes pop, ' + tot(c.k.isk) + ' at ' + clk(c.k.t) + '. ' + fill(pick(ST.ours), { p: pn(c.k) }) : sh(c.k) + ' (' + pn(c.k) + ') is down, ' + tot(c.k.isk) + ' at ' + clk(c.k.t) + '. gf.' });
    else if (c.sl) { const win = c.sd === 'B', sl = c.sl, lines = sl.slice(0, 8).map((k) => sh(k) + ' (' + pn(k) + '), ' + tot(k.isk) + '.').join(' ') + (sl.length > 8 ? ' And ' + (sl.length - 8) + ' more.' : '');
      items.push({ t: c.t, h: c.tier + ' (' + sl.length + (win ? ' ships in ' : ' lost in ') + dsec(c.span) + ')', p: (win ? fill(pick(ST.winb), {}) : fill(pick(ST.lostb), {})) + ' ' + lines + ' ' + sl.length + ' ships, ' + tot(c.isk) + ', ' + dsec(c.span) + '. ' + (win ? fill(pick(ST.winEnd), {}) : fill(pick(ST.lostEnd), {})) }); }
    else if (c.cls === 'move') { const nx = K.filter((k) => k.s === c.to && k.t >= c.k0.t).slice(0, 12).sort((a, b) => b.isk - a.isk)[0];
      items.push({ t: c.t, h: 'On the move', p: 'The fight spills from ' + sys(c.from) + ' to ' + sys(c.to) + ', ' + c.n + ' kills in the new system, first at ' + clk(c.k0.t) + '.' + (nx ? ' ' + (natk(nx) >= 10 ? natk(nx) + ' pilots' : 'A few pilots') + ' go after ' + sh(nx) + ' (' + pn(nx) + ', ' + tot(nx.isk) + ').' : '') }); } }
  for (const g of D.G) if (g.n >= 3 && g.first > 1.5 && g.first < 1e8 && g.side !== 'C') items.push({ t: g.first, h: E(g.name) + (g.side === 'A' ? ' arrive' : ' join'), p: E(g.name) + ' (+' + g.pil.size + ' pilots) ' + (g.side === 'A' ? 'arrive to help at ' : 'join them at ') + clk(g.first) + '.' + (g.side === 'B' ? ' The blob grows.' : ' Friends are good.') });
  items.sort((a, b) => a.t - b.t); let last = K[0].t; const cut = items.slice(0, 14);
  for (const it of cut) { if (it.t - last >= 25) { const gk = K.filter((k) => k.t > last && k.t < it.t); if (gk.length) parts.push({ sg: 1, p: 'From ' + clk(last) + ' to ' + clk(it.t) + ' it is a slow grind: ' + gk.length + ' kill' + (gk.length === 1 ? '' : 's') + ', ' + tot(gk.reduce((t, k) => t + k.isk, 0)) + '.' }); } parts.push({ h: it.h, p: it.p }); last = it.t; }
  parts.push({ h: 'Last orders', p: bestL + ' ' + ouchL + ' ' + tally + ' ' + foot });
  return { short: false, brief, parts };
}
function renderStory() {
  const box = $('stBox'), on = V.story; $('stTog').textContent = 'Long story: ' + (on ? 'on' : 'off'); $('stTog').classList.toggle('on', on); $('stTog').setAttribute('aria-pressed', on ? 'true' : 'false');
  if (!D.cm) D.cm = buildCm(); const st = buildStory(); const bb = $('stBrief'); if (bb) bb.textContent = st ? st.brief.replace(/\*\*/g, '') : '';
  if (!on || !st) { box.textContent = ''; return; }
  box.innerHTML = st.parts.map((x) => '<div class="stp' + (x.sg ? ' sg' : '') + '">' + (x.h ? '<h3>' + x.h + '</h3>' : '') + '<p>' + x.p + '</p></div>').join('');
}
