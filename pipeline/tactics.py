"""Learns attack openings and defence set-ups from real rounds, and how soon the target site can be read.

Every claim is checked on matches played after the ones it was learned from.
Usage: python tactics.py features | train        (then decisions.py build, price and coach.py build)
"""
import json
import pickle
import sys
import zlib
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor

import numpy as np

import ingest
from bisect import bisect_right
from decisions import Where, gaps, life_changes

D = ingest.ROOT / ".derived"
TIMES = (10, 15, 20, 25, 30, 40)
NEAR = 18  # metres from the middle of a plant area that count as being on it
CUT = .7   # the forward test learns on the first 70% of matches by date
SURE = .7  # the reader counts as sure from here
FOLDS = 5  # a round is always read by a model that has not seen its match
MODEL, REPORT = D / "tactics_model.pkl", D / "tactics_report.json"


def facts(r):
    """Positions of both sides at fixed moments plus what the attack ended up doing."""
    P, w = r["players"], Where(r)
    side = {p: v["team"] == r["att"] for p, v in P.items()}
    A, B = sorted(p for p in P if side[p]), sorted(p for p in P if not side[p])
    ev, end = r["events"], r["win"]["t"]
    changes = life_changes(ev)
    plant = next((e for e in ev if e["kind"] == "plant" and e.get("actor") in P), None)
    spot = w.at(plant["actor"], plant["t"]) if plant else None
    stop = min(end, plant["t"] if plant else end)

    def at(ids, t):
        out = np.full((5, 2), np.nan)
        for i, p in enumerate(ids[:5]):
            if bisect_right(changes[p], t) % 2 == 0 and (x := w.at(p, t)) is not None:
                out[i] = x
        return out

    T = np.arange(1, 100, 1.0)
    path = np.stack([at(A, t) if t <= stop else np.full((5, 2), np.nan) for t in T])
    load = r["start"]
    return {"sid": r["series"], "game": r["game"], "n": r["n"], "map": r["map"], "att": r["att"], "def": r["def"], "won": bool(r["att_won"]), "plant": plant["t"] if plant else None,
            "spot": None if spot is None else spot.tolist(), "end": end, "load": [load["att_load"], load["def_load"]], "agents": [sorted(P[p]["agent"] for p in ids) for ids in (A, B)],
            "A": {t: at(A, t) if t < stop else None for t in TIMES}, "B": {t: at(B, t) if t < stop else None for t in TIMES}, "path": path.astype("f4"),
            "casts": [(e["t"], e["apos"][0] / 100, e["apos"][1] / 100) for e in ev if e["kind"] == "ability" and side.get(e.get("actor")) and "apos" in e and e["t"] < 60]}


def one(sid):
    f = ingest.OUT / f"{sid}.v{ingest.VERSION}.pkl"
    return [facts(r) for r in pickle.loads(f.read_bytes())] if f.exists() else []


def order():
    """Series by date, oldest first."""
    at = {}
    for g in ingest.valid_games().values():
        at[g["series_id"]] = min(at.get(g["series_id"], "9"), g["started_at"])
    return sorted(at, key=at.get)


def features():
    ids = order()
    with ProcessPoolExecutor(8) as pool:
        out = [r for v in pool.map(one, ids, chunksize=4) for r in v]
    (D / "tactics.pkl").write_bytes(pickle.dumps(out, 5))
    print(len(out), "rounds,", sum(r["plant"] is not None for r in out), "planted")


def occupancy(X, marks, width=6.0):
    """How crowded each landmark is. The order of players does not matter, and the fallen count for nothing."""
    d = ((X[:, :, None] - marks[None, None]) ** 2).sum(-1)
    return np.nansum(np.exp(-d / (2 * width * width)), 1)


def look(f, t, marks):
    """What the reader knows t seconds into a round: where attackers are, where they were, where they used abilities."""
    now, was = f["path"][int(t) - 1], f["path"][max(0, int(t) - 9)]
    c = np.array([x[1:] for x in f["casts"] if x[0] <= t] or [(np.nan, np.nan)], float)
    return np.r_[t, occupancy(now[None], marks)[0], occupancy(was[None], marks)[0], occupancy(c[None], marks)[0]]


def samples(R, marks, step=5):
    X, y, sid, when = [], [], [], []
    for f in R:
        if f["site"] is None:
            continue
        for t in range(10, int(min(f["plant"] - 2, 75)), step):
            X.append(look(f, t, marks))
            y.append(f["site"])
            sid.append(f["sid"])
            when.append(t)
    return np.array(X, "f4"), np.array(y), np.array(sid), np.array(when)


def reader(X, y):
    from sklearn.ensemble import HistGradientBoostingClassifier
    return HistGradientBoostingClassifier(max_iter=160, learning_rate=.05, max_leaf_nodes=12, l2_regularization=5, min_samples_leaf=60, random_state=0).fit(X, y)


def fold(sid):
    return zlib.crc32(str(sid).encode()) % FOLDS


