"""Meshes and baked light for a map built by mapbuild.py. Metres; X = east (game +y), Y = up, Z = south (game -x).

Writes <map>.mesh.bin + <map>.mesh.json (positions, normals, indices, baked light per vertex) and
<map>.light.png (red = sun visibility, green = sky visibility, blue = how often pros were there).
"""
import json
import sys

import mapbox_earcut as earcut
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from shapely.geometry import MultiPoint, MultiPolygon, Polygon
from shapely.ops import unary_union
from skimage.measure import find_contours

import os
import ingest

OUT = ingest.ROOT / "public" / "data"
WALL, LOW, THICK = 3.0, 1.25, 0.8  # metres; wall heights are a drawing choice, the plan is measured
CUT, CUT_LOW = 1.15, 0.85  # what the viewer draws: walls cut off below shoulder height, like an architect's model, so nobody is hidden
SUN = np.array([-0.52, 0.62, 0.59])  # towards the sun: X, Y, Z
SUN = SUN / np.linalg.norm(SUN)
FINE = 2  # light texels per grid cell and axis


def load(name):
    m = json.loads((OUT / f"{name}.map.json").read_text())
    raw = (OUT / f"{name}.grid.bin").read_bytes()
    n = m["nx"] * m["ny"]
    g = np.frombuffer(raw, "<u2", n).reshape(m["nx"], m["ny"])
    heat = np.frombuffer(raw, "u1", n, n * 2).reshape(m["nx"], m["ny"]) / 255
    # Two metres of margin, so the outer wall lies inside the grid and everything that asks about walls can see it.
    pad = int(round(200 / m["cell"]))
    g, heat = np.pad(g, pad), np.pad(heat, pad)
    m = {**m, "x0": m["x0"] - pad * m["cell"], "y0": m["y0"] - pad * m["cell"], "nx": m["nx"] + 2 * pad, "ny": m["ny"] + 2 * pad}
    floor = g > 0
    h = (m["base"] + g * m["step"]) / 100.0
    idx = nd.distance_transform_edt(~floor, return_distances=False, return_indices=True)
    h = h[tuple(idx)]
    # Narrow things people stand on (crates, ledges) are lifted out of the ground as separate blocks;
    # broad changes of level (ramps, stairs, plateaus) stay in the ground.
    k = int(round(5.0 / (m["cell"] / 100)))
    disc = np.hypot(*np.mgrid[-k:k + 1, -k:k + 1]) <= k
    ground = nd.grey_dilation(nd.grey_erosion(nd.median_filter(h, 5), footprint=disc), footprint=disc)
    raised = floor & (h - ground > 0.55)
    raised = nd.binary_opening(raised, iterations=1)
    lab, n = nd.label(raised)
    tops = np.zeros_like(h)
    for i, box in enumerate(nd.find_objects(lab), 1):
        me = lab[box] == i
        if me.sum() < 14 or me.sum() > 900:  # under 0.9 m2 is noise, over 56 m2 is terrain
            raised[box] &= ~me
            continue
        tops[box][me] = np.percentile(h[box][me], 75)
    raised, soft, flat = walked_up(name, m, floor, h, ground, raised, tops)
    h = np.where(flat, ground, h)
    base = np.where(raised | (h - ground > 0.3) & nd.binary_dilation(raised, iterations=3), ground, h)
    spread = nd.gaussian_filter(base, 2.5)
    k = np.clip(nd.gaussian_filter(nd.binary_dilation(soft, iterations=4).astype(float), 3) * 1.4, 0, 1)
    spread = spread * (1 - k) + nd.gaussian_filter(base, 5) * k  # a slope people can walk, not a cliff
    return m, floor, spread, heat, raised, tops


