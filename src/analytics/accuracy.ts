import type { Colour, Eval, Game } from '../types/game'
import type { Phase } from './positions'

/**
 * Engine results for one game, from Lichess's own analysis or from Stockfish in the browser.
 * `evals[i]` is the evaluation after ply i, from White's side, so it lines up with `Game.evals`.
 */
export interface GameAnalysis {
  evals: Eval[]
  /** The engine's best move (UCI) in the position before each ply; null where unknown. */
  best: (string | null)[] | null
  source: 'lichess' | 'engine'
  /** Nodes searched per position, for browser analysis. */
  nodes?: number
}

/* ------------------------------------------------------------------------------------------------
 * Lichess's formulas (lila: WinPercent, AccuracyPercent, Advice)
 * ---------------------------------------------------------------------------------------------- */

/** Lichess's evaluation of the starting position, in centipawns. */
export const INITIAL_CP = 15
const CP_CEILING = 1000

/** White's chance of winning, 0–100, from centipawns. */
export function winPercentFromCp(cp: number): number {
  const c = Math.max(-CP_CEILING, Math.min(CP_CEILING, cp))
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1)
}

/**
 * White's chance of winning after ply `ply` (0-based). "Mate in 0" means the side to move has been
 * mated, i.e. the player who made that ply delivered mate.
 */
export function whiteWinPercent(e: Eval, ply: number): number {
  if ('cp' in e) return winPercentFromCp(e.cp)
  if (e.mate === 0) return ply % 2 === 0 ? 100 : 0
  return winPercentFromCp(e.mate > 0 ? CP_CEILING : -CP_CEILING)
}

/** One move's accuracy, 0–100, from the mover's winning chances before and after it. */
export function moveAccuracy(before: number, after: number): number {
  if (after >= before) return 100
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * (before - after)) - 3.166924740191411
  // Lichess adds one point for the uncertainty of imperfect analysis.
  return Math.max(0, Math.min(100, raw + 1))
}

export type Judgement = 'inaccuracy' | 'mistake' | 'blunder'

/**
 * Lichess judges a move by how much it lowers the mover's winning chances on a −1…1 scale:
 * 0.3 for a blunder, 0.2 a mistake, 0.1 an inaccuracy. On the 0–100 win% scale that is 15, 10 and 5.
 */
export function judge(winLoss: number): Judgement | null {
  if (winLoss >= 15) return 'blunder'
  if (winLoss >= 10) return 'mistake'
  if (winLoss >= 5) return 'inaccuracy'
  return null
}

/**
 * Lichess's judgement of one move (lila's Advice), from the evals before and after it (White's
 * side) and who moved. Between two centipawn evals it is `judge` on the win% drop. When a forced
 * mate appears or disappears, Lichess judges the mate itself rather than the win%: allowing a
 * forced mate is a blunder (a mistake or inaccuracy if the position was already lost by 7 or 10
 * pawns), and letting a forced mate slip is a blunder unless you stay 7 or 10 pawns up.
 */
export function adviceJudgement(prev: Eval, next: Eval, moverIsWhite: boolean): Judgement | null {
  const sign = moverIsWhite ? 1 : -1
  if ('cp' in prev && 'cp' in next) {
    const before = winPercentFromCp(prev.cp * sign)
    const after = winPercentFromCp(next.cp * sign)
    return judge(before - after)
  }
  // From the mover's side: mate > 0 means the mover mates; 0 after the move means they just did.
  const prevMate = 'mate' in prev ? prev.mate * sign : null
  const nextMate = 'mate' in next ? next.mate * sign : null
  const prevCp = 'cp' in prev ? prev.cp * sign : 0
  const nextCp = 'cp' in next ? next.cp * sign : 0
  if (prevMate === null && nextMate !== null && nextMate < 0) {
    return prevCp < -999 ? 'inaccuracy' : prevCp < -700 ? 'mistake' : 'blunder'
  }
  if (prevMate !== null && prevMate > 0 && (nextMate === null || nextMate < 0)) {
    return nextCp > 999 ? 'inaccuracy' : nextCp > 700 ? 'mistake' : 'blunder'
  }
  return null
}

