/* Runs the tests, several at a time, longest first.
     node tools/run_tests.js               everything (page tests, relay, worker)
     node tools/run_tests.js M12 relay     only these
     JOBS=1 node tools/run_tests.js        one at a time
   A test's own output is printed when it ends (all of it if it failed, or with VERBOSE=1). Tests that measure speed run alone, at the end.
   Build first: page tests read dist/. */
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'), LIMIT_MS = 600000;
const ALONE = ['M5', 'M1', 'M2', 'M10', 'worker']; /* these measure speed (panning, route plans): nothing else may run beside them */
const SLOW = ['M17r', 'M12', 'M8', 'M6', 'M3', 'M17i', 'M17c', 'M17j', 'M17', 'M4', 'M17l', 'M17m', 'M17p', 'M17h']; /* longest first, so one long test is not left for last */
const GHA = !!process.env.GITHUB_ACTIONS;

const tests = fs.readdirSync(__dirname).map((f) => /^test_(M\w+)\.js$/.exec(f)).filter(Boolean).map((m) => ({ name: m[1], cwd: ROOT, file: path.join('tools', m[0]) }));
tests.push({ name: 'relay', cwd: path.join(ROOT, 'relay'), file: 'test_relay.mjs' }, { name: 'worker', cwd: path.join(ROOT, 'worker'), file: 'test_worker.mjs' }, { name: 'testcopy', cwd: path.join(ROOT, 'testcopy'), file: 'test_page.mjs' }, { name: 'access', cwd: path.join(ROOT, 'server'), file: 'test_access.mjs' }, { name: 'engine', cwd: path.join(ROOT, 'server'), file: 'test_engine.mjs' }, { name: 'names', cwd: ROOT, file: path.join('tools', 'test_names.js') });
const want = process.argv.slice(2).map((s) => s.replace(/^.*test_/, '').replace(/\.m?js$/, ''));
const wrong = want.filter((w) => !tests.some((t) => t.name === w));
if (wrong.length) { console.error('No such test: ' + wrong.join(', ') + '\nThere are: ' + tests.map((t) => t.name).join(' ')); process.exit(2); }
const rank = (t) => { const i = SLOW.indexOf(t.name); return i < 0 ? SLOW.length : i; };
const list = tests.filter((t) => !want.length || want.includes(t.name)).sort((a, b) => rank(a) - rank(b));
const together = list.filter((t) => !ALONE.includes(t.name)), alone = list.filter((t) => ALONE.includes(t.name));
const jobs = Math.max(1, +process.env.JOBS || os.cpus().length), results = [], t0 = Date.now();

function run(t) {
  return new Promise((resolve) => {
    const at = Date.now(); let out = '', late = false;
    const p = spawn(process.execPath, [t.file], { cwd: t.cwd, env: process.env });
    const timer = setTimeout(() => { late = true; p.kill('SIGKILL'); }, LIMIT_MS);
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
    p.on('close', (code) => {
      clearTimeout(timer);
      const m = /(\d+) passed, (\d+) failed/.exec(out), s = Math.round((Date.now() - at) / 1000);
      const ok = code === 0 && !!m && m[2] === '0'; /* a test that ends without its summary did not pass */
      results.push({ name: t.name, ok, s, passed: m ? +m[1] : 0 });
      console.log((ok ? 'ok    ' : 'FAIL  ') + t.name.padEnd(8) + (m ? m[0] : late ? 'stopped after ' + LIMIT_MS / 60000 + ' minutes' : 'ended early, code ' + code) + '  ' + s + ' s');
      if (!ok || process.env.VERBOSE) { if (GHA && ok) console.log('::group::' + t.name); console.log(out.replace(/^/gm, '      ')); if (GHA && ok) console.log('::endgroup::'); }
      resolve();
    });
  });
}
async function lane(queue) { while (queue.length) await run(queue.shift()); }

(async () => {
  const queue = together.slice();
  await Promise.all(Array.from({ length: jobs }, () => lane(queue)));
  for (const t of alone) await run(t);
  const bad = results.filter((r) => !r.ok);
  console.log('\n' + results.length + ' test files, ' + results.reduce((n, r) => n + r.passed, 0) + ' checks passed, ' + Math.round((Date.now() - t0) / 1000) + ' s, ' + jobs + ' at a time');
  if (bad.length) console.log('FAILED: ' + bad.map((r) => r.name).join(', '));
  process.exit(bad.length ? 1 : 0);
})();
