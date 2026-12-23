"""Everything the coach page needs for the top tier (VCT and Masters): rounds, situations, decisions and kills.

The page filters these rows itself, so every number it shows can be traced to named rounds.
Usage: python coach.py build | plans | look TEAM
"""
import json
import pickle
import sys
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor

import numpy as np

import profiles
import decisions
import tactics
import utility
import ingest
import winprob
from export_round import TRADE

OUT = ingest.ROOT / "public" / "data" / "coach.json"
SITUATION = ("pistol", "eco", "versus_eco", "full_buy", "up_first", "down_first", "after_plant", "retake", "clutch")
PISTOL, ECO, FULL = (1, 13), 12000, 19000  # rounds; team loadout value


def scan(r):
    """(side, situation, state, time, place)"""
    P, out = r["players"], []
    ev = [e for e in r["events"] if "final" not in e["before"]]  # a kill after the spike has decided the round is no situation
    side = {p: "att" if v["team"] == r["att"] else "def" for p, v in P.items()}
    load = {s: r["start"][f"{s}_load"] for s in ("att", "def")}
    other = {"att": "def", "def": "att"}
    for s in ("att", "def"):
        if r["n"] in PISTOL:
            out.append((s, "pistol", r["start"], 0, None))
        elif load[s] < ECO and load[other[s]] >= FULL:
            out.append((s, "eco", r["start"], 0, None))
        elif load[s] >= FULL and load[other[s]] < ECO:
            out.append((s, "versus_eco", r["start"], 0, None))
        elif min(load.values()) >= FULL:
            out.append((s, "full_buy", r["start"], 0, None))
    at = lambda e, k: [round(v / 100, 1) for v in e[k]] if k in e else None
    e = next((e for e in ev if e["kind"] == "kill" and decisions_foes(P, e)), None)
    if e and e["before"]["plant"] is None:
        for s in ("att", "def"):
            out.append((s, "up_first" if side[e["actor"]] == s else "down_first", e["after"], e["t"], at(e, "bpos")))
    e = next((e for e in ev if e["kind"] == "plant"), None)
    if e and e["after"]["def"] > 0:
        out.append(("att", "after_plant", e["after"], e["t"], at(e, "apos")))
        out.append(("def", "retake", e["after"], e["t"], at(e, "apos")))
    for s in ("att", "def"):
        e = next((e for e in ev if e["kind"] == "kill" and e["after"][s] == 1 and e["after"][other[s]] >= 1), None)
        if e:
            out.append((s, "clutch", e["after"], e["t"], at(e, "bpos")))
    return out


def decisions_foes(P, e):
    return e.get("actor") in P and e.get("target") in P and P[e["actor"]]["team"] != P[e["target"]]["team"]


_odds = None


def one(job):
    global _odds
    from threadpoolctl import threadpool_limits
    sid, elo = job
    path = ingest.OUT / f"{sid}.v{ingest.VERSION}.pkl"
    if not path.exists():
        return [], [], [], [], []
    _odds = winprob.Odds(sid)
    with threadpool_limits(1):
        rounds = pickle.loads(path.read_bytes())
        return rows_of(sid, elo, rounds, _odds), [x for r in rounds for x in profiles.casts(r,_odds,elo)], list(profiles.operator_rounds(rounds)), \
            [x for r in rounds for x in profiles.combos(r,_odds,elo)], list(profiles.operator_plan(rounds,_odds,elo))


