/* The screen while a report loads: the landing page's phoenix in a ring of runes. The runes light up one by one with what has really been read. */
const LD = { on: false, f: 0 }, LD_RUNES = [...'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ'];
const runeRing = (arc, runes = LD_RUNES) => { const n = runes.length; return '<circle class="tr" cx="200" cy="200" r="150"/><circle class="arc"' + (arc ? ' id="' + arc + '"' : '') + ' cx="200" cy="200" r="150" pathLength="100" stroke-dasharray="0 100" transform="rotate(-90 200 200)"/><g class="runes">' + runes.map((r, i) => '<text x="200" y="32" text-anchor="middle" transform="rotate(' + (360 * i / n).toFixed(1) + ' 200 200)">' + r + '</text>').join('') + '</g>'; }; /* the ring itself: also around the small bird that says a voice is on its way */
function ldShow() {
  LD.on = true; LD.f = 0;
  $('ldRing').innerHTML = runeRing('ldArc');
  const e = $('load'); e.classList.remove('off'); e.hidden = false; ldSet(0.03);
}
function ldSet(f, count, note) { /* f = how much of the work is done, 0 to 1; it never goes back */
  if (!LD.on) return; LD.f = Math.max(LD.f, Math.min(1, f || 0)); const lit = Math.round(LD.f * LD_RUNES.length);
  $('ldArc').setAttribute('stroke-dasharray', (100 * LD.f).toFixed(1) + ' 100'); document.querySelectorAll('#ldRing text').forEach((t, i) => t.classList.toggle('lit', i < lit)); $('ldBar').setAttribute('aria-valuenow', String(Math.round(100 * LD.f)));
  if (count !== undefined) $('ldN').innerHTML = count ? '<b>' + E(count[0]) + '</b> ' + E(count[1]) : ''; $('ldNote').textContent = note || '';
}
function ldDone(now) { if (!LD.on) return; ldSet(1); LD.on = false; const e = $('load'); e.classList.add('off'); setTimeout(() => { if (!LD.on) e.hidden = true; }, now ? 0 : 600); }
