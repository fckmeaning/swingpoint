# SwingPoint — Hackathon Demo Video Script

- **Target length:** **2:30** (strictly under the 2:45 / 3:00 Devpost limit)
- **Format:** 1920×1080 screen capture at 60 fps + clean voiceover
- **Audio & visual compliance:** Voiceover only or 100% original/CC0 background music (no copyrighted music). Show SwingPoint's Demo mode cleanly — no third-party logos, no Riot game footage, no licensed GRID raw data on screen.

---

## Shot-by-Shot Script (One Coach Preparing for One Match)

### `[0:00 – 0:20]` Opening — The Pre-Match Prep Problem (20 s)
- **Visual:** Start on SwingPoint's opening 3D tabletop view (`/` in Demo mode, with the **Demo** banner clearly visible). Hold 3 seconds on the opening note over the live animated `Relay` round (`Demo Ember` vs `Demo Orbit`: *"Demo Orbit win fewer defence rounds than expected after getting the first kill"* — 48% won vs 63% expected across 101 rounds / 18 matches, with its **Practise** recommendation), then click **`Brief on Demo Orbit`** directly on the landing card.
- **Narration:**
  > "Before a VALORANT match, coaches don't run out of data — they run out of time. Public stat tables dump raw percentages without telling you what's real and what's luck, and verifying one habit means scrubbing hours of VODs. SwingPoint lets a coach go from raw match telemetry to a trustworthy scouting brief — and straight into the exact rounds in 3D — in under a minute."

### `[0:20 – 0:55]` Step 1: One-Page Scouting Brief & Season Review (35 s)
- **Visual:** On `/brief.html`, show the opponent brief (switch map/opponent to show instant redraw across the 54-match, 1,179-round, 3-arena demo season). Highlight:
  1. Top findings tagged **Solid** with sample size, match-clustered 95% intervals, **Practise** advice, and direct clickable round links.
  2. Attack openings at 20 s, repeating utility cast origins, Operator hold spots, and the editable **Our plan** box ready for one-page print/PDF (`Print or save as PDF`).
  3. Briefly open `/coach.html` (**Season** nav) to show the 8 filters and the **Utility** and **Operator** tabs.
- **Narration:**
  > "We're looking at our invented demo season — 54 matches across three synthetic arenas using scripted loadout-aware odds so anyone can try it with zero setup. On real season feeds, SwingPoint cross-fits five-fold match-held-out monotone trees over players alive, health, loadouts, clock, spike state, and leak-free prior Elo — automatically falling back to a held-out state table when sample size is small. Every interval is clustered by match — with Wilson bounds on Operator rates and false-discovery control across all checks — so only real habits are marked Solid, ready to print as a one-page brief."

### `[0:55 – 1:40]` Step 2: One Click Into the 3D Tabletop Replay (45 s)
- **Visual:** Click a round link directly from `/brief.html` -> 3D tabletop loads immediately (notice `Back to review` returns straight to that exact scouting brief).
  1. Click **Next moment** twice to step through key fights; open **Who earned it** to show zero-sum win-chance credit (`duel`, `assist`, `trade`, `objective`).
  2. Pause on an ability cast frame (e.g. `Relay` or `Spire`): show the **cast-origin sigil**, aim ray, the **dashed ring labeled `Estimated landing: ...`**, the **10 m repeated cast-origin floor zone** (square for attack, diamond for defence) with its plain-English label (`"Sova uses Recon bolt from here, 72 rounds"`), and an Operator holder's extended sniper barrel + scope silhouette.
  3. Toggle **Whole map** (showing neat leader-line player name columns with zero label clutter) and **Impact** (running player swing table), then click **`Back to review`** to prove the round-trip back to the brief.
- **Narration:**
  > "Every claim links straight to its tape. One click opens the exact second in our 3D tabletop viewer — 6.5 megabytes of original assets running over 140 fps on a laptop GPU and over 70 fps on integrated Intel graphics. Stepping moment by moment breaks down how many points of win chance each kill, trade, or plant was worth. And for utility, we stay honest about what the feed actually contains: repeating 10-metre cast-origin zones sit on the floor, while unconfirmed targets are drawn as dashed rings clearly labeled 'Estimated landing' — never covering a player or name."

### `[1:40 – 2:10]` Step 3: Local Match Review & Private VOD Sync (30 s)
- **Visual:** Navigate to `/match.html` (opening the sample match `Demo Ember vs Demo Orbit`).
  1. Show the summary cards (`Round lost from 75% or better`, `Biggest single moment`, top swing player) and hover the round-by-round comeback strip.
  2. Show the **Recording** section ("Choose a video of this match — played here and never uploaded").
  3. Toggle team perspective at top right (`Demo Ember` / `Demo Orbit`) to show instant flip.
- **Narration:**
  > "After a scrim or official series, coaches can drop a GRID match file locally on their own machine to get every comeback, turning point, and player swing breakdown. A local readiness check even refuses to save into OneDrive-synced folders so licensed telemetry never leaks to the cloud. Attach your own MP4 recording, mark one barrier drop, and every moment jumps straight to the right video second — while your footage never leaves your laptop."

### `[2:10 – 2:30]` Closing — Trust, Safety & JetBrains Workflow (20 s)
- **Visual:** `[USER TO INSERT: 6–8 second shot of the real JetBrains IDE / Air / Junie workspace used to build/test SwingPoint, plus a quick terminal glimpse of pytest + npm test (Playwright browser & brief suite) + npm run check:leak passing.]` End on SwingPoint's clean 3D tabletop frame with repo URL and Demo link text overlay.
- **Narration:**
  > "Behind the scenes, SwingPoint is built with `[USER TO NAME REAL JETBRAINS TOOL USED]`, backed by automated Python tests, end-to-end Playwright browser checks, and a build leak guard that keeps licensed match data out of public deployments. Judges can try the full demo right now in one click — no setup, no data files required. Thank you."

---

## Pre-Recording Checklist for the User
- [ ] Run `npm run demo` cleanly on a 1920×1080 screen (100% browser zoom, bookmarks bar hidden).
- [ ] Confirm the **Demo** banner is visible (so judges know the numbers shown are synthetic demo data).
- [ ] Record the real JetBrains tool clip (IDE / Air / Junie) and drop it into `[2:10 – 2:22]`.
- [ ] Keep total video duration under **2:45** (max allowed: 3:00) and upload unlisted/public to YouTube with no copyrighted audio.
