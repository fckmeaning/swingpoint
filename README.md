# Swingpoint

**A one-page scouting brief for VALORANT coaches, where every line opens the round that proves it.**

Coaches prepare for an opponent by jumping between stat sites, hours of recordings and a drawing board. The stats rarely say how many rounds they rest on, so luck looks like a habit. Swingpoint reads a season of match data, keeps only what stands out from chance, and says what to practise. One click shows the round in 3D.

Work in progress for Sky's The Limit 2026, the Cloud9 x JetBrains hackathon, Category 1 (VALORANT).

![A scouting brief from the demo. Teams and numbers are invented.](docs/brief.png)

## Try it in a minute

The demo runs on invented teams, players and matches, so it needs only Node.js 22.12 or newer: no Python and no match data.

```
npm ci
npm run demo
```

Open http://localhost:5190/. `npm run build:demo` makes a copy in `dist/` that any static host can serve from the root of a domain.

## What it does

- **Scouting brief** (`/brief.html`): pick an opponent and a map. You get up to three things to plan for, each with what to practise, its sample size, its range and rounds to watch. Below are usual openings, where abilities are used from, who starts with the Operator, and space for your own plan. It prints on one A4 page. Two sections stay on screen: **matchup and veto**, which sets our rounds on each map against theirs and says pick, ban or too close to call, and a **practice packet**, one file with your plan, the rounds you kept and what you drew on them. If nothing stands out from chance, it says so.
- **Season review** (`/coach.html`): everything behind the brief, for your own team or any other. Heatmaps, openings, situations, habits, abilities, Operator and players, with filters. The ability page shows when casts come in the first 40 seconds and which two go together. The Operator page says when a team starts with one, how it does after losing its holder, and whether the holder moves.
- **3D round** (`/`): a real round on a tabletop model of the map. Step from moment to moment and see how much each play moved the chance to win. Press S to lay season habits over it: where the Operator is held and what can be seen from there, and other rounds with the same opening, in step. Press D to draw arrows, areas and notes on the floor, and save a picture.
- **Match review** (`/match.html`): drop in a GRID match file and get every round, the turning points and player values. Attach your own recording to open each moment in the video. It is played locally and not analysed.

## Match data is not included

The data belongs to GRID, Riot Games and Cloud9, and its licence does not allow it to be published. This repository has no match files, no maps or tables built from them, and no trained models. Registered participants build all of that locally from the official starter repository.

## Set up

You need Node.js 22.12 or newer, Python 3.12 and access to the hackathon data. The commands are for Windows; on Linux and macOS use `.venv/bin/python`.

```
npm ci
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
```

The data comes from the [official starter repository](https://github.com/cloud9esports/stl-hackathon-2026-grid-starter). Its licence covers only eligible, registered participants, only during the hackathon, and downloading it means accepting that licence. Name two folders outside this repository: where the data goes, and where the results go. Keep both out of cloud-synced folders such as OneDrive, because the licence does not allow the data to be shared.

```
$env:PYTHONUTF8 = 1
$env:STL_DATA_DIR = "C:\swingpoint\grid-data"
$env:SWING_OUTPUT_DIR = "C:\swingpoint\output"
.venv\Scripts\python pipeline\fetch_data.py
.venv\Scripts\python pipeline\build.py --real --team 79
```

The first script downloads the VALORANT part, about 1 GB, checks every file, and can be run again if it stops. The build runs every stage in order and continues where it stopped if you run it again. Team 79 is Cloud9. Start the app with `npm run dev` in the same terminal and open http://localhost:5190/coach.html. This also starts the match intake service, which listens on this computer only.

## How it works

1. **Win chance.** A model trained on pro rounds reads players alive, health, equipment, the clock, the spike and team strength. Each match is scored by a model that never saw it.
2. **Credit.** Each change in that chance is shared between the kill, the assist, the trade and the damage behind it.
3. **Decisions.** A choice is judged by the result minus the odds at that moment, not by whether the round was won.
4. **Tactics.** A model reads the target plant area from attacker positions and abilities. Openings are grouped by where five attackers stand at 20 seconds.
5. **Maps.** Walls and floors are inferred from where players actually walked. A raised spot is drawn as a box only if players do not walk up onto it; otherwise it is a slope. No game files are used.

## What held up on later matches

Tactics were learned on the earlier 70% of matches and tested on the rest.

| Question | Result |
|---|---|
| In rounds that end in a plant, can the area be read at 20 s? | Right in 67% of 7,520 rounds; always naming the usual area gets 49% |
| And when the model is at least 70% sure? | Right in 83%, about 46% of rounds |
| Do a team's favourite openings predict its next matches? | No measurable gain over the league average |
| Does it cost the defence when its first loss is a player with no teammate within 15 m? | Perhaps: 1.7 rounds per 100 over 38,298 rounds (0.9 to 2.6), but it did not pass the test on earlier matches, so the app does not call it confirmed |
| Do any of the 20 decisions we price pass on earlier matches and again on later ones? | No. Three passed the first test and none the second |
| Does any kind of ability get players killed more often than a plain dash does? | None of 35 did on its own over 201,245 kills. Together they tell a little better who dies in later matches |
| Does the win chance hold up on matches it never saw? | Right in 80.3% of moments over 817 matches and 40,592 rounds; Brier score 0.131 |

All rows but the one on favourite openings were measured again on 24 December 2026 with the current odds. They are associations, not proof of cause. Rating weights are a stated choice, not a proven optimum.

## Limits

- The feed gives where an ability was cast from, not where it landed, so its effect in 3D is an approximation.
- Player heights, poses and movement between samples are reconstructed.
- One match is too short to prove a habit. The match review says so.

## Checks

`npm run check:leak` looks for match data, and files built from it, in `dist/`, in the demo folder and in git, and fails if it finds any. It guards against accidents, such as a copy under another name; it cannot recognise data that was changed on purpose. Every build leaves `public/data/` out and runs the same check on itself.

`npm test` opens every page in Chromium, Chrome or Edge on the demo data and checks loading, controls, layout, empty and error states, and that the brief prints on one page. `python -m pytest` covers the pipeline (install `requirements-dev.txt` first). GitHub Actions runs all of these on every push, without match data.

## Art and licences

Code is under the [MIT licence](LICENSE). The base bodies and animations are by [Quaternius](https://quaternius.com), and the textures and sky are from [Poly Haven](https://polyhaven.com); both are CC0. Outfits, weapons and effects are original, made in Blender with `art/`. To rebuild the models, put the Quaternius packs in `assets-src/q`, set `BLENDER` to the Blender program and run `scripts/heroes.py`. The font is Overpass, under the [SIL Open Font License](public/licences/overpass.txt).

## Contributors

- [@fckmeaning](https://github.com/fckmeaning)
- [@yandioamnde](https://github.com/yandioamnde)

Built with AI assistance from Claude Code, Codex and Antigravity.

This project isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, VALORANT and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
