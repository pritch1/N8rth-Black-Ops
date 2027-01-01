/* Opening a real report: reading its kills, what dropped and the prices. */
let GOT = null; const NAMES = new Map();
async function namesFor(ids) { const want = ids.filter((id) => id > 0 && !NAMES.has(+id)); if (want.length) for (const [id, n] of await esiNames(want)) NAMES.set(id, n); return NAMES; }
function biggest(raw, ours) { /* a fight without us: the biggest side is drawn as "us", and the page says so */
  const cnt = new Map(); for (const k of raw) for (const x of [k.v, ...k.a]) { const g = gOf(x[1], x[2]); if (g) cnt.set(g, (cnt.get(g) || 0) + 1); }
  return ours && cnt.has(ours) ? { ours, neutral: false } : { ours: [...cnt.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0])[0] || 0, neutral: true };
}
async function loadReal(kind, arg) {
  evLate = 0; evMiss.clear(); prog('Opening the report…');
  CFG = await jget('data/config.json'); const sj = await jget('data/ships.json');
  SH = { groups: sj.groups, byId: new Map(sj.ships.map((s) => [s[0], { name: s[1], group: sj.groups[s[3]] || '', flags: s[4] }])) };
  const relay = (CFG.relayUrl || '').replace(/\/$/, '');
  let roamIds = null, neutral = false, brArg = null, raw = [], t0 = 0, t1 = 0, fleet = null, sysIds = [], ours = 0, meta = null, notes = [];
  const oldNote = (t) => { if (t < Date.now() / 1000 - 90 * 86400) notes.push('older than 90 days: of our own record only the kills with our corp on them are left'); };
  if (kind === 'rep') {
    if (!relay) throw new Error('no relay is set on this copy of the page');
    let rep; try { rep = await jget(relay + '/rep/' + arg); } catch (e) { throw new Error(e.status === 404 ? 'that report does not exist, or is older than 90 days' : 'the relay answered ' + (e.status || 'nothing')); }
    t0 = +rep.t0; t1 = +rep.t1; fleet = rep.fleet || null; sysIds = (rep.sys || []).map(Number); meta = { id: arg, until: rep.until, by: rep.byName, at: rep.at };
    const want = new Map((rep.kills || []).map((k) => [+k[0], k]));
    try { const w = await serverWindow(t0 - 60, t1 + 60); ours = w.alliance; raw = w.kills.filter((k) => want.has(+k.id)); } catch (_) { notes.push('our intel server could not be read'); }
    const have = new Set(raw.map((k) => +k.id)), missing = [...want.values()].filter((k) => !have.has(+k[0]));
    if (missing.length) { raw = raw.concat(await esiKills(missing)); if (missing.length && !notes.length) notes.push(''); }
    if (raw.length < want.size) notes.push((want.size - raw.length) + ' of its ' + want.size + ' kills could not be read');
    if (!raw.length && !fleet) throw new Error('its kills could not be read');
  } else if (kind === 'br') {
    const m = /^(\d{9,11})-(\d{9,11})-([\d.]*)$/.exec(arg); if (!m) throw new Error('that link is not a valid kill-window link');
    t0 = +m[1]; t1 = +m[2]; sysIds = m[3].split('.').filter(Boolean).map(Number);
    if (t1 < t0 || t1 - t0 > 12 * 3600) throw new Error('that window is longer than 12 hours');
    let w; try { w = await serverWindow(t0 - 60, t1 + 60); } catch (e) { throw new Error('our intel server could not be read (' + (e.message || e) + ')'); }
    ours = w.alliance; oldNote(t0); const set = new Set(sysIds); raw = w.kills.filter((k) => !set.size || set.has(+k.s));
    if (new URLSearchParams(Q).get('all') === '1' && sysIds.length) { /* 0.17.42: also the kills without us, from zKillboard */
      const added = (l, from) => { raw = raw.concat(l); notes.push(l.length + ' kill' + (l.length === 1 ? '' : 's') + ' without us added from ' + from); }; let feed = [], whole = false;
      try { const f = await feedKills(sysIds, t0, t1, new Set(raw.map((k) => +k.id))); feed = f.list; whole = f.whole; } catch (_) { /* then zKillboard */ } /* 0.17.115: our own server's feed first */
      if (whole) added(feed, 'our kill feed'); else try { const extra = await zkWindowKills(sysIds, t0, t1, new Set(raw.map((k) => +k.id))); if (extra.length || !feed.length) { raw = raw.concat(extra); notes.push(extra.length ? extra.length + ' kill' + (extra.length === 1 ? '' : 's') + ' without us added from zKillboard' : 'zKillboard had no further kills in these systems and times'); } else added(feed, 'our kill feed'); }
      catch (e) { if (feed.length) added(feed, 'our kill feed'); else if (!raw.length) throw new Error('we were not in this fight, and ' + (e && e.message || e) + '. Try again in a minute'); notes.push((feed.length ? 'some kills' : 'kills without us') + ' are missing (' + (e && e.message || e) + ')'); }
    }
    if (!raw.length) throw new Error('no kills found for that window');
    if (new URLSearchParams(Q).get('all') === '1') { const o = biggest(raw, ours); ours = o.ours; neutral = o.neutral; } /* 0.17.115: a battle of others, opened from the map */
  } else if (kind === 'roam') { /* 0.17.48: a roam: every kill and loss of these pilots in the window, wherever it was */
    const m = /^(\d{9,11})-(\d{9,11})-([\d.]+)$/.exec(arg); if (!m) throw new Error('that is not a valid roam link');
    t0 = +m[1]; t1 = +m[2]; roamIds = [...new Set(m[3].split('.').filter((x) => /^\d{1,12}$/.test(x) && +x > 0).map(Number))].slice(0, 60);
    if (!roamIds.length) throw new Error('that roam link names no pilots');
    if (t1 < t0 || t1 - t0 > 12 * 3600) throw new Error('that window is longer than 12 hours');
    let w; try { w = await serverWindow(t0 - 60, t1 + 60); } catch (e) { throw new Error('our intel server could not be read (' + (e.message || e) + ')'); }
    ours = w.alliance; oldNote(t0); const who = new Set(roamIds);
    raw = w.kills.filter((k) => k && k.v && Array.isArray(k.a) && k.t >= t0 - 60 && k.t <= t1 + 60 && (who.has(+k.v[0]) || k.a.some((x) => who.has(+x[0]))));
    if (!raw.length) throw new Error('no kills or losses of these pilots in that time (only killmails with our alliance on them are known)');
    sysIds = [...new Set(raw.slice().sort((a, b) => a.t - b.t).map((k) => +k.s))]; brArg = t0 + '-' + t1 + '-' + sysIds.join('.');
  } else { /* zKillboard related link: any fight, no fleet record needed */
    let z = parseZk(arg); if (!z) throw new Error('that is not a zKillboard link');
    /* 0.17.30: zKillboard is often busy for a moment (503): wait and try twice more before giving up */
    const zget = async (path) => { for (let n = 0; ; n++) { try { return await jget('https://zkillboard.com/api/' + path, null, LIST_MS); } catch (e) {
      if (n >= 2 || e.late || (e.status && e.status !== 429 && e.status < 500)) throw new Error('zKillboard could not be read (' + (e.message || e) + ')');
      prog('zKillboard is busy, trying again (' + (n + 1) + ' of 2)…', 0.05); await new Promise((r) => setTimeout(r, n ? 8000 : 3000)); } } };
    if (z.kill) { /* a single kill: find its system and time from EVE, then open the fight around it */
      const j = await zget('killID/' + z.kill + '/'), h = Array.isArray(j) && j[0] && j[0].zkb && j[0].zkb.hash;
      if (!h) throw new Error('zKillboard does not know that kill');
      const one = (await esiKills([[z.kill, String(h), 0]]))[0]; if (!one) throw new Error('that kill could not be read from EVE');
      z = { sys: one.s, t: one.t, around: true };
    }
    sysIds = [z.sys]; t0 = z.t - (z.around ? 2700 : 1800); t1 = z.t + (z.around ? 2700 : 7200);
    const now = Math.floor(Date.now() / 1000), tails = [];
    if (now - t0 <= 604800 - 3600) tails.push('pastSeconds/' + Math.min(604800, Math.ceil((now - t0 + 60) / 3600) * 3600) + '/');
    else { const a = new Date(t0 * 1000), b = new Date(t1 * 1000); tails.push('year/' + a.getUTCFullYear() + '/month/' + (a.getUTCMonth() + 1) + '/'); if (b.getUTCMonth() !== a.getUTCMonth()) tails.push('year/' + b.getUTCFullYear() + '/month/' + (b.getUTCMonth() + 1) + '/'); }
    const refMap = new Map(); let first = true;
    for (const tail of tails) for (let pg = 1; pg <= 3; pg++) { /* zKillboard lists newest first, 200 a page; stop once a page reaches back before the window */
      if (!first) await new Promise((r) => setTimeout(r, 1100)); first = false;
      const j = await zget('systemID/' + z.sys + '/' + tail + (pg > 1 ? 'page/' + pg + '/' : '')); if (!Array.isArray(j) || !j.length) break;
      for (const x of j) if (x && x.killmail_id && x.zkb && x.zkb.hash) refMap.set(+x.killmail_id, [+x.killmail_id, String(x.zkb.hash), +x.zkb.totalValue || 0, Number.isFinite(x.zkb.droppedValue) ? x.zkb.droppedValue : null, +x.zkb.fittedValue || 0]);
      if (j.length < 200) break; const idsP = j.map((x) => +x.killmail_id), lowest = Math.min(...idsP), e0 = (await esiKills([refMap.get(lowest)]))[0]; if (e0 && e0.t < t0) break;
    }
    const list = [...refMap.values()].sort((a, b) => a[0] - b[0]);
    if (!list.length) throw new Error('zKillboard has no kills for that system and time');
    /* kill ids rise with time: find the first kill inside the window by halving, then read forward until past it */
    let lo = 0, hi = list.length; const tOf = timeFinder(list);
    while (lo < hi) { const m = (lo + hi) >> 1, e = await tOf(m); if (!e || e.t < t0) lo = m + 1; else hi = m; }
    const got = []; let past = 0;
    for (let i = lo; i < list.length && got.length < 200 && past < 3; i += 5) { const part = await esiKills(list.slice(i, i + 5)); for (const k of part) { if (k.t > t1) past++; else if (k.t >= t0) got.push(k); } prog('Reading kills from EVE: ' + got.length + '…', 0.06 + 0.76 * got.length / (got.length + 40), [String(got.length), 'kills read']); }
    raw = got.sort((a, b) => a.t - b.t);
    prog('Read ' + raw.length + ' kills from EVE; building the report…', 0.84);
    if (!raw.length) throw new Error('zKillboard has no kills for that system and time');
    let cl = [[raw[0]]]; for (const k of raw.slice(1)) { const c = cl[cl.length - 1]; if (k.t - c[c.length - 1].t <= 900) c.push(k); else cl.push([k]); }
    cl.sort((a, b) => b.length - a.length); const main = cl[0]; if (cl.length > 1) notes.push('the busiest stretch is shown (' + main.length + ' of ' + raw.length + ' kills); other kills in the hour were separate');
    raw = main; brArg = (raw[0].t - 60) + '-' + (raw[raw.length - 1].t + 60) + '-' + z.sys;
    try { const w = await serverWindow(z.t - 60, z.t + 60); ours = w.alliance; } catch (_) {}
    { const o = biggest(raw, ours); ours = o.ours; neutral = o.neutral; }
  }
  raw = raw.filter((k) => k && k.v && Array.isArray(k.a)).sort((a, b) => a.t - b.t);
  if (LITE) { notes.push('lite mode (your browser restarted the page while opening it): no pictures' + (raw.length > 60 ? ', and only the biggest 60 of ' + raw.length + ' kills' : '')); if (raw.length > 60) raw = raw.sort((a, b) => b.isk - a.isk).slice(0, 60).sort((a, b) => a.t - b.t); }
  raw.forEach((k) => { if (k.a.length > 40 && !k.all) k.all = k.a.map((x) => [x[0], x[1], x[2]]); if (k.a.length > 40) { const l = k.a.slice().sort((x, y) => y[4] - x[4]), own = l.slice(40).filter((x) => +x[1] === OURCORP); k.a = l.slice(0, 40); if (own.length) k.own = own; } }); /* keep the 40 hardest hitters of a huge kill; all = who else was there, for the head count */
  if (kind !== 'rep' && evMiss.size) notes.push('EVE could not give ' + evMiss.size + ' kill' + (evMiss.size === 1 ? '' : 's') + ' just now, so this report may be incomplete'); /* a saved report counts its own */
  if (!ours && fleet) { const ids = new Set(fleet.pilots.map((p) => p.id)), c = new Map(); for (const k of raw) for (const x of [k.v, ...k.a]) if (ids.has(x[0]) && x[2]) c.set(x[2], (c.get(x[2]) || 0) + 1); ours = [...c.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0])[0] || 0; }
  const loot = kind !== 'zk' && raw.some((k) => !k.it && k.h); /* 0.17.100: our server's kills carry no items. The report is shown without them; lootLater() reads them behind it */
  GOT = { kind, arg, roamIds, neutral, brArg, raw, t0, t1, fleet, sysIds, ours, meta, notes, price: new Map(), calc: false, loot };
  if (!loot) await lootRead(GOT, prog);
  prog('Reading names…', 0.97);
  return buildSaved(GOT);
}
const LOOT_AT_ONCE = 8, pricesRead = () => jget(ESI + '/markets/prices/', null, 45000);
async function lootItems(raw) { /* what was fitted and what dropped, from EVE. The next kill is asked for as soon as one is answered: a slow one holds up nobody.
   Stops when as many in a row as are asked at once get no answer or an error (EVE shuts out who makes too many failed requests), or when EVE says it is too much; a kill that failed gets one more try, a moment later */
  let list = raw.filter((k) => !k.it && k.h), bad = 0, stop = false;
  for (let turn = 0; turn < 2 && list.length && !stop; turn++) {
    if (turn) await new Promise((r) => setTimeout(r, 3000)); const again = []; let at = 0; bad = 0;
    const one = async () => { while (at < list.length && !stop) { const k = list[at++];
      try { const e = fromEsi(await jget(ESI + '/killmails/' + (+k.id) + '/' + encodeURIComponent(k.h) + '/'), k.h); k.it = e.it; k.fi = e.fi; k.imp = e.imp; bad = 0; }
      catch (e) { if (++bad >= LOOT_AT_ONCE || e.status === 420 || e.status === 429) stop = true; if (!(e.status >= 400 && e.status < 500)) again.push(k); } } };
    await Promise.all(Array.from({ length: Math.min(LOOT_AT_ONCE, list.length) }, one)); list = again;
  }
}
async function lootRead(got, prog) { /* items, prices, what dropped: written into the kills of got.raw */
  const { raw } = got; let price = new Map(), prices = null; /* EVE's average market price, for hulls and for dropped items */
  if (raw.some((k) => !k.it && k.h)) { prices = pricesRead(); prices.catch(() => { /* looked at below */ }); await lootItems(raw); }
  if (raw.some((k) => k.fit > 0 || (k.it && k.it.length) || (k.fi && k.fi.length))) { prog('Reading prices…', 0.88); try { const want = new Set(raw.flatMap((k) => [k.v[3], ...(k.it || []).map((x) => x[0]), ...(k.fi || []).map((x) => x[0]), ...(k.imp || []).map((x) => x[0])])); price = new Map((await (prices || pricesRead())).filter((x) => want.has(x.type_id)).map((x) => [x.type_id, +x.average_price || 0])); } catch (_) {} }
  /* 0.17.31: rare items (officer and the like) can have no EVE average price; ask zKillboard for those. Abyssal modules have no market price anywhere */
  if (price.size) { const none = [...new Set(raw.flatMap((k) => [...(k.it || []), ...(k.fi || [])].map((x) => x[0])))].filter((id) => !(price.get(id) > 0));
    if (none.length) { const nn = await esiNames(none.slice(0, 200)).catch(() => new Map());
      const want = none.filter((id) => nn.has(id) && !/\bAbyssal\b|Blueprint$| SKIN/.test(nn.get(id))).slice(0, 15);
      for (let i = 0; i < want.length; i++) { prog('Pricing rare items with zKillboard: ' + (i + 1) + ' of ' + want.length + '…', 0.88 + 0.06 * i / want.length);
        if (i) await new Promise((r) => setTimeout(r, 1100));
        try { const j = await jget('https://zkillboard.com/api/prices/' + want[i] + '/'), v = +(j && j.currentPrice); if (v > 1) price.set(want[i], v); } catch (_) { break; } } } }
  for (const k of raw) { k.best = null; for (const [id, qty] of k.it || []) { const p = price.get(id) || 0; if (p > 0 && (!k.best || p > k.best.p)) k.best = { id, qty, p }; } }
  /* 0.17.29: where zKillboard's own split was not to hand, work it out from the items; ask zKillboard only if that fails */
  let calc = false; const has = (v) => typeof v === 'number', worth = (list) => list.reduce((t, [id, q]) => t + (price.get(id) || 0) * q, 0);
  for (const k of raw) { if (has(k.drop) || !k.it || !price.size) continue; const hull = price.get(k.v[3]) || 0; k.drop = Math.round(Math.min(worth(k.it), Math.max(0, k.isk - hull))); if (!k.fit && hull) k.fit = hull + worth(k.fi || []); calc = true; }
  const ask = raw.filter((x) => !has(x.drop)).slice(0, 20);
  for (const [n, k] of ask.entries()) {
    prog('Asking zKillboard what dropped: ' + (n + 1) + ' of ' + ask.length + ' kills…', 0.9 + 0.06 * n / ask.length);
    try { const j = await jget('https://zkillboard.com/api/killID/' + (+k.id) + '/'), z = j && j[0] && j[0].zkb; if (z && Number.isFinite(z.droppedValue)) { k.drop = z.droppedValue; if (!k.fit) k.fit = +z.fittedValue || 0; } } catch (_) { break; }
    await new Promise((r) => setTimeout(r, 1100));
  }
  got.price = price; got.calc = calc;
}
const LOOT_PARTS = ['cyno', 'covert', 'imp', 'drop', 'fit', 'fi', 'bi', 'hull'];
async function lootLater() { /* the report is on the screen already: the loot goes into the same kills, so a replay, an open kill card or the place on the page stays as it is */
  const got = GOT; if (!got || !got.loot) return;
  try { await lootRead(got, () => { /* nothing on the screen for each step */ }); } catch (_) { /* then with what there is */ }
  got.loot = false; let full; try { full = await build(got); } catch (_) { full = null; } if (GOT !== got || !D || D.demo) return;
  if (full) { const at = new Map(full.K.map((k) => [k.id, k])); for (const k of D.K) if (at.has(k.id)) for (const x of LOOT_PARTS) k[x] = at.get(k.id)[x]; /* by its number: the corp view may have come or gone meanwhile */ D.dropsKnown = D.K.length > 0 && D.K.every((k) => k.drop !== null); D.calc = full.calc; }
  D.loot = false; D.cm = null; lootShow();
}
