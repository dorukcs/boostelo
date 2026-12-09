/*
 * The numbers behind the "How to improve at rapid/blitz chess" reports: how each Lichess 100-point
 * band plays (public/benchmarks), shown on Chess.com's scale like the rest of the guides, and a
 * training plan for each rating range from the gaps to players 200 Lichess points higher (guides/data.ts).
 */
import type { BenchmarkData, Moments } from '../analytics/benchmarks'
import type { CategoryId } from '../analytics/weaknesses'
import type { TimeClass } from '../types/game'
import { bandGuide, ccOf, MIN_GUIDE_GAMES, type BlunderReference } from './data'
import { n0, n1 } from './text'

/** Bands whose Chess.com equivalent is below this can't be told apart (see guides/data.ts). */
const MIN_CC = 150

export interface ImproveRow {
  /** The Lichess band (its lowest rating) and about where it sits on Chess.com. */
  rating: number
  cc: number
  games: number
  /** Mistakes per 100 moves: every move, and by phase. */
  all: number
  opening: number
  middlegame: number
  endgame: number
  /** Mistakes a game in the opening, middlegame and endgame. */
  perGame: [number, number, number]
  /** Moves that leave a piece hanging, per 100 moves. */
  hanging: number
  /** Opponent mistakes not punished, per 100 chances. */
  missed: number
  /** Mistakes per 100 moves with under 10% of the clock left, and the share of moves played there. */
  timeTrouble: number
  timeTroubleMoves: number
  /** Share of games that reach under 10% of the clock, and how far those games score below the
   *  others against expectation (percentage points). */
  troubleGames: number
  troubleCost: number
  /** Points scored from games that reached 85%+ win chances, and from games that fell to 15% or less. */
  converting: number
  defending: number
  /** Share of the clock spent in the opening, middlegame and endgame. */
  timeShare: [number, number, number]
  /** Lichess blunders per 100 moves (the blunder model's reference). */
  blunders: number | null
}

const sum = (xs: number[] | undefined) => (xs ?? []).reduce((a, b) => a + b, 0)
const mean = (m: Moments) => (m[0] ? m[1] / m[0] : 0)

export function improveRows(data: BenchmarkData, ref: BlunderReference, tc: TimeClass): ImproveRow[] {
  const rows: ImproveRow[] = []
  for (const key of Object.keys(data.bands).sort((a, b) => +a - +b)) {
    const rating = +key
    const { engine: e, results: r } = data.bands[key]
    if (!e || e.games < MIN_GUIDE_GAMES) continue
    const cc = ccOf(rating, tc)
    if (cc < MIN_CC || rows.some((x) => x.cc === cc)) continue
    const rate = (id: string) => (sum(e.errors[id]) / Math.max(1, sum(e.moves[id]))) * 100
    const ps = e.phaseShare
    const b = ref.bands[tc]?.[key]
    rows.push({
      rating,
      cc,
      games: e.games,
      all: rate('all'),
      opening: rate('opening'),
      middlegame: rate('middlegame'),
      endgame: rate('endgame'),
      perGame: (['opening', 'middlegame', 'endgame'] as const).map((id) => sum(e.errors[id]) / e.games) as [number, number, number],
      hanging: rate('hanging'),
      missed: rate('missed'),
      timeTrouble: rate('timeTrouble'),
      timeTroubleMoves: (sum(e.moves.timeTrouble) / Math.max(1, sum(e.moves.all))) * 100,
      troubleGames: (r.lowTime[1] / Math.max(1, r.lowTime[0])) * 100,
      troubleCost: mean(r.withTrouble) - mean(r.withoutTrouble),
      converting: (e.converting[1] / Math.max(1, e.converting[0])) * 100,
      defending: (e.defending[1] / Math.max(1, e.defending[0])) * 100,
      timeShare: [ps[1] / ps[0], ps[2] / ps[0], ps[3] / ps[0]].map((x) => x * 100) as [number, number, number],
      blunders: b && b.moves >= 5000 ? b.blunderRate * 100 : null,
    })
  }
  return rows
}

/** Rating ranges for the training plans, on Chess.com's scale. */
export const RANGES: { label: string; low: number; high: number }[] = [
  { label: 'Under 800', low: 0, high: 799 },
  { label: '800 to 1200', low: 800, high: 1199 },
  { label: '1200 to 1600', low: 1200, high: 1599 },
  { label: '1600 and up', low: 1600, high: 9999 },
]

