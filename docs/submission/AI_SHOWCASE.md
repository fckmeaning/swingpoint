# SwingPoint — AI & JetBrains Workflow Story (Bonus Prize Draft)

> **IMPORTANT — USER CONFIRMATION REQUIRED BEFORE SUBMISSION:**
> Per hackathon rules and our honesty standard, **do not submit unverified JetBrains claims**. Every placeholder marked `[USER TO FILL IN]` below must be completed with the exact JetBrains tools (PyCharm, WebStorm, IntelliJ IDEA, Rider, JetBrains Air, or Junie) that you genuinely ran on this repository, along with real screenshots and committed project config (`.idea/`, `.junie/`, or `.air/`).

---

## 1. How JetBrains Tools Powered Development

> **[USER TO FILL IN — REQUIRED FOR PASS/FAIL GATE & BONUS PRIZE]**
> - **JetBrains tool(s) used:** `[e.g., PyCharm / WebStorm / JetBrains Air / Junie — confirm exact product & version]`
> - **Committed configuration folder:** `[e.g., .idea/ run configurations for pipeline/build.py, pytest, and npm run demo]`
> - **Concrete task 1 done inside JetBrains:** `[Describe one real feature, refactor, or debugging session done in the JetBrains IDE / Air / Junie, and attach a screenshot]`
> - **Concrete task 2 done inside JetBrains:** `[Describe how JetBrains inspections, test runner, or Junie/Air helped catch or fix a real bug]`

---

## 2. Contract-First Multi-Agent Engineering Workflow

To ship a full-stack Python statistical pipeline, a multi-page coaching web app, and a 60 fps WebGL/Three.js 3D tabletop viewer under a tight deadline without stepping on each other's files, we structured development around **explicit file ownership, a written data contract, and automated verification gates**:

1. **Written Data Contract First (`docs/DATA.md`):**
   - Before writing UI code against new analytics, every JSON file (`coach.json`, `utility.json`, `operator.json`, `accuracy.json`, `headline.json`, match & round files) was specified with exact field names, units (metres, seconds, attack-perspective probabilities), and minimum sample thresholds.
2. **Strict Module Boundaries (`PLAN.md`):**
   - **Data & Statistical Pipeline (`pipeline/`, `tests/`, `demo/`, `docs/DATA.md`):** Out-of-fold win-probability scoring, match-clustered intervals, cast-origin utility profiles, Operator profiles, upload hardening, and deterministic synthetic demo generation.
   - **App & Integration (`src/coach.js`, `src/match.js`, `src/brief.js`, `src/main.js`, `src/hud.js`, `vite.config.js`, `tools/leak.mjs`):** Demo mode, licence leak guard, printable scouting brief, accessibility, and CI.
   - **3D Engine, Assets & Browser QA (`src/world.js`, `src/actors.js`, `src/abilities.js`, `src/portraits.js`, `public/`, `art/`, `scripts/`, `docs/submission/`):** Asset compression (21.65 MB -> 6.53 MB), X4 utility visualization with honest `Est. landing` labels, visual polish, and Playwright end-to-end verification.
3. **Shared Async Board (`AGENTS.md` + per-agent logs):**
   - Cross-boundary contract updates and bug reports were exchanged as structured log messages (`MSG`), preventing silent schema drift or merge conflicts.

---

## 3. Real Bugs Caught by Automated Verification (Not Guesswork)

Rather than trusting AI-generated code by eye, every milestone was gated on real automated tests and visual inspection:

- **Empty ability trajectory crash caught on real demo playback:** Early synthetic demo data emitted `"path": []` for smoke casts. Reviewing `src/abilities.js` and running Playwright browser tests immediately caught an uncaught `TypeError` in `along()`, leading to both a runtime guard in `src/abilities.js` and a schema regression test in `tests/test_demo.py`.
- **Track age `NaN` on 4-tuple synthetic tracks:** Reading demo tracks (`[t, X, Y, Z]`) against `src/actors.js` (`Math.max(a[4], b[4], span)`) caught a silent `NaN` propagation when the optional 5th silence-age field was omitted.
- **Visual screenshot audits caught subtle HUD overlaps:** Inspecting automated 1280×720 screenshots caught (1) a top-right player `.tag` partially clipping behind the `#tb` portrait bar in follow mode, and (2) an X4 utility cast-origin badge touching the edge of the `#story` card — prompting an exact bounding-box collision resolver in `src/abilities.js` and a coordinate report for `src/hud.js`.
- **Lossless-quality 3D asset audit (`art/optimize_assets.py`):** Inspecting the raw GLB buffers revealed 5 unused `TEXCOORD_*` UV sets per female hero and 6 redundant copies of identical animation banks. Stripping unused UVs, deduplicating seam vertices, packing normals/weights/colors, extracting shared gender clip banks, and downsampling textures cut `public/` from **21.65 MB to 6.53 MB (69.8% smaller)** while holding **35.2 dB PSNR (MAD 0.20/255)** across before/after 3D screenshots.
- **Hardware GPU telemetry instead of guesses:** Real 1920×1080 benchmarks on an Intel i5-13420H laptop (`throttled: 0`) confirmed high frame rates after all visual polish on both NVIDIA RTX 4050 (**142.2 avg fps**, p50 6.9 ms, p95 7.1 ms, worst 14 ms, 0.00% over 16.7 ms, `scale = 1`) and Intel UHD integrated graphics (**72.6 avg fps**, p50 13.9 ms, `scale = 0.9`).
- **Multi-map utility badge overlap, rapid-scrubbing & mobile accessibility audits caught real regressions before submission:** Running automated collision probes across all three synthetic arenas (`Relay`, `Quarry`, `Spire`), a cross-agent production preview check at `390×844`, and single-frame rapid scrubbing caught (1) duplicate X4 floor zones and 11 badge overlaps against `.tag`/`.call` labels, (2) 2 mobile overlaps caused by a stale 15-frame HUD obstacle cache right after leaving `#intro`, and (3) a 1-frame rapid-scrub overlap (`45×7 px`) because `abilities.draw()` ran before `hud.draw()`, plus a badge sitting over a recently fallen kill victim (`Ash`). Deduplicating zones per 10 m cell, switching to plain-English 13 px accessible labels at solid 0.96 opacity (1 repeat label at a time, none in `Whole map` or cramped phone screens), projecting feet-to-head living bodies and recently fallen victims, aligning smoke detection with `pipeline/utility.py`, and flushing badge placement in a same-frame post-HUD microtask reduced overlaps to **0 across 72 layout checks, 40 rapid-scrub ticks, 90 live-playback frames, and all 3 maps**, verified visually and in `npm test` (`12/12` + brief/pages), `npm run test:leak` (`13/13`), `scripts/layout.mjs`, and `scripts/judge.mjs`.

---

## 4. Lessons Learned for AI-Assisted Engineering

1. **Schema contracts beat long prompts.** Having a single concise `docs/DATA.md` eliminated guesswork between pipeline, web UI, and 3D overlays.
2. **Screenshots catch what DOM assertions miss.** A layout check can report 0 collisions between HUD panels while a 3D projected label still clips a portrait bar — visually inspecting real renders caught both immediately.
3. **Statistical honesty requires explicit refusal.** Enforcing minimum sample thresholds, out-of-fold scoring, and `null` for unmeasured fields (`purchases`, `misses`, unrecorded landing spots) prevented AI-assisted copy from overclaiming what telemetry can actually prove.

> **[USER TO FILL IN — OPTIONAL CLOSING REFLECTION]:** Add 2–3 sentences in your own voice about what worked best in your JetBrains workflow while building SwingPoint.
