/* Sides set by an FC or Admin are saved for everybody who opens a report of that fight (relay /sides), and our corporation alone in The hunt. */
/* ---------- 0.17.104: saved sides ---------- */
const SV = { fight: null, saved: null, may: null, ask: null, tmr: 0, say: '' }; /* saved: { group: side } or null; may: may this pilot set them (null = not asked yet) */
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
async function buildSaved(got) { /* the names and the saved sides are asked for together, so nobody waits longer. Sides that come late are put in when they are there */
  const p = savedRead(got), d = await build(got), late = await Promise.race([p.then(() => false), new Promise((r) => { setTimeout(() => r(true), 1200); })]), n = moveN;
  if (late) { p.then(() => { if (GOT === got && n === moveN && D && !D.demo && savedUse()) showAgain(); }); return d; } return savedUse() ? build(got) : d;
}
const loggedIn = () => { try { return !!JSON.parse(localStorage.getItem('nbo.auth') || 'null').rt; } catch (_) { return false; } };
async function sidesCall(body) { const h = await intelHead(); if (!h.Authorization) throw new Error('no login'); if (body) h['Content-Type'] = 'application/json'; const r = await fetch(relayUrl() + '/r/n8rth/sides', { method: body ? 'POST' : 'GET', cache: 'no-store', keepalive: !!body, headers: h, body: body ? JSON.stringify(body) : undefined }); if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status }); return r.json(); }
function sidesMay() { /* asked once, when somebody opens the list or moves a group */
  if (SV.may !== null || !SV.fight || !relayUrl()) return Promise.resolve(!!SV.may); if (!loggedIn()) { SV.may = false; sidesTell(); return Promise.resolve(false); }
  return SV.ask || (SV.ask = sidesCall().then((j) => { SV.may = !!(j && j.edit); }, (e) => { if (e.status) SV.may = false; }).then(() => { SV.ask = null; sidesTell(); return !!SV.may; }));
}
function sidesText() {
  if (SV.may && SV.fight) return SV.say === 'wait' ? 'Saving…' : SV.say === 'ok' ? 'Saved for everyone who opens this fight.' : SV.say === 'bad' ? 'Not saved for everyone: the server did not answer. Press a side again.' : 'What you set here is saved for everyone who opens this fight.';
  return SV.saved ? 'An FC set the sides of this fight for everyone. What you change shows only on your screen.' : 'What you change is kept in the link you copy.' + (SV.fight ? ' FC and Admin set it for everyone.' : '');
}
function sidesTell() { for (const id of ['hsSave', 'sdSave']) if ($(id)) $(id).textContent = sidesText(); }
function sidesSave(parts) { /* a moment after the last press */
  if (!SV.fight) return; clearTimeout(SV.tmr); if (SV.may) SV.say = 'wait'; sidesTell();
  SV.tmr = setTimeout(async () => { const f = SV.fight; if (!await sidesMay()) return; SV.say = 'wait'; sidesTell(); const t = SV.tmr, sides = Object.fromEntries(parts.map((x) => x.split(':')));
    try { await sidesCall({ ...f, sides }); SV.saved = sides; if (t === SV.tmr) SV.say = 'ok'; } catch (_) { if (t === SV.tmr) SV.say = 'bad'; } sidesTell(); }, 500);
}
/* ---------- 0.17.104: our corporation alone, in The hunt ---------- */
const CV = { on: false }; try { CV.on = localStorage.getItem('nbo.hunt.who') === 'corp'; } catch (_) { /* storage blocked */ }
const corpWant = () => LOOK.hunt && CV.on;
function corpCut(raw, sideOf) { /* the kills our corporation was on, and how sides go then: we are the corporation, friends are neither, the enemy stays the enemy */
  const mine = (k) => +k.v[1] === OURCORP || (k.all || k.a).some((x) => +x[1] === OURCORP), kills = raw.filter(mine); return { kills, can: kills.length > 0 && raw.some((k) => [k.v, ...k.a].some((x) => +x[1] !== OURCORP && sideOf(x[1], x[2]) === 'A')) };
}
const AFF = new Map(); /* pilots of a fleet record: whose corporation, from the killmails, else from EVE */
async function corpPilots(fleet, raw) {
  for (const k of raw) for (const x of [k.v, ...(k.all || k.a)]) if (x[0]) AFF.set(+x[0], +x[1]); const miss = fleet.pilots.map((p) => +p.id).filter((id) => !AFF.has(id)).slice(0, 900);
  if (miss.length) try { const r = await fetch(ESI + '/characters/affiliation/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(miss) }); if (r.ok) for (const x of await r.json()) AFF.set(+x.character_id, +x.corporation_id); } catch (_) { /* who is not known stays in */ }
  return { ...fleet, pilots: fleet.pilots.filter((p) => !AFF.has(+p.id) || AFF.get(+p.id) === OURCORP) };
}
function setCorp(on, once) { if (CV.on === on) return Promise.resolve(); CV.on = on; if (!once) try { localStorage.setItem('nbo.hunt.who', on ? 'corp' : 'alli'); } catch (_) { /* storage blocked */ } return showAgain(); }
