"""What a player did in each round beyond moving the odds: the ideas behind HLTV 3.0 and the VLR rating, plus support work.

Own formulas on our own data; no numbers are taken from either site.
Usage: python plays.py build | test
"""
import json
import pickle
import sys
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor

import numpy as np

import ingest
import rating
import utility
import winprob
from export_round import TRADE

OUT = ingest.ROOT / ".derived" / "plays.pkl"
REPORT = ingest.ROOT / ".derived" / "plays_report.json"
# kills and deaths are priced by how hard the duel was; "chip" is damage on enemies somebody else finished
PARTS = ("kill", "death", "multi", "chip", "fight_assist", "utility_assist", "trade", "traded", "utility_damage", "objective", "kast", "clutch")
SUPPORT = ("chip", "fight_assist", "utility_assist", "trade", "traded", "utility_damage", "objective")


def price(r, beta):
    """Chance that the killer's side wins this duel, from the two loadouts (log ratio) and the side."""
    return lambda a, v: 1 / (1 + np.exp(-(beta[0] * edge(r, a, v) + beta[1] * (1 if r["players"][a]["team"] == r["att"] else -1))))


def edge(r, a, v):
    x = lambda p: np.log(max(200, r["players"][p]["loadout"]))
    return x(a) - x(v)


def load(sid):
    path = ingest.OUT / f"{sid}.v{ingest.VERSION}.pkl"
    return pickle.loads(path.read_bytes()) if path.exists() else []


def foes(r, e):
    P = r["players"]
    return e.get("actor") in P and e.get("target") in P and P[e["actor"]]["team"] != P[e["target"]]["team"]


def duels(sid):
    return [(edge(r, e["actor"], e["target"]), 1 if r["players"][e["actor"]]["team"] == r["att"] else -1) for r in load(sid) for e in r["events"] if e["kind"] == "kill" and foes(r, e)]


def one(job):
    k, sid, beta = job
    rows = []
    for r in load(sid):
        P, f, hurt = r["players"], {p: dict.fromkeys(PARTS, 0.0) for p in r["players"]}, defaultdict(lambda: defaultdict(float))
        p_win, alive, kills, n = price(r, beta), set(P), [], defaultdict(int)
        alone = {}
        for e in r["events"]:
            a, v = e.get("actor"), e.get("target")
            if e["kind"] == "damage" and foes(r, e):
                hurt[v][a] += e.get("amount", 0)
                if e.get("source") not in utility.BARE:
                    f[a]["utility_damage"] += e.get("amount", 0) / 100
            elif e["kind"] == "kill" and foes(r, e):
                q = p_win(a, v)
                f[a]["kill"] += 2 * (1 - q)  # an even duel is worth 1
                f[v]["death"] -= 2 * q
                n[a] += 1
                if n[a] > 1:
                    f[a]["multi"] += 2 * (1 - q)
                for x, h in hurt.pop(v, {}).items():
                    if x != a:
                        f[x]["chip"] += h / 100
                        hurt["by"][x, v] = h
                for x in e.get("assists") or []:
                    if x in f and x != a:  # the server grants an assist without damage only for an ability that touched the fight
                        f[x]["fight_assist" if hurt["by"].get((x, v)) else "utility_assist"] += 1
                for t, killer, lost in kills:
                    if killer == v and e["t"] - t <= TRADE and P[lost]["team"] == P[a]["team"]:
                        f[a]["trade"] += 1
                        f[lost]["traded"] += 1
                kills.append((e["t"], a, v))
            elif e["kind"] in ("plant", "defuse") and a in f:
                f[a]["objective"] += 1
            if e["kind"] in ("kill", "selfkill", "teamkill"):
                alive.discard(v)
                for team in (r["att"], r["def"]):
                    left = [p for p in alive if P[p]["team"] == team]
                    if len(left) == 1 and team not in alone:
                        alone[team] = (left[0], len(alive) - 1)
            elif e["kind"] == "revive" and v in f:
                alive.add(v)
        for v, by in hurt.items():
            if v != "by":
                for x, h in by.items():
                    f[x]["chip"] += h / 100
        won = r["att"] if r["att_won"] else r["def"]
        if won in alone and alone[won][1] >= 1:
            f[alone[won][0]]["clutch"] += alone[won][1]
        for p in f:
            f[p]["kast"] = float(n[p] > 0 or f[p]["fight_assist"] + f[p]["utility_assist"] > 0 or p in alive or f[p]["traded"] > 0)
            rows.append((k, r["game"], p, P[p]["team"], *(f[p][x] for x in PARTS), float(P[p]["team"] == won)))
    return rows


def build():
    order, _ = winprob.elo_before()
    from sklearn.linear_model import LogisticRegression
    with ProcessPoolExecutor(8) as pool:
        d = np.array([x for part in pool.map(duels, order[: int(len(order) * 0.7)], chunksize=4) for x in part], float)
        # every duel is seen from both ends, so the fit needs no constant
        X = np.r_[d, -d]
        m = LogisticRegression(fit_intercept=False).fit(X, np.r_[np.ones(len(d)), np.zeros(len(d))])
        beta = tuple(float(b) for b in m.coef_[0])
        rows = [x for part in pool.map(one, [(k, s, beta) for k, s in enumerate(order)], chunksize=4) for x in part]
    old = pickle.loads(rating.ROWS.read_bytes())
    assert len(rows) == len(old) and all(a[0] == b[0] and a[1] == b[2] and a[2] == b[4] for a, b in zip(rows, old)), "row order differs from swings.pkl"
    OUT.write_bytes(pickle.dumps({"beta": beta, "rows": rows}, protocol=5))
    print("duels", len(d), "beta (log loadout ratio, attacking)", beta, "player-rounds", len(rows))
    v = np.array([r[4:] for r in rows])
    for i, x in enumerate(PARTS):
        print(f"{x:16} per 100 rounds {v[:, i].mean() * 100:7.1f}")