def walked_up(name, m, floor, h, ground, raised, tops):
    """A block is a box only if nobody strolls onto it. Where players keep walking up over an edge too high to jump,
    it is a rise in the ground (soft); if most of them stay low there, it is not in the way at all (flat). Cached."""
    f = ingest.ROOT / ".derived" / f"{name}.rise.npy"
    if os.getenv("SWING_REBUILD") or not f.exists():
        import mapbuild
        lab, n = nd.label(raised)
        ups = np.zeros(n + 1)
        for v in mapbuild.collect(name)[0]:
            t, x, y = v.T
            d = np.hypot(np.diff(x), np.diff(y))
            ok = (np.diff(t) < 0.7) & (d > 40) & (d < 460)
            L = lab[((x - m["x0"]) / m["cell"]).astype(int).clip(0, m["nx"] - 1), ((y - m["y0"]) / m["cell"]).astype(int).clip(0, m["ny"] - 1)]
            ups += np.bincount(L[1:][ok & (L[:-1] == 0) & (L[1:] > 0)], minlength=n + 1)
        C, kind = cast_points(name), np.zeros(h.shape, "u1")
        ci, cj = ((C[:, 0] - m["x0"]) / m["cell"]).astype(int).clip(0, m["nx"] - 1), ((C[:, 1] - m["y0"]) / m["cell"]).astype(int).clip(0, m["ny"] - 1)
        for k in range(1, n + 1):
            me = lab == k
            ring = nd.binary_dilation(me, iterations=2) & ~me & floor
            step = np.median(tops[me]) - np.median(ground[me])
            if step < 1.0 or not ring.any():
                continue
            per_metre = ups[k] / (ring.sum() / 2 * m["cell"] / 100) / m["rounds"] * 1000
            if per_metre >= 1.5:
                z = C[lab[ci, cj] == k, 2] / 100 - np.median(ground[me])
                kind[me] = 2 if len(z) and np.mean(z < step / 2) > 0.5 else 1
        np.save(f, kind)
    kind = np.load(f)
    return raised & (kind == 0), kind == 1, kind == 2


def ears(rings):
    """Triangles over an outline that keep every vertex. Earcut drops points on straight edges, which opens gaps where the
    edge follows a slope, so it is shown points moved by up to 2 mm."""
    v = np.concatenate(rings)
    v = (v + np.random.default_rng(1).uniform(-0.002, 0.002, v.shape)).astype("f4")
    return earcut.triangulate_float32(v, np.cumsum([len(x) for x in rings]).astype("u4")).astype(int).reshape(-1, 3)


def lid_height(T, x, z):
    """Lowest triangle over each point; infinity where there is none."""
    A, B, C = T[:, 0], T[:, 1], T[:, 2]
    d = (B[:, 2] - C[:, 2]) * (A[:, 0] - C[:, 0]) + (C[:, 0] - B[:, 0]) * (A[:, 2] - C[:, 2])
    ok = np.abs(d) > 1e-6
    A, B, C, d = A[ok], B[ok], C[ok], d[ok]
    out = np.full(len(x), np.inf)
    for s in range(0, len(x), 500):
        px, pz = x[s:s + 500, None], z[s:s + 500, None]
        u = ((B[:, 2] - C[:, 2]) * (px - C[:, 0]) + (C[:, 0] - B[:, 0]) * (pz - C[:, 2])) / d
        v = ((C[:, 2] - A[:, 2]) * (px - C[:, 0]) + (A[:, 0] - C[:, 0]) * (pz - C[:, 2])) / d
        y = np.where((u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6), u * A[:, 1] + v * B[:, 1] + (1 - u - v) * C[:, 1], np.inf)
        out[s:s + 500] = y.min(1)
    return out


def cast_points(name):
    """Where abilities were cast, with the caster's real height: the only heights the data gives. Cached."""
    f = ingest.ROOT / ".derived" / f"{name}.casts.npy"
    if os.getenv("SWING_REBUILD") or not f.exists():
        import pickle
        out = []
        for sid in sorted({g["series_id"] for g in ingest.valid_games().values() if g["map"] == name}):
            p = ingest.OUT / f"{sid}.v{ingest.VERSION}.pkl"
            if p.exists():
                out += [e["cast"] for r in pickle.loads(p.read_bytes()) if r["map"] == name for e in r["events"] if "cast" in e and e.get("quality") == "ok"]
        np.save(f, np.array(out, "f4"))
    return np.load(f)


class Space:
    def __init__(self, m):
        self.c = m["cell"] / 100.0
        self.ox, self.oy = m["x0"] / 100.0, m["y0"] / 100.0
        self.cx, self.cy = self.ox + m["nx"] * self.c / 2, self.oy + m["ny"] * self.c / 2

    def world(self, i, j):  # grid index (cell centres at .5) -> X, Z
        return (j * self.c + self.oy) - self.cy, -((i * self.c + self.ox) - self.cx)

    def grid(self, X, Z):
        return (self.cx - Z - self.ox) / self.c, (X + self.cy - self.oy) / self.c


def sample(a, i, j):
    return nd.map_coordinates(a, [np.asarray(i) - 0.5, np.asarray(j) - 0.5], order=1, mode="nearest")


