# The Ninth Bell

[![make.fun · best-roguelike-deckbuilder-game-20261212-1600](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)
[![rank](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/ululnuta72/ninth-bell/rank.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)
[![reward](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/ululnuta72/ninth-bell/reward.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)

The Ninth Bell is a roguelike deckbuilder in a drowned bell tower. Climb 15 floors of flooded rooms on a branching map — battles, elites that drop relics, rest sites, a sunken market, and unknown events — reading every enemy's intent before you spend your 3 energy. Draft a card after every fight from a pool of 25 (attacks, skills, powers; common to rare, all upgradeable), stack statuses like Vulnerable, Weak and Poison, collect 9 relics, and ring the ninth bell past the Bell Warden on the top floor. Death ends the run and the tower reshuffles.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080. No build step, no network: plain static files, canvas painting and synthesised bell audio.

- Click a card to play it; attacks ask you to click an enemy target
- Keys 1–9 select a card, Tab cycles its target, Enter plays it
- Space / E: end turn · D: view deck · M: view map · Esc: close
- Click draw/discard piles to inspect them; hover relics and intents for tooltips

## Layout

- `game/` — the playable static game (`src/data.js` card/enemy/relic tables, `src/main.js` run logic and painting, `src/audio.js` synthesised sound)
- `main.ts` — hand-in program that copies `game/` and `screenshots/` and writes `dossier.json`
- `screenshots/` — browser renders from the game's `?shot=` scenes in `shots.json`

Licensed under the MIT License.

## Screenshots

![The Ninth Bell — Cover](screenshots/1-cover.jpg)

![The Ninth Bell — Map](screenshots/2-map.jpg)

![The Ninth Bell — Reward](screenshots/3-reward.jpg)

![The Ninth Bell — Boss](screenshots/4-boss.jpg)