def features():
    t = rating.Table(pickle.loads(rating.ROWS.read_bytes()))
    rows = pickle.loads(OUT.read_bytes())["rows"]
    v = np.array([r[4:4 + len(PARTS)] for r in rows])
    names = ["swing", "kd", "damage", *PARTS]
    return t, rows, names, np.c_[t.net, t.kd, t.dmg / 100, v]


def test():
    """Does a part, known from earlier matches only, help to say who wins a later map?"""
    from sklearn.linear_model import LogisticRegression
    t, rows, names, V = features()
    cut = np.unique(t.k)[int(len(np.unique(t.k)) * 0.70)]
    early = t.k < cut
    V = np.c_[V, rating.compose(t, V, names, early)[1]]
    names = [*names, "rating"]
    prior, adj = [], V.copy()
    for j in range(V.shape[1]):
        a, _, k, _, rel, _ = rating.prior(t, V[:, j], early)
        adj[:, j] = a
        prior.append(k)
        print(f"{names[j]:16} same player, two halves r={rel:.2f}  prior rounds {k:.0f}")
    prior = np.clip(prior, 50, 5000)
    ids, inv = np.unique(t.pid, return_inverse=True)
    total, count = np.zeros((len(ids), V.shape[1])), np.zeros(len(ids))
    team, won, game = np.array([r[3] for r in rows]), np.array([r[-1] for r in rows]), np.array([r[1] for r in rows])
    X, y, when, seen = [], [], [], []
    start = np.searchsorted(t.k, np.unique(t.k), "left")
    for s, e in zip(start, [*start[1:], len(t.k)]):
        now = total[inv[s:e]] / (count[inv[s:e], None] + prior)  # nothing from this match
        for g in np.unique(game[s:e]):
            m = game[s:e] == g
            A, B = sorted(set(team[s:e][m]))
            one_, two = m & (team[s:e] == A), m & (team[s:e] == B)
            wa, wb = won[s:e][one_].sum(), won[s:e][two].sum()
            if wa == wb:
                continue
            X.append(now[one_].mean(0) - now[two].mean(0)); y.append(wa > wb); when.append(t.k[s]); seen.append(min(count[inv[s:e]][m].min(), 999))
        np.add.at(total, inv[s:e], adj[s:e])
        np.add.at(count, inv[s:e], 1)
    X, y, when, seen = np.array(X), np.array(y), np.array(when), np.array(seen)
    ok = seen >= 100
    tr, te = ok & (when < cut) , ok & (when >= cut)
    sd = X[tr].std(0)
    X = X / sd
    groups = {"swing": ["swing"], "kd": ["kd"], "kd + damage": ["kd", "damage"], "output (kill death multi)": ["kill", "death", "multi"],
              "swing + output": ["swing", "kill", "death", "multi"], "swing + support": ["swing", *SUPPORT], "output + support": ["kill", "death", "multi", *SUPPORT],
              "rating": ["rating"], "everything": ["swing", *PARTS]}
    loss, rep = {}, {"maps_train": int(tr.sum()), "maps_test": int(te.sum())}
    both = lambda M: np.r_[M, -M]
    for name, cols in groups.items():
        j = [names.index(c) for c in cols]
        # strength of the pull to zero chosen inside the early matches, by time
        mid = np.quantile(when[tr], 0.65)
        fit = lambda m, C: LogisticRegression(C=C, fit_intercept=False, max_iter=2000).fit(both(X[m][:, j]), np.r_[y[m], ~y[m]])
        ll = lambda m, M: -np.log(np.where(y[M], (q := np.clip(m.predict_proba(X[M][:, j])[:, 1], 1e-6, 1 - 1e-6)), 1 - q))
        C = min((0.0003, 0.001, 0.003, 0.01, 0.03, 0.1, 1), key=lambda C: ll(fit(tr & (when < mid), C), tr & (when >= mid)).mean())
        m = fit(tr, C)
        loss[name] = ll(m, te)
        rep[name] = {"logloss": float(loss[name].mean()), "right": float(np.mean((m.predict(X[te][:, j])) == y[te])), "C": C, "weights": {c: round(float(w), 3) for c, w in zip(cols, m.coef_[0])}}
    rng, series = np.random.default_rng(7), when[te]
    u, where = np.unique(series, return_inverse=True)
    W = np.stack([np.bincount(rng.integers(0, len(u), len(u)), minlength=len(u)) for _ in range(4000)])[:, where]
    for a, b in (("swing", "rating"), ("kd", "rating"), ("kd + damage", "rating"), ("swing", "swing + support"), ("swing", "everything"), ("swing", "swing + output"), ("kd", "swing"), ("kd + damage", "everything"), ("output (kill death multi)", "output + support")):
        d = loss[a] - loss[b]
        rep[f"gain of '{b}' over '{a}'"] = [round(float(x), 4) for x in np.percentile((W * d).sum(1) / W.sum(1), [2.5, 50, 97.5])]
    REPORT.write_text(json.dumps(rep, indent=1), encoding="utf-8")
    print(json.dumps(rep, indent=1))


if __name__ == "__main__":
    import warnings
    warnings.filterwarnings("ignore", category=FutureWarning)
    {"build": build, "test": test}[sys.argv[1]]()