def rows_of(sid, elo, rounds, odds, observe=decisions.everything):
    out = []
    for r in rounds:
        P, d = r["players"], elo.get(r["att"], 0) - elo.get(r["def"], 0)
        found, seen = observe(r)
        rows = [(s, n, None, st, t, at, None) for s, n, st, t, at in scan(r)] + found
        kills = [e for e in r["events"] if e["kind"] == "kill" and decisions_foes(P, e)]
        q = odds.many([r["start"]] + [x[3] for x in rows] + [e["before"] for e in kills] + [e["after"] for e in kills], d)
        p0, a, b, c = q[0], q[1:1 + len(rows)], q[1 + len(rows):1 + len(rows) + len(kills)], q[1 + len(rows) + len(kills):]
        K = []
        for i, e in enumerate(kills):
            s = 1 if P[e["actor"]]["team"] == r["att"] else -1
            avenged = any(x["actor"] != e["actor"] and x["target"] == e["actor"] and 0 < x["t"] - e["t"] <= TRADE for x in kills)
            K.append([round(e["t"], 1), e["actor"], e["target"], e.get("weapon") or "", *[round(v / 100, 1) for v in (*e.get("apos", (0, 0)), *e.get("bpos", (0, 0)))], round(float(s * (c[i] - b[i])), 3), int(avenged)])
        out.append({"sid": sid, "seen": seen, "game": r["game"], "map": r["map"], "n": r["n"], "att": r["att"], "def": r["def"], "won": bool(r["att_won"]), "how": r["win"]["type"], "p0": round(float(p0), 3),
                    "load": [r["start"]["att_load"], r["start"]["def_load"]], "agents": {p: v["agent"] for p, v in P.items()}, "names": {p: (v["name"], v["team"]) for p, v in P.items()},
                    "rows": [[s, n, None if y is None else int(y), round(float(q if s == "att" else 1 - q), 3), t, at, who] for (s, n, y, _, t, at, who), q in zip(rows, a)], "kills": K})
    return out


def signed(rounds):
    """Name and last team of every player. A round played for an earlier team keeps that team in `was`."""
    names = {}
    for r in rounds:
        names.update(r["names"])
    for r in rounds:
        was = {p: team for p, (_, team) in r.pop("names").items() if team != names[p][1]}
        if was:
            r["was"] = was
    return names


def build():
    order, elo = winprob.elo_before()
    ev = decisions.events()
    top = [s for s in order if ev.get(s, "").startswith(("VCT", "VALORANT Masters"))]
    with ProcessPoolExecutor(8) as pool:
        rounds, uses, ops, both, plan = [], [], [], [], []
        for part, casts, equipment, pairs, against in pool.map(one, [(s, elo[s]) for s in top], chunksize=2):
            rounds.extend(part)
            uses.extend(casts)
            ops.extend(equipment)
            both.extend(pairs)
            plan.extend(against)
    profiles.write_operators(OUT.parent,ops,plan=plan)
    profiles.write(OUT.parent,uses,both=both,lift=utility.summary())
    games = ingest.valid_games()
    teams = {}
    for r in rounds:
        g = games[r["game"]]
        teams[g["team1_id"]], teams[g["team2_id"]] = g["team1_name"], g["team2_name"]
        r["date"], r["patch"] = g["started_at"][:10], g["patch"]
    names = signed(rounds)
    out = {"rounds": rounds, "teams": teams, "players": names, "what": {k: v for k, v in decisions.WHAT.items()}, "price": json.loads(decisions.REPORT.read_text(encoding="utf-8"))}
    OUT.write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    print("series", len(top), "rounds", len(rounds), "teams", len(teams), "MB", round(OUT.stat().st_size / 1e6, 1))


