"""Builds every hero in Blender, three at a time, and puts the previews on one sheet. Usage: heroes.py [--preview] [role ...]"""
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
BLENDER = os.environ.get("BLENDER", "blender")
OUT = ROOT / ".derived" / "heroes"
OUT.mkdir(parents=True, exist_ok=True)
preview = "--preview" in sys.argv
roles = [a for a in sys.argv[1:] if not a.startswith("-")] or ["duelist", "initiator", "controller", "sentinel"]
jobs = [(r, k) for r in roles for k in ("male", "female")]


def build(job):
    r, k = job
    cmd = [BLENDER, "-b", "--factory-startup", "--python-exit-code", "1", "--python", str(ROOT / "art" / "hero.py"), "--", r, k, str(ROOT / "public" / "models" / f"{r}_{k}.glb")]
    p = subprocess.run(cmd + ([str(OUT / f"{r}_{k}.png")] if preview else []), capture_output=True, text=True, encoding="utf-8", errors="replace")
    log = p.stdout + p.stderr
    (OUT / f"{r}_{k}.log").write_text(log, encoding="utf-8")
    lines = [l for l in log.splitlines() if l.startswith("HERO")] or log.splitlines()[-12:]
    return p.returncode, r, k, "\n".join(lines)


with ThreadPoolExecutor(3) as pool:
    done = list(pool.map(build, jobs))
for code, r, k, text in done:
    print("ok  " if code == 0 else "FAIL", text if code == 0 else f"{r} {k}\n{text}")
if preview:
    ims = [[Image.open(OUT / f"{r}_{k}_{t}.png").convert("RGB") for r, k in jobs if (OUT / f"{r}_{k}_{t}.png").exists()] for t in ("front", "back", "high")]
    w, h = 390, 525
    sheet = Image.new("RGB", (w * max(map(len, ims)), h * 3))
    for y, row in enumerate(ims):
        for x, im in enumerate(row):
            sheet.paste(im.resize((w, h)), (x * w, y * h))
    sheet.save(OUT / "sheet.png")
sys.exit(any(c for c, *_ in done))
