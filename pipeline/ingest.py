"""Turn GRID VALORANT feeds into compact per-series tables of rounds, events and position samples.

Derived files hold licensed data: they stay in .derived/ and are never committed or published.
Usage: python ingest.py [series_id ...]     (no ids = every series with a valid game)
"""
import csv
import io
import os
import pickle
import re
import sys
from concurrent.futures import ProcessPoolExecutor, as_completed
from datetime import datetime
from pathlib import Path

import orjson
import zstandard

ROOT = Path(os.getenv("SWING_OUTPUT_DIR",Path(__file__).resolve().parents[1])).resolve()
DATA = Path(os.environ.get("STL_DATA_DIR", ROOT.parent / "grid-data" / "stl-hackathon-2026-grid-starter"))
OUT = ROOT / ".derived" / "series"
VERSION = 4


def lines(path):
    with open(path, "rb") as f:
        yield from io.BufferedReader(zstandard.ZstdDecompressor().stream_reader(f), 1 << 20)


_FRACTION = re.compile(r"\.(\d+)")


def ts(s):
    s = _FRACTION.sub(lambda m: "." + m.group(1)[:6].ljust(6, "0"), s).replace("Z", "+00:00")
    return datetime.fromisoformat(s).timestamp()


def in_onedrive(path):
    """Check both standard OneDrive names and custom sync roots on Windows."""
    resolved = Path(path).resolve()
    if any(s.casefold()=="onedrive" or s.casefold().startswith("onedrive - ") for s in resolved.parts):
        return True
    return any(resolved.is_relative_to(Path(os.environ[key]).resolve())
               for key in ("OneDrive","OneDriveCommercial","OneDriveConsumer") if os.environ.get(key))


def valid_games():
    with open(DATA / "meta" / "games.csv", encoding="utf-8") as f:
        return {r["game_id"]: r for r in csv.DictReader(f) if r["title"] == "val" and r["session_valid"].lower() == "true"}


def reverted_ids(path):
    """Events later undone by a '-!' event. A cheap byte test skips almost every line."""
    out = set()
    for raw in lines(path):
        if b"-!" not in raw:
            continue
        for e in orjson.loads(raw)["events"]:
            if "-!" in e["type"]:
                rid = e.get("revertedEventId") or (e.get("action") if isinstance(e.get("action"), dict) else {}).get("revertedEventId")
                if rid:
                    out.add(rid)
    return out


class Round:
    def __init__(self, gid, n, t0, game):
        self.gid, self.n, self.t0 = gid, n, t0
        self.side, self.players, self.loadout = {}, {}, {}
        for team in game["teams"]:
            self.side[team["id"]] = team["side"]
            for p in team.get("players", []):
                if p.get("participationStatus") == "inactive":
                    continue  # a listed substitute who is not on the server
                self.players[p["id"]] = {
                    "name": p["name"], "team": team["id"], "agent": (p.get("character") or {}).get("id"),
                    "loadout": p.get("loadoutValue") or 0, "armor": p.get("currentArmor") or 0,
                    "items": [i["id"] for i in (p.get("inventory") or {}).get("items", [])],
                }
        self.alive = set(self.players)
        # Health plus armour. The feed takes damage off health alone and settles armour only at death.
        self.hp = {p: 100 + v["armor"] for p, v in self.players.items()}
        self.plant = None
        self.fixer = self.defuse = None  # who is on the spike, and since when
        self.over = None  # 1 or 0 for the attackers once the spike has decided the round
        self.half = False  # a defuse stopped halfway starts again from there
        self.events, self.snaps, self.last = [], [], {}
        self.win = None

    def state(self, t):
        att = [p for p in self.players if self.side[self.players[p]["team"]] == "attacker"]
        dfn = [p for p in self.players if p not in att]
        f = lambda ids: [p for p in ids if p in self.alive]
        return {
            "t": t, "att": len(f(att)), "def": len(f(dfn)),
            "att_hp": sum(self.hp[p] for p in f(att)), "def_hp": sum(self.hp[p] for p in f(dfn)),
            "att_load": sum(self.players[p]["loadout"] for p in f(att)), "def_load": sum(self.players[p]["loadout"] for p in f(dfn)),
            "plant": self.plant, "defuse": self.defuse, "half": self.half,
            **({} if self.over is None else {"final": self.over}),
        }

    def let_go(self, t):
        if self.defuse is not None:
            self.half = self.half or t - self.defuse >= 3.5
        self.fixer = self.defuse = None


