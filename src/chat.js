/* offers: CH, chSystems, chParseLine, chAdd, chTick, chResume, drawChat, bindChat */
/* chat (v0.15.1): intel chat feed from the EVE chat log on your computer (e.g. intel.WOMP).
   EVE writes each channel to Documents/EVE/logs/Chatlogs/<channel>_<date>_<time>_<charID>.txt (UTF-16, one line per message:
   "[ 2026.12.14 19:05:12 ] Pilot > 1DQ1-A +3 nv"). Chromium browsers can watch the folder (one pick, then the newest file of the
   channel is followed, also after EVE starts a new file); other browsers pick the file (Read again) or paste lines.
   Nothing is sent anywhere. System names in a message are matched exactly (any case), or by a unique start of 3+ characters that
   contains a digit or "-" (1DQ, T5Z). "clr" / "clear" marks the system clear. Reports fade on the map after 15 minutes. */
const CH = {
  cfg: { chan: 'intel.WOMP', alert: true, n: 5 },
  msgs: [], rep: new Map(), mode: '', dir: null, kept: null, resumed: false, file: null, fname: '', off: 0, enc: '', timer: 0, scanAt: 0, err: '', alerted: new Set(), hopsFrom: -1, hops: null,
  watch: new Map(), checkedAt: 0, lastLineAt: 0, /* v0.16.1: every live log of the channel (one per character and session) -> { h, off, enc } */
};
const CH_FADE = 15 * 60000, CH_MAX = 200, CH_POLL = 2000, CH_SCAN = 20000;
const CH_LINE = /^\s*\[\s*(\d{4})\.(\d\d)\.(\d\d)\s+(\d\d):(\d\d):(\d\d)\s*\]\s*(.+?)\s+>\s?(.*)$/;
const CH_CLEAR = /\b(clr|clear|cleared)\b/i;
function saveChat() { store.set('nbo.chat', JSON.stringify(CH.cfg)); }
function loadChat() {
  const o = readJson('nbo.chat');
  if (o && typeof o === 'object') {
    if (typeof o.chan === 'string' && o.chan.trim()) CH.cfg.chan = o.chan.trim().slice(0, 40);
    CH.cfg.alert = o.alert !== false;
    if (Number.isInteger(o.n) && o.n >= 1 && o.n <= 30) CH.cfg.n = o.n;
  }
}

