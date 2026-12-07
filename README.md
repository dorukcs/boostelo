# BoostElo

Free, data-driven chess coaching from your own Chess.com and Lichess games, at
[boostelo.app](https://boostelo.app). Rapid and blitz are analysed separately.

Everything runs in the browser: games come straight from the Chess.com and Lichess public APIs,
and Stockfish analyses them in Web Workers. There is no backend, and nothing is stored except
engine results, in your own browser.

**Status:** in development. Built so far: overview dashboard, opening repertoire, engine analysis
(accuracy and mistakes, by Lichess's formulas).

## Running it

```bash
npm install
npm run dev     # local site
npm test        # unit tests
npm run lint    # oxlint
npm run build   # type-check and production build
```

## Layout

```
src/
  api/        Chess.com and Lichess fetchers, normalised into one Game type
  analytics/  Pure statistics, with tests (overview, openings, accuracy, positions)
  engine/     Stockfish in Web Workers, IndexedDB cache, progressive runner
  lib/        Router, data hooks, formatting
  components/ Shared UI
  pages/      Home, Dashboard and its pages (Overview, Openings, Analysis)
scripts/      copy-engine.mjs copies Stockfish from node_modules into public/engine
```

## Data sources

- Chess.com published-data API: monthly archives, one request at a time
- Lichess game export API: NDJSON with clocks, existing evals and openings

## Licence

GPL-3.0-or-later (see `LICENSE`). BoostElo ships [Stockfish](https://stockfishchess.org) through
[stockfish.js](https://github.com/nmrugg/stockfish.js), both GPL-3.0.