KEEP = {
    "player-killed-player": "kill", "player-selfkilled-player": "selfkill", "player-teamkilled-player": "teamkill",
    "player-damaged-player": "damage", "player-used-ability": "ability", "player-completed-plantBomb": "plant",
    "player-completed-defuseBomb": "defuse", "player-completed-explodeBomb": "explode",
    "player-revived-player": "revive", "player-selfrevived-player": "revive",
    "player-completed-beginDefuseBomb": "defuse_start", "player-completed-stopDefuseBomb": "defuse_stop",
}


def only_key(d):
    return next(iter(d)) if d else None


def parse(sid, games, feed=None, extra=None):
    """`feed` and `extra` (ability positions) are only needed for a file from outside the data set."""
    feed = feed or DATA / "val" / f"events_{sid}_grid.jsonl.zst"
    dead_events = reverted_ids(feed)
    rounds, cur = [], None
    for raw in lines(feed):
        env = orjson.loads(raw)
        now = None
        for e in env["events"]:
            kind = e["type"]
            if "-!" in kind or e["id"] in dead_events:
                continue
            state = e.get("seriesState") or {}
            if kind == "round-ended-freezetime" and e.get("includesFullState"):
                cur = None
                game = state["games"][-1]
                if game["id"] in games and game.get("segments"):
                    now = ts(env["occurredAt"])
                    cur = Round(game["id"], game["segments"][-1]["sequenceNumber"], now, game)
                    cur.bounds = (game.get("map") or {}).get("bounds")
                    if len(cur.players) != 10 or set(cur.side.values()) != {"attacker", "defender"}:
                        cur = None
            if cur is None:
                continue
            if now is None:
                now = ts(env["occurredAt"])
            t = round(now - cur.t0, 3)
            for g in state.get("games", []):
                if g["id"] != cur.gid:
                    continue
                for team in g.get("teams", []):
                    for p in team.get("players", []):
                        pos = p.get("position")
                        if pos and p["id"] in cur.alive:
                            xy = (round(pos["x"]), round(pos["y"]))
                            prev = cur.last.get(p["id"])
                            if prev is None or t - prev[0] >= 0.19:  # at most about 5 samples a second
                                cur.snaps.append((t, p["id"], *xy))
                                cur.last[p["id"]] = (t, xy)
            k = KEEP.get(kind)
            a, b = e.get("actor") or {}, e.get("target") or {}
            if k:
                ag, bg = ((x.get("state") or {}).get("game") or {} for x in (a, b))
                delta = ((a.get("stateDelta") or {}).get("game") or {})
                row = {"id": e["id"], "t": t, "kind": k, "actor": a.get("id"), "before": cur.state(t)}
                for key, st in (("apos", ag), ("bpos", bg)):
                    if st.get("position"):
                        row[key] = (round(st["position"]["x"]), round(st["position"]["y"]))
                if k == "ability":
                    row["ability"] = b.get("id")
                elif k in ("kill", "damage", "selfkill", "teamkill", "revive"):
                    row["target"] = b.get("id") if b.get("type") == "player" else a.get("id")
                if k == "kill":
                    row["weapon"] = only_key(delta.get("weaponKills"))
                    # Teammates whose stats this same event changed by an assist.
                    row["assists"] = assists(e, row["actor"])
                if k == "damage":
                    row["amount"] = delta.get("damageDealt") or 0
                    src = delta.get("damageDealtSources") or []
                    row["source"] = src[0]["source"]["name"] if src else None
                    if row["target"] in cur.hp:
                        cur.hp[row["target"]] = max(1, cur.hp[row["target"]] - row["amount"])
                if k in ("kill", "selfkill", "teamkill"):
                    cur.alive.discard(row["target"])
                    if row["target"] == cur.fixer:
                        cur.let_go(t)
                elif k == "revive" and row["target"] in cur.hp:
                    cur.alive.add(row["target"])
                    cur.hp[row["target"]] = 100
                elif k == "plant":
                    cur.plant = t
                elif k in ("defuse", "explode"):
                    cur.over = int(k == "explode")
                elif k == "defuse_start":
                    cur.let_go(t)
                    cur.fixer, cur.defuse = row["actor"], t
                elif k == "defuse_stop" and row["actor"] == cur.fixer:
                    cur.let_go(t)
                row["after"] = cur.state(t)
                cur.events.append(row)
            if kind == "team-won-round":
                cur.win = {"team": a["id"], "type": ((a.get("stateDelta") or {}).get("round") or {}).get("winType"), "t": t}
                rounds.append(cur)
                cur = None
    sup = {}
    path = extra or DATA / "val-ability-supplements" / f"{sid}.jsonl.zst"
    if path.exists():
        for raw in lines(path):
            s = orjson.loads(raw)
            if s.get("grid_event_id") and s.get("interpolated"):
                p, v = s["interpolated"]["position"], s["interpolated"]["view"]
                sup[s["grid_event_id"]] = ([round(p[c]) for c in "xyz"], [round(v[c], 3) for c in "xyz"], s["quality"])
    out = []
    for r in rounds:
        for ev in r.events:
            if ev["kind"] == "ability" and ev["id"] in sup:
                ev["cast"], ev["view"], ev["quality"] = sup[ev["id"]]
        att = next(t for t, s in r.side.items() if s == "attacker")
        out.append({"series": sid, "game": r.gid, "n": r.n, "map": games[r.gid]["map"], "bounds": r.bounds, "att": att,
                    "def": next(t for t in r.side if t != att), "win": r.win, "t0": r.t0, "att_won": r.win["team"] == att,
                    "players": r.players, "events": r.events, "snaps": r.snaps, "start": start_state(r)})
    return out


