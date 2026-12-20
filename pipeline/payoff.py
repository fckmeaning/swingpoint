"""Value an ability has put into the round that the scoreboard cannot see yet.

The odds model knows players alive, health, money, spike, time and team strength. If recent utility carries value that only
turns into kills later, teams with recent utility must win more often than those odds say. We add counts of each side's
recent casts by family and age on top of out-of-fold odds and test on unseen, later series.

Rule fixed before running: a coefficient earns credit only if it survives a 5% false-discovery cut (two-sided, clustered by
series) AND the whole addition lowers log loss on the unseen series with a 95% interval above zero.
"""
import json
import pickle

import numpy as np
from concurrent.futures import ProcessPoolExecutor
from scipy import optimize, sparse
from scipy.stats import norm
from sklearn.ensemble import HistGradientBoostingClassifier

import ingest
import winprob
from utility import FAMILY, KIND, boot

REPORT = ingest.ROOT / ".derived" / "payoff_report.json"
MODEL = ingest.ROOT / ".derived" / "payoff.pkl"
AGES = (0, 5, 15, 30, 999)
NAMES = [(s, f, a) for s in ("att", "def") for f in FAMILY for a in range(4)]
COL = {n: i for i, n in enumerate(NAMES)}


def counts(r, t):
    """Casts so far, by side, family and age. A cast at exactly t is not yet on the board."""
    v = np.zeros(len(NAMES), "f4")
    for e in r["events"]:
        if e["t"] >= t:
            break
        if e["kind"] == "ability" and e["ability"] in KIND and e["actor"] in r["players"]:
            age = t - e["t"]
            a = next(i for i in range(4) if age < AGES[i + 1])
            v[COL["att" if r["players"][e["actor"]]["team"] == r["att"] else "def", KIND[e["ability"]], a]] += 1
    return v


def one(job):
    k, sid, elo = job
    path = ingest.OUT / f"{sid}.v{ingest.VERSION}.pkl"
    out = []
    if path.exists():
        for r in pickle.loads(path.read_bytes()):
            diff, held, grid = elo.get(r["att"], 0) - elo.get(r["def"], 0), r["start"], []
            ev, i = r["events"], 0
            for t in np.arange(5.0, r["win"]["t"], 5.0):
                while i < len(ev) and ev[i]["t"] < t:
                    held = ev[i]["after"]
                    i += 1
                if held["def"] == 0 or (held["att"] == 0 and held["plant"] is None):
                    break
                grid.append((winprob.features({**held, "t": float(t)}, diff), counts(r, t)))
            out += [(k, float(r["att_won"]), 1 / len(grid), x, c) for x, c in grid]
    return out


def logit(p):
    p = np.clip(p, 1e-3, 1 - 1e-3)
    return np.log(p / (1 - p))


