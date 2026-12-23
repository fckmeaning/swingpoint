"""Round win probability: train, test against a plain lookup table, and keep the model only if it truly wins.

Split is by series and forward in time (70 / 15 / 15), so no round leaks between sets.
Usage: python winprob.py
"""
import json
import math
import pickle
from collections import defaultdict

import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

import ingest

MODEL = ingest.ROOT / ".derived" / "winprob.pkl"
REPORT = ingest.ROOT / ".derived" / "winprob_report.json"
STEP = 5.0  # seconds between the extra states sampled through a round
NAMES = ["att", "def", "diff", "att_hp", "def_hp", "att_load", "def_load", "planted", "left", "defused", "elo"]
FUSE, DEFUSE = 45.0, 7.0  # seconds from plant to explosion, and to defuse; a defuse stopped halfway resumes there


def need(s):
    """Seconds on the spike that a defuse started now would take."""
    return DEFUSE / 2 if s.get("half") else DEFUSE


def too_late(s):
    """Nobody can finish a defuse any more. A state from a feed without defuse events cannot tell."""
    if s["plant"] is None or "defuse" not in s:
        return False
    begin = s["defuse"] if s["defuse"] is not None else s["t"]
    return begin + need(s) > s["plant"] + FUSE + .25  # the feed's clock is not exact


def features(s, elo):
    """One game state as numbers. `left` is seconds left on the clock that matters right now, `defused` how far a running defuse is."""
    planted = s["plant"] is not None and s["t"] >= s["plant"]
    left = 45 - (s["t"] - s["plant"]) if planted else 100 - s["t"]
    return [s["att"], s["def"], s["att"] - s["def"], s["att_hp"] / 100, s["def_hp"] / 100, s["att_load"] / 1000,
            s["def_load"] / 1000, float(planted), min(100.0, max(0.0, left)),
            0.0 if s.get("defuse") is None else min(1.0, max(0.0, 1 - (need(s) - (s["t"] - s["defuse"])) / DEFUSE)), elo / 400]


def states(r):
    """States around each change plus a regular time grid. Terminal events are left out: they give the answer away."""
    out, last, end = [r["start"]], r["start"], r["win"]["t"]
    marks = [e for e in r["events"] if e["kind"] in ("kill", "selfkill", "teamkill", "revive", "plant", "damage", "defuse_start", "defuse_stop")]
    tick = STEP
    for e in marks:
        while tick < e["t"]:
            out.append({**last, "t": tick})
            tick += STEP
        if e["kind"] != "damage":
            out.append(e["before"])
            out.append(e["after"])
        last = e["after"]
    while tick < end:
        out.append({**last, "t": tick})
        tick += STEP
    over = lambda s: "final" in s or s["def"] == 0 or (s["att"] == 0 and s["plant"] is None)
    return [s for s in out if not over(s)]


PACE = 120  # how far one match moves a team's strength


def elo_before(exclude=()):
    """Team strength before every series, from earlier results only. Everybody starts at 0 and nobody plays 800 matches here,
    so the pace matters more than the start: on held-out matches 120 beat 60, and special rules for new teams added nothing to it."""
    games = defaultdict(list)
    for g in ingest.valid_games().values():
        games[g["series_id"]].append(g)
    order = sorted(games, key=lambda s: min(g["started_at"] for g in games[s]))
    rating, before = defaultdict(float), {}
    for sid in order:
        a, b = games[sid][0]["team1_id"], games[sid][0]["team2_id"]
        before[sid] = {a: rating[a], b: rating[b]}
        # A held-out outcome must not enter later training rows through Elo.
        if sid in exclude:
            continue
        won = total = 0
        for g in games[sid]:
            for side in ("1", "2"):
                n = int(g[f"team{side}_score"])
                total += n
                won += n if g[f"team{side}_id"] == a else 0
        if total:
            step = PACE * (won / total - 1 / (1 + 10 ** ((rating[b] - rating[a]) / 400)))
            rating[a] += step
            rating[b] -= step
    return order, before


