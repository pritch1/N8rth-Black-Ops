/* Share text, the Discord card and its picture, and copying. */
/* ---------- share ---------- */
const pageUrl = () => { /* the address to share: never one that spells out the fight. '' = there is none yet */
  const b = location.origin + location.pathname, src = cardSrcNow(); return D.demo || !src ? b : CODE ? b + '?r=' + CODE : bareRep(src) ? b + '?' + src : ''; };
function reportText() {
  const L = ['NØRTH-BLACK-OPS battle report' + (D.demo ? ' (DEMO)' : ''), mainSys() + ' · ' + dayTxt() + ' ' + spanTxt('-') + ' EVE', 'We destroyed ' + isk(N.iskK) + ' (' + ships(N.wins) + '), lost ' + isk(N.iskL) + ' (' + ships(N.losses) + '): ' + N.eff + '% win rate'];
  const first = N.best; if (first) L.push('Kill of the night: ' + first.ship + ' (' + isk(first.isk) + ')' + (first.fbx ? ', final blow ' + first.fbx.n : '') + (first.top ? ', top damage ' + first.top.n : ''));
  if (N.topDmg) L.push('Top damage: ' + N.topDmg.n + ' (' + N.topDmg.ship + ', ' + num(N.topDmg.dmg) + ')' + (N.spoon ? ' · Wooden spoon: ' + N.spoon.n : ''));
  if (D.fleet) { if (N.firstKill !== null && N.arrive !== null) L.push((D.demo || D.arriveReal ? 'Bridge: first kill ' + dur(N.firstKill - N.arrive) + ' after the first bridger landed' : 'First kill ' + dur(Math.max(0, N.firstKill - N.arrive)) + ' after Fleet up') + ' · '); L[L.length - 1] = (L[L.length - 1] || '').replace(/ · $/, '') + ' · ' + D.P.filter((p) => p.d === null).length + ' of ' + D.P.length + ' got out alive'; }
  if (pageUrl()) L.push('', pageUrl()); return L.join('\n');
}
function discordText(link) {
  const first = N.best; return '**NØRTH-BLACK-OPS** · **' + mainSys() + '**' + (D.demo ? ' (DEMO)' : '') + '\n🟦 Destroyed **' + isk(N.iskK) + '** · lost **' + isk(N.iskL) + '** · **' + N.eff + '%**' + (first ? '\n🏆 Kill of the night: **' + first.ship + '** (' + iskS(first.isk) + ')' : '') + (N.topDmg ? '\n🎯 Top damage: **' + N.topDmg.n + '**' : '') + '\n' + (link || pageUrl());
}
/* 0.17.35: a short link that Discord shows as a card. The relay builds the card from these numbers (no text) and EVE's names. */
const zkArg = (z) => (z.kill ? 'k' + z.kill : z.sys + '-' + new Date(z.t * 1000).toISOString().replace(/[-:T]/g, '').slice(0, 12));
function cardSrcNow() { /* 0.17.46: the card keeps &all=1 (kill-window links) and the sides moved by hand (&s=), as relay 0.17.15 allows; 0.17.104: &corp=1, our corporation alone (relay 0.17.32) */
  const q = new URLSearchParams(Q), z = parseZk(q.get('zk')), base = q.get('rep') ? 'rep=' + q.get('rep') : q.get('br') ? 'br=' + q.get('br') : q.get('roam') ? 'roam=' + q.get('roam') : z ? 'zk=' + zkArg(z) : ''; if (!base) return '';
  const sv = (q.get('s') || '').split(',').filter((x) => /^\d{5,12}:[ABC]$/.test(x)).slice(0, 60);
  return base + (q.get('br') && q.get('all') === '1' ? '&all=1' : '') + (sv.length ? '&s=' + sv.join(',') : '') + (D && D.corpView ? '&corp=1' : '');
}
function cardBody(src) {
  const c = new Map(); for (const k of D.K) c.set(k.s, (c.get(k.s) || 0) + 1); const top = [...c.entries()].sort((a, b) => b[1] - a[1])[0], mi = top ? top[0] : 0;
  const sys = [D.sysIds[mi], ...D.sysIds.filter((x, i) => i !== mi)].filter(Boolean).slice(0, 3), b = N.best;
  const lo = cardLoss(), pick = lo ? N.ouch : b; /* 0.17.51: our biggest loss beat theirs: the card text says so too (relay 0.17.16) */
  return { src, sys, t0: Math.round(D.T0), k: N.iskK, l: N.iskL, nk: N.wins.length, nl: N.losses.length, nd: D.K.length, best: pick && pick.sid ? { type: pick.sid, isk: pick.isk } : null, ...(lo ? { loss: true } : {}) };
}
const cardLoss = () => !!(N.ouch && N.ouch.sid && N.ouch.isk > (N.best ? N.best.isk : 0) && N.ouch.isk >= 100);
/* 0.17.35: the card picture (1200x630 JPEG), drawn here like the top of this page. Needs CCP's pictures to allow copying (CORS);
   if they do not, or anything fails, the card goes without it and Discord shows the ship picture instead. */