def main():
    order, elo = winprob.elo_before()
    with ProcessPoolExecutor(10) as pool:
        rows = [x for part in pool.map(one, [(k, s, elo[s]) for k, s in enumerate(order)], chunksize=8) for x in part]
    k, y, w = (np.array([r[i] for r in rows]) for i in range(3))
    X, U = np.array([r[3] for r in rows]), np.array([r[4] for r in rows])
    present = np.unique(k)
    c1, c2 = present[int(len(present) * 0.70)], present[int(len(present) * 0.85)]
    dev, te = k < c2, k >= c2
    P = json.loads(winprob.REPORT.read_text())["trees_params"]
    signs = [1, -1, 1, 1, -1, 1, -1, 0, 0, 1]
    make = lambda: HistGradientBoostingClassifier(learning_rate=P["lr"], max_iter=P["iters"], max_leaf_nodes=P["leaves"], min_samples_leaf=200,
                                                 l2_regularization=5.0, monotonic_cst=signs, early_stopping=False, random_state=7)
    off = np.zeros(len(y))
    for f in range(5):  # odds for a round never come from a model that saw its series
        hold = dev & (k % 5 == f)
        off[hold] = logit(make().fit(X[dev & ~hold], y[dev & ~hold], sample_weight=w[dev & ~hold]).predict_proba(X[hold])[:, 1])
    off[te] = logit(make().fit(X[dev], y[dev], sample_weight=w[dev]).predict_proba(X[te])[:, 1])

    def fit(m, lam, cols):
        A, o, yy, ww = np.c_[np.ones(m.sum()), off[m], U[m][:, cols]].astype("f8"), off[m], y[m], w[m]
        pen = np.r_[0, 0, np.full(len(cols), lam)]

        def f(b):
            z = o + A @ b
            return (ww * (np.logaddexp(0, z) - yy * z)).sum() + 0.5 * (pen * b * b).sum(), A.T @ (ww * (1 / (1 + np.exp(-z)) - yy)) + pen * b

        return optimize.minimize(f, np.zeros(A.shape[1]), jac=True, method="L-BFGS-B", options={"maxiter": 500}).x

    def loss(m, b, cols):
        z = off[m] + np.c_[np.ones(m.sum()), off[m], U[m][:, cols]] @ b
        return np.logaddexp(0, z) - y[m] * z

    every = list(range(len(NAMES)))
    tr, va = k < c1, (k >= c1) & (k < c2)
    lam = min((float(np.average(loss(va, fit(tr, l, every), every), weights=w[va])), l) for l in (1.0, 10.0, 50.0, 200.0, 1000.0))[1]
    b, b0 = fit(dev, lam, every), fit(dev, lam, [])
    A = np.c_[np.ones(dev.sum()), off[dev], U[dev]].astype("f8")
    p = 1 / (1 + np.exp(-(off[dev] + A @ b)))
    H = (A * (w[dev] * p * (1 - p))[:, None]).T @ A + np.diag(np.r_[1e-6, 1e-6, np.full(len(every), lam)])
    S = sparse.csr_matrix((np.ones(dev.sum()), (k[dev], np.arange(dev.sum()))))
    g = S @ (A * (w[dev] * (y[dev] - p))[:, None])
    C = np.linalg.inv(H) @ (g.T @ g) @ np.linalg.inv(H)
    se = np.sqrt(np.diag(C))[2:]
    z = b[2:] / se
    pv = 2 * norm.sf(abs(z))
    rank = np.argsort(pv)
    ok = pv[rank] <= 0.05 * np.arange(1, len(pv) + 1) / len(pv)
    kept = set(rank[: ok.nonzero()[0].max() + 1]) if ok.any() else set()
    d = (loss(te, b0, []) - loss(te, b, every)) * w[te]
    per = np.unique(k[te], return_inverse=True)[1]
    num, den = np.bincount(per, d), np.bincount(per, w[te])
    pick = np.random.default_rng(7).integers(0, len(num), (4000, len(num)))
    bs = num[pick].sum(1) / den[pick].sum(1)
    gain = {"mean": float(num.sum() / den.sum()), "ci95": [float(v) for v in np.percentile(bs, [2.5, 97.5])]}
    # Same coefficients refitted on the unseen series alone: do signs and sizes agree?
    bt = fit(te, lam, every)[2:]
    cells = [{"side": n[0], "family": n[1], "age": n[2], "coef": float(b[2 + i]), "z": float(z[i]), "test_coef": float(bt[i]), "kept": i in kept,
              "casts": int(U[:, i].sum())} for i, n in enumerate(NAMES)]
    passed = gain["ci95"][0] > 0
    report = {"states": len(y), "lambda": lam, "test_gain": gain, "passed": passed, "cells_tested": len(cells), "cells_kept": len(kept),
              "kept_same_sign_on_test": sum(c["kept"] and c["coef"] * c["test_coef"] > 0 for c in cells), "cells": cells}
    REPORT.write_text(json.dumps(report, indent=1), encoding="utf-8")
    MODEL.write_bytes(pickle.dumps({(c["side"], c["family"], c["age"]): c["coef"] for c in cells if c["kept"] and passed}))
    print(json.dumps({x: v for x, v in report.items() if x != "cells"}, indent=1))
    for c in sorted(cells, key=lambda c: -abs(c["z"]))[:30]:
        print("*" if c["kept"] else " ", f'{c["side"]} {c["family"]:16} {AGES[c["age"]]:>2}-{AGES[c["age"] + 1]:<3}s  at 50%: {25 * c["coef"]:+.1f} pts  z={c["z"]:+.1f}  unseen {25 * c["test_coef"]:+.1f}')


if __name__ == "__main__":
    main()
