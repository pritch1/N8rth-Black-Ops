/* The login made on the map (this browser), for the pages that need to show our server who is asking. Shared with the hunts page. */
/* 0.17.67: it is renewed here for a short pass, kept in memory only; a new key goes back where the map keeps it. */
const PASS = { t: '', exp: 0, id: 0 };
function intelHead() { PASS.ask = PASS.ask || eveHead().finally(() => { PASS.ask = null; }); return PASS.ask.then((h) => ({ ...h })); } /* one renewal at a time: a login key works once */
async function eveHead() {
  const h = { Accept: 'application/json' };
  let o = null; try { o = JSON.parse(localStorage.getItem('nbo.auth') || 'null'); } catch (_) { o = null; }
  if (!o || !o.rt || !o.cid) { PASS.t = ''; return h; } /* logged out on the map meanwhile, or another pilot */
  if (!PASS.t || Date.now() > PASS.exp || PASS.id !== +o.id) {
    PASS.t = ''; PASS.id = +o.id;
    try {
      const r = await fetch('https://login.eveonline.com/v2/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: o.rt, client_id: o.cid }).toString() }), j = r.ok ? await r.json() : null;
      if (!j || !j.access_token) return h;
      PASS.t = String(j.access_token); PASS.exp = Date.now() + Math.max(60, (+j.expires_in || 1200) - 60) * 1000;
      if (j.refresh_token && j.refresh_token !== o.rt) { const n = JSON.parse(localStorage.getItem('nbo.auth') || 'null'); if (n && +n.id === +o.id && n.rt === o.rt) localStorage.setItem('nbo.auth', JSON.stringify({ ...n, rt: j.refresh_token })); }
    } catch (_) { return h; }
  }
  h.Authorization = 'Bearer ' + PASS.t; return h;
}
