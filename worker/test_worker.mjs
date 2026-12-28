/* Local test: worker against an in-memory SQLite that mimics D1, with mocked R2Z2 and ESI. Counts rows read/written roughly via changes. */
import { DatabaseSync } from 'node:sqlite';
import main from './index.js';
import * as api from './api.js'; import * as cronJs from './cron.js'; import * as feed0 from './feed.js'; import * as hourly from './hourly.js'; import * as intel0 from './intel.js'; import * as lock from './lock.js'; import * as store from './store.js'; import * as old0 from './oldkills.js';
import { whereCache } from '../server/eve.js';
const W = { ...api, ...cronJs, ...feed0, ...hourly, ...intel0, ...lock, ...store, ...old0, default: main, corpCache: whereCache };
const sq = new DatabaseSync(':memory:');
sq.exec("CREATE TABLE collector_state(key TEXT PRIMARY KEY, value TEXT, updated_at INTEGER); CREATE TABLE killmails(killmail_id INTEGER PRIMARY KEY, raw_json TEXT); INSERT INTO killmails VALUES(1,'old');");
let stmts = 0;
class St { constructor(sql) { this.sql = sql; this.args = []; } bind(...a) { this.args = a; return this; }
  async first() { stmts++; return sq.prepare(this.sql).get(...this.args) ?? null; } async all() { stmts++; return { results: sq.prepare(this.sql).all(...this.args) }; }
  async run() { stmts++; const r = sq.prepare(this.sql).run(...this.args); return { meta: { changes: Number(r.changes) } }; } }
