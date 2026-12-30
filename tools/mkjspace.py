#!/usr/bin/env python3
"""Build data/jspace.json: every wormhole system, what each hole type takes, and the weight of ships.

  python3 -I tools/mkjspace.py --fetch <dir>   download the files, then build
  python3 -I tools/mkjspace.py <dir>           build from files already there

Sources
  EVE's static data (github.com/cjkilman/eve-sde-dump): systems, regions, positions; of each hole type how long it stays open, how much mass it takes in all and in one jump.
  Wanderer (github.com/wanderer-industries/wanderer, MIT, see data/NOTICE-jspace.txt): effect and statics of each system, where each hole type leads, what each effect does.
    NOT its mass and time: they differ from EVE's for 26 types (30 Dec 2026).
  Pathfinder (github.com/exodus4d/pathfinder, MIT): a second list of statics. Players gathered both; where they differ the page says so.
"""
import csv, json, os, re, sys, urllib.request
from collections import defaultdict

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SDE = "https://raw.githubusercontent.com/cjkilman/eve-sde-dump/main/"
WAN = "https://raw.githubusercontent.com/wanderer-industries/wanderer/6546bf270f4825aeae8777609c2ec3ceafe61efb/priv/repo/data/"
PAF = "https://raw.githubusercontent.com/exodus4d/pathfinder/62dc991760e3d0bfde078affde20a3fcc6ed2360/export/csv/"
FILES = [SDE + n for n in ("mapSolarSystems.csv", "mapRegions.csv", "invTypes.csv", "dgmTypeAttributes.csv")] + [WAN + n for n in ("wormholeSystems.json", "wormholes.json", "effects.json")] + [PAF + "system_static.csv"]
LY = 9.4607304725808e15
CENTRE = (795.0, -1000.0)  # J-space lies far south-east of New Eden; the page's numbers are light years from here
KINDS = [("Frigates and destroyers", "Frigate|Destroyer|Tactical Destroyer|Stealth Bomber|Interdictor|Command Destroyer|Logistics Frigate|Assault Frigate|Interceptor|Covert Ops|Electronic Attack Ship|Expedition Frigate"),
         ("Battlecruisers", "Combat Battlecruiser|Attack Battlecruiser|Command Ship"),
         ("Cruisers, recons, T3s", "Cruiser|Force Recon Ship|Combat Recon Ship|Strategic Cruiser|Heavy Assault Cruiser|Logistics|Heavy Interdiction Cruiser"),
         ("Haulers and barges", "Hauler|Blockade Runner|Deep Space Transport|Mining Barge|Exhumer"), ("Battleships", "Battleship"), ("Orca", "Industrial Command Ship"), ("Black Ops", "Black Ops"), ("Marauders", "Marauder"),
         ("Rorqual", "Capital Industrial Ship"), ("Freighters", "Freighter"), ("Jump freighters", "Jump Freighter"), ("Carriers", "Carrier"), ("Dreadnoughts", "Dreadnought|Lancer Dreadnought"),
         ("Force auxiliaries", "Force Auxiliary"), ("Supercarriers", "Supercarrier"), ("Titans", "Titan")]


def build(d):
    csv.field_size_limit(10 ** 9)
    rows = lambda n, **k: csv.DictReader(open(os.path.join(d, n), encoding="utf-8"), **k)
    js = lambda n: json.load(open(os.path.join(d, n), encoding="utf-8"))
    region = {r["regionID"]: r["regionName"] for r in rows("mapRegions.csv")}
    code = {r["typeID"]: r["typeName"][9:] for r in rows("invTypes.csv") if re.fullmatch(r"Wormhole [A-Z]\d{3}", r["typeName"] or "")}
    attr = defaultdict(dict)
    for r in rows("dgmTypeAttributes.csv"):
        if r["typeID"] in code and r["attributeID"] in ("1382", "1383", "1384", "1385"):
            attr[code[r["typeID"]]][r["attributeID"]] = float(r["valueFloat"] or r["valueInt"])
    leads = {h["name"]: h["dest"] for h in js("wormholes.json")}
    types = sorted(n for n, a in attr.items() if n != "K162" and leads.get(n) and "1385" in a)
    num = lambda x: int(x) if x == int(x) else x
    holes = [[n, leads[n][0], num(attr[n]["1385"] / 1e6), num(attr[n]["1383"] / 1e6), num(attr[n]["1382"] / 60), num(attr[n].get("1384", 0) / 1e6)] for n in types]
    second = defaultdict(list)
    for r in rows("system_static.csv", delimiter=";"):
        second[int(r["systemId"])].append(code.get(r["typeId"], "?"))
    wan = {s["solarSystemID"]: s for s in js("wormholeSystems.json")}
    effects = {e["name"]: [[m["name"], int(m["positive"]), [v if v.endswith("%") else v + "%" for v in m["power"]]] for m in e["modifiers"]] for e in js("effects.json")}
    names, regs, sets, out = sorted({s["effectName"] for s in wan.values() if s["effectName"]}), sorted({region[r["regionID"]] for r in rows("mapSolarSystems.csv") if 31000000 <= int(r["solarSystemID"]) < 32000000}), [], []
    for r in rows("mapSolarSystems.csv"):
        i = int(r["solarSystemID"])
        if not 31000000 <= i < 32000000:
            continue
        w = wan[i]; st = [types.index(t) for t in w["statics"]]
        if st not in sets:
            sets.append(st)
        n = r["solarSystemName"]
        row = [i - 31000000, n[1:] if re.fullmatch(r"J\d{6}", n) else n, regs.index(region[r["regionID"]]), names.index(w["effectName"]) if w["effectName"] else -1, sets.index(st), round(float(r["x"]) / LY - CENTRE[0], 2), round(float(r["z"]) / LY - CENTRE[1], 2)]
        out.append(row + ([1] if sorted(w["statics"]) != sorted(second[i]) else []))
    ships = json.load(open(os.path.join(ROOT, "data", "ships.json"), encoding="utf-8")); g = ships["groups"]
    # an Industrial Command Ship is an Orca or the much smaller Porpoise: the heaviest one counts everywhere
    kinds = [[k, round(max(s[2] for s in ships["ships"] if g[s[3]] in v.split("|")) / 1e6, 1)] for k, v in KINDS]
    kinds.sort(key=lambda k: k[1])
    res = {"regions": regs, "effects": names, "fx": {n: effects[n] for n in names}, "holes": holes, "statics": sets, "ships": kinds, "systems": out}
    assert len(out) == 2604 and len(regs) == 33, (len(out), len(regs))
    body = ",\n".join('"%s":%s' % (k, json.dumps(v, ensure_ascii=False, separators=(",", ":"))) for k, v in res.items())
    open(os.path.join(ROOT, "data", "jspace.json"), "w", encoding="utf-8").write("{" + body + "}\n")
    print("data/jspace.json: %d systems, %d hole types, %d sets of statics, %d systems where the lists differ, %.0f KB" % (len(out), len(holes), len(sets), sum(len(x) > 7 for x in out), len(body) / 1024))


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--fetch"]
    if "--fetch" in sys.argv:
        os.makedirs(args[0], exist_ok=True)
        for u in FILES:
            urllib.request.urlretrieve(u, os.path.join(args[0], u.rsplit("/", 1)[1])); print("fetched", u.rsplit("/", 1)[1])
    build(args[0])
