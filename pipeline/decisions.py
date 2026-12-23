"""Team decisions in every round: what was chosen, the odds at that moment, and how the round ended.

A decision is scored by result minus odds, so economy, men alive, clock, spike and team strength are already taken out.
The price of a decision is learned from the whole league (Cloud9 is 2% of its rounds); the habit is the team's own.
Usage: python decisions.py build | price
"""
import csv
from bisect import bisect_right
import json
import pickle
import sys
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor

import numpy as np

import ingest
import utility
import winprob

ROWS = ingest.ROOT / ".derived" / "decisions.pkl"
REPORT = ingest.ROOT / ".derived" / "decisions_report.json"
FAR = 15.0     # metres: further than this a teammate cannot answer a duel within a few seconds
FRESH = 4.0    # seconds: an older position is treated as unknown
# name: (side, what it is, what the number is)
WHAT = {
    "first_death_alone": ("both", "First player lost with no teammate within 15 m"),
    "dry_contact": ("att", "First fight taken with no ability used in the 8 s before it"),
    "dry_defence": ("def", "First fight taken with no ability used in the 8 s before it"),
    "grouped_25": ("att", "Four or more attackers within 15 m of each other at 25 s"),
    "spread_25": ("att", "No three attackers within 15 m of each other at 25 s"),
    "stack_25": ("def", "Three or more defenders within 15 m of each other at 25 s"),
    "late_start": ("att", "No fight before 45 s"),
    "spread_when_up": ("both", "A player ahead, but teammates more than 15 m apart 5 s later"),
    "grouped_when_down": ("both", "A player behind, and teammates within 15 m of each other 5 s later"),
    "few_at_plant": ("att", "Spike planted with two or fewer attackers within 15 m"),
    "leave_site": ("att", "Attackers on average more than 15 m from the spike 8 s after the plant"),
    "retake_alone": ("def", "First retake fight taken with no teammate within 15 m"),
    "dry_retake": ("def", "First retake fight with no ability used in the 8 s before it"),
    "rush": ("att", "Three attackers on a plant area within 20 s"),
    "split_hit": ("att", "A plant area reached from two sides at once"),
    "readable_20": ("att", "The target area could be read from attacker positions at 20 s"),
    "empty_site_15": ("def", "A plant area with no defender within 30 m at 15 s"),
}


class Where:
    """Last known position of every player at a time, in metres."""

    def __init__(self, r):
        by = defaultdict(list)
        for t, p, x, y in r["snaps"]:
            by[p].append((t, x / 100, y / 100))
        for e in r["events"]:
            if e.get("actor") in r["players"] and "apos" in e:
                by[e["actor"]].append((e["t"], e["apos"][0] / 100, e["apos"][1] / 100))
            if e.get("target") in r["players"] and "bpos" in e:
                by[e["target"]].append((e["t"], e["bpos"][0] / 100, e["bpos"][1] / 100))
        self.by = {p: np.array(sorted(v)) for p, v in by.items()}

    def at(self, p, t):
        v = self.by.get(p)
        if v is None:
            return None
        i = np.searchsorted(v[:, 0], t + 1e-6, "right") - 1
        return v[i, 1:] if i >= 0 and t - v[i, 0] <= FRESH else None

    def many(self, ids, t):
        out = [self.at(p, t) for p in ids]
        return None if any(x is None for x in out) else np.array(out)


def gaps(P):
    d = np.linalg.norm(P[:, None] - P[None], axis=2)
    return d + np.eye(len(P)) * 1e9


def largest(P):
    """Most players within FAR of one of them, that one included."""
    return int((gaps(P) <= FAR).sum(1).max() + 1)


def life_changes(events):
    """Intervals toggle on deaths and revivals, including a second death."""
    changes = defaultdict(list)
    for e in events:
        if e["kind"] not in ("kill", "selfkill", "teamkill", "revive"):
            continue
        times = changes[e.get("target")]
        dead = e["kind"] != "revive"
        if bool(len(times) % 2) != dead:
            times.append(e["t"])
    return changes