/* ---------- parsing ---------- */
let chPrefix = null;
function chPrefixIndex() { /* lower-case name -> index, for unique-start matching */
  if (chPrefix) return chPrefix;
  chPrefix = []; for (let i = 0; i < N; i++) chPrefix.push([sName[i].toLowerCase(), i]);
  return chPrefix;
}
function chSystems(text) { /* -> [system index] in the order they appear */
  const out = [];
  const words = String(text).replace(/[,;!?()*]/g, ' ').split(/\s+/).filter(Boolean);
  for (let k = 0; k < words.length; k++) {
    let w = words[k].replace(/^[^\w-]+|[^\w-]+$/g, ''); if (w.length < 3) continue;
    let i = nameIdx.get(w.toLowerCase());
    if (i === undefined && k + 1 < words.length) { const two = nameIdx.get((w + ' ' + words[k + 1]).toLowerCase()); if (two !== undefined) { i = two; k++; } } /* "Old Man Star"-like names */
    if (i === undefined && /[\d-]/.test(w) && w.length >= 3) {
      const lw = w.toLowerCase(); let hit = -1, n = 0;
      for (const [nm, j] of chPrefixIndex()) if (nm.startsWith(lw)) { hit = j; if (++n > 1) break; }
      if (n === 1) i = hit;
    }
    if (i !== undefined && i >= 0 && !out.includes(i)) out.push(i);
  }
  return out;
}
function chParseLine(line) {
  const m = CH_LINE.exec(line.replace(/^﻿/, '')); if (!m) return null;
  const who = m[7].trim(); if (/^EVE System$/i.test(who)) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  const text = m[8].trim();
  return { t, who: who.slice(0, 40), text: text.slice(0, 300), sys: chSystems(text), clear: CH_CLEAR.test(text) };
}
function chHopsFrom() { /* gate jumps from where you are (else your origin) */
  const src = LG.state === 'in' && LG.loc && LG.loc.sys >= 0 ? LG.loc.sys : RG.origin;
  if (src < 0) return null;
  if (CH.hopsFrom !== src) { CH.hopsFrom = src; CH.hops = gateHops(src); }
  return CH.hops;
}
function chAdd(lines, quiet) {
  let added = 0;
  for (const ln of lines) {
    const m = chParseLine(ln); if (!m) continue;
    if (CH.msgs.some((x) => x.t === m.t && x.who === m.who && x.text === m.text)) continue;
    CH.msgs.push(m); added++;
    for (const i of m.sys) { const r = CH.rep.get(i); if (!r || r.t <= m.t) CH.rep.set(i, { t: m.t, clear: m.clear, who: m.who }); }
    if (!quiet) chAlert(m);
  }
  if (!added) return 0;
  CH.msgs.sort((a, b) => a.t - b.t); if (CH.msgs.length > CH_MAX) CH.msgs.splice(0, CH.msgs.length - CH_MAX);
  renderChat(); invalidateFx();
  return added;
}
function chAlert(m) {
  if (!CH.cfg.alert || m.clear || Date.now() - m.t > 5 * 60000) return;
  const h = chHopsFrom(); if (!h) return;
  for (const i of m.sys) {
    if (h[i] >= 0 && h[i] <= CH.cfg.n) {
      const key = i + ':' + m.t; if (CH.alerted.has(key)) continue; CH.alerted.add(key);
      CH.alertAt = Date.now();
      flash('Intel: ' + sName[i] + ' (' + h[i] + ' jump' + (h[i] === 1 ? '' : 's') + ' from you): ' + m.text.slice(0, 80));
      return;
    }
  }
}

/* ---------- reading the log ---------- */
async function chReadFile(f, fromStart, st) { /* read new complete lines from st.off (st = one file's state); the first read shows the last ~32 KB */
  st = st || { off: 0, enc: '', started: false };
  if (fromStart || f.size < st.off) { st.off = 0; st.enc = ''; st.started = false; }
  if (!st.enc) { const head = new Uint8Array(await f.slice(0, 2).arrayBuffer()); st.enc = head[0] === 0xff && head[1] === 0xfe ? 'utf-16le' : 'utf-8'; }
  let start = st.off, quiet = false;
  if (!st.started) { quiet = true; st.started = true; start = Math.max(0, f.size - 32768); if (st.enc === 'utf-16le') start -= start % 2; }
  if (f.size <= start) { st.off = start; return 0; }
  const b = new Uint8Array(await f.slice(start).arrayBuffer()), text = new TextDecoder(st.enc).decode(b);
  const last = text.lastIndexOf('\n'); if (last < 0) { st.off = start; return 0; }
  const done = text.slice(0, last + 1);
  st.off = start + (st.enc === 'utf-16le' ? done.length * 2 : new TextEncoder().encode(done).length);
  const lines = done.split(/\r?\n/);
  if (start > 0 && quiet) lines.shift(); /* the first line may be cut */
  const n = chAdd(lines, quiet); if (n) CH.lastLineAt = Date.now();
  return n;
}
/* v0.16.1: EVE writes one file per character and session: <channel>_<YYYYMMDD>_<HHMMSS>[_<charID>].txt. The live one is kept open by
   EVE, and Windows may not update its "last changed" time until EVE closes it, so files are picked by the time in their NAME:
   the newest session of each character, started in the last 24 hours. All of them are read; duplicate lines are dropped. */