def polygons(floor, sp):
    f = nd.gaussian_filter(nd.zoom(np.pad(floor, 2).astype(float), 2, order=1, grid_mode=True, mode="grid-constant"), 1.0)
    rings = []
    for c in find_contours(f, 0.5):
        i, j = (c[:, 0] + 0.5) / 2 - 2, (c[:, 1] + 0.5) / 2 - 2
        X, Z = sp.world(i, j)
        p = Polygon(np.stack([X, Z], 1)).buffer(0)
        if p.area > 0.5:
            rings.append(p)
    rings.sort(key=lambda p: -p.area)
    out = Polygon()
    for p in rings:  # contours nest: outer, hole, island
        out = out.symmetric_difference(p)
    return out.simplify(0.42).buffer(0)


def parts(g):
    return [p for p in (g.geoms if isinstance(g, MultiPolygon) or g.geom_type == "GeometryCollection" else [g]) if p.geom_type == "Polygon" and p.area > 1e-3]


def bake(S, c, pts_i, pts_j, y, normal=None):
    """Sun and sky visibility for points at height y above the solid height field S."""
    rng = np.random.default_rng(3)
    sun = np.zeros(len(y))
    n = 12
    for _ in range(n):
        d = SUN + rng.normal(0, 0.022, 3)
        hx, hz = d[0], d[2]
        L = np.hypot(hx, hz)
        blocked = np.zeros(len(y), bool)
        for s in np.arange(0.12, 9.0, 0.14):
            i, j = pts_i - hz / L * s / c, pts_j + hx / L * s / c
            blocked |= sample(S, i, j) > y + 0.03 + s * d[1] / L
        sun += ~blocked
    sky = np.zeros(len(y))
    dirs = 16
    for a in range(dirs):
        dx, dz = np.cos(2 * np.pi * a / dirs), np.sin(2 * np.pi * a / dirs)
        tan = np.zeros(len(y))
        for s in (0.15, 0.3, 0.5, 0.8, 1.2, 1.8, 2.6, 3.8, 5.5):
            tan = np.maximum(tan, (sample(S, pts_i - dz * s / c, pts_j + dx * s / c) - y - 0.02) / s)
        sky += 1 - tan / np.sqrt(1 + tan ** 2)
    return sun / n, sky / dirs


