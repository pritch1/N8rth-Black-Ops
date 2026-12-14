#!/usr/bin/env python3
"""M10: add the list of systems with an NPC station (Black Ops can dock) to data/universe.json as "npc" (system IDs).

  python3 -I tools/mknpc.py <csv_dir>     (needs staStations.csv from github.com/cjkilman/eve-sde-dump)
"""
import csv, json, os, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
uni_p = os.path.join(ROOT, "data", "universe.json")
uni = json.load(open(uni_p, encoding="utf-8"))
known = {s[0] for s in uni["systems"]}
ids = sorted({int(r["solarSystemID"]) for r in csv.DictReader(open(os.path.join(sys.argv[1], "staStations.csv"), encoding="utf-8"))} & known)
uni["npc"] = ids
json.dump(uni, open(uni_p, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("npc systems:", len(ids))
