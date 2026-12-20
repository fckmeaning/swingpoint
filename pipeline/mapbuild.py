"""True-scale map from where professionals actually stood.

Floor plan: cells crossed by real players over every game on the map, in game centimetres.
Heights: only ability casts carry z, so floors between casts are interpolated. Walls are inferred
from ground nobody ever stepped on. Storeys above each other collapse into one.
Usage: python mapbuild.py lotus [more maps]
"""
import json
import pickle
import sys

import numpy as np
from scipy import ndimage as nd

import ingest

CELL = 25.0  # cm
OUT = ingest.ROOT / "public" / "data"
EYE = 0.0


def collect(name):
    walks, casts, games, rounds, bounds = [], [], set(), 0, None
    for path in sorted(ingest.OUT.glob(f"*.v{ingest.VERSION}.pkl")):
        for r in pickle.loads(path.read_bytes()):
            if r["map"] != name:
                continue
            games.add(r["game"])
            rounds += 1
            bounds = r["bounds"] or bounds
            per = {}
            for t, p, x, y in r["snaps"]:
                per.setdefault(p, []).append((t, x, y))
            for v in per.values():
                walks.append(np.array(v, dtype=float))
            casts += [e["cast"] for e in r["events"] if e["kind"] == "ability" and e.get("quality") == "ok"]
    return walks, np.array(casts, dtype=float), len(games), rounds, bounds


def build(name):
    walks, casts, games, rounds, b = collect(name)
    x0, y0, x1, y1 = b["min"]["x"], b["min"]["y"], b["max"]["x"], b["max"]["y"]
    nx, ny = int(np.ceil((x1 - x0) / CELL)), int(np.ceil((y1 - y0) / CELL))
    hits = np.zeros((nx, ny))

    def put(x, y, w):
        i, j = ((x - x0) / CELL).astype(int), ((y - y0) / CELL).astype(int)
        ok = (i >= 0) & (j >= 0) & (i < nx) & (j < ny)
        np.add.at(hits, (i[ok], j[ok]), w)

    speed = []
    for v in walks:
        put(v[:, 1], v[:, 2], 1.0)
        dt, dx, dy = np.diff(v[:, 0]), np.diff(v[:, 1]), np.diff(v[:, 2])
        d = np.hypot(dx, dy)
        good = (dt > 0.05) & (dt < 0.6)
        speed.append((d[good] / dt[good]))
        near = (dt < 0.6) & (d > CELL) & (d < 350)  # short steps are walked in a straight line
        for f in (0.25, 0.5, 0.75):
            put(v[:-1, 1][near] + dx[near] * f, v[:-1, 2][near] + dy[near] * f, 0.5)
    speed = np.concatenate(speed)

    # Keep ground that several visits support, close pinholes, drop islands.
    dense = nd.gaussian_filter(hits, 0.8)
    floor = dense > max(0.12, 0.004 * np.median(dense[hits > 0]))
    floor = nd.binary_closing(floor, iterations=2)
    floor = ~nd.binary_opening(~floor, iterations=1) | floor
    holes, n = nd.label(~floor)
    size = nd.sum(~floor, holes, range(1, n + 1))
    floor |= np.isin(holes, [i + 1 for i, s in enumerate(size) if s < 12])  # under 0.75 m2: noise, not a wall
    parts, n = nd.label(floor)
    size = nd.sum(floor, parts, range(1, n + 1))
    floor = np.isin(parts, [i + 1 for i, s in enumerate(size) if s > 400])

    # Heights: low percentile per metre cell resists jumps; then a smooth fill inside the floor only.
    ci, cj = ((casts[:, 0] - x0) / CELL).astype(int), ((casts[:, 1] - y0) / CELL).astype(int)
    ok = (ci >= 0) & (cj >= 0) & (ci < nx) & (cj < ny)
    cells = {}
    for i, j, z in zip(ci[ok] // 4, cj[ok] // 4, casts[ok, 2]):
        cells.setdefault((i, j), []).append(z)
    known = np.full((nx, ny), np.nan)
    for (i, j), zs in cells.items():
        if len(zs) >= 3:
            known[i * 4 + 1:i * 4 + 3, j * 4 + 1:j * 4 + 3] = np.percentile(zs, 30)
    known[~floor] = np.nan
    mask = ~np.isnan(known)
    idx = nd.distance_transform_edt(~mask, return_distances=False, return_indices=True)
    h = known[tuple(idx)]
    fixed = np.where(mask, known, 0)
    for _ in range(900):
        s = nd.uniform_filter(np.where(floor, h, 0), 3) / np.maximum(nd.uniform_filter(floor.astype(float), 3), 1e-6)
        h = np.where(floor, np.where(mask, 0.5 * fixed + 0.5 * s, s), h)

    # How far the fill can be trusted: hide a tenth of the metre cells and predict them.
    base = float(np.percentile(h[floor], 5))
    walked = np.percentile(dense[floor], 98)
    OUT.mkdir(parents=True, exist_ok=True)
    heat = np.clip(dense / walked, 0, 1)
    grid = np.where(floor, np.clip((h - base + 400) / 4, 1, 65535), 0).astype("<u2")  # 4 cm steps, 0 = no floor
    (OUT / f"{name}.grid.bin").write_bytes(grid.tobytes() + (heat * 255).astype("u1").tobytes())
    meta = {"map": name, "cell": CELL, "nx": nx, "ny": ny, "x0": x0, "y0": y0, "base": base - 400, "step": 4,
            "games": games, "rounds": rounds, "samples": int(sum(len(v) for v in walks)), "casts": int(len(casts)),
            "floor_m2": float(floor.sum() * (CELL / 100) ** 2), "known_height_share": float(mask[floor].sum() * 4 / floor.sum()),
            "speed_p50": float(np.percentile(speed[speed > 100], 50)), "speed_p95": float(np.percentile(speed, 95))}
    (OUT / f"{name}.map.json").write_text(json.dumps(meta, indent=1))
    print(json.dumps(meta))
    preview(name, floor, h, heat)


def preview(name, floor, h, heat):
    from PIL import Image
    lo, hi = np.percentile(h[floor], [2, 98])
    v = np.clip((h - lo) / max(hi - lo, 1), 0, 1)
    img = np.zeros((*floor.shape, 3), "u1")
    img[floor] = np.stack([60 + 190 * v, 90 + 120 * heat, 200 - 150 * v], -1)[floor].astype("u1")
    edge = floor & ~nd.binary_erosion(floor)
    img[edge] = 255
    Image.fromarray(img[::-1]).resize((floor.shape[1] * 2, floor.shape[0] * 2), 0).save(ingest.ROOT / ".derived" / f"map_{name}.png")


if __name__ == "__main__":
    for m in sys.argv[1:]:
        build(m)
