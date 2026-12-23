"""Does an ability still matter seconds after it was used? Measured, not assumed.

For every gun kill we ask which of the living opponents died, and whether the one who died stood where a teammate's
earlier ability had been aimed (or placed) more often than the opponents who survived that same instant. Everyone compared
shares the clock, the score, the casts and the killer, so only the position differs.

People also look at enemies without any ability helping them. Pure movement abilities (dashes, jumps) are the control:
they are used facing the enemy but reveal and block nothing. An ability gets credit only above that control.

Usage: python utility.py collect | fit
"""
import json
import pickle
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from scipy import optimize, sparse

import ingest
import winprob

DATA = ingest.ROOT / ".derived" / "utility_rows.pkl"
MODEL = ingest.ROOT / ".derived" / "utility.pkl"
REPORT = ingest.ROOT / ".derived" / "utility_report.json"
AGES = (0.3, 5.0, 15.0, 30.0)
SHAPES = ("aim", "near")
# Grouped by what the ability does in the game, fixed before looking at any result.
FAMILY = {
    "control": ("tailwind", "updraft", "high-gear", "refract", "light-speed"),
    "recon": ("recon-bolt", "owl-drone", "haunt", "prowler", "stealth-drone", "spycam", "trailblazer", "fakeout", "neural-theft", "wingman"),
    "flash": ("paranoia", "flashpoint", "blindside", "flash-drive", "guiding-light", "curveball", "dizzy", "leer", "arc-rose", "undercut"),
    "stun and pull": ("fault-line", "relay-bolt", "rolling-thunder", "nova-pulse", "gravity-well", "seize", "gravnet", "special-delivery", "slow-orb", "saturate", "zero-point"),
    "smoke": ("dark-cover", "nebula-dissipate", "cyber-cage", "cloudburst", "poison-cloud", "toxic-screen", "sky-smoke", "ruse", "cove", "high-tide", "cascade", "fast-lane"),
    "damage zone": ("shock-bolt", "snake-bite", "nanoswarm", "hot-hands", "incendiary", "razorvine", "paint-shells", "mosh-pit", "guided-salvo", "frag-ment", "aftershock", "blaze"),
    "trap and turret": ("trapwire", "alarmbot", "turret", "sonic-sensor", "trademark", "shear", "barrier-mesh", "boom-bot"),
}
KIND = {a: f for f, abilities in FAMILY.items() for a in abilities}
GUNS = {"vandal", "phantom", "classic", "ghost", "sheriff", "stinger", "bulldog", "shorty", "guardian", "judge", "spectre", "bucky", "odin",
        "operator", "outlaw", "bandit", "frenzy", "marshal", "ares"}
BARE = GUNS | {"knife", "unknown", None}  # anything else that deals damage is an ability
BASE = ["log distance to killer", "log distance to nearest teammate of killer", "fought 3 to 10 s ago", "behind a caster (placebo)"]


def zone(cast, view, x, y):
    """Where a spot lies relative to a cast, in metres and degrees: 'aim', 'near', 'behind' or None."""
    dx, dy = (x - cast[0]) / 100, (y - cast[1]) / 100
    d = float(np.hypot(dx, dy))
    if d <= 8:
        return "near"
    n = float(np.hypot(view[0], view[1]))
    if n < 1e-3 or d > 40:
        return None
    c = (dx * view[0] + dy * view[1]) / (d * n)
    return "aim" if c > 0.9659 else "behind" if c < -0.9659 else None  # within 15 degrees


def bucket(age):
    for i in range(3):
        if AGES[i] <= age < AGES[i + 1]:
            return i
    return None


