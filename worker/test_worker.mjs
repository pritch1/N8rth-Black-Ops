/* Local test: worker against an in-memory SQLite that mimics D1, with mocked R2Z2 and ESI. Counts rows read/written roughly via changes. */
import { DatabaseSync } from 'node:sqlite';
import main from './index.js';
import * as api from './api.js'; import * as bombs from './bombs.js'; import * as caps from './capitals.js'; import * as bat from './battles.js'; import * as cronJs from './cron.js'; import * as feed0 from './feed.js'; import * as hourly from './hourly.js'; import * as intel0 from './intel.js'; import * as lock from './lock.js'; import * as store from './store.js';
import { whereCache } from '../server/eve.js';
const W = { ...api, ...bombs, ...caps, ...bat, ...cronJs, ...feed0, ...hourly, ...intel0, ...lock, ...store, default: main, corpCache: whereCache };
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
check('migration creates kill_min, our_kill and sets schema 4, old table untouched', sq.prepare("SELECT value FROM collector_state WHERE key='schema'").get().value === '4' && !!sq.prepare("SELECT name FROM sqlite_master WHERE name='our_kill'").get() && sq.prepare('SELECT COUNT(*) n FROM killmails').get().n === 1);
check('migration runs once', (await W.migrate(DB)) === false);
edge = 1000 + 5; /* pointer says 1005; collector starts 5 behind = 1000 */
const r = await W.collect(DB, minute);
check('collector reads packets up to the live edge (old and new "esi" packet shape) and stores ONE row for the minute', r.read === 12 && r.stored === 12 && sq.prepare('SELECT COUNT(*) n FROM kill_min').get().n === 1, JSON.stringify(r));
const row = JSON.parse(sq.prepare('SELECT data FROM kill_min').get().data)[0];
check('compact kill keeps id, system, attackers, sides, primary org', row[0] === 1 && row[2] === 30002537 && row[7].length === 4 && row[8].includes(99) && row[8].includes(77) && row[9] === 99, JSON.stringify(row));
check('compact kill (0.11) keeps victim corp/alliance, attacker ships and corps', row.length === 15 && Array.isArray(row[12]) && Array.isArray(row[13]), JSON.stringify(row.slice(10, 14)));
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
  const n = Math.floor(Date.now() / 1000), full = (k) => '/api/v1/ours/full?from=' + (n - 7200 - k * 60) + '&to=' + (n - 3600 - k * 60), locked = ['summary', 'intelligence', 'esi', 'history', 'ours?days=3', 'kills', 'holes'];
  const st = async (auth) => { const o = []; for (const p of locked) o.push((await go('/api/v1/' + p, auth)).s); return o.join(); };
  check('no login: every feed but the shared reports answers 401', await st() === '401,401,401,401,401,401,401');
  check('a pilot of another corporation: 403 not_corp', await st(await login(2)) === '403,403,403,403,403,403,403' && (await go('/api/v1/summary', await login(2))).j.error === 'not_corp');
  check('a corporation pilot reads them all', await st(await login(1)) === '200,200,200,200,200,200,200');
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
{ /* 0.17.23: our corporation's kills are kept */
  const C = 98335809, get = (k) => (sq.prepare('SELECT value v FROM collector_state WHERE key=?').get(k) || {}).v, now = Math.floor(Date.now() / 1000), has = (id) => !!sq.prepare('SELECT 1 x FROM our_kill WHERE id=?').get(id);
  const f = (id, t, loss = 0, ally = 77) => ({ id, t, s: 30002537, isk: 5e6, h: 'h', v: loss ? [1, C, ally, 587, 1] : [9, 5, 6, 587, 1], a: loss ? [[9, 5, 6, 587, 1, 1]] : [[1, C, ally, 24690, 1, 1]], n: 1 }), put = (k, loss) => sq.prepare('INSERT OR REPLACE INTO our_kill VALUES(?,?,?,?,?,?)').run(k.id, k.t, k.s, k.isk, loss, JSON.stringify(k));
  sq.prepare('DELETE FROM our_kill').run(); put(f(1, now - 91 * 86400), 0); put({ ...f(2, now - 91 * 86400), a: [[2, 44, 99, 1, 1, 1]] }, 0); put(f(3, now - 4000 * 86400, 1), 1); put({ ...f(4, now - 89 * 86400), a: [[2, 44, 99, 1, 1, 1]] }, 0);
  await W.prune(DB, minute, C); check('after 90 days: the alliance\'s kill goes, our corporation\'s stay', has(1) && !has(2) && has(3) && has(4));
  sq.prepare("DELETE FROM collector_state WHERE key IN ('campaign','campaign-old')").run(); W.campaignForget(); const c = await W.campaign(env); check('...the counters of 7, 30 and 90 days leave the old ones out', c.rows.reduce((n, x) => n + x[4], 0) === 1 && c.from > now - 90 * 86400, JSON.stringify(c.rows));
  W.memo.clear(); W.win.all = []; W.win.ip.clear(); W.win.rows = []; const full = async (a, b) => { const r = await main.fetch(new Request('https://x/api/v1/ours/full?from=' + a + '&to=' + b, { headers: { Origin: 'https://northblackops.com' } }), env); return { s: r.status, j: await r.json() }; };
  let r = await full(now - 4000 * 86400 - 600, now - 4000 * 86400 + 600); check('a battle report of eleven years ago: our alliance of that time is "us"', r.s === 200 && r.j.kills.length === 1 && r.j.alliance === 77, JSON.stringify(r)); r = await full(now - 90000, now - 1); check('...still at most 12 hours', r.s === 400);
  const l = await main.fetch(new Request('https://x/api/v1/ours/kills?ships=587&from=' + (now - 120 * 86400) + '&to=' + now + '&who=corp', { headers: { Origin: 'https://northblackops.com', Authorization: ME } }), env).then((x) => x.json()); check('...and a campaign\'s list goes back further than 90 days', l.kills.some((k) => k[0] === 1), JSON.stringify(l).slice(0, 200));
  {
    sq.prepare("INSERT OR REPLACE INTO our_kill VALUES(77,?,1,1,1,?)").run(now - 4400 * 86400, JSON.stringify(f(77, now - 4400 * 86400, 1, 0))); W.memo.clear(); r = await full(now - 4400 * 86400 - 60, now - 4400 * 86400 + 60); check('an old fight from when we were in no alliance: "us" is the corporation', r.j.alliance === C);
    { const F0 = global.fetch; sq.prepare("INSERT OR REPLACE INTO collector_state VALUES('track_alliance','0',1)").run(); W.trackMemo.at = 0; feed.clear(); sq.prepare("INSERT OR REPLACE INTO collector_state VALUES('r2z2_sequence','950000',1)").run(); sq.prepare("INSERT OR REPLACE INTO collector_state VALUES('r2z2_backlog','[]',1)").run();
      const big = km(990001, 30002537, Array.from({ length: 600 }, (_, i) => 5000 + i), 55); big.killmail.attackers.push({ character_id: 1, corporation_id: C, damage_done: 0 }); feed.set(950001, esiShape(big)); feed.set(950002, esiShape(km(990002, 30002537, [5], 0))); await W.collect(DB, Math.floor(Date.now() / 60000), { DB }, { gap: 0 });
      const d = JSON.parse((sq.prepare('SELECT data v FROM our_kill WHERE id=990001').get() || { v: '{}' }).v); check('in no alliance, and one of ours last of 601 attackers: the kill is still ours', d.n === 601 && d.a.length === 500 && d.a[0][1] === C && !has(990002)); global.fetch = F0; } }
}
{ /* 0.17.24: open Thera and Turnur holes */
  const H = await import('./holes.js'), T = Date.now(), get = () => JSON.parse(sq.prepare("SELECT value v FROM collector_state WHERE key='holes'").get().v), F0 = global.fetch, dn = Date.now;
  const raw = (o = {}) => ({ id: '1', signature_type: 'wormhole', wh_type: 'V898', max_ship_size: 'xlarge', expires_at: new Date(T + 3 * 3600000).toISOString(), out_system_id: 31000005, out_signature: 'JGG-365', in_system_id: 30005224, in_signature: 'GVB-240', created_by_name: 'A Scout', ...o });
  const l = H.readHoles([raw(), raw({ out_system_id: 30002086, wh_type: null, in_signature: '<b>x</b>', max_ship_size: 'huge' }), raw({ expires_at: new Date(T - 1000).toISOString() }), raw({ expires_at: 'soon' }), raw({ in_system_id: null }), raw({ in_system_id: 32000001 }), raw({ out_system_id: 30000142 }), raw({ signature_type: 'combat' }), null, 'x'], T);
  check('holes: kept as numbers and codes; closed, half-known, foreign and spoilt ones are left out', JSON.stringify(l) === JSON.stringify([[31000005, 'V898', 'JGG-365', 30005224, 'GVB-240', T + 3 * 3600000 - T % 1, 'x'], [30002086, '', 'JGG-365', 30005224, '', T + 3 * 3600000, '']]), JSON.stringify(l));
  let asked = 0, mode = 'ok', agent = ''; global.fetch = async (u, o) => { if (!String(u).startsWith('https://api.eve-scout.com/')) return F0(u, o); asked++; agent = o.headers['User-Agent']; if (mode === 'down') throw new Error('no answer'); if (mode === '500') return new Response('', { status: 500 }); if (mode === 'html') return new Response('<html>'); return new Response(JSON.stringify([raw()])); };
  const at = async (ms) => { Date.now = () => T + ms; try { return await H.holes(env); } finally { Date.now = dn; } };
  sq.prepare("DELETE FROM collector_state WHERE key='holes'").run(); mode = 'down'; let v = await at(0); check('never read and out of reach: an empty list that says so', v.at === 0 && v.holes.length === 0 && asked === 1); await at(30000); check('...and not asked again within a minute', asked === 1);
  mode = 'ok'; v = await at(61000); check('a minute later it is read, once, by our name', v.at === T + 61000 && v.holes.length === 1 && asked === 2 && /NORTH-BLACK-OPS/.test(agent)); await at(200000); await at(360000); check('five minutes long nobody asks EVE-Scout again', asked === 2);
  for (const m of ['500', 'html', 'down']) { mode = m; sq.prepare("UPDATE collector_state SET value=json_remove(value,'$.tried') WHERE key='holes'").run(); v = await at(400000); check('EVE-Scout answers ' + m + ': the last list stays, with its own time', v.at === T + 61000 && v.holes.length === 1 && get().tried === T + 400000); }
  v = await at(3 * 3600000 + 5000); check('a hole whose time is up is not told any more, also from an old list', v.holes.length === 0 && get().holes.length === 1);
  check('no names of scouts are kept', !/Scout/.test(JSON.stringify(get()))); global.fetch = F0;
}
{ /* 0.17.25: pilots who kill with capitals; every kill of the last hour; EVE's numbers by the hour */
  const fs = await import('node:fs'), S = JSON.parse(fs.readFileSync(new URL('../data/ships.json', import.meta.url))), KIND = new Set(['Carrier', 'Dreadnought', 'Lancer Dreadnought', 'Force Auxiliary', 'Supercarrier', 'Titan']);
  const want = S.ships.filter((s) => KIND.has(S.groups[s[3]])).map((s) => s[0]).sort((a, b) => a - b);
  check('the capital ships are those of data/ships.json', JSON.stringify([...W.CAPS].sort((a, b) => a - b)) === JSON.stringify(want), want.filter((x) => !W.CAPS.has(x)).join() + ' / ' + [...W.CAPS].filter((x) => !want.includes(x)).join());
  const T0 = Math.floor(Date.now() / 1000) - 600, doc = (id, att, o = {}) => ({ zkb: { totalValue: 312.44e6 }, esi: { killmail_id: id, killmail_time: new Date((o.t || T0) * 1000).toISOString(), solar_system_id: 30004046, victim: { character_id: o.vc ?? 500, ship_type_id: o.ship || 22430 }, attackers: att } });
  const A = (c, ship, corp = 5, ally = 55) => ({ ...(c ? { character_id: c, corporation_id: corp, alliance_id: ally } : {}), ship_type_id: ship }), own = { corp: 98335809, ally: 99 };
  check('a pilot alone in a dreadnought', JSON.stringify(W.capRows(doc(1, [A(7, 19722)]), own)) === JSON.stringify([[1, T0, 30004046, 7, 19722, 22430, 312.4, 1, 5, 55]]), JSON.stringify(W.capRows(doc(1, [A(7, 19722)]), own)));
  check('...of a gang only those in capitals, with the size of the gang', JSON.stringify(W.capRows(doc(2, [A(7, 19722), A(8, 587), A(9, 23911), A(0, 19722)]), own).map((r) => [r[3], r[4], r[7]])) === '[[7,19722,3],[9,23911,3]]');
  check('...not from 16 pilots on, not our own, not a structure or a pod', !W.capRows(doc(3, Array.from({ length: 16 }, (_, i) => A(10 + i, 19722))), own).length && W.capRows(doc(3, Array.from({ length: 15 }, (_, i) => A(10 + i, 19722))), own).length === 15 && !W.capRows(doc(4, [A(7, 19722, 98335809)]), own).length && !W.capRows(doc(4, [A(7, 19722, 5, 99)]), own).length && !W.capRows(doc(5, [A(7, 19722)], { vc: 0 }), own).length && !W.capRows(doc(6, [A(7, 19722)], { ship: 670 }), own).length);
  check("EVE's own dreadnought: no pilot (0), once", JSON.stringify(W.capRows(doc(7, [A(0, 87244), A(0, 87244), A(0, 24690)]), own)) === JSON.stringify([[7, T0, 30004046, 0, 87244, 22430, 312.4, 0, 0, 0]]));
  sq.exec('DELETE FROM cap_day'); const put = (rows) => { const s = W.capStmt(DB, rows, Date.now()); return s ? s.run() : null; }, r1 = (id, t) => [id, t, 30004046, 7, 19722, 22430, 312.4, 1, 5, 55];
  await put([r1(1, T0), r1(2, T0 - 86400 * 3)]); await put([r1(3, T0)]); await put([r1(4, T0 - 86400 * 95)]);
  check('kept by the day it happened, one row of text a day; over 90 days old: not kept', sq.prepare('SELECT COUNT(*) n FROM cap_day').get().n === 2 && JSON.stringify(sq.prepare('SELECT n, data FROM cap_day ORDER BY day DESC').all().map((x) => [x.n, JSON.parse(x.data).map((y) => y[0])])) === '[[2,[1,3]],[1,[2]]]', JSON.stringify(sq.prepare('SELECT * FROM cap_day').all()));
  { const at = Number(sq.prepare("SELECT value FROM collector_state WHERE key='r2z2_sequence'").get().value); let k = at; while (feed.has(k + 1)) k++; feed.set(k + 1, doc(8001, [A(7, 19722)])); feed.set(k + 2, doc(8002, [A(7, 587)]));
    const r = await W.collect(DB, minute + 900, { DB }); check('the live feed writes them as it reads', r.read >= 2 && /8001/.test(sq.prepare('SELECT data FROM cap_day ORDER BY day DESC').get().data) && !/8002/.test(sq.prepare('SELECT data FROM cap_day ORDER BY day DESC').get().data), JSON.stringify(r)); }
  let L = { admins: [], fcs: [], hunters: [], approved: [], locators: [], owners: [] }, down = false, asks = 0; const E = { DB, ROOMS: { idFromName: (n) => n, get: (n) => ({ fetch: async (q) => { asks++; if (down) throw new Error('down'); if (n !== 'n8rth' || new URL(q.url).pathname !== '/role-snap') throw new Error('wrong door ' + n); return new Response(JSON.stringify(L)); } }) } };
  const go = async (p, id = 1, e = E) => { const r = await W.route(new Request('https://w.example' + p, { headers: { Origin: 'https://northblackops.com', ...(id ? { Authorization: 'Bearer ' + await login(id) } : {}) } }), e), t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (_) { /* told by the check */ } return { s: r.status, j, h: r.headers }; };
  for (const [i, corp] of [[1, 98335809], [2, 555]]) W.corpCache.set(i, { at: Date.now(), v: { corp, alliance: 0 } }); W.memo.clear(); const again = () => { W.roleMemo.at = 0; };
  let x = await go('/api/v1/capitals'); check('capital pilots: a plain pilot of ours is refused', x.s === 403 && x.j.error === 'not_allowed', JSON.stringify(x)); const seen = [];
  for (const k of ['hunters', 'fcs', 'admins', 'owners']) { L = { ...L, hunters: [], fcs: [], admins: [], owners: [], [k]: [1] }; again(); seen.push((await go('/api/v1/capitals')).s); } check('...a Hunter, an FC, an Admin and the owner are let in', seen.join() === '200,200,200,200', seen.join());
  L = { ...L, owners: [], locators: [1], approved: [1] }; again(); check('...a Locator or an approved pilot is not', (await go('/api/v1/capitals')).s === 403);
  L = { ...L, hunters: [1, 2] }; again(); check('...nor a Hunter who flies for others, nor somebody without a login', (await go('/api/v1/capitals', 2)).s === 403 && (await go('/api/v1/capitals', 0)).s === 401);
  x = await go('/api/v1/capitals?days=5'); check('the list: every row of these days, private to the reader', x.s === 200 && x.j.days === 5 && x.j.rows.length >= 4 && x.j.rows.every((r) => r.length === 10) && /private/.test(x.h.get('Cache-Control')), JSON.stringify(x.j).slice(0, 200)); check('...days are checked', (await go('/api/v1/capitals?days=31')).s === 400 && (await go('/api/v1/capitals?days=x')).s === 400);
  { const n = asks; await go('/api/v1/capitals'); await go('/api/v1/summary'); check('the roles are asked at most every 20 seconds, and not at all for what every pilot of ours may see', asks === n); }
  down = true; W.roleMemo.at = Date.now() - 200000; const a2 = (await go('/api/v1/capitals')).s; W.roleMemo.at = Date.now() - 400000; const a3 = (await go('/api/v1/capitals')).s, a4 = (await go('/api/v1/capitals', 1, { DB })).s; check('the room does not answer: the last roles count for five minutes, then nobody has one; the same without the private link', a2 === 200 && a3 === 403 && a4 === 403, [a2, a3, a4].join());
  sq.exec('DELETE FROM kill_min'); const nm = Math.floor(Date.now() / 60000), km1 = (id, m) => sq.prepare('INSERT INTO kill_min VALUES(?,?,?)').run(m, 1, JSON.stringify([[id, m * 60, 30004046, 1, 587, 1, 1, [2], [], 0, 0, 0, [587], []]])); km1(1, nm); km1(2, nm - 30); km1(3, nm - 90); sq.prepare('INSERT INTO kill_min VALUES(?,?,?)').run(nm - 5, 0, '[]'); W.memo.clear();
  x = await go('/api/v1/recent'); check('every kill of the last 70 minutes', x.s === 200 && x.j.kills.map((k) => k[0]).sort().join() === '1,2', JSON.stringify(x.j)); check('...for our corporation only', (await go('/api/v1/recent', 2)).s === 403);
  sq.exec("DELETE FROM collector_state WHERE key>='esi_full:' AND key<'esi_full;'"); const H = (h, k, j) => sq.prepare('INSERT INTO collector_state VALUES(?,?,?)').run('esi_full:' + new Date(h).toISOString().slice(0, 13), JSON.stringify({ sampledAt: h, kills: k, jumps: j }), 1), h0 = Date.now();
  check('no hours yet: empty, no fault', JSON.stringify((await go('/api/v1/hours')).j) === '{"now":null,"was":null}'); W.memo.clear();
  H(h0, [[30000001, 3, 0, 0], [30004046, 235, 2, 1]], [[30004046, 153], [30000001, 9]]); H(h0 - 3600000, [[30004046, 120, 0, 0]], [[30000001, 4]]); H(h0 - 7200000, [[130004046, 7, 7, 7]], [[30004046, 60]]);
  x = await go('/api/v1/hours'); check("EVE's numbers of this hour and the last", x.j.now.sampledAt === h0 && x.j.was.sampledAt === h0 - 3600000 && x.j.was.kills[0][1] === 120);
  x = await go('/api/v1/hours?sys=30004046'); check('...48 hours of one system, oldest first; what EVE does not list is 0', JSON.stringify(x.j.hours) === JSON.stringify([[h0 - 7200000, 60, 0, 0], [h0 - 3600000, 0, 120, 0], [h0, 153, 235, 3]]), JSON.stringify(x.j)); check('...a number that is no system is refused', (await go('/api/v1/hours?sys=5')).s === 400 && (await go("/api/v1/hours?sys=30004046'")).s === 400);
  sq.prepare("UPDATE collector_state SET value='3' WHERE key='schema'").run(); sq.exec('DROP TABLE cap_day'); const sq0 = sq.prepare("SELECT value FROM collector_state WHERE key='r2z2_sequence'").get().value, ok0 = sq.prepare('SELECT COUNT(*) n FROM our_kill').get().n; await W.migrate(DB);
  check('upgrading from schema 3 adds cap_day and nothing else', !!sq.prepare("SELECT name FROM sqlite_master WHERE name='cap_day'").get() && sq.prepare("SELECT value FROM collector_state WHERE key='r2z2_sequence'").get().value === sq0 && sq.prepare('SELECT COUNT(*) n FROM our_kill').get().n === ok0);
}
{ /* 0.17.26: battles for the map */
  const T = Math.floor(Date.now() / 60000) * 60 - 7200, K = (i, t, o = {}) => [i, t, o.s || 30004046, o.vc ?? 9000 + i, o.ship || 22430, o.isk || 100, 5, o.p || [i * 3, i * 3 + 1, 1], [], o.by || 77, 5, o.lost || 88, o.ships || [587], []];
  const many = (n, o = {}, at = T) => Array.from({ length: n }, (_, i) => K(i + 1, at + i * 60, typeof o === 'function' ? o(i) : o)), run = (k, clock = T + 7200) => W.battleStep({ open: [], done: [] }, k, clock);
  let st = run(many(14)); check('fourteen ships and over 25 pilots: a battle', st.done.length === 1 && st.open.length === 0 && JSON.stringify(st.done[0].slice(0, 9)) === JSON.stringify([30004046, T, T + 780, 14, 14, 1400, 43, 0, 0]), JSON.stringify(st.done));
  check('...who was on the kills, who lost', JSON.stringify(st.done[0][11]) === '[[77,14,0],[88,0,14]]'); check('a few cheap ships are not', !run(many(8)).done.length); check('...a few dear ones are', run(many(8, { isk: 900 })).done.length === 1); check('...pods are not ships, and NPC kills do not count', !run(many(14, { ship: 670 })).done.length && !run(many(14, { p: [] })).done.length);
  check('ten quiet minutes end it: two small fights are no battle', !run([...many(8), ...many(8, {}, T + 480 + 700)]).done.length); check('...nor are two systems joined', !run(many(14, (i) => ({ s: i % 2 ? 30004046 : 30004047 }))).done.length);
  st = run(many(14, (i) => (i === 3 ? { ship: 19722, isk: 6000 } : i === 4 ? { ships: [23911] } : {}))); check('capitals lost, capitals there, the dearest loss', JSON.stringify(st.done[0].slice(7, 11)) === '[1,1,19722,6000]', JSON.stringify(st.done[0]));
  st = W.battleStep({ open: [], done: [] }, many(13), T + 800); check('still going on: listed, and marked so', st.done.length === 0 && W.battleList(st).length === 1 && W.battleList(st)[0][12] === 1); st = W.battleStep(st, [K(99, T + 1200)], T + 1300); check('...grows with the next kills, and ends', W.battleList(st)[0][3] === 14 && W.battleStep(st, [], T + 2200).done[0][12] === 0);
  check('a battle is listed for two days', W.battleStep({ open: [], done: [st.done[0]] }, [], T + 100000).done.length === 1 && !W.battleStep({ open: [], done: [st.done[0]] }, [], T + 200000).done.length);
  const nm = Math.floor(Date.now() / 60000); sq.exec("DELETE FROM kill_min; DELETE FROM collector_state WHERE key LIKE 'battles%'"); const putK = (m, k) => sq.prepare('INSERT INTO kill_min VALUES(?,?,?)').run(m, 1, JSON.stringify(k)); for (const x of many(14, {}, (nm - 1200) * 60)) putK(Math.floor(x[1] / 60) + 2, [x]); putK(nm - 100, 5);
  for (let i = 0; i < 5; i++) await W.refreshBattles(DB, nm); let b = JSON.parse(sq.prepare("SELECT value FROM collector_state WHERE key='battles'").get().value); check('the first time it reads the last 24 hours, four at a time', b.list.length === 1 && b.list[0][3] === 14 && b.at < nm * 60000, JSON.stringify(b)); await W.refreshBattles(DB, nm); await W.refreshBattles(DB, nm); b = JSON.parse(sq.prepare("SELECT value FROM collector_state WHERE key='battles'").get().value); check('...then it is up to date, and no kill is counted twice; a broken minute stops nothing', b.at === nm * 60000 && b.list[0][3] === 14);
  W.memo.clear(); W.corpCache.set(1, { at: Date.now(), v: { corp: 98335809, alliance: 0 } }); W.corpCache.set(2, { at: Date.now(), v: { corp: 555, alliance: 0 } }); const askB = async (id) => W.route(new Request('https://w.example/api/v1/battles', { headers: { Origin: 'https://northblackops.com', Authorization: 'Bearer ' + await login(id) } }), { DB });
  { const H = 'a'.repeat(40), c = W.compact({ zkb: { hash: H, totalValue: 5 }, esi: { killmail_id: 1, killmail_time: new Date().toISOString(), solar_system_id: 30004046, victim: {}, attackers: [] } }); check('the hash of a killmail is kept; a wrong one is not', c[14] === H && W.compact({ zkb: { hash: "x'" }, esi: { killmail_id: 1, killmail_time: new Date().toISOString(), solar_system_id: 1, victim: {}, attackers: [] } })[14] === '');
    const at = (nm - 60) * 60, k = (i, s, h, t = at) => { const x = K(i, t, { s, isk: 2.5 }); x[14] = h; return x; }; putK(nm - 58, [k(501, 30004046, H), k(502, 30004047, H), k(503, 30004046, ''), k(504, 30004046, H, at - 9000)]); putK(nm - 20, [k(505, 30004046, H)]);
    const g = async (q) => { const r = await W.route(new Request('https://w.example/api/v1/battle?' + q), { DB }); return { s: r.status, j: await r.json() }; }; let x = await g('sys=30004046&from=' + (at - 60) + '&to=' + (at + 60)); check('/battle: the kills of one fight with their hashes, also one that came in late; open like a report', x.s === 200 && JSON.stringify(x.j.kills) === JSON.stringify([[501, H, 2500000], [505, H, 2500000]]) && x.j.without === 1, JSON.stringify(x));
    check('...at most 6 hours, 10 systems, 7 days', (await g('sys=30004046&from=' + (at - 30000) + '&to=' + at)).s === 400 && (await g('sys=5&from=' + (at - 60) + '&to=' + at)).s === 400 && (await g('sys=' + Array.from({ length: 11 }, (_, i) => 30004000 + i).join('.') + '&from=' + (at - 60) + '&to=' + at)).s === 400 && (await g('sys=30004046&from=1&to=100')).s === 400); }
  const r1 = await askB(1), r2 = await askB(2); check('/battles: for our corporation only, without anybody\'s name', r1.status === 200 && (await r1.text()) === JSON.stringify(b) && r2.status === 403);
}
{ /* 0.17.28: smartbombs on gates. The first kill is a real one (Crielere, 2 Jan 2027), shape as EVE and zKillboard sent it */
  const T = Math.floor(Date.now() / 1000), doc = (id, att, o = {}) => ({ zkb: { totalValue: 12.34e6, locationID: o.loc ?? 50004176 }, esi: { killmail_id: id, killmail_time: new Date((o.t || T - 600) * 1000).toISOString(), solar_system_id: 30002691, victim: { ...(o.vc === 0 ? {} : { character_id: 2124551287 }), position: { x: 1831471223110.0652, y: -3381225916632.041, z: -396848453785.54114 }, ship_type_id: 670 }, attackers: att } });
  const A = (c, w, corp = 98736699, ally = 99013675) => ({ character_id: c, corporation_id: corp, alliance_id: ally, ship_type_id: 24690, weapon_type_id: w }), own = { corp: 98335809, ally: 99 };
  check('a smartbomb: who, in what, where he died and which gate is nearest', JSON.stringify(W.bombRow(doc(140904778, [A(2123841763, 3989), A(8, 2897)]), own)) === JSON.stringify([140904778, T - 600, 30002691, 50004176, 1831471223110, -3381225916632, -396848453786, 2124551287, 670, 12.3, 2, [[2123841763, 24690, 98736699, 99013675]]]), JSON.stringify(W.bombRow(doc(140904778, [A(2123841763, 3989), A(8, 2897)]), own)));
  check('...not a gun, not our own corporation or alliance, not a structure; nothing known of the place is no fault', !W.bombRow(doc(1, [A(7, 2897)]), own) && !W.bombRow(doc(1, [A(7, 3989, 98335809)]), own) && !W.bombRow(doc(1, [A(7, 3989, 5, 99)]), own) && !W.bombRow(doc(1, [A(7, 3989)], { vc: 0 }), own) && W.bombRow({ esi: { ...doc(1, [A(7, 3989)]).esi, victim: { character_id: 5 } } }, own)[3] === 0);
  sq.exec("DELETE FROM collector_state WHERE key='bombs'"); const r = (id, t) => W.bombRow(doc(id, [A(7, 3989)], { t }), own), put = async (l) => { const x = await W.bombStmt(DB, l, Date.now()); if (x) await x.run(); return !!x; }, kept = () => JSON.parse(sq.prepare("SELECT value FROM collector_state WHERE key='bombs'").get().value).map((x) => x[0]);
  await put([r(1, T - 900), r(2, T - 600)]); await put([r(2, T - 600), r(3, T - 300)]); check('kept newest first, each once', kept().join() === '3,2,1'); check('...over two days old: nothing to write', !(await put([r(4, T - 200000)])) && !(await put([])));
  sq.prepare("UPDATE collector_state SET value=? WHERE key='bombs'").run(JSON.stringify([[9, T - 180000], [8, T - 500]])); await put([r(5, T - 100)]); check('...and what is older than two days goes', kept().join() === '5,8'); sq.prepare("UPDATE collector_state SET value='x' WHERE key='bombs'").run(); await put([r(6, T - 100)]); check('...a broken row starts again', kept().join() === '6');
  { const at = Number(sq.prepare("SELECT value FROM collector_state WHERE key='r2z2_sequence'").get().value); let k = at; while (feed.has(k + 1)) k++; feed.set(k + 1, doc(8101, [A(7, 3989)])); feed.set(k + 2, doc(8102, [A(7, 2897)])); await W.collect(DB, minute + 905, { DB }); check('the live feed writes them as it reads', kept().includes(8101) && !kept().includes(8102), kept().join()); }
  W.memo.clear(); const ask = async (id) => W.route(new Request('https://w.example/api/v1/bombs', { headers: { Origin: 'https://northblackops.com', ...(id ? { Authorization: 'Bearer ' + await login(id) } : {}) } }), { DB }), a = await ask(1), b = await ask(2), c = await ask(0), j = await a.json();
  check('/bombs: for our corporation only', a.status === 200 && j.rows.length === 2 && j.at > 0 && /private/.test(a.headers.get('Cache-Control')) && b.status === 403 && c.status === 401);
}
console.log('\n' + pass + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
