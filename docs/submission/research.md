# SwingPoint — Market, Coach Workflow & Policy Research

> **Evidence standard:** Every external fact below is tied to a public source URL. No coach quotes, interviews, or unmeasured performance claims are invented here.

---

## 1. How VALORANT Coaches Prepare for an Opponent

Competitive VALORANT match preparation typically spans five sequential stages, stitching together separate public sites, raw feeds, video players, and whiteboards:

1. **Macro-scouting and veto prep** — Reviewing an opponent's recent schedule, roster stability, map bans/picks, and map win rates over the last 3–6 months using [VLR.gg](https://www.vlr.gg/).
2. **Statistical tendency mining** — Inspecting agent compositions, pistol-round and bonus-round conversion rates, opening-duel (first blood / first death) frequencies, and site-split tendencies on [RIB.gg](https://www.rib.gg/).
3. **Granular telemetry queries (pro tier)** — Organizations with access to official esports data feeds from [GRID Esports](https://grid.gg/) run custom scripts for time-to-contact, man-advantage conversion, economy states, and ability/weapon usage.
4. **Qualitative VOD verification** — Manually scrubbing hours of match recordings (linked from [VLR.gg](https://www.vlr.gg/) or internal scrim recordings) to confirm whether a statistical trend reflects an intentional default, an IGL calling habit, or small-sample noise.
5. **Counter-stratting and team briefing** — Plotting defensive setups, utility clearing paths, and post-plant rotations on a 2D tactical whiteboard such as [ValoPlant](https://valoplant.gg/) so players can walk through the plan before match day.

**Core bottleneck:** Coaches lose hours jumping between disconnected stat tables (which rarely show sample-size uncertainty or adjust for game state), raw VODs (which take manual scrubbing to find relevant rounds), and static 2D whiteboards (which cannot replay how a duel or utility sequence actually unfolded in time).

---

## 2. Existing Tools Landscape

| Tool | What it does well | Key limitations for pre-match coaching | Source |
|---|---|---|---|
| **VLR.gg** | Fast match history, map vetoes, roster changes, box-score stats, VOD links | Box-score aggregates only; no spatial telemetry, win-probability credit, or round-state adjustment | [vlr.gg](https://www.vlr.gg/) |
| **RIB.gg** | Deep public VALORANT analytics, composition matrices, economy splits, 2D round replays | Raw rate tables without match-clustered confidence intervals or multiple-testing control; no custom local scrim/GRID upload with VOD sync | [rib.gg](https://www.rib.gg/) |
| **ValoPlant** | Collaborative 2D map whiteboard for drawing defaults, utility lineups, and anti-strats | Manual drawing board only; not connected to match telemetry, win-chance models, or round evidence | [valoplant.gg](https://valoplant.gg/) |
| **GRID Data Platform** | Official low-latency game-state telemetry feeds for pro VALORANT (VCT / Masters) | Infrastructure and raw JSONL streams, not an end-user coaching UI or statistical scouting brief | [grid.gg](https://grid.gg/) |

---

## 3. Prior "Sky's The Limit" Hackathon Context & Winners

The **Cloud9 × JetBrains: Sky's The Limit Hackathon** is hosted on [Devpost](https://cloud9.devpost.com/) and backed by [JetBrains](https://blog.jetbrains.com/) and [Cloud9](https://cloud9.gg/), using official esports telemetry from [GRID](https://grid.gg/).

According to the official JetBrains announcement covering the inaugural edition (180 submitted projects) ([JetBrains Blog](https://blog.jetbrains.com/)):

- **Category 1 (Comprehensive Assistant Coach):** **C9 StratOS** (Daniel Torres) — an assistant coaching platform streamlining strategy review and match analysis.
- **Category 2 (Automated Scouting Report Generator):** **Spector** (David Weatherall) — automated scouting report generation for VALORANT and League of Legends.
- **Category 3 (AI Drafting Assistant):** **Cloud9 Draft Assistant** (James Landry) — draft prediction and recommendation tool.
- **Category 4 (Event Game):** **Junie's Arcade** (Ajito Nelson Lucio da Costa) — interactive booth mini-game.
- **Bonus awards:** **VLML** (Best Blog Post), **Synapse** (Best Video), and **Ascend** (Best Junie Feedback).

For **Sky's The Limit 2026** ([cloud9.devpost.com](https://cloud9.devpost.com/)), **Category 1 (VALORANT / Game Changers)** explicitly focuses on **Tactical Scouting, Utility Placement, and Operator Profiling**, with five equal judging criteria (JetBrains use & implementation, design, impact, idea, presentation) and a pass/fail requirement to build with a JetBrains tool.

---

## 4. What SwingPoint Does Differently

Compared with both public stat platforms and typical hackathon scouting dashboards, SwingPoint makes four distinct engineering and product choices:

1. **Statistical honesty before storytelling (out-of-fold monotone odds + match-clustered CIs + FDR control):**
   - Most scouting dashboards surface raw percentages ("Team X wins 70% of retakes") without adjusting for economy, man advantage, or sample size.
   - On real season data, SwingPoint evaluates every situation and habit against **5-fold match-held-out fixed monotone trees** (players alive, HP, loadouts, clock, spike state, and leak-free prior Elo, with automatic state-table fallback under 10 matches or 400 states), computes **95% confidence intervals clustered by match** with **exact Student's *t* *p*-values** (`df = matches - 1`, Laplace binomial floor + peer uncertainty and honest denominators for habits, and Wilson bounds for Operator rates), and applies **one-family Benjamini-Hochberg false discovery rate control** across all tested checks so coaches know what is *Solid* versus *Lead, not proven*. (Public Demo mode uses scripted loadout-aware odds, clearly labeled **Demo**.)
2. **Honest utility analysis with cast-origin transparency:**
   - GRID telemetry records where a player stood and aimed when casting an ability, not where every projectile landed (unless it dealt damage).
   - Instead of fabricating landing coordinates, SwingPoint aggregates **cast origins** in season utility profiles, measures utility impact against a **movement-ability placebo control** (dashes/jumps aimed toward enemies that reveal/block nothing), and visually distinguishes confirmed hits from estimated trajectories (dashed rings labeled as estimates) in the 3D replay.
3. **One click from statistical claim to 3D tabletop replay & local VOD sync:**
   - Every finding, map cluster, utility tendency, Operator fight, and match turning point links directly to the exact second in a lightweight 3D tabletop round viewer (6.53 MB total assets) showing player win-chance credit, kill links, and utility arcs.
   - Coaches can also attach their own local MP4 recording and mark one barrier drop to jump straight to the matching video frame — the video never leaves the coach's computer.
4. **Licence-safe architecture with zero-setup demo mode:**
   - Licensed GRID match files and derived maps/models stay strictly local, are blocked from OneDrive-synced upload paths by `GET /api/ready` and `POST /api/file`, and are actively excluded from production builds by an automated leak guard (`npm run check:leak`).
   - A deterministic synthetic dataset (three invented arenas — `Relay`, `Quarry`, `Spire` — six fictional teams, 54 matches, 1,179 rounds, 265 playable 3D replays, 7.66 MB) lets judges evaluate every page and 3D replay immediately from a link with zero setup and zero licence risk.

---

## 5. Riot Games Developer Policy & Compliance Check

We reviewed Riot Games' public developer policies ([Riot Developer Portal — Policies](https://developer.riotgames.com/policies/general)) and legal terms ([Riot Games Legal Jibber Jabber](https://www.riotgames.com/en/legal)) to verify SwingPoint's compliance posture:

| Policy Area | Riot Requirement | SwingPoint Status |
|---|---|---|
| **Legal Jibber Jabber disclaimer** | Public projects using Riot game context must visibly display the non-endorsement disclaimer ([riotgames.com/en/legal](https://www.riotgames.com/en/legal)). | Included in the footer of `coach.html`, `match.html`, and the 3D viewer's About panel (`src/hud.js`). |
| **Game integrity / no live advantage** | No real-time overlays, spike timers, or in-match tactical assistance ([developer.riotgames.com/policies/general](https://developer.riotgames.com/policies/general)). | Fully compliant — SwingPoint is strictly an offline post-match review and pre-match scouting tool. |
| **No alternative ranked ladder** | Products must not create standalone unofficial MMR/ELO ladders replacing Riot's competitive rank ([developer.riotgames.com/policies/general](https://developer.riotgames.com/policies/general)). | Compliant — SwingPoint attributes round win-chance credit for coaching review rather than operating a public player ranking ladder. |
| **IP & original art** | Do not redistribute copyrighted Riot game models, maps, or textures without authorization ([riotgames.com/en/legal](https://www.riotgames.com/en/legal)). | Compliant — All 3D heroes are procedurally clothed on CC0 base rigs (`art/hero.py`, `art/kit.py`), the demo arenas (`Relay`, `Quarry`, `Spire`) are synthetic geometry, and zero Riot assets are committed. |
| **No gambling / crypto** | No betting, wagering, or cryptocurrency integration ([developer.riotgames.com/policies/general](https://developer.riotgames.com/policies/general)). | Compliant — Zero betting, wagering, or crypto features. |
| **Data privacy & opt-in / licensing** | Personal player API use requires Riot Sign-On (RSO) opt-in and Developer Portal registration; esports GRID feeds are governed by GRID licence terms ([developer.riotgames.com](https://developer.riotgames.com/)). | Compliant — Public builds ship only invented demo data (`Relay`, `Quarry`, `Spire`), enforced by `tools/leak.mjs`; any real GRID ingestion stays strictly local on the coach's machine. If later connected to Riot's live VALORANT API, product registration and RSO opt-in would be added first. |