def load():
    order, elo = elo_before()
    rows = []
    for k, sid in enumerate(order):
        path = ingest.OUT / f"{sid}.v{ingest.VERSION}.pkl"
        if not path.exists():
            continue
        for r in pickle.loads(path.read_bytes()):
            diff = elo[sid].get(r["att"], 0) - elo[sid].get(r["def"], 0)
            st = states(r)
            for s in st:
                rows.append((k, sid, r["map"], float(r["att_won"]), 1 / len(st), features(s, diff), r["att"]))
    return order, rows


def logloss(y, p):
    p = np.clip(p, 1e-4, 1 - 1e-4)
    return -(y * np.log(p) + (1 - y) * np.log(1 - p))


class Table:
    """Smoothed historical win rate by players alive, spike state and time: the thing a model has to beat."""

    def key(self, X):
        return [(int(x[0]), int(x[1]), int(x[7]), int(x[8] // (15 if x[7] else 25))) for x in X]

    def fit(self, X, y, w):
        self.base = float(np.average(y, weights=w))
        self.cells = defaultdict(lambda: [0.0, 0.0])
        coarse = defaultdict(lambda: [0.0, 0.0])
        for k, yy, ww in zip(self.key(X), y, w):
            for d, kk in ((self.cells, k), (coarse, k[:3])):
                d[kk][0] += yy * ww
                d[kk][1] += ww
        self.coarse = {k: (a + 2 * self.base) / (n + 2) for k, (a, n) in coarse.items()}
        self.cells = {k: (a + 5 * self.coarse[k[:3]]) / (n + 5) for k, (a, n) in self.cells.items()}
        return self

    def predict(self, X):
        return np.array([self.cells.get(k, self.coarse.get(k[:3], self.base)) for k in self.key(X)])


def monotone(clf, X):
    return clf.predict_proba(X)[:, 1]


def ece(y, p, w, bins=15):
    idx, total, out = np.minimum((p * bins).astype(int), bins - 1), w.sum(), 0.0
    for b in range(bins):
        m = idx == b
        if m.any():
            out += w[m].sum() / total * abs(np.average(y[m], weights=w[m]) - np.average(p[m], weights=w[m]))
    return float(out)


SIGNS = [1, -1, 1, 1, -1, 1, -1, 0, 0, -1, 1]


def tree(leaves=15, lr=.08, iters=150):
    return HistGradientBoostingClassifier(
        learning_rate=lr, max_iter=iters, max_leaf_nodes=leaves, min_samples_leaf=200,
        l2_regularization=5., monotonic_cst=SIGNS, early_stopping=False, random_state=7)


def fold_strengths(sids, attackers, excluded):
    """Rebuild the pre-match feature with no updates from this test fold."""
    _, before = elo_before(exclude=excluded)
    differences = {}
    for sid, teams in before.items():
        (a, ra), (b, rb) = teams.items()
        differences[sid,a] = (ra-rb)/400
        differences[sid,b] = (rb-ra)/400
    return np.fromiter((differences.get((s,a),0.) for s,a in zip(sids,attackers)),
                       dtype=float,count=len(sids))


def crossfit(sids, X, y, weights, attackers=None):
    """A fixed estimator avoids selecting a model on the held-out outcomes."""
    unique, inverse = np.unique(sids, return_inverse=True)
    count = min(5, len(unique))
    if count < 2:
        raise ValueError("Need at least two matches for held-out odds")
    folds = inverse % count
    models, predicted = [], np.empty(len(y))
    for i in range(count):
        train = folds != i
        if len(unique)>=10 and train.sum()>=400 and np.unique(y[train]).size==2:
            training = X[train]
            if attackers is not None:
                training[:,-1] = fold_strengths(sids[train],attackers[train],set(unique[i::count]))
            model = tree().fit(training, y[train], sample_weight=weights[train])
            del training
            predicted[~train] = monotone(model,X[~train])
        else:
            model = Table().fit(X[train], y[train], weights[train])
            predicted[~train] = model.predict(X[~train])
        models.append(model)
    return ({str(s): models[i % count] for i,s in enumerate(unique)}, predicted)


def accuracy(sids, y, p, weights, model):
    from scipy.stats import t
    unique, groups = np.unique(sids, return_inverse=True)
    result = dict(matches=len(unique), rounds=round(float(weights.sum())), model=model)
    for name, values in [('accuracy',(p >= .5) == y), ('brier',(p-y)**2)]:
        avg = float(np.average(values, weights=weights))
        g = np.bincount(groups, weights*(values-avg))
        half = float(t.ppf(.975,len(g)-1)*np.linalg.norm(g)*np.sqrt(len(g)/(len(g)-1))/weights.sum())
        result[name] = dict(value=avg, low=max(0,avg-half), high=min(1,avg+half))
    return result


def main():
    order, rows = load()
    k = np.array([r[0] for r in rows])
    sid = np.array([r[1] for r in rows])
    y, w = np.array([r[3] for r in rows]), np.array([r[4] for r in rows])
    X = np.array([r[5] for r in rows], dtype=float)
    attackers = np.array([r[6] for r in rows],dtype=object)
    del rows
    held, pred = crossfit(sid, X, y, w, attackers)
    del attackers
    kinds = {"table" if isinstance(m, Table) else "trees" for m in held.values()}
    summary = accuracy(sid, y, pred, w, "out-of-fold " + " + ".join(sorted(kinds)))
    target = ingest.ROOT / "public" / "data" / "accuracy.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(summary), encoding="utf-8")
    present = np.unique(k)
    c1, c2 = present[int(len(present) * 0.70)], present[int(len(present) * 0.85)]
    tr, va, te = k < c1, (k >= c1) & (k < c2), k >= c2
    # The separate upload-model validation needs both outcomes in its training split.
    if kinds == {"table"} or np.unique(y[tr]).size < 2:
        model = Table().fit(X,y,w)
        MODEL.parent.mkdir(parents=True, exist_ok=True)
        MODEL.write_bytes(pickle.dumps(dict(held=held,kind="table",trees=None,cal=None,table=model)))
        REPORT.write_text(json.dumps(dict(shipped="table",season=summary)),encoding="utf-8")
        return
    print("states", len(X), "series train/val/test", *(len(np.unique(k[m])) for m in (tr, va, te)), "rounds", round(w.sum()))

    table = Table().fit(X[tr], y[tr], w[tr])
    logit = make_pipeline(StandardScaler(), LogisticRegression(max_iter=2000))
    logit.fit(X[tr], y[tr], logisticregression__sample_weight=w[tr])
    # More attackers, health, money or strength can never lower the attackers' chance.
    best = None
    for leaves in (7, 15, 31):
        for lr in (0.03, 0.08):
            for iters in (150, 300, 600):
                clf = tree(leaves,lr,iters)
                clf.fit(X[tr], y[tr], sample_weight=w[tr])
                score = np.average(logloss(y[va], monotone(clf, X[va])), weights=w[va])
                if best is None or score < best[0]:
                    best = (score, clf, {"leaves": leaves, "lr": lr, "iters": iters})
    trees = best[1]
    preds = {"table": table.predict(X), "logistic": monotone(logit, X), "trees": monotone(trees, X)}

    # Recalibrate only if cross-checking inside the validation set says it helps.
    cal = None
    # Missing series can leave only even or odd indices. Split the matches
    # actually present, and skip calibration if one side would be empty.
    validation = np.unique(k[va])
    halves = [np.isin(k,validation[i::2]) for i in range(2)]
    gain = 0.0
    for a, b in (halves, halves[::-1]) if len(validation)>1 else ():
        iso = IsotonicRegression(out_of_bounds="clip", y_min=0.005, y_max=0.995).fit(preds["trees"][a], y[a], sample_weight=w[a])
        gain += np.sum(w[b] * (logloss(y[b], preds["trees"][b]) - logloss(y[b], iso.predict(preds["trees"][b]))))
    if gain > 0:
        cal = IsotonicRegression(out_of_bounds="clip", y_min=0.005, y_max=0.995).fit(preds["trees"][va], y[va], sample_weight=w[va])
        preds["trees"] = cal.predict(preds["trees"])

    rng = np.random.default_rng(7)
    ids = np.unique(sid[te])
    report = {"split": {"train_series": int(len(np.unique(k[tr]))), "val_series": int(len(np.unique(k[va]))), "test_series": int(len(ids)),
                        "test_rounds": int(round(w[te].sum()))}, "trees_params": best[2], "calibrated": cal is not None, "test": {}}
    for n, p in preds.items():
        report["test"][n] = {"logloss": float(np.average(logloss(y[te], p[te]), weights=w[te])),
                             "brier": float(np.average((y[te] - p[te]) ** 2, weights=w[te])), "ece": ece(y[te], p[te], w[te])}
    for other in ("table", "logistic"):
        d = logloss(y[te], preds[other][te]) - logloss(y[te], preds["trees"][te])
        num = np.array([np.sum((d * w[te])[sid[te] == s]) for s in ids])
        den = np.array([np.sum(w[te][sid[te] == s]) for s in ids])
        pick = rng.integers(0, len(ids), (4000, len(ids)))
        boots = num[pick].sum(1) / den[pick].sum(1)
        report[f"gain_over_{other}"] = {"mean": float(num.sum() / den.sum()), "ci95": [float(v) for v in np.percentile(boots, [2.5, 97.5])]}
    bins = []
    p = preds["trees"][te]
    for b in range(10):
        m = (p >= b / 10) & (p < (b + 1) / 10 if b < 9 else p <= 1)
        if m.any():
            bins.append({"said": float(np.average(p[m], weights=w[te][m])), "was": float(np.average(y[te][m], weights=w[te][m])), "rounds": float(w[te][m].sum())})
    report["reliability"] = bins
    won = report["gain_over_table"]["ci95"][0] > 0
    report["shipped"] = "trees" if won else "table"
    MODEL.write_bytes(pickle.dumps({"held": held, "kind": report["shipped"], "trees": trees, "cal": cal, "table": table}))
    REPORT.write_text(json.dumps(report, indent=1), encoding="utf-8")
    print(json.dumps(report, indent=1))


from functools import lru_cache


@lru_cache(maxsize=1)
def saved():
    return pickle.loads(MODEL.read_bytes())


class Odds:
    """The shipped model: attackers' chance for a state, exact once the round is decided."""

    def __init__(self, sid=None, *, upload=False):
        m = saved()
        if sid is not None and (not upload or str(sid) in m["held"]):
            model = m["held"][str(sid)]
            if isinstance(model, Table):
                self.kind, self.table = "table", model
            else:
                self.kind, self.trees, self.cal = "trees", model, None
            return
        self.kind, self.trees, self.cal, self.table = m["kind"], m["trees"], m["cal"], m["table"]

    def many(self, sts, elo=0.0):
        if not len(sts):
            return np.empty(0)
        X = np.array([features(s, elo) for s in sts], dtype=float)
        p = self.table.predict(X) if self.kind == "table" else monotone(self.trees, X)
        if self.kind == "trees" and self.cal is not None:
            p = self.cal.predict(p)
        for i, s in enumerate(sts):
            if "final" in s:
                p[i] = s["final"]
            elif s["def"] == 0 or too_late(s):
                p[i] = 1.0
            elif s["att"] == 0 and s["plant"] is None:
                p[i] = 0.0
        return p


if __name__ == "__main__":
    import winprob  # pickle under the module's real name, not __main__
    winprob.main()
