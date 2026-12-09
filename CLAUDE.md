# BoostElo

Free, data-driven chess coaching for beginner and intermediate players, built from their own
Chess.com and Lichess games. Live at https://boostelo.app. GitHub repo `dorukcs/boostelo` (GPL-3.0-or-later).
It's a portfolio project (data science and engineering) that should also attract real users.

## Commands

```bash
npm run dev      # local site (Vite)
npm test         # Vitest unit tests
npm run lint     # oxlint
npm run build    # type-check (tsc -b), production build, then the static guides (npm run guides)
npm run blunder-data  # training rows for the blunder model (then research/blunders/train.py)
npm run deploy   # build, then upload to Cloudflare Workers (boostelo.app, www.boostelo.app)
```

Run `npx tsc -b`, `npm test` and `npm run lint` before every commit. Deploying needs
`npx wrangler login` once per machine; the owner signs in themselves.

## Architecture

Everything runs in the browser, so the site costs nothing to host. There's no backend.
Cloudflare serves `dist/` as static files, and unknown paths fall back to `index.html`
(`wrangler.jsonc`). The build also renders the home page into `dist/index.html` (`scripts/build-guides.tsx`) so
crawlers that don't run JavaScript see its headline; an inline script in `index.html` hides it on every other address.

- `src/api/`: fetchers. `chesscom.ts` reads monthly archives one at a time, as Chess.com asks.
  `lichess.ts` streams NDJSON (about 20 games/s for anonymous requests). Both are normalised
  into the one `Game` type in `src/types/game.ts`. Profile fetchers give each game type's
  totals and rating.
- `src/analytics/`: pure statistics functions with tests (`benchmarks.ts` for the rating-band comparisons, `overview.ts`, `openings.ts`,
  `accuracy.ts` for Lichess's win%/accuracy/judgement formulas, `positions.ts` for replays and
  game phases, `moves.ts` for per-move facts, `weaknesses.ts` for the skill profile, `blunderRisk.ts` for blunder risk, `behaviour.ts` for the
  behaviour page).
- `src/engine/`: Stockfish 19 lite single-threaded (no cross-origin isolation needed), copied
  from `node_modules/stockfish` into `public/engine` by `scripts/copy-engine.mjs` before dev and
  build. `runner.ts` runs several engines in parallel, newest game first, with pause/resume;
  it follows the dashboard's selected games on every page. It starts by itself only when none of the selected games has engine results, and then analyses only the newest 100 (`AUTO_GAMES`; 100 per player on Compare); the rest of the selection, and any games chosen once some have results, wait for an "Analyse N more games" click. The selection itself defaults to 250 games. One setting on the Analysis page, remembered in localStorage: Speed (Gentle about half the cores, at most 2 on touch devices;
  Balanced, the default, leaves 1 core free and runs at most 3 on touch devices; Fast uses every
  core, at most 5 on touch devices). Every position gets 35k nodes (`NODES`, about depth 13, 55 ms
  on an M-series Mac), or 10k when the position before is decided (beyond ±10 pawns or a mate).
  Close calls (a loss of 7–23 win% where the move wasn't the engine's choice) get the positions
  before and after re-searched at 4× the nodes (`analyseMoves`). Tested against Lichess's own
  analysis of 130 games (260 sides): the re-check is worth it (without it exact per-game blunder
  counts fell 157 → 145), and 35k/140k/decided-10k matched the earlier 50k/200k (163 exact, 243 vs
  244 within one, accuracy within 0.1) in 37% less time. Twice 50k (the removed Thorough setting)
  moved accuracy by under a point. Compare defaults to 100 games per player. Results from the 50k
  settings were kept (same `ANALYSIS_VERSION`), since they're as good. `cache.ts` keeps results in IndexedDB keyed by game
  id and `ANALYSIS_VERSION` (bump it when search settings change).
