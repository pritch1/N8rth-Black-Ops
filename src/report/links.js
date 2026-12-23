/* Private report links, and jget, which every read goes through. */
/* ---------- real data ---------- */
/* 0.17.66: private links. The page opens as ?r=<code>; what the code stands for (times, systems, pilots) is kept by the relay, not in the
   address. Q is what this page shows, written as the old kind of link; an old long link still opens and its address is then swapped. */
let Q = location.search, CODE = '';
const relayUrl = () => ((CFG && CFG.relayUrl) || '').replace(/\/$/, ''), bareRep = (src) => /^rep=[A-Za-z0-9_-]{16}$/.test(src);
async function codeFor(src) { /* the code of a link part ("br=..."), or '' if the relay cannot give one */
  if (!relayUrl() || !src) return '';
  try { const j = await timed(relayUrl() + '/link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ src }), cache: 'no-store' }, (r) => (r.ok ? r.json() : null)); return j && /^[A-Za-z0-9]{10}$/.test(j.id) ? j.id : ''; } catch (_) { return ''; }
}
async function openCode(code) { /* ?r=<code>: ask the relay what to show */
  if (!/^([A-Za-z0-9]{10}|[A-Za-z0-9_-]{16})$/.test(code)) throw new Error('that is not a valid report link');
  if (!CFG) CFG = await jget('data/config.json');
  if (!relayUrl()) throw new Error('no relay is set on this copy of the page');
  let j; try { j = await jget(relayUrl() + '/link/' + code); } catch (e) { throw new Error(e.status === 404 ? 'that link does not exist, or is older than 90 days' : 'the relay answered ' + (e.status || 'nothing')); }
  CODE = code; Q = '?' + String(j.src || '');
}
let hideP = null;
function hideLink() { /* swap the long address for the code; again later if the relay could not do it now */
  if (D.demo || CODE || bareRep(cardSrcNow())) return Promise.resolve();
  const src = cardSrcNow(); if (!hideP) hideP = codeFor(cardSrcNow()).then((c) => {
    hideP = null; if (!c || src !== cardSrcNow()) return; /* 0.17.71: the sides changed meanwhile */ const was = reportText(); CODE = c;
    try { history.replaceState(null, '', location.pathname + '?r=' + c + location.hash); } catch (_) { /* not fatal */ }
    if ($('txt').value === was) $('txt').value = reportText();
  });
  return hideP;
}
async function mapLink() { /* "Replay on map" without the fight in its address */
  const m = /^index\.html\?map=1&(br=.+)$/.exec(D.link || ''); if (!m) return;
  const want = D, src = decodeURIComponent(m[1]), c = CODE && cardSrcNow().split('&')[0] === src ? CODE : await codeFor(src); if (c && D === want) $('onmap').href = 'index.html?map=1&r=' + c;
}
async function go(src) { const c = bareRep(src) ? '' : await codeFor(src); location.search = c ? '?r=' + c : '?' + src; }
/* 0.17.78: no read may be silent for longer than this. Without a limit, a silent zKillboard left the page on "Reading what dropped" for ever.
   The clock starts again with every piece that arrives, so a big fight on a slow phone is not cut off. The error has late = true */
const LIMIT_MS = 20000, LIST_MS = 60000; /* LIST_MS: zKillboard's long lists can take their time */
async function timed(url, opts, use, ms = LIMIT_MS) {
  const c = new AbortController(); let late = false, t = 0; const again = () => { clearTimeout(t); t = setTimeout(() => { late = true; c.abort(); }, ms); };
  again();
  try {
    const r = await fetch(url, Object.assign({}, opts, { signal: c.signal })), dec = new TextDecoder(); let text = ''; again();
    if (r.body && r.body.getReader) { const rd = r.body.getReader(); for (;;) { const x = await rd.read(); if (x.done) break; again(); text += dec.decode(x.value, { stream: true }); } text += dec.decode(); } else text = await r.text();
    return use({ ok: r.ok, status: r.status, json: () => JSON.parse(text) });
  } catch (e) { if (late) throw Object.assign(new Error('no answer in ' + Math.round(ms / 1000) + ' seconds'), { late: true }); throw e; } finally { clearTimeout(t); }
}
function jget(url, opts, ms) { return timed(url, Object.assign({ headers: { Accept: 'application/json' }, cache: url.startsWith(ESI + '/killmails/') ? 'force-cache' : 'no-store' }, opts || {}), /* 0.17.71: a killmail never changes, so the browser may keep it */ (r) => { if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; } return r.json(); }, ms); }