def scan(r):
    """(team side, decision, yes or no, state, time, place, player)"""
    P, w, out = r["players"], Where(r), []
    side = {p: "att" if v["team"] == r["att"] else "def" for p, v in P.items()}
    alive, ev = set(P), r["events"]
    casts = [(e["t"], side[e["actor"]]) for e in ev if e["kind"] == "ability" and e.get("actor") in side]
    dry = lambda s, t: not any(x == s and 0 <= t - u <= 8 for u, x in casts)
    place = lambda e, k: [round(v / 100, 2) for v in e[k]] if k in e else None
    state_at = lambda t: {**([r["start"]] + [e["after"] for e in ev if e["t"] <= t])[-1], "t": t}
    changes = life_changes(ev)

    def living(t):
        return [p for p in P if bisect_right(changes[p],t) % 2 == 0]  # in a fixed order, so averages round the same way every time
    foes = [e for e in ev if e["kind"] in ("kill", "damage") and e.get("actor") in side and e.get("target") in side and side[e["actor"]] != side[e["target"]]]
    plant = next((e for e in ev if e["kind"] == "plant" and e.get("actor") in side), None)
    end = r["win"]["t"]

    def alone(p, t, ids):
        me, others = w.at(p, t), [w.at(q, t) for q in ids if q != p]
        if me is None or not others or any(o is None for o in others):
            return None
        return min(np.linalg.norm(me - o) for o in others) > FAR

    def add(s, name, flag, st, t, at=None, who=None):
        if flag is not None:
            out.append((s, name, bool(flag), st, round(t, 2), at, who))

    # first fight of the round
    if foes and (plant is None or foes[0]["t"] < plant["t"]):
        e = foes[0]
        add("att", "dry_contact", dry("att", e["t"]), e["before"], e["t"], place(e, "bpos"), e["actor"] if side[e["actor"]] == "att" else e["target"])
        add("def", "dry_defence", dry("def", e["t"]), e["before"], e["t"], place(e, "bpos"), e["actor"] if side[e["actor"]] == "def" else e["target"])
    # first player lost by each side
    for s in ("att", "def"):
        e = next((e for e in foes if e["kind"] == "kill" and side[e["target"]] == s), None)
        if e:
            mates = [p for p in living(e["t"] - 1e-3) if side[p] == s]
            if len(mates) == 5:
                add(s, "first_death_alone", alone(e["target"], e["t"], mates), e["after"], e["t"], place(e, "bpos"), e["target"])
    # a man up or down for the first time: how close do they stay
    e = next((e for e in foes if e["kind"] == "kill"), None)
    if e and end > e["t"] + 6 and not any(x["kind"] == "kill" and e["t"] < x["t"] <= e["t"] + 5 for x in foes) and (plant is None or plant["t"] > e["t"] + 5):
        t = e["t"] + 5
        for s in ("att", "def"):
            X = w.many([p for p in living(t) if side[p] == s], t)
            if X is not None and len(X) >= 3:
                near = float(np.median(gaps(X).min(1)))
                up = side[e["actor"]] == s
                add(s, "spread_when_up" if up else "grouped_when_down", near > FAR if up else near <= FAR, state_at(t), t, [round(float(v), 2) for v in X.mean(0)])
    # shape at 25 seconds, everyone alive and no spike
    if end > 27 and len(living(25)) == 10 and (plant is None or plant["t"] > 25):
        for s in ("att", "def"):
            X = w.many([p for p in P if side[p] == s], 25)
            if X is not None:
                n, st, at = largest(X), state_at(25), [round(float(v), 2) for v in X.mean(0)]
                if s == "att":
                    add(s, "grouped_25", n >= 4, st, 25, at)
                    add(s, "spread_25", n <= 2, st, 25, at)
                else:
                    add(s, "stack_25", n >= 3, st, 25, at)
    if end > 46 and (plant is None or plant["t"] > 45) and (not foes or foes[0]["t"] > 15):
        add("att", "late_start", not foes or foes[0]["t"] > 45, state_at(15), 15)
    if plant:
        t, spot = plant["t"], w.at(plant["actor"], plant["t"])
        att = [p for p in living(t) if side[p] == "att"]
        X = w.many(att, t)
        if X is not None and spot is not None and len(att) >= 4:
            add("att", "few_at_plant", int((np.linalg.norm(X - spot, axis=1) <= FAR).sum()) <= 2, plant["after"], t, [round(float(v), 2) for v in spot], plant["actor"])
        u = t + 8
        att = [p for p in living(u) if side[p] == "att"]
        X = w.many(att, u)
        if X is not None and spot is not None and len(att) >= 2 and end > u + 1 and sum(side[p] == "def" for p in living(u)) >= 1:
            add("att", "leave_site", float(np.linalg.norm(X - spot, axis=1).mean()) > FAR, state_at(u), u, [round(float(v), 2) for v in spot])
        e = next((e for e in foes if e["t"] > t + 3), None)
        if e:
            mates = [p for p in living(e["t"] - 1e-3) if side[p] == "def"]
            if len(mates) >= 2:
                who = e["actor"] if side[e["actor"]] == "def" else e["target"]
                add("def", "retake_alone", alone(who, e["t"], mates), e["before"], e["t"], place(e, "apos" if who == e["actor"] else "bpos"), who)
                add("def", "dry_retake", dry("def", e["t"]), e["before"], e["t"], place(e, "bpos"), who)
    return out


def everything(r):
    """Shape decisions and learned tactics together, plus what the tactics reader saw."""
    import tactics
    ev = r["events"]
    state_at = lambda t: {**([r["start"]] + [e["after"] for e in ev if e["t"] <= t])[-1], "t": t}
    more, info = tactics.scan(r, state_at)
    return scan(r) + more, info


_odds = None


