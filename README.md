# Swingpoint

A VALORANT round review tool for coaches. It rebuilds real pro rounds in 3D at true scale, shows which plays moved the chance to win, and checks a team's habits against the rest of the league.

Work in progress for Sky's The Limit 2026, the Cloud9 x JetBrains hackathon, Category 1 (VALORANT).

## What it does

- **Season review** (`/coach.html`): findings with sample size and range, heatmaps, attack openings, habits and players. Filter by team, map, side, opponent, player, agent, weapon and patch. Any team can be scouted.
- **Match review** (`/match.html`): drop in a GRID match file and get every round, the lost rounds that were nearly won, turning points, player values and habits. You can attach your own recording, mark the start of one round, and open every moment in the video. The video is played locally; it is not analysed.
- **3D round** (`/`): opens on one finding about Cloud9 with a real round behind it. The map is drawn as a model on a table with walls cut low, so every fight stays in view. Step from moment to moment, follow a player, or look at the whole map. The win chance and who earned each change are one click away.

## Match data is not included

The data belongs to GRID, Riot Games and Cloud9, and its licence does not allow it to be published. This repository has no match files, no maps or tables built from them, and no trained models. Registered participants build all of that locally from the official starter repository.

## Try the demo

The demo runs on invented teams, players and matches, so it needs only Node.js 22 or newer: no Python and no match data.

```
npm ci
npm run demo
```

Open http://localhost:5190/. `npm run build:demo` makes a copy in `dist/` that any static host can serve from the root of a domain.

## Set up

You need Node.js 22 or newer, Python 3.12 and access to the hackathon data. The commands are for Windows; on Linux and macOS use `.venv/bin/python`.

```
npm ci
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
```

Clone the official data repository anywhere outside this one and set `STL_DATA_DIR` to its folder. Set `PYTHONUTF8=1` as well. Then run these in order:

```
.venv\Scripts\python pipeline\ingest.py
.venv\Scripts\python pipeline\winprob.py
.venv\Scripts\python pipeline\mapbuild.py lotus haven icebox pearl fracture corrode ascent bind abyss split sunset breeze
.venv\Scripts\python pipeline\mapmesh.py lotus haven icebox pearl fracture corrode ascent bind abyss split sunset breeze
.venv\Scripts\python pipeline\rating.py swings
.venv\Scripts\python pipeline\plays.py build
.venv\Scripts\python pipeline\rating.py fit
.venv\Scripts\python pipeline\tactics.py features
.venv\Scripts\python pipeline\tactics.py train
.venv\Scripts\python pipeline\decisions.py build
.venv\Scripts\python pipeline\decisions.py price
.venv\Scripts\python pipeline\coach.py build
.venv\Scripts\python pipeline\export_round.py --team 79
```

Team 79 is Cloud9. Start the app with `npm run dev` and open http://localhost:5190/coach.html. This also starts the match intake service, which listens on this computer only.

## How it works

1. **Win chance.** A model trained on pro rounds reads players alive, health, money, clock, spike and team strength.
2. **Credit.** Each change in that chance is shared between the kill, the assist, the trade and the damage behind it.
3. **Decisions.** A choice is judged by the result minus the odds at that moment, not by whether the round was won.
4. **Tactics.** A model reads the target plant area from attacker positions and abilities. Openings are grouped by where five attackers stand at 20 seconds.
5. **Maps.** Walls and floors are inferred from where players actually walked. A raised spot is drawn as a box only if players do not walk up onto it; otherwise it is a slope. No game files are used.

## What held up on later matches

Tactics were learned on the earlier 70% of matches and tested on the rest.

| Question | Result |
|---|---|
| Can the plant area be read at 20 s? | Right in 67% of 7,520 rounds; always naming the usual area gets 49% |
| And when the model is at least 70% sure? | Right in 83%, about 46% of rounds |
| Do a team's favourite openings predict its next matches? | No measurable gain over the league average |
| Does it cost the defence when its first loss is a player with no teammate within 15 m? | About 2 rounds per 100 over 38,298 rounds; found on earlier matches, confirmed on later ones |

These are associations, not proof of cause. Rating weights are a stated choice, not a proven optimum.

## Limits

- The feed gives where an ability was cast from, not where it landed, so its effect in 3D is an approximation.
- Player heights, poses and movement between samples are reconstructed.
- One match is too short to prove a habit. The match review says so.

## Checks

`npm run check:leak` fails if match data, or anything built from it, is in `dist/`, in the demo folder or tracked by git. Every build leaves `public/data/` out and runs the same check on itself.

`scripts/` drives the real pages in Microsoft Edge: `intro.mjs`, `coach.mjs`, `match.mjs`, `layout.mjs`, `framing.mjs` and `perf.mjs`. They need the dev server running and the data built.

## Art and licences

Code is under the [MIT licence](LICENSE). The base bodies and animations are by [Quaternius](https://quaternius.com), and the textures and sky are from [Poly Haven](https://polyhaven.com); both are CC0. Outfits, weapons and effects are original, made in Blender with `art/`. To rebuild the models, put the Quaternius packs in `assets-src/q`, set `BLENDER` to the Blender program and run `scripts/heroes.py`. The font is Overpass, under the SIL Open Font License.

Built with AI assistance from Claude Code.

This project isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, VALORANT and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