def plans():
    """A flat picture of every map plus what turns game metres into places on it, and the bomb sites found from plants."""
    from PIL import Image
    from scipy import ndimage as nd
    from scipy.cluster.vq import kmeans2
    D = json.loads(OUT.read_text(encoding="utf-8"))
    D["maps"] = {}
    for name in sorted({r["map"] for r in D["rounds"]}):
        path = OUT.parent / f"{name}.mesh.json"
        if not path.exists():
            continue
        m = json.loads(path.read_text(encoding="utf-8"))
        solid = np.load(ingest.ROOT / ".derived" / f"{name}.solid.npy")
        img = np.zeros((*solid.shape, 4), "u1")
        img[solid == 0] = (84, 97, 99, 255)
        img[solid == 3] = (96, 109, 110, 255)
        img[solid == 2] = (146, 143, 130, 255)
        floor = solid != 1
        parts, _ = nd.label(floor)  # ground outside the outer wall is not part of the map
        edge = np.unique(np.r_[parts[0], parts[-1], parts[:, 0], parts[:, -1]])
        floor &= ~np.isin(parts, edge[edge > 0])
        img[~floor] = 0
        img[floor & ~nd.binary_erosion(floor, iterations=2)] = (214, 204, 183, 255)
        Image.fromarray(img[::-1]).save(OUT.parent / f"{name}.plan.png", optimize=True)
        spots = np.array([x[5] for r in D["rounds"] if r["map"] == name for x in r["rows"] if x[1] == "after_plant" and x[5]], float)
        k = 3 if name in ("haven", "lotus") else 2
        best = min((kmeans2(spots, k, minit="++", seed=s) for s in range(20)), key=lambda c: ((spots - c[0][c[1]]) ** 2).sum())
        c = best[0][np.argsort(best[0][:, 1])]  # left to right on the picture
        learned = tactics.model().get(name)
        if learned:  # the same areas the reader uses
            c = learned["sites"]
        D["maps"][name] = {"cx": m["cx"], "cy": m["cy"], "size": m["size"], "sites": c.round(1).tolist(), "openings": learned["shapes"] if learned else [], "spread": round(float(np.sqrt(((spots[:, None] - c[None]) ** 2).sum(2).min(1)).mean()), 1)}
        world = [[round(y - m["cy"], 1), round(m["cx"] - x, 1)] for x, y in c.tolist()]
        (OUT.parent / f"{name}.sites.json").write_text(json.dumps(world), encoding="utf-8")  # for the 3D view: X, Z in metres
        print(name, len(spots), "plants, mean distance to its site", D["maps"][name]["spread"])
    OUT.write_text(json.dumps(D, separators=(",", ":")), encoding="utf-8")
    headline(D)


def habit_error(se, yes, n, peers, baseline):
    """Mirror stats.js. Peer rows are aggregated by map and match."""
    near = (yes+1)/(n+2)
    floor = np.sqrt(near*(1-near)/n)
    by_match = defaultdict(lambda: np.zeros(2))
    for (sid,arena), (hits,count) in peers.items():
        if count:
            by_match[sid] += (hits-count*baseline(arena),count)
    other = 0.
    if len(by_match)==1:
        return np.inf
    if by_match:
        sums,counts = np.asarray(list(by_match.values())).T
        m = len(sums)
        residual = sums-counts*sums.sum()/counts.sum()
        other = np.linalg.norm(residual)*np.sqrt(m/(m-1))/counts.sum()
    return np.hypot(max(se,floor),other)


