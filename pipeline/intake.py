"""Drop in a match file, get the full review: rounds in 3D, turning points, players, habits.

A small local service for the page. It listens on this computer only and keeps every file here.
Usage: python intake.py serve | run FILE [ABILITY_FILE]
"""
import json
import re
import secrets
import shutil
import sys
import threading
import time
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor, as_completed
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

import orjson
import zstandard

import coach
import export_round
import ingest
import winprob

PORT = 5191
BOX = ingest.ROOT / ".derived" / "intake"
DATA = ingest.ROOT / "public" / "data"
MATCHES = DATA / "matches"
MAX_FILE, MAX_OPEN = 400 << 20, 4 << 30  # bytes as sent, bytes once unpacked
JOBS, LOCK = {}, threading.Lock()


class Refused(Exception):
    """Something about the file that the person can act on."""


TTL = 3600
ACTIVE = set()
UPLOAD = threading.Lock()


def cleanup():
    cutoff = time.time()-TTL
    with LOCK:
        for job,state in list(JOBS.items()):
            if state.get("finished",float("inf")) < cutoff:
                del JOBS[job]
        if not BOX.exists():
            return
        for path in BOX.iterdir():
            if not re.fullmatch(r"[0-9a-f]{16}\.(part|jsonl\.zst)",path.name) or path.name[:16] in ACTIVE:
                continue
            try:
                if path.stat().st_mtime < cutoff:
                    path.unlink()
            except OSError:
                continue  # retry next sweep


class Server(ThreadingHTTPServer):
    sweep = 0
    def service_actions(self):
        super().service_actions()
        if time.monotonic() >= self.sweep:
            cleanup()
            self.sweep = time.monotonic()+60


def check_output(path):
    if ingest.in_onedrive(path):
        raise Refused("Choose a local SWING_OUTPUT_DIR outside OneDrive before analysing match files.")


def ready():
    check_output(BOX)
    check_output(DATA)
    required = [winprob.MODEL, DATA / "ratings.json", ingest.DATA / "meta" / "games.csv"]
    if not all(path.is_file() for path in required):
        raise Refused("Build the local season first with python pipeline/build.py --real.")


def store(stream, size):
    # Serialize disk reservations without blocking status polling.
    with UPLOAD:
        return _store(stream,size)


def _store(stream, size):
    """Saves an upload as a compressed file and says what it is."""
    if not 0 < size <= MAX_FILE:
        raise Refused("The file is empty or larger than 400 MB.")
    check_output(BOX)
    BOX.mkdir(parents=True, exist_ok=True)
    if shutil.disk_usage(BOX).free < (512 << 20) + 3*size:
        raise Refused("Not enough disk space. Free some space and try again.")
    name = secrets.token_hex(8)
    with LOCK:
        ACTIVE.add(name)
    raw, path = BOX / f"{name}.part", BOX / f"{name}.jsonl.zst"
    try:
        with open(raw, "wb") as f:
            left = size
            while left:
                b = stream.read(min(1 << 20, left))
                if not b:
                    raise Refused("The upload was cut off. Try again.")
                f.write(b)
                left -= len(b)
        with open(raw, "rb") as f:
            head = f.read(12)
        if head[:4] == b"\x28\xb5\x2f\xfd":
            raw.replace(path)
        elif head.lstrip()[:1] == b"{":
            with open(raw, "rb") as a, open(path, "wb") as b:
                zstandard.ZstdCompressor(level=3).copy_stream(a, b)
        elif head[4:8] == b"ftyp" or head[:4] in (b"\x1a\x45\xdf\xa3", b"RIFF"):
            raise Refused("This is a video. Add the match file first, then attach the video to its review.")
        else:
            raise Refused("This is not a GRID match file (.jsonl or .jsonl.zst).")
        return name, kind(path)
    except Exception:
        path.unlink(missing_ok=True)
        raise
    finally:
        with LOCK:
            ACTIVE.discard(name)
        raw.unlink(missing_ok=True)


def kind(path):
    try:
        first = orjson.loads(next(ingest.lines(path)))
    except (StopIteration, ValueError, zstandard.ZstdError):
        path.unlink(missing_ok=True)
        raise Refused("The file could not be read: it is empty, damaged or not a GRID match file.") from None
    if isinstance(first, dict) and "grid_event_id" in first:
        return "abilities"
    if isinstance(first, dict) and "events" in first and "seriesId" in first:
        return "match"
    path.unlink(missing_ok=True)
    raise Refused("This is not a GRID match file: it has no list of events.")


def describe(path):
    try:
        return contents(path)
    except (ValueError, KeyError, TypeError, AttributeError, zstandard.ZstdError):
        raise Refused("The file is damaged or cut off. Download it again and retry.") from None


