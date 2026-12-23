# SwingPoint — Analytical Method & Honest Limits

This document explains how SwingPoint turns raw round telemetry into scouting findings, utility profiles, Operator profiles, and 3D win-chance credit — and states clearly where the data ends.

---

## 1. Win-Chance Baseline: Demo Mode vs. Real Season Mode

Raw round win rates mislead coaches because not all rounds start equal. Winning 40% of 4v5 retakes is strong; winning 60% of full-buy vs eco rounds is below par. SwingPoint is explicit about which probability engine runs in each mode:

- **Demo mode (`pipeline/demo.py`):** Evaluates invented arenas (`Relay`, `Quarry`, `Spire`), rosters, and rounds using **scripted, loadout-aware odds** so judges can explore realistic comebacks, eco swings, and scouting briefs with zero setup and zero licensed data. `demo/accuracy.json` is tagged `"demo": true` and `"model": "Demo rule at round start"`.
- **Real season mode (`pipeline/winprob.py`):**
  - **5-fold match-held-out fixed monotone trees (`crossfit`):** Scores every season round using five match-level cross-validation folds of fixed `HistGradientBoostingClassifier` trees (`max_leaf_nodes=15`, `learning_rate=0.08`, `max_iter=150`, `min_samples_leaf=200`, `l2_regularization=5.0`) over living player counts and difference, attacker/defender HP, attacker/defender loadout credits, spike plant state, relevant clock, and pre-match team Elo difference. Monotonic constraints enforce that more attackers, health, loadout value, or team strength can never decrease attacker win probability.
  - **Leak-free training Elo (`fold_strengths`):** Inside each training fold, pre-match Elo ratings are recomputed with all held-out fold match outcomes excluded, preventing indirect leakage from test matches into later training rows.
  - **Automatic table fallback (`Table`):** Whenever a season has **fewer than 10 matches**, **fewer than 400 training states**, or only **a single training outcome class**, that fold automatically falls back to a smoothed held-out state lookup table (living counts, spike state, and clock bucket).
  - **Standalone uploaded matches (`intake.py`):** Scored using a separate shipped model trained on a forward-in-time 70 / 15 / 15 series split (with isotonic recalibration kept only when cross-checked validation log-loss improves, and falling back to `Table` on small/single-class splits).
- **Calibration reporting (`accuracy.json`):** The pipeline writes out-of-fold accuracy (using `p >= 0.5`) and Brier score (mean squared probability error) with match-clustered 95% confidence intervals, explicitly naming the evaluated model (`out-of-fold trees`, `out-of-fold table`, or `Demo rule at round start`).
  - *Honest status:* On this public demo build, `accuracy.json` evaluates the synthetic demo's scripted rule across 54 invented matches (1,179 rounds). Real VCT/Masters accuracy and tree-vs-table deltas are **not measured** without licensed GRID data on this machine.

---

## 2. Zero-Sum Player Credit (`export_round.py`)

When an event changes win probability from `p_before` to `p_after`, the total shift `d = p_after - p_before` is conserved across the players involved:

- **Kills:** The killer's side receives the full shift (`duel`), sharing credit with recorded `assist` players (15 parts) and an avenged `trade` teammate within 5 seconds (20 parts) against the killer's 65 parts (rescaled when assists/trades are absent). The victim carries the full negative `death` shift.
- **Ability kills & damage:** Damage or kills dealt directly by an ability are credited under `utility` rather than `duel`.
- **Non-lethal gun damage:** Shifts from health loss go to `damage` (shooter positive, hit player negative).
- **Spike objectives:** `plant` and `defuse` credit goes to the acting player (`objective`), balanced negatively across living opponents. Detonation drift goes to `clock`.
- **Clock drift:** Probability movement between discrete events is tracked openly as `clock` rather than hidden or arbitrarily assigned to players.

---

## 3. Match-Clustered Intervals, Habit Uncertainty & Multiple-Testing Control

Rounds inside the same match share map, roster, economy momentum, and opponent — treating 200 rounds across 10 matches as 200 independent coins produces artificially narrow error bars.

- **Match clustering & exact Student's *t* testing (`src/stats.js`, `pipeline/coach.py`, `pipeline/profiles.py`):** Every result finding clusters residuals at the **match** (`sid`) level. In the browser (`src/stats.js`), 95% confidence ranges use a finite-cluster Student critical value (`1.96 + 2.4 / max(0.2, matches - 2)`), while *p*-values use the **exact two-tailed Student's *t* distribution (`df = matches - 1`)** rather than a normal approximation (preventing inflated false positives when match counts are small); Python profiles use exact `t.ppf(0.975, m - 1)`.
- **Habit standard error & honest denominators (`src/stats.js`, `src/advice.js`, `coach.headline`):** Habits compare a team's rate against map-matched peers and state their exact eligible denominator on every card (`counted(what, s)` — e.g., *first fights*, *plants*, or *rounds with everyone alive at 25 s*, rather than implying every round). Because a team at 0% or 100% has zero empirical spread — and the peer average has uncertainty too — the habit standard error combines a Laplace-smoothed binomial floor (`q = (yes + 1) / (n + 2)`) with the peer group's clustered error: `hypot(max(se_team, sqrt(q * (1 - q) / n)), se_peers)`.
- **Minimum sample guards:** Season findings require at least 25 rounds across 6 matches; utility and Operator profile cells require at least 10 observations across 3 matches. Smaller cells are hidden or flagged as too few rounds to rate.
- **One-family False Discovery Rate (Benjamini-Hochberg):** Because SwingPoint checks dozens of situations and habits at once — and `/brief.html` combines single-map and all-map checks — all candidate findings a page could print are judged together as **one family** under Benjamini-Hochberg FDR control (10% FDR in season review and scouting brief; 5% one-sided in utility lift modeling). Findings with `p < 0.05` that do not clear FDR are explicitly labeled **Lead, not proven** / **Lead, needs more rounds**.