/**
 * Whether ply `ply` gets a judgement at all. Lichess judges a move only when its engine preferred
 * another one: when the move played was the engine's own choice, a lower eval afterwards is the
 * search changing its mind, not the player's error. Lichess's analysis gives a best move exactly
 * where it judged one; for our engine, the move played is compared with its best move.
 */
export function isJudged(analysis: Pick<GameAnalysis, 'best' | 'source'>, ply: number, played: string | undefined): boolean {
  const best = analysis.best?.[ply]
  if (analysis.source === 'lichess') return analysis.best ? best != null : true
  return !(best && played && best === played)
}

function stdev(xs: number[]): number {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length
  return Math.sqrt(xs.reduce((a, x) => a + (x - mean) ** 2, 0) / xs.length)
}

/**
 * A game's accuracy for one colour, as Lichess computes it: the average of a volatility-weighted
 * mean and a harmonic mean of the move accuracies. `wins` is White's win% before the first move
 * and after every ply. Null when that colour made no move.
 */
export function gameAccuracy(wins: number[], colour: Colour): number | null {
  const plies = wins.length - 1
  if (plies < 1) return null
  const size = Math.max(2, Math.min(8, Math.floor(plies / 10)))
  const windows: number[][] = []
  for (let i = 0; i < Math.min(size, wins.length) - 2; i++) windows.push(wins.slice(0, size))
  for (let i = 0; i + size <= wins.length; i++) windows.push(wins.slice(i, i + size))
  // Short games have fewer windows than moves; Lichess then stops at the last window.
  const weights = windows.map((w) => Math.max(0.5, Math.min(12, stdev(w))))

  let weightedSum = 0
  let weightTotal = 0
  let inverseSum = 0
  let count = 0
  for (let i = 0; i < plies && i < weights.length; i++) {
    const white = i % 2 === 0
    if (white !== (colour === 'white')) continue
    const acc = white ? moveAccuracy(wins[i], wins[i + 1]) : moveAccuracy(100 - wins[i], 100 - wins[i + 1])
    weightedSum += acc * weights[i]
    weightTotal += weights[i]
    inverseSum += 1 / Math.max(acc, 1)
    count++
  }
  if (count === 0) return null
  return (weightedSum / weightTotal + count / inverseSum) / 2
}

/* ------------------------------------------------------------------------------------------------
 * Per game
 * ---------------------------------------------------------------------------------------------- */

export interface Slip {
  ply: number
  phase: Phase
  judgement: Judgement
  /** The player's win% before and after the move. */
  before: number
  after: number
  /** The engine's preferred move (UCI), when known. */
  best: string | null
}

export interface PhaseTally {
  moves: number
  /** Sum of move accuracies, for an average. */
  accuracySum: number
  inaccuracies: number
  mistakes: number
  blunders: number
}

export interface GameReport {
  game: Game
  source: GameAnalysis['source']
  /** Lichess-style game accuracy for the player, 0–100. */
  accuracy: number | null
  /** The player's moves that were analysed. */
  moves: number
  inaccuracies: number
  mistakes: number
  blunders: number
  phases: Record<Phase, PhaseTally>
  /** The player's inaccuracies, mistakes and blunders, in game order. */
  slips: Slip[]
}

const emptyTally = (): PhaseTally => ({ moves: 0, accuracySum: 0, inaccuracies: 0, mistakes: 0, blunders: 0 })
const COUNT_KEY = { inaccuracy: 'inaccuracies', mistake: 'mistakes', blunder: 'blunders' } as const

/**
 * The player's side of one analysed game. `phases[i]` is the phase before ply i and `uci[i]` the
 * move played, which decides whether a move is judged (`isJudged`).
 */