def contents(path):
    """Series, maps, teams and scores as the file itself tells them."""
    sid, games, names, size = None, {}, {}, 0
    for raw in ingest.lines(path):
        size += len(raw)
        if size > MAX_OPEN:
            raise Refused("The file unpacks to more than 4 GB.")
        env = orjson.loads(raw)
        sid = sid or str(env["seriesId"])
        for e in env["events"]:
            st = e.get("seriesState") or {}
            for t in st.get("teams", []):
                if t.get("name"):
                    names[t["id"]] = t["name"]
            for g in st.get("games", []):
                o = games.setdefault(g["id"], {"score": {}, "at": env["occurredAt"], "finished": False})
                o["n"] = g.get("sequenceNumber", o.get("n"))
                o["finished"] = g.get("finished", o["finished"])
                if (g.get("map") or {}).get("name"):
                    o["map"] = g["map"]["name"]
                for t in g.get("teams", []):
                    if t.get("name"):
                        names[t["id"]] = t["name"]
                    if "score" in t:
                        o["score"][t["id"]] = t["score"]
    if not any("map" in g for g in games.values()):
        raise Refused("No VALORANT maps in this file.")
    # an abandoned start of a map is replaced by its restart
    best = {}
    for gid, g in games.items():
        if "map" in g and sum(g["score"].values()) and (g["n"] not in best or sum(g["score"].values()) >= sum(games[best[g["n"]]]["score"].values())):
            best[g["n"]] = gid
    if not best:
        raise Refused("No played rounds in this file.")
    out, meta = {}, ingest.valid_games()
    for gid in best.values():
        g = games[gid]
        a, b = sorted(g["score"])[:2]
        out[gid] = {"series_id": sid, "game_id": gid, "game_number": g["n"], "map": g["map"], "patch": meta.get(gid, {}).get("patch", ""), "started_at": g["at"], "team1_id": a, "team2_id": b,
                    "team1_name": names.get(a, "Team 1"), "team2_name": names.get(b, "Team 2"), "team1_score": g["score"][a], "team2_score": g["score"][b], "finished": g["finished"]}
    return sid, out


def moments(r, data, swing):
    """What the report says about one round."""
    win, s = r["win"]["team"], 1 if r["win"]["team"] == r["att"] else -1
    of = lambda p: p if s > 0 else 1 - p
    ev = [e for e in data["events"] if e["kind"] in ("kill", "plant", "defuse", "explode") or e["kind"] == "defuse_start" and abs(e["d"]) >= .05]
    curve = data["curve"][::2]
    if curve[-1][0] != data["curve"][-1][0]:
        curve.append(data["curve"][-1])
    low = min([(of(data["p0"]), 0.0)] + [(of(e["p"]), e["t"]) for e in data["events"] if "p" in e and e["kind"] not in ("defuse", "explode")])
    steps = [{"t": e["t"], "kind": e["kind"], "who": e.get("actor"), "on": e.get("target"), "with": e.get("weapon"), "d": round(e["d"], 3), "p": round(e["p"], 3)} for e in ev]
    count = {p: [0, 0, 0] for p in r["players"]}
    for e in ev:
        if e["kind"] == "kill" and e.get("actor") in count and e.get("target") in count and r["players"][e["actor"]]["team"] != r["players"][e["target"]]["team"]:
            count[e["actor"]][0] += 1
            count[e["target"]][1] += 1
            for x in e.get("assists") or []:
                if x in count and x != e["actor"]:
                    count[x][2] += 1
    return {"id": f'{r["game"][:8]}_{r["n"]}', "game": r["game"], "map": r["map"], "n": r["n"], "att": r["att"], "def": r["def"], "winner": win, "how": r["win"]["type"], "end": r["win"]["t"], "t0": r["t0"],
            "low": [round(low[0], 3), low[1]], "curve": [[t, round(p, 3)] for t, p in curve], "steps": steps, "count": count,
            "swing": {p: {k: round(v, 4) for k, v in x.items()} for p, x in swing.items()}}


_kit = None


def chunk(job):
    global _kit
    from threadpoolctl import threadpool_limits
    sid, elo, games, rounds = job
    _kit = _kit or (export_round.ratings(), {})
    rate, lands = _kit
    odds = winprob.Odds(sid, upload=True)
    name, out = rounds[0]["map"], []
    if name not in lands:
        lands[name] = export_round.Ground(name) if (ingest.ROOT / ".derived" / f"{name}.solid.npy").exists() else None
    with threadpool_limits(1):
        rows = coach.rows_of(sid, elo, rounds, odds)
        for r, row in zip(rounds, rows):
            if lands[name]:
                data, swing = export_round.pack(r, odds, {sid: defaultdict(float, elo)}, games, lands[name], rate)
            else:  # a map we have no walls for: everything but 3D
                p0, ev, swing, *_ = export_round.analyse(r, odds, elo.get(r["att"], 0) - elo.get(r["def"], 0))
                data = {"p0": p0, "events": ev, "curve": export_round.curve(r, odds, elo.get(r["att"], 0) - elo.get(r["def"], 0))}
            m = moments(r, data, swing)
            m["seen"] = row["seen"]
            out.append((m, row, data if lands[name] else None))
    return out