function chLogTime(name) { const m = /_(\d{8})_(\d{6})(?:_(\d+))?\.txt$/i.exec(name); return m ? { t: Date.UTC(+m[1].slice(0, 4), +m[1].slice(4, 6) - 1, +m[1].slice(6), +m[2].slice(0, 2), +m[2].slice(2, 4), +m[2].slice(4)), who: m[3] || '' } : null; }
async function chLive() {
  const pre = CH.cfg.chan.toLowerCase() + '_', best = new Map();
  for await (const h of CH.dir.values()) {
    if (h.kind !== 'file') continue;
    const n = h.name.toLowerCase(); if (!n.startsWith(pre) || !n.endsWith('.txt')) continue;
    const lt = chLogTime(h.name); if (!lt || Date.now() - lt.t > 24 * 3600000) continue;
    const b = best.get(lt.who); if (!b || lt.t > b.t) best.set(lt.who, { t: lt.t, h });
  }
  return [...best.values()].sort((a, b) => b.t - a.t).slice(0, 6).map((x) => x.h);
}
async function chTick() {
  clearTimeout(CH.timer); CH.timer = 0;
  if (!CH.mode) return;
  try {
    if (CH.mode === 'dir') {
      if (!CH.watch.size || Date.now() - CH.scanAt > CH_SCAN) {
        CH.scanAt = Date.now();
        const live = await chLive(), keep = new Map();
        for (const h of live) keep.set(h.name, CH.watch.get(h.name) || { h, off: 0, enc: '', started: false });
        CH.watch = keep; CH.fname = live.length ? live[0].name : '';
        CH.err = live.length ? '' : 'No "' + CH.cfg.chan + '" log from the last 24 hours in that folder. Open the channel in EVE (EVE writes the file when you join it), or check the channel name.';
      }
      for (const st of CH.watch.values()) { try { await chReadFile(await st.h.getFile(), false, st); } catch (e) { if (e && e.name === 'NotAllowedError') throw e; /* EVE was writing: try again next time */ } }
    } else if (CH.mode === 'handle') { CH.hs = CH.hs || { h: CH.file, off: 0, enc: '', started: false }; await chReadFile(await CH.file.getFile(), false, CH.hs); }
    CH.readAt = CH.checkedAt = Date.now(); renderChatStat();
  } catch (e) {
    CH.err = (e && e.name === 'NotAllowedError') ? 'The browser stopped letting this page read the folder. Press "Carry on with my folder".' : 'Could not read the log: ' + (e && e.message || e);
    if (e && e.name === 'NotAllowedError') { CH.mode = ''; renderChat(); return; }
    renderChatStat();
  }
  if (CH.mode) CH.timer = setTimeout(chTick, CH_POLL);
}
/* 0.17.80: the browser remembers the folder (the handle, not its contents), so it carries on after a login or a reload. Chrome and Edge may
   ask once more; "Allow on every visit" ends the asking. They only ask right after a click, so without that the first click does it. */
