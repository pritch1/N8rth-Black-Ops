/* The test copy must run the same script as the live page and must never talk to the live servers. Reads the built pages in the root. */
import fs from 'node:fs'; import crypto from 'node:crypto';
import page, { testText, SWAP, LIVE_APP } from './page.js';
let pass = 0, fails = 0; const check = (n, ok, d = '') => { console.log((ok ? '  PASS  ' : '  FAIL  ') + n + (d ? '  (' + d + ')' : '')); ok ? pass++ : fails++; };
const APP = 'f'.repeat(32), read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
for (const f of ['index.html', 'report.html', 'build.html']) {
  const live = read(f), t = testText(live, 'html', APP), js = (h) => [...h.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const hash = crypto.createHash('sha256').update(js(t)[0]).digest('base64');
  check(f + ': the script is the same as on the live page, and the security policy allows it', js(t).length === 1 && js(t)[0] === js(live)[0] && t.includes("'sha256-" + hash + "'"));
  check(f + ': no live server and no live EVE app is left', SWAP.every(([l]) => !t.includes(l)) && !t.includes(LIVE_APP));
  check(f + ': its own servers are allowed by the security policy', SWAP.every(([, x]) => t.split('Content-Security-Policy')[1].slice(0, 1500).includes(x)));
  check(f + ': it says TEST COPY', /<body[^>]*><div[^>]*>TEST COPY</.test(t) && t.includes('<title>TEST: '));
}
const cfg = JSON.parse(testText(read('data/config.json'), 'json', APP));
check('the settings file points at the test servers and the test EVE app', cfg.clientId === APP && cfg.relayUrl === 'https://go-test.northblackops.com' && cfg.intelUrl === 'https://intel-test.northblackops.com');
check('no test EVE app yet: the page has none, so login stays off', JSON.parse(testText(read('data/config.json'), 'json', '')).clientId === '');
const asked = []; globalThis.fetch = async (u) => { asked.push(String(u)); return new Response('<title>x</title><body>'); };
const get = (p, env = {}) => page.fetch(new Request('https://t.example' + p), env);
{ const h = (await get('/')).headers; check('no other site may show the page inside its own', h.get('x-frame-options') === 'DENY' && h.get('content-security-policy') === "frame-ancestors 'none'" && h.get('x-content-type-options') === 'nosniff'); asked.length = 0; }
check('serves the dev branch', (await get('/')).status === 200 && /\/dev\/index\.html$/.test(asked[0]), asked[0]);
check('serves the emblems and typefaces of the report', (await get('/art/f500001.png')).headers.get('content-type') === 'image/png' && (await get('/art/saira700.woff2')).status === 200 && (await get('/art/s587.webp')).headers.get('content-type') === 'image/webp' && (await get('/art/../relay/index.js')).status === 404);
const n = asked.length; for (const p of ['/relay/index.js', '/src/core.js', '/../x.html', '/%2e%2e/x.html', '/CLAUDE.md', '/data/../relay/index.js']) await get(p);
check('nothing but the page\'s own files', asked.slice(n).every((u) => /\/dev\/[A-Za-z0-9_-]+\.(html|js|json|webmanifest|jpg|png)$/.test(u)), asked.slice(n).join(' '));
console.log('\n' + pass + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
