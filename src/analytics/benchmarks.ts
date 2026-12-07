import type { TimeClass } from '../types/game'
import { band as winBand, BANDS, type AnalysedGame } from './weaknesses'
import { ERROR_LOSS } from './weaknesses'

/**
 * Rating-band benchmarks: how Lichess players at each rating play, from the Lichess open database
 * (built by scripts/build-benchmarks.ts into public/benchmarks/). Used to compare a player with
 * players rated about TARGET_GAP above their level, as well as with their own opponents.
 *
 * Comparisons scale what the player's own opponents did by how much better the stronger band does
 * than the player's band: skills multiply the opponents' mistake rate by rate(target) / rate(level),
 * so differences between our engine and Lichess's analysis cancel out.
 */

export const TARGET_GAP = 200

/** [n, sum, sum of squares]. */
export type Moments = [number, number, number]

export interface EngineBand {
  games: number
  moves: Record<string, number[]>
  errors: Record<string, number[]>
  converting: [number, number]
  defending: [number, number]
  clockMoves: Record<string, number[]>
  clockErrors: Record<string, number[]>
  balanceMoves: Record<string, number[]>
  balanceErrors: Record<string, number[]>
  phaseShare: [number, number, number, number]
}

export interface ResultBand {
  games: number
  ratingGap: Record<string, Moments>
  session: Record<string, Moments>
  after: Record<string, Moments>
  paceAfterLoss: Moments
  paceOtherwise: Moments
  lowTime: [number, number]
  withTrouble: Moments
  withoutTrouble: Moments
}

export interface BenchmarkData {
  source: string
  bandWidth: number
  winBands: number[]
  bands: Record<string, { results: ResultBand; engine: EngineBand | null }>
}

/** The bands within ±1 of the rating's band, added together, for steadier numbers. */
export interface Pooled {
  /** The rating the pool is centred on. */
  rating: number
  results: ResultBand
  engine: EngineBand | null
}

const addArr = (a: number[] | undefined, b: number[]) => (a ? a.map((x, i) => x + (b[i] ?? 0)) : [...b])
function addRec(into: Record<string, number[]>, from: Record<string, number[]>) {
  for (const [k, v] of Object.entries(from)) into[k] = addArr(into[k], v)
}