export function reportGame(game: Game, analysis: GameAnalysis, phases: Phase[], uci?: string[]): GameReport {
  const plies = Math.min(analysis.evals.length, phases.length)
  const wins = [winPercentFromCp(INITIAL_CP)]
  for (let i = 0; i < plies; i++) wins.push(whiteWinPercent(analysis.evals[i], i))

  const report: GameReport = {
    game,
    source: analysis.source,
    accuracy: gameAccuracy(wins, game.colour),
    moves: 0,
    inaccuracies: 0,
    mistakes: 0,
    blunders: 0,
    phases: { opening: emptyTally(), middlegame: emptyTally(), endgame: emptyTally() },
    slips: [],
  }
  const mine = game.colour === 'white' ? 0 : 1
  for (let i = mine; i < plies; i += 2) {
    const before = game.colour === 'white' ? wins[i] : 100 - wins[i]
    const after = game.colour === 'white' ? wins[i + 1] : 100 - wins[i + 1]
    const tally = report.phases[phases[i]]
    const acc = moveAccuracy(before, after)
    report.moves++
    tally.moves++
    tally.accuracySum += acc
    const judgement = isJudged(analysis, i, uci?.[i])
      ? adviceJudgement(i === 0 ? { cp: INITIAL_CP } : analysis.evals[i - 1], analysis.evals[i], i % 2 === 0)
      : null
    if (judgement) {
      report[COUNT_KEY[judgement]]++
      tally[COUNT_KEY[judgement]]++
      report.slips.push({ ply: i, phase: phases[i], judgement, before, after, best: analysis.best?.[i] ?? null })
    }
  }
  return report
}

/* ------------------------------------------------------------------------------------------------
 * Across games
 * ---------------------------------------------------------------------------------------------- */

export interface Estimate {
  value: number
  /** 95% interval. */
  low: number
  high: number
}

/** Mean with a normal 95% interval; null with no values. */
export function meanEstimate(xs: number[]): Estimate | null {
  const n = xs.length
  if (n === 0) return null
  const mean = xs.reduce((a, b) => a + b, 0) / n
  if (n === 1) return { value: mean, low: -Infinity, high: Infinity }
  const sd = Math.sqrt(xs.reduce((a, x) => a + (x - mean) ** 2, 0) / (n - 1))
  const half = (1.96 * sd) / Math.sqrt(n)
  return { value: mean, low: mean - half, high: mean + half }
}

/** A rate of events per unit (e.g. blunders per game) with a Poisson interval (Wilson–Hilferty), 95% by default. */
export function rateEstimate(events: number, units: number, z = 1.96): Estimate | null {
  if (units === 0) return null
  const k = events
  const low = k === 0 ? 0 : k * (1 - 1 / (9 * k) - z / (3 * Math.sqrt(k))) ** 3
  const k1 = k + 1
  const high = k1 * (1 - 1 / (9 * k1) + z / (3 * Math.sqrt(k1))) ** 3
  return { value: k / units, low: low / units, high: high / units }
}

export interface PhaseSummary {
  phase: Phase
  moves: number
  /** Average move accuracy in this phase. */
  accuracy: number | null
  /** Per 100 of the player's moves in this phase. */
  blundersPer100: Estimate | null
  mistakesPer100: Estimate | null
  inaccuraciesPer100: Estimate | null
}

export interface AccuracySummary {
  games: number
  moves: number
  accuracy: Estimate | null
  blundersPerGame: Estimate | null
  mistakesPerGame: Estimate | null
  inaccuraciesPerGame: Estimate | null
  phases: PhaseSummary[]
}

const PHASES: Phase[] = ['opening', 'middlegame', 'endgame']

export function summarise(reports: GameReport[]): AccuracySummary {
  const n = reports.length
  const sum = (f: (r: GameReport) => number) => reports.reduce((a, r) => a + f(r), 0)
  const per100 = (events: number, moves: number) => {
    const e = rateEstimate(events, moves)
    return e && { value: e.value * 100, low: e.low * 100, high: e.high * 100 }
  }
  return {
    games: n,
    moves: sum((r) => r.moves),
    accuracy: meanEstimate(reports.flatMap((r) => (r.accuracy === null ? [] : [r.accuracy]))),
    blundersPerGame: rateEstimate(sum((r) => r.blunders), n),
    mistakesPerGame: rateEstimate(sum((r) => r.mistakes), n),
    inaccuraciesPerGame: rateEstimate(sum((r) => r.inaccuracies), n),
    phases: PHASES.map((phase) => {
      const t = (f: (p: PhaseTally) => number) => sum((r) => f(r.phases[phase]))
      const moves = t((p) => p.moves)
      return {
        phase,
        moves,
        accuracy: moves ? t((p) => p.accuracySum) / moves : null,
        blundersPer100: per100(t((p) => p.blunders), moves),
        mistakesPer100: per100(t((p) => p.mistakes), moves),
        inaccuraciesPer100: per100(t((p) => p.inaccuracies), moves),
      }
    }),
  }
}
