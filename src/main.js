/* offers: nothing */
/* main: boot + test hook (M1) */
function showFatal(text) { const f = $('fatal'); f.textContent = text; f.hidden = false; $('land').hidden = true; /* 0.17.68: the landing page is up from the first paint; do not hide the message behind it */ }
/* 0.17.101: an iPhone zooms the page on a pinch whatever the style sheet says, unless the pinch itself is refused */
if (matchMedia('(pointer:coarse)').matches) for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });
try {
  bindUi();
  bindFuel();
  bindRange();
  bindTarget();
  bindLogin();
  bindMe();
  bindShell(); bindWh(); bindRoam();
  bindFleet();
  bindTimers();
  bindIntel();
  bindChat();
  bindPlan();
  bindGates();
  bindStatus();
  bindKills();
  bindHunters();
  bindOps();
  bindBr();
  bindPulse(); bindFoe();
  setBlend(0);
  buildGrid();
  bindInput();
  new ResizeObserver(resize).observe(stage);
  resize();
  if ('serviceWorker' in navigator && window.isSecureContext && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {}); /* M17: phone app (offline map) */
  initLogin().catch((e) => setStatus('bad', 'The login could not start.', String(e && e.message || e), 'login')); /* coming back from EVE, or restoring a saved login (async; never blocks the map) */
  if (document.fonts && document.fonts.load) document.fonts.load('13px "NBO Nord"', 'NØRTH').then(() => { widthCache.clear(); invalidate(); }).catch(() => {});
  /* test hook (read-only helpers used by tools/test_M1.js) */
  window.__nbo = { mid: () => { const p = viewPads(); return { cx: M.cx + p.padL / (2 * M.scale), cy: M.cy + p.padB / (2 * M.scale), x: (M.W + p.padL) / 2, y: (M.H - p.padB) / 2 }; }, /* the middle of the part of the map the panel leaves free */
    version: VERSION, M, N, G, R,
    find: findSystem, RG,
    applyRange: (o, ship, jdc) => { RG.origin = o; RG.ship = ship; RG.jdc = jdc; rpEl.ship.value = ship; rpEl.jdc.value = jdc; rpEl.origin.value = o >= 0 ? sName[o] : ''; refreshRange(); },
    rangeSet: () => RG.list.slice().sort((a, b) => a - b),
    visCount: () => { let c = 0; for (let i = 0; i < N; i++) c += RG.vis[i]; return c; },
    idx: (name) => nameIdx.get(String(name).toLowerCase()),
    setup: (on) => { LG.setup = !!on; renderIntel(); }, /* tests: page set-up mode = Admin tools visible */
    name: (i) => sName[i],
    landTest: (st, cid) => { if (st != null) LG.state = st; if (cid != null) LG.clientId = cid; landSync(); }, /* tests: the landing page follows the login state */
    screen: (i) => ({ x: toScreenX(curX[i]), y: toScreenY(curY[i]) }),
    world: (i) => ({ x: curX[i], y: curY[i] }),
    settled: mapSettled,
    regionCenter: (name) => {
      const r = REGIONS.indexOf(name); let x = 0, y = 0, c = 0;
      for (let i = 0; i < N; i++) if (sReg[i] === r) { x += toScreenX(curX[i]); y += toScreenY(curY[i]); c++; }
      return c ? { x: x / c, y: y / c } : null;
    },
    allInView: () => { for (let i = 0; i < N; i++) { const x = toScreenX(curX[i]), y = toScreenY(curY[i]); if (x < 0 || x > M.W || y < 0 || y > M.H) return false; } return true; },
    /* M3 helpers (tests only) */
    me: () => ({
      state: LG.state, name: LG.name, id: LG.id, sys: LG.loc.sys >= 0 ? sName[LG.loc.sys] : null, kind: LG.loc.kind, msg: LG.msg, route: LG.route, polls: LG.polls,
      verified: LG.verified, setup: LG.setup, admin: isAdmin(), follow: LG.follow, off: LG.off, stopped: LG.stopped, fails: LG.fails, clientId: LG.clientId, callback: LG.callback, pollMs: LG.pollMs, hasAccess: !!LG.at, hasRefresh: !!LG.rt,
    }),
    fuel: { units: fuelUnits, raw: fuelRaw, FU, perLy: perLyOf, price: isoPrice, text: fuelText, short: fuelShort },
    target: { set: (i) => setTarget(i, 'quiet'), clear: () => setTarget(-1, 'quiet'), res: () => TG.res, TG, tdist, gateHops, setSort: (k) => { TG.sort = k; if (TG.res) sortStage(TG.res); renderTarget(); invalidateFx(); }, fit: fitToTarget },
    intel: { IN, start: startIntel, changed: intelChanged, harbour: harbourOf, flags: () => [...IN.flags.entries()].map(([i, l]) => [sName[i], l.map((f) => f.type + '/' + f.src)]), zone: (n) => IN.zone[sName.indexOf(n)] === 1, feedTick, tick: intelTick },
    openSystem,
    pulse: { PU, record: puRecord, predict: puPredict, ratting: () => puRatting(puArea()), third: () => puThird(puArea()), bubbleArea: () => puBubbleArea(puArea()), bubbleSys: (n) => puBubbleSys(nameIdx.get(n.toLowerCase())), flow: (a, b, h) => puEdgeFlow(nameIdx.get(a.toLowerCase()), nameIdx.get(b.toLowerCase()), h, new Map()), ansi: () => PU.ansi.map(([a, b]) => [sName[a], sName[b]]), render: renderPulse, start: puStart, shape: PU_SHAPE },
    locator: { LC, load: lcLoad, draw: drawLocator, show: (id) => { LC.sel = id; const i = lcSys(LC.T.find((x) => x.id === id)); focusSystem(i); M.cx = curX[i]; M.cy = curY[i]; } },
    send: { SO, poll: () => { SO.t = 0; const go = $('soTabs').querySelector('[data-so="send"]'); go.click(); } },
    wh: { WH, HO, show: whShow, pick: whPick, enter: whEnter, trips: holeTrips, plan: holePlan, load: hoStart, at: hoAt, away: hoAway, near: hoNear, colours: Object.values(WH_COL).concat(Object.values(HUBS).map((h) => h[1])), matches: (t) => whMatches(t, 8).map((p) => p.n), row: (n) => WH.data.holes.find((h) => h[0] === n) },
    roam: { RB, PK, tip: (n) => roTip(nameIdx.get(n.toLowerCase()), { x: 400, y: 400 }), open: plOpen, RO, RC, show: roShow, val: (n) => roVal(nameIdx.get(n.toLowerCase())), far: (n) => roFar(nameIdx.get(n.toLowerCase())), byHole: (n) => roByHole(nameIdx.get(n.toLowerCase())), pick: (n) => roPick(nameIdx.get(n.toLowerCase())), load: () => { RO.kTry = RO.hTry = RO.cTry = 0; return roLoad(); }, start: roStart, all: roAll },
    foe: { FOE, of: (n) => foeOf(nameIdx.get(n.toLowerCase())).map((i) => sName[i]) },
    shared: { SH, load: shLoad, apply: shApply, pingMs: (ms) => { SH.pingMs = ms; shPing(); } },
    br: { BR, load: brLoad, group: brGroup, open: brOpen, build: brBuild, text: brText, share: brShareUrl, play: brPlay, anim: brAnim },
    status: { ST, render: () => renderStatus() }, /* 0.17.17 test hook */
    ops: { OP, afterRoster: () => opsAfterRoster(), dashes: () => { let n = 0; const o = CanvasRenderingContext2D.prototype.setLineDash; CanvasRenderingContext2D.prototype.setLineDash = function (d) { if (d && d[0] === 3 && d[1] === 5 && this.canvas.id === 'cFx') n++; return o.call(this, d); }; try { drawOps(); } finally { CanvasRenderingContext2D.prototype.setLineDash = o; } return n; }, render: renderOps, share: opShare, ready: opReadyList, blue: opBlue, onKills: opsOnKills, read: opRead },
    statusRender: renderStatus, hunters: { HU, join: huJoin, poll: huPoll, invite: huInvite, altTick, RF, share: setShare, role: setRole, path: gatePath, dashes: () => { let n = 0; const o = CanvasRenderingContext2D.prototype.setLineDash; CanvasRenderingContext2D.prototype.setLineDash = function (d) { if (d && d[0] === 7 && this.canvas.id === 'cFx') n++; return o.call(this, d); }; try { drawHunters(); } finally { CanvasRenderingContext2D.prototype.setLineDash = o; } return n; }, lines: () => HU.lines.map((l) => ({ jumps: l.jumps, ly: l.ly, from: sName[l.path[0]], to: sName[l.path[l.path.length - 1]] })), anim: huAnim },
    kills: { KB, put: (d) => kbPut(kbFromDoc(d)), fromSummary: kbFromSummary, tiles: () => kbTiles(kbArea()), area: kbArea, tick: kbTick, stats: openStats, me: loadMe, render: renderKills },
    plan: { PL, compute: computePlan, res: () => PL.res, shown: plShown, cls: (n) => plClass(sName.indexOf(n), plContext()), timing: plTiming, set: (mode, extra) => { if (mode) PL.mode = mode; if (extra !== undefined) PL.extra = extra; plEl.mode.value = PL.mode; plEl.extra.value = PL.extra; replan(); }, names: () => PL.res ? PL.res.path.map((i) => sName[i]) : [] },
    timers: { TM, calc: fatigueAfter, red: redFrom, setEnds: (b, r) => setEnds(b, r, 'test'), tick: tmTick, fetch: fatigueRead, jumped: onJumpDetected, fmt: fmtDur, text: fleetText },
    fleet: { parse: parseScan, calc: fleetCalc, FL, SDB },
    gates: { GT, compute: computeGates, res: () => GT.res, render: renderGates, ansiOk, ansiAdj, setAnsi: (text) => { PU.cfg.ansi = text; $('puAnsi').value = text; store.set('nbo.pulsecfg', JSON.stringify(PU.cfg)); parseAnsi(); }, shipRead, shipClass: shipClassOf, fleetRead, ansiImport, nameSplit: ansiNameSplit }, /* M15 */
    shell: { UI, LY, pins: () => PINS.map((i) => sName[i]), hud: () => hudSys(), ctx: openCtx, ACT },
    chat: { CH, add: (text) => chAdd(String(text).split(/\n/), false), systems: (t) => chSystems(t).map((i) => sName[i]), parse: chParseLine, tick: chTick }, /* v0.15.1 */
    gate: () => ({ ...GATE, t: 0 }), renew: () => ensureToken(true),
    ownOrg: (corp, alliance) => { IN.cfg.own = { char: LG.id, alliance: alliance || 0, corp, name: 'test' }; showBuildLink(); },
    intelSov: (pairs, own) => { IN.sov = new Map(pairs.map(([n, a]) => [DATA.systems[nameIdx.get(n.toLowerCase())][0], a])); IN.sovAt = Date.now(); IN.cfg.own = { char: 1, alliance: own, corp: 0, name: 'test' }; },
    setPollMs: (ms) => { LG.pollMs = ms; },
    pollTimer: () => !!LG.timer, /* v0.16.1 */
    pollNow,
    expireAccess: () => { LG.atExp = 0; },
    benchDraw: (n) => { const t = performance.now(); for (let k = 0; k < n; k++) { draw(); ctx.getImageData(0, 0, 1, 1); } return (performance.now() - t) / n; }, /* getImageData forces the canvas to finish drawing */
  };
} catch (err) {
  showFatal('The map could not start: ' + (err && err.message ? err.message : err) + '. Try reloading the page.');
  throw err;
}
