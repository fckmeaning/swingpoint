# SwingPoint data contract

Run `python pipeline/demo.py` to regenerate demo/ (about 40 seconds; the seed is in the file and gives the same data every time; another system may differ in a number's last digits and in how pictures are compressed). Serve its contents at /data/ in demo mode. Everything there is fictional, including Relay, its arena geometry, and the odds. Never mix it with a licensed build. IDs are strings. Times are seconds since round start except match t0 (seconds since the first round). Probabilities and deltas are fractions from attack's perspective unless specified. Coordinates are metres. Dates use YYYY-MM-DD. Fields below are required at the file root (arrays describe their elements).

| File | Fields | Example |
| --- | --- | --- |
| coach.json | rounds teams players what price maps | teams = {"79":"Demo Ember"} |
| headline.json | team what side rounds matches won odds gain half | side = "def" |
| matches/index.json | id teams date maps rounds | maps = ["relay"] |
| matches/*.json | id teams date known whole games players abilities rounds habits | games = [{"id":"demo0000","map":"relay","n":1,"score":{"79":13,"80":7}}] |
| rounds/index.json | string | ["demo0000_1"] |
| rounds/*.json | series map round date patch teams att def winner how end model p0 clock curve players tracks events | curve = [[0,0.5]] |
| round.json | series map round date patch teams att def winner how end model p0 clock curve players tracks events | tracks = {"790":[[0,-18,0,30]]} |
| tactics.json | id name theme tagline archetype round season | id = "relay" |
| *.sites.json | pair | [[-32,-24],[32,-24]] |
| *.mesh.json | buffers size table tops sun | size = [120,120] |

## Season
Team and player lookups map IDs to display names and [name,team]. what maps decision codes to [side,label]. price is a list of decision estimates (empty when unmeasured). maps keys are arena names with cx,cy centre, size [width,height], sites and openings (five positions per opening), spread (mean distance to nearest site). Feed pairs [x,y] become world [y-cy,height,cx-x].
Each round has sid (match), game, n, date, patch, map, att and def team IDs, won (attack), how, p0, load [attack,defence] in credits, agents by player, seen (optional zero-based open and site, plant and known times, setup), was (only after a transfer), rows and kills.
Rows use [side,code,flag or null for situation,side odds,time,position or null,player or null]. Kills use [time,killer,victim,weapon,x1,y1,x2,y2,killer gain,traded flag].
Headline is optional when no finding qualifies. On the season page, situations and habits of one team share a false discovery test family. The demo's opening may name any opponent, so its family covers the whole league. A real build scouts one team (`--team`) and tests that team's family. Habit error includes peer uncertainty and a smoothed binomial floor, assuming independent groups. won and odds are side means, gain their difference, half the match-clustered 95% margin.

## Match and replay
Index holds team names, map names and round count. Report teams map IDs to names, players to [name,team,agent]. known, whole and abilities indicate prior coverage, completion and cast availability. Habits use team, what, side, yes, n, usual (expected count), where [[round ID,time]]. Round ID joins first eight game characters and n with underscore.
Match rounds include id, game, map, n, att, def, winner, how, end, t0, low [winner odds,time], curve [time,p] samples, steps (t,kind,who,on,with,d,p), count [kills,deaths,assists] and swing by player, seen.
Replay players carry name, team, agent, role, loadout (credits), armor, items, optional rating and swing (duel,damage,utility,assist,trade,objective,death in own-side probability). clock accounts for unassigned changes. Tracks are [t,X,Y,Z]. Events have t,kind,p,d,credit [[player,category,delta]], optional actor,target,weapon,assists,trade,amount,source,apos,bpos,ability,cast,view,family,to,how,path,setup, flip. flip, on a duel, is the chance the same moment would have had if the other player had won it, from the same model. id names the round in round.json. Cast is origin. Destination is illustrative.

## Map assets
*.plan.png is a top-down RGBA plan, e.g. relay.plan.png. *.light.png stores baked lighting, e.g. relay.light.png. *.mesh.bin packs little-endian float32 or uint32 (type u) arrays indexed by buffers with byte off and element count n, e.g. wallPos. floor and wall use Pos and Nor triples and Idx triangles, wallLight pairs and wallCut scalars, rimPos and rimIdx outline geometry. table is height, sun a direction. *.tops.bin is a row-major byte grid, e.g. relay.tops.bin. tops gives rows, cols, cell width, low and step for height = low + byte × step.

## Measurement
| File | Fields | Example |
| --- | --- | --- |
| accuracy.json | model rounds matches accuracy brier | model = "out-of-fold trees" |

Each metric gives value, low and high (95% match-clustered interval). Accuracy uses attack probability >= 0.5. Brier is mean squared probability error. Season scoring holds entire matches out across five folds, weighting states equally within each round. Each fold uses 150 histogram boosting iterations, 15 leaves, learning rate 0.08 and fixed monotone constraints for player counts, health, equipment and pre-match strength. A fold uses a smoothed headcount, spike and clock table when there are fewer than ten matches in the season, fewer than 400 training states or a single training outcome. Model selection for new uploads is separate. New uploads outside the season use the shipped model. Demo metrics evaluate only initial scripted odds. The demo odds are a rule of their own, described under Demo coverage.
The site reader estimates which area **conditional on a plant**. Rounds without plants have no target, no site prediction and no readable_20 result. It cannot predict whether a plant will occur.

## Repeated utility
| File | Fields | Example |
| --- | --- | --- |
| utility.json | demo groups | groups = [] |

Each group gives team, map, side, agent, ability, origin (10 m feed cell centre), start (10 s window), rounds, matches, won, odds, gain {value,low,high}. First cast per round per group only. Minimum 10 rounds across 3 matches. Gain is win rate minus pre-cast chance with a match-clustered 95% interval. This is descriptive. The origin says nothing about landing position. time gives the median, first and third quartile of the cast in seconds.

combos lists two abilities by one team that go together: the second at most 6 seconds after the first, in the same 15-second window, at least 10 rounds across 3 matches. first and then give agent, ability and origin, gap the median and quartiles of the delay, gain the win rate minus the chance just before the first cast.

lift compares abilities with movement abilities, which cannot help a teammate shoot. For each kill a conditional logit asks which player nearby dies. cells gives family, shape and start (seconds since the cast), n, times (odds multiplier) with low and high, and kept: whether it beat the dash on its own after false discovery control. kills counts the earlier matches fitted (dev) and the later ones tested (test). unseen is the gain in log likelihood per kill on the later matches. It is an association. It does not prove that the ability caused the kill.

## Operator
| File | Fields | Example |
| --- | --- | --- |
| operator.json | demo groups purchases misses | purchases = null |

Group keys are team, player (null for whole team), map, side, score (all, tied, ahead, behind before the round). rates include equipped at freeze end, firstFightWon (first kill or death involving a starting holder), died, traded within five seconds and wonAfterDeath. holds gives 10 m origin cells at the latest sample from 8 to 10 seconds. Rates include yes, n, matches, value, low and high. Minimum 10 observations across 3 matches. Missing or null means unmeasured. Inventory cannot distinguish a purchase from a carried or dropped gun. There are no verified misses in the parsed feed. A holder can switch weapons. blueprint has one row per team, map (null for all) and side. start counts rounds begun with an Operator: any, by the team's equipment (low, mid, full), by score (ahead, tied, behind) and in the second round of a half. stays counts holders alive at both 8 to 10 and 20 to 25 seconds who are still within 10 m of where they were. fall compares the rounds won after the holder died with the chance right after that death. Operator ranges enclose both the match-clustered interval and a Wilson interval so unanimous outcomes still carry uncertainty.

## Local build
Install requirements-dev.txt and run python pipeline/build.py. Without STL_DATA_DIR this builds the fictional demo. For licensed processing set STL_DATA_DIR to the existing feed root and SWING_OUTPUT_DIR to an unsynced local output folder outside the checkout. Keep both outside OneDrive. Use the same environment for intake. The 15 stages resume using .derived/build.json. Use --team to select the replay team. Keep licensed output private and separate from demo hosting.

Demo reports, replays, coach and headline include home (preferred team ID "79" throughout, even in matches without Ember). The headline team names the scouted opponent. Resolve its ID from teams for links. Demo ability paths include both endpoints. Run python pipeline/benchmark.py for a synthetic 20-round intake comparison. It checks that serial and worker-pool reports agree. This excludes model training, 3D reconstruction, HTTP and browser rendering.

### Demo coverage
`pipeline/exhibit.py` plays out 54 matches between six fictional teams on Relay, Quarry and Spire, plus seven additional standalone tactical arenas (Vault, Harbor, Foundry, Bastion, Viaduct, Archive and Outpost) with full 3D assets and one simulated showcase round each (`rounds/tactic_<map>.json`, listed alongside the three season maps in `tactics.json` and kept separate from the season replay index `rounds/index.json`). People walk around walls, need a clear line to shoot, trade, plant, rotate, retake and defuse against the clock. No winner is decided beforehand. Teams differ only by the habits and strengths listed in `STYLE`, and the season page and the brief have to find them again. The seed was picked so that the opening shows an opponent and a clear lesson; nothing was edited afterwards.

The demo odds are a rule fitted to rounds between all six teams, by `python pipeline/exhibit.py`. It knows players alive, equipment, the clock, the spike and a running defuse, but not who plays. The same command prints how often each stated chance came true on rounds it was not fitted to. Every round of the demo opens in 3D. The demo files are about 20 MB together, and a page loads one round at a time.

`tests/test_exhibit.py` checks walls, walking speed, sight lines, the clock and the reported states. `tests/test_demo.py` regenerates the season and compares every number and picture.

### Kept in the browser
Drawings, kept rounds and the plan stay in this browser's local storage. A practice packet (`*.swingpoint.json`) carries `swingpoint` (1), `demo`, `us`, `team`, `map`, `notes`, `rounds` (round IDs) and `marks` by round ID: `arrow` (a, b), `zone` (a, r) and `pin` (a, text), with points as [x,height,z]. A file is read field by field and anything else in it is dropped. Packets are ignored by git, and `npm run check:leak` fails if one is tracked or if a page could send data to another address.

### The spike clock
A defuse takes 7 seconds, or 3.5 when an earlier one passed the halfway mark. States carry `defuse` (when a running defuse began, or null), `half`, and `final` (1 or 0 for the attackers) once the spike has exploded or been defused. What the start of a defuse changes is credited to the defuser only if they finish it. When a defuse can no longer finish before the explosion, 45 seconds after the plant, both the demo rule and the real model say 100% for the attackers. The real model also sees how far a running defuse is. Feeds parsed before version 4 have no defuse fields, so rebuild the season after upgrading.

### Transfers, maps and setups
`players` gives each player's last team. A round played for an earlier team lists that team in `was`. Every situation, whole maps included, is compared with what the other teams gain in it in their own matches (at least six), because a gain that everyone has belongs to the situation or to the odds. `odds` in headline.json and on the pages includes that correction. `seen.setup` counts the defenders nearest to each plant area, within 24 m, at 20 seconds. The rest are in between. It needs all five alive.

### How to interpret team strength
Each season fold rebuilds its training ratings without updating them from any excluded match. The prediction for a held-out match uses only that team's prior results at match start. The model can train on other matches from later dates, so these are retrospective scouting estimates. The separate player leaderboard sets the strength difference to zero to compare players on a common basis. Rebuild the season model after upgrading.

### Upload readiness
GET /api/ready returns HTTP 200 with {"ok":true} when the local model, ratings and game metadata files exist and both output paths pass the OneDrive check. Otherwise it returns HTTP 503 with ok=false and an error message. The file endpoint rejects uploads before saving them in that state. Readiness checks file presence only. Keep licensed inputs and outputs outside all sync folders.

### Opening replay for a local season
The final export in `python pipeline/build.py --real --team 79` writes rounds/index.json, round.json and, when supported, headline.json. The opening uses the selected team's side and a round that illustrates the direction of a qualifying result. The same sample and multiple-testing rules apply as on the season page. If there is no qualifying example, the app opens an available replay without a season claim. A team with no replays fails the export and the build names the failed step. Changing --team reruns the final export.

Every demo round has a replay. Run python -m pytest tests/test_evidence.py to check published ability groups and Operator holds against the 3D files. Licensed replay coverage depends on the team exported.
