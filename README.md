# BoostElo

Free, data-driven chess coaching from your own Chess.com and Lichess games, at
[boostelo.app](https://boostelo.app). Enter a username, and BoostElo works out what is costing you
games and gives you puzzles to train it.

Everything runs in your browser: games come straight from the Chess.com and Lichess public APIs,
Stockfish analyses them in Web Workers, and results stay on your device. There's no backend and no
account. See the [privacy page](https://boostelo.app/privacy).

## What it does

Rapid and blitz are always analysed separately, over the last 50 to all of a player's games.

- **Overview:** rating, results by colour, recent form and score against the score expected from
  each rating gap, and what to train first.
- **Skills:** ten skills (hanging pieces, missed chances, opening, middlegame, endgame, time
  trouble, rushed moves, converting, defending, repertoire), each compared with the opponents in
  the same games at the same balance of the position, with intervals, sample sizes and the
  costliest examples linked to the move.
- **Behaviour:** results and mistakes by game number in a session, after a loss, on the clock,
  when ahead or behind, and by rating gap. Findings are graded by a false-discovery-rate
  correction across the page, and the page says plainly that associations aren't causes.
- **Puzzles:** Lichess puzzles picked for the player's weaknesses, rating and openings, missed
  ones brought back after 1, 3 and 7 days; and puzzles from the player's own mistakes, kept only
  when Stockfish finds one clearly best move.
- **Openings:** repertoire by family and variation for each colour, with Wilson intervals,
  performance rating and score against expected.
- **Analysis:** accuracy and mistakes per game and by phase, using Lichess's published win% and
  accuracy formulas (matched to within 0.5 on real games).

## Running it

```bash
npm install
npm run dev     # local site
npm test        # unit tests (Vitest)
npm run lint    # oxlint
npm run build   # type-check and production build
```

The puzzle files in `public/puzzles` are built from the Lichess puzzle database: download
`lichess_db_puzzle.csv.zst` from [database.lichess.org](https://database.lichess.org/#puzzles)
into `data/raw/` and run `node scripts/build-puzzles.mjs` (needs `zstd`).

The "players rated 200 higher" comparisons use `public/benchmarks/{rapid,blitz}.json`, built from the
Lichess open game database by `npm run benchmarks` (needs `curl` and `zstd`). It streams the first 3 GB of one
month's file, runs the site's own analytics on every rapid and blitz game (and the engine-dependent ones on
games Lichess had analysed), and keeps sums per 100-point rating band.

## Layout

```
src/
  api/        Chess.com and Lichess fetchers, normalised into one Game type
  analytics/  Pure statistics, with tests: overview, openings, accuracy, positions, moves,
              weaknesses (the skill profile), behaviour, puzzles
  engine/     Stockfish in Web Workers, IndexedDB cache, progressive runner with pause/resume
  lib/        Router, data hooks, formatting, skill copy
  components/ Shared UI and the chessground board
  pages/      Home, Privacy, and the dashboard's pages
scripts/      Copying the engine, building the puzzle files, the licence notices plugin
```

## Licence

GPL-3.0-or-later (see `LICENSE`). BoostElo ships [Stockfish](https://stockfishchess.org) through
[stockfish.js](https://github.com/nmrugg/stockfish.js) and
[chessground](https://github.com/lichess-org/chessground), all GPL-3.0; the pieces by Colin M.L.
Burnett (GPLv2+), which ship with chessground; and puzzles and rating-band benchmarks from the Lichess open database (CC0). Every bundled
library's licence is collected into `/licences.txt` at build time.
