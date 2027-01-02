/* offers: roPipCan, roPipOpen, roPipClose, roPipDraw */
/* roamwin: the small window (0.17.114): a browser window that stays on top of EVE (Document Picture-in-Picture; Chrome, Edge and what is built on them, from version 116).
   All your characters at once: where each one is, the nearest kill, capital pilots nearby. It shows nothing of EVE's own window and sends nothing to it. */
const roPipCan = () => 'documentPictureInPicture' in window && isSecureContext && innerWidth > 700;
const RW = { t: 0, n: 0 };
async function roPipOpen() { /* only a press may open it: the browser's rule */
  if (RO.pip) { roPipClose(); return; }
  let w; try { w = await window.documentPictureInPicture.requestWindow({ width: 300, height: Math.min(420, 70 + 108 * Math.max(1, roChars().length)) }); } catch (_) { flash('This browser did not open the small window.'); return; }
  RO.pip = w; const st = w.document.createElement('style'); st.textContent = document.querySelector('style').textContent; w.document.head.append(st); w.document.title = 'NØRTH-BLACK-OPS'; w.document.documentElement.lang = 'en'; w.document.body.className = 'rpip';
  w.addEventListener('pagehide', () => { if (RO.pip === w) { RO.pip = null; roAll(); } });
  RW.n = 0; w.setInterval(() => { /* this window is always in view, so its clock runs at full speed while the page itself is behind EVE and slowed down by the browser */
    if (RO.pip !== w || LG.state !== 'in') return; RW.n++; if (document.hidden) { if (RW.n % 2 === 0) pollNow(); if (RW.n % 4 === 0) altTick(); roStart(); } roPipDraw();
  }, 5000);
  roStart(); roAll();
}
function roPipClose() { const w = RO.pip; RO.pip = null; if (w) try { w.close(); } catch (_) { /* gone already */ } }
function roPipDraw() {
  const w = RO.pip; if (!w) return; const l = [];
  for (const c of roChars()) {
    const b = btn('mc' + (c.id === (roChar() || {}).id ? ' me' : ''), undefined, () => { RO.who = c.id; RO.sel = -1; roWalk(); roAll(); if (RO.on) roGoMe(M.scale); invalidate(); }), t = el('div', 'mt'); t.append(el('b', '', c.name), el('span', '', c.sys >= 0 ? sName[c.sys] : c.wh || 'not known'));
    if (c.sys >= 0) {
      const s = el('i', '', secText(sSec[c.sys])); s.style.color = SEC_COLORS[sBand[c.sys]]; t.append(s); const d = gateHops(c.sys), k = RO.k.find((x) => roMins(x.t) < 60 && d[x.i] >= 0 && d[x.i] <= 5), n = roPilots().filter((o) => o.where.some(([i]) => d[i] >= 0 && d[i] <= 5)).length;
      b.append(t, el('div', k ? 'k' : 'q', k ? kbName(k.ship, 'A structure') + ' died ' + (d[k.i] ? jumpsWord(d[k.i]) + ' away' : 'here') + ', ' + roAge(roMins(k.t)) + ', ' + (k.n === 1 ? 'one pilot' : k.n + ' pilots') : RO.kAt ? 'No kills within 5 jumps' : 'Loading…')); if (n) b.append(el('div', 'cp', n + (n === 1 ? ' capital pilot bites' : ' capital pilots bite') + ' within 5 jumps'));
      const q = RB.l.filter((x) => roMins(x.b) < 60 && d[x.i] >= 0 && d[x.i] <= 5).sort((x, y) => d[x.i] - d[y.i])[0]; if (q) b.append(el('div', 'bm', 'Smartbombs in ' + sName[q.i] + (q.to >= 0 ? ', gate to ' + sName[q.to] : '') + ', ' + (d[q.i] ? jumpsWord(d[q.i]) + ' away' : 'here') + ', ' + roAge(roMins(q.b))));
    } else b.append(t);
    l.push(b);
  }
  if (!l.length) l.push(el('p', 'sub', 'You are logged out.')); w.document.body.replaceChildren(...l);
}