def centres(S, k):
    from scipy.cluster.vq import kmeans2
    c = min((kmeans2(S, k, minit="++", seed=s)[0] for s in range(20)), key=lambda c: ((S[:, None] - c) ** 2).sum(-1).min(1).sum())
    return c[np.argsort(c[:, 1])]


def learn(name):
    from sklearn.cluster import KMeans
    from sklearn.metrics import adjusted_rand_score, log_loss
    from threadpoolctl import threadpool_limits
    with threadpool_limits(1):
        R = [f for f in pickle.loads((D / "tactics.pkl").read_bytes()) if f["map"] == name]
        when = {s: i for i, s in enumerate(order())}
        sids = sorted({f["sid"] for f in R}, key=when.get)
        early = set(sids[:int(len(sids) * CUT)])
        k = 3 if name in ("haven", "lotus") else 2
        sites = centres(np.array([f["spot"] for f in R if f["spot"]]), k)
        for f in R:
            f["site"] = None if not f["spot"] else int(((sites - f["spot"]) ** 2).sum(1).argmin())
        pts = np.concatenate([f["path"][14:30:5].reshape(-1, 2) for f in R if f["sid"] in early])
        pts = pts[~np.isnan(pts[:, 0])]
        marks = KMeans(24, n_init=4, random_state=0).fit(pts[::max(1, len(pts) // 20000)]).cluster_centers_
        X, y, sid, t = samples(R, marks)
        e = np.isin(sid, list(early))
        p, prior = reader(X[e], y[e]).predict_proba(X[~e]), np.bincount(y[e], minlength=k) / e.sum()
        late, tl, sure = y[~e], t[~e], p.max(1) >= SURE
        test = {int(u): [int((tl == u).sum()), float((late[tl == u] == prior.argmax()).mean()), float((p[tl == u].argmax(1) == late[tl == u]).mean()), int((sure & (tl == u)).sum()), float((p.argmax(1) == late)[sure & (tl == u)].mean()) if (sure & (tl == u)).any() else None] for u in (10, 20, 30, 40)}
        bins = [[round(float(p.max(1)[m].mean()), 3), round(float((p.argmax(1) == late)[m].mean()), 3), int(m.sum())] for a, b in ((.3, .5), (.5, .6), (.6, .7), (.7, .8), (.8, .9), (.9, 1.01)) if (m := (p.max(1) >= a) & (p.max(1) < b)).sum() > 30]
        models = [reader(X[[fold(s) != q for s in sid]], y[[fold(s) != q for s in sid]]) for q in range(FOLDS)]

        # openings: the shapes attackers take at 20 s with everyone alive
        Q = [f for f in R if f["A"][20] is not None and not np.isnan(f["A"][20]).any()]
        Z = occupancy(np.stack([f["A"][20] for f in Q]), marks)
        half = np.array([fold(f["sid"]) % 2 for f in Q])
        cut = lambda M, n, s: KMeans(n, n_init=8, random_state=s).fit(M)
        steady = {n: float(np.mean([adjusted_rand_score(cut(Z[half == 0], n, s).predict(Z), cut(Z[half == 1], n, s + 9).predict(Z)) for s in range(3)])) for n in (5, 6, 7, 8)}
        n = max(steady, key=steady.get)
        km = cut(Z, n, 0)
        rank = np.argsort(-np.bincount(km.labels_, minlength=n))
        c = km.cluster_centers_[rank]
        shapes = []
        for q in range(n):  # shown by a real round nearest to the middle of the group
            f = Q[int(((Z - c[q]) ** 2).sum(1).argmin())]
            shapes.append(np.round(f["A"][20].astype(float), 1).tolist())
        return name, {"sites": sites, "marks": marks, "models": models, "openings": c, "shapes": shapes}, {"series": len(sids), "test": test, "calibration": bins, "steady": steady, "late_log_loss": [float(log_loss(late, np.tile(prior, (len(late), 1)), labels=range(k))), float(log_loss(late, p, labels=range(k)))]}


def train():
    maps = sorted({f["map"] for f in pickle.loads((D / "tactics.pkl").read_bytes())} - {"summit"})  # too few rounds there
    with ProcessPoolExecutor(6) as pool:
        out = list(pool.map(learn, maps))
    MODEL.write_bytes(pickle.dumps({m: x for m, x, _ in out}, 5))
    REPORT.write_text(json.dumps({m: x for m, _, x in out}, indent=1), encoding="utf-8")
    print("later matches only: seconds, rounds, always the usual site, reader; when sure: share of rounds, right")
    for u in (10, 20, 30, 40):
        v = [x["test"][u] for *_, x in out]
        n, s = sum(a[0] for a in v), sum(a[3] for a in v)
        print(f"{u:3} {n:6} {sum(a[0] * a[1] for a in v) / n:.3f} {sum(a[0] * a[2] for a in v) / n:.3f}   {s / n:.2f} {sum(a[3] * (a[4] or 0) for a in v) / max(1, s):.3f}")
    for m, _, x in out:
        print(f"{m:9}", "openings", {k: round(v, 2) for k, v in x["steady"].items()}, "said and true", [(a, b) for a, b, _ in x["calibration"]])


_model = None


def model():
    global _model
    if _model is None:
        _model = pickle.loads(MODEL.read_bytes()) if MODEL.exists() else {}
    return _model


def read(r, f=None):
    """Chance of each plant area every 2 s, as the reader sees it from the attackers alone."""
    M = model().get(r["map"])
    if not M:
        return None
    f = f or facts(r)
    # A conditional site classifier has no "no plant" class.
    if f["plant"] is None:
        return None
    T = np.arange(10, int(min(f["plant"] or f["end"], f["end"], 75)), 2)
    return (T, M["models"][fold(r["series"])].predict_proba(np.array([look(f, t, M["marks"]) for t in T], "f4"))) if len(T) else None


def shape(B, S):
    """How a side is spread: how many stand nearest to each plant area, within 24 m of it. The rest are in between."""
    d = np.linalg.norm(B[:, None] - S[None], axis=-1)
    return np.bincount(d.argmin(1)[d.min(1) <= 24], minlength=len(S)).tolist()


def ground(r, f, S, state_at):
    """What follows from positions and the plant areas S alone. The learned reader is not needed here."""
    out, info = [], {}
    P, stop = f["path"], min(f["plant"] or f["end"], f["end"])
    place = lambda X: [round(float(v), 2) for v in np.nanmean(X, 0)] if not np.isnan(X).all() else None
    add = lambda s, name, yes, t, at: out.append((s, name, bool(yes), state_at(t), round(float(t), 2), at, None))
    with np.errstate(invalid="ignore"):
        on = (np.linalg.norm(P[:, :, None] - S[None, None], axis=-1) <= NEAR).sum(1)  # seconds, plant areas
    hit = next((i for i in range(len(P)) if i + 1 < stop and on[i].max() >= 3), None)
    if f["end"] > 21:  # priced from the odds at 20 s: those who got there are the ones who survived the way
        add("att", "rush", hit is not None and hit + 1 <= 20, 20, place(P[19]))
    if hit is not None:
        t, first = hit + 1, int(on[hit].argmax())
        X = P[max(0, hit - 4)]
        X = X[~np.isnan(X[:, 0])]
        if len(X) >= 4:  # two groups, each out of reach of the other, closing in on one area
            X = X[np.linalg.norm(X - S[first], axis=1) < 45]
            two = False
            if len(X) >= 3:
                g, todo = [], set(range(len(X)))
                near = gaps(X) <= 15
                while todo:
                    seen, queue = set(), [todo.pop()]
                    while queue:
                        a = queue.pop()
                        seen.add(a)
                        nxt = {b for b in todo if near[a, b]}
                        todo -= nxt
                        queue += nxt
                    g.append(X[list(seen)].mean(0) - S[first])
                ang = [np.arctan2(v[1], v[0]) for v in g]
                two = any(abs((a - b + np.pi) % (2 * np.pi) - np.pi) > np.pi / 3 for a in ang for b in ang)
            add("att", "split_hit", two, t, [round(float(v), 2) for v in S[first]])
    B = f["B"][15]
    if B is not None and not np.isnan(B).any():
        d = np.linalg.norm(B[:, None] - S[None], axis=-1)
        bare = int(d.min(0).argmax())
        add("def", "empty_site_15", d.min(0).max() > 30, 15, [round(float(v), 2) for v in S[bare]])
    B = f["B"][20]
    if B is not None and not np.isnan(B).any():
        info["setup"] = shape(B, S)
    return out, info


def scan(r, state_at):
    """Tactics as yes or no with the moment they were chosen, in the same form as the other decisions."""
    M = model().get(r["map"])
    if not M:
        return [], {}
    f, S = facts(r), M["sites"]
    (out, info), P = ground(r, f, S, state_at), f["path"]
    stop = min(f["plant"] or f["end"], f["end"])
    place = lambda X: [round(float(v), 2) for v in np.nanmean(X, 0)] if not np.isnan(X).all() else None
    add = lambda s, name, yes, t, at: out.append((s, name, bool(yes), state_at(t), round(float(t), 2), at, None))
    q = read(r, f)
    if q:
        T, p = q
        i = int(np.searchsorted(T, 20))
        if i < len(T) and T[i] == 20 and stop > 22:
            add("att", "readable_20", p[i].max() >= SURE, 20, place(P[19]))
        if f["spot"]:
            site = int(((S - f["spot"]) ** 2).sum(1).argmin())
            clear = p[:, site] >= SURE
            k = len(T) - int(np.argmin(clear[::-1])) if not clear.all() else 0
            info |= {"site": site, "known": int(T[k]) if k < len(T) else None, "plant": round(f["plant"], 1)}
    A = f["A"][20]
    if A is not None and not np.isnan(A).any():
        info["open"] = int(((M["openings"] - occupancy(A[None], M["marks"])) ** 2).sum(1).argmin())
    return out, info


if __name__ == "__main__":
    {"features": features, "train": train}[sys.argv[1]]()
