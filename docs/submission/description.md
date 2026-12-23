# SwingPoint — Devpost Project Description

> **Status note:** Built for *Sky's The Limit 2026* (Cloud9 × JetBrains), Category 1 (VALORANT / Game Changers: Tactical Scouting, Utility Placement & Operator Profiling). Demo links and live deployment show **invented demo data** (three synthetic arenas — `Relay`, `Quarry`, `Spire` — and six fictional rosters across 48 matches) so judges can test every workflow with zero setup and zero GRID licence risk.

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
   - Pick an opponent and a map to generate a concise pre-match brief: strongest findings (with sample size and match-clustered 95% intervals), usual attack openings, repeating utility cast origins, Operator profiles, practice priorities, and direct round links. When sample size is too small for a solid claim, the page says so plainly.
2. **Season Review, Utility & Operator Profiling (`/coach.html`):**
   - Eight filters (team, map, side, opponent, player, agent, weapon, patch) dynamically recompute every finding, spatial heatmap, attack opening shape, situation table, habit comparison, utility cast-origin profile, and Operator breakdown.
   - Every check is tested against an **out-of-fold win-probability baseline** and marked **Solid** only after passing Benjamini-Hochberg false discovery control across all tests.
3. **3D Tabletop Round Replay (`/`):**
   - Click any finding, map dot, or match turning point to jump straight to that second in a lightweight WebGL/Three.js tabletop replay (6.53 MB total 3D assets, down from 21.65 MB).
   - Shows live win chance, zero-sum player credit (`duel`, `damage`, `utility`, `assist`, `trade`, `objective`, `death`), kill lines, Operator silhouettes, Codex X4 **repeated cast-origin floor zones**, and dashed estimated landing rings explicitly labeled **`Est. landing`** whenever impact coordinates are not recorded.
   - Runs smoothly at high frame rates on both dedicated laptop GPUs (NVIDIA RTX 4050: **143.6 avg fps**, p50 6.9 ms, p99 7.2 ms at 1080p, `scale = 1`) and integrated graphics (Intel UHD Graphics: **69.3 avg fps**, p50 13.9 ms at 1080p), and respects `prefers-reduced-motion`.
4. **Local Match Review & Private VOD Sync (`/match.html`):**
   - Drop a local GRID match file (`.jsonl` or `.jsonl.zst`) on your own computer to inspect every round's comeback curve, turning points, player win-chance credit, and habits.
   - Attach your own local MP4 recording and mark one round's barrier drop: every turning point jumps straight to the matching video second, while the video and match file never leave your machine.
5. **Zero-Setup Demo Mode & Automated Leak Guard:**
   - Judges can explore the entire application immediately on an invented synthetic dataset (clearly labeled **Demo** on every page).
   - An automated leak guard (`npm run check:leak`) and custom Vite build pipeline ensure licensed GRID data in `public/data/` is never copied into `dist/` or committed to git.

---

## How It Was Built

- **Analytical Pipeline (Python):** `pipeline/` ingests GRID JSONL telemetry, fits match-held-out win-probability models (`winprob.py`), scores decisions and zero-sum round credit (`decisions.py`, `export_round.py`), models utility lift with a movement-ability placebo control (`utility.py`), aggregates cast-origin and Operator profiles (`profiles.py`), and coordinates all 13 stages through a resumable one-command builder (`pipeline/build.py`) plus a deterministic synthetic demo generator (`pipeline/demo.py`).
- **Web App & 3D Viewer (Vite + Three.js + Postprocessing):** Static HTML/CSS/ES modules with zero heavy UI framework overhead. Procedurally clothed CC0-base 3D heroes (`art/hero.py`, `art/kit.py`, optimized via `art/optimize_assets.py` using `KHR_mesh_quantization` and shared gender animation banks) keep the entire first-load 3D asset payload at 6.53 MB.
- **Verification & CI:** Python unit tests (`pytest` — 20 synthetic tests covering ingest, trades, revives, win-chance bounds, credit conservation, profiles, and intake safety), Playwright browser tests (`node scripts/test.mjs` across Chromium/Chrome/Edge at 1440, 1024, and 390 px plus empty/error states), and automated leak checks (`npm run check:leak`).
- **JetBrains Tooling:** `[USER TO CONFIRM: list the specific JetBrains IDE / Air / Junie tools used during development and reference the committed .idea / .junie / .air project configuration.]`

---

## Compliance & Licensing

- **MIT Licensed** open-source repository.
- **Zero Riot copyrighted assets** shipped; all 3D models are original procedural outfits on CC0 base rigs and all demo maps are synthetic geometry.
- **Riot Legal Disclaimer:** SwingPoint isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties.
