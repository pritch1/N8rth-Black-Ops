/* "The hunt", the second look of the same report: the result, the steps, the awards, what we killed and what we flew. hunt-play.js has its replay. */
/* Which look is on is remembered in this browser; ?look=hunt or ?look=classic in the address counts for that page only. Both looks show the same D and N. */
const LOOK = { hunt: false, flew: false };
try { const w = new URLSearchParams(location.search).get('look'); LOOK.hunt = (w === 'hunt' || w === 'classic' ? w : localStorage.getItem('nbo.look')) === 'hunt'; } catch (_) { LOOK.hunt = /[?&]look=hunt\b/.test(location.search); }
/* data/hulls.json, from EVE's own type data: [hull, faction, the corporation that designed it, meta group] */
let HULL = null, hullP = null;
const hullOf = (sid) => (HULL && HULL.get(+sid)) || [0, 0, 0, 0];
function hullsRead() { if (!hullP) hullP = jget('data/hulls.json').then((j) => { CUT = new Set(j.cut || []); HULL = new Map(j.hulls.map((h) => [h[0], h])); }).catch(() => { hullP = null; HULL = new Map(); }); return hullP; }
/* the factions whose emblem (art/f*.png) and big shape (art/b*.png) are EVE's own, and the ground each stands on */
const FACT = { 500001: ['Caldari', '#26323b'], 500002: ['Minmatar', '#3a2020'], 500003: ['Amarr', '#3f3216'], 500004: ['Gallente', '#1c3330'], 500006: ['CONCORD', '#33301a'], 500010: ['Guristas', '#3d2a10'], 500011: ['Angel Cartel', '#2b2f38'], 500012: ['Blood Raiders', '#3d1414'], 500014: ['ORE', '#38301a'],
  500016: ['Sisters of EVE', '#2b3033'], 500017: ['Society of Conscious Thought', '#36331a'], 500018: ["Mordu's Legion", '#2a3230'], 500019: ["Sansha's Nation", '#28332a'], 500020: ['Serpentis', '#343120'], 500026: ['Triglavian Collective', '#3a1a1a'], 500027: ['EDENCOM', '#1f2a3c'], 500029: ['Deathless Circle', '#3b2414'] };
const DEMO_HULL = { Redeemer: 22428, Widow: 22436, Sin: 22430, Falcon: 11957, Rapier: 11963, Hound: 12034, Manticore: 12032, Nemesis: 11377, Purifier: 12038, Muninn: 12015, Scimitar: 11978, Cerberus: 11993, Zealot: 12003, Basilisk: 11985, Guardian: 11987, Sleipnir: 22444, Eagle: 12011, Ishtar: 12005, Curse: 20125, Moros: 19724 };
const hsid = (x) => x.sid || (D.demo && DEMO_HULL[x.ship]) || 0;
const hpic = (sid, size, ship) => (sid && !D.lite ? '<img alt="" loading="lazy" src="' + IMG + '/types/' + (+sid) + '/render?size=' + (size || 512) + '">' : '<span>' + E(ship || '') + '</span>');
const emblem = (sid, cls) => { const f = hullOf(sid)[1]; return FACT[f] ? '<img class="' + (cls || '') + '" alt="' + E(FACT[f][0]) + '" title="' + E(FACT[f][0]) + '" src="art/f' + f + '.png">' : ''; };
const corner = (sid) => { const m = hullOf(sid)[2], f = m === 2 ? 'tech2' : m === 14 ? 'tech3' : m === 4 ? 'navy' : ''; return f ? '<img class="corner" alt="' + { tech2: 'Tech II', tech3: 'Tech III', navy: 'Faction' }[f] + '" src="art/' + f + '.png">' : ''; };
/* every ship stands before its faction's emblem, on the faction's colour (the owner, 24 Dec 2026). CUT: the ships there is a cut-out of; the others keep EVE's picture */
let CUT = new Set();
const facBack = (sid, cls) => { const f = hullOf(sid)[1], g = FACT[f] && '#' + [1, 3, 5].map((i) => Math.min(255, Math.round(1.75 * parseInt(FACT[f][1].slice(i, i + 2), 16))).toString(16).padStart(2, '0')).join(''); return !g || !CUT.has(+sid) || D.lite ? '' : '<span class="fac ' + (cls || '') + '" style="--g:' + g + '"><img class="fb f' + f + '" alt="" loading="lazy" src="art/b' + f + '.png"><img alt="" loading="lazy" src="art/s' + (+sid) + '.webp"></span>'; };
const ownFac = (sid) => !!facBack(sid);
const shipShot = (sid, size, ship) => facBack(sid) || hpic(sid, size, ship);

