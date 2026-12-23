"""One round ready for the 3D viewer: tracks, events, win chance over time and who moved it.

Credit rules, all zero-sum between the two sides:
  kill    the whole change goes to the killer's side; assists take 15 parts and an avenged teammate 20 parts
          against the killer's 65, missing parts are shared out again; the victim carries the full minus
  utility damage and kills dealt by an ability itself
  damage  the change from lost health goes to the shooter, the minus to the one hit
  plant, defuse   to the player who did it, what the start of a finished defuse changed included, the minus shared by the opponents still alive; an explosion goes to the clock
  clock   everything that drifted between events: nobody's credit, shown openly
Usage: python export_round.py <series_id> <map> <round>      |  python export_round.py --rank <team_id> [map]
"""
import json
import pickle
import sys
from bisect import bisect_right

import numpy as np
from scipy import ndimage as nd
from skimage.graph import route_through_array

import ingest
import mapmesh
import utility
import winprob

JUMP = 0.02  # seconds an instant relocation takes in a track
TRADE = 5.0  # seconds


def flipped(e, fixer):
    """The state had the duel gone the other way: the winner's side a player down, with an average share of its health and gear."""
    b, s = e["before"], "att" if e["side"] > 0 else "def"
    n = b[s]
    f = {**b, s: n - 1, s + "_hp": b[s + "_hp"] * (n - 1) / n, s + "_load": b[s + "_load"] * (n - 1) / n}
    if fixer:  # the player defusing would have died
        f.update(defuse=None, half=bool(b.get("half")) or b["t"] - b["defuse"] >= winprob.DEFUSE / 2)
    return f


def analyse(r, odds, elo):
    ev = [e for e in r["events"] if e["kind"] in ("kill", "selfkill", "teamkill", "damage", "plant", "defuse", "explode", "revive", "ability",
                                                   "defuse_start", "defuse_stop")]
    sts = [r["start"]] + [s for e in ev for s in (e["before"], e["after"])]
    p = odds.many(sts, elo)
    y = 1.0 if r["att_won"] else 0.0
    side = {pid: 1 if v["team"] == r["att"] else -1 for pid, v in r["players"].items()}
    swing = {pid: {"duel": 0.0, "damage": 0.0, "utility": 0.0, "assist": 0.0, "trade": 0.0, "objective": 0.0, "death": 0.0} for pid in r["players"]}
    alive = set(side)
    clock, last, kills, out, begun, duels = 0.0, float(p[0]), [], [], None, []

    def give(pid, what, v):
        swing[pid][what] += v
        row["credit"].append([pid, what, round(v, 4)])

    for i, e in enumerate(ev):
        b, a = float(p[1 + 2 * i]), float(p[2 + 2 * i])
        if e["kind"] in ("defuse", "explode"):
            a = y
        clock += b - last
        d, last = a - b, a
        row = {k: e[k] for k in ("t", "kind", "actor", "target", "weapon", "source", "amount", "ability", "apos", "bpos", "cast", "view", "assists")
               if e.get(k) is not None}
        row["p"], row["d"], row["credit"] = round(a, 4), round(d, 4), []
        who, hit = e.get("actor"), e.get("target")
        if e["kind"] in ("kill", "selfkill", "teamkill"):
            alive.discard(hit)
        elif e["kind"] == "revive":
            alive.add(hit)
        if e["kind"] == "kill" and who in side and hit in side and side[who] != side[hit]:
            own = d * side[who]
            avenged = {v for t, k, v in kills if k == hit and e["t"] - t <= TRADE and side.get(v) == side[who]}
            helpers = [x for x in e.get("assists") or [] if x in side and x != who]
            parts = [(who, "duel" if e.get("weapon") in utility.BARE else "utility", 65.0)] + [(x, "assist", 15.0 / len(helpers)) for x in helpers] + [(x, "trade", 20.0 / len(avenged)) for x in sorted(avenged)]
            total = sum(w for *_, w in parts)
            for pid, what, w in parts:
                give(pid, what, own * w / total)
            give(hit, "death", -own)
            row["trade"] = bool(avenged)
            if e.get("weapon") in utility.BARE and e["before"]["att" if side[who] > 0 else "def"] and "final" not in e["before"]:
                fixer = e["before"].get("defuse") is not None and begun is not None and begun[0] == who
                duels.append((row, flipped({**e, "side": side[who]}, fixer)))
            kills.append((e["t"], who, hit))
        elif e["kind"] == "damage" and who in side and hit in side and side[who] != side[hit]:
            give(who, "damage" if e.get("source") in utility.BARE else "utility", d * side[who])
            give(hit, "damage", -d * side[who])
        elif e["kind"] in ("plant", "defuse") and who in side:
            if e["kind"] == "defuse" and begun and begun[0] == who:
                clock -= begun[1]  # the change when the defuse began belongs to the one who finished it
                d += begun[1]
            give(who, "objective", d * side[who])
            foes = sorted(x for x in alive if side[x] != side[who]) or [x for x in side if side[x] != side[who]]
            for x in foes:  # nobody in particular lost the site, so the living opponents share it
                give(x, "objective", -d * side[who] / len(foes))
        else:
            clock += d
            if e["kind"] in ("defuse_start", "defuse_stop"):
                if e["kind"] == "defuse_start":
                    begun = (who, d)
                elif begun and begun[0] == who:  # a late stop from someone else changes nothing
                    begun = None
        out.append(row)
    for (row, _), v in zip(duels, odds.many([s for _, s in duels], elo)):  # the chance if the other player had won the duel
        row["flip"] = round(float(v), 4)
    clock += y - last
    mine = sum(sum(v.values()) * side[pid] for pid, v in swing.items() if pid)
    return float(p[0]), out, swing, clock, y, mine


