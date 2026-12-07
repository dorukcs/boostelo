import type { Colour, TimeClass } from '../types/game'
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
  openings: Record<Colour, Record<string, [number, number, number]>>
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
    openings: { white: {}, black: {} },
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
    for (const c of ['white', 'black'] as const) addRec(results.openings[c], r.openings[c])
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
 * Lichess analysed, for the same players. Measured on five Lichess players with known ratings
 * (rapid about 1040, 1400, 1550 and 2000, blitz about 1360; roughly 100 games each): 0.85 to 1.01,
 * mean 0.91. The spread makes a placement rough, give or take about 200 points; the +200
 * comparison hardly depends on it, since stronger players' rate relative to the level's stays
 * at 0.92 to 0.93 across 1000 to 1800.
 */
export const ENGINE_ERROR_RATIO = 0.91

export function placeOnScale(
  analysed: AnalysedGame[],
  data: BenchmarkData,
  engineRatio = ENGINE_ERROR_RATIO,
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
  // On the database's footing.
  errors /= engineRatio
  // Expected opponent mistakes at each band's rates, from low ratings to high (they fall).
  const points: { rating: number; expected: number }[] = []
  for (const k of Object.keys(data.bands).map(Number).sort((a, b) => a - b)) {
    const e = data.bands[k].engine
    const r = e && rates(e.moves.all, e.errors.all)
    if (!r) continue
    points.push({ rating: k + data.bandWidth / 2, expected: sum(moves.map((m, i) => m * r[i])) })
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

/** Chess.com's names for families Lichess names differently. */
const LICHESS_FAMILY: Record<string, string> = {
  "Queen's Pawn Opening": "Queen's Pawn Game",
  "King's Pawn Opening": "King's Pawn Game",
  'Indian Game': 'Indian Defense',
  "Owen's Defense": 'Owen Defense',
  'Nimzowitsch-Larsen Attack': 'Nimzo-Larsen Attack',
  "King's Fianchetto Opening": 'Hungarian Opening',
}

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** The database's record [games, points, expected] for an opening family, by either site's name. */
export function openingRecord(
  results: ResultBand,
  colour: Colour,
  family: string,
): [number, number, number] | undefined {
  const byName = results.openings[colour]
  const name = LICHESS_FAMILY[family] ?? family
  if (byName[name]) return byName[name]
  const key = plain(name)
  for (const [k, v] of Object.entries(byName)) if (plain(k) === key) return v
  return undefined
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
