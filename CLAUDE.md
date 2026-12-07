# BoostElo

Free, data-driven chess coaching for beginner and intermediate players, built from their own
Chess.com and Lichess games. Live at https://boostelo.app. Private GitHub repo `dorukcs/boostelo`.
It's a portfolio project (data science and engineering) that should also attract real users.

## Commands

```bash
npm run dev      # local site (Vite)
npm test         # Vitest unit tests
npm run lint     # oxlint
npm run build    # type-check (tsc -b) and production build
npm run deploy   # build, then upload to Cloudflare Workers (boostelo.app, www.boostelo.app)
```

Run `npx tsc -b`, `npm test` and `npm run lint` before every commit. Deploying needs
`npx wrangler login` once per machine; the owner signs in themselves.

## Architecture

Everything runs in the browser, so the site costs nothing to host. There's no backend.
Cloudflare serves `dist/` as static files, and unknown paths fall back to `index.html`
(`wrangler.jsonc`).

- `src/api/`: fetchers. `chesscom.ts` reads monthly archives one at a time, as Chess.com asks.
  `lichess.ts` streams NDJSON (about 20 games/s for anonymous requests). Both are normalised
  into the one `Game` type in `src/types/game.ts`. Profile fetchers give each game type's
  totals and rating.
- `src/analytics/`: pure statistics functions with tests (`overview.ts`, `openings.ts`).
- `src/lib/`: a tiny router (`/:platform/:username[/openings]?mode=rapid|blitz&games=N|all`;
  the overview has no page segment, so old links still work), the
  `useProfile`/`useGames` hooks (session cache by platform/user/mode/count) and formatting.
- `src/components/`, `src/pages/`: React with Tailwind v4 and Recharts. The dashboard is
  lazy-loaded (it brings the fetchers and chess.js), and Recharts loads only with the overview's
  rating chart, so the home page's main bundle is about 71 KB gzipped.
- Both chess APIs allow browser requests (CORS), so no proxy is needed. The shell on the
  owner's machine can't reach them (Chess.com shows a Cloudflare challenge, and Lichess's game
  export returns 404), so test fetching in the browser instead.

## Data facts that are easy to get wrong

- **Ratings:** Chess.com reports each player's rating *after* the game; Lichess reports it
  *before*, with `ratingDiff`. `Game.playerRating` is the pre-game rating and `ratingAfter` the
  post-game one; `fillPreGameRatings` rebuilds pre-game ratings for Chess.com. Use
  `playerRating` for expected scores and `ratingAfter` for rating charts.
- **Lichess clocks:** in centiseconds, with one extra trailing entry when a game ends without a
  final move (e.g. resignation). Trimmed to one entry per move.
- **Lichess `max`:** counts games that are later filtered out (aborted, variants, no clock), so
  the fetcher asks for about 5% more and trims.
- **Lichess evals:** come with games that were already analysed (`evals=true`). Use them before
  running Stockfish.
- **Chess.com opponent ratings** are after-game too, a few points off. Acceptable.
- **Opening names:** Lichess gives "Family: Variation, Subvariation"; Chess.com only an ECOUrl
  slug that drops hyphens and apostrophes and ends in moves ("-3...Bf5", "...5.Nf3"). A list of
  known families in `analytics/openings.ts` restores the spelling and folds lines Chess.com
  names on their own (e.g. "Alapin Sicilian Defense") into their family.

## Product rules

- **Rapid and blitz are always analysed separately, never combined.** Every page follows the
  rapid/blitz toggle. Bullet, daily and variant games are excluded.
- **Players choose how many recent games to analyse:** 50, 100, 250 (the default), 500,
  1000 or all. This applies per game type.
- **Every statistic shows its sample size.** Small samples get uncertainty (intervals or
  shrinkage), not bare percentages.
- **Measure against expectation.** Use score minus the score expected from the rating gap,
  not raw win rate: matchmaking pulls everyone towards 50%.
- **Mistakes are judged by win% loss** (Lichess's published formula), not raw centipawns.
- **Never show made-up numbers.** Features that aren't built yet get an honest placeholder.
- **Say "rating", not "Elo",** in the interface (Chess.com uses Glicko, Lichess Glicko-2).
  The brand name stays BoostElo.
- **Associations aren't causes.** The behaviour analytics must say so.

## Design

- Dark theme: `bg-zinc-950` page, `bg-zinc-900` cards with `border-zinc-800`.
- **Brand green `#00d58c`**, from the logo, set as the Tailwind theme colour `brand`
  (`text-brand`, `bg-brand`, `hover:bg-brand-hover`) in `src/index.css`. Don't use
  Tailwind's emerald.
- Results palette (validated for the dark surface with the dataviz skill's validator): win
  `#00b878` (a deeper step of the brand green, since the brand green is too light beside the
  others), draw `#6b8ac9`, loss `#e5484d`. Always paired with text labels.
- Logo: the owner's queen, `brand/boostelo-queen.svg`, which is the source for every icon.
  `public/logo.svg` is the tightly cropped mark for the header (32px, 40px on home).
  `public/icon.svg`, `favicon.ico`, the Apple touch icon and the app icons put it on a dark
  rounded square. When an icon changes, bump the `?v=` query in `index.html` and
  `components/ui.tsx`, since browsers cache favicons hard.
- The owner has strong visual opinions. For logos and visual identity, show options as rendered
  previews and let them choose. Don't ship an invented design.

## Roadmap (V1: nothing gets cut)

1. ✅ Fetching, normalising, rapid/blitz split, deployed
2. ✅ Overview dashboard: rating, peak, 30-day change, results, white vs black, average
   opponent, recent form, score against expected over the last 10/30/100 games
3. ✅ Opening analytics: repertoire by family and variation for each colour, with games,
   W/D/L, score with a 95% Wilson interval, score against expected, performance rating,
   opponent replies and example games; dashboard navigation (Overview · Openings)
4. **Engine analysis (next):** Stockfish WASM in a Web Worker, progressive analysis (20 games, then 100,
   then all), IndexedDB cache, pause/resume, Lichess evals where they exist
5. Weakness detection: 10 categories, priority scores, evidence games; fills the skill
   profile card
6. Behaviour page: time pressure, streaks/tilt, game number in a session, ahead vs behind,
   stronger vs weaker opponents
7. Puzzles from the player's own mistakes: only positions with one clear best move,
   engine-checked answers, hints
8. Training recommendations: the coach's card, the daily recommendation, links from each
   weakness to its training
9. Launch polish: privacy page, licence notices, analytics, README

Later (V1.1/V2): adaptive weekly plans, progress tracking, tactical themes, rating-band
benchmarks from the Lichess open database, ML (blunder prediction, SHAP), AI coach.

## Licence

Undecided while the repo is private. Stockfish is GPL-3.0: once it ships on the public site,
the site's source must be offered under the GPL, so plan to make the repo public by then.

## Writing

British English. Plain, direct copy in the interface.
