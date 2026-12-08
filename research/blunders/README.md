# Blunder risk

How likely is a player to blunder on a given move, before they play it? This model answers that
for typical Lichess players, and BoostElo uses it to show players where they blunder more or less
often than players at their rating would in the same positions ("When do you blunder?" on the
Behaviour page).

## Data

The [Lichess open database](https://database.lichess.org) (CC0), November 2026: the first 1.68
million rated games, keeping the first 60,000 rapid and 60,000 blitz games that Lichess had
analysed with Stockfish (bots left out).

- **One row per move**: 7,967,020 moves from 239,984 sides of games, by 132,258 players.
- **Label**: Lichess's own judgement of the move, a blunder or not (a drop of 15 or more points of
  winning chances, with Lichess's mate rules). 7.66% of moves are blunders, more than in all games,
  because people tend to ask Lichess to analyse their messier games.
- **Features**: 21, all known before the move except the time spent on it. They're computed by the
  site's own code (`src/analytics/blunderFeatures.ts`), so the website and the model read a move the
  same way:

| Group | Features |
| --- | --- |
| Player and opponent | rating, rating gap |
| Time control | rapid or blitz, starting time, increment |
| Clock | time left (seconds and share of the start), time spent on the move |
| Position | winning chances before the move, legal moves, in check, a piece of yours or theirs to take, how much the opponent's last move lost |
| Stage | move number, phase, each side's material |
| Session | game number in the session, the previous game's result, losses in a row |

## Method

- **Split by player**: 70% of players to train on, 15% to stop training early, and 15% held out
  for testing. No player appears in two groups, so the test measures how the model does on people
  it has never seen.
- **Model**: XGBoost (`hist`, depth 5, learning rate 0.15, up to 400 trees; early stopping
  stopped at 398). The cap keeps SHAP fast enough to run in a browser (see below).
- **Baseline**: the same algorithm with only the rating, the game type and the winning chances
  before the move. A model of who blunders in which kind of position, without the clock, the
  position's details or the session.
- **Explanations**: SHAP values from XGBoost's TreeSHAP (`pred_contribs`).

Run it:

```bash
npm run blunder-data                                  # writes data/blunders/ (git ignores it)
research/.venv/bin/python research/blunders/train.py  # trains, tests, exports
```

The Python environment needs `xgboost scikit-learn pandas pyarrow matplotlib`, and XGBoost on a Mac
needs `brew install libomp`.

## Results

On 1,201,117 moves by 19,839 held-out players:

| | AUC | Log loss | Brier |
| --- | --- | --- | --- |
| Model | **0.851** | **0.206** | **0.0598** |
| Baseline: rating, game type, winning chances | 0.756 | 0.238 | 0.0660 |
| The overall blunder rate | 0.500 | 0.270 | 0.0706 |
| Uncapped: learning rate 0.05, 3,432 trees | 0.853 | 0.205 | 0.0596 |

The 400-tree cap costs 0.002 of AUC (`compare_trees.py`, same split) and makes SHAP about eight
times faster, which is what lets it run in the browser.

**It's well calibrated.** The site adds the model's chances up into "blunders expected", so the
chances have to be right, not just well ordered. Across the ten deciles of the prediction, the
observed rate is within 0.6 points of the predicted one:

![Calibration](figures/calibration.png)

It also holds in each group the website compares a player in:

| Group | Moves | Observed | Predicted |
| --- | --- | --- | --- |
| Rapid | 587,487 | 7.79% | 7.81% |
| Blitz | 613,630 | 7.51% | 7.51% |
| Opening | 360,539 | 4.52% | 4.49% |
| Middlegame | 497,195 | 10.77% | 10.80% |
| Endgame | 343,383 | 6.41% | 6.43% |
| Under 10% of the clock left | 53,998 | 7.83% | 7.82% |
| Rating under 1200 | 250,536 | 10.07% | 9.99% |
| Rating 2000+ | 194,800 | 5.17% | 5.24% |

**Per player:** for the 249 held-out players with at least 300 moves, the blunders the model
expected and the ones they made correlate at 0.92. The median player made 0.95 times the expected
number. Players with many analysed games blunder a little less than the average player at their
rating, which is plausible for players keen enough to analyse so many games.

## What drives blunder risk

Mean absolute SHAP value, in log-odds:

![Importance](figures/importance.png)

1. **Winning chances before the move** matter most. Risk is low in lost positions (little is left
   to lose) and highest in unclear and better positions (20–45% and 65–85%), where one move can
   swing the game.
2. **Move number, and how much the opponent's last move lost.** The second is the clearest sign of
   a position that has just turned tactical.
3. **Rating**: steadily lower risk the stronger the player.
4. **Time spent on the move**: *longer* thinks go with *more* blunders. That's almost certainly
   because hard positions take longer, not because thinking causes mistakes: an association, not a
   cause.
5. **The clock**: risk rises sharply in the last few percent of the clock.
6. **The session** (game number, last result, losses in a row) matters least of all. Across
   players, tilt barely shows once the position and clock are known. Individual players can still
   differ, which is what the website tests.

![Dependence](figures/dependence.png)

The rating plot has a spike at exactly 1500, Lichess's starting rating: new accounts haven't been
placed yet, so their strength is unknown.

## In the browser

`public/blunders/model.json` holds the trees as flat arrays (650 KB, 196 KB gzipped, loaded only on
the Behaviour page). `src/analytics/blunderModel.ts` evaluates them and runs TreeSHAP; a test
checks both against XGBoost's own margins and SHAP values on held-out moves (to 4 and 3 decimals).
On an M-series Mac a prediction takes 0.03 ms and SHAP 1.3 ms a move, so the page works out SHAP
from 1,000 of a player's moves in small slices. `public/blunders/reference.json` gives typical
players' blunder rates and average SHAP values per game type and 100-point band, so a player's
factors can be set against typical players at their rating.

## Caveats

- **Lichess players.** Chess.com ratings are converted to Lichess's scale (`ratingScale.ts`, give
  or take about 100), and Chess.com players may differ in other ways.
- **Analysed games.** Games people asked Lichess to analyse are messier than average. Calibration is
  for those games; a player's own games may be calmer, which makes "expected" slightly high for
  everyone.
- **BoostElo's own engine** searches less deeply than Lichess's analysis and finds a few fewer
  mistakes. Expected blunders in games it analysed are scaled by the measured ratio
  (`engineErrorRatio`), which was measured for mistakes, not blunders alone.
- **Associations, not causes**, as everywhere on the Behaviour page.
