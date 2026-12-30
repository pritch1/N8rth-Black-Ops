#!/usr/bin/env python3
"""Prints a script for the Cloudflare connector (its tool `execute`) that fills what the ROAM view reads, out of kills we already have.

  python3 -I tools/fill_roam.py            into the test database: capital pilots, and the last hours of kills and EVE's numbers (they stand still there: no timer)
  python3 -I tools/fill_roam.py --live     into the live database: capital pilots of before 0.17.25 only. Needs the owner's yes, like every change there

Reads the live database, writes only to the one chosen. Public killmails. Of a gang the store does not say who flew what, so only sure cases are taken: a pilot alone,
everybody in the same kind of capital, or a loss of our alliance (kept with every attacker). Can be run again: what is there for a kill and pilot stays single.
"""
import json, os, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
src = open(os.path.join(ROOT, "worker", "capitals.js"), encoding="utf-8").read()
ids = lambda name: [int(x) for x in re.findall(r"\d+", re.search(name + r" = new Set\(\[(.*?)\]\)", src, re.S).group(1))]
P = {"live": "ff342295-adb7-4dd3-af32-e501e676874d", "test": "f176130f-d21f-4358-854c-ad256da2a6ac", "to": "live" if "--live" in sys.argv else "test", "caps": ids("export const CAPS"), "npc": ids("NPC_CAPS"), "gang": 15, "corp": 98335809}
print(r"""async () => {
  const P = %s, q = async (db, sql, params = []) => (await cloudflare.request({ method: "POST", path: `/accounts/${accountId}/d1/database/${P[db]}/query`, body: { sql, params } })).result[0].results;
  const CAP = new Set(P.caps), NPC = new Set(P.npc), now = Math.floor(Date.now() / 1000), M = Math.floor(now / 60), rows = new Map(), ally = +(await q("live", "SELECT value FROM collector_state WHERE key='track_alliance'"))[0].value;
  const add = (r) => { if (!(r[8] === P.corp || (ally && r[9] === ally))) rows.set(r[0] + ":" + r[3], r); };
  for (let d = 0; d < 28; d++) for (const x of await q("live", "SELECT data FROM kill_min WHERE minute>=? AND minute<?", [M - (d + 1) * 360, M - d * 360 + (d ? 0 : 5)])) for (const k of JSON.parse(x.data)) {
    if (!k[3] || !k[4] || k[4] === 670 || k[4] === 33328) continue; const ships = k[12] || [], pil = k[7] || [], caps = ships.filter((s) => CAP.has(s)), npc = ships.find((s) => NPC.has(s)), isk = Math.round(k[5] * 10) / 10;
    if (npc) add([k[0], k[1], k[2], 0, npc, k[4], isk, pil.length, 0, 0]);
    if (caps.length === 1 && ships.length === 1 && pil.length && pil.length === k[6] && pil.length <= P.gang) { const corp = k[13].length === 1 ? k[13][0] : 0, al = k[9] && k[9] !== corp && k[13].length === 1 ? k[9] : 0; for (const c of pil) add([k[0], k[1], k[2], c, caps[0], k[4], isk, pil.length, corp, al]); }
  }
  for (let d = 0; d < 9; d++) for (const x of await q("live", "SELECT data FROM our_kill WHERE loss=1 AND t>=? AND t<? AND json_extract(data,'$.n')<=60", [now - (d + 1) * 864000, now - d * 864000])) {
    const k = JSON.parse(x.data), v = k.v[3], pil = k.a.filter((a) => a[0]), isk = Math.round(k.isk / 1e5) / 10; if (!k.v[0] || !v || v === 670 || v === 33328) continue;
    const npc = k.a.find((a) => !a[0] && NPC.has(a[3])); if (npc) add([k.id, k.t, k.s, 0, npc[3], v, isk, pil.length, 0, 0]);
    if (pil.length <= P.gang) for (const a of pil) if (CAP.has(a[3])) add([k.id, k.t, k.s, a[0], a[3], v, isk, pil.length, a[1], a[2]]);
  }
  await q(P.to, "CREATE TABLE IF NOT EXISTS cap_day (day INTEGER PRIMARY KEY, n INTEGER NOT NULL, data TEXT NOT NULL)");
  for (const x of await q(P.to, "SELECT data FROM cap_day")) for (const r of JSON.parse(x.data)) rows.set(r[0] + ":" + r[3], r);
  const days = new Map(); for (const r of rows.values()) { const d = Math.floor(r[1] / 86400); days.set(d, [...(days.get(d) || []), r]); }
  for (const [d, l] of days) { l.sort((a, b) => a[1] - b[1]); await q(P.to, "INSERT INTO cap_day(day,n,data) VALUES(?,?,?) ON CONFLICT(day) DO UPDATE SET n=excluded.n,data=excluded.data WHERE cap_day.n<=excluded.n", [d, l.length, JSON.stringify(l)]); }
  const out = { to: P.to, days: days.size, rows: rows.size, pilots: new Set([...rows.values()].map((r) => r[3])).size };
  if (P.to === "test") { /* the test copy has no timer: a picture of this moment */
    await q("test", "UPDATE collector_state SET value='4' WHERE key='schema' AND value='3'");
    const fresh = await q("live", "SELECT minute,n,data FROM kill_min WHERE minute>?", [M - 360]); for (let i = 0; i < fresh.length; i += 20) { const l = fresh.slice(i, i + 20); await q("test", "INSERT OR REPLACE INTO kill_min(minute,n,data) VALUES " + l.map(() => "(?,?,?)").join(), l.flatMap((x) => [x.minute, x.n, x.data])); } out.minutes = fresh.length; out.newest = Math.max(...fresh.map((x) => x.minute)) - M;
    const keys = (await q("live", "SELECT key FROM collector_state WHERE key>='esi_full:' AND key<'esi_full;' ORDER BY key DESC LIMIT 48")).map((x) => x.key), had = new Set((await q("test", "SELECT key FROM collector_state WHERE key>='esi_full:' AND key<'esi_full;'")).map((x) => x.key)); out.hours = 0;
    for (const k of keys.filter((x) => !had.has(x))) { const v = (await q("live", "SELECT value FROM collector_state WHERE key=?", [k]))[0].value; for (let i = 0; i < v.length; i += 60000) await q("test", i ? "UPDATE collector_state SET value=value||?2 WHERE key=?1" : "INSERT INTO collector_state(key,value,updated_at) VALUES(?1,?2,0)", [k, v.slice(i, i + 60000)]); out.hours++; }
  }
  return out;
}""" % json.dumps(P))
