/* The replay of "The hunt": ships on a line, kills above it and losses under it, bigger where they cost more. It shares its clock (S.P) with the classic replay. */
const HL = { a: 0, b: 1, tiles: [], last: null, sp: 1, W: 0, line: 0 };
const HUNT_SECS = 28; /* the whole fight, at 1x */
const huntEnd = () => Math.min(HL.b, D.end) - 1e-6; /* the end of the line can lie behind the end of the report */
const huntX = (t) => (t - HL.a) / (HL.b - HL.a);
function huntSpeed(on) { S.speed = on ? (HL.b - HL.a) * 60 / HUNT_SECS * HL.sp : +((document.querySelector('[data-sp].on') || {}).dataset || {}).sp || 10; }
function huntLane() { /* drawn once; huntDraw() only lights what has happened */
  const box = $('hplay'); if (!box) return;
  const from = Math.min(N.t0, landed() ? N.arrive : N.t0); const pad = Math.max(0.5, (N.t1 - from) * 0.05); HL.a = Math.max(0, from - pad); HL.b = Math.max(HL.a + 2, Math.min(D.end, N.t1 + pad)); HL.last = undefined;
  if (!S.playing) S.P = D.end;
  $('hsteps').innerHTML = huntSteps().map((s) => '<li data-t="' + s.t + '"><button type="button" data-seek="' + s.t + '"><span class="t">' + hm(s.t, true) + '</span><span><span class="n">' + E(s.n) + '</span><span class="s">' + E(s.s) + '</span></span></button></li>').join('');
  box.innerHTML = '<div><div class="lane" id="hlane"></div><div class="hclock"><span>' + hm(HL.a) + '</span><b id="hclock"></b><span>' + hm(HL.b) + '</span></div><button type="button" class="hline" id="hline"></button><input type="range" id="hslider" min="0" max="1000" step="1" aria-label="Replay time"><div class="hrow"><button type="button" class="hb pri big" data-play="1" id="hplayB"></button><button type="button" class="hb" data-play="2" id="hsp"></button><button type="button" class="hb" data-play="3">Whole fight</button><button type="button" class="hb" data-listen>Listen</button></div></div><div id="hnow" aria-live="off"></div>';
  $('hslider').addEventListener('input', () => { VO.follow = false; setPlaying(false); S.P = HL.a + +$('hslider').value / 1000 * (HL.b - HL.a); huntDraw(); });
  huntTiles(); huntDraw();
}
function huntTiles() {
  const lane = $('hlane'), W = lane.clientWidth || 900, f = Math.max(0.52, Math.min(1, W / 940)), ks = D.K.filter((k) => !isPod(k.sid) && k.v !== 'C'), max = Math.max(1, ...ks.map((k) => k.isk));
  const size = (k) => Math.round(f * (54 + 96 * Math.sqrt(k.isk / max))), big = Math.round(150 * f), line = 26 + 34 + big + 12, H = line + 12 + big + 40 + 26, placed = { A: [], B: [] };
  HL.W = W; HL.line = line;
  const tiles = new Set(); for (const k of ks.slice().sort((a, b) => b.isk - a.isk)) { const z = size(k), x = huntX(k.t) * W, L = placed[k.v]; if (L.every((q) => Math.abs(q.x - x) > (q.z + z) * 0.29)) { L.push({ x, z }); tiles.add(k); } }
  let s = '<div class="lab k">We killed</div><div class="lab l">We lost</div>' + (landed() ? '<div class="glow" id="hglow" style="left:' + (huntX(N.arrive) * 100).toFixed(2) + '%;top:' + (line + 2) + 'px"></div>' : '') + '<div class="axis" style="top:' + line + 'px"></div><div class="gone" id="hgone" style="top:' + line + 'px"></div><div class="head" id="hhead"></div>';
  for (const k of D.K) { const left = 'left:' + (huntX(k.t) * 100).toFixed(2) + '%', l = k.v === 'A', sid = hsid(k);
    if (!tiles.has(k)) { s += '<i class="dt ' + (l ? 'l' : k.v === 'C' ? 'c' : '') + '" data-t="' + k.t + '" title="' + E(k.ship + ', ' + iskS(k.isk)) + '" style="' + left + ';top:' + (l ? line + 9 : line - 12) + 'px"></i>'; continue; }
    const z = size(k), top = l ? line + 17 : line - 12 - z, edge = Math.max(0, Math.min(W - z, huntX(k.t) * W - z / 2));
    s += '<button type="button" class="tk ' + (l ? 'l' : '') + '" data-seek="' + k.t + '" data-t="' + k.t + '" aria-label="' + E(hm(k.t, true) + ' ' + (l ? 'we lost ' : 'we killed ') + k.ship + ', ' + iskS(k.isk)) + '" style="left:' + (edge / W * 100).toFixed(2) + '%;top:' + top + 'px;width:' + z + 'px;height:' + z + 'px">' + shipShot(sid, 256, k.ship) + corner(sid) + '</button>';
    const em = ownFac(sid) ? '' : emblem(sid, 'em'); if (em) s += em.replace('<img ', '<img data-t="' + k.t + '" style="left:' + ((edge + z / 2) / W * 100).toFixed(2) + '%;top:' + (l ? top + z + 4 : top - 36) + 'px" ');
  }
  lane.style.height = H + 'px'; lane.innerHTML = s; HL.tiles = [...lane.querySelectorAll('[data-t]')];
}
function huntNow(k) {
  const sid = k ? hsid(k) : D.demo ? 22428 : 0, l = k && k.v === 'A', c = k && k.v === 'C', top = k && HL.top === k.i ? (l ? 'The dearest loss, ' : 'Kill of the night, ') + hm(k.t) : '';
  const hl = $('hline'); hl.hidden = !k; hl.className = 'hline' + (l ? ' l' : ''); if (k) { hl.dataset.kill = k.i; hl.innerHTML = '<span>' + (l ? 'We lost' : c ? 'Third party lost' : 'We killed') + '</span><b>' + E(k.ship) + '</b><span>' + iskS(k.isk) + '</span>'; } /* a phone has the picture below its screen: what just died, right under the clock */
  if (!k) { $('hnow').innerHTML = '<div class="nowpic">' + (sid ? hpic(sid, 1024) : '') + '</div><div class="nowtx"><div><div class="who">' + (landed() && S.P >= N.arrive ? 'Cyno up' : 'Cloaked') + '</div><div class="nship">' + (landed() && S.P >= N.arrive ? 'Go, go, go' : 'Hold it') + '</div></div></div><p class="say">Nothing has died yet.</p>'; return; }
  const fb = k.fbx, line = l ? ouchLine(k) : fb ? fb.n + ' got the final blow, in a ' + fb.ship + '.' : '';
  $('hnow').innerHTML = '<div class="nowpic">' + (facBack(sid, 'come') || hpic(sid, 1024, k.ship)) + corner(sid) + '</div><div class="nowtx"><div><div class="who ' + (l ? 'l' : '') + '">' + (top || (l ? 'We lost it' : c ? 'A third party lost it' : 'We killed it')) + '</div><div class="nship">' + E(k.ship) + '</div><div class="nisk">' + iskS(k.isk) + '</div></div>' + emblem(sid) + '</div><p class="say">' + E(k.vn + (isPod(k.sid) && !l ? ' is back in the lobby. ' : '. ') + line) + '</p><button type="button" class="hlink" data-kill="' + k.i + '">The whole kill card</button>';
}
function huntDraw() {
  if (!LOOK.hunt || !$('hlane')) return;
  const P = Math.max(HL.a, Math.min(HL.b, S.P)), pct = (huntX(P) * 100).toFixed(2) + '%', whole = S.P >= huntEnd();
  let a = 0, b = 0, ka = 0, kb = 0, last = null; for (const k of D.K) { if (k.t > P + 1e-9 && !whole) break; if (k.v === 'B') { a += k.isk; if (!isPod(k.sid)) ka++; } else if (k.v === 'A') { b += k.isk; if (!isPod(k.sid)) kb++; } if (!isPod(k.sid) || !last) last = k; }
  $('hsA').textContent = ka; $('hsB').textContent = kb; $('hiska').textContent = iskZ(a); $('hiskb').textContent = iskZ(b);
  HL.top = -1; if (whole && !S.playing && !VO.open) { const best = N.best || N.ouch; if (best) { last = best; HL.top = best.i; } } /* the whole fight at once: its biggest moment, not its last */
  $('hgone').style.width = pct; $('hhead').style.left = 'min(' + pct + ',100% - 2px)'; $('hclock').textContent = hm(P, true); $('hslider').value = String(Math.round(huntX(P) * 1000));
  for (const el of HL.tiles) { const on = whole || +el.dataset.t <= P + 1e-9; if (on !== el.classList.contains('on')) { el.classList.toggle('on', on); if (el.classList.contains('tk')) el.classList.toggle('pop', on && S.playing); } }
  if ($('hglow')) $('hglow').style.opacity = whole ? 0.5 : P < N.arrive ? 0 : huntX(P) - huntX(N.arrive) < 0.09 ? 1 : 0.35;
  const li = [...$('hsteps').children]; let now = -1; li.forEach((x, i) => { if (whole || +x.dataset.t <= P + 1e-9) now = i; }); li.forEach((x, i) => { x.className = i === now ? 'now' : i < now ? 'done' : ''; });
  $('hplayB').textContent = S.playing ? 'Pause' : whole || P <= HL.a ? 'Play the hunt' : 'Carry on'; $('hsp').textContent = 'Speed ' + HL.sp + 'x';
  const key = last ? last.i + (HL.top === last.i ? 0.5 : 0) : landed() && P >= N.arrive ? -1 : -2; if (key !== HL.last) { HL.last = key; huntNow(last); }
}
function huntPlay() { if (VO.on) voPause(); VO.follow = false; if (!S.playing) { if (S.P >= huntEnd() || S.P < HL.a) S.P = HL.a; S.a = HL.a; S.b = HL.b; huntSpeed(true); } setPlaying(!S.playing); huntDraw(); }
function huntClick(b) {
  if (b.dataset.seek) { VO.follow = false; setPlaying(false); S.P = Math.max(HL.a, Math.min(HL.b, +b.dataset.seek)); huntDraw(); if (b.closest('#hsteps') && innerWidth <= 760) $('hplay').scrollIntoView({ block: 'start' }); }
  else if (b.dataset.play === '1') huntPlay(); else if (b.dataset.play === '2') { HL.sp = HL.sp === 4 ? 1 : HL.sp * 2; if (S.playing) huntSpeed(true); huntDraw(); } else if (b.dataset.play === '3') { VO.follow = false; setPlaying(false); S.P = D.end; huntDraw(); }
}
