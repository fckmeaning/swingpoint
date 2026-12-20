"""Player rating: seven sub-ratings against players of the same role, with the uncertainty shown.

Ideas from HLTV 3.0 (duels priced by economy, swing, multi-kills, KAST) and VLR (damage that did not end in the own kill),
plus a support part neither has. The weights are a stated choice: on later maps no set of weights was measurably better.

Odds here ignore team strength, so playing for a strong team neither costs nor earns anything by itself.
Usage: python rating.py swings | fit
"""
import json
import pickle
import sys
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor

import numpy as np

import csv

import export_round
import ingest
import winprob

ROWS = ingest.ROOT / ".derived" / "swings.pkl"
OUT = ingest.ROOT / "public" / "data" / "ratings.json"
REPORT = ingest.ROOT / ".derived" / "rating_report.json"
PARTS = ("duel", "damage", "utility", "assist", "trade", "objective", "death")
ROLE = {a: r for r, names in {
    "Duelist": ("jett", "raze", "reyna", "phoenix", "yoru", "neon", "iso", "waylay"), "Initiator": ("sova", "breach", "skye", "kay/o", "fade", "gekko", "tejo"),
    "Controller": ("brimstone", "viper", "omen", "astra", "harbor", "clove", "miks"), "Sentinel": ("killjoy", "cypher", "sage", "chamber", "deadlock", "vyse", "veto")}.items() for a in names}
WEIGHT = {"swing": 0.25, "support": 0.20, "kills": 0.20, "survival": 0.15, "damage": 0.10, "consistency": 0.05, "multikills": 0.05}
HELP = {"fight_assist": 1, "utility_assist": 1, "trade": 1, "traded": 0.5, "utility_damage": 0.5, "objective": 0.5}
FULL = 200  # rounds below which a rating is marked provisional


class Batch:
    """Hands back predictions made for a whole series in one go."""

    def __init__(self, odds):
        self.odds, self.want, self.have, self.i = odds, [], None, 0

    def many(self, sts, elo=0.0):
        if self.have is None:
            self.want += sts
            return np.full(len(sts), 0.5)
        out = self.have[self.i:self.i + len(sts)]
        self.i += len(sts)
        return out


_odds = None


def one(job):
    global _odds
    from threadpoolctl import threadpool_limits
    k, sid = job
    path = ingest.OUT / f"{sid}.v{ingest.VERSION}.pkl"
    if not path.exists():
        return []
    _odds = _odds or winprob.Odds()
    rounds, b, rows = pickle.loads(path.read_bytes()), Batch(_odds), []
    for r in rounds:
        export_round.analyse(r, b, 0.0)
    with threadpool_limits(1):
        b.have = _odds.many(b.want, 0.0)
    for r in rounds:
        _, ev, swing, clock, y, _ = export_round.analyse(r, b, 0.0)
        kd, dmg = defaultdict(int), defaultdict(float)
        for e in ev:
            if e["kind"] == "kill":
                kd[e["actor"]] += 1
                kd[e["target"]] -= 1
            elif e["kind"] == "damage":
                dmg[e["actor"]] += e.get("amount", 0)
        for pid, p in r["players"].items():
            rows.append((k, sid, r["game"], r["map"], pid, p["name"], p["team"], p["agent"], p["team"] == r["att"], *(swing[pid][x] for x in PARTS), kd[pid], dmg[pid],
                         (p["team"] == r["att"]) == r["att_won"]))
    return rows


def swings():
    order, _ = winprob.elo_before()
    with ProcessPoolExecutor(8) as pool:
        rows = [x for part in pool.map(one, list(enumerate(order)), chunksize=4) for x in part]
    ROWS.write_bytes(pickle.dumps(rows, protocol=5))
    print("player-rounds", len(rows))


class Table:
    def __init__(self, rows):
        self.k = np.array([r[0] for r in rows])
        self.pid = np.array([r[4] for r in rows])
        self.role = np.array([ROLE.get(r[7], "Flex") for r in rows])
        self.parts = np.array([r[9:16] for r in rows], float)
        self.net = self.parts.sum(1)
        self.kd, self.dmg = np.array([r[16] for r in rows], float), np.array([r[17] for r in rows], float)
        self.names, self.team = {}, {}
        for r in rows:  # series are in time order, so the latest name and team stay
            self.names[r[4]], self.team[r[4]] = r[5], r[6]