const loadPic = (src) => new Promise((ok) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.referrerPolicy = 'no-referrer'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; setTimeout(() => ok(null), 8000); });
function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
async function cardPicture() {
  try {
    const loss = cardLoss(), b = loss ? N.ouch : N.best, F = '"NBO Nord",sans-serif', [ship, logo] = await Promise.all([b && b.sid ? loadPic(IMG + '/types/' + (+b.sid) + '/render?size=1024') : null, loadPic(IMG + '/corporations/98335809/logo?size=128')]);
    try { await document.fonts.load('40px "NBO Nord"'); } catch (_) { /* fine */ }
    const c = document.createElement('canvas'); c.width = 1200; c.height = 630; const g = c.getContext('2d'), sp = (v) => { if ('letterSpacing' in g) g.letterSpacing = v; };
    let bg = g.createLinearGradient(0, 0, 0, 630); bg.addColorStop(0, '#0d1724'); bg.addColorStop(1, '#0a1019'); g.fillStyle = bg; g.fillRect(0, 0, 1200, 630);
    if (ship) { g.drawImage(ship, 540, -35, 700, 700); const f = g.createLinearGradient(0, 0, 1200, 0); for (const [o, a] of [[0, 1], [0.42, 1], [0.52, 0.85], [0.64, 0.35], [0.76, 0]]) f.addColorStop(o, 'rgba(11,19,32,' + a + ')'); g.fillStyle = f; g.fillRect(0, 0, 1200, 630); }
    if (logo) { g.save(); rrect(g, 52, 44, 58, 58, 12); g.clip(); g.drawImage(logo, 52, 44, 58, 58); g.restore(); }
    g.textBaseline = 'alphabetic'; g.fillStyle = '#d6e2ee'; g.font = '30px ' + F; sp('3.6px'); g.fillText('NØRTH-BLACK-OPS', logo ? 126 : 52, 74);
    g.fillStyle = '#7f93a8'; g.font = '20px ' + F; sp('1.6px'); g.fillText('BATTLE REPORT', logo ? 126 : 52, 98);
    g.fillStyle = COL.A; g.font = '28px ' + F; sp('1.4px'); g.fillText(dayTxt() + ' · ' + spanTxt('|').split('|')[0] + ' EVE · ' + mainSys(), 52, 166);
    const head = ($('heroH').textContent || '').toUpperCase(); let size = 70, lines = [];
    for (; size >= 44; size -= 4) { g.font = size + 'px ' + F; sp((size * 0.03).toFixed(1) + 'px'); lines = []; let cur = ''; for (const w of head.split(/\s+/)) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > 690 && cur) { lines.push(cur); cur = w; } else cur = t; } lines.push(cur); if (lines.length <= 2) break; }
    g.fillStyle = '#eef5fb'; lines.slice(0, 2).forEach((l, i) => g.fillText(l, 52, 236 + i * size * 1.02));
    const y0 = 236 + (Math.min(2, lines.length) - 1) * size * 1.02 + 52, tw = (690 - 32) / 3;
    const tiles = [[iskS(N.iskK), 'destroyed · ' + N.wins.length, COL.A], [iskS(N.iskL), 'lost · ' + N.losses.length, COL.B], [N.eff + '%', 'ISK win rate', '#eef5fb']];
    tiles.forEach(([v, l, col], i) => { const x = 52 + i * (tw + 16); rrect(g, x, y0, tw, 116, 20); g.fillStyle = 'rgba(10,16,25,0.8)'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#1c2b3c'; g.stroke();
      g.textAlign = 'center'; g.fillStyle = col; g.font = '54px ' + F; sp('0px'); g.fillText(v, x + tw / 2, y0 + 64); g.fillStyle = '#9fb2c6'; g.font = '24px ' + F; g.fillText(l, x + tw / 2, y0 + 98); g.textAlign = 'left'; });
    const by = y0 + 138; g.save(); rrect(g, 52, by, 690, 16, 8); g.clip(); g.fillStyle = COL.B; g.fillRect(52, by, 690, 16); g.fillStyle = COL.A; g.fillRect(52, by, 690 * N.eff / 100, 16); g.restore();
    if (N.eff < 50 && N.iskL > N.iskK) { const HZ = ['Moral victory. Strongly worded.', 'The killboard has been informed.', 'Efficiency is a state of mind.', 'Lessons were purchased.', 'We lost the ISK war, not the vibes.', 'Fuel for the lossmail collection.', 'Winning is overrated anyway.']; g.fillStyle = COL.C; g.font = '30px ' + F; sp('1px'); g.fillText(HZ[Math.abs(Math.round(D.T0 / 60)) % HZ.length].toUpperCase(), 52, by + 56); }
    if (b && ship) { /* 0.17.50 style C: a header bar and a stripe down the left edge. Gold = our biggest kill, red = our biggest loss */
      const col = loss ? COL.B : COL.C, t1 = loss ? 'LOSSMAIL OF THE NIGHT' : 'KILL OF THE NIGHT', t2 = (b.ship + ' · ' + iskS(b.isk)).toUpperCase().replace(/(\d)B$/, '$1b').replace(/(\d)M$/, '$1m');
      g.fillStyle = col; g.fillRect(0, 0, 10, 630);
      g.font = '36px ' + F; sp('1.4px'); const w = Math.max(g.measureText(t2).width, 230) + 40, x = 1200 - 34 - w, y = 630 - 34 - 92;
      g.save(); g.shadowColor = col; g.shadowBlur = 28; rrect(g, x, y, w, 92, 16); g.fillStyle = 'rgba(5,8,13,0.88)'; g.fill(); g.restore();
      rrect(g, x, y, w, 92, 16); g.fillStyle = 'rgba(5,8,13,0.88)'; g.fill(); g.lineWidth = 3; g.strokeStyle = col; g.stroke();
      g.save(); rrect(g, x, y, w, 92, 16); g.clip(); g.fillStyle = col; g.fillRect(x, y, w, 38); g.restore();
      g.textAlign = 'right'; g.fillStyle = '#0a1019'; g.font = '22px ' + F; sp('2px'); g.fillText(t1, x + w - 20, y + 28);
      g.fillStyle = '#eef5fb'; g.font = '36px ' + F; sp('1.4px'); g.fillText(t2, x + w - 20, y + 76); g.textAlign = 'left'; }
    for (const q of [0.85, 0.7, 0.55]) { const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', q)); if (blob && blob.size <= 340000) {
      const u = new Uint8Array(await blob.arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(t); } }
  } catch (_) { /* a tainted canvas or an old browser: no picture */ }
  return '';
}
let cardP = null, picP = null;
function cardLink() { /* the card link, or this page's own private link if the relay cannot make a card; null = no link to give (0.17.66: never the long one) */
  const src = cardSrcNow(), plain = () => hideLink().then(() => pageUrl() || null);
  if (D.demo || !relayUrl() || !src || !D.sysIds || !D.sysIds.length) return plain();
  if (!picP) picP = cardPicture();
  if (!cardP) { cardP = picP.then((img) => timed(relayUrl() + '/card', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...cardBody(src), img }), cache: 'no-store' }, (r) => (r.ok ? r.json() : null), LIST_MS /* a picture goes up first */))
    .then((j) => (j && /^https:\/\/[^\s"<>]+\/b\/[A-Za-z0-9_-]{16}$/.test(j.url) ? j.url : null)).catch(() => null)
    .then((u) => { if (u) return u; cardP = null; return plain(); }); }
  return cardP;
}
async function copyLater(p, ok) { /* iPhone Safari only copies inside the tap, so the text is handed over as a promise where it can be */
  p = p.then((t) => { if (!t) throw new Error('no_link'); return t; }); /* cardLink gave no link: copy nothing */
  try {
    if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': p.then((t) => new Blob([t], { type: 'text/plain' })) })]);
    else await navigator.clipboard.writeText(await p);
    toast(ok(await p));
  } catch (_) { const t = await p.catch(() => null), ta = $('txt'); if (!t) { toast('The short link could not be made right now. Try again in a few minutes.'); return; } ta.value = t; ta.focus(); ta.select(); toast('Copy did not work here: the text is selected below, copy it from there.'); }
}
const cardToast = (t) => (/\/b\/[A-Za-z0-9_-]{16}$/.test(t.trim().split('\n').pop()) ? 'Copied. Discord will show it as a card.' : 'Copied.');
let toastT = 0; function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200); }
async function copy(text, ta) { try { await navigator.clipboard.writeText(text); toast('Copied.'); } catch (_) { if (ta) { ta.focus(); ta.select(); } toast('Copy did not work here: select the text and copy it.'); } }