def build(name):
    m, floor, h, heat, raised, tops = load(name)
    sp = Space(m)
    F = polygons(floor, sp)
    # Blocks of the map are solid houses; the outside gets a wall of even thickness.
    shell = unary_union([Polygon(p.exterior) for p in parts(F)])
    solid = shell.buffer(THICK, join_style="mitre", mitre_limit=2).difference(F)
    # Holes that close up completely are props: pillars, boxes, planters.
    pos, nor, idx, light, count = [], [], [], [], 0
    kind, rim, rim_idx, rims, lids = [], [], [], 0, []
    walls, props = [], []
    for p in parts(solid):
        walls.append(p)
    holes = [Polygon(r) for q in parts(F) for r in q.interiors]
    small = [p for p in holes if p.area < 14]
    props_u = unary_union(small) if small else Polygon()
    crates, decks, dropped = [], [], 0
    lab, n = nd.label(raised)
    C = cast_points(name)
    ci, cj = ((C[:, 0] - m["x0"]) / m["cell"]).astype(int).clip(0, m["nx"] - 1), ((C[:, 1] - m["y0"]) / m["cell"]).astype(int).clip(0, m["ny"] - 1)
    above, block = C[:, 2] / 100 - h[ci, cj], lab[ci, cj]
    for k in range(1, n + 1):
        ci, cj = np.nonzero(lab == k)
        X, Z = sp.world(ci + 0.5, cj + 0.5)
        pts = MultiPoint(np.stack([X, Z], 1)).buffer(sp.c * 0.5, cap_style="square")
        rect, hull = pts.minimum_rotated_rectangle, pts.convex_hull
        shape = rect if pts.area / rect.area > 0.85 else pts.buffer(0.2, join_style="mitre").buffer(-0.2, join_style="mitre").simplify(0.3)
        top = float(np.median(tops[lab == k]))
        for q in parts(shape.difference(solid)):
            foot = float(np.median(sample(h, *sp.grid(*np.array(q.exterior.coords).T))))
            if top - foot <= 0.35:
                continue
            z = above[block == k]
            # Half the players here stand on the ground, not on the block: it is an upper storey, so leave room underneath.
            if len(z) >= 5 and np.mean(z < 0.45) >= 0.5:
                if top - foot > 2.1:
                    decks.append((q, -top))
                else:
                    dropped += 1
                continue
            crates.append((q, -(top)))  # negative: absolute height of a measured top
    body = crates + decks + [(p, WALL) for p in parts(unary_union(walls).difference(props_u.buffer(1e-3)))] + [(p, LOW) for p in small]

    S = np.full((m["nx"] * FINE, m["ny"] * FINE), -50.0)
    ii, jj = np.meshgrid((np.arange(S.shape[0]) + 0.5) / FINE, (np.arange(S.shape[1]) + 0.5) / FINE, indexing="ij")
    hf = sample(h, ii.ravel(), jj.ravel()).reshape(S.shape)
    from PIL import ImageDraw

    def raster(g):
        im = Image.new("1", (S.shape[1], S.shape[0]))
        dr = ImageDraw.Draw(im)
        for q in parts(g):
            for k, ring in enumerate([q.exterior, *q.interiors]):
                a = np.array(ring.coords)
                i, j = sp.grid(a[:, 0], a[:, 1])
                dr.polygon([(x * FINE - 0.5, yy * FINE - 0.5) for x, yy in zip(j, i)], fill=0 if k else 1)
        return np.array(im)

    S[:] = hf
    for g, H in body:
        S = np.where(raster(g), hf + H if H > 0 else np.maximum(S, -H), S)
    Sg = S
    stand = hf.copy()  # what a player's feet rest on: ground, or the top of a crate
    for g, H in crates:
        stand = np.where(raster(g), np.maximum(stand, -H), stand)
    np.save(ingest.ROOT / ".derived" / f"{name}.stand.npy", stand.astype("f4"))
    # What the eye sees as solid: 1 wall or pillar, 2 crate, 3 deck with room underneath. Routes are planned against this, not against the floor grid.
    solid_map = np.zeros(S.shape, "u1")
    for g, H in body:
        solid_map[raster(g)] = 1 if H > 0 else 3 if any(g is d for d, _ in decks) else 2
    np.save(ingest.ROOT / ".derived" / f"{name}.solid.npy", solid_map)
    np.save(ingest.ROOT / ".derived" / f"{name}.tops.npy", Sg.astype("f4"))
    # From here on only the picture: the same plan with the walls cut low.
    cut = [H == WALL for _, H in body]
    body = [(g, CUT if H == WALL else CUT_LOW if H == LOW else H) for g, H in body]
    Sg = hf.copy()
    for g, H in body:
        Sg = np.where(raster(g), hf + H if H > 0 else np.maximum(Sg, -H), Sg)
    # The same height field for the viewer's camera: quarter metres across, 4 cm steps up, highest of each 2 x 2.
    low = float(hf.min()) - 0.5
    q = Sg[: S.shape[0] // 2 * 2, : S.shape[1] // 2 * 2].reshape(S.shape[0] // 2, 2, S.shape[1] // 2, 2).max((1, 3))
    (OUT / f"{name}.tops.bin").write_bytes(np.clip((q - low) / 0.04, 0, 255).astype("u1").tobytes())
    tops_spec = {"rows": q.shape[0], "cols": q.shape[1], "cell": sp.c * 2 / FINE, "low": low, "step": 0.04}

    def add(P, N, I, sun, sky, is_cut=0.0):
        nonlocal count
        kind.append(np.full(len(P), is_cut))
        pos.append(P); nor.append(N); idx.append(I + count); light.append(np.stack([sun, sky], 1))
        count += len(P)

    height = lambda X, Z: sample(h, *sp.grid(np.asarray(X), np.asarray(Z)))
    table = float(hf.min()) - 0.6  # outer walls reach down to the table the model stands on
    for (g0, H), sliced in zip(body, cut):
        # A light line along every top edge, so the plan reads at a glance; walls too thin for a dark middle are light all over.
        # Split the outline into metres first, so rim, middle and sides share every vertex and no seam opens on a slope.
        g = g0.segmentize(1.0)
        core = g0.buffer(-0.55, join_style="mitre").buffer(0.33, join_style="mitre").segmentize(1.0)
        for q in parts(g.difference(core)):
            r = [np.array(x.coords)[:-1] for x in (q.exterior, *q.interiors)]
            v = np.concatenate(r).astype("f4")
            y = (height(v[:, 0], v[:, 1]) + H if H > 0 else np.full(len(v), -H)) + (0 if sliced else 0.015)
            rim_idx.append(ears(r).ravel() + rims)
            rim.append(np.stack([v[:, 0], y, v[:, 1]], 1))
            rims += len(v)
        rings = [np.array(r.coords)[:-1] for r in (g.exterior, *g.interiors)]
        # The dark middle of a cut wall fits inside its light edge; the two never overlap, so they cannot flicker.
        for q in parts(g.intersection(core)) if sliced else [g]:
            r = [np.array(x.coords)[:-1] for x in (q.exterior, *q.interiors)]
            v = np.concatenate(r).astype("f4")
            tri = ears(r)
            a, b, c = v[tri[:, 0]], v[tri[:, 1]], v[tri[:, 2]]
            flip = ((b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])) > 0
            tri[flip] = tri[flip][:, ::-1]  # face up
            top = height(v[:, 0], v[:, 1]) + H if H > 0 else np.full(len(v), -H)
            i, j = sp.grid(v[:, 0], v[:, 1])
            sun, sky = (np.ones(len(v)), np.ones(len(v))) if sliced else bake(Sg, sp.c / FINE, i * FINE, j * FINE, top + 0.02)  # a cut is flat ink, not a surface to shade
            lid = np.stack([v[:, 0], top, v[:, 1]], 1)
            if sliced:
                lids.append(lid[tri])
            add(lid, np.tile([0.0, 1, 0], (len(v), 1)), tri, sun, sky, float(sliced))
        for k, r in enumerate(rings):
            q = np.roll(r, -1, 0)
            d = q - r
            L = np.hypot(d[:, 0], d[:, 1])
            ok = L > 1e-4
            r, q, d, L = r[ok], q[ok], d[ok], L[ok]
            ccw = Polygon(r).exterior.is_ccw
            out = np.stack([d[:, 1], -d[:, 0]], 1) / L[:, None] * (1 if ccw == (k == 0) else -1)
            rows = np.array([0.0, 0.12, 0.45, 1.0])
            ha, hb = height(r[:, 0], r[:, 1]), height(q[:, 0], q[:, 1])
            P, n = [], len(r)
            deck = any(g0 is d for d, _ in decks)
            for f in rows:
                ya = (np.full(len(r), table) if H > 0 else ha - 0.25) if f == 0 else ha + f * H if H > 0 else ha + f * np.maximum(0.05, -H - ha)
                yb = (np.full(len(r), table) if H > 0 else hb - 0.25) if f == 0 else hb + f * H if H > 0 else hb + f * np.maximum(0.05, -H - hb)
                if deck:
                    ya = yb = np.full(len(r), -H - 0.3 * (1 - f))
                P += [np.stack([r[:, 0], ya, r[:, 1]], 1), np.stack([q[:, 0], yb, q[:, 1]], 1)]
            P = np.concatenate(P)
            N = np.tile(np.stack([out[:, 0], np.zeros(n), out[:, 1]], 1), (2 * len(rows), 1))
            I = []
            e = np.arange(n)
            for s in range(len(rows) - 1):
                A, B, C, D = e + 2 * s * n, e + (2 * s + 1) * n, e + (2 * s + 2) * n, e + (2 * s + 3) * n
                I += [np.stack([A, B, D], 1), np.stack([A, D, C], 1)]
            I = np.concatenate(I)
            fn = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]])
            bad = (fn * N[I[:, 0]]).sum(1) < 0
            I[bad] = I[bad][:, ::-1]
            X, Z = P[:, 0] + N[:, 0] * 0.22, P[:, 2] + N[:, 2] * 0.22
            i, j = sp.grid(X, Z)
            lift = np.maximum(P[:, 1], height(X, Z) + 0.03)
            sun, sky = bake(Sg, sp.c / FINE, i * FINE, j * FINE, lift)
            add(P, N, I, sun, 0.35 + 0.65 * sky)
    wall_tris = sum(len(i) for i in idx)

    # Floor: half-metre quads, running slightly under the walls.
    wide = nd.binary_dilation(floor, iterations=3)
    n2, m2 = m["nx"] // 2, m["ny"] // 2
    use = wide[:n2 * 2, :m2 * 2].reshape(n2, 2, m2, 2).any((1, 3))
    vi, vj = np.meshgrid(np.arange(n2 + 1) * 2, np.arange(m2 + 1) * 2, indexing="ij")
    H = sample(h, vi.ravel(), vj.ravel())
    X, Z = sp.world(vi.ravel(), vj.ravel())
    V = np.stack([X, H, Z], 1)
    G = H.reshape(vi.shape)
    gi, gj = np.gradient(G, 2 * sp.c)
    N = np.stack([-gj.ravel(), np.ones(G.size), gi.ravel()], 1)
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    # Well inside a wall nobody knows the ground, so it drops out of sight instead of poking through the cut.
    inside = nd.distance_transform_edt(~raster(F))[(vi.ravel() * FINE).clip(0, S.shape[0] - 1), (vj.ravel() * FINE).clip(0, S.shape[1] - 1)] > 3 * FINE
    V[inside, 1] = float(hf.min())
    # Nearer the edge it stays under the cut, which on a steep hill can slope below the ground beside it.
    R, T = np.concatenate(rim), np.concatenate(rim_idx).reshape(-1, 3)
    lids.append(R[T])
    hid = np.nonzero(~inside & ~raster(F)[(vi.ravel() * FINE).clip(0, S.shape[0] - 1), (vj.ravel() * FINE).clip(0, S.shape[1] - 1)])[0]
    V[hid, 1] = np.minimum(V[hid, 1], lid_height(np.concatenate(lids), V[hid, 0], V[hid, 2]) - 0.1)
    a, b = np.nonzero(use)
    w = m2 + 1
    q = a * w + b
    I = np.concatenate([np.stack([q, q + 1, q + w + 1], 1), np.stack([q, q + w + 1, q + w], 1)])
    fn = np.cross(V[I[:, 1]] - V[I[:, 0]], V[I[:, 2]] - V[I[:, 0]])
    I[fn[:, 1] < 0] = I[fn[:, 1] < 0][:, ::-1]
    used, inv = np.unique(I, return_inverse=True)
    floorV, floorN, floorI = V[used], N[used], inv.reshape(I.shape)

    fi, fj = ii.ravel() * FINE, jj.ravel() * FINE
    near = nd.zoom(wide, FINE, order=0).ravel()
    sun, sky = np.ones(len(fi)), np.ones(len(fi))
    sun[near], sky[near] = bake(Sg, sp.c / FINE, fi[near], fj[near], hf.ravel()[near] + 0.02)
    img = np.stack([sun.reshape(S.shape), sky.reshape(S.shape), nd.zoom(heat, FINE, order=1)], -1)
    img[..., 0] = nd.gaussian_filter(img[..., 0], 0.6)
    Image.fromarray((np.clip(img, 0, 1) * 255).astype("u1")).save(OUT / f"{name}.light.png")

    blobs, spec, off = [], {}, 0
    for k, a in (("wallPos", np.concatenate(pos).astype("f4")), ("wallNor", np.concatenate(nor).astype("f4")), ("wallLight", np.concatenate(light).astype("f4")),
                 ("wallIdx", np.concatenate(idx).astype("u4")), ("wallCut", np.concatenate(kind).astype("f4")), ("rimPos", np.concatenate(rim).astype("f4")), ("rimIdx", np.concatenate(rim_idx).astype("u4")), ("floorPos", floorV.astype("f4")), ("floorNor", floorN.astype("f4")), ("floorIdx", floorI.astype("u4"))):
        b = a.tobytes()
        spec[k] = {"off": off, "n": int(a.size), "type": a.dtype.kind}
        blobs.append(b)
        off += len(b)
    (OUT / f"{name}.mesh.bin").write_bytes(b"".join(blobs))
    lo, hi = floorV.min(0), floorV.max(0)
    spec = {"buffers": spec, "cx": sp.cx, "cy": sp.cy, "size": [m["ny"] * sp.c, m["nx"] * sp.c], "low": lo.tolist(), "table": table, "high": hi.tolist(), "sun": SUN.tolist(), "tops": tops_spec,
            "stats": {k: m[k] for k in ("games", "rounds", "samples", "casts", "floor_m2", "known_height_share", "speed_p50")}}
    (OUT / f"{name}.mesh.json").write_text(json.dumps(spec))
    print(name, "wall tris", wall_tris, "floor tris", len(floorI), "MB", round(off / 1e6, 2), "props", len(small), "crates", len(crates), "decks", len(decks), "dropped", dropped, "extent m", np.round(hi - lo, 1))


if __name__ == "__main__":
    for x in sys.argv[1:]:
        build(x)
