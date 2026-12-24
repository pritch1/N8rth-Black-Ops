#!/usr/bin/env python3
"""Make data/hulls.json: who built every hull and for whom, from EVE's own type data (Pyfa keeps a copy of it as JSON).

  python3 -I tools/mkhulls.py <folder with types.0.json ...>   from github.com/pyfa-org/Pyfa, staticdata/fsd_built/

For each ship in data/ships.json: [type id, faction id, designer corporation id, meta group (1 Tech I, 2 Tech II, 4 Faction, 14 Tech III, else as EVE has it)].
Run it again when data/ships.json gets new ships."""
import glob, json, os, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
types = {}
for f in glob.glob(os.path.join(sys.argv[1], "types.*.json")):
    types.update(json.load(open(f, encoding="utf-8")))
out, miss = [], []
for s in json.load(open(os.path.join(ROOT, "data", "ships.json"), encoding="utf-8"))["ships"]:
    t = types.get(str(s[0]))
    if not t:
        miss.append(s[1])
        continue
    out.append([s[0], t.get("factionID") or 0, (t.get("designerIDs") or [0])[0], t.get("metaGroupID") or 1])
cut = sorted(int(f[1:-5]) for f in os.listdir(os.path.join(ROOT, "art")) if re.fullmatch(r"s\d+\.webp", f))  # the ships there is a cut-out picture of
json.dump({"hulls": out, "cut": cut}, open(os.path.join(ROOT, "data", "hulls.json"), "w", encoding="utf-8"), separators=(",", ":"))
print(len(out), "hulls; not in EVE's data:", ", ".join(miss) or "none")
