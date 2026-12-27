/* Moving a group to another side, and the commentary bars. */
let moveN = 0;
function movedNow() { return new Map((new URLSearchParams(Q).get('s') || '').split(',').map((p) => /^(\d{5,12}):([ABC])$/.exec(p)).filter(Boolean).map((m) => [+m[1], m[2]])); /* from the link, so a second tap is not lost while the first is still working */ }
function moveGroup(id) { const g = D && D.G && D.G.find((x) => x.id === id); if (g) return putGroup(id, { A: 'B', B: 'C', C: 'A' }[movedNow().get(id) || g.auto] || 'A'); } /* Classic: a tap goes on to the next side */
function putGroup(id, to) {
  if (!GOT || !D || D.demo || D.corpView) return; /* the corp view is on its way out: sides are set on the whole fight */
  const moved = movedNow(); moved.set(id, to);
  const parts = D.G.filter((x) => moved.has(x.id) && (moved.get(x.id) !== x.auto || (SV.saved && x.id in SV.saved))).map((x) => x.id + ':' + moved.get(x.id));
  sidesSave(id, to); return showSides(parts);
}
function showSides(parts) { Q = '?' + cardSrcNow().replace(/&(s|corp)=[^&]*/g, '') + (parts.length ? '&s=' + parts.slice(0, 60).join(',') : ''); return showAgain(); }
async function showAgain() { /* 0.17.71: no reload. The kills already read are added up again and the address is swapped in place. */
  const n = ++moveN; CODE = ''; hideP = null; corpAsked = corpWant();
  let d; do { d = await build(GOT); if (n !== moveN) return; } while (d.loot && !GOT.loot); /* the loot came in while the names were read: once more, with it */
  D = d; setPlaying(false); showData(); const src = cardSrcNow();
  const c = bareRep(src) ? '' : await codeFor(src); if (n !== moveN) return;
  CODE = c; const was = reportText();
  try { history.replaceState(null, '', location.pathname + (c ? '?r=' + c : '?' + src) + location.hash); } catch (_) { /* not fatal */ }
  if ($('txt').value === was) $('txt').value = reportText();
  mapLink();
}
const CAPC = new Set(['Dreadnought', 'Lancer Dreadnought', 'Carrier', 'Supercarrier', 'Titan', 'Force Auxiliary']), natk = (k) => k.n || (k.at ? k.at.length : 0);
try { V.com = localStorage.getItem('nbo.vtcom') !== '0'; } catch (_) { V.com = true; }
try { V.story = localStorage.getItem('nbo.story') === '1'; } catch (_) { V.story = false; } /* 0.17.80: the long story is off until asked for */
const burstTier = (sd, n, isk, half) => (sd === 'B' ? (isk >= 30000 || n >= 40 ? 'Annihilation' : isk >= 10000 || n >= 20 ? 'Massacre' : isk >= 3000 || n >= 10 ? 'Slaughter' : isk >= 1000 || n >= 6 ? 'Big swing' : 'Clean sweep')
  : half ? 'Half the fleet lost in a minute' : isk >= 30000 || n >= 40 ? 'Wiped out' : isk >= 10000 || n >= 20 ? 'Disaster' : isk >= 3000 || n >= 10 ? 'Bloodbath' : isk >= 1000 || n >= 6 ? 'Heavy loss' : 'Rough patch'); /* 0.17.56: sliding scale */
const dsec = (m) => (m < 1.5 ? ((x) => x + (x === 1 ? ' second' : ' seconds'))(Math.max(1, Math.round(m * 60))) : Math.round(m) + ' minutes');
function buildCm() { /* 0.17.52: commentary bars worked out from the same kills; nothing is made up */
  const out = [], K = D.K.slice().sort((a, b) => a.t - b.t), sys = (i) => D.sys[i] || '?', fleetA = sideStats('A').pilots;
  for (const k of K) if (CAPC.has(k.cls)) out.push({ t: k.t + 0.001, cls: 'cap', k, h: '<b>Capital ' + (k.v === 'A' ? 'lost' : 'down') + '</b>' + E(k.ship) + ' · ' + iskS(k.isk) + ' · ' + clk(k.t) });
  const seen = new Set(); let nf = 0;
  for (const k of K) { for (const a of k.at || []) if (a.id && a.foe && CAPC.has(a.cls) && !seen.has(a.id) && nf < 6) { seen.add(a.id); nf++; out.push({ t: k.t - 0.002, cls: 'cap', h: '<b>Capital on the field</b>' + E(a.ship || a.cls) + ' first seen shooting at ' + clk(k.t) }); } }
  for (const sd of ['A', 'B']) { const ks = K.filter((k) => k.v === sd); let i = 0;
    while (i < ks.length) { let j = i; while (j + 1 < ks.length && ks[j + 1].t - ks[i].t <= 2) j++; const n = j - i + 1;
      if (n >= 4) { const sl = ks.slice(i, j + 1), isk = sl.reduce((t, k) => t + k.isk, 0), span = ks[j].t - ks[i].t, half = sd === 'A' && span <= 1.5 && n * 2 >= fleetA && fleetA >= 6, cy = sd === 'A' && sl.some((k) => k.cyno);
        const tier = burstTier(sd, n, isk, half); out.push({ t: ks[j].t + 0.001, cls: sd === 'B' ? 'win' : 'half', sl, sd, span, isk, tier, h: '<b>' + (half ? tier : tier + ': ' + iskS(isk) + ' in ' + dsec(span)) + '</b>' + n + ' ship' + (n === 1 ? '' : 's') + ' died ' + clk(ks[i].t) + ' – ' + clk(ks[j].t) + (sd === 'A' ? ' (' + iskS(isk) + ')' : '') + (cy ? '. A cyno ship died in it.' : '') }); i = j + 1; } else i++; } }
  if (!D.roam) { let cur = K.length ? K[0].s : 0; for (let i = 1; i + 2 < K.length; i++) if (K[i].s !== cur && K[i + 1].s === K[i].s && K[i + 2].s === K[i].s) { let n = 0; while (i + n < K.length && K[i + n].s === K[i].s) n++; out.push({ t: K[i].t - 0.003, cls: 'move', from: cur, to: K[i].s, n, k0: K[i], h: '<b>Fight moved: ' + E(sys(cur)) + ' → ' + E(sys(K[i].s)) + '</b>The next ' + n + ' kill' + (n === 1 ? '' : 's') + ' are in ' + E(sys(K[i].s)) + ', first at ' + clk(K[i].t) + '.' }); cur = K[i].s; } }
  const both = new Set(); for (const g of D.G) if (g.side === 'C') { const sd = new Set(); for (const k of K) if ((k.v === 'A' || k.v === 'B') && (k.at || []).some((a) => (a.alli || a.corp) === g.id)) sd.add(k.v); if (sd.size === 2) both.add(g.id); }
  return { out, both };
}
