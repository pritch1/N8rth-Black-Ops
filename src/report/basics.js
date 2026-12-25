/* Shared state, small helpers, number and time formatting, pilot and ship pictures. */
const $ = (id) => document.getElementById(id);
const E = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let D = null, N = null, SH = null, CFG = null, LITE = false;
const prog = (m, f, count) => { const b = $('banner'); if (b && (LD.on || !b.hidden)) b.textContent = m; ldSet(f, count, /busy|Asking|Pricing/.test(m) ? m : ''); }; /* the text stays in the (hidden) banner; the load screen shows the ring, and words only when something is slow */
const S = { P: 0, a: 0, b: 30, speed: 10, playing: false, last: 0, sel: -1 }, L = { W: 600, ml: 40, pw: 550 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const roleCol = (cls) => ROLE_COL[cls] || COL.A;
const roleLab = (cls) => ROLE_LABEL[cls] || cls;

/* ---------- formatting ---------- */
const hm = (m, s) => new Date((D.T0 + m * 60) * 1000).toISOString().slice(11, s ? 19 : 16);
const spanTxt = (sep) => { const all = D.demo || D.fleet || !D.K.length; return hm(all ? 0 : D.K[0].t) + sep + hm(all ? D.end : D.K[D.K.length - 1].t); }; /* 0.17.98: first kill to last (a fleet: from its start to its end) */
const dayTxt = () => new Date(D.T0 * 1000).toISOString().slice(0, 10);
const mmss = (m) => hm(m, true); /* 0.17.38: "at" times are the EVE clock (server time), not minutes into the fight */
const dur = (m) => { const x = Math.round(m * 60), a = Math.floor(x / 60), b = x % 60; return a ? a + 'm' + (b ? ' ' + b + 's' : '') : b + 's'; };
const iskS = (m) => (m >= 1000 ? (m / 1000).toFixed(2) + 'b' : Math.round(m) + 'm');
const isPod = (sid) => sid === 670 || sid === 33328; /* the capsule and the golden one */
const ships = (a) => { const p = a.filter((k) => isPod(k.sid)).length, n = a.length - p; return n + ' ship' + (n === 1 ? '' : 's') + (p ? ' + ' + p + ' pod' + (p === 1 ? '' : 's') : ''); }; /* 0.17.80: a pod is not a ship */
const isk = (m) => iskS(m) + ' ISK';
const hue = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const init2 = (s) => (String(s).replace(/[^A-Za-z0-9 ]/g, '').split(' ').filter(Boolean).map((x) => x[0]).join('').slice(0, 2).toUpperCase() || '?');
const num = (n) => Number(n).toLocaleString('en-GB');

/* ---------- pictures: CCP's image server in a real report; drawn placeholders in the demo or when a picture does not load ---------- */
function port(name, cls, id) {
  return '<div class="port ' + (cls || '') + '" style="background:hsl(' + hue(name) + ',38%,26%)" aria-hidden="true">' + E(init2(name)) + (id && !D.demo && !D.lite ? '<img loading="lazy" alt="" src="' + IMG + '/characters/' + (+id) + '/portrait?size=' + (/big/.test(cls || '') ? 512 : 256) + '">' : '') + '</div>';
}
function ico(ship, cls, foe, size, sid) {
  const pic = sid && !D.demo && !D.lite ? '<img loading="lazy" alt="" src="' + IMG + '/types/' + (+sid) + '/render?size=' + (size === 'xl' || size === 'hx' ? 1024 : 256) + '">' : ''; /* 0.17.27: 1024 px renders for the big pictures; the 64 px icon is only the fallback */
  if (foe) return '<div class="ico foe ' + (size || '') + '" aria-hidden="true">' + E(String(ship).slice(0, 2).toUpperCase()) + pic + '</div>';
  return '<div class="ico ' + (size || '') + '" style="background:' + roleCol(cls) + ';border-color:#fff3" aria-hidden="true">' + E(String(ship).slice(0, 2).toUpperCase()) + pic + '</div>';
}
document.addEventListener('error', (e) => { const t = e.target; if (!t || t.tagName !== 'IMG') return; if (t.src.includes('/render?')) t.src = t.src.replace(/render\?size=\d+/, 'icon?size=64'); else if (/\/art\/s\d+\.webp/.test(t.src)) t.src = IMG + '/types/' + /s(\d+)\.webp/.exec(t.src)[1] + '/render?size=512'; else t.remove(); }, true); /* a picture that does not load falls back to its initials, a cut-out to EVE's own picture */

