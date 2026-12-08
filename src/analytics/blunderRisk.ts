import type { Game, TimeClass } from '../types/game'
import { engineErrorRatio } from './benchmarks'
import { blunderRows, FEATURES, placeOf, type Feature } from './blunderFeatures'
import { baseValue, probability, shap, type BlunderModel } from './blunderModel'
import { BALANCES, CLOCK_BANDS, grade, makeTest, MIN_GROUP_MOVES, pValue, sessions, type Test } from './behaviour'
import type { MoveFact } from './moves'
import type { AnalysedGame } from './weaknesses'

/**
 * Blunder risk: for each of the player's moves, the chance that a typical Lichess player at their
 * rating blunders in the same position, on the same clock, at the same point of a session (the
 * model in blunderModel.ts). Adding those chances up gives the blunders expected, and the player's
 * actual blunders against that, overall and by situation, show where they slip more or less than
 * expected. SHAP values show which factors make their moves riskier than typical: that's about
 * the situations they get into, not how they handle them.
 */

export interface RiskMove {
  game: Game
  fact: MoveFact
  x: number[]
  /** The chance a typical player at this rating blunders here, on the footing of the analysis
   *  the game had (our engine finds a little fewer than Lichess's deeper analysis). */
  expected: number
  blunder: boolean
}

export interface RiskGroup {
  label: string
  moves: number
  blunders: number
  expected: number
  /** Actual over expected blunders. */
  ratio: number | null
  /** Positive when the player blunders less than expected (better). */
  test: Test | null
}

export interface RiskSection {
  title: string
  groups: RiskGroup[]
}

/** A factor's push on the blunder risk (SHAP, log-odds), the player's average against typical. */
export interface RiskFactor {
  id: FactorId
  label: string
  mine: number
  typical: number
  /** mine − typical: positive means the player's moves are riskier on this count. */
  diff: number
}

export interface BlunderRisk {
  overall: RiskGroup
  sections: RiskSection[]
  /** Blunders in the calmest positions: the model gave them the lowest chance. */
  calm: RiskMove[]
  moves: RiskMove[]
}

/** The smallest gap worth calling "slight": blunders per 100 moves. */
const SMALL_BLUNDERS = 0.5
/** Too few expected blunders make a ratio meaningless. */
const MIN_EXPECTED = 3

export function riskGroup(label: string, moves: RiskMove[]): RiskGroup {
  const blunders = moves.filter((m) => m.blunder).length
  const expected = moves.reduce((s, m) => s + m.expected, 0)
  const variance = moves.reduce((s, m) => s + m.expected * (1 - m.expected), 0)
  const enough = moves.length >= MIN_GROUP_MOVES && expected >= MIN_EXPECTED && variance > 0
  return {
    label,
    moves: moves.length,
    blunders,
    expected,
    ratio: expected > 0 ? blunders / expected : null,
    test: enough
      ? makeTest(pValue((blunders - expected) / Math.sqrt(variance)), ((expected - blunders) / moves.length) * 100, SMALL_BLUNDERS)
      : null,
  }
}

/**
 * The player's moves with the model's chances. `toLichess` puts a rating on Lichess's scale (the
 * identity for Lichess games), since the model learnt from Lichess players.
 */
export function riskMoves(
  model: BlunderModel,
  analysed: AnalysedGame[],
  all: Game[],
  toLichess: (rating: number) => number,
): RiskMove[] {
  const place = new Map(sessions(all).map((s) => [s.game.id, placeOf(s)]))
  const out: RiskMove[] = []
  for (const a of analysed) {
    const { game } = a
    const rating = toLichess(game.playerRating)
    const ratio = game.evals ? 1 : engineErrorRatio(rating)
    const p = place.get(game.id) ?? { number: 1, previous: null, lossStreak: 0 }
    // Replaying positions is the slow part, so each game's rows are kept while its place holds.
    const key = `${p.number}:${p.previous}:${p.lossStreak}:${rating}`
    let cached = rowCache.get(a)
    if (cached?.key !== key) {
      cached = { key, rows: blunderRows(a, p, rating, toLichess(game.opponentRating)) }
      rowCache.set(a, cached)
    }
    for (const row of cached.rows) {
      out.push({ game, fact: row.fact, x: row.x, expected: probability(model, row.x) * ratio, blunder: row.blunder })
    }
  }
  return out
}

const rowCache = new WeakMap<AnalysedGame, { key: string; rows: ReturnType<typeof blunderRows> }>()

const SPENT: Record<TimeClass, [number, number]> = { blitz: [2, 10], rapid: [5, 30] }