- `src/lib/`: a tiny router (`/privacy`, `/:platform/:username[/path|/skills|/behaviour|/puzzles|/openings|/analysis]?mode=rapid|blitz&games=N|all`;
  the overview has no page segment, so old links still work; `/:p1/:u1/compare/:p2/:u2?mode&games` compares two
  players, on either site), the
  `useProfile`/`useGames` hooks (session cache by platform/user/mode/count), `useAnalysedGames`
  and `useSkillProfile` (needs 20 analysed games) and formatting. Tabs run Overview · Analysis ·
  Openings · Behaviour · Skills · Path · Puzzles (the owner's order; `/road` still opens Path).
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
  running Stockfish. They have no best moves, so `GameAnalysis.best` is null for them.
- **Evals** are stored after each ply from White's side. "Mate in 0" means the side to move is
  mated; `whiteWinPercent` reads who delivered it from the ply number.
- **Accuracy** follows lila's `AccuracyPercent.gameAccuracy` and matched Lichess's published
  accuracies to within 0.5 on real games. Judgements follow lila's `Advice` (`adviceJudgement`):
  win% drops of 5/10/15 points (Lichess's 0.1/0.2/0.3 on the −1…1 winning-chances scale) between
  centipawn evals, Lichess's own mate rules when a forced mate appears or slips, and no judgement
  when the move played was the engine's choice (`isJudged`). On Lichess's evals this matches
  Lichess's blunder counts in 118 of 118 sides (mistakes 117, inaccuracies 115). Skills use the raw
  win% loss (`MoveFact.loss`), not the judgements, so the benchmark data didn't change.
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

- Dark theme: `bg-zinc-950` page, `bg-zinc-900` cards with `border-zinc-800`. zinc-400/500/600 are lightened in `src/index.css` (the owner found the default greys hard to read); keep small text at zinc-500 or lighter.
- **Brand green `#00d58c`**, from the logo, set as the Tailwind theme colour `brand`
  (`text-brand`, `bg-brand`, `hover:bg-brand-hover`) in `src/index.css`. Don't use
  Tailwind's emerald.
- Verdicts look the same on every page: `VerdictChip` (Strength, Slightly better, No clear difference,
  Slightly worse, Weakness), `ExpandIcon` on every row that opens, `HoverValue` over plot dots
  (`components/ui.tsx`, colours in `lib/verdict.ts`). Openings' "slightly" uses the same |z| ≥ 1. All thresholds live in `analytics/thresholds.ts`:
  clear = 90% (|z| ≥ 1.645), slight = |z| ≥ 1; the owner lowered them from 95%/1.15 so fewer findings read
  "No clear difference". Score gaps (converting/defending, openings) of 4 points or more read "slightly" whenever
  there's enough data, whatever the test says (`SLIGHT_GAP`): the owner's rule.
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
   W/D/L, score with a 90% Wilson interval, score against expected (clear when the 90% interval leaves out the expected score, "slightly" for any gap ≥ 4 points over ≥ 5 games), performance rating,
   opponent replies and example games; dashboard navigation (Overview · Openings)
4. ✅ Engine analysis: Analysis page with progress, pause/resume, accuracy, blunders/mistakes/
   inaccuracies per game and by phase, analysed games list
5. ✅ Weakness detection: 10 categories (hanging pieces, missed chances, opening, middlegame,
   endgame, time trouble, rushed moves, converting, defending, repertoire). The benchmark is the
   opponents in the same games (rating-matched by matchmaking; since step 11, database players at the same rating), compared at the same win% band;
   converting/defending compare points from ≥85/≤15 win% with a z-test; ranked by win% lost per
   game beyond the opponents. An earlier own-moves baseline handed every club player the same
   strengths (opening, defending), so don't go back to it. Overview card shows the top weakness
   with evidence moves; Skills page shows all ten, strengths and weaknesses (`/weaknesses` still opens it)
6. ✅ Behaviour page: five questions, each with a one-line answer that opens to its chart
   (session game number, previous result and pace after a loss, the clock, ahead vs behind,
   rating gap). Results are score minus expected; mistakes are compared with the opponents at
   the same win% band. Findings are graded: clear (Benjamini–Hochberg across the page, 20%
   FDR), likely (p < 0.1 alone), slight (p < 0.32 and a big enough effect); the Skills tab
   grades "slightly better/worse" by the gap alone, the same in both directions (≥ 1.5 mistakes per
   100 moves, ≥ 4 points for converting/defending; `SLIGHT_RATE_GAP`, `SLIGHT_GAP`). Sessions: next game starts within 30 minutes
   (start estimated from both clocks). Clock shares count from each side's first reading, since
   Lichess arena berserk halves the clock. Time by phase reads only the newest 300 games.
7. ✅ Puzzles tab (opens on "From your games"): "Picked for you" shows packs: "Your training mix" (the top three focus skills plus due reviews) on top, then one card per skill with its `VerdictChip`, weaknesses first, strengths and "Not enough data" last (`packRank`); a card opens a pop-up (native `<dialog>`: evidence, about, tip, sets) whose "Start pack" opens `?train=<skill>` (`train=mix` for the mix; `pickedHref` and `trainHref` link straight into a pack; "← All packs" goes back). Repertoire uses weak openings, else the main ones. Per-pack solved/missed counts in localStorage `boostelo:pack-progress`, counted from each puzzle's first try. (Lichess puzzle database, CC0, built into public/puzzles by
   scripts/build-puzzles.mjs from data/raw/, which git ignores: up to 1,200 puzzles per set and 200-point band, 150 per opening family and band, about 95k themed and 82k opening puzzles, one file per band (`<set>/<band low>.json`), so a session loads only the 3 bands around the rating (`bandsNear`) and every band once those run out; sets chosen from the skill
   profile, rating −150…+250, seen puzzles skipped via localStorage; time-trouble puzzles run against a 15 s clock, and running out counts as a miss) and "From your games"
   (costliest mistakes, kept only when Stockfish's best move beats the second by ≥15 win%).
   Board: chessground (GPL-3.0), cburnett pieces by Colin M.L. Burnett (GPLv2+, in chessground's assets; the owner chose them
   over chessnut), green board #d9e4d3/#6f9a7f.
8. ✅ Training recommendations: `SkillProfile.focus` ranks up to three skills to train (weaknesses,
   then leans against the player, then the move skills with the highest mistake rate relative to the
   opponents), so even a player with no weakness gets "your best training opportunity" instead of a
   dead end. Overview card: the top focus, a "Start personalised training" button, how many games
   Stockfish has analysed; Skills page: "Train first" and a puzzle link in every skill
   (`/puzzles?train=<skill>` trains one skill). Missed Lichess puzzles come back after 1, 3 and 7
   days (localStorage `boostelo:puzzle-reviews`); own-game puzzles explain the win% the move cost
9. ✅ Launch polish: `/privacy` (what's fetched and kept, a "Delete my BoostElo data" button for
   every `boostelo:` key and the IndexedDB database), `/licences.txt` generated at build by
   `scripts/licences-plugin.ts` from the packages actually bundled, README, robots.txt, sitemap,
   Open Graph tags, page titles per route, seven tabs fitting a 375px phone (11.5px labels, no gap, below 400px). Fetchers back off on 429
   (`fetchPolitely`: Retry-After, else a minute for Lichess, 10 s for Chess.com; two retries) and
   name the site when the connection drops. Visitor numbers: Cloudflare Web Analytics, switched on
   in the Cloudflare dashboard (no code, no cookies); the privacy page describes it

10. ✅ Compare: an Overview box opens `/…/compare/…` (shareable, cross-site allowed). Side-by-side
   rating, score vs expected, accuracy, blunders; once each player has 50 engine-analysed games, a skill
   radar (`analytics/compare.ts` `standing`: log of the ratio to their own opponents, ±1 = 3× better/worse),
   skill-by-skill verdicts, "What stands out" insights (each player's biggest edge, shared openings where one
   scores much better, with their games) and head-to-head on the same site: every game between them in the game
   type, fetched apart from the selection (Lichess `vs=`; Chess.com reads only the months both played). The
   first player's dashboard tabs stay on the page (`components/DashboardNav.tsx`). The engine interleaves both
   players' games. Players are blue #338ced and orange #e76624 (validated on the dark cards)

11. ✅ Players rated 200 higher: a "Compare with: Your opponents | Players rated 200 higher" toggle on Skills
   ("Players at your rating | Players rated 200 higher") and Behaviour (localStorage `boostelo:compare-with`). Data: `public/benchmarks/{rapid,blitz}.json`,
   built by `npm run benchmarks` (`scripts/build-benchmarks.ts`, bundled with esbuild and run in worker threads)
   from the first 3 GB of a Lichess monthly database file, reusing `src/analytics` so every number means the
   same. Per 100-point band: mistakes by skill and win% band (games Lichess analysed), converting/defending,
   and behaviour groups' score vs expected (moments). Pages pool the band
   ±1. Placing the player: their rating on their own site, and +200 on that site (the pages say "players rated about 1600" in the player's own site's terms). Chess.com ratings are converted to Lichess's scale by `analytics/ratingScale.ts` from published studies of players on both sites (blitz: ChessGoals' table; rapid: EloPlus Chess's same-username 10+0 fit, then chessanalysis.co's slope above Lichess 1600), give or take about 100; "How to read this" on Skills mentions the conversion. A pool (band ±1) needs 500 Lichess-analysed games (`MIN_POOL_GAMES`): rapid runs out above about Lichess 2600, blitz above 2800. With no pool at +200 the +200 choice is greyed out and the level comparison stays; with none at the player's level (top GMs) every page compares with the opponents. Our Quick engine finds `engineErrorRatio(rating)` times the database's mistake rate (0.92 on average over 20 Lichess players, about 1.0 near 1000 falling to 0.84 near 2000, players ±0.11 around it). Skills compare
   with the database's players, not the opponents (the owner's call): at the player's level by default, or 200
   higher; their rates per win% band times `engineErrorRatio` at the pool's rating for games our engine analysed (games with
   Lichess evals use the rate as is), and their converting/defending share (`SkillTarget`). The opponents
   stay as the fallback when the data can't load, and on Behaviour and Compare. Behaviour (`againstStronger`) tests
   each group against theirs. Training focus (`withHigherFocus`): clear weaknesses, then the biggest gap to
   stronger players, then leans, so the +200 gap always shapes puzzle picks

