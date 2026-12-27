/* Sides set by an FC or Admin are saved for everybody who opens a report of that fight (relay /sides), and our corporation alone in The hunt. */
/* ---------- 0.17.104: saved sides ---------- */
const SV = { fight: null, saved: null, may: null, who: 0, ask: null, tmr: 0, say: '', set: {}, base: {}, clear: false, busy: false, touched: false }; /* saved: { group: side } or null; may: may this pilot set them (null = not known); set, clear: pressed and not sent yet; base: the sides the link came with, for a fight nobody has set yet */
function fightOf(got) { /* a fight is known by its systems and its first and last kill, not by the link. A roam is many fights: its sides stay in the link */
  const r = got.raw; if (got.kind === 'roam' || !r.length) return null; return { t0: Math.min(...r.map((k) => k.t)), t1: Math.max(...r.map((k) => k.t)), sys: [...new Set(r.map((k) => +k.s))].slice(0, 60) };
}
async function savedRead(got) { /* an older relay, or none: the page works as before, with the sides of the link */
  SV.fight = fightOf(got); SV.saved = null; const f = SV.fight; if (!f || !relayUrl()) return;
  try { const j = await timed(relayUrl() + '/sides?t0=' + f.t0 + '&t1=' + f.t1 + '&sys=' + f.sys.join('.'), { cache: 'no-store' }, (r) => (r.ok ? r.json() : null), 6000); if (j && j.sides && typeof j.sides === 'object') SV.saved = j.sides; } catch (_) { /* see above */ }
}
const sPart = (l) => l.filter((x) => /^\d{5,12}:[ABC]$/.test(x)).sort().join(',');
function savedUse() { /* puts them into what this page shows; they win over the sides in a link. true = something changed */
  if (!SV.saved) return false; const now = sPart((new URLSearchParams(Q).get('s') || '').split(',')), want = sPart(Object.entries(SV.saved).map(([g, s]) => g + ':' + s)); if (now === want) return false;
  Q = Q.replace(/&s=[^&]*/, '') + (want ? '&s=' + want : ''); return true;
}
async function buildSaved(got) { /* the names and the saved sides are asked for together, so nobody waits longer. Sides that come late are put in when they are there, unless the reader has moved a group himself */
  const p = savedRead(got), d = await build(got), late = await Promise.race([p.then(() => false), new Promise((r) => { setTimeout(() => r(true), 1200); })]);
  if (late) { p.then(() => { if (GOT === got && !SV.touched && D && !D.demo && savedUse()) showAgain(); }); return d; } return savedUse() ? build(got) : d;
}
const mapPilot = () => { try { const o = JSON.parse(localStorage.getItem('nbo.auth') || 'null'); return o && o.rt ? +o.id || 0 : 0; } catch (_) { return 0; } };
async function sidesCall(body) { const h = await intelHead(); if (!h.Authorization) throw new Error('no login'); if (body) h['Content-Type'] = 'application/json'; const r = await fetch(relayUrl() + '/r/n8rth/sides', { method: body ? 'POST' : 'GET', cache: 'no-store', keepalive: !!body, headers: h, body: body ? JSON.stringify(body) : undefined }); if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status }); return r.json(); }
function sidesMay() { /* asked when somebody opens the list or moves a group. Only a clear no is a no: without an answer it is asked again at the next press. true, false, or null = no answer */
  const who = mapPilot(); if (who !== SV.who) { SV.who = who; SV.may = null; } if (!who || !SV.fight || !relayUrl()) SV.may = false; if (SV.may !== null) { sidesTell(); return Promise.resolve(SV.may); }
  return SV.ask || (SV.ask = sidesCall().then((j) => { SV.may = !!(j && j.edit); }, (e) => { if (e.status === 403 || e.status === 404) SV.may = false; }).then(() => { SV.ask = null; sidesTell(); return SV.may; }));
}
function sidesText() {
  if (SV.say === 'bad') return 'Not saved for everyone: no answer. Press a side again.'; if (SV.may && SV.fight) return SV.say === 'wait' ? 'Saving…' : SV.say === 'ok' ? 'Saved for everyone who opens this fight.' : 'What you set here is saved for everyone who opens this fight.';
  return SV.saved ? 'An FC set the sides of this fight for everyone. What you change shows only on your screen.' : 'What you change is kept in the link you copy.' + (SV.fight ? ' An FC or Admin who is logged in on the map sets it for everyone.' : '');
}
function sidesTell() { const t = sidesText(); for (const id of ['hsSave', 'sdSave']) if ($(id) && $(id).textContent !== t) $(id).textContent = t; }
function sidesSave(id, to) { /* a press: sent a moment later, together with the next ones. No id = back to automatic */
  if (!SV.touched && !SV.saved) SV.base = Object.fromEntries((new URLSearchParams(Q).get('s') || '').split(',').filter((x) => /^\d{5,12}:[ABC]$/.test(x)).map((x) => x.split(':'))); SV.touched = true; if (!SV.fight) return; if (id) SV.set[id] = to; else { SV.set = {}; SV.base = {}; SV.clear = true; } SV.say = SV.may ? 'wait' : ''; sidesTell(); clearTimeout(SV.tmr); SV.tmr = setTimeout(sidesSend, 350);
}
async function sidesSend() { /* one save at a time, so the last press is also the last to arrive */
  clearTimeout(SV.tmr); SV.tmr = 0; if (SV.busy) return; SV.busy = true;
  while (SV.clear || Object.keys(SV.set).length) {
    const set = SV.set, clear = SV.clear; SV.set = {}; SV.clear = false; const may = await sidesMay(); if (may === false) { SV.say = ''; break; }
    try { if (may === null) throw new Error('no answer'); SV.say = 'wait'; sidesTell(); let j = null; if (clear) j = await sidesCall({ ...SV.fight, clear: true }); if (Object.keys(set).length) j = await sidesCall({ ...SV.fight, set, base: SV.base }); SV.base = {}; SV.saved = j.sides || {}; SV.say = 'ok'; }
    catch (_) { SV.set = SV.clear ? SV.set : { ...set, ...SV.set }; SV.clear = SV.clear || clear; SV.say = 'bad'; break; } /* kept: it goes along with the next press */
  }
  SV.busy = false; sidesTell(); if (SV.say === 'ok' && D && !D.demo && !D.corpView && D.G.some((g) => SV.saved[g.id] && SV.saved[g.id] !== g.side) && savedUse()) showAgain(); /* another FC had set one too */
}
window.addEventListener('pagehide', () => { /* leaving right after a press: sent at once, nothing can be waited for any more */
  if (!SV.tmr || !SV.may || !PASS.t || SV.busy) return; clearTimeout(SV.tmr); SV.tmr = 0; const go = (b) => fetch(relayUrl() + '/r/n8rth/sides', { method: 'POST', keepalive: true, headers: { Authorization: 'Bearer ' + PASS.t, 'Content-Type': 'application/json' }, body: JSON.stringify({ ...SV.fight, ...b }) }).catch(() => { /* gone */ });
  if (SV.clear) go({ clear: true }); if (Object.keys(SV.set).length) go({ set: SV.set, base: SV.base }); SV.clear = false; SV.set = {};
});
/* ---------- 0.17.104: our corporation alone, in The hunt ---------- */
const CV = { on: false }; try { CV.on = localStorage.getItem('nbo.hunt.who') === 'corp'; } catch (_) { /* storage blocked */ }
const corpWant = () => LOOK.hunt && CV.on;
function corpCut(raw, sideOf) { /* the kills our corporation was on, and how sides go then: we are the corporation, friends are neither, the enemy stays the enemy */
  const mine = (k) => +k.v[1] === OURCORP || (k.all || k.a).some((x) => +x[1] === OURCORP), kills = raw.filter(mine).map((k) => (k.own ? { ...k, a: [...k.a, ...k.own] } : k)); /* own: ours who are not among the 40 who did the most damage */ return { kills, can: kills.length > 0 && raw.some((k) => [k.v, ...k.a].some((x) => +x[1] !== OURCORP && sideOf(x[1], x[2]) === 'A')) };
}
const AFF = new Map(); /* pilots of a fleet record: whose corporation, from the killmails, else from EVE */
async function corpPilots(fleet, raw) {
  for (const k of raw) for (const x of [k.v, ...(k.all || k.a)]) if (x[0]) AFF.set(+x[0], +x[1]); const miss = fleet.pilots.map((p) => +p.id).filter((id) => !AFF.has(id)).slice(0, 900);
  if (miss.length) try { const l = await timed(ESI + '/characters/affiliation/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(miss) }, (r) => (r.ok ? r.json() : []), 5000); for (const x of l) AFF.set(+x.character_id, +x.corporation_id); } catch (_) { /* who is not known stays in */ }
  return { ...fleet, pilots: fleet.pilots.filter((p) => !AFF.has(+p.id) || AFF.get(+p.id) === OURCORP) };
}
let corpAsked = false; /* the view asked for last: D may still be the one before */
function setCorp(on, once) { if (CV.on === on && corpAsked === on) return Promise.resolve(); CV.on = on; if (!once) try { localStorage.setItem('nbo.hunt.who', on ? 'corp' : 'alli'); } catch (_) { /* storage blocked */ } return showAgain(); }
