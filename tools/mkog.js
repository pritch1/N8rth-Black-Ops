/* Makes the picture that Discord and others show for the map's address: the landing page, lit, with its words readable (no runes over them).
   node tools/mkog.js [file]     default og-lobby.jpg. Discord keeps a picture by its address: a new picture needs a new file name in src/template.html. */
const { chromium, serve, open } = require('./harness');
const path = require('path');
(async () => {
  const { srv, url } = await serve(), b = await chromium.launch(), c = await open(b, { viewport: { width: 1200, height: 630 }, dpr: 2, home: true }), p = c.page;
  await p.goto(url + '?land=1', { waitUntil: 'load' }); await p.waitForFunction(() => !document.getElementById('land').hidden && /log in/i.test(document.getElementById('landLoginTxt').textContent));
  await p.addStyleTag({ content: `#land *{animation:none!important;transition:none!important}#land canvas,#land .lfoot,#land .lbeam,#land .lr,#land .lnote{display:none!important}
    #land .lph{opacity:.22!important;width:640px;filter:drop-shadow(0 0 26px rgba(var(--lg),.6)) drop-shadow(0 0 60px rgba(var(--lg),.35));transform:translate(-50%,-50%)!important}
    #land .lring{opacity:.3!important;width:1190px;transform:translate(-50%,-50%)!important}
    #land .lw .lwd span,#land .lw{opacity:1!important;filter:none!important;transform:none!important}
    #land h1{font-size:114px;color:#fff;text-shadow:0 0 5px rgba(var(--lg),.55),0 0 26px rgba(var(--lg),.6),0 0 60px rgba(var(--lg),.4)}
    #land .lsub{margin-top:22px;font-size:58px;color:#8fe6f7;text-shadow:0 0 22px rgba(var(--lg),.45)}
    #land .llogin{margin-top:44px;font-size:34px;padding:18px 34px;border-radius:12px;opacity:1!important}#land .llogin svg{width:28px;height:28px}` });
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(400);
  await p.screenshot({ path: path.resolve(process.argv[2] || path.join(__dirname, '..', 'og-lobby.jpg')), type: 'jpeg', quality: 82, scale: 'css' });
  await b.close(); srv.close();
})();