function chDb(mode, fn) {
  return new Promise((ok, no) => {
    const r = indexedDB.open('nbo', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onerror = () => no(r.error);
    r.onsuccess = () => { const db = r.result, t = db.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => { db.close(); ok(q.result); }; t.onabort = t.onerror = () => { db.close(); no(t.error); }; };
  });
}
const chKeep = (h) => { CH.kept = h; return chDb('readwrite', (o) => (h ? o.put(h, 'chatdir') : o.delete('chatdir'))).catch(() => {}); };
function chWatch(h) { $('chSet').open = false; chStop(true); CH.dir = h; CH.mode = 'dir'; CH.file = null; CH.fname = ''; CH.scanAt = 0; CH.err = ''; CH.watch = new Map(); renderChat(); chTick(); }
async function chAsk() { /* needs a click just before it */
  const h = CH.kept; if (!h || CH.mode) return false;
  let p = 'denied'; try { p = await h.requestPermission({ mode: 'read' }); } catch (_) { /* not after a click */ }
  if (p === 'granted') { chWatch(h); return true; }
  CH.err = 'The browser did not allow the folder. Press the button to try again.'; renderChat(); return false;
}
async function chResume() { /* after a login */
  if (CH.mode || CH.resumed || !window.showDirectoryPicker) return;
  CH.resumed = true;
  try { CH.kept = (await chDb('readonly', (o) => o.get('chatdir'))) || null; } catch (_) { return; }
  const h = CH.kept; if (!h || CH.mode) return;
  let p = 'prompt'; try { p = await h.queryPermission({ mode: 'read' }); } catch (_) { /* ask */ }
  if (p === 'granted') { chWatch(h); return; }
  renderChat();
  if (p !== 'prompt') return;
  flash('Your intel folder: click anywhere, then choose "Allow on every visit".');
  const go = (e) => { if (!e.isTrusted) return; /* a real click only: the browser asks for nothing else */ document.removeEventListener('click', go, true); if (LG.state !== 'in') { CH.resumed = false; return; } if (!(e.target.closest && e.target.closest('#chDir,#chFile,#chStop,#logoutBtn'))) chAsk(); };
  document.addEventListener('click', go, true);
}
async function chWatchDir() {
  if (!window.showDirectoryPicker) { CH.err = 'This browser cannot watch a folder. Press "Pick a log file" (then "Read again" when you want new lines), or paste lines.'; renderChatStat(); return; }
  if (CH.kept && !CH.mode) { await chAsk(); return; }
  let h; try { h = await window.showDirectoryPicker({ id: 'nbo-chatlogs', mode: 'read' }); }
  catch (e) { if (e && e.name !== 'AbortError') { CH.err = 'Could not open the folder: ' + (e.message || e); renderChatStat(); } return; }
  chKeep(h); chWatch(h);
}
async function chPickFile() {
  if (window.showOpenFilePicker) {
    let h; try { [h] = await window.showOpenFilePicker({ id: 'nbo-chatlogs', types: [{ description: 'EVE chat log', accept: { 'text/plain': ['.txt'] } }] }); }
    catch (e) { if (e && e.name !== 'AbortError') { CH.err = 'Could not open the file: ' + (e.message || e); renderChatStat(); } return; }
    chStop(true); CH.mode = 'handle'; CH.file = h; CH.fname = h.name; CH.hs = null; CH.err = '';
    renderChat(); chTick(); return;
  }
  $('chFileIn').click(); /* other browsers: a one-off read */
}
async function chFromInput(f) {
  if (!f) return;
  chStop(true); CH.mode = ''; CH.snap = f; CH.fname = f.name;
  try { await chReadFile(f, true); CH.err = ''; CH.readAt = Date.now(); } catch (e) { CH.err = 'Could not read the file: ' + (e && e.message || e); }
  renderChat();
}
function chStop(silent) { clearTimeout(CH.timer); CH.timer = 0; CH.mode = ''; if (!silent) { CH.file = null; CH.dir = null; CH.fname = ''; CH.err = ''; chKeep(null); renderChat(); } } /* Stop also forgets the folder */

/* ---------- UI ---------- */
const chAgo = (t) => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 1 ? 'now' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
function renderChatStat() {
  const s = $('chStat'); if (!s) return;
  const tm = (x) => new Date(x).toTimeString().slice(0, 8);
  const t = CH.mode === 'dir' ? 'Watching the Chatlogs folder: ' + (CH.watch.size ? CH.watch.size + ' live ' + CH.cfg.chan + ' log' + (CH.watch.size === 1 ? '' : 's') + ' (newest ' + CH.fname + ')' : 'no live log yet') + '. Checked ' + (CH.checkedAt ? tm(CH.checkedAt) : '-') + ', last new line ' + (CH.lastLineAt ? tm(CH.lastLineAt) : '-') + '.'
    : CH.mode === 'handle' ? 'Watching ' + CH.fname + ' (pick the new file after EVE starts a new one).'
      : CH.fname ? 'Read ' + CH.fname + (CH.readAt ? ' at ' + new Date(CH.readAt).toTimeString().slice(0, 5) : '') + '. Press "Pick a log file" again for new lines.'
        : 'Not reading a chat log.';
  s.textContent = t + (CH.err ? ' ' + CH.err : '');
  s.classList.toggle('warnl', !!CH.err);
}
function renderChat() {
  const box = $('chList'); if (!box) return;
  $('chChan').value = CH.cfg.chan; $('chAlert').checked = CH.cfg.alert; $('chN').value = CH.cfg.n;
  $('chStop').hidden = !CH.mode && !CH.kept; $('chStop').textContent = CH.mode ? 'Stop' : 'Forget the folder'; $('chDir').textContent = CH.kept && !CH.mode ? 'Carry on with my folder' : 'Watch my Chatlogs folder'; $('chFile').textContent = CH.mode || !CH.fname || window.showOpenFilePicker ? 'Pick a log file' : 'Read again';
  renderChatStat();
  box.textContent = '';
  const h = chHopsFrom(), list = CH.msgs.slice(-30).reverse();
  if (!list.length) { box.append(el('p', 'soon', 'No intel messages yet.')); return; }
  for (const m of list) {
    const d = el('div', 'chm' + (m.clear ? ' clr' : '') + (Date.now() - m.t > CH_FADE ? ' old' : ''));
    d.append(el('span', 'cht', new Date(m.t).toISOString().slice(11, 16)), el('span', 'chw', m.who), el('span', 'chx', m.text));
    for (const i of m.sys) {
      const b = btn('chs', sName[i] + (h && h[i] >= 0 ? ' · ' + h[i] + 'j' : ''), () => focusSystem(i));
      if (h && h[i] >= 0 && h[i] <= CH.cfg.n && !m.clear) b.classList.add('near');
      d.append(b);
    }
    box.append(d);
  }
}
/* map: rings on reported systems, red (or green when "clear"), fading over 15 minutes */
function drawChat() {
  if (!LY.chat || !CH.rep.size) return;
  const now = Date.now(), r = Math.min(7, 1 + M.scale * 0.05);
  for (const [i, x] of CH.rep) {
    const age = (now - x.t) / CH_FADE; if (age >= 1 || age < -0.1) continue;
    const a = (0.95 * (1 - Math.max(0, age))).toFixed(3), px = toScreenX(curX[i]), py = toScreenY(curY[i]);
    const col = x.clear ? 'rgba(61,220,132,' + a + ')' : 'rgba(255,90,90,' + a + ')';
    ring(px, py, r + 6, col, 2.2); if (!x.clear) ring(px, py, r + 10, col, 1.2);
  }
}
function bindChat() {
  loadChat();
  { const phone = innerWidth <= 700 && matchMedia('(pointer:coarse)').matches; $('chBox').open = $('chSet').open = !phone; $('chDir').hidden = phone; $('chNote').textContent = phone ? 'EVE writes the chat log on your PC, so open this page there. On a phone you can paste lines.' : ''; if (!phone) $('chNote').hidden = true; } /* 0.17.81 */
  $('chChan').addEventListener('change', () => { const v = $('chChan').value.trim(); if (v) { CH.cfg.chan = v.slice(0, 40); saveChat(); CH.scanAt = 0; if (CH.mode === 'dir') CH.watch = new Map(); } });
  $('chAlert').addEventListener('change', () => { CH.cfg.alert = $('chAlert').checked; saveChat(); });
  $('chN').addEventListener('change', () => { const n = Math.round(+$('chN').value); if (n >= 1 && n <= 30) { CH.cfg.n = n; saveChat(); } renderChat(); });
  $('chDir').addEventListener('click', chWatchDir);
  $('chFile').addEventListener('click', () => { if (!window.showOpenFilePicker && CH.snap && !CH.mode) { $('chFileIn').value = ''; } chPickFile(); });
  $('chFileIn').addEventListener('change', () => chFromInput($('chFileIn').files[0]));
  $('chStop').addEventListener('click', () => chStop(false));
  $('chPasteGo').addEventListener('click', () => { const t0 = Date.now(), n = chAdd($('chPaste').value.split(/\r?\n/), false); if (!(CH.alertAt >= t0)) flash(n ? n + ' intel line' + (n === 1 ? '' : 's') + ' read.' : 'No lines like "[ 2026.12.14 19:05:12 ] Pilot > 1DQ1-A +3" found.'); if (n) $('chPaste').value = ''; });
  setInterval(() => { if (CH.rep.size) { invalidateFx(); if (UI.sub === 'intel') renderChat(); } }, 60000); /* fade */
  renderChat();
}
