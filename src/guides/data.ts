/*
 * The numbers behind the rating guides (/guides): what Lichess players at each 100-point band do,
 * and what players rated 200 higher do in the same kinds of positions. Built at build time from
 * the same database files the site compares players with (public/benchmarks, public/blunders).
 */
import { rates, type BenchmarkData, type EngineBand, type Moments } from '../analytics/benchmarks'
import { lichessToChesscom } from '../analytics/ratingScale'
import type { CategoryId } from '../analytics/weaknesses'
import type { TimeClass } from '../types/game'

export const GUIDE_GAP = 200
/** A band needs this many analysed games, at its level and 200 higher, to get a page. */
export const MIN_GUIDE_GAMES = 2000

export interface BlunderReference {
  bands: Record<TimeClass, Record<string, { moves: number; blunderRate: number }>>
}

export interface SkillGap {
  id: CategoryId | 'all'
  /** Mistakes per 100 moves at the band, and 200 higher in the band's own positions. */
  level: number
  target: number
  /** The band's moves of this kind per game, to turn rates into mistakes a game. */
  movesPerGame: number
  /** Extra mistakes a game against the stronger players. */
  perGame: number
}

export interface Outcome {
  level: number
  target: number
  games: number
}

export interface Tilt {
  label: string
  /** Score minus expected, in percentage points, with its standard error. */
  mean: number
  se: number
  n: number
}

export interface BandGuide {
  timeClass: TimeClass
  rating: number
  target: number
  games: number
  targetGames: number
  movesPerGame: number
  all: SkillGap
  phases: SkillGap[]
  kinds: SkillGap[]
  converting: Outcome | null
  defending: Outcome | null
  /** Lichess blunder judgements per 100 moves, at the band and 200 higher. */
  blunders: { level: number; target: number } | null
  /** Mistakes per 100 moves by clock left, at the band. */
  clock: { label: string; rate: number; moves: number }[]
  tilt: Tilt[]
  /** About where the band, and the band 200 higher, sit on Chess.com's scale: the ratings the
   *  guides show (the data's own Lichess ratings only as a second line). */
  cc: number
  ccTarget: number
}

const sum = (xs: number[] | undefined) => (xs ?? []).reduce((a, b) => a + b, 0)

/** The band's mistake rate, and the stronger band's in the band's own mix of positions. */
function gap(level: EngineBand, target: EngineBand, id: SkillGap['id']): SkillGap | null {
  const lm = level.moves[id]
  const le = level.errors[id]
  const rt = rates(target.moves[id], target.errors[id])
  if (!lm || sum(lm) < 2000 || !rt) return null
  const total = sum(lm)
  const l = (sum(le) / total) * 100
  const t = (lm.reduce((a, w, i) => a + w * rt[i], 0) / total) * 100
  const movesPerGame = total / level.games
  return { id, level: l, target: t, movesPerGame, perGame: ((l - t) / 100) * movesPerGame }
}

function outcome(level: [number, number], target: [number, number]): Outcome | null {
  if (level[0] < 300 || target[0] < 300) return null
  return { level: level[1] / level[0], target: target[1] / target[0], games: level[0] }
}

function mean(m: Moments | undefined): { mean: number; se: number; n: number } | null {
  if (!m || m[0] < 300) return null
  const [n, s, ss] = m
  const mu = s / n
  return { mean: mu, se: Math.sqrt(Math.max(0, ss / n - mu * mu) / n), n }
}

/** A Lichess band (its lowest rating) on Chess.com's scale, from its middle, to the nearest 50. */
export const ccOf = (band: number, timeClass: TimeClass) => Math.round(lichessToChesscom(band + 50, timeClass) / 50) * 50

export const PHASES: CategoryId[] = ['opening', 'middlegame', 'endgame']
export const KINDS: CategoryId[] = ['hanging', 'missed', 'timeTrouble', 'rushed']

export function bandGuide(data: BenchmarkData, ref: BlunderReference, timeClass: TimeClass, rating: number): BandGuide | null {
  const lb = data.bands[rating]
  const tb = data.bands[rating + GUIDE_GAP]
  const level = lb?.engine
  const target = tb?.engine
  if (!level || !target || level.games < MIN_GUIDE_GAMES || target.games < MIN_GUIDE_GAMES) return null
  const all = gap(level, target, 'all')
  if (!all) return null
  const pick = (ids: CategoryId[]) => ids.map((id) => gap(level, target, id)).filter((g): g is SkillGap => g !== null)
  const br = ref.bands[timeClass]?.[rating]
  const bt = ref.bands[timeClass]?.[rating + GUIDE_GAP]
  const clock = Object.keys(level.clockMoves).map((label) => {
    const moves = sum(level.clockMoves[label])
    return { label, rate: (sum(level.clockErrors[label]) / Math.max(1, moves)) * 100, moves }
  })
  const r = lb.results
  const tilt: Tilt[] = []
  const add = (label: string, m: Moments | undefined) => {
    const x = mean(m)
    if (x) tilt.push({ label, ...x })
  }
  add('After two or more losses in a row', r.after['After 2+ losses in a row'])
  add('After a win', r.after['After a win'])
  add('In the 6th game of a session or later', r.session['6th game on'])
  add('Against opponents rated 200+ higher', r.ratingGap['200+ higher'])
  return {
    timeClass,
    rating,
    target: rating + GUIDE_GAP,
    games: level.games,
    targetGames: target.games,
    movesPerGame: all.movesPerGame,
    all,
    phases: pick(PHASES),
    kinds: pick(KINDS),
    converting: outcome(level.converting, target.converting),
    defending: outcome(level.defending, target.defending),
    blunders: br && bt && br.moves >= 5000 && bt.moves >= 5000 ? { level: br.blunderRate * 100, target: bt.blunderRate * 100 } : null,
    clock,
    tilt,
    cc: ccOf(rating, timeClass),
    ccTarget: ccOf(rating + GUIDE_GAP, timeClass),
  }
}

/** The conversion stops at Chess.com 100, so bands at or below it can't be told apart. */
const MIN_CC = 150

/** Every band with a page, lowest first. */
export function guideBands(data: BenchmarkData, ref: BlunderReference, timeClass: TimeClass): BandGuide[] {
  return Object.keys(data.bands)
    .map(Number)
    .sort((a, b) => a - b)
    .map((r) => bandGuide(data, ref, timeClass, r))
    .filter((g): g is BandGuide => g !== null && g.cc >= MIN_CC)
}

/** Blunders per 100 moves for every band of a game type with enough moves, for the curve, by
 *  Chess.com rating (`rating`). */
export function blunderCurve(ref: BlunderReference, timeClass: TimeClass): { rating: number; rate: number }[] {
  return Object.entries(ref.bands[timeClass] ?? {})
    .filter(([r, b]) => b.moves >= 5000 && ccOf(Number(r), timeClass) >= MIN_CC)
    .map(([r, b]) => ({ rating: ccOf(Number(r), timeClass), rate: b.blunderRate * 100 }))
    .sort((a, b) => a.rating - b.rating)
}
