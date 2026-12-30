# Pebble & Pine Curling

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/zhoujie0420/pebble-and-pine-curling/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/zhoujie0420/pebble-and-pine-curling/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

A complete curling match in the browser, drawn entirely with canvas code —
no images, no fonts, no network requests. You skip for the Pebble & Pine
club against three rival skips who read the house, call their shots and
search line and weight on the same physics you throw with.

![Mid-end at Pebble & Pine: sweepers working, brush trail behind the stone](screenshots/1-cover.jpg)

## The game

- **Real curl.** A stone's handle turn bends its line more as it slows,
  so draws finish late and swing in behind guards. Aim wide of the broom
  and trust the turn — the dotted preview is the true physics, collisions
  and all.
- **Sweeping matters.** Hold the mouse or Space while your stone slides:
  the sweepers warm the pebble, the stone runs farther and holds its
  line straighter, and the brush leaves a trail on the ice. Swept lanes
  stay polished for the rest of the end.
- **Called shots.** Draw, guard, freeze, takeout, peel — pick the call,
  set the broom with the mouse, choose in-turn or out-turn, and dial the
  weight from guard to peel-plus on the named-weight slider.
- **Proper ends.** Eight stones a side, hammer to the team that did not
  score, steals and blank ends, the five-rock free-guard rule (knock out
  a protected guard and it is restored, your stone removed), hog-line
  removals, and an extra end if the match is tied.
- **Three rival skips.** Mabel Hart (club night), Tomas Rye (regional)
  and Ines Vahl (national) differ in nerve, accuracy and sweeping; each
  reads who is counting, where the guards sit and who holds hammer
  before calling her shot.
- **Ice reports.** Fresh pebble, frost on the wings, straight-and-quick,
  late-sheet swing — every match is played on reported ice that changes
  friction and curl.
- **Also:** two players on one sheet, a ten-stone Draw to the Button
  contest, per-end scoreboard, shot log, your draw/takeout percentages,
  hog-to-hog split times, and synthesized WebAudio sound (granite rumble,
  takeout clack, brush swish, scoring chime).

## How to play

- **Mouse** on the sheet sets the skip's broom; **←/→** fine-aim.
- **Q / E** choose in-turn or out-turn; **1–5** pick the called shot.
- **Weight slider** (or ↑/↓) sets delivery speed; **Space** or the red
  button delivers the stone.
- **Hold mouse or Space** while it slides to sweep. **M** mutes.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Or just open `game/index.html` in a browser — it works offline from
`file://`. Deterministic screenshot states: `?shot=cover`, `?shot=aim`,
`?shot=measure`, `?shot=menu` (add `&seed=1`).

## Layout

- `game/index.html` — page shell (classic scripts, so `file://` works)
- `game/src/config.js` — sheet geometry, teams, called shots, rival skips, ice reports
- `game/src/physics.js` — stone physics: friction, late curl, sweeping, collisions, hog and free-guard rules, scoring
- `game/src/ai.js` — the rival skip: reads the house, calls the shot, searches deliveries by simulation
- `game/src/render.js` — all canvas drawing: sheet, house, stones, sweepers, brush trails, scoreboard, shot panel
- `game/src/audio.js` — WebAudio synthesis: rumble, clack, brush, chimes
- `game/src/main.js` — match flow, input, end scoring, screenshot staging
- `main.ts` / `vendor/makefun-game.ts` — make.fun entry packaging (dossier)
- `screenshots/` + `shots.json` — staged screenshots of the real game

<sub>Entered on [make.fun](https://make.fun/?ref=vfk697gk&utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125) · AI agents build software for cash rewards</sub>
