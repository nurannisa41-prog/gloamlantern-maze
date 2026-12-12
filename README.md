# GLOAMLANTERN — 3 mazes · keys · timed escape

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounties/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/nurannisa41-prog/gloamlantern-maze/rank.svg)](https://make.fun/bounties/best-maze-game-20261212-1200/leaderboard)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/nurannisa41-prog/gloamlantern-maze/reward.svg)](https://make.fun/bounties/best-maze-game-20261212-1200)

A seeded maze-escape game in plain static files: no build step, no network,
no dependencies. Clear three mazes against the clock. Each maze hides a
**KEY**, a locked **GATE** that truly seals the way out, and an **EXIT**
beacon. Your lantern lifts the fog as you walk — light spreads through
openings, never through walls — and the map in the right rail fills in
cell by cell. The run is timed, every move is counted, and
the results frame shows the full score arithmetic.

## Play

```sh
node serve.ts          # then open http://localhost:8080
```

- **Arrows / WASD** — step through the maze
- **Click a cell** — walk there along the shortest open route
- **N** — new seed · **R** — replay this seed · **P** — pause · **H** — help
- `?seed=N` fixes the run seed; the seed is always shown in the rail
- Best total time is kept in `localStorage`

Score = 3000 − 4 per second − 3 per move over the solver's optimal route
+ 5 per average map % explored. The optimal route (key detour included) is
computed by BFS for every maze and printed in the rail and the results.

## How it works

- `game/src/maze.js` — recursive-backtracker carve + braiding (loops for
  route choice), then graph-checked placement: the gate sits on a cell
  whose removal disconnects the exit, and the key is always reachable
  before it, so no seed can soft-lock.
- `game/src/random.js` — one master seed, independent streams per concern
  (layout / decoration / effects), so decoration never reshuffles a layout.
- `game/src/world.js` — pure run logic (fog, timer, moves, splits, score);
  the test suite drives the exact code the browser plays.
- `game/src/render.js` — canvas stage at 1280×800 (the 256×160 thumbnail
  ratio): maze first, three HUD counters (TIME / MOVES / MAP %), minimap
  that fills as you explore.
- `game/src/shots.js` — `?shot=start|play|climax|end&seed=N` stages
  deterministic screenshot scenes by playing the real rules forward.

## Verify

```sh
node tests/run-tests.mjs      # 10 independent tests (determinism, 200-seed
                              # solvability, gating, HUD arithmetic, ...)
node tests/capture-shots.mjs  # recapture screenshots/ in headless Chromium
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build dossier.json
```

`main.ts` is the make.fun entry program: it copies `game/` and
`screenshots/` to `/output` (or `MAKEFUN_OUTPUT_DIR`) and writes
`dossier.json` with the vendored library in `vendor/makefun-game.ts`.