12. ✅ Path tab (`pages/Path.tsx`, renamed from Road by the owner, second to last before Puzzles; `analytics/road.ts`, `analytics/rules.ts`, `components/Fingerprint.tsx`):
   "Path to {rating + 100|200|400, to the nearest 50}" (`roundTarget`: 1387 + 200 aims at 1600, a gap of 213; the buttons show the targets; localStorage `boostelo:road-gap` keeps the step; a target is greyed out with no pool there, or when `road()` can't price it because the two pools make about as many mistakes).
   Rating points per part: from the database pools at the player's level and at the target, in the player's own
   positions, one mistake a game is worth gap / (E_level − E_target) points; a part's points are the player's
   mistakes beyond the target's times that. The three phases add up to the total (use phases, not the pool's 'all'
   rate, which differs); kinds (hanging, missed, time trouble, rushed) overlap; converting/defending go through the
   Elo slope (`RATING_PER_SCORE` ≈ 695 per point of score). Anchored to the rating (`ownWeight`, `PLAYER_SPREAD` 0.11 from the 20-player engine check): each count is pulled towards the level's expectation by a precision-weighted average, the same weight for every part so phases still add up (about 0.45 own at 20 games, 0.8 at 100, 0.9 at 250); the page says how much it leans, and no range is shown anywhere on Path (the owner's call: the 90% ranges were too wide to help; the anchoring is the page's allowance for small samples). `RoadPart.low/high` are still computed, used only to tell when the player is clearly ahead. Drawn as diverging bars,
   plus a donut of the gap above them (phases behind the target, blue/yellow/magenta, validated as a set; grey "Rest of the gap"), since strengths are negative and a pie can only hold the parts behind. Personal rules from Behaviour findings graded clear or likely (stop after
   N games, after a loss, pace after a loss, save clock). Progress: mistakes per 100 moves in blocks of 20 analysed
   games against both levels in the same positions. Fingerprint: a 1200×630 canvas card (radar of `standing`,
   Design (the owner's pick of two rendered concepts): a winding path drawn bottom to top, one button per stop: You
   (summary and the donut), the phases biggest leak first (points, rates, tip, Train button), kinds of mistake,
   won and lost positions, your rules, the target (progress chart and fingerprint). Clicking a stop shows its
   details beside the path (sticky on desktop) or under it on phones, which scroll to them.
   strongest skill, most to gain, road total), shared with `navigator.share` or downloaded; nothing leaves the device

13. ✅ Blunder risk ("When do you blunder?", the sixth Behaviour question; the owner chose Behaviour over Skills,
   since it's about when, not what): an XGBoost model of the chance a typical Lichess player at the rating
   blunders (Lichess's judgement) on each move, from 21 features known before the move (`analytics/blunderFeatures.ts`,
   shared by the training-data script and the site so they mean the same; the order is the model's). Data:
   `npm run blunder-data` (`scripts/build-blunder-data.ts`, reading `scripts/lichessDb.ts` like the benchmarks;
   a local `data/raw/lichess-<month>-head.pgn.zst` is read instead of streaming, since long downloads drop) writes
   `data/blunders/`; `research/blunders/train.py` (venv in `research/.venv`, needs `brew install libomp`) splits
   by player, reports against a rating/position/game-type baseline in `research/blunders/README.md`, and writes
   `public/blunders/model.json` (flat trees), `reference.json` (typical players' rate and mean SHAP per game type
   and 100-point band) and the test fixture. The browser evaluator and TreeSHAP (`analytics/blunderModel.ts`, flat
   buffers) match XGBoost's margins and SHAP to 4 and 3 decimals (`blunderModel.test.ts`). Trees are capped at 400
   so SHAP takes about 1 ms a move; the page averages SHAP over 1,000 moves in 12 ms slices. Expected blunders in
   games our engine analysed are scaled by `engineErrorRatio`; Chess.com ratings go through `chesscomToLichess`.
   Findings: actual against expected blunders overall and by clock, time spent, position, phase and session,
   graded like the rest of Behaviour (`grade`) but among themselves; factors (SHAP, the player's moves against
   typical moves at the band, as % riskier/safer); "blunders out of the blue" (the lowest-chance blunders). Short
   by default (the owner found the full dump too much): the two totals, up to three more findings, three blunders;
   the per-situation table and the factors open under "Show details". Reference bands cover rapid 600–2300 and
   blitz 700–2600 (Lichess scale); beyond them the page says expected is closer to the nearest players the data
   has, and the factors aren't compared (`outside` in `useBlunderRisk`)

14. ✅ Rating guides for search engines (`src/guides/`, `scripts/build-guides.tsx`): after `vite build`, React pages are
   rendered to static HTML in `dist/guides/` with the site's own stylesheet: `/guides/` (index), `/guides/{rapid,blitz}/<Chess.com rating>`
   (every Lichess 100-point band with 2,000+ analysed games there and 200 higher, and a Chess.com equivalent of 150 or more:
   rapid Chess.com 200–1900, blitz 150–2550). The owner's rule: every rating a visitor reads on the guides is Chess.com's
   (`ccOf`: `lichessToChesscom` of the band's middle, to the nearest 50), in titles, addresses, labels and chart axes; the
   Lichess band shows only as a second line. The gap to the next level is 200 on Lichess, so it varies on Chess.com
   ("Where the 250 points are"). The first, Lichess-numbered addresses redirect to the new ones (`dist/_redirects`) and
   `/guides/why-chess-players-blunder` (from `research/blunders/results.json`). Each band page compares the band with players
   200 higher in the band's own positions (`guides/data.ts`, the same weighting as Skills), shows blunders per 100 moves from
   the model's reference, converting, the two biggest gaps with tips, and tilt (after losses/wins, only when beyond 2 SE),
   then a username box (the only script). Defending and clock rates are left out: stronger players face stronger opponents,
   and raw clock rates mix in other effects. The owner's call: the copy says "chess games", not "Lichess"; the source is
   named only in the method note and footer, since ratings are on Lichess's scale. The build also writes `dist/sitemap.xml`
   with every page (public/sitemap.xml is only the base). Two reports, `/guides/how-to-improve-at-{rapid,blitz}-chess` (`guides/improve.ts` for the numbers per band, `guides/improvePages.tsx`), tell each game type's own story from the same pools (rapid: the opening, using the clock, tilt after two losses; blitz: time trouble first, sessions), with a training plan per Chess.com range from the gaps to players 200 higher; they link both ways with the guides and the blunder write-up. Home has four cards (Rating guides, the blunder write-up, the two reports), the player and Compare headers a "Rating guides" link, and the footer one too: plain links (full page loads)

15. ✅ Example analyses: two cards under the home page's username box ("Or see an example first") open `/example/<slug>[/<page>]`,
   a real player's dashboard from a saved snapshot (`public/examples/{rapid,blitz}.json`: profile, 100 games and their engine
   analyses, captured in the browser with the players' agreement), so it opens at once on Skills with no fetching or engine
   run (`lib/examples.ts` seeds the session caches and the runner). Example mode fixes the game type and count, hides Compare
   and shows a banner leading to "Analyse my games". The owner's rapid games and a friend's blitz games; `examples.test.ts`
   keeps the home cards' ratings in step with the files. Refresh by re-capturing a snapshot and updating `EXAMPLES`.

Later (V1.1/V2): adaptive weekly plans, tactical themes, AI coach.

## Licence

GPL-3.0-or-later, decided by the owner when Stockfish shipped (step 4). The site footer links
to the source and credits Stockfish; the engine's licence ships as `/engine/COPYING.txt`.

## Writing

British English. Plain, direct copy in the interface.