def strength(sid, teams):
    _, before = winprob.elo_before()
    if sid in before:
        return dict(before[sid]), True
    last = {}
    for v in before.values():
        last.update(v)
    return {t: last.get(t, 0.0) for t in teams}, all(t in last for t in teams)


def peers():
    """How often top teams do each thing, per map and side."""
    n = defaultdict(lambda: [0, 0])
    if coach.OUT.exists():
        for r in json.loads(coach.OUT.read_text(encoding="utf-8"))["rounds"]:
            for s, what, yes, *_ in r["rows"]:
                if yes is not None:
                    for m in (r["map"], "*"):
                        n[what, s, m][0] += yes
                        n[what, s, m][1] += 1
    return n


def analyse(path, extra=None, say=lambda *a: None, *, force_pool=False):
    ready()
    say("Reading the match file", 0.05)
    sid, games = describe(path)
    if not re.fullmatch(r"[\w-]{1,40}", sid):
        raise Refused("The match number in this file is not valid.")
    say("Following every player and event", 0.15)
    rounds = ingest.parse(sid, games, path, extra)
    if not rounds:
        raise Refused("No complete rounds with ten players in this file.")
    teams = sorted({t for r in rounds for t in (r["att"], r["def"])})
    elo, known = strength(sid, teams)
    by = defaultdict(list)
    for r in rounds:
        by[r["game"]].append(r)
    work = [(sid, elo, games, v[i:i + 6]) for v in by.values() for i in range(0, len(v), 6)]
    parts = []
    # Avoid spawning and loading several copies of the model for a small 2D review.
    small = not force_pool and len(rounds)<=30 and not any((ingest.ROOT / ".derived" / f"{r['map']}.solid.npy").exists() for r in rounds)
    if small:
        for w in work:
            parts.extend(chunk(w))
            say(f"Scoring rounds, {len(parts)} of {len(rounds)}", .2+.7*len(parts)/len(rounds))
    else:
        with ProcessPoolExecutor(min(6, len(work))) as pool:
            for f in as_completed([pool.submit(chunk, w) for w in work]):
                parts += f.result()
                say(f"Rebuilding rounds in 3D, {len(parts)} of {len(rounds)}", 0.2 + 0.7 * len(parts)/len(rounds))
    say("Writing the review", 0.95)
    (DATA / "rounds").mkdir(parents=True, exist_ok=True)
    MATCHES.mkdir(parents=True, exist_ok=True)
    built = []
    for m, _, data in parts:
        m["open"] = data is not None
        if data:
            (DATA / "rounds" / f'{m["id"]}.json').write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
            built.append(m["id"])
    order = {g: (int(v["game_number"]), v["map"]) for g, v in games.items()}
    parts.sort(key=lambda x: (order[x[0]["game"]], x[0]["n"]))
    base, habits = peers(), defaultdict(lambda: [0, 0, 0.0, []])
    for m, row, _ in parts:
        for s, what, yes, p, t, at, who in row["rows"]:
            if yes is None:
                continue
            h = habits[m["att"] if s == "att" else m["def"], what, s]
            a, b = base[what, s, m["map"]] if base[what, s, m["map"]][1] >= 100 else base[what, s, "*"]
            h[0] += yes
            h[1] += 1
            h[2] += a / b if b else 0
            if yes:
                h[3].append([m["id"], t])
    # the same start of time for the whole match, so one mark lines up a recording with every round
    zero = min(m["t0"] for m, *_ in parts)
    for m, *_ in parts:
        m["t0"] = round(m["t0"] - zero, 2)
    names = {p: [v["name"], v["team"], v["agent"]] for r in rounds for p, v in r["players"].items()}
    report = {"id": sid, "teams": {t: next(g[f"team{i}_name"] for g in games.values() for i in "12" if g[f"team{i}_id"] == t) for t in teams}, "date": min(g["started_at"] for g in games.values())[:10], "known": known, "whole": all(g["finished"] for g in games.values()),
              "games": [{"id": g, "map": v["map"], "n": int(v["game_number"]), "score": {v["team1_id"]: int(v["team1_score"]), v["team2_id"]: int(v["team2_score"])}} for g, v in sorted(games.items(), key=lambda x: order[x[0]])],
              "players": names, "abilities": any(e["kind"] == "ability" and "cast" in e for r in rounds for e in r["events"]), "rounds": [m for m, *_ in parts],
              "habits": [{"team": t, "what": w, "side": s, "yes": a, "n": n, "usual": round(b, 1), "where": x} for (t, w, s), (a, n, b, x) in habits.items()]}
    (MATCHES / f"{sid}.json").write_text(json.dumps(report, separators=(",", ":")), encoding="utf-8")
    with LOCK:
        merge(DATA / "rounds" / "index.json", lambda v: sorted(set(v or []) | set(built)))
        merge(MATCHES / "index.json", lambda v: [x for x in v or [] if x["id"] != sid] + [{"id": sid, "teams": list(report["teams"].values()), "date": report["date"], "maps": [g["map"] for g in report["games"]], "rounds": len(rounds)}])
    say("Done", 1.0)
    return sid


