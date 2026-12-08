import type { TimeClass } from '../types/game'

/**
 * Chess.com ratings on Lichess's scale, from published comparisons of players on both sites. The
 * benchmarks come from the Lichess database, so a Chess.com rating has to be converted first.
 *
 * Blitz: ChessGoals' rating comparison (chessgoals.com/rating-comparison, July 2026: active
 * players with a rating deviation under 150; 1,935 Lichess blitz profiles), Chess.com blitz →
 * Lichess blitz. EloPlus Chess's same-username study (3,101 players) agrees within about 40
 * points over its range.
 *
 * Rapid: ChessGoals keys everything on Chess.com blitz, so rapid uses EloPlus Chess's
 * same-username fit for 10+0 rapid (3,084 players; Chess.com = 1.0741 × Lichess − 495.04,
 * fitted for Lichess 650–1600). Above that range the gap narrows at the slope chessanalysis.co
 * reports for rapid (Lichess = 0.8082 × Chess.com + 592), starting from the fit's top.
 *
 * Either way it's an estimate: players differ by about ±100 around these lines.
 */

const BLITZ: [number, number][] = [
  [500, 1090], [600, 1160], [700, 1225], [800, 1290], [900, 1360], [1000, 1425], [1100, 1490],
  [1150, 1525], [1200, 1555], [1250, 1590], [1300, 1620], [1350, 1655], [1400, 1685],
  [1450, 1720], [1500, 1755], [1550, 1785], [1600, 1820], [1650, 1850], [1700, 1885],
  [1750, 1915], [1800, 1950], [1850, 1980], [1900, 2015], [1950, 2045], [2000, 2080],
  [2100, 2145], [2200, 2210], [2300, 2275], [2400, 2340], [2500, 2410], [2600, 2475],
  [2700, 2540], [2800, 2610], [2900, 2675], [3000, 2745],
]

/** Linear interpolation in a table sorted by its first column, extended at the end slopes. */
function interpolate(table: [number, number][], x: number): number {
  let i = 1
  while (i < table.length - 1 && x > table[i][0]) i++
  const [x0, y0] = table[i - 1]
  const [x1, y1] = table[i]
  return y0 + ((x - x0) * (y1 - y0)) / (x1 - x0)
}

const RAPID_FIT_TOP = 1600
const RAPID_FIT_TOP_CHESSCOM = 1.0741 * RAPID_FIT_TOP - 495.04

function rapidToLichess(chesscom: number): number {
  if (chesscom <= RAPID_FIT_TOP_CHESSCOM) return (chesscom + 495.04) / 1.0741
  return RAPID_FIT_TOP + 0.8082 * (chesscom - RAPID_FIT_TOP_CHESSCOM)
}

/** A Lichess rating on Chess.com's scale: the Chess.com rating whose Lichess equivalent is closest. */
export function lichessToChesscom(lichess: number, timeClass: TimeClass): number {
  let best = lichess
  let err = Infinity
  for (let r = 100; r <= 3400; r += 5) {
    const e = Math.abs(chesscomToLichess(r, timeClass) - lichess)
    if (e < err) [best, err] = [r, e]
  }
  return best
}

/** A Chess.com rating in the time class, on Lichess's scale. */
export function chesscomToLichess(rating: number, timeClass: TimeClass): number {
  return Math.round(timeClass === 'blitz' ? interpolate(BLITZ, rating) : rapidToLichess(rating))
}