export function pool(data: BenchmarkData, rating: number): Pooled | null {
  const w = data.bandWidth
  const centre = Math.floor(rating / w) * w
  const keys = [centre - w, centre, centre + w].filter((k) => data.bands[k])
  if (!data.bands[centre]) return null
  const results: ResultBand = {
    games: 0,
    ratingGap: {},
    session: {},
    after: {},
    paceAfterLoss: [0, 0, 0],
    paceOtherwise: [0, 0, 0],
    lowTime: [0, 0],
    withTrouble: [0, 0, 0],
    withoutTrouble: [0, 0, 0],
  }
  let engine: EngineBand | null = null
  for (const k of keys) {
    const { results: r, engine: e } = data.bands[k]
    results.games += r.games
    for (const f of ['ratingGap', 'session', 'after'] as const) addRec(results[f], r[f])
    for (const f of ['paceAfterLoss', 'paceOtherwise', 'withTrouble', 'withoutTrouble'] as const) {
      results[f] = addArr(results[f], r[f]) as Moments
    }
    results.lowTime = addArr(results.lowTime, r.lowTime) as [number, number]
    if (e) {
      engine ??= {
        games: 0,
        moves: {},
        errors: {},
        converting: [0, 0],
        defending: [0, 0],
        clockMoves: {},
        clockErrors: {},
        balanceMoves: {},
        balanceErrors: {},
        phaseShare: [0, 0, 0, 0],
      }
      engine.games += e.games
      for (const f of ['moves', 'errors', 'clockMoves', 'clockErrors', 'balanceMoves', 'balanceErrors'] as const) {
        addRec(engine[f], e[f])
      }
      engine.converting = addArr(engine.converting, e.converting) as [number, number]
      engine.defending = addArr(engine.defending, e.defending) as [number, number]
      engine.phaseShare = addArr(engine.phaseShare, e.phaseShare) as EngineBand['phaseShare']
    }
  }
  return { rating: centre + w / 2, results, engine }
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

/** Mistakes per move in each win% band, for one key of an engine band's tables. */
export function rates(moves: number[] | undefined, errors: number[] | undefined): number[] | null {
  if (!moves || sum(moves) < 200) return null
  const pooled = sum(errors ?? []) / sum(moves)
  // Thin win% bands borrow the key's overall rate.
  return moves.map((m, i) => (m >= 30 ? (errors?.[i] ?? 0) / m : pooled))
}

/**
 * How many times the target band's mistake rate is the level band's, weighting the win% bands as
 * `weights` (the player's own moves) are spread. Null when either band has too little data.
 */
export function rateFactor(
  level: { moves: Record<string, number[]>; errors: Record<string, number[]> },
  target: { moves: Record<string, number[]>; errors: Record<string, number[]> },
  key: string,
  weights: number[],
): number | null {
  const rl = rates(level.moves[key], level.errors[key])
  const rt = rates(target.moves[key], target.errors[key])
  if (!rl || !rt) return null
  let l = 0
  let t = 0
  weights.forEach((w, i) => {
    l += w * rl[i]
    t += w * rt[i]
  })
  return l > 0 ? t / l : null
}

/**
 * The Lichess rating whose players make mistakes as often as the player's opponents did, matched
 * on win% band: where a Chess.com player sits on Lichess's scale. Null without enough data.
 */
/**
 * How often our engine (Quick depth) calls a move a mistake, relative to the database's games that
 * Lichess analysed, for players at a rating. Measured on 20 Lichess players (11 rapid, 9 blitz,
 * about 900 to 2000, roughly 100 games each, both sides of every game at its pre-game rating):
 * mean 0.92 ± 0.02, falling about 0.016 per 100 points (about 1.0 near 1000, 0.84 near 2000), as a
 * quick search misses more of stronger players' subtler mistakes. Rapid and blitz didn't differ
 * clearly. Players vary around the line by about ±0.11, so a Chess.com placement is rough. Held
 * at the ends of the measured range.
 */
export function engineErrorRatio(rating: number): number {
  const r = Math.min(2050, Math.max(900, rating))
  return RECHECK_SHIFT * (0.921 - 0.000163 * (r - 1516))
}

/**
 * The deeper re-check of close calls (engine/stockfish.ts), added after that measurement, finds
 * 2.4% more mistakes (477 against 466 on 59 games; Lichess 498).
 */
const RECHECK_SHIFT = 1.024

export function placeOnScale(
  analysed: AnalysedGame[],
  data: BenchmarkData,
  engineRatio: (rating: number) => number = engineErrorRatio,
): number | null {
  const moves = Array<number>(BANDS.length + 1).fill(0)
  let errors = 0
  for (const a of analysed) {
    for (const f of a.opponent) {
      moves[winBand(f.before)]++
      if (f.loss >= ERROR_LOSS) errors++
    }
  }
  if (sum(moves) < 500) return null
  // Expected opponent mistakes at each band's rates, from low ratings to high (they fall).
  const points: { rating: number; expected: number }[] = []
  for (const k of Object.keys(data.bands).map(Number).sort((a, b) => a - b)) {
    const e = data.bands[k].engine
    const r = e && rates(e.moves.all, e.errors.all)
    if (!r) continue
    const rating = k + data.bandWidth / 2
    // On our engine's footing: what it would find in players at this rating.
    points.push({ rating, expected: engineRatio(rating) * sum(moves.map((m, i) => m * r[i])) })
  }
  if (points.length < 2) return null
  if (errors >= points[0].expected) return points[0].rating
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    if (errors <= a.expected && errors >= b.expected) {
      const t = a.expected === b.expected ? 0 : (a.expected - errors) / (a.expected - b.expected)
      return Math.round(a.rating + t * (b.rating - a.rating))
    }
  }
  return points[points.length - 1].rating
}

/** Mean and its standard error from moments; null when too few. */
export function meanOf(m: Moments | undefined, min = 30): { mean: number; se: number; n: number } | null {
  if (!m || m[0] < min) return null
  const [n, s, ss] = m
  const mean = s / n
  const variance = Math.max(0, ss / n - mean * mean) * (n / Math.max(1, n - 1))
  return { mean, se: Math.sqrt(variance / n), n }
}

const cache = new Map<TimeClass, Promise<BenchmarkData | null>>()

/** The benchmark file for a game type, fetched once per visit. */
export function loadBenchmarks(timeClass: TimeClass): Promise<BenchmarkData | null> {
  let p = cache.get(timeClass)
  if (!p) {
    p = fetch(`/benchmarks/${timeClass}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<BenchmarkData>) : null))
      .catch(() => null)
    cache.set(timeClass, p)
  }
  return p
}
