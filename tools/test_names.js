/* The map page's scripts are closed off from each other: only what a file offers on its first line can be used elsewhere (tools/build.py).
   A name used but not offered fails only when a pilot gets to that line, so this test reads the sources and finds it at once.
   Needs: npm i -g espree@10 eslint-scope@8 (and NODE_PATH, see CLAUDE.md). */
const fs = require('fs'), path = require('path'), espree = require('espree'), scope = require('eslint-scope');
const ROOT = path.join(__dirname, '..');
let pass = 0, fails = 0; const check = (n, ok, d = '') => { console.log((ok ? '  PASS  ' : '  FAIL  ') + n + (d ? '  (' + d + ')' : '')); ok ? pass++ : fails++; };
const BROWSER = new Set(('AbortController AbortSignal AudioContext Blob CanvasRenderingContext2D CSS CustomEvent DOMException DataTransfer Element Event File FileReader FormData Headers HTMLElement Image IntersectionObserver KeyboardEvent MouseEvent MutationObserver Node Notification Path2D PointerEvent Request ResizeObserver Response SharedWorker SpeechSynthesisUtterance TextDecoder TextEncoder TouchEvent URL URLSearchParams WheelEvent Worker ' +
  'addEventListener alert atob btoa cancelAnimationFrame clearInterval clearTimeout confirm console crypto devicePixelRatio document dispatchEvent fetch getComputedStyle getSelection history indexedDB innerHeight innerWidth isSecureContext localStorage location matchMedia navigator open performance prompt queueMicrotask removeEventListener requestAnimationFrame requestIdleCallback scrollTo sessionStorage setInterval setTimeout structuredClone window').split(' '));
const JSG = new Set(Object.getOwnPropertyNames(globalThis).filter((n) => /^(Array|ArrayBuffer|BigInt|Boolean|DataView|Date|Error|Float32Array|Float64Array|Function|Infinity|Int\d+Array|Intl|JSON|Map|Math|NaN|Number|Object|Promise|Proxy|RangeError|ReferenceError|Reflect|RegExp|Set|String|Symbol|SyntaxError|TypeError|Uint\w+Array|WeakMap|WeakSet|decodeURI|decodeURIComponent|encodeURI|encodeURIComponent|globalThis|isFinite|isNaN|parseFloat|parseInt|undefined)$/.test(n)).concat('arguments'));
function look(files) { /* [[name, text]] -> what is wrong, as lines */
  const F = files.map(([name, text]) => {
    const nl = text.indexOf('\n'), m = /^\/\* offers: (.+) \*\/$/.exec(text.slice(0, nl)); if (!m) return { name, bad: 'no first line /* offers: ... */' };
    const offers = m[1] === 'nothing' ? [] : m[1].split(', '), sm = scope.analyze(espree.parse('\n' + text.slice(nl + 1), { ecmaVersion: 'latest', range: true, loc: true }), { ecmaVersion: 2024, nodejsScope: true }), top = sm.globalScope.childScopes[0];
    return { name, offers, own: new Map(top.variables.filter((v) => v.defs.length).map((v) => [v.name, v])), out: top.through };
  }), wrong = [], from = new Map(), used = new Set();
  for (const f of F) { if (f.bad) { wrong.push(f.name + ': ' + f.bad); continue; } for (const n of f.offers) { if (from.has(n)) wrong.push(n + ' is offered by ' + from.get(n) + ' and by ' + f.name); from.set(n, f.name);
    const v = f.own.get(n); if (!v) wrong.push(f.name + ' offers ' + n + ' but has no such name'); else if (v.references.some((r) => r.isWrite() && !r.init)) wrong.push(f.name + ' offers ' + n + ' but changes it later: the others would keep the first value (offer a function or an object)'); } }
  for (const f of F) { if (f.bad) continue;
    for (const n of f.own.keys()) if (from.has(n) && from.get(n) !== f.name) wrong.push(f.name + ' has its own ' + n + ', which ' + from.get(n) + ' offers: two things with one name');
    for (const r of f.out) { const n = r.identifier.name, at = f.name + ':' + r.identifier.loc.start.line; if (from.has(n)) { used.add(n); if (r.isWrite()) wrong.push(at + ' writes into ' + n + ' of ' + from.get(n)); } else if (!BROWSER.has(n) && !JSG.has(n)) { const o = F.find((x) => x.own && x.own.has(n)); wrong.push(at + ' uses ' + n + (o ? ', which ' + o.name + ' does not offer' : ', which nobody has')); } } }
  for (const [n, f] of from) if (!used.has(n)) wrong.push(f + ' offers ' + n + ', which no other file uses');
  return wrong;
}
const list = /\nJS = \[([^\]]*)\]/.exec(fs.readFileSync(path.join(ROOT, 'tools', 'build.py'), 'utf8'))[1].match(/\w+\.js/g), all = fs.readdirSync(path.join(ROOT, 'src')).filter((f) => f.endsWith('.js'));
check('every script in src/ is in the list of build.py', all.sort().join() === list.slice().sort().join(), all.filter((f) => !list.includes(f)).join());
const wrong = look(list.map((f) => [f, fs.readFileSync(path.join(ROOT, 'src', f), 'utf8')]));
check('every name one file uses of another is offered, once, and only read', wrong.length === 0, wrong.slice(0, 12).join(' | '));
/* does the check itself work? */
const try_ = (a, b) => look([['a.js', a], ['b.js', b]]).join(' | '), ok = '/* offers: x, f */\nconst x = 1; function f() { return x; }\n';
check('it accepts a good pair', try_(ok, '/* offers: nothing */\nf(x);\n') === '');
check('it finds a name that is not offered', /b\.js:2 uses y, which a\.js does not offer/.test(try_('/* offers: x */\nconst x = 1, y = 2;\n', '/* offers: nothing */\nif (x) y();\n')));
check('it finds a name nobody has', /b\.js:2 uses zz, which nobody has/.test(try_(ok, '/* offers: nothing */\nf(x, zz);\n')));
check('it finds an offered variable that changes', /a\.js offers x but changes it later/.test(try_('/* offers: x */\nlet x = 1; setTimeout(() => { x = 2; });\n', '/* offers: nothing */\nalert(x);\n')));
check('it finds writing into another file', /b\.js:2 writes into x of a\.js/.test(try_('/* offers: x */\nconst x = 1;\n', '/* offers: nothing */\nx = 3;\n')));
check('it finds an offer nobody uses, and one name for two things', /a\.js offers f, which no other file uses/.test(try_(ok, '/* offers: nothing */\nalert(x);\n')) && /b\.js has its own f, which a\.js offers/.test(try_(ok, '/* offers: nothing */\nconst f = 2; alert(x, f);\n')));
console.log('\n' + pass + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
