"""Resumable download of the hackathon's VALORANT data: one file at a time, each checked against its git hash."""
import hashlib, http.client, json, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from ingest import DATA
REPO = "cloud9esports/stl-hackathon-2026-grid-starter"
with urllib.request.urlopen(f"https://api.github.com/repos/{REPO}/git/trees/HEAD?recursive=1", timeout=40) as r: tree = json.load(r)
assert not tree["truncated"]
want = [(f["path"], f["sha"], f["size"]) for f in tree["tree"] if f["type"] == "blob" and f["path"].split("/")[0] in ("val", "val-ability-supplements", "meta")]
def ok(p, sha, size):
    if not p.exists() or p.stat().st_size != size: return False
    b = p.read_bytes()
    return hashlib.sha1(b"blob %d\0" % len(b) + b).hexdigest() == sha
def get(item):
    path, sha, size = item; p = DATA / path
    if ok(p, sha, size): return 0
    p.parent.mkdir(parents=True, exist_ok=True)
    for attempt in range(8):
        try:
            with urllib.request.urlopen(f"https://raw.githubusercontent.com/{REPO}/{tree['sha']}/{path}", timeout=40) as r: b = r.read()
            t = p.with_suffix(p.suffix + ".part"); t.write_bytes(b); t.replace(p)
            if ok(p, sha, size): return size
        except (OSError, http.client.HTTPException): pass
        time.sleep(min(30, 2 ** attempt))
    return path
t0 = time.time(); bad = []; n = got = 0
with ThreadPoolExecutor(8) as ex:
    for r in ex.map(get, want):
        n += 1
        if isinstance(r, str): bad.append(r)
        else: got += r
        if n % 100 == 0: print(f"{n}/{len(want)} {got/1e6:.0f} MB {time.time()-t0:.0f}s", flush=True)
print("complete" if not bad else f"MISSING {len(bad)}: {bad[:5]}", f"{sum(s for *_, s in want)/1e6:.0f} MB total"); sys.exit(bool(bad))