def curve(r, odds, elo):
    """Win chance twice a second, with the state held between events."""
    changes = [(0.0, r["start"])] + [(e["t"], e["after"]) for e in r["events"]]
    times = [c[0] for c in changes]
    end = r["win"]["t"]
    grid = [i * 0.5 for i in range(int(end * 2) + 1)]
    sts = [{**changes[bisect_right(times, t) - 1][1], "t": t} for t in grid]
    points = [[t, round(float(v), 4)] for t, v in zip(grid, odds.many(sts, elo))]
    # The final clock tick may fall between two samples, including on a timeout.
    if grid[-1] < end:
        points.append([end, float(r["att_won"])])
    else:
        points[-1][1] = float(r["att_won"])
    return points


def setups(r):
    """Earlier team abilities whose zone held the spot where a victim died. Shown as evidence and never scored:
    on unseen matches such chains were no stronger than a dash in the same direction (utility_report.json)."""
    out = {}
    for e, rows in utility.kills(r):
        seen, best = set(), []
        links = next(l for hit, _, l in rows if hit)
        for ab, shape, _, who, cid in reversed(links):
            c = next(x for x in r["events"] if x["id"] == cid)
            if utility.KIND.get(ab, "control") != "control" and (who, ab) not in seen:
                seen.add((who, ab))
                best.append([who, ab, round(e["t"] - c["t"], 1), shape, c["cast"]])
        if best:
            out[e["id"]] = best[:3]
    return out


BODY, TOP_SPEED = 0.38, 7.2  # metres of shoulder room, metres per second (running with a knife is 6.75)


