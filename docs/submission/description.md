# SwingPoint — Devpost Project Description

> **Status note:** Built for *Sky's The Limit 2026* (Cloud9 × JetBrains), Category 1 (VALORANT / Game Changers: Tactical Scouting, Utility Placement & Operator Profiling). Demo links and live deployment show **invented demo data** (three synthetic arenas — `Relay`, `Quarry`, `Spire` — six fictional rosters, 54 matches, 1,179 rounds, and 265 playable 3D replays across 7.66 MB) so judges can test every workflow with zero setup and zero GRID licence risk.

---

## The Problem

Before every official match, a VALORANT coaching staff faces the same wall: they have hours of VODs and megabytes of match telemetry, yet almost no fast way to tell **real tactical habits** from **small-sample luck**.

Public box-score sites report raw percentages ("70% retake win rate", "65% A-site attack") without adjusting for economy, man advantage, clock, or sample size. When a team wins three eco clutches in one weekend, raw tables flag it as a pattern; when an analyst tries to verify it, they end up manually scrubbing raw recordings across multiple browser tabs. Worse, utility telemetry in esports feeds records where a player **cast** an ability, not where every smoke or dart landed — yet dashboards routinely blur that line.

Coaches do not need another spreadsheet of uncalibrated percentages. They need to open one tool before a match, see **only the patterns that clear statistical noise**, check **where utility and Operators actually repeat**, and click straight into the exact rounds that prove it.

---

## Who It Is For

- **VALORANT and Game Changers head coaches & assistant coaches** preparing a pre-match scouting brief and veto plan under tight tournament turnarounds.
- **Tactical analysts** converting raw GRID match feeds into verified, round-linked evidence for players.
- **In-Game Leaders (IGLs)** reviewing opponent openings, utility timing windows, and Operator holds in 3D before match day.

---

## What SwingPoint Does

SwingPoint connects four coaching views around one rule: **every statistical claim links directly to the rounds and timestamps that produced it.**

1. **One-Page Printable Scouting Brief (`/brief.html`):**
   - Pick an opponent and a map (or jump straight from the landing page's opponent brief CTA) to generate a concise one-page pre-match brief: strongest findings (with sample size, match-clustered 95% intervals, and **Practise** advice), usual attack openings, repeating utility cast origins, Operator profiles (with Wilson-widened clustered bounds), editable team plan notes, and direct round links that return cleanly to that brief from 3D. When sample size is too small for a solid claim, the page says so plainly.
2. **Season Review, Utility & Operator Profiling (`/coach.html`):**
   - Eight filters (team, map, side, opponent, player, agent, weapon, patch) dynamically recompute every finding, spatial heatmap, attack opening shape, situation table, habit comparison, utility cast-origin profile, and Operator breakdown.
   - On real season data, every check is evaluated against **5-fold match-held-out fixed monotone trees** (players alive, HP, loadouts, clock, spike state, and leak-free prior Elo, falling back to a held-out state table under 10 matches or 400 training states), tested with an **exact Student's *t* tail** (`df = matches - 1`) and honest eligible denominators, and marked **Solid** only after passing one-family Benjamini-Hochberg false discovery control across all tests. (Demo mode uses scripted loadout-aware odds, clearly labeled **Demo**.)
3. **3D Tabletop Round Replay (`/`):**
   - Click any finding, map dot, brief example, or match turning point to jump straight to that second in a lightweight WebGL/Three.js tabletop replay (6.53 MB total 3D assets, down from 21.65 MB).
   - Shows live win chance, zero-sum player credit (`duel`, `damage`, `utility`, `assist`, `trade`, `objective`, `death`), kill lines, grounded contact shadows, unmistakable Operator sniper silhouettes, Codex X4 **repeated cast-origin floor zones** with plain-English accessible labels, dashed estimated landing rings explicitly labeled **`Estimated landing`**, and a clutter-free **`Whole map`** mode with leader-line player name columns.
   - Runs smoothly at high frame rates on both dedicated laptop GPUs (NVIDIA RTX 4050: **142.2 avg fps**, p50 6.9 ms, p95 7.1 ms, worst 14 ms, 0.00% over 16.7 ms at 1080p, `scale = 1`) and integrated graphics (Intel UHD Graphics: **72.6 avg fps**, p50 13.9 ms at 1080p), and respects `prefers-reduced-motion`.
4. **Local Match Review & Private VOD Sync (`/match.html`):**
   - Drop a local GRID match file (`.jsonl` or `.jsonl.zst`) on your own computer to inspect every round's comeback curve, turning points, player win-chance credit, and habits. A local readiness check (`GET /api/ready` / `POST /api/file`) verifies season models and refuses to write into OneDrive-synced folders so licensed telemetry never leaks to the cloud.
   - Attach your own local MP4 recording and mark one round's barrier drop: every turning point jumps straight to the matching video second, while the video and match file never leave your machine.
5. **Zero-Setup Demo Mode & Automated Leak Guard:**
   - Judges can explore the entire application immediately on an invented synthetic dataset (clearly labeled **Demo** on every page).
   - An automated leak guard (`npm run check:leak`) and custom Vite build pipeline ensure licensed GRID data in `public/data/` is never copied into `dist/` or committed to git.

---

## How It Was Built

- **Analytical Pipeline (Python):** `pipeline/` ingests GRID JSONL telemetry, fits match-held-out win-probability models (`winprob.py`), scores decisions and zero-sum round credit (`decisions.py`, `export_round.py`), models utility lift with a movement-ability placebo control (`utility.py`), aggregates cast-origin and Operator profiles (`profiles.py`), and coordinates all 13 stages through a resumable one-command builder (`pipeline/build.py`) plus a deterministic synthetic demo generator (`pipeline/demo.py`).
- **Web App & 3D Viewer (Vite + Three.js + Postprocessing):** Static HTML/CSS/ES modules with zero heavy UI framework overhead. Procedurally clothed CC0-base 3D heroes (`art/hero.py`, `art/kit.py`, optimized via `art/optimize_assets.py` using `KHR_mesh_quantization` and shared gender animation banks) keep the entire first-load 3D asset payload at 6.53 MB.
- **Verification & CI:** Python unit tests (`pytest` — **35 synthetic tests** covering ingest, trades, revives, 5-fold match-held-out monotone tree training & reload, leak-free Elo, table fallback, credit conservation, profiles, replay evidence coverage, and OneDrive/readiness intake safety), Playwright browser tests (`npm test` running `scripts/test.mjs` — 12/12 pass across 1440, 1024, and 390 px, rapid single-frame scrubbing, and empty/error states — alongside `tools/brief.mjs` and `tools/pages.mjs` down to 320 px and one-page print layout), `scripts/layout.mjs` (0/72 collisions across Action, Whole map, and Follow), and automated leak checks (`npm run check:leak` + 13 unit tests via `npm run test:leak`).
- **JetBrains Tooling:** `[USER TO CONFIRM: list the specific JetBrains IDE / Air / Junie tools used during development and reference the committed .idea / .junie / .air project configuration.]`

---

## Compliance & Licensing

- **MIT Licensed** open-source repository.
- **Zero Riot copyrighted assets** shipped; all 3D models are original procedural outfits on CC0 base rigs and all demo maps are synthetic geometry.
- **Riot Legal Disclaimer:** SwingPoint isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties.