def kills(r):
    """Each gun kill with every living opponent as a candidate, plus the casts whose zone holds them."""
    pos, snaps, si = {}, r["snaps"], 0
    team = {p: v["team"] for p, v in r["players"].items()}
    alive, casts, fought = set(team), [], {}
    for e in r["events"]:
        while si < len(snaps) and snaps[si][0] <= e["t"] + 1e-6:
            pos[snaps[si][1]] = snaps[si]
            si += 1
        k, who, hit = e["kind"], e.get("actor"), e.get("target")
        if k == "ability" and "cast" in e and e.get("quality") == "ok" and who in team:
            casts.append((e["t"], who, e["ability"], e["cast"], e["view"], e["id"]))
        if k == "kill" and who in team and hit in alive and team[who] != team[hit] and e.get("weapon") in GUNS:
            foes = [p for p in alive if team[p] != team[who] and p in pos and e["t"] - pos[p][0] <= 1.0]
            mates = [pos[p] for p in alive if team[p] == team[who] and p != who and p in pos]
            if hit in foes and len(foes) > 1 and "apos" in e:
                a, rows = e["apos"], []
                for p in foes:
                    _, _, x, y = pos[p]
                    f = [np.log(1 + np.hypot(x - a[0], y - a[1]) / 100), np.log(1 + min((np.hypot(x - m[2], y - m[3]) / 100 for m in mates), default=60.0)),
                         float(any(3.0 <= e["t"] - t <= 10.0 for t in fought.get(p, ()))), 0.0]
                    links = []
                    for t, c, ab, at, view, cid in casts:
                        b = bucket(e["t"] - t)
                        if b is None or team[c] != team[who]:
                            continue
                        z = zone(at, view, x, y)
                        if z == "behind":
                            f[3] = 1.0
                        elif z:
                            links.append((ab, z, b, c, cid))
                    rows.append((p == hit, f, links))
                yield e, rows
        if k == "damage":
            # Only older fights count: the shots of this very duel would name the victim.
            for p in (who, hit):
                fought.setdefault(p, []).append(e["t"])
        if k in ("kill", "selfkill", "teamkill"):
            alive.discard(hit)
        elif k == "revive":
            alive.add(hit)


def one(sid):
    path = ingest.OUT / f"{sid}.v{ingest.VERSION}.pkl"
    if not path.exists():
        return sid, []
    return sid, [k for r in pickle.loads(path.read_bytes()) for k in gunfights(r)]


def gunfights(r):
    return [[(y, f, sorted({l[:3] for l in links})) for y, f, links in rows] for _, rows in kills(r)]


def collect():
    order, _ = winprob.elo_before()
    with ProcessPoolExecutor(12) as pool:
        out = list(pool.map(one, order, chunksize=8))
    out = [(s, k) for s, k in out if (ingest.OUT / f"{s}.v{ingest.VERSION}.pkl").exists()]
    DATA.write_bytes(pickle.dumps(out, protocol=5))
    print("series", len(out), "kills", sum(len(k) for _, k in out))


class Choice:
    """Conditional logit: one opponent dies out of those alive."""

    def __init__(self, series, names):
        self.col = {n: i for i, n in enumerate(names)}
        nb, rows, cols, vals, start, y, sid = len(BASE), [], [], [], [0], [], []
        i = 0
        for s, (_, ks) in enumerate(series):
            for k in ks:
                for hit, f, links in k:
                    for c, v in enumerate(f):
                        if v:
                            rows.append(i); cols.append(c); vals.append(v)
                    for l in links:
                        c = self.col.get(l)
                        if c is not None:
                            rows.append(i); cols.append(nb + c); vals.append(1.0)
                    y.append(hit)
                    i += 1
                start.append(i)
                sid.append(s)
        self.X = sparse.csr_matrix((vals, (rows, cols)), shape=(i, nb + len(names)))
        self.start, self.y, self.sid = np.array(start[:-1]), np.array(y, float), np.array(sid)
        self.group = np.repeat(np.arange(len(sid)), np.diff(start))

    def prob(self, b):
        u = self.X @ b
        u = np.exp(u - np.maximum.reduceat(u, self.start)[self.group])
        return u / np.add.reduceat(u, self.start)[self.group]

    def losses(self, b):
        return -np.log(np.maximum(self.prob(b)[self.y > 0], 1e-12))

    def fit(self, lam, x0=None):
        pen = np.r_[np.zeros(len(BASE)), np.full(self.X.shape[1] - len(BASE), lam)]

        def f(b):
            p = self.prob(b)
            return -np.log(np.maximum(p[self.y > 0], 1e-300)).sum() + 0.5 * (pen * b * b).sum(), self.X.T @ (p - self.y) + pen * b

        return optimize.minimize(f, np.zeros(self.X.shape[1]) if x0 is None else x0, jac=True, method="L-BFGS-B", options={"maxiter": 400}).x

    def cov(self, b, lam):
        """Sandwich covariance clustered by series: kills of one match are not independent."""
        p = self.prob(b)
        W = self.X.multiply(p[:, None]).tocsr()
        G = sparse.csr_matrix((np.ones(len(p)), (self.group, np.arange(len(p)))), shape=(len(self.start), len(p)))
        m = G @ W
        H = (self.X.T @ W - m.T @ m).toarray() + np.diag(np.r_[np.full(len(BASE), 1e-6), np.full(self.X.shape[1] - len(BASE), lam)])
        S = sparse.csr_matrix((np.ones(len(p)), (self.sid[self.group], np.arange(len(p)))), shape=(self.sid.max() + 1, len(p)))
        g = (S @ self.X.multiply((self.y - p)[:, None]).tocsr()).toarray()
        Hi = np.linalg.inv(H)
        return Hi @ (g.T @ g) @ Hi


