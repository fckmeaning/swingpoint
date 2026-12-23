# SwingPoint — Judge Walkthrough & Bug Log (A6)

**Audit date:** 2026-12-23 (re-audited against integrated `repo/` commit `eed373e` + latest `antigravity/work` 3D & QA polish)  
**Environment:** Windows 11, Intel Core i5-13420H (8 cores), NVIDIA GeForce RTX 4050 Laptop GPU + Intel UHD Graphics, Chrome (Playwright), integrated production Vite preview (`npm test` -> `scripts/test.mjs` + `tools/brief.mjs` + `tools/pages.mjs`), `node scripts/layout.mjs` (0/72 collisions), and `node scripts/judge.mjs`.

## Automated Pass Summary
- **Pages audited:** `/` (intro + active 3D Action + active 3D Whole map), `/brief.html` (1440 & 390 px, plus 320 px and one-page print check across all teams), `/coach.html` (1440 & 390 px, all 6 tabs including Utility & Operator), `/match.html` (1440 px).
- **Demo dataset verified (`eed373e` / `d8a5f8b`):** 54 matches (6 per team per map across all 18 team-map pairs), 1,179 rounds, 265 playable 3D replays, `7,656,918 bytes` (`7.66 MB`), home team `Demo Ember` (`79`) scouting `Demo Orbit` (`84`) in the opening `Relay` round 6 replay.
- **Console errors / pageerrors:** 0 across all 8 audited judge views (`judge_*.png`).
- **Broken images:** 0.
- **Horizontal overflow (`scrollWidth - innerWidth`):** 0 px at 1440, 1024, 390, and 320 px.
- **Utility badge & `.tag` overlaps (Relay, Quarry, Spire, Action + Whole map + Follow):** **0** across all tested viewports (`1920` down to `390` px, 0/72 in `layout.mjs`, 12/12 in `test.mjs`, and 0 in `judge.mjs`), verified visually in `a4_utility_{relay,quarry,spire}_1280x720.png` and `judge_3d_{active,map}_1440.png`.
- **Demo banner (`#demo`):** Visible on all audited pages.
- **3D GPU performance (`node scripts/perf.mjs --seconds=10` at 1920×1080, 0 throttled frames, post-polish):**
  - Dedicated (NVIDIA RTX 4050 Laptop GPU): **142.2 avg fps**, p50 **6.9 ms**, p95 **7.1 ms**, p99 **13.8 ms**, worst **14 ms** (**0.00%** frames over 16.7 ms), `scale = 1`, load 2.80 s.
  - Integrated (Intel UHD Graphics): **72.6 avg fps**, p50 **13.9 ms**, p95 **21.0 ms**, p99 **21.1 ms**, worst **56 ms**, `scale = 0.9`, load 2.27 s.

---

## Open Issues (User Submission Gate Only)

### BUG-4 — Submission blocker: JetBrains tooling evidence not yet committed
- **Severity:** Blocker (pass/fail hackathon gate)
- **Owner:** User
- **Details:** No `.idea/`, `.junie/`, or `.air/` project folder is committed yet, and `docs/submission/AI_SHOWCASE.md` / `description.md` / `video.md` carry explicit `[USER TO FILL IN]` placeholders until the user runs a JetBrains tool on the repo and records real usage.

*(All software bugs discovered during the judge walkthrough and jury reviews — BUG-1, BUG-2, BUG-3, and all 3D/HUD overlap and accessibility findings — are now resolved and verified below.)*

---

## Resolved Issues (Verified Fixed)

### FIXED-1 — `src/abilities.js` `along()` crashed on empty `path: []`
- **Owner:** Antigravity (`src/abilities.js`) + Codex (`pipeline/demo.py`, `tests/test_demo.py`)
- **Verification:** Guard added in `src/abilities.js` (`2c0d74e`) and non-empty paths tested in `codex/work`; 12/12 Playwright tests pass with 0 errors.

### FIXED-2 — `src/actors.js` computed `NaN` track silence age on 4-tuple synthetic tracks
- **Owner:** Antigravity (`src/actors.js`)
- **Verification:** Nullish fallback `a[4] ?? 0` committed at `2c0d74e`; verified across all demo rounds.

### FIXED-3 — `brief.html` mismatched multiple-testing count ("21 things checked" vs "46 things checked") (former BUG-2)
- **Owner:** Claude Code (`src/brief.js`)
- **Verification:** Re-audited on `repo/` (`6f1ab86` and `eed373e`, `docs/submission/assets/judge_brief_1440.png`); `src/brief.js` uses a single combined `tried` denominator consistently.