def one(job):
    global _odds
    from threadpoolctl import threadpool_limits
    k, sid, elo = job
    path = ingest.OUT / f"{sid}.v{ingest.VERSION}.pkl"
    if not path.exists():
        return []
    _odds = winprob.Odds(sid)
    rows = []
    jobs = defaultdict(list)
    for r in pickle.loads(path.read_bytes()):
        for x in everything(r)[0]:
            jobs[r["att"]].append((r, x))
    with threadpool_limits(1):
        for att, items in jobs.items():
            foe = items[0][0]["def"]
            p = _odds.many([x[3] for _, x in items], elo.get(att, 0) - elo.get(foe, 0))
            for (r, (s, name, flag, st, t, at, who)), q in zip(items, p):
                won = r["att_won"] == (s == "att")
                rows.append({"k": k, "sid": sid, "game": r["game"], "map": r["map"], "n": r["n"], "team": r["att"] if s == "att" else r["def"], "foe": r["def"] if s == "att" else r["att"],
                             "side": s, "what": name, "yes": flag, "p": float(q if s == "att" else 1 - q), "won": bool(won), "t": t, "at": at, "who": who})
    return rows


def build():
    order, elo = winprob.elo_before()
    with ProcessPoolExecutor(8) as pool:
        rows = [x for part in pool.map(one, [(k, s, elo[s]) for k, s in enumerate(order)], chunksize=4) for x in part]
    ROWS.write_bytes(pickle.dumps(rows, protocol=5))
    n = defaultdict(lambda: [0, 0])
    for r in rows:
        n[r["what"], r["side"]][0] += 1
        n[r["what"], r["side"]][1] += r["yes"]
    for k, (a, b) in sorted(n.items()):
        print(f"{k[0]:20} {k[1]} seen {a:6}  yes {b / a:.0%}")


def events():
    """The competition of every series. The released data keeps this list beside the matches, earlier copies kept it in meta."""
    path = next((p for p in (ingest.DATA / d / "series.csv" for d in ("val", "meta")) if p.exists()), None)
    if path is None:
        raise SystemExit("Missing val/series.csv in STL_DATA_DIR")
    with open(path, encoding="utf-8") as f:
        return {r["series_id"]: r["event"].split(" - ")[0] for r in csv.DictReader(f)}


def effect(x, res, strata, cluster):
    """Difference in result-minus-odds between yes and no inside the same map, with an error that keeps matches whole."""
    x, res = x.astype(float), res.copy()
    for s in np.unique(strata):
        m = strata == s
        res[m] -= res[m].mean()
        x[m] -= x[m].mean()
    sxx = (x ** 2).sum()
    if sxx < 1:
        return None
    b = (x * res).sum() / sxx
    _, inv = np.unique(cluster, return_inverse=True)
    g = np.bincount(inv, x * (res - b * x))
    return float(b), float(np.sqrt((g ** 2).sum()) / sxx)


def price():
    """Find decisions that cost or win rounds on the early matches, then confirm them on the late ones."""
    from scipy.stats import norm
    rows = pickle.loads(ROWS.read_bytes())
    ks = np.unique([r["k"] for r in rows])
    cut = ks[int(len(ks) * 0.6)]
    ev = events()
    cells, out = defaultdict(list), []
    for r in rows:
        cells[r["what"], r["side"]].append(r)
    for (what, side), v in cells.items():
        a = {k: np.array([r[k] for r in v]) for k in ("k", "yes", "won", "p", "map")}
        res = a["won"] - a["p"]
        top = np.array([ev.get(r["sid"], "").startswith(("VCT", "VALORANT Masters")) for r in v])
        e, l = a["k"] < cut, a["k"] >= cut
        row = {"what": what, "side": side, "seen": len(v), "rate": float(a["yes"].mean())}
        for name, m in (("early", e), ("late", l), ("all", e | l), ("vct", top)):
            f = effect(a["yes"][m], res[m], a["map"][m], a["k"][m])
            if f:
                row[name] = {"effect": f[0], "se": f[1], "low": f[0] - 1.96 * f[1], "high": f[0] + 1.96 * f[1], "p": float(2 * norm.sf(abs(f[0] / f[1])))}
        out.append(row)
    # false discovery rate 5% across everything tried, on the early matches only
    out.sort(key=lambda r: r["early"]["p"])
    n, last = len(out), -1
    for i, r in enumerate(out):
        if r["early"]["p"] <= 0.05 * (i + 1) / n:
            last = i
    for i, r in enumerate(out):
        r["found"] = i <= last
        same = np.sign(r["early"]["effect"]) == np.sign(r["late"]["effect"])
        r["confirmed"] = bool(r["found"] and same and r["late"]["p"] < 0.05)
    REPORT.write_text(json.dumps(out, indent=1), encoding="utf-8")
    for r in out:
        s = lambda q: f'{q["effect"] * 100:+5.1f} [{q["low"] * 100:+5.1f} {q["high"] * 100:+5.1f}]'
        print(f'{r["what"]:20} {r["side"]} n {r["seen"]:6} rate {r["rate"]:.0%} early {s(r["early"])} late {s(r["late"])} vct {s(r["vct"])} {"CONFIRMED" if r["confirmed"] else "found" if r["found"] else ""}')


if __name__ == "__main__":
    {"build": build, "price": price}[sys.argv[1]]()