def boot(d, sid, n=4000):
    ids, inv = np.unique(sid, return_inverse=True)
    num, den = np.bincount(inv, d), np.bincount(inv)
    pick = np.random.default_rng(7).integers(0, len(ids), (n, len(ids)))
    b = num[pick].sum(1) / den[pick].sum(1)
    return {"mean": float(d.mean()), "ci95": [float(x) for x in np.percentile(b, [2.5, 97.5])]}


def pooled(names):
    """One column per family, shape and age. Abilities outside every family are left out."""
    return {n: (KIND[n[0]], *n[1:]) for n in names if n[0] in KIND}


def study(series, least=400):
    """Fits on the earlier matches and checks on the last 15%. Combinations seen fewer than `least` times are left out."""
    n = len(series)
    a, b = int(n * 0.70), int(n * 0.85)
    seen = {}
    for _, ks in series[:b]:
        for k in ks:
            for hit, _, links in k:
                for l in links:
                    seen[l] = seen.get(l, 0) + 1
    merge = pooled(seen)
    series = [(s, [[(y, f, sorted({merge[l] for l in links if l in merge})) for y, f, links in k] for k in ks]) for s, ks in series]
    total = {}
    for l, c in seen.items():
        if l in merge:
            total[merge[l]] = total.get(merge[l], 0) + c
    names = sorted(l for l, c in total.items() if c >= least)
    tr, va, te, dev = Choice(series[:a], names), Choice(series[a:b], names), Choice(series[b:], names), Choice(series[:b], names)
    scores = []
    for lam in (3.0, 30.0, 100.0, 300.0, 1000.0):
        w = tr.fit(lam)
        scores.append((float(va.losses(w).mean()), lam))
    lam = min(scores)[1]
    nb = len(BASE)
    plain = Choice(series[:b], []).fit(0.0)
    only_control = [x for x in names if x[0] == "control"]
    ctl = Choice(series[:b], only_control).fit(lam)
    w = dev.fit(lam)
    C = dev.cov(w, lam)
    cells = []
    for i, (ab, shape, age) in enumerate(names):
        if ab == "control":
            continue
        j = names.index(("control", shape, age)) if ("control", shape, age) in names else None
        d = w[nb + i] - (w[nb + j] if j is not None else 0)
        var = C[nb + i, nb + i] + (C[nb + j, nb + j] - 2 * C[nb + i, nb + j] if j is not None else 0)
        cells.append({"ability": ab, "shape": shape, "age": age, "n": total[(ab, shape, age)], "lift": float(d), "se": float(np.sqrt(var)), "control": j is not None})
    # Hundreds of cells are tested at once, so keep the false-discovery rate at 5% (Benjamini-Hochberg, one-sided).
    from scipy.stats import norm
    p = np.array([norm.sf(c["lift"] / c["se"]) if c["control"] else 1.0 for c in cells])
    rank = np.argsort(p)
    ok = p[rank] <= 0.05 * np.arange(1, len(p) + 1) / len(p)
    cut = rank[: ok.nonzero()[0].max() + 1] if ok.any() else []
    for i, c in enumerate(cells):
        c["kept"] = bool(i in set(cut))
    kept = {(c["ability"], c["shape"], c["age"]): c["lift"] for c in cells if c["kept"]}

    # Unseen series: does the whole model help, and do the kept lifts come out at the size we claim?
    zero = np.zeros(te.X.shape[1])
    zero[:nb] = plain
    cz = zero.copy()
    cz[:nb] = ctl[:nb]
    for k, x in enumerate(only_control):
        cz[nb + names.index(x)] = ctl[nb + k]
    L0, Lc, L1 = te.losses(zero), te.losses(cz), te.losses(w)
    score = np.zeros(te.X.shape[1])
    for l, v in kept.items():
        score[nb + names.index(l)] = v
    s, others = te.X @ score, w.copy()
    others[score != 0] = [w[nb + names.index(("control", l[1], l[2]))] for l in sorted(kept)]
    off = te.X @ others

    def slope(pick=None):
        def f(b):
            u = np.exp(off + b * s)
            q = u / np.add.reduceat(u, te.start)[te.group]
            k = -np.log(q[te.y > 0])
            return float((k * (1 if pick is None else pick)).sum())
        return float(optimize.minimize_scalar(f, bounds=(-2, 4), method="bounded").x)

    rng = np.random.default_rng(7)
    boots = [0.0] if not kept else [slope(np.bincount(rng.integers(0, te.sid.max() + 1, te.sid.max() + 1), minlength=te.sid.max() + 1)[te.sid]) for _ in range(200)]
    report = {"kills": {"dev": len(dev.start), "test": len(te.start)}, "lambda": lam, "validation": scores, "base": dict(zip(BASE, map(float, w[:nb]))),
              "control": {f"{x[1]} {AGES[x[2]]:g}-{AGES[x[2] + 1]:g}s": float(w[nb + names.index(x)]) for x in only_control},
              "test_gain_over_no_utility": boot(L0 - L1, te.sid), "test_gain_over_control_only": boot(Lc - L1, te.sid),
              "cells_tested": len(cells), "cells_kept": len(kept), "test_slope_of_kept": {"value": slope() if kept else None, "ci95": [float(x) for x in np.percentile(boots, [2.5, 97.5])]},
              "cells": cells, "kept": sorted((c for c in cells if c["kept"]), key=lambda c: -c["lift"])}
    return report, kept