def headline(D, destination=None, *, home=None):
    """Match coach.js's unfiltered family of situations, maps and habits."""
    from collections import defaultdict
    from scipy.stats import t as student
    groups, totals = defaultdict(list), defaultdict(lambda: np.zeros(2))
    for r in D["rounds"]:
        rows = r["rows"] + [[side, "map:"+r["map"], None, p] for side,p in
                            (("att",r["p0"]),("def",1-r["p0"]))]
        for side, what, flag, odds, *_ in rows:
            team = r[side]
            groups[team,what,side].append((r["sid"],r["map"],flag,odds,r["won"]==(side=="att")))
            if flag is not None:
                for arena in (r["map"],"*"):
                    for owner in (team,None):
                        totals[owner,what,side,arena] += (flag,1)
    by_key = defaultdict(dict)
    for (team,what,side), rows in groups.items():
        if rows[0][2] is not None:
            by_key[what,side][team] = rows
    tests = []
    for (team,what,side), rows in groups.items():
        if home is not None and team != home:
            continue
        sid, maps, flag, odds, won = map(np.asarray,zip(*rows))
        own = set(sid)
        c = len(own)
        if len(rows)<25 or c<6:
            continue
        habit = flag[0] is not None
        if habit:
            def baseline(arena):
                for key in (arena,"*"):
                    a,n = totals[None,what,side,key]-totals[team,what,side,key]
                    if n>=20 or key=="*":
                        return a/max(n,1)
            won,odds = flag,np.array([baseline(m) for m in maps])
        m,se = mean(won-odds,sid)
        if habit:
            peers = defaultdict(lambda: np.zeros(2))
            for other,items in by_key[what,side].items():
                if other!=team:
                    for match,arena,hit,*_ in items:
                        peers[match,arena] += (hit,1)
            se = habit_error(se,won.sum(),len(rows),peers,baseline)
        else:
            # What every other team gains in the same situation belongs to the situation, or to the odds, and not to this team.
            others = [x for other in D["teams"] if other!=team for x in groups.get((str(other),what,side),()) if x[0] not in own]
            if len({x[0] for x in others})>=6:
                ids,_,_,q,w = map(np.asarray,zip(*others))
                usual,wide = mean(w-q,ids)
                m,se,odds = m-usual,np.hypot(se,wide),odds+usual
        half = (1.96+2.4/(c-2))*se
        p = 2*student.sf(abs(m)/se,c-1) if se>0 else 1.
        result = dict(home=team,team=D["teams"][team],what=what,side=side,rounds=len(rows),matches=c,
                      won=float(won.mean()),odds=float(odds.mean()),gain=float(m),half=float(half))
        tests.append((p,habit,result))
    # One family: the opening may name any team, so it answers for every test that could have been shown.
    tests.sort(key=lambda x:x[0])
    limit = max((i for i,(p,_,_) in enumerate(tests,1) if p<=.1*i/len(tests)),default=0)
    # Without a chosen team the opening scouts an opponent, so the home team is tested but not shown.
    us = None if home is not None else D["teams"].get(D.get("home"))
    eligible = [(p,x) for p,habit,x in tests[:limit] if not habit and x["team"] != us]
    dest = destination or OUT.parent / "headline.json"
    if not eligible:
        dest.unlink(missing_ok=True)
        return
    _, out = min(eligible,key=lambda pair:(pair[0],-abs(pair[1]["gain"])))
    # The team being scouted can differ from the viewer's team.
    out["home"] = home or D.get("home") or out["home"]
    dest.write_bytes(json.dumps(out).encode())
    return out


def mean(x, cluster):
    _, inv = np.unique(cluster, return_inverse=True)
    g = np.bincount(inv, x - x.mean())
    m = len(g)
    return x.mean(), np.sqrt((g ** 2).sum() * m / max(m - 1, 1)) / len(x)


def look(team):
    D = json.loads(OUT.read_text(encoding="utf-8"))
    cells, peers = defaultdict(list), defaultdict(list)
    for r in D["rounds"]:
        for s, n, y, p, t, at, who in r["rows"]:
            mine = r["att"] if s == "att" else r["def"]
            won = r["won"] == (s == "att")
            (cells if mine == team else peers)[n, s].append((won, p, y, r["game"], r["map"]))
    print(D["teams"][team])
    for key in sorted(cells):
        v = cells[key]
        won, p, y, g, m = (np.array(x) for x in zip(*v))
        d, se = mean(won - p, g)
        line = f"{key[0]:20} {key[1]} n {len(v):4}  won {won.mean():.0%} expected {p.mean():.0%}  {d * 100:+5.1f} ±{1.96 * se * 100:4.1f} {'*' if abs(d) > 1.96 * se else ' '}"
        if y[0] is not None:
            o = peers[key]
            base = defaultdict(list)
            for x in o:
                base[x[4]].append(x[2])
            h, hs = mean(y.astype(float) - np.array([np.mean(base[k] or [x[2] for x in o]) for k in m]), g)
            line += f"   habit {y.astype(float).mean():.0%}, against peers {h * 100:+5.1f} ±{1.96 * hs * 100:4.1f} {'*' if abs(h) > 1.96 * hs else ''}"
        print(line)


if __name__ == "__main__":
    if sys.argv[1] == "build":
        build()
        plans()
    elif sys.argv[1] == "plans":
        plans()
    else:
        look(sys.argv[2])