class Ground:
    """Game centimetres to viewer metres, what feet stand on, and routes a body can really take between samples."""

    def __init__(self, name):
        self.m, _, spread, _, _, _ = mapmesh.load(name)
        self.sp, self.F = mapmesh.Space(self.m), mapmesh.FINE
        d = lambda k: np.load(ingest.ROOT / ".derived" / f"{name}.{k}.npy")
        solid, self.tops = d("solid"), d("tops")
        n, k = solid.shape
        ground = mapmesh.sample(spread, *[(v.ravel() + 0.5) / self.F for v in np.mgrid[:n, :k]]).reshape(n, k)
        self.h = np.where(solid == 3, ground, d("stand"))  # under a deck people walk on the ground
        c = self.sp.c / self.F
        self.room = nd.distance_transform_edt(solid != 1) * c
        self.free = self.room >= BODY
        self.cliff = np.maximum(nd.maximum_filter(self.h, 3) - nd.minimum_filter(self.h, 3) - 0.22, 0)
        self.cost = np.where(self.free, 1 + 0.25 / np.maximum(self.room, 0.2) + 30 * self.cliff, -1)
        self.near = nd.distance_transform_edt(~self.free, return_distances=False, return_indices=True)

    def cell(self, X, Z):
        i, j = self.sp.grid(X, Z)
        return min(max(int(i * self.F), 0), self.h.shape[0] - 1), min(max(int(j * self.F), 0), self.h.shape[1] - 1)

    def point(self, i, j):
        X, Z = self.sp.world((i + 0.5) / self.F, (j + 0.5) / self.F)
        return float(X), float(Z)

    def xz(self, x, y):
        """Viewer X, Z. Standing inside the drawn shoulder room of a wall moves to the nearest free spot."""
        X, Z = y / 100 - self.sp.cy, -(x / 100 - self.sp.cx)
        c = self.cell(X, Z)
        return (X, Z) if self.free[c] else self.point(*self.near[(slice(None), *c)])

    def y(self, X, Z):
        return float(mapmesh.sample(self.h, *[[v * self.F] for v in self.sp.grid(X, Z)])[0])

    def at(self, x, y):
        X, Z = self.xz(x, y)
        return X, self.y(X, Z), Z

    def line(self, a, b):
        """Cells under a straight step, every 6 cm."""
        n = max(2, int(np.hypot(b[0] - a[0], b[1] - a[1]) / 0.06))
        u = np.linspace(0, 1, n)
        i, j = self.sp.grid(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u)
        return (i * self.F).astype(int).clip(0, self.h.shape[0] - 1), (j * self.F).astype(int).clip(0, self.h.shape[1] - 1)

    def climb(self, a, b):
        """Total climbing along a straight step, or None when it touches a wall."""
        c = self.line(a, b)
        return float(self.cliff[c].sum() / len(c[0]) * np.hypot(b[0] - a[0], b[1] - a[1])) if self.free[c].all() else None

    def route(self, a, b):
        """Corners of the shortest sensible way from a to b, both included."""
        k = self.climb(a, b)
        if k is not None and k < 0.02:
            return [a, b]
        ca, cb = self.cell(*a), self.cell(*b)
        for room in (160, 2000):
            lo = [max(0, min(ca[q], cb[q]) - room) for q in (0, 1)]
            box = tuple(slice(lo[q], max(ca[q], cb[q]) + room) for q in (0, 1))
            try:
                path, _ = route_through_array(self.cost[box], (ca[0] - lo[0], ca[1] - lo[1]), (cb[0] - lo[0], cb[1] - lo[1]), fully_connected=True, geometric=True)
                break
            except ValueError:
                path = None
        if path is None:
            return None  # no way on foot
        pts = [a, *(self.point(i + lo[0], j + lo[1]) for i, j in path[1:-1]), b]
        steps = np.cumsum([0] + [self.climb(p, q) or 0 for p, q in zip(pts, pts[1:])])
        out, i = [a], 0
        while i < len(pts) - 1:  # pull the string tight, never adding a wall or a climb
            j = len(pts) - 1
            while j > i + 1:
                k = self.climb(pts[i], pts[j])
                if k is not None and k <= steps[j] - steps[i] + 0.03:
                    break
                j = i + max(1, (j - i) * 3 // 4)
            out.append(pts[j])
            i = j
        return out

    def track(self, samples):
        """Legs walked on foot, joined by jumps of JUMP seconds where the player used a teleporter, a zipline or an ability."""
        legs, last = [[]], None
        for t, x, y in samples:
            here = self.xz(x, y)
            if last:
                way = self.route(last[1], here)
                far = sum(np.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(way, way[1:])) if way else 1e9
                if way is None or (far > 10 and far > 13 * (t - last[0] + 0.4)):
                    legs.append([])
            legs[-1].append((t, x, y))
            last = (t, here)
        out = []
        for leg in legs:
            T = self.walk(leg)
            if out and T:
                out.append([round(max(out[-1][0] + 0.001, T[0][0] - JUMP), 3), *out[-1][1:4], 0])
            out += T
        return out

    def walk(self, samples):
        """[t, X, Y, Z, gap]: gap is the silence in seconds that a point sits in, 0 at a measured point."""
        P, when, mark = [], [], []  # corners in order; which corner each sample is
        for k, (t, x, y) in enumerate(samples):
            here = self.xz(x, y)
            P += self.route(P[-1], here)[1:] if P else [here]
            mark.append(len(P) - 1)
            when.append(t)
        if len(P) < 2:
            return [[when[0], *(round(v, 2) for v in (P[0][0], self.y(*P[0]), P[0][1])), 0]] if P else []
        P = np.array(P)
        S = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
        t, s = np.array(when), S[mark]
        # Snapshots are stamped a little late or early, which reads as bursts of 10 to 19 m/s. Find the nearest motion
        # along the same way that never exceeds a run: halfway between the two tightest speed-limited envelopes.
        g = np.unique(np.r_[t, np.arange(t[0], t[-1], 0.1)])
        f = np.interp(g, t, s)
        reach = TOP_SPEED * np.abs(g[:, None] - g[None, :])
        f = ((f[None, :] + reach).min(1) + (f[None, :] - reach).max(1)) / 2
        # Heights along the way, with steps up and down turned into short hops that never cut into the block.
        q = np.arange(0, S[-1] + 0.1, 0.1)
        X, Z = np.interp(q, S, P[:, 0]), np.interp(q, S, P[:, 1])
        Y = mapmesh.sample(self.h, *[v * self.F for v in self.sp.grid(X, Z)])
        step = nd.maximum_filter1d(Y, 9) - nd.minimum_filter1d(Y, 9) > 0.45
        Y = np.where(nd.binary_dilation(step, iterations=4), np.maximum(Y, nd.gaussian_filter1d(nd.maximum_filter1d(Y, 9), 1.6)), Y)
        T = np.unique(np.r_[g, np.interp(np.r_[S, q[nd.binary_dilation(step, iterations=5)]], f + np.arange(len(f)) * 1e-9, g)])
        s = np.interp(T, g, f)
        k = np.searchsorted(t, T)
        gap = [0 if np.abs(t - v).min() < 1e-6 else t[min(i, len(t) - 1)] - t[max(i - 1, 0)] for v, i in zip(T, k)]
        raw = [[float(a) for a in row] for row in zip(T, np.interp(s, S, P[:, 0]), np.interp(s, q, Y), np.interp(s, S, P[:, 1]), gap)]
        return thin(raw)


def thin(T):
    """Drop points that a straight line between their neighbours already tells, within 1.5 cm."""
    keep, i = [0], 0
    while i < len(T) - 1:
        j = i + 1
        while j + 1 < len(T) and j - i < 60:
            a, b = np.array(T[i]), np.array(T[j + 1])
            mid = np.array(T[i + 1:j + 1])
            u = ((mid[:, 0] - a[0]) / max(b[0] - a[0], 1e-9))[:, None]
            if np.abs(a[1:4] + (b[1:4] - a[1:4]) * u - mid[:, 1:4]).max() > 0.015:
                break
            j += 1
        keep.append(j)
        i = j
    return [[round(T[k][0], 3), *(round(v, 3) for v in T[k][1:4]), round(T[k][4], 1)] for k in keep]


# How each ability leaves the hand. The data holds the caster's position and view, never the landing spot, so a landing spot
# is either taken from someone it hurt ("hit") or estimated along the recorded view ("aim"), or left open ("open").
FLIGHT = {
    "throw": ("recon-bolt", "haunt", "seize", "paint-shells", "shock-bolt", "snake-bite", "incendiary", "hot-hands", "nanoswarm", "frag-ment", "zero-point", "flash-drive",
              "flashpoint", "curveball", "blindside", "gravnet", "relay-bolt", "special-delivery", "poison-cloud", "mosh-pit", "slow-orb", "sonic-sensor", "cyber-cage", "dizzy"),
    "ground": ("prowler", "boom-bot", "wingman", "stealth-drone", "owl-drone", "trailblazer", "fakeout"),
    "wave": ("paranoia", "fault-line", "rolling-thunder", "saturate", "high-tide", "fast-lane", "undercut", "aftershock"),
    "place": ("arc-rose", "shear", "razorvine", "trapwire", "alarmbot", "turret", "spycam", "trademark", "barrier-mesh", "barrier-orb", "leer", "guiding-light"),
}
HOW = {a: k for k, v in FLIGHT.items() for a in v}


def landing(land, e, hits):
    """End point, how it was found, and the path the effect takes."""
    X, Z = e["cast"][1] / 100 - land.sp.cy, -(e["cast"][0] / 100 - land.sp.cx)
    start = np.array([X, e["cast"][2] / 100 + 0.2, Z])
    v = np.array([e["view"][1], e["view"][2], -e["view"][0]], float)
    v /= max(np.linalg.norm(v), 1e-6)
    kind = HOW.get(e["ability"], "self" if utility.KIND.get(e["ability"], "control") == "control" else "open")
    top = lambda p: float(land.tops[land.cell(p[0], p[2])])
    path, p = [start], start.copy()
    if kind in ("self", "open"):
        return None, kind, None
    if kind == "throw":
        s = v * 19 + np.array([0, 2.2, 0])
        for _ in range(160):
            q = p + s * 0.025
            s[1] -= 11 * 0.025
            if q[1] < top(q):
                break
            p = q
            path.append(p)
    else:
        flat = np.array([v[0], 0 if kind != "place" else v[1], v[2]])
        flat /= max(np.linalg.norm(flat), 1e-6)
        for k in range(int({"ground": 16, "wave": 24, "place": 12}[kind] / 0.25)):
            q = p + flat * 0.25
            c = land.cell(q[0], q[2])
            if kind == "ground" and not land.free[c] or kind == "place" and q[1] < top(q):
                break
            p = q
            path.append(p)
    how = "aim"
    if hits:
        p, how = np.array(hits[0]), "hit"
        path = [start * (1 - u) + p * u + np.array([0, 4 * 1.2 * u * (1 - u) if kind == "throw" else 0, 0]) for u in np.linspace(0, 1, 14)]
    elif kind != "wave":
        p = np.array([p[0], float(land.h[land.cell(p[0], p[2])]) if kind != "place" else p[1], p[2]])
    path = [path[int(i)] for i in np.linspace(0, len(path) - 1, min(len(path), 14))]
    return [round(float(a), 2) for a in p], how, [[round(float(a), 2) for a in q] for q in path]


def strengths():
    return winprob.elo_before()[1]


def find(sid):
    return pickle.loads((ingest.OUT / f"{sid}.v{ingest.VERSION}.pkl").read_bytes())


def export(sid, name, n):
    r = next(x for x in find(sid) if x["map"] == name and x["n"] == n)
    data, _ = pack(r, winprob.Odds(sid), strengths(), ingest.valid_games(), Ground(name), ratings())
    out = ingest.ROOT / "public" / "data" / "round.json"
    out.write_text(json.dumps(data), encoding="utf-8")
    print("wrote", out.name, name, "round", n, len(data["events"]), "events", out.stat().st_size // 1024, "KB")


def ratings():
    return json.loads((ingest.ROOT / "public" / "data" / "ratings.json").read_text(encoding="utf-8"))["players"]


_kit = None


def batch(job):
    """One map of one series: every round as its own file, with the number of track steps that cross a wall."""
    global _kit
    from threadpoolctl import threadpool_limits
    name, sids = job
    _kit = _kit or (None, strengths(), ingest.valid_games(), ratings())
    odds, elo, games, rate = _kit
    land, rows = Ground(name), []
    folder = ingest.ROOT / "public" / "data" / "rounds"
    with threadpool_limits(1):
        for sid in sids:
            odds = winprob.Odds(sid)
            for r in find(sid):
                if r["map"] != name:
                    continue
                key = f'{r["game"][:8]}_{r["n"]}'
                try:
                    data, _ = pack(r, odds, elo, games, land, rate)
                except Exception as ex:  # reported below, never hidden
                    rows.append((key, name, f"{type(ex).__name__}: {ex}", 0, 0))
                    continue
                (folder / f"{key}.json").write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
                cross = steps = 0
                for T in data["tracks"].values():
                    for a, b in zip(T, T[1:]):
                        k = max(2, int(max(abs(b[1] - a[1]), abs(b[3] - a[3])) / 0.06))
                        steps += 1
                        cross += b[0] - a[0] > JUMP + 0.005 and any(land.room[land.cell(a[1] + (b[1] - a[1]) * u / k, a[3] + (b[3] - a[3]) * u / k)] == 0 for u in range(k + 1))
                rows.append((key, name, "", steps, cross))
    return rows


def write_opening(data, tid, keys):
    """Finish the team export with a matching intro, including for unranked teams."""
    import coach

    available = set(keys)
    if not available:
        raise ValueError(f"No replay rounds for team {tid}. Check --team against the season.")
    season = data / "coach.json"
    summary = json.loads(season.read_bytes()) if season.is_file() else {"rounds":[],"teams":{}}
    headline = data / "headline.json"
    # Something proven about this team first. Otherwise about an opponent, which only counts with a round against them to show.
    finding = coach.headline(summary, headline, home=tid) or coach.headline({**summary, "home": tid}, headline)
    about = next((t for t, name in summary["teams"].items() if finding and name == finding["team"]), tid)
    candidates = []
    if finding:
        side, what = finding["side"], finding["what"]
        for row in summary["rounds"]:
            key = f'{row["game"][:8]}_{row["n"]}'
            if key not in available or row[side]!=about:
                continue
            if what != "map:"+row["map"] and not any(x[:2]==[side,what] for x in row["rows"]):
                continue
            supports = (row["won"]==(side=="att"))==(finding["gain"]>0)
            if supports:
                candidates.append((len(row["kills"]),key))
    if candidates:
        key = max(candidates)[1]
    else:
        # A round can be watchable even when the season evidence is inconclusive.
        headline.unlink(missing_ok=True)
        key = min(available)
    replay = json.loads((data/"rounds"/f"{key}.json").read_bytes())
    if tid not in (replay["att"],replay["def"]):
        raise ValueError(f"Replay {key} does not include team {tid}")
    replay["home"], replay["id"] = tid, key  # the page needs to know which round of the season this is
    temp = data/"round.json.tmp"
    temp.write_bytes(json.dumps(replay,separators=(",",":")).encode())
    temp.replace(data/"round.json")


def team(tid):
    from collections import defaultdict
    from concurrent.futures import ProcessPoolExecutor
    (ingest.ROOT / "public" / "data" / "rounds").mkdir(exist_ok=True)
    jobs = defaultdict(set)
    for g in ingest.valid_games().values():
        if tid in (g["team1_id"], g["team2_id"]):
            jobs[g["map"]].add(g["series_id"])
    # every pickle holds a whole series, so split the work by map and three series
    work = [(m, sorted(s)[i:i + 3]) for m, s in jobs.items() for i in range(0, len(s), 3)]
    with ProcessPoolExecutor(8) as pool:
        rows = [x for part in pool.map(batch, work) for x in part]
    bad = [r for r in rows if r[2]]
    data = ingest.ROOT / "public" / "data"
    print("rounds", len(rows) - len(bad), "failed", len(bad), bad[:5], "track steps", sum(r[3] for r in rows), "through walls", sum(r[4] for r in rows))
    if bad:
        raise RuntimeError(f"{len(bad)} replay exports failed")
    keys = sorted(r[0] for r in rows)
    if len(set(keys)) != len(keys):
        raise ValueError("Duplicate replay IDs in team export")
    write_opening(data,tid,keys)
    (data/"rounds"/"index.json").write_text(json.dumps(keys),encoding="utf-8")
    for m in jobs:
        print(m, "rounds", sum(r[1] == m for r in rows), "through walls", sum(r[4] for r in rows if r[1] == m))


def pack(r, odds, elo, games, land, ratings):
    sid, name, n, g = r["series"], r["map"], r["n"], games[r["game"]]
    d = elo[sid][r["att"]] - elo[sid][r["def"]]
    p0, ev, swing, clock, y, _ = analyse(r, odds, d)
    names = {g["team1_id"]: g["team1_name"], g["team2_id"]: g["team2_name"]}
    chains = setups(r)
    by_id = {(e["t"], e["kind"], e.get("actor"), e.get("target")): e["id"] for e in r["events"]}
    for e in ev:
        found = chains.get(by_id.get((e["t"], e["kind"], e.get("actor"), e.get("target"))))
        if found:
            e["setup"] = [[w, a, age, s, [round(v, 2) for v in land.at(c[0], c[1])]] for w, a, age, s, c in found]
    from rating import ROLE  # rating.py builds on this module
    raw = {pid: [] for pid in r["players"]}
    for t, pid, x, yy in r["snaps"]:
        raw[pid].append((t, x, yy))
    tracks = {pid: land.track(v) for pid, v in raw.items()}
    for e in ev:
        if e["kind"] == "ability" and "cast" in e and "view" in e:
            hits = [land.at(*x["bpos"]) for x in ev if x.get("source") == e["ability"] and x.get("actor") == e["actor"] and "bpos" in x and 0 < x["t"] - e["t"] < 12]
            e["to"], e["how"], e["path"] = landing(land, e, hits)
            e["family"] = utility.KIND.get(e["ability"], "control")
    for e in ev:
        for k in ("apos", "bpos"):
            if k in e:
                e[k] = [round(v, 2) for v in land.at(*e[k])]
        if "cast" in e:
            x, yy, z = e["cast"]
            X, Y, Z = land.at(x, yy)
            e["cast"] = [round(X, 2), round(Y, 2), round(Z, 2)]
            vx, vy, vz = e["view"]
            e["view"] = [round(vy, 3), round(vz, 3), round(-vx, 3)]
    data = {"series": sid, "map": name, "round": n, "date": g["started_at"][:10], "patch": g["patch"], "teams": names,
            "att": r["att"], "def": r["def"], "winner": r["win"]["team"], "how": r["win"]["type"], "end": r["win"]["t"], "model": odds.kind,
            "p0": round(p0, 4), "clock": round(clock, 4), "curve": curve(r, odds, d),
            "players": {pid: {**{k: v[k] for k in ("name", "team", "agent", "loadout", "armor", "items")}, "role": ROLE.get(v["agent"], "Duelist"), "rating": ratings.get(pid), "swing": {k: round(x, 4) for k, x in swing[pid].items()}}
                        for pid, v in r["players"].items()}, "tracks": tracks, "events": ev}
    return data, swing


def rank(team, only=None):
    """Rounds the team won from the worst spot, with utility in the chain: candidates for the showcase."""
    odds, elo, best, worst = None, strengths(), [], 0.0
    sids = sorted({g["series_id"] for g in ingest.valid_games().values() if team in (g["team1_id"], g["team2_id"]) and (only is None or g["map"] == only)})
    for sid in sids:
        odds = winprob.Odds(sid)
        for r in find(sid):
            d = elo[sid][r["att"]] - elo[sid][r["def"]]
            p0, ev, swing, clock, y, mine = analyse(r, odds, d)
            worst = max(worst, abs(p0 + clock + mine / 2 - y))
            if r["win"]["team"] != team or (only and r["map"] != only):
                continue
            s = 1 if r["att"] == team else -1
            low = min((e["p"] if s > 0 else 1 - e["p"]) for e in ev)
            k = [e for e in ev if e["kind"] == "kill"]
            best.append((round(low, 3), sid, r["map"], r["n"], len(k), sum(bool(e.get("assists")) for e in k), r["win"]["type"], round(r["win"]["t"])))
    print("largest bookkeeping error:", round(worst, 6))
    for b in sorted(best)[:15]:
        print(*b)


if __name__ == "__main__":
    if sys.argv[1] == "--rank":
        rank(*sys.argv[2:])
    elif sys.argv[1] == "--team":
        team(sys.argv[2])
    else:
        export(sys.argv[1], sys.argv[2], int(sys.argv[3]))