def summary(report=None):
    """What the season pages say about this: every family against a plain dash or jump used the same way."""
    if report is None:
        if not REPORT.exists():
            return None
        report = json.loads(REPORT.read_text(encoding="utf-8"))
    r2 = lambda v: round(float(v), 2)
    cells = [dict(family=c["ability"], shape=c["shape"], start=AGES[c["age"]], end=AGES[c["age"] + 1], n=c["n"], times=r2(np.exp(c["lift"])),
                  low=r2(np.exp(c["lift"] - 1.96 * c["se"])), high=r2(np.exp(c["lift"] + 1.96 * c["se"])), kept=c["kept"])
             for c in report["cells"] if c["control"]]
    gain = report["test_gain_over_control_only"]
    # The gain is in log loss per kill: positive and clear of zero means the abilities helped to say who dies in matches never seen.
    return dict(kills=report["kills"], cells=cells, unseen=dict(value=round(gain["mean"], 5), low=round(gain["ci95"][0], 5), high=round(gain["ci95"][1], 5)))


def fit():
    report, kept = study(pickle.loads(DATA.read_bytes()))
    cells = report["cells"]
    MODEL.write_bytes(pickle.dumps({"kept": kept}))
    REPORT.write_text(json.dumps(report, indent=1), encoding="utf-8")
    show = {k: v for k, v in report.items() if k not in ("kept", "cells")}
    print(json.dumps(show, indent=1))
    for c in sorted(cells, key=lambda c: -c["lift"] / c["se"]):
        print("*" if c["kept"] else " ", f'{c["ability"]:18} {c["shape"]:5} {AGES[c["age"]]:>4g}-{AGES[c["age"] + 1]:<3g}s n={c["n"]:<7} lift x{np.exp(c["lift"]):.2f}  z={c["lift"] / c["se"]:.1f}')


if __name__ == "__main__":
    import utility  # pickles under the module's real name
    {"collect": utility.collect, "fit": utility.fit}[sys.argv[1]]()
