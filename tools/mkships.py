#!/usr/bin/env python3
"""Build data/ships.json (ship list for the Fleet tab) from the SDE CSV dump.

  python3 -I tools/mkships.py <csv_dir>     (needs invTypes.csv, invGroups.csv, dgmTypeAttributes.csv in <csv_dir>)

Each ship: [typeID, name, mass kg, groupIdx, bits]. bits (brief Part 10): 1 Titan portal ok (attr 3319 is not 0),
2 Black Ops bridge ok (3320 = 1), 4 Black Ops conduit ok (3322 = 1), 8 carrier conduit ok (5682 is not 0).
Strategic Cruisers get bits 2 and 4 as well: with the Covert Reconfiguration subsystem they can take a Black Ops bridge or conduit (the hull's own
attributes do not say so, EVE University does).
"""
import csv, json, os, sys

d = sys.argv[1]
rd = lambda f: csv.DictReader(open(os.path.join(d, f + ".csv"), encoding="utf-8"))
groups = {r["groupID"]: r for r in rd("invGroups")}
ships = {r["typeID"]: r for r in rd("invTypes") if groups.get(r["groupID"], {}).get("categoryID") == "6" and r["published"] == "1"}
attr = {}
for r in rd("dgmTypeAttributes"):
    if r["typeID"] in ships and r["attributeID"] in ("3319", "3320", "3322", "5682"):
        attr.setdefault(r["typeID"], {})[r["attributeID"]] = float(r["valueFloat"] or r["valueInt"])
gnames = sorted({groups[r["groupID"]]["groupName"] for r in ships.values()})
rows = []
for tid, r in sorted(ships.items(), key=lambda kv: int(kv[0])):
    a = attr.get(tid, {})
    bits = (1 if a.get("3319", 1) != 0 else 0) | (2 if a.get("3320", 0) == 1 else 0) | (4 if a.get("3322", 0) == 1 else 0) | (8 if a.get("5682", 1) != 0 else 0)
    if groups[r["groupID"]]["groupName"] == "Strategic Cruiser":
        bits |= 6
    rows.append([int(tid), r["typeName"], float(r["mass"]), gnames.index(groups[r["groupID"]]["groupName"]), bits])
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "ships.json")
json.dump({"groups": gnames, "ships": rows}, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(len(rows), "ships ->", os.path.relpath(out))
