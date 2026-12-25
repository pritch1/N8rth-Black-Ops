/* The trophy tiles. */
/* ---------- trophies ---------- */
function renderTrophies() {
  const pc = (p) => ico(p.ship, p.cls, false, '', p.sid);
  const t = (title, big, sub, left) => '<div class="tro">' + left + '<div><div class="tt">' + title + '</div><div class="tn">' + E(big) + '</div><div class="ts">' + E(sub) + '</div></div></div>';
  /* the best drop tile: rarity is filled in by rarity() once EVE answers */
  const lootTile = (b) => { const pic = !D.demo && !D.lite && b.bi.id; return '<div class="tro loot' + (b.bi.isk >= 1000 ? ' gold' : '') + (b.bi.mg ? ' r' + b.bi.mg : '') + '"' + (pic ? ' data-type="' + (+b.bi.id) + '"' : '') + '><div class="ico loot" aria-hidden="true">' + (pic ? '<img loading="lazy" alt="" src="' + IMG + '/types/' + (+b.bi.id) + '/icon?size=64">' : '?') + '</div><div><div class="tt">💰 Best drop</div><div class="tn">' + E(b.bi.name) + '</div><div class="ts"><em class="rar">' + (RARITY[b.bi.mg] || '') + '</em> ' + E(iskS(b.bi.isk) + (b.bi.qty > 1 ? ' each, ' + num(b.bi.qty) + ' dropped' : '') + ' · off the ' + b.ship) + '</div></div></div>'; };
  const nr = (title, sub) => '<div class="tro"><div class="ico" style="background:#1c2b3c;border-color:#2a4058;color:#7f93a8" aria-hidden="true">?</div><div><div class="tt">' + title + '</div><div class="tn nr">Not recorded yet</div><div class="ts">' + E(sub) + '</div></div></div>';
  const first = N.best || N.biggest;
  $('kotn').innerHTML = first ? vcard(first, N.best ? 'Kill of the night · back to the lobby' : 'Biggest ship lost') : '<div class="vc empty">No kills to show.</div>';
  $('piece').innerHTML = piece(first);
  const out = [];
  if (N.topDmg) out.push(t('🏆 Top damage', N.topDmg.n, N.topDmg.ship + ' · ' + num(N.topDmg.dmg) + (N.totDmg ? ' (' + Math.round(100 * N.topDmg.dmg / N.totDmg) + '% of ours)' : ''), pc(N.topDmg)));
  if (N.chang) out.push(t('🔫 ' + CHANG[0], N.chang.n, CHANG[1] + ' · ' + N.chang.kills + ' kill' + (N.chang.kills === 1 ? '' : 's') + ' (' + N.chang.ship + ')', pc(N.chang)));
  if (N.topFb) out.push(t('🎯 Most final blows', N.topFb.n, N.topFb.ship + ' · ' + N.topFb.fb + ' killing blow' + (N.topFb.fb === 1 ? '' : 's'), pc(N.topFb)));
  if (N.spoon) out.push(t('🥄 Wooden spoon', N.spoon.n, N.spoon.ship + ' · only ' + num(N.spoon.dmg) + ' damage, ' + bant(ROAST_SPOON, N.spoon.n), pc(N.spoon)));
  if (D.dropsKnown) { const b = N.bestDrop;
    if (b) out.push(lootTile(b));
    else out.push(nr('💰 Best drop', 'No dropped item with a market price was found.'));
    out.push(t('📦 Everything dropped', iskS(N.drops), 'across ' + N.wins.length + ' kills', '<div class="ico" style="background:var(--amber);border-color:#fff3;font-size:20px" aria-hidden="true">$</div>')); }
  else if (D.loot) out.push('<div class="tro"><div class="ico" aria-hidden="true">…</div><div><div class="tt">💰 Best drop</div><div class="tn nr">Reading the loot…</div><div class="ts">EVE is asked for every kill.</div></div></div>');
  else { out.push(nr('💰 Best drop', 'The dropped items could not be read for every kill.')); out.push(nr('📦 Everything dropped', 'Reload to try again.')); }
  if (N.ouch) out.push(t(N.ouch.isk >= 10000 ? '🐅 Tiger King award' : '💥 Lossmail of the night', N.ouch.ship + ' · ' + iskS(N.ouch.isk), N.ouch.vn + ' at ' + mmss(N.ouch.t) + ': ' + (lossLine(N.ouch) || said(N.ouch, ROAST_OUCH)), ico(N.ouch.ship, N.ouch.cls, false, '', N.ouch.sid)));
  $('tro').innerHTML = out.join('');
  rarity();
  $('dropnote').textContent = D.dropsKnown ? '' : 'The dropped items could not be read for every kill, so those two tiles stay empty rather than guess.'; $('dropnote').hidden = D.dropsKnown || !!D.loot;
}

