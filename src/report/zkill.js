/* Reading a zKillboard link, and the extra kills from zKillboard's system lists. */
/* 0.17.78: when was kill i of the list? One that EVE cannot give right now is judged by the next ones, so the search does not skip past the fight */
const timeFinder = (list) => { const cache = new Map(); return async (i) => { for (let j = i; j < list.length && j < i + 4; j++) { if (!cache.has(j)) cache.set(j, (await esiKills([list[j]]))[0] || null); if (cache.get(j)) return cache.get(j); } return null; }; };
const parseZk = (str) => { str = String(str || ''); const k = /zkillboard\.com\/kill\/(\d{3,12})/.exec(str) || /^k(\d{3,12})$/.exec(str); if (k) return { kill: +k[1] }; const m = /(\d{8})\D+(\d{12})\b/.exec(str); if (!m) return null; const d = m[2], t = Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), +d.slice(8, 10), +d.slice(10, 12)) / 1000; return t > 0 ? { sys: +m[1], t } : null; };
/* 0.17.42 (Build a report page, "also kills without us"): kills in these systems between t0 and t1 that we do not have yet, from
   zKillboard's system lists and EVE's killmails. `known` = ids already in hand. At most 400 added. */
async function zkWindowKills(sysList, t0, t1, known) {
  const zget = async (path) => { for (let n = 0; ; n++) { try { return await jget('https://zkillboard.com/api/' + path, null, LIST_MS); } catch (e) {
    if (n >= 2 || e.late || (e.status && e.status !== 429 && e.status < 500)) throw new Error('zKillboard could not be read (' + (e.message || e) + ')');
    prog('zKillboard is busy, trying again (' + (n + 1) + ' of 2)…'); await new Promise((r) => setTimeout(r, n ? 8000 : 3000)); } } };
  const now = Math.floor(Date.now() / 1000), tails = [];
  if (now - t0 <= 604800 - 3600) tails.push('pastSeconds/' + Math.min(604800, Math.ceil((now - t0 + 60) / 3600) * 3600) + '/');
  else { const a = new Date(t0 * 1000), b = new Date(t1 * 1000); tails.push('year/' + a.getUTCFullYear() + '/month/' + (a.getUTCMonth() + 1) + '/'); if (b.getUTCMonth() !== a.getUTCMonth()) tails.push('year/' + b.getUTCFullYear() + '/month/' + (b.getUTCMonth() + 1) + '/'); }
  const out = [], most = sysList.length === 1 ? 400 : 200; let first = true;
  for (let si = 0; si < sysList.length && out.length < 400; si++) {
    prog('zKillboard: system ' + (si + 1) + ' of ' + sysList.length + '…');
    const allRef = new Map(), refMap = new Map();
    for (const tail of tails) for (let pg = 1; pg <= 3; pg++) { /* newest first, 200 a page; stop once a page reaches back before the window */
      if (!first) await new Promise((r) => setTimeout(r, 1100)); first = false;
      const j = await zget('systemID/' + sysList[si] + '/' + tail + (pg > 1 ? 'page/' + pg + '/' : '')); if (!Array.isArray(j) || !j.length) break;
      for (const x of j) if (x && x.killmail_id && x.zkb && x.zkb.hash) { const r = [+x.killmail_id, String(x.zkb.hash), +x.zkb.totalValue || 0, Number.isFinite(x.zkb.droppedValue) ? x.zkb.droppedValue : null, +x.zkb.fittedValue || 0]; allRef.set(r[0], r); if (!known.has(r[0])) refMap.set(r[0], r); }
      if (j.length < 200) break; const lowest = Math.min(...j.map((x) => +x.killmail_id)), e0 = allRef.has(lowest) ? (await esiKills([allRef.get(lowest)]))[0] : null; if (e0 && e0.t < t0) break;
    }
    const list = [...refMap.values()].sort((a, b) => a[0] - b[0]); if (!list.length) continue;
    let lo = 0, hi = list.length; const tOf = timeFinder(list);
    while (lo < hi) { const m = (lo + hi) >> 1, e = await tOf(m); if (!e || e.t < t0) lo = m + 1; else hi = m; } /* kill ids rise with time: halve to the first kill in the window */
    let past = 0, got = 0;
    for (let i = lo; i < list.length && got < most && past < 3; i += 5) { const part = await esiKills(list.slice(i, i + 5)); for (const k of part) { if (k.t > t1) past++; else if (k.t >= t0) { out.push(k); got++; known.add(k.id); } } if (got) prog('Reading kills from EVE: ' + got + '…', 0.06 + 0.76 * got / (got + 40), [String(got), 'kills read']); } /* 0.17.115: says how far it is */
  }
  return out;
}