### FIXED-4 — Duplicate X4 cast-origin floor zones & utility badge overlaps with `.tag`/`.call` across multi-ability rounds
- **Owner:** Antigravity (`src/abilities.js`, `scripts/test.mjs`, `scripts/layout.mjs`, `scripts/judge.mjs`)
- **Verification:** Deduplicated active X4 origin zones per `(team, side, cell)` cell, batched obstacle reads before DOM writes, and added multi-slot placement + automated overlap assertions. Verified **0 overlaps** across `Relay`, `Quarry`, and `Spire`.

### FIXED-5 — Elevated-floor height for X4 cast-origin zones & pitched `aimRays` XZ projection
- **Owner:** Antigravity (`src/abilities.js`)
- **Verification:** Resolved floor height from nearby casts, player tracks, or downward scene raycast (`floorY + 0.08`) and projected `aimRays` onto normalized XZ. Verified via synthetic `+3.5 m` elevated round test (`y = 3.58`) and non-zero `(cx, cy) = (42.5, -19.25)` offset test.

### FIXED-6 — Ghost `"Setting up the round"` fade-out in `judge.mjs` screenshots & background rAF throttling in `perf.mjs`
- **Owner:** Antigravity (`scripts/judge.mjs`, `scripts/perf.mjs`, `scripts/ablate.mjs`, `scripts/gputime.mjs`, `scripts/shots.mjs`)
- **Verification:** `judge.mjs` waits for `#load` opacity `< 0.02` (`judge_intro_1440.png`); `perf.mjs` brings the window to front (`throttled: 0`); utility scripts exit non-zero on `pageerror`.

### FIXED-7 — Landing page (`/`) missing link to Scouting Brief & return-to-brief navigation (former BUG-1)
- **Owner:** Claude Code (`index.html`, `src/main.js`, `src/brief.js`)
- **Verification:** Re-audited on `repo/` (`fbabc97` & `eed373e`, `docs/submission/assets/judge_intro_1440.png`). `/` now displays a prominent primary CTA (`Scout an opponent`, dynamically labeled `Brief on Demo Orbit` once the headline loads) linking directly to `/brief.html`, and clicking any round link inside `/brief.html` sets `#back` in 3D to `/brief.html#team=...&map=...` for a clean round-trip.

### FIXED-8 — `src/hud.js` `.tag` clipping behind `#tb` portraits & `.call`/`.pop` touch on `.tag` (former BUG-3)
- **Owner:** Claude Code (`src/hud.js`)
- **Verification:** Re-audited on `repo/` (`fbabc97` & `eed373e`, `docs/submission/assets/judge_3d_active_1440.png`, `judge_3d_map_1440.png`). `hud.js` now excludes `#ta`, `#tb`, `#chance`, `#demo`, `#foot` in `SOLID`, shares `laid` across `.tag`/`.call`/`.pop`, and renders leader-line player columns in `Whole map` mode. Automated probe across 15 follow-mode checks at 1280×720 plus `layout.mjs` (0/72 collisions) confirmed **0 overlaps**.

### FIXED-9 — Utility badge readability, mobile `390x844` overlap on `d8a5f8b`, and jury/accessibility review
- **Owner:** Antigravity (`src/abilities.js`, `scripts/test.mjs`)
- **Details:** Jury/accessibility review flagged 10–11 px shorthand badge copy fading to low opacity, clutter in `Whole map` and on phones, and Codex's preview run on `d8a5f8b` caught 2 badge overlaps at `390x844` caused by a stale 15-frame `staticBoxes` cache right after leaving `#intro`.
- **Fix & Verification:** Upgraded badges to plain-English `13 px` full-word copy (e.g., `"Sova uses Recon bolt from here, 72 rounds"`, `"Estimated landing: Slow orb"`), solid `0.94` resting opacity, max 1 repeat badge at a time, none in `Whole map` mode or on narrow phones (`<= 520 px`), projected living player body avoidance, `#demo` avoidance, and fresh per-frame pre-write obstacle snapshots. Also made `scripts/test.mjs` fail by default if demo data is missing (unless `--allow-empty` is passed). Verified 12/12 pass in production Vite preview (`npm test` including `390x844`), 0/72 in `layout.mjs`, and visually confirmed in `a4_utility_{relay,quarry,spire}_1280x720.png` and `judge_3d_map_1440.png`.

### FIXED-10 — Operator action-camera readability & tabletop contact shadows
- **Owner:** Antigravity (`src/actors.js`, `src/portraits.js`)
- **Verification:** Added boxy muzzle brake, team barrel collar, scope mount, and wider objective bell to Operator silhouettes plus a shared lightweight radial contact shadow under living actors (`a5_operator_closeup_1280x720.png`, `judge_3d_active_1440.png`). Re-benchmarked at 1080p: RTX 4050 **142.2 avg fps** (0.00% over 16.7 ms), Intel UHD **72.6 avg fps**.