def prior(t, value, m):
    """Rounds of evidence worth as much as knowing nothing: noise within a player over real spread between players."""
    adj = value.copy()
    mean = {}
    for role in np.unique(t.role[m]):
        q = m & (t.role == role)
        mean[role] = value[q].mean()
        adj[t.role == role] -= mean[role]
    ids, inv = np.unique(t.pid[m], return_inverse=True)
    odd = t.k[m] % 2 == 1
    n1, n0 = np.bincount(inv, odd), np.bincount(inv, ~odd)
    s1, s0 = np.bincount(inv, adj[m] * odd), np.bincount(inv, adj[m] * ~odd)
    ok = (n1 >= 60) & (n0 >= 60)
    a, b, w = s1[ok] / n1[ok], s0[ok] / n0[ok], np.minimum(n1, n0)[ok]
    cov = float(np.average((a - np.average(a, weights=w)) * (b - np.average(b, weights=w)), weights=w))  # shared part of two independent halves
    noise = float(adj[m].var())
    rel = float(np.corrcoef(a, b)[0, 1])
    return adj, mean, noise / max(cov, 1e-9), cov, rel, int(ok.sum())


def compose(t, V, names, m):
    """Sub-ratings per round in units of the real spread between players of one role, and their weighted sum. Scales come from m."""
    def unit(v):
        adj, _, _, cov, _, _ = prior(t, v, m)
        return adj / np.sqrt(max(cov, 1e-9))
    col = lambda n: V[:, names.index(n)]
    sub = {"swing": unit(col("swing")), "support": unit(sum(w * unit(col(n)) for n, w in HELP.items())), "kills": unit(col("kill")), "survival": unit(col("death")),
           "damage": unit(col("chip")), "consistency": unit(col("kast")), "multikills": unit(col("multi"))}
    return sub, sum(WEIGHT[n] * v for n, v in sub.items())


def leagues(t, rows):
    """Where each player mostly plays. Swing is zero-sum inside a match, so a rating compares a player with the own league only."""
    with open(ingest.DATA / "meta" / "series.csv", encoding="utf-8") as f:
        event = {r["series_id"]: r["event"].split(" - ")[0] for r in csv.DictReader(f)}
    n = defaultdict(lambda: defaultdict(int))
    for r in rows:
        e = event.get(r[1], "Other")
        n[r[4]][e] += 1 if e not in ("VALORANT Masters", "Game Changers Championship") else 0.001
    return {p: max(v, key=v.get) for p, v in n.items()}


def shrunk(t, adj, m, k):
    ids, inv = np.unique(t.pid[m], return_inverse=True)
    n = np.bincount(inv)
    return ids, np.bincount(inv, adj[m]) / (n + k), n


def forward(t, fit_on, check_on):
    """Error of earlier ratings against later results, the variance we claim for it, and the spread between players."""
    adj, _, k, cov, _, _ = prior(t, t.net, fit_on)
    err, var = [], []
    for p, x, c in zip(*shrunk(t, adj, fit_on, k)):
        m = check_on & (t.pid == p)
        if c >= FULL and m.sum() >= 100:
            _, inv = np.unique(t.k[m], return_inverse=True)
            mean, size = adj[m].mean(), m.sum()
            gap = np.bincount(inv, adj[m] - mean)  # rounds of one match move together
            err.append(mean - x)
            var.append(cov * k / (c + k) + max(adj[fit_on].var() / size, (gap ** 2).sum() / size ** 2))
    return np.array(err), np.array(var), (cov,)