/* ---------- who fought ---------- */
const OURCORP = 98335809;
function huntSide(sd) { /* our side goes by its corporation when that is at least half of it, else by its biggest alliance; the other side always by its biggest alliance */
  if (D.demo) return sd === 'A' ? { name: 'The Northerners', corp: OURCORP, dir: 'corporations', id: OURCORP } : { name: 'Demo Alliance B', corp: 0, dir: '', id: 0 };
  const who = new Map(); for (const k of D.K) { if (k.v === sd && k.vid) who.set(k.vid, k.cid); for (const x of k.at) if (x.side === sd && x.id) who.set(x.id, x.corp); }
  const c = new Map(); for (const id of who.values()) if (id) c.set(id, (c.get(id) || 0) + 1);
  const top = [...c].sort((a, b) => b[1] - a[1])[0] || [0, 0], gs = D.G.filter((g) => g.side === sd);
  if (sd === 'A' && top[0] && top[1] * 2 >= who.size) { const n = top[0] === OURCORP ? 'The Northerners' : NAMES.get(top[0]); if (n) return { name: n, corp: top[0], dir: 'corporations', id: top[0] }; }
  const g = gs[0]; if (!g) return sd === 'A' && !D.neutral ? { name: 'The Northerners', corp: OURCORP, dir: 'corporations', id: OURCORP } : { name: sd === 'A' ? 'Us' : 'Nobody', corp: top[0], dir: '', id: 0 };
  const alli = D.K.some((k) => k.aid === g.id || k.at.some((x) => x.alli === g.id));
  return { name: g.name, more: gs.length - 1, corp: top[0], dir: alli ? 'alliances' : 'corporations', id: g.id };
}
const crest = (s) => (s.id && !D.lite ? '<div class="crest"><img alt="" src="' + IMG + '/' + s.dir + '/' + (+s.id) + '/logo?size=256"></div>' : '<div class="crest no" aria-hidden="true">' + E(String(s.name).split(' ').pop().slice(0, 1).toUpperCase()) + '</div>');
/* EVE publishes the colours a corporation chose (since July 2026): the stripe is the winner's, everything else keeps its meaning */
const PAL = new Map([[OURCORP, '#5fb4d6']]);
async function stripeOf(corp, them) {
  if (PAL.has(corp)) return PAL.get(corp); let c = them ? '#ff5146' : '#5fb4d6';
  if (corp && !D.demo) try { const p = (await jget('https://esi.evetech.net/corporations/' + (+corp) + '?compatibility_date=2026-07-21')).palette || {}; for (const x of [p.secondary_color, p.main_color, p.tertiary_color]) if (/^#[0-9a-f]{6}$/i.test(x) && Math.max(...[1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16))) > 90) { c = x; break; } } catch (_) { /* the usual colour */ }
  PAL.set(corp, c); return c;
}

/* ---------- the parts ---------- */
const shipsOnly = (a) => a.filter((k) => !isPod(k.sid)).length;
const landed = () => N.arrive !== null && (D.demo || D.arriveThere); /* a recorded jump into the system of the first kill */
const firstWin = () => N.wins.find((k) => !isPod(k.sid)) || N.wins[0];
const iskZ = (m) => (m ? iskS(m) : '0 ISK'); /* "0m" reads like no minutes */
const bare = (s) => String(s).replace(/\.$/, ''); /* "Weapons Of Mass Production." */
const longDur = (m) => (m >= 60 ? Math.floor(Math.round(m) / 60) + 'h ' + Math.round(m) % 60 + 'm' : dur(m));
const wordy = (s) => { const n = Math.max(...String(s).split(/[\s-]+/).map((x) => x.length)); return n > 15 ? ' xs' : n > 11 ? ' s' : ''; }; /* long names in smaller letters, never broken in the middle */
function huntHead(us, them) {
  if (!D.K.length) return 'A quiet night'; if (!N.wins.length && !N.losses.length) return 'Not our fight'; const e = N.eff; if (!shipsOnly(N.wins) && !shipsOnly(N.losses)) return D.K.length === 1 ? 'Only a pod' : 'Only pods';
  return e >= 55 ? bare(us.name) + ' won the night' : e >= 45 ? 'A close one' : !D.demo && !D.G.some((g) => g.side === 'B') ? 'A bad night' : bare(them.name) + ' won the night';
}
function huntSteps() { /* only what is known: the landing needs a fleet record with a jump in it */
  const out = [], add = (t, n, s, i) => out.push({ t, n, s, i });
  if (D.demo) add(0, 'Cloaked', 'In position, nobody breathes'); else if (D.fleet) add(0, 'Cloaked', D.P.filter((p) => !p.km).length + ' in fleet');
  const first = firstWin();
  if (landed()) add(N.arrive, 'Cyno up', D.arriveBy ? D.arriveBy + ' jumps first' : 'The bridge opens');
  if (first) add(first.t, first.t <= D.K[0].t ? 'First blood' : 'First kill', landed() && first.t > N.arrive ? dur(first.t - N.arrive) + ' after the cyno' : first.ship + ', ' + iskS(first.isk), first.i);
  if (N.best && N.best !== first) add(N.best.t, 'The big one', N.best.ship + ', ' + iskS(N.best.isk), N.best.i);
  if (N.ouch && !isPod(N.ouch.sid) && (N.iskL > N.iskK || !N.best || N.ouch.isk > N.best.isk)) add(N.ouch.t, 'The bad one', N.ouch.ship + ', ' + iskS(N.ouch.isk), N.ouch.i);
  if (D.K.length) add(D.fleet ? Math.max(D.end, N.t1) : N.t1, 'Gone', D.fleet ? D.P.filter((p) => p.d === null).length + ' of ' + D.P.length + ' home' : 'The last kill');
  return out.sort((a, b) => a.t - b.t);
}
function bigAward(k, title, say, cls) {
  const sid = hsid(k); return '<button type="button" class="card ' + cls + '" data-kill="' + k.i + '"><span class="tx"><span class="hd">' + title + emblem(sid) + '</span><span><span class="v">' + iskS(k.isk) + '</span><br><span class="w">' + E(k.ship + ', ' + k.vn) + '</span><br>' + E(say) + '</span></span><span class="pc">' + shipShot(sid, 1024, k.ship) + corner(sid) + '</span></button>';
}
const smallAward = (title, who, why, x, item) => { const sid = item ? 0 : hsid(x); return '<div class="sm">' + (item ? (D.demo || D.lite ? '' : '<div class="pc item"><img alt="" loading="lazy" src="' + IMG + '/types/' + (+item) + '/icon?size=64"></div>') : '<div class="pc">' + shipShot(sid, 512, x.ship) + corner(sid) + '</div>') + '<div class="tx"><div class="ah"><div class="a">' + E(title) + '</div>' + (item ? '' : emblem(sid)) + '</div><div class="w' + wordy(who) + '">' + E(who) + '</div><div class="y">' + E(why) + '</div></div></div>'; };
function lobby() { /* Back to the lobby: the most pods sent home; without a single pod it goes to the most final blows */
  const m = new Map(); for (const k of N.wins) if (isPod(k.sid) && k.fbx && !k.fbx.foe) { const e = m.get(k.fbx.id) || { x: k.fbx, n: 0 }; e.n++; m.set(k.fbx.id, e); }
  if (D.demo) { const p = D.P.find((q) => q.ship === 'Purifier'); return { n: p.n, ship: p.ship, sid: p.sid, pods: 2 }; }
  const top = [...m.values()].sort((a, b) => b.n - a.n)[0]; if (!top) return null;
  const p = D.P.find((q) => q.id === top.x.id) || top.x; return { n: top.x.n, ship: p.ship, sid: isPod(p.sid) ? top.x.sid : p.sid, pods: top.n };
}
function huntAwards() {
  const out = [], L = lobby(), fb = N.topFb, blows = (p) => p.fb + ' final blow' + (p.fb === 1 ? '' : 's') + ', ' + p.ship;
  if (L) out.push(smallAward('Back to the lobby', L.n, L.pods + ' pod' + (L.pods === 1 ? '' : 's') + ' sent home', L)); else if (fb) out.push(smallAward('Back to the lobby', fb.n, blows(fb), fb));
  if (L && fb) out.push(smallAward('Most final blows', fb.n, blows(fb), fb));
  if (N.topDmg) out.push(smallAward('Top damage', N.topDmg.n, num(N.topDmg.dmg) + (N.totDmg ? ', ' + Math.round(100 * N.topDmg.dmg / N.totDmg) + '% of ours' : ''), N.topDmg));
  if (N.chang) out.push(smallAward(CHANG[0], N.chang.n, CHANG[1] + ' ' + N.chang.kills + ' kills', N.chang));
  if (N.spoon) out.push(smallAward('Wooden spoon', N.spoon.n, num(N.spoon.dmg) + ' damage, ' + bant(ROAST_SPOON, N.spoon.n), N.spoon));
  if (N.bestDrop) out.push(smallAward('Best drop', iskS(N.bestDrop.bi.isk), (N.bestDrop.bi.qty > 1 ? N.bestDrop.bi.qty + ' x ' : '') + N.bestDrop.bi.name, null, N.bestDrop.bi.id || 1));
  return (N.best || N.ouch ? '<div class="aw2">' + (N.best ? bigAward(N.best, 'Kill of the night', bant(ROAST_KILL, N.best.vn + N.best.t), '') : '') + (N.ouch ? bigAward(N.ouch, N.ouch.isk >= 10000 ? 'Tiger King award' : 'Lossmail of the night', ouchLine(N.ouch), 'l') : '') + '</div>' : '') + (out.length ? '<div class="aw5">' + out.join('') + '</div>' : '');
}
const HUNT_OUCH = ['It went out with a very loud bang.', 'It was last seen as a very expensive firework.', 'It gave the other side an early Christmas.', 'It is now a conversation piece at the bottom of the killboard.'];
const ouchLine = (k) => lossLine(k) || bant(HUNT_OUCH, k.vn + k.t);
function plates(list, big, foot) { /* list: { sid, ship, w (what its size stands for), n, note }; one plate for each faction, wide and with big pictures where there was much */
  const m = new Map(); for (const x of list) { const f = hullOf(x.sid)[1], key = FACT[f] ? f : 0, e = m.get(key) || { f: key, n: 0, w: 0, isk: 0, lost: 0, hs: [] }; e.n += x.n; e.w += x.w; e.isk += x.isk || 0; e.lost += x.lost || 0; e.hs.push(x); m.set(key, e); }
  const all = [...m.values()].sort((a, b) => b.w - a.w), tot = all.reduce((t, e) => t + e.w, 0) || 1, max = Math.max(1, ...list.map((x) => x.w));
  return all.map((e) => {
    const hs = e.hs.sort((a, b) => b.w - a.w), show = hs.filter((x) => x.sid).slice(0, all.length > 6 ? 4 : 7), rest = new Map(); for (const x of hs) if (!show.includes(x)) rest.set(x.ship, (rest.get(x.ship) || 0) + x.n);
    const px = (x) => Math.round(68 + (big - 68) * Math.sqrt(x.w / max)), grow = (0.55 + 3 * Math.sqrt(e.w / tot)).toFixed(2);
    return '<article class="plate" style="flex:' + grow + ' 1 ' + Math.min(420, Math.max(e.f && FACT[e.f][0].length > 16 ? 285 : 215, 46 + show.slice(0, 2).reduce((t, x) => t + px(x), 0))) + 'px' + (e.f ? ';background:' + FACT[e.f][1] : '') + '">' + (e.f ? '<img class="bk" alt="" loading="lazy" src="art/b' + e.f + '.png">' : '') + '<div class="hd">' + (e.f ? '<img alt="" src="art/f' + e.f + '.png">' : '') + '<div class="nm' + (e.f && FACT[e.f][0].length > 16 ? ' s' : '') + '">' + E(e.f ? FACT[e.f][0] : 'Others') + '<small>' + E(foot(e)) + '</small></div></div><div class="ct">' + e.n + '</div><div class="hulls2">' +
      show.map((x) => '<div class="hu" style="width:' + px(x) + 'px"><div class="pc' + (ownFac(x.sid) ? ' cut' : '') + '">' + shipShot(x.sid, 512, x.ship) + corner(x.sid) + '</div><b>' + E((x.many > 1 ? x.many + ' ' : '') + x.ship) + '</b><span>' + E(x.note) + '</span>' + '</div>').join('') + '</div>' +
      (rest.size ? '<div class="rest">and ' + E([...rest].slice(0, 6).map(([n, c]) => c + ' ' + n).join(', ') + (rest.size > 6 ? ' and more' : '')) + '</div>' : '') + '</article>';
  }).join('');
}
function huntPlates() {
  const box = $('hplates'), b = document.querySelectorAll('#hunt [data-flew]'); for (const x of b) x.setAttribute('aria-pressed', String((x.dataset.flew === '1') === LOOK.flew));
  if (!LOOK.flew) { const m = new Map(); for (const k of N.wins) { if (isPod(k.sid)) continue; const e = m.get(k.ship) || { sid: hsid(k), ship: k.ship, w: 0, isk: 0, n: 0, many: 0 }; e.n++; e.many++; e.isk += k.isk; e.w = Math.max(1, e.isk); m.set(k.ship, e); } /* one picture for each hull */
    box.innerHTML = plates([...m.values()].map((e) => Object.assign(e, { note: iskS(e.isk) })), 236, (e) => iskS(e.isk)) || '<p class="hnote">No enemy ship died.</p>'; return; }
  const home = D.demo || D.fleet; /* only a fleet record knows who came home: a killmail list may miss a loss */
  const m = new Map(); for (const p of oursFlown()) { const sid = hsid(p); if (isPod(p.sid) || !p.ship || p.ship === '?' || p.ship === 'no ship type') continue; const e = m.get(p.ship) || { sid, ship: p.ship, w: 0, n: 0, lost: 0 }; e.n++; e.w++; if (p.d !== null) e.lost++; m.set(p.ship, e); }
  box.innerHTML = plates([...m.values()].map((e) => Object.assign(e, { note: e.n + (e.lost ? ', lost ' + e.lost : !home ? '' : e.n > 1 ? ', all home' : ', home') })), 110 + 21 * Math.min(6, Math.max(1, ...[...m.values()].map((e) => e.n)) - 1), (e) => (!home ? (e.lost ? e.lost + ' of ' + e.n + ' lost here' : D.kind === 'roam' ? '' : 'None lost here') : e.lost ? e.n - e.lost + ' of ' + e.n + ' came home' : e.n > 1 ? 'All came home' : 'Came home')) || '<p class="hnote">No ships of ours were seen.</p>';
}
/* ---------- the page ---------- */
let huntNo = 0; const asked = new Map(); /* names are asked for once; who needs them later waits for the same request */
async function huntReads() { /* which faction built what (our own file) and the names only this look needs */
  const ask = async (ids) => { const need = [...ids].filter((id) => id > 0 && !NAMES.has(+id)), miss = need.filter((id) => !asked.has(+id)).slice(0, 400); if (miss.length) { const p = Promise.resolve(namesFor(miss)).catch(() => { /* then without them */ }); for (const id of miss) asked.set(+id, p); } await Promise.all(need.map((id) => asked.get(+id))); };
  const corps = new Set(), d = D; if (!d.demo) for (const k of d.K) { if (k.v !== 'C') corps.add(k.cid); for (const x of k.at) if (x.side !== 'C') corps.add(x.corp); }
  await Promise.all([ask(corps), HULL || hullsRead()]);
}
async function renderHunt() { /* it waits a moment for the emblems and names; when they take longer the page is drawn without them, and once more when they are there */
  DEB.k = DEB.l = false; const no = ++huntNo, want = D, here = () => no === huntNo && want === D && LOOK.hunt; if (!LOOK.hunt) return;
  let drawn = false; const reads = huntReads().then(() => { if (drawn && here()) drawHunt(no, true); });
  await Promise.race([reads, new Promise((r) => { setTimeout(r, 1200); })]); if (here()) { drawn = true; drawHunt(no); }
}
function drawHunt(no, again) {
  const box = $('hunt'), cx = cxFocus(), at = S.P, hs = HS.open && $('hsides'), hsAt = hs && !hs.hidden ? hs.getBoundingClientRect().top : null, foc = box.contains(document.activeElement) ? document.activeElement.id : '';
  const us = huntSide('A'), them = huntSide('B'), a = shipsOnly(N.wins), b = shipsOnly(N.losses), won = N.eff >= 45;
  const side = (s, c, isk, did) => '<div class="hside ' + c + '">' + crest(s) + '<div><div class="hname">' + E(s.name) + (s.more > 0 ? '<small>+' + s.more + (s.more === 1 ? ' group' : ' groups') + '</small>' : '') + '</div><div class="hisk" id="hisk' + c + '">' + iskZ(isk) + '</div><div>' + did + '</div></div></div>';
  const head = huntHead(us, them), win = / won the night$/.test(head) ? (N.eff >= 55 ? us : them) : null; /* the winner's own logo, faded behind the result */
  const none = !N.wins.length && !N.losses.length && D.K.length > 0; box.classList.toggle('none', none); /* a fight without us has no score */
  box.innerHTML = '<div class="htop">' + (win && win.id && !D.lite ? '<img class="wlogo" alt="" src="' + IMG + '/' + win.dir + '/' + (+win.id) + '/logo?size=512">' : '') + '<div class="stripe"></div><h2>' + E(head) + '</h2><div class="hwhen">' + E(D.sys.slice(0, 3).join(', ') + (D.sys.length > 3 ? ' and ' + (D.sys.length - 3) + ' more' : '') + ', ' + new Date(D.T0 * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) + ', ' + spanTxt(' to ') + ' EVE') + '</div><div class="hvs">' + side(us, 'a', N.iskK, 'destroyed') + '<div class="hsc"><div class="hscore' + (String(a).length + String(b).length > 3 ? ' long' : '') + '" role="img" aria-label="Ships: we killed ' + a + ', we lost ' + b + '"><span id="hsA">' + a + '</span><i></i><b id="hsB">' + b + '</b></div><div class="hsl">ships killed</div></div>' + side(them, 'b', N.iskL, them.name === 'Nobody' && N.losses.length ? 'we lost' : 'destroyed') + '</div>' + (none ? '<p class="hnone">None of our pilots are on these kills.</p>' : '') + (canSides() ? '<div class="hsgo">' + (D.canCorp ? '<div class="hswho" role="group" aria-label="Whose kills">' + [['corp', 'Our corp'], ['alli', 'Alliance']].map(([k, t]) => '<button type="button" id="hsw' + k + '" data-who="' + k + '" aria-pressed="' + ((k === 'corp') === !!D.corpView) + '">' + t + '</button>').join('') + '</div>' : '') + '<button type="button" class="hlink" id="hsGo" data-hs="go" aria-expanded="' + (HS.open && !D.corpView) + '" aria-controls="hsides">Change sides</button></div>' : '') + '</div>' + (canSides() ? '<section class="hsides dl" id="hsides" aria-label="Who is on which side"' + (HS.open && !D.corpView ? '' : ' hidden') + '>' + huntSides() + '</section>' : '') +
    '<section class="hdeb" id="hdeb" aria-label="The debrief">' + debrief() + '</section><section class="tale" id="htale" aria-label="The story" hidden></section>' +
    (D.K.length ? (none || a + b === 0 ? '' : '<div class="hfun"><h2>' + E($('heroH').textContent) + '</h2></div>') + '<ol class="hsteps" id="hsteps" aria-label="The hunt, step by step"></ol><section class="hplay" id="hplay" aria-label="The replay"></section>' : '') +
    (N.best || N.ouch ? '<div class="hs" id="hawards"><h2>Awards</h2>' + huntAwards() + '</div>' : '') +
    '<div class="hs" id="hbuilt"><div class="tabs" role="group" aria-label="Show"><button type="button" data-flew="0">What we killed</button><button type="button" data-flew="1">What we flew</button></div><div class="plates" id="hplates"></div></div>' +
    '<div class="hend"><div class="hrow"><button type="button" class="hb pri" data-do="cpDisc">Copy for Discord</button><button type="button" class="hb" data-do="cpLink">Copy the link</button></div><p class="hnote">' + E([$('notes').hidden ? '' : $('notes').textContent, $('keep').hidden ? '' : $('keep').textContent].filter(Boolean).join(' ')) + (D.demo ? '' : (D.kind === 'roam' ? ' <button type="button" class="hlink" data-classic="roam">See the route on the map, in Classic</button>' : canSides() ? ' <button type="button" class="hlink" data-hs="open">A group on the wrong side? Change it</button>' : '')) + '</p><div class="stripe"></div></div>';
  cxDraw(); huntPlates(); huntLane(); if (again) { S.P = at; huntDraw(); } if (hsAt !== null && $('hsides')) scrollBy({ top: $('hsides').getBoundingClientRect().top - hsAt, behavior: 'instant' }); /* the list stays under the finger when the heading above gets longer */
  { const f = /^hs/.test(foc) ? $(foc) || $('hsDone') || $('hsGo') : again && foc ? $(foc) : null; if (f) f.focus({ preventScroll: true }); } cxBack(cx);
  const w = won ? us : them; stripeOf(w.corp, !won).then((c) => { if (no === huntNo) box.style.setProperty('--win', c); });
}
function setLook(hunt, to) {
  if (S.playing) setPlaying(false); LOOK.hunt = hunt; try { localStorage.setItem('nbo.look', hunt ? 'hunt' : 'classic'); } catch (_) { /* no storage */ }
  showLook(); if (D && D.canCorp && corpWant() !== corpAsked) { V.playing = false; huntSpeed(false); showAgain().then(() => { const el = to && $(to); if (el) el.scrollIntoView(); }); return; } /* Classic always shows the whole side */
  if (D) { S.P = hunt ? S.P : S.a; if (hunt) { V.playing = false; renderHunt(); } else { huntSpeed(false); fitView(); syncSlider(); showFight(); } }
  if (to) { const el = $(to); if (el) el.scrollIntoView(); }
}
function showLook() { document.body.classList.toggle('look-hunt', LOOK.hunt); $('hunt').hidden = !LOOK.hunt || !$('err').hidden; for (const b of document.querySelectorAll('[data-look]')) b.setAttribute('aria-pressed', String((b.dataset.look === 'hunt') === LOOK.hunt)); }
function bindHunt() {
  showLook();
  $('lookSeg').addEventListener('click', (e) => { const b = e.target.closest('[data-look]'); if (b && (b.dataset.look === 'hunt') !== LOOK.hunt) setLook(b.dataset.look === 'hunt'); });
  $('hunt').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.flew) { LOOK.flew = d.flew === '1'; huntPlates(); } else if (d.do) $(d.do).click(); else if (d.put || d.hs || d.who) sidesClick(d); else if (d.classic) setLook(false, d.classic); else if (d.deb) debToggle(d.deb); else if (d.kill) openKill(D.K[+d.kill]); else huntClick(b); });
}
