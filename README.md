# BoostElo

Free, data-driven chess coaching from your own Chess.com and Lichess games. Rapid and blitz are analysed separately.

**Status:** early development. Private repository.

## Running it

```bash
npm install
npm run dev     # local site
npm test        # unit tests
npm run build   # type-check and production build
```

## Layout

```
src/
  api/        Chess.com and Lichess fetchers, normalised into one Game type
  types/      Shared types
  App.tsx     Home page (username + platform → games)
```

Planned next, in order:

1. Overview dashboard (no engine): rating, results, colours, openings with sample sizes
2. Clock-based behaviour analytics: time pressure, streaks, session game number, adjusted for expected score
3. Stockfish (WASM, in a Web Worker): progressive analysis, win%-based mistake classification
4. `research/`: offline Lichess-database notebooks for rating-band benchmarks
5. Training from your own mistakes

## Data sources

- Chess.com published-data API: monthly archives, one request at a time
- Lichess game export API: NDJSON with clocks, existing evals and openings

## Licence

To decide before public launch. Stockfish is GPL-3.0, so shipping it means the site's source must be offered under the GPL.
