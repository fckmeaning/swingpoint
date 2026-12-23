# SwingPoint — Hackathon Demo Video Script

- **Target length:** **2:30** (strictly under the 2:45 / 3:00 Devpost limit)
- **Format:** 1920×1080 screen capture at 60 fps + clean voiceover
- **Audio & visual compliance:** Voiceover only or 100% original/CC0 background music (no copyrighted music). Show SwingPoint's Demo mode cleanly — no third-party logos, no Riot game footage, no licensed GRID raw data on screen.

---

## Shot-by-Shot Script (One Coach Preparing for One Match)

### `[0:00 – 0:20]` Opening — The Pre-Match Prep Problem (20 s)
- **Visual:** Start on SwingPoint's opening 3D tabletop view (`/` in Demo mode, with the **Demo** banner clearly visible). Hold 3 seconds on the live 3D intro card showing the top season finding over the live animated round, then click **Watch the round** briefly or navigate to **Scouting brief** / **Season review**.
- **Narration:**
  > "Before a VALORANT match, coaches don't run out of data — they run out of time. Public stat tables dump raw percentages without telling you what's real and what's luck, and verifying one habit means scrubbing hours of VODs. SwingPoint lets a coach go from raw match telemetry to a trustworthy scouting brief — and straight into the exact rounds in 3D — in under a minute."

### `[0:20 – 0:55]` Step 1: Scouting Brief & Season Review (35 s)
- **Visual:** Open `/brief.html` (or `/coach.html`), select an opponent team and map. Highlight:
  1. Top findings tagged **Solid** vs **Lead, needs more rounds**, pointing mouse briefly at the sample size and 95% match-clustered range.
  2. Switch filters (Attack / Defence) and click into **Utility** and **Operator** sections showing cast-origin cells and Operator hold/first-fight stats with confidence intervals.
  3. Point to the **Print brief** layout (brief 2-second peek) showing one clean pre-match page.
- **Narration:**
  > "Suppose we're scouting our next opponent on Demo data. I pick their team and map. Every finding here is scored against an out-of-fold win-probability baseline that accounts for economy, men alive, and clock, with 95% intervals clustered by match — not round — so noise stays labeled as a lead, not a fact. Right underneath are their repeating utility cast origins, attack openings, and Operator tendencies, ready to print as a one-page brief."

### `[0:55 – 1:40]` Step 2: One Click Into the 3D Tabletop Replay (45 s)
- **Visual:** Click a finding card -> click one of its round links (`/?round=...`) -> 3D tabletop loads immediately.
  1. Click **Next moment** twice to step through key fights; open **Who earned it** to show zero-sum win-chance credit (`duel`, `assist`, `trade`, `objective`).
  2. Pause on an ability cast frame: zoom/orbit slightly to show the **cast-origin sigil**, aim ray, the **dashed ring labeled `Est. landing`**, and the **10 m repeated cast-origin floor zone** showing how many rounds and matches that team repeated it.
  3. Toggle **Whole map** and **Impact** to show the tabletop overview and running player swing table.
- **Narration:**
  > "Every claim links straight to its tape. One click opens the exact second in our 3D tabletop viewer — under seven megabytes of original assets running smoothly even on integrated graphics. As I step moment by moment, SwingPoint breaks down how many points of win chance each kill, trade, or plant was worth. And when utility is cast, we stay honest about what the feed actually contains: recorded cast origins and repeating 10-metre origin zones are shown on the floor, while unconfirmed targets are drawn as dashed rings clearly labeled 'Est. landing'."

### `[1:40 – 2:10]` Step 3: Local Match Review & Private VOD Sync (30 s)
- **Visual:** Navigate to `/match.html` (opening the sample match).
  1. Hover the round-by-round comeback strip and click a turning point.
  2. Show the **Recording** section ("Choose a video of this match — played here and never uploaded").
  3. Switch team perspective at the top right to show instant opponent/self toggle.
- **Narration:**
  > "After a scrim or official series, coaches can drop a GRID match file locally on their own machine to get every comeback, turning point, and player swing breakdown. Attach your own MP4 recording, mark one barrier drop, and every moment jumps straight to the right video second — while your footage and match files never leave your laptop."

### `[2:10 – 2:30]` Closing — Trust, Safety & JetBrains Workflow (20 s)
- **Visual:** `[USER TO INSERT: 6–8 second shot of the real JetBrains IDE / Air / Junie workspace used to build/test SwingPoint, plus a quick terminal glimpse of pytest + Playwright browser tests + npm run check:leak passing.]` End on SwingPoint's clean 3D tabletop frame with repo URL and Demo link text overlay.
- **Narration:**
  > "Behind the scenes, SwingPoint is built with `[USER TO NAME REAL JETBRAINS TOOL USED]`, backed by automated Python tests, Playwright browser checks, and a build leak guard that keeps licensed match data out of public deployments. Judges can try the full demo right now in one click — no setup, no data files required. Thank you."

---

## Pre-Recording Checklist for the User
- [ ] Run `npm run demo` cleanly on a 1920×1080 screen (100% browser zoom, bookmarks bar hidden).
- [ ] Confirm the **Demo** banner is visible (so judges know the numbers shown are synthetic demo data).
- [ ] Record the real JetBrains tool clip (IDE / Air / Junie) and drop it into `[2:10 – 2:22]`.
- [ ] Keep total video duration under **2:45** (max allowed: 3:00) and upload unlisted/public to YouTube with no copyrighted audio.
