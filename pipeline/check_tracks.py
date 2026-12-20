"""Do the exported tracks respect the drawn walls? Walks every track in 5 cm steps. Usage: check_tracks.py [round.json]"""
import json
import sys

import numpy as np

import export_round
import ingest
import mapmesh

r = json.loads(open(sys.argv[1] if len(sys.argv) > 1 else ingest.ROOT / "public" / "data" / "round.json", encoding="utf-8").read())
sp = mapmesh.Space(mapmesh.load(r["map"])[0])
solid = np.load(ingest.ROOT / ".derived" / f"{r['map']}.solid.npy")
land = export_round.Ground(r["map"])
drawn = np.where(solid == 2, land.tops, land.h)
bad = tot = cross = fast = 0
tight = sunk = afloat = 0.0
for pid, T in r["tracks"].items():
    mine = 0
    for a, b in zip(T, T[1:]):
        if b[0] - a[0] <= export_round.JUMP + 0.005:
            continue  # teleporter or zipline
        L = float(np.hypot(b[1] - a[1], b[3] - a[3]))
        n = max(2, int(L / 0.05))
        u = np.linspace(0, 1, n)
        i, j = sp.grid(a[1] + (b[1] - a[1]) * u, a[3] + (b[3] - a[3]) * u)
        c = (i * mapmesh.FINE).astype(int).clip(0, solid.shape[0] - 1), (j * mapmesh.FINE).astype(int).clip(0, solid.shape[1] - 1)
        hit, y = solid[c] == 1, a[2] + (b[2] - a[2]) * u
        tight += (land.room[c] < 0.3).mean() * L
        sunk += (y < drawn[c] - 0.3).mean() * L
        afloat += (y > drawn[c] + 1.0).mean() * L
        bad += hit.mean() * L; tot += L; mine += bool(hit.any()); fast += L > 7.5 * max(b[0] - a[0], 1e-3) + 0.05
    cross += mine
    print(f"{r['players'][pid]['name']:8} segments through a wall: {mine}")
print(f"metres walked {tot:.0f}, inside walls {bad:.1f}; segments through walls {cross}; faster than 7.5 m/s {fast}")
print(f"body touching a wall {tight:.1f} m, feet inside a block {sunk:.1f} m, more than 1 m in the air {afloat:.1f} m")
near = []
for e in r["events"]:
    if e["kind"] == "kill" and "bpos" in e:
        T = np.array(r["tracks"][e["target"]]); near.append(np.hypot(*[np.interp(e["t"], T[:, 0], T[:, k]) - e["bpos"][k - 1] for k in (1, 3)]))
print("distance from track to recorded death spot, metres:", np.round(near, 2))
