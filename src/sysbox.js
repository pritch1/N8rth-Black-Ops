/* offers: bindSysBox, bindSysBoxes */
/* sysbox: the list under every box that asks for a system (0.17.82). It narrows with every letter: names that begin with what you typed first, then names that hold it.
   "1dq" and "1dq1a" both find 1DQ1-A. A pick is told to the box as an 'input' event of the kind the browser's own lists send, so each box does what it always did.
   Boxes: input[data-sys]; data-sys="fill" only fills in the name. */
const SB = { box: null, inp: null, l: [], at: -1 };
const sbName = (i) => i.n || sName[i];
function sbClose() { if (!SB.box) return; SB.box.hidden = true; if (SB.inp) { SB.inp.setAttribute('aria-expanded', 'false'); SB.inp.removeAttribute('aria-activedescendant'); } SB.l = []; SB.at = -1; }
function sbPlace() {
  SB.box.style.maxHeight = ''; const r = SB.inp.getBoundingClientRect(), h = SB.box.offsetHeight, vh = window.visualViewport ? window.visualViewport.height : innerHeight, below = vh - r.bottom - 8, w = Math.min(Math.max(r.width, 230), innerWidth - 12);
  SB.box.style.width = w + 'px'; SB.box.style.left = Math.max(6, Math.min(r.left, innerWidth - w - 6)) + 'px';
  const up = below < Math.min(h, 160) && r.top > below; if (h > (up ? r.top - 10 : below)) SB.box.style.maxHeight = Math.max(90, up ? r.top - 10 : below) + 'px'; /* never past the edge: it scrolls instead */
  SB.box.style.top = (up ? r.top - SB.box.offsetHeight - 4 : r.bottom + 4) + 'px';
}
function sbMark(k) {
  SB.at = k; [...SB.box.children].forEach((e, n) => { e.setAttribute('aria-selected', String(n === k)); if (n === k) e.scrollIntoView({ block: 'nearest' }); });
  if (k >= 0) SB.inp.setAttribute('aria-activedescendant', 'sb' + k); else SB.inp.removeAttribute('aria-activedescendant');
}
function sbShow(inp) {
  SB.inp = inp; const q = inp.value.trim(), j = inp.dataset.sys === 'all' ? whMatches(q, 8) : [], k = sysMatches(q, 8), l = (/^j?\d{2}/i.test(q) ? j.concat(k) : k.concat(j)).slice(0, 8); /* 0.17.112: the box on top knows wormhole systems too; those are objects, the others numbers */
  if (!q || !l.length || (l.length === 1 && sbName(l[0]).toLowerCase() === q.toLowerCase())) { sbClose(); return; }
  SB.l = l; SB.box.textContent = '';
  l.forEach((i, k) => {
    const o = el('div', 'sbo'); o.id = 'sb' + k; o.setAttribute('role', 'option'); const s = el('i', '', i.id ? i.cls : secText(sSec[i])); s.style.color = i.id ? WH_COL[i.cls] : SEC_COLORS[sBand[i]];
    o.append(el('b', '', sbName(i)), s, el('span', '', i.id ? i.fx || 'Wormhole space' : REGIONS[sReg[i]])); SB.box.append(o);
  });
  SB.box.hidden = false; inp.setAttribute('aria-expanded', 'true'); sbMark(-1); sbPlace();
}
function sbPick(k) {
  const inp = SB.inp, i = SB.l[k]; if (i === undefined) return; sbClose(); inp.value = sbName(i);
  inp.dispatchEvent(new window.InputEvent('input', { bubbles: true, inputType: 'insertReplacementText' }));
}
function bindSysBox(inp) { /* also for boxes made later (Send out) */
  for (const [k, v] of [['role', 'combobox'], ['aria-autocomplete', 'list'], ['aria-controls', 'sysBox'], ['aria-expanded', 'false']]) inp.setAttribute(k, v);
  inp.addEventListener('input', (e) => { if (e.inputType === 'insertReplacementText' || document.activeElement !== inp) sbClose(); else sbShow(inp); });
  inp.addEventListener('keydown', (e) => {
      if (SB.box.hidden || SB.inp !== inp) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sbMark((SB.at + (e.key === 'ArrowDown' ? 1 : SB.at < 0 ? 0 : -1) + SB.l.length) % SB.l.length); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); sbClose(); }
      else if (e.key === 'Enter' && (SB.at >= 0 || inp.dataset.sys === 'fill')) { e.preventDefault(); e.stopImmediatePropagation(); sbPick(Math.max(0, SB.at)); }
      else if (e.key === 'Enter' || e.key === 'Tab') sbClose();
    }, true);
  inp.addEventListener('blur', () => { if (SB.inp === inp) sbClose(); });
}
function bindSysBoxes() {
  SB.box = el('div', 'sbox'); SB.box.id = 'sysBox'; SB.box.setAttribute('role', 'listbox'); SB.box.setAttribute('aria-label', 'Systems'); SB.box.hidden = true; document.body.append(SB.box);
  SB.box.addEventListener('pointerdown', (e) => e.preventDefault()); /* the box keeps the cursor */
  SB.box.addEventListener('click', (e) => { const o = e.target.closest('.sbo'); if (o) sbPick([...SB.box.children].indexOf(o)); });
  document.querySelectorAll('input[data-sys]').forEach(bindSysBox);
  addEventListener('resize', () => { if (!SB.box.hidden) sbPlace(); });
  document.addEventListener('scroll', (e) => { if (!SB.box.hidden && !SB.box.contains(e.target)) sbPlace(); }, true);
}