def fit():
    import plays
    rows = pickle.loads(ROWS.read_bytes())
    t, _, names, V = plays.features()
    present = np.unique(t.k)
    cut = present[int(len(present) * 0.70)]
    early, late = t.k < cut, t.k >= cut
    swing = t.net
    _, t.net = compose(t, V, names, early)
    # Forward test: who will move rounds later? Swing rating against kill-death difference and damage, same shrinkage for all.
    tests, future = {}, None
    adjN, *_ = prior(t, swing, early)
    li, ls, ln = shrunk(t, adjN, late, 0)
    good = {p: s for p, s, n in zip(li, ls, ln) if n >= 150}
    cand = {}
    for name, v in (("rating", t.net), ("swing rating", swing), ("kills minus deaths", t.kd), ("damage", t.dmg)):
        adj, _, k, _, rel, np_ = prior(t, v, early)
        ids, s, n = shrunk(t, adj, early, k)
        cand[name] = {p: x for p, x, c in zip(ids, s, n) if c >= FULL}
        tests[name] = {"half_to_half": rel, "players": np_, "prior_rounds": k}
    both = sorted(set(good) & set(cand["rating"]))
    y = np.array([good[p] for p in both])
    rng = np.random.default_rng(7)
    pick = rng.integers(0, len(both), (4000, len(both)))
    corr = {}
    for name in cand:
        x = np.array([cand[name][p] for p in both])
        corr[name] = np.array([np.corrcoef(x[i], y[i])[0, 1] for i in pick])
        tests[name]["predicts_later_swing"] = {"r": float(np.corrcoef(x, y)[0, 1]), "ci95": [float(q) for q in np.percentile(corr[name], [2.5, 97.5])]}
    for name in ("swing rating", "kills minus deaths", "damage"):
        d = corr["rating"] - corr[name]
        tests[f"rating better than {name}"] = [float(q) for q in np.percentile(d, [2.5, 50, 97.5])]

    # Is the stated uncertainty honest? An 80% interval must hold about 80% of later results. Form and patches drift, so the
    # extra spread is sized inside the early matches only and then checked on the late ones.
    inner = present[int(len(present) * 0.45)]
    err, still, own = forward(t, t.k < inner, early & (t.k >= inner))
    drift = min(np.linspace(0, 4, 401) * own[0], key=lambda d: abs(np.mean(abs(err) <= 1.2816 * np.sqrt(still + d)) - 0.8))
    err, still, _ = forward(t, early, late)
    for name, d in (("80% interval held, no drift", 0.0), ("80% interval held", drift)):
        tests[name] = {"share": float(np.mean(abs(err) <= 1.2816 * np.sqrt(still + d))), "players": len(err)}

    every = np.ones(len(t.k), bool)
    league = leagues(t, rows)
    sub, t.net = compose(t, V, names, every)
    adj, mean, k, cov, _, _ = prior(t, t.net, every)
    ids, s, n = shrunk(t, adj, every, k)
    full = n >= FULL
    subs = {}
    for name, v in sub.items():
        a, _, kk, _, _, _ = prior(t, v, every)
        _, x, _ = shrunk(t, a, every, kk)
        subs[name] = 1 + 0.33 * (x - x[full].mean()) / x[full].std()
    centre, sd = s[full].mean(), s[full].std()
    rate = lambda x: 1 + 0.33 * (x - centre) / sd
    players = []
    for i, (p, x, c) in enumerate(zip(ids, s, n)):
        m = t.pid == p
        half = 1.2816 * np.sqrt(cov * k / (c + k) + drift)  # what the evidence leaves open, plus change of form
        roles, cnt = np.unique(t.role[m], return_counts=True)
        players.append({"id": p, "name": t.names[p], "team": t.team[p], "role": str(roles[cnt.argmax()]), "league": league[p], "rounds": int(c), "rating": round(float(rate(x)), 2),
                        "low": round(float(rate(x - half)), 2), "high": round(float(rate(x + half)), 2), "provisional": bool(c < FULL),
                        "sub": {q: round(float(v[i]), 2) for q, v in subs.items()},
                        "per100": {q: round(float(v) * 100, 2) for q, v in zip(PARTS, t.parts[m].mean(0))}})
    players.sort(key=lambda p: -p["rating"])
    solid = [p for p in players if not p["provisional"]]
    for name in set(league.values()):
        mine = [p for p in solid if p["league"] == name]
        for i, p in enumerate(mine):
            p["rank"], p["of"] = i + 1, len(mine)
    OUT.write_text(json.dumps({"players": {p["id"]: p for p in players}, "ranked": len(solid), "rounds": len(t.k) // 10, "full": FULL}), encoding="utf-8")
    report = {"players": len(players), "ranked": len(solid), "forward_players": len(both), "prior_rounds": k, "drift_share_of_spread": float(drift / cov), "tests": tests}
    REPORT.write_text(json.dumps(report, indent=1), encoding="utf-8")
    print(json.dumps(report, indent=1))
    for p in [p for p in solid if p["league"] == "VCT Americas"][:12] + [p for p in players if p["team"] in ("79", "3429")]:
        print(f'{p.get("rank", "-"):>4} {p["name"]:14} {p["league"]:20} {p["role"]:10} {p["rounds"]:>5}r  {p["rating"]:.2f} [{p["low"]:.2f}-{p["high"]:.2f}]{" provisional" if p["provisional"] else ""}', p["sub"])
    print("best support work:", [(p["name"], p["role"], p["sub"]["support"], p["rating"]) for p in sorted(solid, key=lambda p: -p["sub"]["support"])[:10]])
    for role in ("Duelist", "Initiator", "Controller", "Sentinel", "Flex"):
        mine = [p for p in solid if p["role"] == role]
        if mine:
            print(f'{role:10} {len(mine):4} players, mean rating {np.mean([p["rating"] for p in mine]):.2f}, in the top 50: {sum(p in solid[:50] for p in mine)}')


if __name__ == "__main__":
    {"swings": swings, "fit": fit}[sys.argv[1]]()
