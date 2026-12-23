# SwingPoint — Analytical Method & Honest Limits

This document explains how SwingPoint turns raw round telemetry into scouting findings, utility profiles, Operator profiles, and 3D win-chance credit — and states clearly where the data ends.

---

## 1. Win-Chance Baseline & Out-of-Fold Scoring

Raw round win rates mislead coaches because not all rounds start equal. Winning 40% of 4v5 retakes is strong; winning 60% of full-buy vs eco rounds is below par.

- **State model (`pipeline/winprob.py`):** Estimates attack win probability `p(t)` at every event and half-second tick from living players on each side, team loadout credits, round clock, spike plant state, and pre-match team Elo difference.
- **Out-of-fold scoring (fixing leakage):** For season-level findings, entire matches are held out across five folds so every round is scored by a model that **never saw that match**. New standalone match uploads outside the season use the shipped model.
- **Calibration reporting (`accuracy.json`):** The pipeline writes out-of-fold accuracy (using `p >= 0.5`) and Brier score (mean squared probability error) with match-clustered 95% confidence intervals so coaches can inspect model reliability directly.
  - *Honest status:* On this public demo build, `accuracy.json` evaluates the synthetic demo's scripted odds. Real VCT/Masters accuracy and before/after out-of-fold deltas are **not measured** without licensed GRID data on this machine.

---

## 2. Zero-Sum Player Credit (`export_round.py`)

When an event changes win probability from `p_before` to `p_after`, the total shift `d = p_after - p_before` is conserved across the players involved:

- **Kills:** The killer's side receives the full shift (`duel`), sharing credit with recorded `assist` players (15 parts) and an avenged `trade` teammate within 5 seconds (20 parts) against the killer's 65 parts (rescaled when assists/trades are absent). The victim carries the full negative `death` shift.
- **Ability kills & damage:** Damage or kills dealt directly by an ability are credited under `utility` rather than `duel`.
- **Non-lethal gun damage:** Shifts from health loss go to `damage` (shooter positive, hit player negative).
- **Spike objectives:** `plant` and `defuse` credit goes to the acting player (`objective`), balanced negatively across living opponents. Detonation drift goes to `clock`.
- **Clock drift:** Probability movement between discrete events is tracked openly as `clock` rather than hidden or arbitrarily assigned to players.

---

## 3. Match-Clustered Intervals & Multiple-Testing Control

Rounds inside the same match share map, roster, economy momentum, and opponent — treating 200 rounds across 10 matches as 200 independent coins produces artificially narrow error bars.

- **Match clustering:** Every finding computes its standard error by clustering residuals at the **match** (`sid`) level and uses a finite-cluster Student critical value (`1.96 + 2.4 / max(0.2, matches - 2)` in the client; exact `t.ppf(0.975, m - 1)` in Python profiles).
- **Minimum sample guards:** Season findings require at least 25 rounds across 6 matches; utility and Operator profile cells require at least 10 observations across 3 matches. Smaller cells are hidden rather than shown as noisy noise.
- **False Discovery Rate (Benjamini-Hochberg):** Because SwingPoint checks dozens of situations and habits at once, a finding is labeled **Solid** only if it survives Benjamini-Hochberg FDR control (at 10% FDR in season review; 5% one-sided in utility lift modeling). Findings with `p < 0.05` that do not clear FDR are explicitly labeled **Lead, needs more rounds**.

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
3. **Explicit visual labeling in 3D (`src/abilities.js`):** Confirmed impact coordinates draw a solid ring labeled **`Hit`**. Estimated destinations along the aim/demo path draw a **dashed ring** labeled **`Est. landing`** alongside the cast-origin sigil and aim-direction ray. Codex X4 repeated cast-origin zones draw as dashed 10 m floor cells labeled **`cast origin`** (square for attack, diamond for defence).

---

## 6. Operator Profile Limits (`profiles.py` -> `operator.json`)

- Operator profiles group by team, optional player, map, side, and pre-round score state (`all`, `tied`, `ahead`, `behind`), reporting starting equipment rate, first-fight win rate, death rate, 5-second trade rate, post-death round win rate, and 8–10 second hold origin cells (10 m grid) — each with count, matches, and 95% match-clustered interval.
- **Explicit limits (marked `null` in `operator.json`):**
  - Parsed round-start inventory **cannot distinguish** a freshly purchased Operator from one carried over or picked up off the ground (`purchases: null`).
  - Verified missed sniper shots are **not available** in the parsed event feed (`misses: null`).
  - A starting Operator holder can switch weapons mid-round.

---

## 7. Demo Data vs. Licensed Data Boundary

- **Public demo mode** uses `pipeline/demo.py` (fixed seed) to synthesize fictional arenas, teams, players, tracks, and scripted probabilities. Every page displays a persistent **Demo** banner.
- **No GRID data leakage:** Licensed match files (`public/data/`) and derived artifacts (`.derived/`) are excluded from Vite production builds (`copyPublicDir: false` in `vite.config.js`), ignored by git, and verified by `npm run check:leak`. Demo numbers are always clearly labeled as demo and are never presented as real VCT findings.