export function blunderRisk(moves: RiskMove[], timeClass: TimeClass): BlunderRisk {
  const by = (label: string, keep: (m: RiskMove) => boolean) => riskGroup(label, moves.filter(keep))
  const [quick, slow] = SPENT[timeClass]
  const sections: RiskSection[] = [
    {
      title: 'By the clock',
      groups: CLOCK_BANDS.map((b) => by(b.label, (m) => m.fact.clockShare !== null && b.test(m.fact.clockShare))),
    },
    {
      title: 'By time spent on the move',
      groups: [
        by(`Under ${quick}\u00a0s`, (m) => m.fact.spent !== null && m.fact.spent < quick),
        by(`${quick}–${slow}\u00a0s`, (m) => m.fact.spent !== null && m.fact.spent >= quick && m.fact.spent < slow),
        by(`${slow}\u00a0s or more`, (m) => m.fact.spent !== null && m.fact.spent >= slow),
      ],
    },
    { title: 'By position', groups: BALANCES.map((b) => by(b.label, (m) => b.test(m.fact.before))) },
    {
      title: 'By phase',
      groups: [
        by('Opening', (m) => m.fact.phase === 'opening'),
        by('Middlegame', (m) => m.fact.phase === 'middlegame'),
        by('Endgame', (m) => m.fact.phase === 'endgame'),
      ],
    },
    {
      title: 'By session',
      groups: [
        by('1st game', (m) => m.x[FEATURES.indexOf('sessionGame')] === 1),
        by('2nd–3rd game', (m) => [2, 3].includes(m.x[FEATURES.indexOf('sessionGame')])),
        by('4th game on', (m) => m.x[FEATURES.indexOf('sessionGame')] >= 4),
        by('After a loss', (m) => m.x[FEATURES.indexOf('previousResult')] === -1),
      ],
    },
  ]
  const overall = riskGroup('All moves', moves)
  grade([overall.test, ...sections.flatMap((s) => s.groups.map((g) => g.test))].filter((t): t is Test => t !== null))
  const calm = moves
    .filter((m) => m.blunder)
    .sort((a, b) => a.expected - b.expected)
    .slice(0, 5)
  return { overall, sections, calm, moves }
}

/* ------------------------------------------------------------------------------------------------
 * Factors (SHAP)
 * ---------------------------------------------------------------------------------------------- */

export type FactorId = 'clock' | 'spent' | 'position' | 'sharpness' | 'stage' | 'session' | 'opponent'

/** The features behind each factor. Rating and time control aren't shown: they're the player's own. */
export const FACTORS: { id: FactorId; label: string; features: Feature[] }[] = [
  { id: 'clock', label: 'Time left on your clock', features: ['clockShare', 'clock'] },
  { id: 'spent', label: 'Time spent on the move', features: ['spent'] },
  { id: 'position', label: 'How good your position was', features: ['winBefore'] },
  { id: 'sharpness', label: 'Sharp positions: checks, threats, pieces to take', features: ['legalMoves', 'inCheck', 'ownEnPrise', 'oppEnPrise', 'opponentLoss'] },
  { id: 'stage', label: 'Stage of the game and material', features: ['phase', 'ply', 'ownMaterial', 'oppMaterial'] },
  { id: 'session', label: 'Your session: games in a row, the last result', features: ['sessionGame', 'previousResult', 'lossStreak'] },
  { id: 'opponent', label: "Your opponent's rating", features: ['ratingGap'] },
]

/** Typical players at a rating, from research/blunders/train.py. */
export interface RiskReference {
  features: string[]
  bands: Record<TimeClass, Record<string, { moves: number; blunderRate: number; predicted: number; shap: number[] }>>
}

/** Up to `n` moves spread evenly through the list: SHAP takes a while per move. */
export function spread<T>(xs: T[], n: number): T[] {
  if (xs.length <= n) return xs
  const step = xs.length / n
  return Array.from({ length: n }, (_, i) => xs[Math.floor(i * step)])
}

/** Sums of SHAP values per feature over some moves, for averaging later (they can come in chunks). */
export function shapSums(model: BlunderModel, moves: RiskMove[], into = new Float64Array(model.features.length)): Float64Array {
  for (const m of moves) {
    const phi = shap(model, m.x)
    for (let i = 0; i < phi.length; i++) into[i] += phi[i]
  }
  return into
}

/** The band for a Lichess-scale rating, falling back to the nearest band with data. */
export function referenceBand(ref: RiskReference, timeClass: TimeClass, rating: number) {
  const bands = Object.keys(ref.bands[timeClass]).map(Number)
  if (!bands.length) return null
  const want = Math.floor(rating / 100) * 100
  const nearest = bands.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a))
  return Math.abs(nearest - want) <= 100 ? ref.bands[timeClass][nearest] : null
}

/** The factors from averaged SHAP values, biggest gap to typical players first. */
export function riskFactors(mean: ArrayLike<number>, typical: number[]): RiskFactor[] {
  return FACTORS.map((f) => {
    const idx = f.features.map((x) => FEATURES.indexOf(x))
    const mine = idx.reduce((s, i) => s + mean[i], 0)
    const theirs = idx.reduce((s, i) => s + typical[i], 0)
    return { id: f.id, label: f.label, mine, typical: theirs, diff: mine - theirs }
  }).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
}

export { baseValue }
