# SwingPoint — Judge Walkthrough & Bug Log (A6)

**Audit date:** 2026-12-23 (re-audited against integrated `repo/` commit `6f1ab86` + `antigravity/work` A4/A5 fixes)  
**Environment:** Windows 11, Intel Core i5-13420H (8 cores), NVIDIA GeForce RTX 4050 Laptop GPU + Intel UHD Graphics, Chrome (Playwright), integrated `repo/` demo server (`vite --mode demo`), `node scripts/judge.mjs` + `node scripts/test.mjs` (12/12 pass) + `node scripts/layout.mjs` (0/48 collisions).

## Automated Pass Summary
- **Pages audited:** `/` (intro + active 3D), `/brief.html` (1440 & 390 px), `/coach.html` (1440 & 390 px, all 6 tabs including Utility & Operator), `/match.html` (1440 px).
- **Console errors / pageerrors:** 0 across all 7 audited views.
- **Broken images:** 0.
- **Horizontal overflow (`scrollWidth - innerWidth`):** 0 px at 1440, 1024, and 390 px.
- **Utility badge overlaps (Relay, Quarry, Spire):** 0 across all tested multi-ability rounds (`a4_utility_relay_1280x720.png`, `a4_utility_quarry_1280x720.png`, `a4_utility_spire_1280x720.png`).
- **Demo banner (`#demo`):** Visible on all audited pages.
- **3D GPU performance (`node scripts/perf.mjs --seconds=10` at 1920×1080, 0 throttled frames):**
  - Dedicated (NVIDIA RTX 4050 Laptop GPU): **143.6 avg fps**, p50 **6.9 ms**, p95 **7.1 ms**, p99 **7.2 ms**, worst 35 ms, `scale = 1`, load 2.91 s.
  - Integrated (Intel UHD Graphics): **69.3 avg fps**, p50 **13.9 ms**, p95 **21.0 ms**, p99 **21.2 ms**, worst 48 ms, `scale = 0.9`, load 2.74 s.

---

## Open Issues Found During Judge Walkthrough

### BUG-1 — `Scouting brief` link still missing from landing page (`/`) `#intro <nav>`
- **Severity:** High (discoverability for judges)
- **Owner:** Claude Code (`index.html`)
- **Screenshot:** `docs/submission/assets/judge_intro_1440.png`
- **Status update:** The `coach.html` nav link and button were fixed in `2f705f8` (verified in `docs/submission/assets/judge_coach_1440.png`), so only `index.html` remains open.
- **Steps to reproduce:**
  1. Open `/` in demo mode. Look at the bottom `<nav>` of `#intro` card: shows only `Season review` and `Analyse a match`.
  2. Contrast with `/coach.html`, `/match.html`, and `/brief.html`, which all link to `Scouting brief`.
- **Impact:** A judge landing on `/` without instructions does not see the flagship one-page printable Scouting Brief until navigating into another page first.
- **Fix:** Add `<a href="/brief.html">Scouting brief</a>` to `#intro <nav>` in `index.html`.

### BUG-3 — `src/hud.js` `.tag` clipping behind `#tb` portraits in follow mode & occasional `.call`/`.pop` touch on `.tag`
- **Severity:** Low (visual polish)
- **Owner:** Claude Code (`src/hud.js`)
- **Screenshot:** `docs/submission/assets/a2_after_follow_24_1280x720.png`
- **Steps to reproduce:**
  1. Open `/?t=24&mode=follow&who=Flint` at `1280×720`.
  2. Observe the `"Wave"` label at the top right: its right half tucks partially behind Reef's crossed-out portrait in `#tb`.
  3. During simultaneous kills/casts, a `.call` or `.pop` callout in `hud.js` can occasionally sit over a player's `.tag` label.
- **Cause:** `notes()` in `src/hud.js` checks `#story`, `#card`, `#impact`, `#about` but not `#top` or `#foot`, and top NDC cutoff `v.y < .78` (~79 px at 720p) overlaps `#top` (~95 px).
- **Fix:** Include `#top` and `#foot` in `notes()` (or tighten top cutoff to `v.y < .68`).

### BUG-4 — Submission blocker: JetBrains tooling evidence not yet committed
- **Severity:** Blocker (pass/fail hackathon gate)
- **Owner:** User
- **Details:** No `.idea/`, `.junie/`, or `.air/` project folder is committed yet, and `docs/submission/AI_SHOWCASE.md` / `description.md` / `video.md` carry explicit `[USER TO FILL IN]` placeholders until the user runs a JetBrains tool on the repo and records real usage.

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
- **Verification:** Re-audited on `repo/` (`6f1ab86`, `docs/submission/assets/judge_brief_1440.png`); `src/brief.js` now uses the single combined `tried` denominator consistently in both the Plan section and footnote.

### FIXED-4 — Duplicate X4 cast-origin floor zones & utility badge overlaps with `.tag`/`.call` across multi-ability rounds
- **Owner:** Antigravity (`src/abilities.js`, `scripts/test.mjs`, `scripts/layout.mjs`, `scripts/judge.mjs`)
- **Details:** When multiple X4 groups shared a 10 m cell in the expanded 3-map demo (`Relay`, `Quarry`, `Spire`), `abilities.js` drew overlapping floor fills and 3–4 stacked badges directly over player `.tag` names and `.call` callouts (11 total collisions across the 3 maps).
- **Fix & Verification:** Deduplicated active X4 origin zones per `(team, side, cell)` cell, added `ATK`/`DEF` cues for color-blind accessibility, batched obstacle reads including `.tag`/`.call`/`.pop` before DOM writes (eliminating per-frame `offsetHeight` reflows), and added multi-slot candidate placement + automated overlap assertions in `test.mjs`, `layout.mjs`, and `judge.mjs`. Verified **0 overlaps** across `Relay`, `Quarry`, and `Spire` (`docs/submission/assets/a4_utility_{relay,quarry,spire}_1280x720.png`).

### FIXED-5 — Elevated-floor height for X4 cast-origin zones & pitched `aimRays` XZ projection
- **Owner:** Antigravity (`src/abilities.js`)
- **Details:** X4 origin floor zones previously hardcoded `y = 0.08`, which would bury them beneath elevated map surfaces (`y != 0`), and `aimRays` did not normalize XZ when `e.view` had vertical pitch.
- **Fix & Verification:** Resolved floor height from nearby casts, player tracks, or downward scene raycast (`floorY + 0.08`) and projected `aimRays` onto normalized XZ. Verified via synthetic `+3.5 m` elevated round test (`y = 3.58`) and non-zero `(cx, cy) = (42.5, -19.25)` coordinate offset test.

### FIXED-6 — Ghost `"Setting up the round"` fade-out in `judge.mjs` screenshots & background rAF throttling in `perf.mjs`
- **Owner:** Antigravity (`scripts/judge.mjs`, `scripts/perf.mjs`, `scripts/ablate.mjs`, `scripts/gputime.mjs`, `scripts/shots.mjs`)
- **Verification:** `judge.mjs` now waits for `#load` opacity `< 0.02` before capturing (`docs/submission/assets/judge_intro_1440.png`); `perf.mjs` brings the window to front (`throttled: 0`, RTX 4050 `143.6 avg fps`); and `ablate.mjs`/`gputime.mjs`/`shots.mjs` exit non-zero on `pageerror`.