---

## 4. Plant-Area Reader Scope (`tactics.py`)

- The 20-second plant-area reader estimates **which plant site** attackers are heading toward **conditional on the round ending in a spike plant**.
- **Explicit limit:** Rounds that end without a plant (eliminations before plant or time expiry) have no target site, receive no site prediction, and are excluded from `readable_20`. The model **cannot** predict whether a plant will occur.
- Attack opening clusters show *historical* 20-second five-player shapes from past rounds — as noted on the page, past favourites did not reliably predict future matches better than league average, so openings are presented as descriptive history, not a forecast.

---

## 5. Utility Analysis & Cast-Origin Honesty (`utility.py`, `profiles.py`, `src/abilities.js`)

GRID telemetry records **who** cast an ability, **when**, **where they stood** (`cast`), and **which direction they looked** (`view`). It does **not** record where smokes, darts, or flashes landed unless the ability dealt damage (`hit`).

SwingPoint enforces three safeguards so coaches are never misled:

1. **Cast-origin aggregation (`utility.json`):** Repeated utility profiles group strictly by **10 m cast-origin grid cells** and **10-second timing windows** (first cast per round per group, minimum 10 rounds across 3 matches), reporting win rate minus pre-cast odds with a match-clustered 95% interval. They never claim a landing spot.
2. **Movement-ability placebo control (`utility.py`):** Because players naturally look toward enemies before kills even without utility, conditional logit lift models compare recon, flash, stun, smoke, damage, and trap zones against **pure movement abilities** (dashes/jumps) aimed toward enemies. An ability family earns lift credit only above that movement control.
3. **Explicit plain-English labeling in 3D (`src/abilities.js`):** Confirmed impact coordinates draw a solid ring labeled **`Hit: <Ability>`**. Unconfirmed destinations draw a **dashed ring** labeled **`Estimated landing: <Ability>`** alongside the cast-origin sigil and aim-direction ray. Codex X4 repeated cast-origin zones draw as dashed 10 m floor cells (square for attack, 45° diamond for defence) with one plain-English label at a time (e.g., `"Sova uses Recon bolt from here, 72 rounds"` / `"Omen smokes from here, 26 rounds"`, using the exact 12-ability smoke list from `pipeline/utility.py`). Badge placement flushes in a same-frame microtask immediately after `hud.draw()` updates `.tag`/`.call`/`.pop` labels and avoids HUD panels, projected feet-to-head living player bodies, and recently fallen kill victims — hidden in `Whole map` mode and on cramped phone screens.

---

## 6. Operator Profile Limits (`profiles.py` -> `operator.json`)

- Operator profiles group by team, optional player, map, side, and pre-round score state (`all`, `tied`, `ahead`, `behind`), reporting starting equipment rate, first-fight win rate, death rate, 5-second trade rate, post-death round win rate, and 8–10 second hold origin cells (10 m grid) — each with count, matches, and 95% interval.
- **Widened intervals (clustered + Wilson):** To prevent identical outcomes across matches from collapsing to a false zero-width interval, every Operator rate widens its match-clustered 95% bounds using 95% Wilson binomial limits (`min(clustered_low, wilson_low)` to `max(clustered_high, wilson_high)`).
- **Explicit limits (marked `null` in `operator.json`):**
  - Parsed round-start inventory **cannot distinguish** a freshly purchased Operator from one carried over or picked up off the ground (`purchases: null`).
  - Verified missed sniper shots are **not available** in the parsed event feed (`misses: null`).
  - A starting Operator holder can switch weapons mid-round.

---

## 7. Demo Data, Licensed Data Boundary & Local Upload Safety

- **Public demo mode** uses `pipeline/demo.py` (fixed seed) to synthesize fictional arenas (`Relay`, `Quarry`, `Spire`), 6 teams, 54 matches (6 per team per map across all 18 team-map pairs), 1,179 rounds, and 265 playable 3D replays (`7.66 MB` / `7,656,918 bytes`) with scripted loadout-aware probabilities. Every page displays a persistent **Demo** banner.
- **No GRID data leakage:** Licensed match files (`public/data/`) and derived artifacts (`.derived/`) are excluded from Vite production builds (`copyPublicDir: false` in `vite.config.js`), ignored by git, and verified by `npm run check:leak` (enforcing a strict `dist/` file allowlist, rejecting real map names or non-`"Demo "` team names inside `demo/`, and scanning JS/JSON for match curves) backed by 13 automated unit tests (`npm run test:leak`).
- **Local intake readiness & OneDrive guard (`pipeline/intake.py`):** Before saving or analysing any local match upload, `GET /api/ready` and `POST /api/file` verify that local season models exist (`winprob.pkl`, `ratings.json`, `meta/games.csv`) and refuse to write into OneDrive-synced directories (returning HTTP `503` with an actionable `SWING_OUTPUT_DIR` error so licensed telemetry never syncs to the cloud).