def merge(path, f):
    old = json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
    path.write_text(json.dumps(f(old)), encoding="utf-8")


def start(feed, extra):
    path = lambda n: BOX / f"{n}.jsonl.zst"
    job = secrets.token_hex(8)
    ids = [feed] + ([extra] if extra is not None else [])
    with LOCK:
        if any("finished" not in j for j in JOBS.values()):
            raise Refused("Another match is being analysed. Wait for it to finish.")
        if feed == extra or not all(isinstance(n,str) and re.fullmatch(r"[0-9a-f]{16}",n)
                                              and n not in ACTIVE and path(n).is_file() for n in ids):
            raise Refused("The file is no longer here. Add it again.")
        ACTIVE.update(ids)
        state = JOBS[job] = {"step": "Waiting", "share": 0.0, "match": None, "error": None, "began": time.time()}

    def run():
        try:
            state["match"] = analyse(path(feed), path(extra) if extra else None, lambda s, x: state.update(step=s, share=x))
        except Refused as e:
            state["error"] = str(e)
        except Exception as e:  # shown to the person, with the detail kept in the log
            import traceback
            traceback.print_exc()
            state["error"] = f"The analysis stopped on an unexpected problem ({type(e).__name__})."
        finally:
            state["took"] = round(time.time() - state["began"], 1)
            with LOCK:
                ACTIVE.difference_update(ids)
                state["finished"] = time.time()
                for n in ids:
                    try:
                        path(n).unlink(missing_ok=True)
                    except OSError:
                        pass  # retry during sweep

    try:
        threading.Thread(target=run, daemon=True).start()
    except Exception:
        with LOCK:
            ACTIVE.difference_update(ids)
            del JOBS[job]
        raise
    return job


class Api(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def send(self, code, data):
        b = json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b)))
        if code >= 400:
            self.send_header("Connection", "close")  # an unread body must not be taken for the next request
            self.close_connection = True
        self.end_headers()
        self.wfile.write(b)

    def own(self):
        """Only pages served from this computer may talk to the service."""
        host = urlparse("//" + (self.headers.get("Host") or "")).hostname
        origin = self.headers.get("Origin")
        return host in ("localhost", "127.0.0.1") and (not origin or urlparse(origin).hostname in ("localhost", "127.0.0.1"))

    def do_GET(self):
        if not self.own():
            return self.send(403, {"error": "Not allowed."})
        m = re.fullmatch(r"/api/job/([0-9a-f]{16})", urlparse(self.path).path)
        if m:
            with LOCK:
                status = JOBS.get(m[1],{}).copy()
            if status:
                return self.send(200,status)
        if self.path == "/api/ready":
            try:
                ready()
            except Refused as e:
                return self.send(503, {"ok": False, "error": str(e)})
            return self.send(200, {"ok": True})
        self.send(404, {"error": "Not found."})

    def do_POST(self):
        if not self.own() or self.headers.get("X-Intake") != "1":  # a header other sites cannot send here
            return self.send(403, {"error": "Not allowed."})
        try:
            size = int(self.headers.get("Content-Length") or 0)
            if self.path == "/api/file":
                try:
                    ready()
                except Refused:
                    # The body was not read, so the connection cannot be reused.
                    self.close_connection = True
                    raise
                name, what = store(self.rfile, size)
                return self.send(200, {"file": name, "kind": what})
            if self.path == "/api/run" and 0 < size < 1000:
                q = json.loads(self.rfile.read(size))
                ids = [q.get("feed"), q.get("extra")]
                return self.send(200, {"job": start(*ids)})
        except Refused as e:
            return self.send(422, {"error": str(e)})
        except (ValueError, AttributeError):
            return self.send(400, {"error": "Bad request."})
        self.send(404, {"error": "Not found."})


if __name__ == "__main__":
    if sys.argv[1] == "serve":
        Server(("127.0.0.1", PORT), Api).serve_forever()
    else:
        from pathlib import Path
        t = time.time()
        print(analyse(Path(sys.argv[2]), Path(sys.argv[3]) if len(sys.argv) > 3 else None, lambda s, x: print(f"{time.time() - t:5.1f} s  {x:4.0%}  {s}", flush=True)))
