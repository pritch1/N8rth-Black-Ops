/* 0.17.101 test: on a touch screen the map page itself does not zoom; a desktop is left alone. */
const { chromium, serve, open, check, summary } = require('./harness');
(async () => {
  const { srv, url } = await serve(), browser = await chromium.launch();
  const look = (p) => p.evaluate(() => {
    const pinch = (t) => { const e = new Event(t, { bubbles: true, cancelable: true }); document.getElementById('top').dispatchEvent(e); return e.defaultPrevented; };
    const boxes = [...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=hidden]),select,textarea')];
    return { page: getComputedStyle(document.body).touchAction, map: getComputedStyle(document.getElementById('stage')).touchAction,
      held: pinch('gesturestart') && pinch('gesturechange'), boxes: boxes.length, small: boxes.filter((b) => parseFloat(getComputedStyle(b).fontSize) < 16).map((b) => b.id || b.tagName) };
  });
  let c = await open(browser, { viewport: { width: 390, height: 800 }, touch: true, mobile: true }), p = c.page; await p.goto(url + 'index.html', { waitUntil: 'load' }); await p.waitForTimeout(800);
  let r = await look(p);
  check('phone: the page allows scrolling only, so no pinch or double tap zoom', r.page === 'pan-x pan-y', r.page);
  check('phone: the map still takes the fingers itself', r.map === 'none', r.map);
  check('phone: the iPhone pinch is refused', r.held === true);
  check('phone: no text box is small enough to make an iPhone zoom in', r.boxes > 10 && !r.small.length, r.boxes + ' boxes, small: ' + r.small.join(' '));
  check('phone: no page errors', !c.log.errors.filter((e) => !/Failed to load resource/.test(e)).length, c.log.errors.join(' | ')); await c.ctx.close();
  c = await open(browser, { viewport: { width: 1200, height: 900 } }); p = c.page; await p.goto(url + 'index.html', { waitUntil: 'load' }); await p.waitForTimeout(800); r = await look(p);
  check('desktop: page zoom is left as it was', r.page === 'auto' && r.held === false, r.page + ' ' + r.held); await c.ctx.close();
  await browser.close(); srv.close(); summary();
})();