def start_state(r):
    """Full-strength state at the moment the round goes live."""
    load = lambda s: sum(p["loadout"] for p in r.players.values() if r.side[p["team"]] == s)
    pool = lambda s: sum(100 + p["armor"] for p in r.players.values() if r.side[p["team"]] == s)
    return {"t": 0, "att": 5, "def": 5, "att_hp": pool("attacker"), "def_hp": pool("defender"), "att_load": load("attacker"), "def_load": load("defender"), "plant": None, "defuse": None, "half": False}


def assists(e, killer):
    out = []
    for g in (e.get("seriesStateDelta") or {}).get("games", []):
        for team in g.get("teams", []):
            for p in team.get("players", []):
                if p["id"] != killer and p.get("killAssistsGiven"):
                    out.append(p["id"])
    return out


def work(sid):
    target = OUT / f"{sid}.v{VERSION}.pkl"
    if os.getenv("SWING_REBUILD") or not target.exists():
        rows = parse(sid, valid_games())
        tmp = target.with_suffix(".tmp")
        tmp.write_bytes(pickle.dumps(rows, protocol=5))
        tmp.replace(target)
        return sid, len(rows)
    return sid, -1


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    ids = sys.argv[1:] or sorted({g["series_id"] for g in valid_games().values()})
    done = failed = 0
    with ProcessPoolExecutor(min(12, len(ids))) as pool:
        jobs = {pool.submit(work, s): s for s in ids}
        for j in as_completed(jobs):
            try:
                j.result()
                done += 1
            except Exception as ex:  # report and keep going; a failed series is listed, never hidden
                failed += 1
                print("FAILED", jobs[j], type(ex).__name__, ex, flush=True)
            if (done + failed) % 100 == 0:
                print(done + failed, "/", len(ids), flush=True)
    print("done", done, "failed", failed)
    if failed:
        sys.exit(1)
