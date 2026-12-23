# SwingPoint — Judge Walkthrough & Bug Log (A6)

**Audit date:** 2026-12-23  
**Environment:** Windows 11, Intel Core i5-13420H (8 cores), NVIDIA GeForce RTX 4050 Laptop GPU + Intel UHD Graphics, Chrome (Playwright), integrated `repo/` demo server (`vite --mode demo`), `node scripts/judge.mjs` + `node scripts/test.mjs` (12/12 pass).

## Automated Pass Summary
- **Pages audited:** `/` (intro + active 3D), `/brief.html` (1440 & 390 px), `/coach.html` (1440 & 390 px), `/match.html` (1440 px).
- **Console errors / pageerrors:** 0 across all 7 audited views.
- **Broken images:** 0.
- **Horizontal overflow (`scrollWidth - innerWidth`):** 0 px at 1440, 1024, and 390 px.
- **Demo banner (`#demo`):** Visible on all audited pages.
- **3D GPU performance (`node scripts/perf.mjs` at 1920×1080, `scale = 1`):**
  - Dedicated (RTX 4050): p50 **6.9 ms** (~144 fps), p95 **7.2 ms** (~139 fps), load 2.36 s.
  - Integrated (Intel UHD): **69.3 avg fps**, p50 **13.9 ms**, p95 **20.9 ms**, worst 35 ms, load 3.11 s.

---

## Open Issues Found During Judge Walkthrough

### BUG-1 — `Scouting brief` link missing from landing page (`/`) and Season review (`/coach.html`)
- **Severity:** High (discoverability for judges)
- **Owner:** Claude Code (`index.html`, `coach.html`)
- **Screenshot:** `docs/submission/assets/judge_intro_1440.png`, `docs/submission/assets/judge_coach_1440.png`
- **Steps to reproduce:**
  1. Open `/` in demo mode. Look at the bottom `<nav>` of `#intro` card: shows only `Season review` and `Analyse a match`.
  2. Click `Season review` (`/coach.html`). Look at the top `<nav>`: shows only `Swingpoint`, `Season`, and `Analyse a match`.
  3. Contrast with `/match.html` and `/brief.html`, which both include `Scouting brief` in `<nav>`.
- **Impact:** A judge starting at `/` without instructions cannot discover the flagship one-page printable Scouting Brief unless they first click into Match review.
- **Fix:** Add `<a href="/brief.html">Scouting brief</a>` to `<nav>` in `index.html` and `coach.html`.

### BUG-2 — Mismatched count ("21 things checked" vs "46 things checked") on Scouting brief
- **Severity:** Medium (credibility / statistical consistency)
- **Owner:** Claude Code (`src/brief.js`)
- **Screenshot:** `docs/submission/assets/judge_brief_1440.png`
- **Steps to reproduce:**
  1. Open `/brief.html` (default: `Demo Orbit` on `Relay`).
  2. Read the subtitle under **Plan for this**: `"Only this out of 21 things checked differs clearly from chance, so the brief stops here."`
  3. Read the bottom footnote of the same sheet: `"Solid means it passed a test that allows for the 46 things checked..."`
- **Impact:** Two different multiple-testing denominators appear on the same single-page brief, which may confuse statistically minded judges.
- **Fix:** Use the same tested-count variable (or explain clearly if 21 is map-filtered and 46 is season-wide) in both lines.

### BUG-3 — Top-right player `.tag` partially clips behind `#tb` portraits in 3D follow mode
- **Severity:** Low (visual polish)
- **Owner:** Claude Code (`src/hud.js`)
- **Screenshot:** `docs/submission/assets/a2_after_follow_24_1280x720.png`
- **Steps to reproduce:**
  1. Open `/?t=24&mode=follow&who=Flint` at `1280×720`.
  2. Observe the `"Wave"` label at the top right: its right half tucks partially behind Reef's crossed-out portrait in `#tb`.
- **Cause:** `notes()` in `src/hud.js` checks bounding rects for `#story`, `#card`, `#impact`, `#about` but not `#top`, and the top NDC cutoff `v.y < .78` (~79 px at 720p) overlaps the `#top` portrait strip (~95 px).
- **Fix:** Include `#top` and `#foot` in `notes()` (or tighten top cutoff to `v.y < .68`).

### BUG-4 — Submission blocker: JetBrains tooling evidence not yet committed
- **Severity:** Blocker (pass/fail hackathon gate)
- **Owner:** User
- **Details:** No `.idea/`, `.junie/`, or `.air/` project folder is committed yet, and `docs/submission/AI_SHOWCASE.md` / `description.md` / `video.md` carry explicit `[USER TO FILL IN]` placeholders until the user runs a JetBrains tool on the repo and records real usage.

---

## Resolved Issues (Verified Fixed)

### FIXED-1 — `src/abilities.js` `along()` crashed on empty `path: []`
- **Owner:** Antigravity (`src/abilities.js`) + Codex (`pipeline/demo.py`, `tests/test_demo.py`)
- **Verification:** Guard added in `src/abilities.js` (commit `2c0d74e`) and non-empty paths generated & tested in `codex/work`; 12/12 Playwright tests pass with 0 console/pageerrors.

### FIXED-2 — `src/actors.js` computed `NaN` track silence age on 4-tuple synthetic tracks
- **Owner:** Antigravity (`src/actors.js`)
- **Verification:** Nullish fallback `a[4] ?? 0` committed at `2c0d74e`; verified across all demo rounds.

### FIXED-3 — X4 utility cast-origin badge touched `#story` card edge at 1280×720
- **Owner:** Antigravity (`src/abilities.js`)
- **Verification:** Updated `placeBadge()` with actual bounding-box HUD collision checks and upward nudge (commit `603c890`); visually verified clear in `docs/submission/assets/a4_utility_3d_20.6_1280x720.png` and `a4_utility_cast_20.8_1280x720.png`.
