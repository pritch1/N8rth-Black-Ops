/* "Add context": a pilot says what the kills cannot, and the story written from it stands in the report, in both looks. Text only. */
/* ---------- 0.17.108 ---------- */
const CX = { no: 0, fight: null, story: null, asked: false, open: false, kind: '', who: 'correspondent', text: '', busy: false, say: '' }, CX_MAX = 600; /* fight: null = nothing to tell (demo, a roam) */
const CX_KINDS = [['fight', 'A fight'], ['fun', 'For fun'], ['vigil', 'Vigil or memorial'], ['training', 'Training']], CX_SAY = { 401: 'Your EVE login has run out. Log in on the map and try again.', 403: 'Only pilots of The Northerners can add context.', 400: 'The server did not accept this. Reload the page and try again.', 409: 'Too many notes are waiting for their story. Tell the FC, or try again another day.', 429: 'Too many at the moment. Try again in ten minutes.', 503: 'EVE does not answer. Your words are still here, try again in a few minutes.' };
const cxUrl = () => (CFG.intelUrl || '').replace(/\/$/, '') + '/api/v1/story', cxHosts = () => [$('tale'), $('htale')].filter(Boolean);
async function cxReady() { /* the report is on the page: is there a story of this fight? Without an answer there is none, and nothing else changes */
  const no = ++CX.no, f = D.demo || !GOT || !D.K.length ? null : fightOf(GOT), was = CX.fight; CX.fight = f;
  if (!f || !was || was.t0 !== f.t0 || was.t1 !== f.t1) Object.assign(CX, { story: null, asked: false, open: false, kind: '', text: '', say: '' }); cxDraw(); if (!f) return;
  try { const j = await jget(cxUrl() + '?t0=' + f.t0 + '&t1=' + f.t1 + '&sys=' + f.sys.join('.'), {}, 8000); if (no !== CX.no) return; CX.story = j && j.story && PRESENTERS[j.story.who] && Array.isArray(j.story.text) ? j.story : null; CX.asked = !!(j && j.asked); cxDraw(); } catch (_) { /* an older server, or none */ }
}
function cxHtml(h) { /* h: the host's name, so that both looks can hold the form */
  const s = CX.story, may = !!mapPilot(), pick = (name, l, on) => '<div class="cxp" role="group" aria-label="' + name + '">' + l.map(([k, t]) => '<button type="button" data-cx="' + (name === 'Presenter' ? 'who' : 'kind') + '" data-v="' + k + '" aria-pressed="' + (on === k) + '">' + E(t) + '</button>').join('') + '</div>';
  let o = s ? '<h2>The story</h2><div class="cxby">Told by ' + E(PRESENTERS[s.who].name) + '</div><div class="cxt">' + s.text.map((p) => '<p>' + E(p) + '</p>').join('') + '</div>' : '';
  if (may && CX.open) o += (s ? '<h3>Add context</h3>' : '<h2>Add context</h2>') + '<p class="cxn">Say what the killmails cannot. An AI writes the story from your words and the kills, and we check it before it shows here.</p>' +
    '<div class="cxl">What was it?</div>' + pick('Occasion', CX_KINDS, CX.kind) + '<div class="cxl">Who tells it?</div>' + pick('Presenter', Object.entries(PRESENTERS).map(([k, p]) => [k, p.name]), CX.who) +
    '<label class="cxl" for="' + h + 'T">What happened?</label><textarea id="' + h + 'T" data-cxt' + (CX.busy ? ' readonly' : '') + ' rows="5" maxlength="' + CX_MAX + '" placeholder="Why were you there, who was it for, what should be told?">' + E(CX.text) + '</textarea>' +
    '<p class="cxn">Anyone who opens a report of this fight can read the finished story. Leave out what should stay private.</p><div class="cxr"><button type="button" class="cxb pri" data-cx="send"' + (CX.busy ? ' disabled' : '') + '>' + (CX.busy ? 'Sending…' : 'Send') + '</button><button type="button" class="cxb" data-cx="close">Cancel</button></div>';
  else if (CX.asked && !CX.say) o += '<p class="cxn">Context was added. The story shows here once it is written and checked.</p>';
  if (may && !CX.open) o += '<button type="button" class="cxb" data-cx="open">Add context</button>';
  return o;
}
function cxFocus() { /* where the pilot is in the form, to put him back there after a redraw */
  const a = document.activeElement, h = a && a.closest && a.closest('#tale,#htale'); if (!h) return null;
  return a.matches('[data-cxt]') ? { q: '#' + a.id, at: [a.selectionStart, a.selectionEnd] } : a.dataset.cx ? { q: '#' + h.id + ' [data-cx="' + a.dataset.cx + '"]' + (a.dataset.v ? '[data-v="' + a.dataset.v + '"]' : '') } : null;
}
function cxBack(f) { const x = f && document.querySelector(f.q); if (!x) return; if (document.activeElement !== x) x.focus({ preventScroll: true }); if (f.at) x.setSelectionRange(...f.at); }
function cxDraw(focus) { /* what is being typed is in CX.text, so drawing again loses nothing */
  const f = cxFocus();
  for (const b of cxHosts()) { if (!b.firstElementChild) b.innerHTML = '<div></div><p class="cxn cxs" role="status"></p>'; const x = CX.fight ? cxHtml(b.id) : ''; b.firstElementChild.innerHTML = x; b.hidden = !x; } /* the line that is read out stays the same element */
  cxSay(CX.say); if (focus) cxBack({ q: (LOOK.hunt ? '#htale ' : '#tale ') + focus }); else cxBack(f);
}
const cxSay = (t) => { CX.say = t; for (const b of cxHosts()) { const s = b.querySelector('.cxs'); if (s && s.textContent !== t) s.textContent = t; } };
async function cxSend() {
  if (CX.busy) return; const text = CX.text.trim(), f = CX.fight; if (!CX.kind) { cxSay('Choose what it was first.'); return; } if (text.length < 10) { cxSay('Write a few words about what happened.'); return; }
  CX.busy = true; CX.say = ''; cxDraw(); let say = '', ok = false;
  try {
    const h = await intelHead(); if (!h.Authorization) throw Object.assign(new Error('no login'), { status: 401 }); h['Content-Type'] = 'application/json';
    await timed(cxUrl(), { method: 'POST', cache: 'no-store', headers: h, body: JSON.stringify({ ...f, kind: CX.kind, who: CX.who, text, r: CODE }) }, (r) => { if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status }); }, 15000); ok = true;
  } catch (e) { say = CX_SAY[e && e.status] || 'Not sent: no answer. Your words are still here, press Send again.'; }
  CX.busy = false; if (CX.fight !== f && (!CX.fight || CX.fight.t0 !== f.t0)) return; if (ok) Object.assign(CX, { open: false, asked: true, text: '', kind: '' }); CX.say = ok ? 'Sent. The story shows here once it is written and checked.' : say; cxDraw(ok ? '[data-cx="open"]' : '[data-cx="send"]');
}
function bindContext() {
  document.addEventListener('input', (e) => { if (e.target.matches && e.target.matches('[data-cxt]')) CX.text = e.target.value; });
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-cx]'); if (!b) return; const d = b.dataset;
    if (d.cx === 'send') cxSend(); else if (d.cx === 'open') { CX.open = true; CX.say = ''; cxDraw('[data-cx="kind"]'); } else if (d.cx === 'close') { CX.open = false; CX.say = ''; cxDraw('[data-cx="open"]'); } else { CX[d.cx] = d.v; CX.say = ''; cxDraw('[data-v="' + d.v + '"]'); } });
}
