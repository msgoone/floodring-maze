# FLOODRING — 5 rings flood in 50s, 3 keys, 2 drains, 1 exit, 60x40 cells, 10 mazes

[![make.fun](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/c/best-maze-game-20261212-1200?utm_source=badge&utm_medium=readme)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/msgoone/floodring-maze/rank.svg)](https://make.fun/c/best-maze-game-20261212-1200/leaderboard?utm_source=badge&utm_medium=readme)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/msgoone/floodring-maze/reward.svg)](https://make.fun/c/best-maze-game-20261212-1200/leaderboard?utm_source=badge&utm_medium=readme)

The maze floods one ring at a time from the outside in, so the safe route is
always shrinking toward the exit at the center. Grab **3 keys** to unlock the
center gate, spend **2 drains** to push the flood back a whole ring, and get
out before ring 5 drowns the middle. Every run is timed to 0.01s and counted:
ring, water %, keys, drains, time, best, moves and the solver route are on
screen every frame.

## Play

Open `game/index.html` in a desktop browser (static files, offline, no build
step), or serve the folder with any static server.

- **WASD / arrows** — move (same-frame input, wall-sliding collision)
- **Click a cell** — BFS path preview with your ETA against the flood ETA; you
  follow the route, any key press takes back control
- **Space** follow preview · **P** pause · **R** restart · **M** mute ·
  **Enter** next maze after a win

## What is inside

- **10 named campaign mazes** (FIRST TIDE → LAST RING), ring clock tightening
  12.0s → 7.5s, plus **DAILY** seed and **RANDOM** modes
- **Solver-validated generation**: seeded maze carving with braided loops; a
  BFS solver proves every maze beatable (start → 3 keys → exit inside the
  flood clock) before it ships, and the HUD shows `SOLVABLE — route N cells`
- **Living flood**: 5 rings drown outside-in with a foam edge, rising
  translucent next ring, ring alarms, screen-edge waterline, flooded-cell
  counter out of 2400
- **Map that fills as you go**: explored tint on the maze plus a minimap with
  explored/flood overlay and key/drain/exit markers
- **Ghost racing**: your best run is recorded and replayed (solver ghost until
  you set a best), key split times, best time saved per seed
- **Juice + procedural audio**: particles, floaters, trail, shake, WebAudio
  drips/chimes/alarms/splash — no audio or image assets at all
- **Win/lose stats**: rank S/A/B/C against solver pace, moves, drains used,
  water %, solver route
- Deterministic `?shot=hero|drain|map|win|fail` staging for screenshots,
  `?autoplay` solver demo, `?fuzz` self-test (10/10 campaign mazes solvable
  inside their clocks), `?seed=` / `?mode=` parameters

## Tech

Vanilla JavaScript ES modules + Canvas 2D, one named style ("Blueprint
Drowned": navy blueprint grid, cyan ink walls, amber player, teal flood,
vignette grade). `main.ts` (Node 22) hands in `game/`, `screenshots/` and the
dossier via the vendored make.fun library. MIT licensed.