export interface PlanItem {
  id: CategoryId
  /** Extra mistakes a game against players 200 Lichess points higher, averaged over the range's bands. */
  perGame: number
}

export interface Plan {
  label: string
  bands: number
  games: number
  /** The range's biggest gaps to players 200 Lichess points higher, biggest first. */
  items: PlanItem[]
  /** The Chess.com ratings of the players compared with: about where 200 Lichess points higher lands. */
  targetLow: number
  targetHigh: number
  /** Averages over the range, for the plan's clock line. */
  troubleGames: number
  troubleCost: number
  openingTime: number
}

const PLAN_SKILLS: CategoryId[] = ['opening', 'middlegame', 'endgame', 'hanging', 'missed', 'timeTrouble', 'rushed']

export function plans(data: BenchmarkData, ref: BlunderReference, tc: TimeClass, rows: ImproveRow[]): Plan[] {
  const out: Plan[] = []
  for (const range of RANGES) {
    const inRange = rows.filter((r) => r.cc >= range.low && r.cc <= range.high)
    const guides = inRange.map((r) => bandGuide(data, ref, tc, r.rating)).filter((g) => g !== null)
    if (!guides.length) continue
    const totals = new Map<CategoryId, number>()
    for (const g of guides) {
      for (const gap of [...g.phases, ...g.kinds]) {
        if (gap.id === 'all' || !PLAN_SKILLS.includes(gap.id)) continue
        totals.set(gap.id, (totals.get(gap.id) ?? 0) + gap.perGame / guides.length)
      }
    }
    const avg = (f: (r: ImproveRow) => number) => inRange.reduce((a, r) => a + f(r), 0) / inRange.length
    out.push({
      label: range.label,
      bands: guides.length,
      games: inRange.reduce((a, r) => a + r.games, 0),
      targetLow: Math.min(...guides.map((g) => g.ccTarget)),
      targetHigh: Math.max(...guides.map((g) => g.ccTarget)),
      items: [...totals].map(([id, perGame]) => ({ id, perGame })).filter((x) => x.perGame > 0.01).sort((a, b) => b.perGame - a.perGame).slice(0, 3),
      troubleGames: avg((r) => r.troubleGames),
      troubleCost: avg((r) => r.troubleCost),
      openingTime: avg((r) => r.timeShare[0]),
    })
  }
  return out
}

/** The row nearest a Chess.com rating. */
export const near = (rows: ImproveRow[], cc: number) => rows.reduce((a, b) => (Math.abs(b.cc - cc) < Math.abs(a.cc - cc) ? b : a))

/** Score against expectation for each group of a results field, pooled over every band. */
export function pooled(data: BenchmarkData, field: 'session' | 'after'): { label: string; mean: number; se: number; n: number }[] {
  const acc = new Map<string, Moments>()
  for (const b of Object.values(data.bands)) {
    for (const [label, m] of Object.entries(b.results[field])) {
      const a = acc.get(label) ?? [0, 0, 0]
      acc.set(label, [a[0] + m[0], a[1] + m[1], a[2] + m[2]])
    }
  }
  return [...acc].map(([label, [n, s1, s2]]) => {
    const mu = s1 / n
    return { label, mean: mu, se: Math.sqrt(Math.max(0, s2 / n - mu * mu) / n), n }
  })
}

/** Where each page's "strong players" comparison sits, on Chess.com's scale. */
export const LOW = 400
export const HIGH: Record<TimeClass, number> = { rapid: 1800, blitz: 2100 }

export function improveDescription(tc: TimeClass, rows: ImproveRow[], games: number): string {
  const lo = near(rows, LOW)
  const hi = near(rows, HIGH[tc])
  return tc === 'rapid'
    ? `What changes between about ${lo.cc} and ${hi.cc} (approximate Chess.com ratings) in at least ${n0(games)} rapid chess games: opening mistakes fall ${n1(lo.opening / hi.opening)}×, strong players use more of their clock, and a training plan for every rating.`
    : `What changes between about ${lo.cc} and ${hi.cc} (approximate Chess.com ratings) in at least ${n0(games)} blitz chess games: about one game in five reaches time trouble, and those games score about ${n0(-near(rows, 1200).troubleCost)} percentage points worse than games without it. A training plan for every rating.`
}
