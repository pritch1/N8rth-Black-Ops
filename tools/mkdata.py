#!/usr/bin/env python3
"""Build data/universe.json for NORTH-BLACK-OPS from the SDE CSV dump.

Usage:
  python3 -I tools/mkdata.py --fetch  <csv_dir>   download CSVs, then build
  python3 -I tools/mkdata.py          <csv_dir>   build from CSVs already there

Source: github.com/cjkilman/eve-sde-dump (raw.githubusercontent.com).
M1 uses only mapSolarSystems, mapSolarSystemJumps, mapRegions.
Later milestones extend this script (ships, stations).
"""
import csv, json, math, os, statistics, sys, urllib.request

BASE = "https://raw.githubusercontent.com/cjkilman/eve-sde-dump/master/"
FILES = ["mapSolarSystems", "mapSolarSystemJumps", "mapRegions"]
LY = 9.4607304725808e15          # metres per light year
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "universe.json")


def fetch(d):
    os.makedirs(d, exist_ok=True)
    for f in FILES:
        urllib.request.urlretrieve(BASE + f + ".csv", os.path.join(d, f + ".csv"))
        print("fetched", f)


def build(d):
    rd = lambda f: list(csv.DictReader(open(os.path.join(d, f + ".csv"), encoding="utf-8")))
    sys_rows = [r for r in rd("mapSolarSystems") if 30000000 <= int(r["solarSystemID"]) < 31000000]
    regions = {int(r["regionID"]): r["regionName"] for r in rd("mapRegions")}
    jumps = rd("mapSolarSystemJumps")

    sys_rows.sort(key=lambda r: int(r["solarSystemID"]))
    index = {int(r["solarSystemID"]): i for i, r in enumerate(sys_rows)}
    reg_ids = sorted({int(r["regionID"]) for r in sys_rows}, key=lambda i: regions[i])
    reg_idx = {rid: i for i, rid in enumerate(reg_ids)}

    # every k-space system must have a usable 2D position (not both axes zero)
    for r in sys_rows:
        assert float(r["x2D"] or 0) != 0 or float(r["y2D"] or 0) != 0, r["solarSystemName"]

    # gates: unique undirected pairs between k-space systems
    pairs = set()
    for j in jumps:
        a, b = int(j["fromSolarSystemID"]), int(j["toSolarSystemID"])
        if a in index and b in index:
            pairs.add((min(index[a], index[b]), max(index[a], index[b])))
    gates = sorted(pairs)

    # true-space coordinates in ly; x east, z north (screen y = z, drawn flipped)
    X = [float(r["x"]) / LY for r in sys_rows]
    Y = [float(r["y"]) / LY for r in sys_rows]
    Z = [float(r["z"]) / LY for r in sys_rows]
    U0 = [float(r["x2D"]) / LY for r in sys_rows]
    V0 = [float(r["y2D"]) / LY for r in sys_rows]

    # scale the 2D schematic so its median gate length equals the true-space median
    med3 = statistics.median(math.dist((X[a], Y[a], Z[a]), (X[b], Y[b], Z[b])) for a, b in gates)  # true 3D, as in the brief (factor ~1.39)
    med2 = statistics.median(math.dist((U0[a], V0[a]), (U0[b], V0[b])) for a, b in gates)
    k = med3 / med2

    # security: keep 6 decimals (source precision); rounding must never move a value across a display boundary
    tenth = lambda s: math.floor(s * 10 + 0.5)
    raw_secs = [float(r["security"]) for r in sys_rows]
    secs = [round(s, 6) for s in raw_secs]
    for a, b in zip(raw_secs, secs):
        assert tenth(a) == tenth(b), ("security rounding changes display value", a, b)

    systems = []
    for i, r in enumerate(sys_rows):
        systems.append([
            int(r["solarSystemID"]), r["solarSystemName"], reg_idx[int(r["regionID"])], secs[i],
            round(X[i], 6), round(Y[i], 6), round(Z[i], 6), round(U0[i] * k, 3), round(V0[i] * k, 3),
        ])

    out = {
        "v": 1,
        "fields": ["id", "name", "regionIdx", "security", "x", "y", "z", "u", "v"],
        "scale2d": round(k, 4),
        "regions": [regions[i] for i in reg_ids],
        "systems": systems,
        "gates": [list(p) for p in gates],
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print("systems", len(systems), "gates", len(gates), "regions", len(reg_ids))
    print("median gate ly (3D) %.3f  (2D raw) %.3f  scale factor %.4f" % (med3, med2, k))
    print("bytes", os.path.getsize(OUT))


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not args:
        sys.exit(__doc__)
    if "--fetch" in sys.argv:
        fetch(args[0])
    build(args[0])