const DB = { prepare: (s) => new St(s), batch: async (list) => { const rs = []; sq.exec('BEGIN'); try { for (const s of list) rs.push(await s.run()); sq.exec('COMMIT'); return rs; } catch (e) { sq.exec('ROLLBACK'); throw e; } } };
const env = { DB };
/* 0.17.6: real RS256 logins signed with a test key (served as CCP's keys), and a mocked affiliation list */
const { subtle } = globalThis.crypto, RSA = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
const kp = await subtle.generateKey(RSA, true, ['sign', 'verify']), evil = await subtle.generateKey(RSA, true, ['sign', 'verify']), pub = await subtle.exportKey('jwk', kp.publicKey), b64 = (x) => Buffer.from(x).toString('base64url');
const login = async (id, o = {}) => { const h = b64(JSON.stringify({ alg: 'RS256', kid: 'K1' })) + '.' + b64(JSON.stringify({ sub: 'CHARACTER:EVE:' + id, name: 'P' + id, iss: 'https://login.eveonline.com', aud: [o.app || 'b4d97134ac434742ae9beb799a91fdcf', 'EVE Online'], exp: Math.floor(Date.now() / 1000) + (o.exp ?? 1000), iat: o.iat || 0 })); return h + '.' + b64(new Uint8Array(await subtle.sign('RSASSA-PKCS1-v1_5', (o.key || kp).privateKey, new TextEncoder().encode(h)))); };
const CORP = { 1: 98335809, 2: 555 }; let affDown = false, affCalls = 0;
const ME = 'Bearer ' + await login(1);
let edge = 1000, now0 = Date.now(), fails = 0, pass = 0;
const check = (n, ok, d = '') => { console.log((ok ? '  PASS  ' : '  FAIL  ') + n + (d ? '  (' + d + ')' : '')); ok ? pass++ : fails++; };
const km = (id, sys, chars, alli) => ({ killmail_id: id, hash: 'h', zkb: { totalValue: 25e6 }, killmail: { killmail_id: id, killmail_time: new Date(Date.now() - 60000).toISOString(), solar_system_id: sys, victim: { character_id: 9000 + id, ship_type_id: 587, alliance_id: 77 }, attackers: chars.map((c) => ({ character_id: c, corporation_id: 5, alliance_id: alli })) } });
const feed = new Map();
const esiShape = ({ killmail, ...rest }) => ({ ...rest, esi: killmail, sequence_id: 0 }); /* 0.16.4: R2Z2's current packet shape (Dec 2026) */
for (let i = 1; i <= 12; i++) feed.set(1000 + i, i % 2 ? km(i, 30002537, [1, 2, 3, 4], 99) : esiShape(km(i, 30002537, [1, 2, 3, 4], 99))); /* 12 kills (old and new packet shape) by the same 4 pilots in one system -> camp + gang */ /* 12 kills by the same 4 pilots in one system -> camp + gang */
global.fetch = async (u, opt = {}) => {
  u = String(u);
  const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (u.includes('/oauth/jwks')) return j({ keys: [{ ...pub, kid: 'K1', alg: 'RS256' }] });
  if (u.includes('/characters/affiliation/')) { affCalls++; return affDown ? j({}, 502) : j(JSON.parse(opt.body).filter((i) => CORP[i]).map((i) => ({ character_id: i, corporation_id: CORP[i] }))); }
  if (u.endsWith('/ephemeral/sequence.json')) return j({ sequence: edge });
  const m = /ephemeral\/(\d+)\.json$/.exec(u); if (m) return feed.has(+m[1]) ? j(feed.get(+m[1])) : new Response('', { status: 404 });
  if (u.includes('/system_kills/')) return j([{ system_id: 30002537, npc_kills: 5, ship_kills: 4, pod_kills: 1 }]);
  if (u.includes('/system_jumps/')) return j([{ system_id: 30002537, ship_jumps: 40 }]);
  if (u.includes('/sovereignty/map/')) return j([{ system_id: 30002537, alliance_id: 99 }]);
  if (u.includes('/status/')) return j({ players: 20000 });
  if (u.includes('/corporations/98335809/')) return j({ alliance_id: 99, name: 'The Northerners' });
  return new Response('', { status: 404 });
};
/* the after-action window rounds up to 10 minutes, so a clock minute ending in 9 would leave out the next-minute row */
const nowM = Math.floor(Date.now() / 60000), minute = nowM % 10 === 9 ? nowM - 1 : nowM;
await W.migrate(DB);
check('migration creates kill_min, our_kill and sets schema 3, old table untouched', sq.prepare("SELECT value FROM collector_state WHERE key='schema'").get().value === '3' && !!sq.prepare("SELECT name FROM sqlite_master WHERE name='our_kill'").get() && sq.prepare('SELECT COUNT(*) n FROM killmails').get().n === 1);
check('migration runs once', (await W.migrate(DB)) === false);
edge = 1000 + 5; /* pointer says 1005; collector starts 5 behind = 1000 */
const r = await W.collect(DB, minute);
check('collector reads packets up to the live edge (old and new "esi" packet shape) and stores ONE row for the minute', r.read === 12 && r.stored === 12 && sq.prepare('SELECT COUNT(*) n FROM kill_min').get().n === 1, JSON.stringify(r));
const row = JSON.parse(sq.prepare('SELECT data FROM kill_min').get().data)[0];
check('compact kill keeps id, system, attackers, sides, primary org', row[0] === 1 && row[2] === 30002537 && row[7].length === 4 && row[8].includes(99) && row[8].includes(77) && row[9] === 99, JSON.stringify(row));
check('compact kill (0.11) keeps victim corp/alliance, attacker ships and corps', row.length === 14 && Array.isArray(row[12]) && Array.isArray(row[13]), JSON.stringify(row.slice(10)));
await W.refreshIntel(DB, minute);
{ /* 0.17.1: our kills (battle reports) */
  check('before our alliance is known, nothing is kept as ours', sq.prepare('SELECT COUNT(*) n FROM our_kill').get().n === 0);
  const a = await W.refreshTrack(DB, {});
  check('our alliance is looked up from the corporation (The Northerners -> its alliance)', a === 99 && sq.prepare("SELECT value FROM collector_state WHERE key='track_alliance'").get().value === '99');
  const loss = km(13, 30002538, [7, 8], 55); loss.killmail.victim.alliance_id = 99; loss.killmail.victim.corporation_id = 4242; loss.killmail.attackers.push({ character_id: 9, corporation_id: 6, alliance_id: 55, ship_type_id: 24690, damage_done: 900, final_blow: true });
  feed.set(1013, loss); feed.set(1014, km(14, 30002539, [7], 55)); feed.set(1015, km(15, 30002537, Array.from({ length: 700 }, (_, x) => 10000 + x), 99));
  edge = 1015;
  const r2 = await W.collect(DB, minute + 1);
  check('a kill by us and a loss of ours are kept in full; a kill not involving us is not', r2.ours === 2 && sq.prepare('SELECT COUNT(*) n FROM our_kill').get().n === 2, JSON.stringify(r2));
  const rq = (p) => W.route(new Request('https://w.example' + p, { headers: { Origin: 'https://northblackops.com', Authorization: ME } }), env).then(async (x) => ({ s: x.status, j: await x.json() }));
  let x = await rq('/api/v1/ours?days=1');
  check('"Our fights" list: id, time, system, ISK, loss flag', x.s === 200 && x.j.alliance === 99 && x.j.kills.length === 2 && x.j.kills.some((k) => k[0] === 13 && k[4] === 1) && x.j.kills.some((k) => k[0] === 15 && k[4] === 0), JSON.stringify(x.j));
  { const l = x.j.kills.find((k) => k[0] === 13), w = x.j.kills.find((k) => k[0] === 15);
    check('0.17.3: each row names our corps on it: the victim corp on a loss, our attackers\' corps on a kill (not the enemy\'s)', l && JSON.stringify(l[5]) === '[4242]' && w && JSON.stringify(w[5]) === '[5]', JSON.stringify([l, w])); }
  const now = Math.floor(Date.now() / 1000);
  { /* 0.17.15: the campaign */
    const put = (id, days, loss, corp, ship, isk) => sq.prepare('INSERT INTO our_kill VALUES(?,?,?,?,?,?)').run(id, now - days * 86400, 30002537, isk, loss, JSON.stringify({ id, v: [98335809, loss ? corp : 77, 99, ship, 98335809], a: [[1, loss ? 98335809 : corp, 99, 587, 10, 1]] }));
    put(901, 2, 0, 98335809, 11567, 100e9); put(902, 20, 0, 98335809, 11567, 90e9); put(903, 60, 0, 5, 11567, 80e9); put(904, 3, 1, 98335809, 22430, 2e9); put(905, 3, 1, 5, 22430, 1e9);
    const c = await rq('/api/v1/ours/classes'), has = (...w) => c.j.rows.some((r) => JSON.stringify(r) === JSON.stringify(w));
    check('campaign: kills per ship type and age, ours apart from the alliance\'s', c.s === 200 && c.j.corp === 98335809 && has(0, 0, 11567, 1, 1, 100e9) && has(1, 0, 11567, 1, 1, 90e9) && has(2, 0, 11567, 0, 1, 80e9), JSON.stringify(c.j.rows));
    check('...a loss counts as ours by the pilot who lost the ship, not by who shot it', has(0, 1, 22430, 1, 1, 2e9) && has(0, 1, 22430, 0, 1, 1e9));
    check('...and it says from when it counts, not how much it read', c.j.from === now - 60 * 86400 && !('read' in c.j));
    { put(920, 1, 0, 98335809, 670, 3e9); put(921, 1, 0, 98335809, 670, 1e8); put(922, 2, 0, 98335809, 33328, 1e6); sq.prepare("DELETE FROM collector_state WHERE key='campaign'").run(); W.campaignForget(); W.memo.clear(); const r = await rq('/api/v1/ours/classes'), day = Math.floor(now / 86400), z = await rq('/api/v1/ours/classes?from=' + (day - 5) + '&to=' + day), pods = (x) => JSON.stringify(x.j.rows.filter((y) => [670, 33328].includes(y[2])).sort((a, b) => a[2] - b[2]));
      check('0.17.21: of pods also the dearest, in the days and in a campaign; other ships keep six numbers', pods(r) === '[[0,0,670,1,2,3100000000,3000000000],[0,0,33328,1,1,1000000,1000000]]' && pods(z) === pods(r) && r.j.rows.every((y) => y.length === ([670, 33328].includes(y[2]) ? 7 : 6)), pods(r) + ' ' + pods(z));
      const l = (q) => rq('/api/v1/ours/kills?ships=670&from=' + (now - 9 * 86400) + '&to=' + now + q), isk = (x) => x.j.kills.map((y) => y[3]).join(), a = await l('&by=isk'), b = await l(''); check('...and their list by worth, kept apart from the one by time', isk(a) === '3000000000,100000000' && b.s === 200 && sq.prepare("SELECT COUNT(*) n FROM collector_state WHERE key LIKE 'ourskills:%:670%'").get().n === 2, isk(a) + ' ' + isk(b));
      sq.prepare('INSERT OR REPLACE INTO collector_state VALUES(?,?,?)').run('campaign-old', JSON.stringify({ corp: 98335809, days: [[day - 95, 0, 670, 1, 4, 5e8]] }), 1); W.memo.clear(); const o = await rq('/api/v1/ours/classes?from=' + (day - 99) + '&to=' + day); check('...days put away before that: the dearest is not known, so it is not told', pods(o) === '[[0,0,670,1,6,3600000000,null],[0,0,33328,1,1,1000000,1000000]]', pods(o)); sq.exec("DELETE FROM collector_state WHERE key='campaign-old'");
      { const ins = sq.prepare('INSERT INTO our_kill VALUES(?,?,?,?,?,?)'); for (let i = 0; i < 450; i++) ins.run(30000 + i, now - 3000 - i, 30002537, 1000 + i, 0, JSON.stringify({ id: 30000 + i, v: [1, 77, 78, 670, 1], a: [[1, 98335809, 99, 587, 10, 1]] })); W.memo.clear(); sq.exec("DELETE FROM collector_state WHERE key LIKE 'ourskills:%'"); const m = await l('&by=isk'); check('...of more than 400 the ones worth most, dearest first', m.j.kills.length === 400 && m.j.kills[0][3] === 3e9 && m.j.kills[399][3] === 1052, m.j.kills.length + ' ' + m.j.kills[399][3]); sq.exec('DELETE FROM our_kill WHERE id>=30000 AND id<31000'); }
      sq.exec('DELETE FROM our_kill WHERE id IN (920,921,922)'); sq.exec("DELETE FROM collector_state WHERE key LIKE 'ourskills:%' OR key='campaign'"); W.campaignForget(); W.memo.clear(); await rq('/api/v1/ours/classes'); c.j.at = JSON.parse(sq.prepare("SELECT value FROM collector_state WHERE key='campaign'").get().value).at; }
    put(906, 1, 0, 98335809, 11567, 1); W.campaignForget(); let v = await W.campaign(env); check('...the answer is kept in the database, not added up for every reader', v.at === c.j.at);
    const old = (o) => { W.campaignForget(); sq.prepare("UPDATE collector_state SET value=? WHERE key='campaign'").run(JSON.stringify({ ...v, ...o })); };
    old({ at: Date.now() - 16 * 60000, read: 100000 }); check('...the more there is to read, the longer it is kept', (await W.campaign(env)).rows.length === v.rows.length && (await W.campaign(env)).at < Date.now() - 900000);
    old({ at: Date.now() - 16 * 60000, read: 100 }); v = await W.campaign(env); check('...and made again after 15 minutes', v.at > Date.now() - 60000 && v.rows.some((r) => r[0] === 0 && r[1] === 0 && r[2] === 11567 && r[4] === 2), JSON.stringify(v.rows));
    { let counts = 0; const slow = { prepare: (s) => { if (/GROUP BY 1,2,3,4/.test(s)) counts++; return DB.prepare(s); }, batch: DB.batch }, e2 = { ...env, DB: slow };
      old({ at: 0 }); await Promise.all(Array.from({ length: 30 }, () => W.campaign(e2))); check('...30 readers at the moment it runs out: counted once', counts === 1, String(counts));
      old({ at: 0 }); counts = 0; const full = { prepare: (s) => { if (/^INSERT INTO collector_state/.test(s)) throw new Error('D1 daily limit'); return slow.prepare(s); }, batch: DB.batch }; let ok = 0; for (let i = 0; i < 10; i++) if ((await W.campaign({ ...env, DB: full })).rows.length) ok++;
      check('...no writes left today: everybody still gets the answer, and it is counted once', ok === 10 && counts === 1, ok + ' ' + counts); W.campaignForget(); }
    { /* 0.17.17: by day, for a named campaign, and the kills behind a counter */
      old({ at: 0 }); const D = Math.floor(now / 86400), day = (n) => Math.floor((now - n * 86400) / 86400), cl = (f, t) => rq('/api/v1/ours/classes?from=' + f + '&to=' + t), sum = (r, loss, ship) => r.j.rows.filter((q) => q[1] === loss && q[2] === ship && q[3]).reduce((n, q) => n + q[4], 0);
      W.memo.clear(); let c2 = await cl(day(20), D); check('a campaign: whole days, first and last included', c2.s === 200 && sum(c2, 0, 11567) === 3 && c2.j.rows.every((q) => q[0] === 0) && c2.j.first === day(60) && !('days' in c2.j), JSON.stringify(c2.j));
      c2 = await cl(day(20), day(20)); check('...one day', sum(c2, 0, 11567) === 1 && c2.j.rows.length === 1); check('...days that make no sense are refused', (await cl(D, D - 1)).s === 400 && (await cl('x', D)).s === 400);
      const cutDay = Math.floor((now - 90 * 86400) / 86400); v = await W.campaign(env); check('...the page of before gets the same as before, without the days', !('days' in (await rq('/api/v1/ours/classes')).j) && Array.isArray(v.days));
      old({ at: 0, days: [[cutDay - 5, 0, 11567, 1, 7, 7e9], [cutDay, 0, 11567, 1, 3, 3e9], [cutDay + 1, 0, 11567, 1, 50, 5e9], [cutDay - 500, 0, 11567, 1, 9, 9e9]] }); put(907, 90, 0, 98335809, 11567, 1e9); v = await W.campaign(env);
      const o = (n) => JSON.parse(sq.prepare("SELECT value FROM collector_state WHERE key='campaign-old'").get().value).days.filter((q) => q[0] === n && q[2] === 11567).map((q) => q[4]).join(), d = (n) => v.days.filter((q) => q[0] === n && q[2] === 11567).map((q) => q[4]).join(); check('...a day whose kills are being thrown away moves out with the numbers it had; a later day is counted anew', o(cutDay - 5) === '7' && o(cutDay) === '3' && o(cutDay + 1) === '' && d(cutDay) === '' && d(cutDay - 5) === '' && d(cutDay + 1) === '', JSON.stringify(v.days));
      { W.memo.clear(); const c3 = await cl(cutDay - 6, D); check('...and a campaign that began before still counts it', sum(c3, 0, 11567) === 7 + 3 + 3, JSON.stringify(c3.j)); }
      old({ at: 0, days: [[cutDay, 0, 11567, 1, 99, 9e9]] }); await W.campaign(env); check('...once it has moved, it stays as it was; after 400 days it goes', o(cutDay) === '3' && o(cutDay - 500) === '');
      W.campaignForget(); sq.prepare("UPDATE collector_state SET value=? WHERE key='campaign'").run(JSON.stringify({ ...v, at: Date.now(), days: undefined })); check('...an answer kept by the version before is made again at once', Array.isArray((await W.campaign(env)).days));
      sq.prepare('INSERT INTO our_kill VALUES(?,?,?,?,?,?)').run(950, now - 100, 30002537, 5e9, 0, JSON.stringify({ id: 950, n: 700, v: [77, 78, 79, 11567, 1000], a: [[1, 98335809, 99, 587, 10, 0], [2, 98335809, 99, 588, 90, 1], [3, 5, 99, 589, 500, 0], [4, 6, 7, 590, 400, 0]] }));
      const kl = (q) => rq('/api/v1/ours/kills?' + q), all = 'from=' + (now - 80 * 86400) + '&to=' + now; let k = await kl('ships=11567&' + all);
      check('the kills behind a counter: newest first, ours on it by damage, final blow, everybody counted', k.s === 200 && JSON.stringify(k.j.kills[0]) === JSON.stringify([950, now - 100, 30002537, 5e9, 700, [77, 78, 79, 11567, 1000], [[2, 588, 90, 1], [1, 587, 10, 0]], [2, 100]]) && k.j.kills.every((q) => q[5][3] === 11567) && !k.j.kills.some((q) => q[0] === 903), JSON.stringify(k.j));
      k = await kl('ships=11567&who=alli&' + all); check('...the whole alliance', k.j.kills.length === 5 && k.j.kills[0][6].map((q) => q[0]).join() === '3,2,1' && k.j.kills[0][7].join() === '3,600', JSON.stringify(k.j.kills.map((q) => q[0])));
      k = await kl('ships=22430,11567&loss=1&' + all); check('...our losses, with who did it', k.j.kills.length === 1 && k.j.kills[0][0] === 904 && k.j.kills[0][6].length === 1);
      check('...only the time asked for', (await kl('ships=11567&from=' + (now - 25 * 86400) + '&to=' + (now - 15 * 86400))).j.kills.map((q) => q[0]).join() === '902');
      { const ip = (p) => W.route(new Request('https://w.example/api/v1/ours/' + p, { headers: { Authorization: ME, 'CF-Connecting-IP': '7.7.7.7' } }), env).then((x) => x.status); let ok = 0, no = 0; for (let i = 0; i < 70; i++) if (await ip('kills?ships=' + (20000 + i) + '&' + all) === 200) ok++; else no++;
        check('60 different lists in ten minutes, then a pause; battle reports are not touched by it', ok === 60 && no === 10 && await ip('kills?ships=20001&' + all) === 200 && await ip('full?from=' + (now - 3600) + '&to=' + now) === 200 && [...W.memo.keys()].filter((q) => q.startsWith('ourskills:')).length <= 16, ok + ' ' + no); }
      { let asked = 0; const e3 = { ...env, DB: { prepare: (s) => { if (/json_group_array/.test(s)) asked++; return DB.prepare(s); }, batch: DB.batch } }, go = (n, h) => { W.memo.clear(); return W.route(new Request('https://w.example/api/v1/ours/kills?ships=' + n + '&' + all, { headers: { Authorization: ME, 'CF-Connecting-IP': h || '8.8.8.8' } }), e3); };
        await go(30001); const t1 = await (await go(30001)).text(); check('an answer is shared by all copies of the server for half an hour', asked === 1 && /"kills":\[/.test(t1), String(asked));
        const st = (k) => sq.prepare('SELECT value FROM collector_state WHERE key=?').get(k); check('...and the rows it read are counted for the day', +st('list-rows').value.split(':')[1] > 0 && +st('list-rows').value.split(':')[1] < 60 * 30000, st('list-rows').value);
        sq.prepare("UPDATE collector_state SET value=? WHERE key='list-rows'").run(D + ':1499990'); const q = await go(30002); check('the day is used up: no more new lists, those kept are still read', q.status === 429 && (await q.json()).retry === 3600 && (await go(30001)).status === 200 && asked === 1);
        check('...and nothing stays booked for a list that was refused', st('list-rows').value === D + ':1499990', st('list-rows').value);
        { sq.prepare("UPDATE collector_state SET value=? WHERE key='list-rows'").run(D + ':1400000'); W.memo.clear(); const e4 = { ...e3, DB: { prepare: (q) => { const x = DB.prepare(q); if (!/json_group_array/.test(q)) return x; const b = x.bind.bind(x); x.bind = (...v) => { const y = b(...v), all0 = y.all.bind(y); y.all = async () => { await new Promise((ok) => setTimeout(ok, 60)); return all0(); }; return y; }; return x; }, batch: DB.batch } }; const l = await Promise.all(Array.from({ length: 12 }, (_, i) => W.route(new Request('https://w.example/api/v1/ours/kills?ships=' + (31000 + i) + '&' + all, { headers: { Authorization: ME, 'CF-Connecting-IP': '8.8.4.4' } }), e4).then((x) => x.status))); check('twelve new lists at the same moment: only as many as the day still has room for', l.filter((x) => x === 200).length === 3 && l.filter((x) => x === 429).length === 9, l.join()); asked = 1; }
        sq.prepare("UPDATE collector_state SET value=? WHERE key='list-rows'").run((D - 1) + ':1500000'); check('...the next day it starts again', (await go(30002)).status === 200);
        sq.prepare("UPDATE collector_state SET updated_at=? WHERE key LIKE 'ourskills:%'").run(Date.now() - 4000000); await W.prune(DB, minute); check('...and the hourly clean-up throws old lists away', !sq.prepare("SELECT 1 FROM collector_state WHERE key LIKE 'ourskills:%'").get()); W.memo.clear(); }
      for (const bad of ['', 'ships=', 'ships=1;DROP&' + all, 'ships=11567', 'ships=11567&from=5&to=4', 'ships=' + Array.from({ length: 81 }, (_, i) => i + 1).join() + '&' + all]) if ((await kl(bad)).s !== 400) check('...refused: ' + bad.slice(0, 40), false);
      check('...bad questions are refused', (await kl('ships=1 OR 1=1&' + all)).s === 400);
    }
    sq.prepare('DELETE FROM our_kill WHERE id>900').run(); sq.prepare("DELETE FROM collector_state WHERE key LIKE 'campaign%' OR key LIKE 'ourskills:%' OR key='list-rows'").run(); W.campaignForget(); W.memo.clear();
  }
  x = await rq('/api/v1/ours/full?from=' + (now - 3600) + '&to=' + now);
  const f = x.j.kills && x.j.kills.find((k) => k.id === 13), big = x.j.kills && x.j.kills.find((k) => k.id === 15);
  check('battle report data: every attacker with corp, alliance, ship, damage and final blow', x.s === 200 && f && f.a.length === 3 && f.a[2][2] === 55 && f.a[2][3] === 24690 && f.a[2][5] === 1 && f.v[2] === 99, JSON.stringify(f));
  check('...a kill with 700 attackers keeps 500 and the true count', big && big.a.length === 500 && big.n === 700);
  x = await rq('/api/v1/ours/full?from=' + (now - 20 * 3600) + '&to=' + now);
  check('...a window over 12 hours is refused', x.s === 400);
  sq.prepare('INSERT INTO our_kill VALUES(?,?,?,?,?,?)').run(1, now - 91 * 86400, 30002537, 1, 0, '{}');
  await W.prune(DB, minute); check('prune removes our kills older than 90 days', !sq.prepare('SELECT 1 FROM our_kill WHERE id=1').get() && sq.prepare('SELECT COUNT(*) n FROM our_kill').get().n === 2);
  sq.prepare("UPDATE collector_state SET value='2' WHERE key='schema'").run(); sq.prepare('DROP TABLE our_kill').run();
  const seq0 = sq.prepare("SELECT value FROM collector_state WHERE key='r2z2_sequence'").get().value;
  await W.migrate(DB);
  check('upgrading from schema 2 adds our_kill and keeps the live-feed position', !!sq.prepare("SELECT name FROM sqlite_master WHERE name='our_kill'").get() && sq.prepare("SELECT value FROM collector_state WHERE key='r2z2_sequence'").get().value === seq0);
}
{ /* 0.17.0: after-action window */
  const rq = (q) => W.route(new Request('https://w.example/api/v1/kills' + q, { headers: { Origin: 'https://northblackops.com', Authorization: ME } }), env).then(async (r) => ({ s: r.status, j: await r.json() }));
  let x = await rq('?from=' + (minute - 30) + '&to=' + (minute + 1));
  check('after-action: kills in a time window come back as compact rows', x.s === 200 && x.j.kills.length === 15 && x.j.kills[0][2] === 30002537, JSON.stringify(x.j).slice(0, 120));
  x = await rq('?from=' + (minute - 600) + '&to=' + minute);
  check('...a window over 6 hours is refused', x.s === 400);
  x = await rq('?from=' + (minute - 9 * 1440) + '&to=' + (minute - 9 * 1440 + 60));
  check('...and so is one older than 7 days', x.s === 400);
}
const intel = JSON.parse(sq.prepare("SELECT value FROM collector_state WHERE key='intel_cache'").get().value);
check('intel finds the camp and the gang trail', intel.camps.length === 1 && intel.camps[0].systemId === 30002537 && intel.gangs.length === 1 && intel.gangs[0].orgId === 99, JSON.stringify({ c: intel.camps.length, g: intel.gangs.length }));
const call = async (p, init = {}) => { const q = new Request('https://x' + p, init); if (!q.headers.has('Authorization') && !p.includes('/reports')) q.headers.set('Authorization', ME); const res = await W.default.fetch(q, env); return { s: res.status, j: await res.json(), h: res.headers }; };
let a = await call('/api/v1/summary', { headers: { Origin: 'https://northblackops.com' } });
check('summary is served from the cache row, CORS for the site', a.s === 200 && a.j.killsLastHour === 12 && a.j.killmails.length === 12 && a.h.get('access-control-allow-origin') === 'https://northblackops.com');
{ const d = await call('/api/v1/summary', { headers: { Origin: 'https://north-black-ops-dev.northblackops.workers.dev' } }), e = await call('/api/v1/summary', { headers: { Origin: 'https://evil.example' } });
  check('0.17.9: the test page and any other site get the main address back', d.h.get('access-control-allow-origin') === 'https://northblackops.com' && e.h.get('access-control-allow-origin') === 'https://northblackops.com');
  check('0.17.18: our own address, and for now the one of before, for pages still open there', (await call('/api/v1/summary', { headers: { Origin: 'https://northblackops.com' } })).h.get('access-control-allow-origin') === 'https://northblackops.com' && (await call('/api/v1/summary', { headers: { Origin: 'https://pritch1.github.io' } })).h.get('access-control-allow-origin') === 'https://pritch1.github.io');
  env.PAGE_URL = 'https://north-black-ops-dev.northblackops.workers.dev/'; const t = await call('/api/v1/summary', { headers: {} }); delete env.PAGE_URL;
  check('...a server set up for the test page answers that page', t.h.get('access-control-allow-origin') === 'https://north-black-ops-dev.northblackops.workers.dev');
  const l = await call('/api/v1/summary', { headers: { Origin: 'http://localhost:8080' } });
  check('0.17.5: a localhost page is not told it may read (same as the relay, S9)', l.h.get('access-control-allow-origin') === 'https://northblackops.com'); }
const s0 = stmts; await call('/api/v1/summary'); await call('/api/v1/intelligence'); await call('/api/v1/intelligence');
check('repeat API calls within 30 s hit memory, not D1 (at most 1 query for the new intel route)', stmts - s0 <= 1, 'queries=' + (stmts - s0));
await W.collectEsi(DB);
a = await call('/api/v1/esi'); check('hourly ESI snapshot stored and served', a.j.kills.length === 1 && a.j.sov[0].alliance_id === 99);
a = await call('/api/v1/history'); check('history served (small top-150 rows), full snapshot kept for PULSE', a.j.history.length === 1 && !!sq.prepare("SELECT 1 FROM collector_state WHERE key LIKE 'esi_full:%'").get());
env.INTEL_REPORT_TOKEN = 'secret-token'; a = await call('/api/v1/reports', { headers: { Authorization: 'Bearer secret-token' } }); delete env.INTEL_REPORT_TOKEN; check('0.17.20: the old address for reports by script is gone, even with its secret', a.s === 401 && a.j.error === 'login' && !sq.prepare("SELECT 1 FROM sqlite_master WHERE name='intel_reports'").get());
a = await call('/api/v1/nope'); check('unknown path 404', a.s === 404);
sq.prepare('INSERT INTO kill_min VALUES(?,?,?)').run(minute - 8 * 1440, 1, '[]');
await W.prune(DB, minute); check('prune removes batches older than 7 days', sq.prepare('SELECT COUNT(*) n FROM kill_min').get().n === 2);
/* CPU: a realistic 2-hour window (~3000 kills, 20 attackers each) */
const big = []; for (let m = 0; m < 120; m++) { const l = []; for (let i = 0; i < 25; i++) l.push([m * 100 + i, Math.floor(Date.now() / 1000) - m * 60, 30000000 + (i % 300), 1, 587, 12.5, 20, Array.from({ length: 20 }, (_, x) => 100 + x + i), [1, 2], 99]); big.push({ data: JSON.stringify(l) }); }
let t = Infinity; for (let n = 0; n < 12; n++) { const s = performance.now(); W.buildIntel(big, Date.now()); t = Math.min(t, performance.now() - s); } // the best of twelve: other programs on this computer only ever make it slower
check('intel build CPU for 3000 kills is small (target < 10 ms on Cloudflare)', t < 25, t.toFixed(1) + ' ms here');
/* 0.16.0 (M16) */
const metaDB = { prepare: (q) => { const st = DB.prepare(q); const w = (x) => ({ bind: (...b) => w(x.bind(...b)), first: x.first.bind(x), run: async () => ({ ...(await x.run()), meta: { rows_read: 2, rows_written: 1 } }), all: async () => ({ ...(await x.all()), meta: { rows_read: 3, rows_written: 0 } }), _x: x }); return w(st); },
  batch: async (l) => { await DB.batch(l.map((x) => x._x || x)); return l.map(() => ({ meta: { rows_read: 1, rows_written: 1 } })); } };
await W.cron({ DB: metaDB }, '*/1 * * * *'); await W.cron({ DB: metaDB }, '*/1 * * * *');
const use = JSON.parse(sq.prepare("SELECT value FROM collector_state WHERE key=?").get('usage:' + new Date().toISOString().slice(0, 10)).value);
check('the collector counts its own D1 rows per day (one upsert per run)', use.runs === 2 && use.r > 2 && use.w > 2, JSON.stringify(use));
await W.refreshIntel(DB, minute); const sumRow = JSON.parse(sq.prepare("SELECT value FROM collector_state WHERE key='summary_cache'").get().value);
check('the summary carries today\'s collector use and the free-plan limits', sumRow.collector.usageToday && sumRow.collector.usageToday.runs === 2 && sumRow.collector.usageToday.freeReads === 5000000, JSON.stringify(sumRow.collector.usageToday));
const bad = await W.default.fetch(new Request('https://x/api/v1/story?t0=' + (Math.floor(Date.now() / 1000) - 600) + '&t1=' + Math.floor(Date.now() / 1000) + '&sys=30000142'), { DB: { prepare: () => { throw new Error('secret detail'); } } });
const bj = await bad.json(); check('a server error does not echo its message', bad.status === 500 && !JSON.stringify(bj).includes('secret detail'), JSON.stringify(bj));
{ /* 0.17.6: corporation only (O-11) and the tighter read limit (S11) */
  const go = async (p, auth, ip) => { const r = await W.default.fetch(new Request('https://x' + p, { headers: { Origin: 'https://northblackops.com', ...(auth ? { Authorization: 'Bearer ' + auth } : {}), ...(ip ? { 'CF-Connecting-IP': ip } : {}) } }), env); return { s: r.status, j: await r.json(), h: r.headers }; };
  const n = Math.floor(Date.now() / 1000), full = (k) => '/api/v1/ours/full?from=' + (n - 7200 - k * 60) + '&to=' + (n - 3600 - k * 60), locked = ['summary', 'intelligence', 'esi', 'history', 'ours?days=3', 'kills'];
  const st = async (auth) => { const o = []; for (const p of locked) o.push((await go('/api/v1/' + p, auth)).s); return o.join(); };
  check('no login: every feed but the shared reports answers 401', await st() === '401,401,401,401,401,401');
  check('a pilot of another corporation: 403 not_corp', await st(await login(2)) === '403,403,403,403,403,403' && (await go('/api/v1/summary', await login(2))).j.error === 'not_corp');
  check('a corporation pilot reads them all', await st(await login(1)) === '200,200,200,200,200,200');
  check('a login signed by someone else, expired, for another app or garbage: 401', (await go('/api/v1/summary', await login(1, { key: evil }))).s === 401 && (await go('/api/v1/summary', await login(1, { exp: -120 }))).s === 401 && (await go('/api/v1/summary', await login(1, { app: 'someoneelse' }))).s === 401 && (await go('/api/v1/summary', 'a.b.c')).s === 401);
  let x = await go('/api/v1/summary', await login(1));
  check('locked answers may not be kept by a shared cache; the refusal can be read by our page', /^private/.test(x.h.get('cache-control')) && (await go('/api/v1/summary')).h.get('access-control-allow-origin') === 'https://northblackops.com');
  x = await go(full(0)); const h = await go('/api/v1/health');
  check('battle report data and health stay open without a login', x.s === 200 && Array.isArray(x.j.kills) && h.s === 200);
  const opt = await W.default.fetch(new Request('https://x/api/v1/summary', { method: 'OPTIONS', headers: { Origin: 'https://northblackops.com' } }), env);
  check('the browser\'s question before sending a login is answered', opt.status === 204 && /Authorization/.test(opt.headers.get('access-control-allow-headers')));
  const t1 = await login(1), c0 = affCalls; await go('/api/v1/summary', t1); await go('/api/v1/summary', t1);
  check('the corporation is not asked on every request', affCalls === c0);
  CORP[1] = 555; W.corpCache.get(1).at -= 31 * 60000; x = await go('/api/v1/summary', t1);
  check('a pilot who left is cut off at the 30-minute check', x.s === 403);
  CORP[1] = 98335809; W.corpCache.get(1).at -= 31 * 60000; await go('/api/v1/summary', t1); CORP[1] = 555; W.corpCache.get(1).at -= 60000; x = await go('/api/v1/summary', await login(1, { iat: n }));
  check('...and at once with a renewed login', x.s === 403);
  CORP[1] = 98335809; W.corpCache.get(1).at -= 31 * 60000; await go('/api/v1/summary', t1); affDown = true; W.corpCache.get(1).at -= 40 * 60000; const s1 = (await go('/api/v1/summary', t1)).s; W.corpCache.get(1).at -= 90 * 60000;
  check('EVE down: a known member keeps access for at most 2 hours', s1 === 200 && (await go('/api/v1/summary', t1)).s === 503); affDown = false;
  W.win.all = []; W.win.rows = []; W.win.ip.clear(); const got = [];
  for (let k = 1; k <= 22; k++) got.push((await go(full(k), null, '1.1.1.1')).s);
  check('one address gets 20 new windows in 10 minutes, then 429', got.filter((q) => q === 200).length === 20 && got[20] === 429);
  check('...a window already in memory still opens, and another address is not blocked', (await go(full(3), null, '1.1.1.1')).s === 200 && (await go(full(40), null, '2.2.2.2')).s === 200);
  W.win.all = []; W.win.ip.clear(); W.win.rows = [[Date.now(), 150000]];
  check('...and nobody reads more once 150,000 rows were read in the hour', (await go(full(50), null, '3.3.3.3')).s === 429);
  W.win.rows = [[Date.now() - 3700000, 150000]]; check('...until the hour has passed', (await go(full(50), null, '3.3.3.3')).s === 200);
}
{ /* 0.17.7: looking out for the pilots the relay lists, through its private binding */
  const got = [], R = { ids: [9101, 41], down: false, fails: 0 };
  const E = { DB, ROOMS: { idFromName: (n) => n, get: (n) => ({ fetch: async (u, o = {}) => { if (R.down) throw new Error('down'); if (n !== '__locator') throw new Error('wrong store ' + n); if (/loc-ids$/.test(u)) return new Response(JSON.stringify({ ids: R.ids })); if (R.fails-- > 0) return new Response('', { status: 500 }); got.push(...JSON.parse(o.body).hits); return new Response('{"ok":true}'); } }) } };
  const at = Number(sq.prepare("SELECT value FROM collector_state WHERE key='r2z2_sequence'").get().value), m0 = minute + 500;
  feed.set(at + 1, km(101, 30002540, [40, 41, 42], 55)); feed.set(at + 2, esiShape(km(102, 30002541, [40], 55))); feed.set(at + 3, esiShape(km(103, 30002542, [41], 55)));
  let x = await W.collect(DB, m0, E);
  check('killmails with a listed pilot are sent to the relay: as victim and as attacker, both packet shapes', x.read === 3 && got.length === 3 && got.some((h) => h.c === 9101 && h.lost === 1 && h.s === 30002540 && h.ship === 587) && got.filter((h) => h.c === 41 && h.lost === 0).map((h) => h.s).join() === '30002540,30002542' && got.every((h) => h.t > 1e9), JSON.stringify(got));
  check('...with the killmail number and who else was on it (0.17.8)', got.filter((h) => h.c === 41 && h.s === 30002540).every((h) => h.k === 101 && JSON.stringify(h.m) === '[40,42]') && !got.find((h) => h.lost).m, JSON.stringify(got));
  check('...a big blob is sent without the others', (() => { const r = W.watchHits(km(1, 2, Array.from({ length: 61 }, (_, i) => 200 + i), 1), new Set([200])); return r.length === 1 && !('m' in r[0]); })());
  check('...and nothing about the list is written to this database', !/watch|loc-|9101,41/.test(JSON.stringify(sq.prepare("SELECT key, value FROM collector_state WHERE key NOT LIKE '%cache'").all())));
  got.length = 0; R.fails = 1; feed.set(at + 4, km(104, 30002543, [41], 55)); x = await W.collect(DB, m0 + 1, E); check('...one failed try is repeated', got.length === 1);
  R.down = true; feed.set(at + 5, km(105, 30002544, [41], 55)); x = await W.collect(DB, m0 + 2, E); check('relay down, or no binding at all: the kill feed runs on', x.stored === 1);
  feed.set(at + 6, km(106, 30002545, [41], 55)); x = await W.collect(DB, m0 + 3, { DB }); check('...(no binding)', x.stored === 1);
}
{ /* 0.17.16: the report read aloud: recordings kept in Workers KV */
  const box = new Map(), ttl = new Map(), KV = { get: async (k, t) => { const v = box.get(k); if (v === undefined) return null; const b = typeof v === 'string' ? new TextEncoder().encode(v).buffer : v; return t === 'json' ? JSON.parse(new TextDecoder().decode(b)) : t === 'arrayBuffer' ? b.slice(0) : new TextDecoder().decode(b); }, put: async (k, v, o = {}) => { box.set(k, v); ttl.set(k, o.expirationTtl); } };
  const E = { DB, VOICE: KV }, K = '0123456789abcdef0123456789abcdef', P = 'https://x/api/v1/voice/', PASS = 'p'.repeat(40), sha = Buffer.from(await subtle.digest('SHA-256', new TextEncoder().encode(PASS))).toString('hex');
  const go = async (path, o = {}, e = E) => { const r = await main.fetch(new Request(P + path, o), e); const b = Buffer.from(await r.arrayBuffer()); let j = null; try { j = JSON.parse(b); } catch (_) { /* a sound */ } return { s: r.status, b, j, h: r.headers }; };
  const mp3 = Buffer.alloc(5000, 7); mp3.set([0x49, 0x44, 0x33]); const words = { jarvis: { m: 1, s: 93.5, b: [[-1, [['First blood is ours.', 0, 1.5], ['A Muninn.', 1.9, 2.8]]], [24.5, [['And there goes their Moros.', 3.6, 6]]]] } };
  let r = await go(K); check('voice: nobody needs a login to listen; nothing recorded yet is an empty answer, not a fault', r.s === 200 && JSON.stringify(r.j) === '{"voices":{}}', r.s + ' ' + r.b);
  r = await go(K, {}, { DB }); check('...the same on a server without the store', r.s === 200 && JSON.stringify(r.j) === '{"voices":{}}');
  const put = (path, body, pass = PASS) => go(path, { method: 'PUT', body, headers: pass ? { Authorization: 'Bearer ' + pass } : {} });
  check('nobody puts a recording in without a pass, or with one this server was not told of', (await put(K + '/jarvis.mp3', mp3, '')).s === 403 && (await put(K + '/jarvis.mp3', mp3)).s === 403 && box.size === 0);
  box.set('p:' + sha, '1'); r = await put(K + '/jarvis.mp3', mp3); check('with a pass: the sound is kept, and forgotten after 200 days', r.s === 200 && r.j.bytes === 5000 && ttl.get('s:' + K + ':jarvis') === 200 * 86400);
  r = await put(K, JSON.stringify(words)); check('...and its words with their times', r.s === 200 && r.j.voices.join() === 'jarvis' && ttl.get('v:' + K) === 200 * 86400);
  r = await go(K); check('the page reads them back', JSON.stringify(r.j.voices) === JSON.stringify(words) && r.h.get('access-control-allow-origin') === 'https://northblackops.com');
  { const two = { friday: words.jarvis }; r = await put(K, JSON.stringify(two)); r = await go(K); check('another presenter comes in later: the first one stays', Object.keys(r.j.voices).sort().join() === 'friday,jarvis'); box.set('v:' + K, JSON.stringify(words)); }
  r = await go(K + '/jarvis.mp3'); check('the whole sound', r.s === 200 && r.b.equals(mp3) && r.h.get('content-type') === 'audio/mpeg' && r.h.get('accept-ranges') === 'bytes');
  const range = (x) => go(K + '/jarvis.mp3', { headers: { Range: x } }); r = await range('bytes=0-1'); check('in pieces, as an iPhone asks for it', r.s === 206 && r.b.length === 2 && r.h.get('content-range') === 'bytes 0-1/5000');
  r = await range('bytes=4990-'); const r2 = await range('bytes=-10'), r3 = await range('bytes=4000-99999'), r4 = await range('bytes=6000-'); check('...open ended, from the end, too far', r.b.length === 10 && r2.b.length === 10 && r2.h.get('content-range') === 'bytes 4990-4999/5000' && r3.b.length === 1000 && r4.s === 416, [r.s, r2.s, r3.s, r4.s].join());
  const bad = [[K + '/nobody.mp3', mp3, 404], ['zz/jarvis.mp3', mp3, 404], [K + '/jarvis.mp3', Buffer.from('<html>'.repeat(300)), 400], [K + '/jarvis.mp3', Buffer.alloc(2000001, 0xff), 400], [K, '{"jarvis":{"m":1,"s":9,"b":[[0,[["x","0",1]]]]}}', 400], [K, 'nonsense', 400], [K, JSON.stringify({ stranger: words.jarvis }), 400]], got = []; for (const [q, b, want] of bad) got.push((await put(q, b)).s === want);
  check('nothing else gets in: other names, web pages, too much, words that are not words', got.every(Boolean) && JSON.stringify((await go(K)).j.voices) === JSON.stringify(words), got.join());
  check('...and what is not known is left out', !(await put(K, JSON.stringify({ jarvis: { ...words.jarvis, extra: '<img src=x>' } }))).j.error && !/extra/.test(JSON.stringify((await go(K)).j)));
  r = await go(K, { method: 'DELETE' }); check('no other way in', r.s === 405, String(r.s));
  const many = []; for (let i = 0; i < 125; i++) many.push((await go(K, { headers: { 'CF-Connecting-IP': '9.9.9.9' } })).s); check('one address may ask 120 times in ten minutes, then waits; others do not', many.filter((x) => x === 200).length === 120 && many[124] === 429 && (await go(K, { headers: { 'CF-Connecting-IP': '8.8.8.8' } })).s === 200);
}
{ /* 0.17.19: context for a battle report, and the story of it */
  const T = 1798403000, F = { t0: T, t1: T + 4300, sys: [30000207] }, good = { ...F, kind: 'vigil', who: 'correspondent', text: 'A cyno vigil for a friend.\nThen a brawl.', r: 'ZRmILnZv3a' }, U = 'https://x/api/v1/story';
  for (const i of [1, 2]) W.corpCache.set(i, { at: Date.now(), v: { corp: CORP[i], alliance: 0 } }); /* EVE was down in a test before this one */
  let ip = 0; const go = async (q, o = {}) => { const r = await W.route(new Request(U + q, { ...o, headers: { Origin: 'https://northblackops.com', 'CF-Connecting-IP': 'story' + (o.ip ?? ip++), ...(o.headers || {}) } }), env); return { s: r.status, h: r.headers, j: await r.json() }; };
  const get = (f = F) => go('?t0=' + f.t0 + '&t1=' + f.t1 + '&sys=' + f.sys.join('.')), post = (b, a = ME) => go('', { method: 'POST', body: typeof b === 'string' ? b : JSON.stringify(b), headers: a ? { Authorization: a } : {} });
  const asks = () => sq.prepare("SELECT key,value FROM collector_state WHERE key>='story-ask:' AND key<'story-ask;'").all();
  let r = await get(); check('story: nothing yet is an empty answer, without a login', r.s === 200 && r.j.story === null && r.j.asked === false, JSON.stringify(r.j));
  r = await post(good, ''); const r2 = await post(good, 'Bearer ' + await login(2)); check('context: only with a login of the corporation', r.s === 401 && r2.s === 403 && !asks().length, r.s + ' ' + r2.s);
  r = await post(good); const a = asks(); check('...a pilot of ours: kept with who, when, and the report', r.s === 200 && a.length === 1 && a[0].key === 'story-ask:' + T + ':1' && JSON.parse(a[0].value).by.id === 1 && JSON.parse(a[0].value).text === good.text && JSON.parse(a[0].value).r === good.r, JSON.stringify(a));
  r = await get(); check('...a reader hears that there is context, not what it says or from whom', r.j.asked === true && r.j.story === null && !/vigil|P1/.test(JSON.stringify(r.j)));
  await post({ ...good, text: 'Better words than before.' }); check('...sent again: takes the place of the first', asks().length === 1 && /Better words/.test(asks()[0].value));
  const bad = [{ ...good, kind: 'x' }, { ...good, who: 'nobody' }, { ...good, text: 'short' }, { ...good, text: 'x'.repeat(601) }, { ...good, text: 5 }, { ...good, t1: T - 5 }, { ...good, t1: T + 50000 }, { ...good, sys: [] }, { ...good, sys: ['a'] }, 'nonsense', 'null', 'x'.repeat(7000)], got = []; for (const b of bad) got.push((await post(b)).s);
  check('...nonsense is refused', got.every((x) => x === 400), got.join()); await post({ ...good, text: 'With a \u202ehidden\u0000 turn\u{E0041}\u2060\ufeff\u00ad\u2028.', r: '<b>' }); check('...hidden characters and a false link are left out', JSON.parse(asks()[0].value).text === 'With a hidden  turn .' && JSON.parse(asks()[0].value).r === '');
  sq.prepare('INSERT INTO collector_state VALUES(?,?,?)').run('story:' + T + ':1', JSON.stringify({ ...F, who: 'correspondent', text: ['One.', 'Two.'], at: Date.now() + 5 }), Date.now());
  r = await get(); check('the finished story: for everybody, and the asking is over', r.j.story.text.length === 2 && r.j.story.who === 'correspondent' && r.j.asked === false, JSON.stringify(r.j));
  r = await get({ ...F, t0: T - 200, t1: T + 4400 }); check('...also through a slightly longer window', !!r.j.story); const o = [await get({ ...F, sys: [30002537] }), await get({ ...F, t0: T + 5000, t1: T + 9000 }), await get({ ...F, t0: T - 9000, t1: T - 4000 })]; check('...not in another system or at another time', o.every((x) => x.j.story === null), JSON.stringify(o.map((x) => x.j)));
  sq.prepare('INSERT INTO collector_state VALUES(?,?,?)').run('story:' + (T + 1500) + ':1', JSON.stringify({ ...F, t0: T + 1500, who: 'friday', text: ['Another.'], at: Date.now() + 99999 }), Date.now()); r = await get(); check('...two that fit: the one that fits best, not the newest', r.j.story.who === 'correspondent'); r = await get({ ...F, t0: T + 1500 }); check('...and the other for its own fight', r.j.story.who === 'friday');
  for (let i = 0; i < 9; i++) await post({ ...good, t0: T - 200000 - i, t1: T - 199000 }); r = await post({ ...good, t0: T - 300000, t1: T - 299000 }); const again = await post(good); check('one pilot: ten waiting at most, and he may still correct one', r.s === 409 && again.s === 200 && asks().length === 10, r.s + ' ' + again.s + ' ' + asks().length); sq.prepare("DELETE FROM collector_state WHERE key>='story-ask:' AND key<'story-ask;' AND key<>?").run('story-ask:' + T + ':1');
  r = await go('?t0=1&t1=2&sys=3'); check('...a fight that makes no sense', r.s === 400); r = await go('', { method: 'DELETE' }); check('...no other way in', r.s === 405);
  for (let i = 0; i < 200; i++) sq.prepare('INSERT INTO collector_state VALUES(?,?,?)').run('story-ask:0000000001:' + (500 + i), '{}', 1); r = await post(good); const other = await post({ ...good, t0: T - 100000, t1: T - 99500 }); check('200 waiting: no new ones, but one that is there can be corrected', r.s === 200 && other.s === 409, r.s + ' ' + other.s);
  { W.corpCache.set(77, { at: Date.now(), v: { corp: CORP[1], alliance: 0 } }); const tok = 'Bearer ' + await login(77), x = await post({ ...good, t0: T - 100000, t1: T - 99500 }, tok), y = await post({ ...good, t0: T - 90000, t1: T - 89500 }, tok); check('...a pilot with nothing there may still send one, not two', x.s === 200 && y.s === 409, x.s + ' ' + y.s); sq.prepare("DELETE FROM collector_state WHERE key LIKE '%:77'").run(); }
  await W.prune(DB, minute); sq.prepare("INSERT INTO collector_state VALUES('story-ask:0000000002:900','{}',?)").run(Date.now() - 31 * 86400000); sq.prepare("INSERT INTO collector_state VALUES('story-ask:0000000002:901','{}',?)").run(Date.now() - 29 * 86400000); await W.prune(DB, minute); const kept = asks().map((x) => x.key); sq.prepare("DELETE FROM collector_state WHERE key LIKE '%:901'").run(); check('...31 days old goes, 29 stays', !kept.some((k) => /:900$/.test(k)) && kept.some((k) => /:901$/.test(k)));
  check('what pilots sent goes away; the story stays', asks().length === 1 && !!sq.prepare("SELECT 1 x FROM collector_state WHERE key='story:" + T + ":1'").get());
}
{ /* 0.17.22: a pile of old killmails, slow reading, and the night */
  const get = (k) => (sq.prepare('SELECT value v FROM collector_state WHERE key=?').get(k) || {}).v, set = (k, v) => sq.prepare('INSERT OR REPLACE INTO collector_state VALUES(?,?,?)').run(k, String(v), Date.now());
  const DAY = Date.UTC(2026, 11, 28, 20, 14), NIGHT = Date.UTC(2026, 11, 29, 1, 5), mk = (id, t, sys = 30002537, al = 55) => { const d = esiShape(km(id, sys, [5], al)); d.esi.killmail_time = new Date(t).toISOString(); return d; };
  const real = global.fetch, asked = []; let stop = Infinity, code = 429, after = null;
  global.fetch = async (u, q) => { const m = /ephemeral\/(\d+)\.json$/.exec(String(u)); if (!m) return real(u, q); asked.push(+m[1]); if (asked.length > stop) return new Response('', { status: code, headers: after ? { 'Retry-After': after } : {} }); return real(u, q); };
  const run = async (now, o = {}) => { asked.length = 0; return W.collect(DB, Math.floor(now / 60000), { DB }, { now, gap: 0, ...o }); };
  const B = 500000; feed.clear(); set('r2z2_backlog', '[]'); set('r2z2_sequence', B); set('track_alliance', 99); W.trackMemo.at = 0;
  for (let i = 1; i <= 850; i++) feed.set(B + i, mk(700000 + i, DAY - 40 * 86400000));
  feed.set(B + 333, mk(700333, DAY - 120000, 30002540, 99)); /* a new kill of ours in the middle of the pile */
  for (let i = 851; i <= 860; i++) feed.set(B + i, mk(700000 + i, DAY - 60000));
  let r = await run(DAY), n = 1; check('a pile of old killmails: seen after ten, stepped over in hundreds, and read on behind it', r.read >= 10 && r.sequence >= B + 610 && r.aside.length === 1 && r.aside[0].from === B + 11 && r.aside[0].to === B + 610, JSON.stringify(r));
  check('...never more than 30 reads in a run, all sorts together', r.asks <= 30 && asked.length <= 30, String(asked.length));
  while (r.sequence < B + 860 && n < 9) { r = await run(DAY + n * 60000); n++; } check('...and the live kills are there again within minutes', n <= 4 && sq.prepare('SELECT data d FROM kill_min WHERE minute=?').all(Math.floor(DAY / 60000) + n - 1).some((x) => /700860/.test(x.d)), n + ' runs');
  r = await run(Date.UTC(2026, 11, 28, 22, 0)); check('by day and in the evening nothing of the pile is read', r.back === 0 && r.asks === 1 && JSON.parse(get('r2z2_backlog')).length === 2, get('r2z2_backlog'));
  r = await run(Date.UTC(2026, 11, 29, 6, 0)); check('...and not from six in the morning on', r.back === 0 && r.asks === 1);
  feed.set(B + 861, mk(700861, NIGHT - 60000)); r = await run(NIGHT); check('at night the live kill comes first, then the pile, 30 reads together', r.read === 1 && r.back >= 20 && r.asks === 30 && asked[0] === B + 861 && asked[2] === B + 11, JSON.stringify(r));
  const row0 = () => sq.prepare('SELECT n, data d FROM kill_min WHERE minute=?').get(Math.floor((DAY - 120000) / 60000)); sq.prepare('INSERT OR REPLACE INTO kill_min VALUES(?,1,?)').run(Math.floor((DAY - 120000) / 60000), '[[1,2,3]]');
  for (n = 1; n < 60 && JSON.parse(get('r2z2_backlog')).length; n++) r = await run(NIGHT + n * 60000);
  check('...until all of it is read, once', JSON.parse(get('r2z2_backlog')).length === 0 && n <= 30, n + ' runs');
  check('...the kill of ours in the middle is kept, in the minute it happened, beside what was there', !!sq.prepare('SELECT 1 x FROM our_kill WHERE id=700333').get() && row0().n === 2 && JSON.parse(row0().d)[1][0] === 700333 && JSON.parse(row0().d)[0][2] === 3, JSON.stringify(row0()));
  check('...weeks-old ones do not fill the lists of the week', !sq.prepare("SELECT 1 x FROM kill_min WHERE minute<?").get(Math.floor(DAY / 60000) - 30 * 1440));
  /* a few old ones are no pile */
  set('r2z2_sequence', B + 2000); for (let i = 1; i <= 25; i++) feed.set(B + 2000 + i, mk(710000 + i, i <= 15 ? DAY - 9 * 86400000 : DAY - 60000)); r = await run(DAY); r = await run(DAY + 60000); check('a handful of old ones is simply read', r.sequence === B + 2025 && r.aside.length === 0, JSON.stringify(r));
  set('r2z2_sequence', B + 6000); for (let i = 1; i <= 140; i++) feed.set(B + 6000 + i, mk(730000 + i, i <= 10 || i === 110 ? DAY - 9 * 86400000 : DAY - 60000)); r = await run(DAY); check('ten old ones, and by chance one more a hundred further on: no new kill is stepped over', r.aside.length === 0 && r.sequence > B + 6020, JSON.stringify(r)); for (n = 1; n < 9; n++) r = await run(DAY + n * 60000); check('...all 140 are read', r.sequence === B + 6140 && r.aside.length === 0); set('r2z2_sequence', B + 2025);
  /* the note the owner's skip of 28 Dec left: one range, not a list */
  set('r2z2_backlog', JSON.stringify({ from: B + 2001, to: B + 2003, at: NIGHT - 3600000 })); r = await run(NIGHT); check('the range written down by hand on 28 Dec is read too', r.back === 3 && get('r2z2_backlog') === '[]', JSON.stringify(r));
  set('r2z2_backlog', JSON.stringify([{ from: 1, to: 9, at: NIGHT - 40 * 3600000 }])); r = await run(NIGHT); check('...one that zKillboard no longer has is let go', r.back === 0 && r.asks === 1 && get('r2z2_backlog') === '[]');
  set('r2z2_backlog', 'nonsense'); check('...and a spoilt note stops nothing', (await run(NIGHT)).slow === null);
  { const m = Math.floor((DAY - 120000) / 60000); sq.prepare('UPDATE kill_min SET data=? WHERE minute=?').run('[[1,2', m); set('r2z2_backlog', JSON.stringify([{ from: B + 333, to: B + 333, at: DAY }])); r = await run(NIGHT); check('a spoilt minute does not stop the night', JSON.parse(row0().d)[0][0] === 700333 && get('r2z2_backlog') === '[]', row0().d); }
  /* told to slow down */
  set('r2z2_backlog', '[]'); set('r2z2_sequence', B + 3000); for (let i = 1; i <= 20; i++) feed.set(B + 3000 + i, mk(720000 + i, DAY - 60000)); stop = 7; r = await run(DAY);
  check('told to slow down half-way: what was read is kept', r.slow && r.slow.slow === true && r.read === 7 && Number(get('r2z2_sequence')) === B + 3007 && asked.length === 8, JSON.stringify(r));
  code = 403; stop = 0; r = await run(DAY); check('...403 means the same', r.slow.slow === true && r.read === 0); code = 500; r = await run(DAY); check('...another fault is no reason to wait', !!r.slow && !r.slow.slow); code = 429;
  const t0 = performance.now(); stop = Infinity; set('r2z2_sequence', B + 3010); await run(DAY, { gap: undefined }); check('reads are apart: 11 of them take over 1.4 seconds', W.GAP_MS >= 100 && performance.now() - t0 > 1400, Math.round(performance.now() - t0) + ' ms');
  /* the timer */
  sq.prepare("DELETE FROM collector_state WHERE key IN ('r2z2_pause_until','r2z2_slow')").run(); const wait = () => Math.round((Number(get('r2z2_pause_until')) - Date.now()) / 60000), go = async () => { set('r2z2_pause_until', 0); asked.length = 0; await W.cron({ DB }, '* * * * *'); return wait(); };
  stop = 0; const w = [await go(), await go(), await go()]; check('the pause: 3 minutes, then 6, then 12', w.join() === '3,6,12' && /R2Z2 429/.test(get('last_error')), w.join());
  asked.length = 0; await W.cron({ DB }, '* * * * *'); check('...and in the pause nothing is asked', asked.length === 0);
  after = '3000'; check('...longer when they say so', (await go()) === 50); after = null; stop = Infinity; await go(); check('...all well again: the count starts anew', get('r2z2_slow') === '0'); check('never longer than 15 minutes', W.slowWait(9) === 900000);
  { set('r2z2_slow', 3); set('r2z2_sequence', B + 3000); stop = 5; const x = await go(); check('a run that read something starts with 3 minutes again', x === 3 && get('r2z2_slow') === '1', x + ' ' + get('r2z2_slow')); stop = Infinity; }
  { const m5 = Math.ceil(Date.now() / 300000) * 300000 + 1000, dn = Date.now; set('r2z2_pause_until', 0); set('intel_cache', 'old'); stop = 0; asked.length = 0; Date.now = () => m5; try { await W.cron({ DB }, '* * * * *'); } finally { Date.now = dn; } stop = Infinity; check('camps are worked out also when the feed had a fault', get('intel_cache') !== 'old' && /R2Z2 429/.test(get('last_error'))); }
  { /* one bad file at night */ const F0 = global.fetch; feed.clear(); for (let i = 0; i < 40; i++) feed.set(B + 8000 + i, mk(740000 + i, NIGHT - 7200000 - i * 60000)); set('r2z2_sequence', B + 9000); set('r2z2_backlog', JSON.stringify([{ from: B + 8000, to: B + 8039, at: NIGHT - 3600000 }])); sq.prepare('DELETE FROM kill_min').run();
    let bad = true; global.fetch = async (u, q) => (bad && String(u).endsWith('/' + (B + 8003) + '.json') ? new Response('', { status: 500 }) : F0(u, q)); for (n = 0; n < 6; n++) r = await run(NIGHT + n * 60000);
    check('a file that cannot be read does not hold up the others at night', JSON.stringify(r.aside.map((x) => [x.from, x.to])) === JSON.stringify([[B + 8003, B + 8003]]), JSON.stringify(r.aside)); bad = false; r = await run(NIGHT + 600000); global.fetch = F0;
    const ids = sq.prepare('SELECT data d FROM kill_min').all().flatMap((x) => JSON.parse(x.d).map((k) => k[0])).filter((i) => i >= 740000 && i < 740040); check('...and is read once it can be; every kill exactly once', r.aside.length === 0 && ids.length === 40 && new Set(ids).size === 40, ids.length + ' ' + new Set(ids).size); }
  { set('r2z2_sequence', B + 10000); for (let i = 1; i <= 5; i++) feed.set(B + 10000 + i, mk(750000 + i, DAY - 60000)); const broken = { prepare: DB.prepare, batch: async () => { throw new Error('D1 down'); } }; let err = null; try { await W.collect(broken, Math.floor(DAY / 60000), { DB: broken }, { now: DAY, gap: 0 }); } catch (e) { err = e; } const s0 = get('r2z2_sequence'); r = await run(DAY); check('the database refuses: nothing is written, and the next run reads the same kills', !!err && s0 === String(B + 10000) && r.read === 5); }
  { set('r2z2_sequence', B + 10000); r = await run(DAY, { gap: 30, runMs: 50 }); check('a run stops in time and goes on in the next', r.read > 0 && r.read < 5 && !r.slow && Number(get('r2z2_sequence')) === B + 10000 + r.read, String(r.read)); }
  { set('r2z2_sequence', B + 11000); const T2 = DAY - 2 * 86400000; feed.set(B + 11001, mk(760001, T2)); await run(DAY); const x = sq.prepare('SELECT data d FROM kill_min WHERE minute=?').get(Math.floor(T2 / 60000)); check('a two days old kill read by day stands in the minute it happened', !!x && JSON.parse(x.d).some((k) => k[0] === 760001)); }
  global.fetch = real;
}
{ /* 0.17.23: our corporation's kills are kept, and the old ones fetched */
  const C = 98335809, get = (k) => (sq.prepare('SELECT value v FROM collector_state WHERE key=?').get(k) || {}).v, S = () => JSON.parse(get('old-kills')), N0 = Date.UTC(2026, 11, 29, 2, 0), now = Math.floor(Date.now() / 1000), has = (id) => !!sq.prepare('SELECT 1 x FROM our_kill WHERE id=?').get(id);
  const f = (id, t, loss = 0, ally = 77) => ({ id, t, s: 30002537, isk: 5e6, h: 'h', v: loss ? [1, C, ally, 587, 1] : [9, 5, 6, 587, 1], a: loss ? [[9, 5, 6, 587, 1, 1]] : [[1, C, ally, 24690, 1, 1]], n: 1 }), put = (k, loss) => sq.prepare('INSERT OR REPLACE INTO our_kill VALUES(?,?,?,?,?,?)').run(k.id, k.t, k.s, k.isk, loss, JSON.stringify(k));
  sq.prepare('DELETE FROM our_kill').run(); put(f(1, now - 91 * 86400), 0); put({ ...f(2, now - 91 * 86400), a: [[2, 44, 99, 1, 1, 1]] }, 0); put(f(3, now - 4000 * 86400, 1), 1); put({ ...f(4, now - 89 * 86400), a: [[2, 44, 99, 1, 1, 1]] }, 0);
  await W.prune(DB, minute, C); check('after 90 days: the alliance\'s kill goes, our corporation\'s stay', has(1) && !has(2) && has(3) && has(4));
  sq.prepare("DELETE FROM collector_state WHERE key IN ('campaign','campaign-old')").run(); W.campaignForget(); const c = await W.campaign(env); check('...the counters of 7, 30 and 90 days leave the old ones out', c.rows.reduce((n, x) => n + x[4], 0) === 1 && c.from > now - 90 * 86400, JSON.stringify(c.rows));
  W.memo.clear(); W.win.all = []; W.win.ip.clear(); W.win.rows = []; const full = async (a, b) => { const r = await main.fetch(new Request('https://x/api/v1/ours/full?from=' + a + '&to=' + b, { headers: { Origin: 'https://northblackops.com' } }), env); return { s: r.status, j: await r.json() }; };
  let r = await full(now - 4000 * 86400 - 600, now - 4000 * 86400 + 600); check('a battle report of eleven years ago: our alliance of that time is "us"', r.s === 200 && r.j.kills.length === 1 && r.j.alliance === 77, JSON.stringify(r)); r = await full(now - 90000, now - 1); check('...still at most 12 hours', r.s === 400);
  const l = await main.fetch(new Request('https://x/api/v1/ours/kills?ships=587&from=' + (now - 120 * 86400) + '&to=' + now + '&who=corp', { headers: { Origin: 'https://northblackops.com', Authorization: ME } }), env).then((x) => x.json()); check('...and a campaign\'s list goes back further than 90 days', l.kills.some((k) => k[0] === 1), JSON.stringify(l).slice(0, 200));
  /* fetching */
  const pages = new Map(), asked = []; let mode = null; const E = { DB, ROOMS: { idFromName: (n) => n, get: (n) => ({ fetch: async (u) => { const q = new URL(u).searchParams, k = q.get('y') + '-' + q.get('m') + '-' + q.get('p'); asked.push(n + ' ' + q.get('corp') + ' ' + k); if (mode) return mode(); const L = pages.get(k) || []; return new Response([JSON.stringify({ ok: true, n: L.length, thin: 0 }), ...(L.length ? [JSON.stringify(L)] : [])].join('\n')); } }) } };
  sq.prepare("DELETE FROM collector_state WHERE key='old-kills'").run(); const T = Date.UTC(2016, 2, 4) / 1000; pages.set('2026-12-1', [f(1, now - 91 * 86400), f(11, T)]); pages.set('2026-12-2', [f(12, T, 1)]); pages.set('2014-8-1', [f(13, T)]);
  let s = await W.oldKills(DB, E, { now: N0 }); check('old kills: starts at this month, stores what is new', asked[0] === '__old 98335809 2026-12-1' && s.n === 1 && s.seen === 2 && has(11) && S().p === 2, JSON.stringify(S()));
  await W.oldKills(DB, E, { now: N0 }); const row = sq.prepare('SELECT * FROM our_kill WHERE id=12').get(); check('...as a loss, whole, like the live feed does', row.loss === 1 && row.t === T && row.sys === 30002537 && row.isk === 5e6 && row.data === JSON.stringify(f(12, T, 1)), JSON.stringify(row));
  await W.oldKills(DB, E, { now: N0 }); check('...an empty page: the month before', S().y === 2026 && S().m === 11 && S().p === 1 && S().by['2026-12'] === 3);
  const at = () => JSON.stringify([S().y, S().m, S().p]), was = at(), say = (o) => () => new Response(JSON.stringify(o)); mode = say({ why: 'http_403', wait: 0 }); await W.oldKills(DB, E, { now: N0 }); let a0 = asked.length; await W.oldKills(DB, E, { now: N0 + 59 * 60000 }); check('told off: an hour of rest, and nothing is skipped', asked.length === a0 && at() === was && S().why === 'http_403');
  mode = say({ why: 'cut_off' }); let t = N0 + 61 * 60000; for (let i = 0; i < 4; i++) { await W.oldKills(DB, E, { now: t }); t += 6 * 60000; } a0 = asked.length; await W.oldKills(DB, E, { now: t + 60 * 60000 }); check('five failures in a row: until the next night', asked.length === a0 && at() === was, String(S().bad));
  t += 13 * 3600000; for (const m of [say({ ok: true, n: 200, thin: 200 }), () => new Response('x', { status: 500 }), () => new Response('nonsense'), () => { throw new Error('down'); }]) { mode = m; await W.oldKills(DB, E, { now: t }); t += 13 * 3600000; } check('...numbers without kills, a fault, nonsense, no relay: the same page again later', at() === was && S().why === 'relay', S().why);
  mode = null; const bad = { prepare: DB.prepare, batch: async (x) => { if (x.length > 1) throw new Error('D1'); return DB.batch(x); } }; pages.set('2026-11-1', [f(14, T)]); await W.oldKills(bad, E, { now: t }); check('...the database refuses: nothing counted, the same page again', at() === was && S().why === 'database' && !has(14)); t += 13 * 3600000; await W.oldKills(DB, E, { now: t }); check('...and then it is stored', has(14) && S().bad === 0 && S().why === '');
  for (let i = 0; i < 200 && !S().done; i++) await W.oldKills(DB, E, { now: t }); check('...until August 2014, and then never again', S().done && has(13) && asked.at(-1) === '__old 98335809 2014-8-2' && S().y === 2014 && S().m === 7, asked.at(-1)); a0 = asked.length; await W.oldKills(DB, E, { now: t }); check('...(asks nothing when done)', asked.length === a0);
  sq.prepare("DELETE FROM collector_state WHERE key='old-kills'").run(); const fat = { prepare: DB.prepare, batch: async (x) => { await DB.batch(x); return x.map(() => ({ meta: { changes: 1, size_after: 400000000 } })); } }; await W.oldKills(fat, E, { now: N0 }); check('the database gets full: it stops by itself', S().done && S().why === 'database_full');
  /* the reviewer's points */
  { const fresh = () => { sq.prepare("DELETE FROM collector_state WHERE key='old-kills'").run(); asked.length = 0; mode = null; }, U = 'usage:' + new Date(N0).toISOString().slice(0, 10);
    fresh(); sq.prepare('INSERT OR REPLACE INTO collector_state VALUES(?,?,1)').run(U, JSON.stringify({ r: 1, w: 60001, runs: 1 })); await W.oldKills(DB, E, { now: N0 }); check('60,000 rows written today: no more old kills, so that the live feed can go on writing', asked.length === 0); sq.prepare('DELETE FROM collector_state WHERE key=?').run(U);
    await W.oldKills(DB, E, { now: N0 }); const mid = JSON.parse(get('old-kills')); sq.prepare("UPDATE collector_state SET value=? WHERE key='old-kills'").run(JSON.stringify({ ...mid, trying: 1 })); asked.length = 0; await W.oldKills(DB, E, { now: N0 }); check('a run that Cloudflare stopped half-way counts as a failure, and waits', asked.length === 0 && S().why === 'stopped' && S().bad === 1 && S().wait > N0 && S().p === mid.p);
    fresh(); mode = say({ why: 'unreadable' }); let q = N0; for (let i = 0; i < 6; i++) { await W.oldKills(DB, E, { now: q }); q += 13 * 3600000; } check('a page that cannot be read is tried on three nights', S().p === 1 && S().skipped.length === 0 && S().bad === 6); await W.oldKills(DB, E, { now: q }); check('...then it is noted and the next one read', JSON.stringify(S().skipped) === '["2026-12/1"]' && S().p === 2);
    fresh(); mode = say({ why: 'http_403' }); q = N0; for (let i = 0; i < 12; i++) { await W.oldKills(DB, E, { now: q }); q += 13 * 3600000; } check('...but never because the whole site says no', S().p === 1 && S().skipped.length === 0);
    fresh(); await W.oldKills(DB, E, { now: Date.UTC(2020, 4, 3) }); check('a month without a kill is noted', JSON.stringify(S().empty) === '["2020-05"]');
    await W.refreshIntel(DB, Math.floor(Date.now() / 60000)); check('the summary says how far it is', JSON.parse(get('summary_cache')).collector.old.month === '2020-04');
    sq.prepare("INSERT OR REPLACE INTO our_kill VALUES(77,?,1,1,1,?)").run(now - 4400 * 86400, JSON.stringify(f(77, now - 4400 * 86400, 1, 0))); W.memo.clear(); r = await full(now - 4400 * 86400 - 60, now - 4400 * 86400 + 60); check('an old fight from when we were in no alliance: "us" is the corporation', r.j.alliance === C);
    { const F0 = global.fetch; sq.prepare("INSERT OR REPLACE INTO collector_state VALUES('track_alliance','0',1)").run(); W.trackMemo.at = 0; feed.clear(); sq.prepare("INSERT OR REPLACE INTO collector_state VALUES('r2z2_sequence','950000',1)").run(); sq.prepare("INSERT OR REPLACE INTO collector_state VALUES('r2z2_backlog','[]',1)").run();
      const big = km(990001, 30002537, Array.from({ length: 600 }, (_, i) => 5000 + i), 55); big.killmail.attackers.push({ character_id: 1, corporation_id: C, damage_done: 0 }); feed.set(950001, esiShape(big)); feed.set(950002, esiShape(km(990002, 30002537, [5], 0))); await W.collect(DB, Math.floor(Date.now() / 60000), { DB }, { gap: 0 });
      const d = JSON.parse((sq.prepare('SELECT data v FROM our_kill WHERE id=990001').get() || { v: '{}' }).v); check('in no alliance, and one of ours last of 601 attackers: the kill is still ours', d.n === 601 && d.a.length === 500 && d.a[0][1] === C && !has(990002)); global.fetch = F0; } }
  /* the timer: only at night, after the live kills */
  { const F0 = global.fetch, D0 = Date.now, set = (k, v) => sq.prepare('INSERT OR REPLACE INTO collector_state VALUES(?,?,?)').run(k, String(v), 1); set('r2z2_backlog', '[]'); set('r2z2_sequence', 900000); set('r2z2_pause_until', 0); set('track_alliance', 99); feed.clear();
    const go = async (h, min = 2) => { sq.prepare("DELETE FROM collector_state WHERE key='old-kills'").run(); asked.length = 0; const b = D0(), t0 = Date.UTC(2026, 11, 29, h, min); Date.now = () => t0 + D0() - b; try { await W.cron(E, '* * * * *'); } finally { Date.now = D0; } return asked.filter((x) => x.startsWith('__old')).length; };
    const n = [await go(0), await go(1), await go(5), await go(6), await go(20)]; check('one page a minute, only from 01:00 to 06:00', n.join() === '0,1,1,0,0', n.join()); check('...never in the run that works out the camps', (await go(2, 5)) === 0 && (await go(2, 6)) === 1); for (let i = 1; i <= 40; i++) feed.set(900000 + i, esiShape(km(800000 + i, 30002537, [5], 55))); check('...and not while live kills are waiting', (await go(2)) === 0); global.fetch = F0; }
}
console.log('\n' + pass + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
