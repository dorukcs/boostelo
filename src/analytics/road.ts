import { points } from './overview'
import {
  band,
  BANDS,
  ERROR_LOSS,
  LOSING,
  RULES,
  targetErrors,
  WINNING,
  type AnalysedGame,
  type CategoryId,
  type SkillTarget,
} from './weaknesses'

/**
 * The road to a target rating: how many rating points each skill is worth on the way there.
 *
 * The exchange rate between mistakes and rating comes from the Lichess database itself. In the
 * player's own positions (the same moves, at the same win% bands), players at the player's level
 * would make E_level mistakes a game and players at the target E_target. Those `gap` rating points
 * are worth E_level − E_target mistakes a game, so one mistake a game is worth
 * gap / (E_level − E_target) rating points at this level.
 *
 * A skill's share of the road is then the player's mistakes in it beyond the target players' (in
 * the same positions), times that rate. The three phases split every move, so they add up to the
 * total; hanging pieces, missed chances and the clock cut across the phases, so they overlap.
 * Anchoring: the player's rating comes from far more games than the ones analysed, so it says a lot
 * about how many mistakes they make overall. Each count is pulled towards what players at their
 * level make in the same positions, by the weight a precision-weighted average gives it: players'
 * mistake rates sit about ±11% around their rating's (`PLAYER_SPREAD`, measured on 20 Lichess
 * players) and a count of k mistakes is uncertain by about √k. With 20 games the estimate leans
 * halfway towards the level; with 250 it is nearly all the player's own. Every part uses the same
 * weight as the whole game, so the phases still add up to the total and the order of the parts
 * doesn't change.
 *
 * Converting and defending are results, not mistakes, and go through the rating formula: a score
 * difference of 0.01 a game is about 7 rating points near an even score. They overlap the mistakes
 * that cause them, so they're shown apart and never added to the total.
 */

export type RoadId = CategoryId | 'all'

export interface RoadPart {
  id: RoadId
  /** Rating points this part is worth on the way to the target; negative means already ahead. */
  points: number
  /** 90% range from the uncertainty in the player's own count. */
  low: number
  high: number
  /** Per game: the player's mistakes (or points) and the target players' in the same positions. */
  mine: number
  theirs: number
}

export interface Road {
  games: number
  /** Rating points to the target, on the player's own site. */
  gap: number
  /** Rating points one mistake a game is worth at this level. */
  perMistake: number
  /** How much the player's own mistakes count against their rating's typical rate (0 to 1). */
  weight: number
  /** Mistakes a game: the player's, and players' at their level and at the target, in the same positions. */
  mistakes: { mine: number; level: number; target: number }
  /** Every move. */
  total: RoadPart
  /** Opening, middlegame, endgame: they add up to the total. */
  phases: RoadPart[]
  /** Kinds of mistake across the phases: these overlap. */
  kinds: RoadPart[]
  /** Converting and defending, in rating points from results. */
  decisive: RoadPart[]
}

const Z = 1.645
/** Rating points per point of score a game, near an even score (the Elo curve's slope at 50%). */
export const RATING_PER_SCORE = 400 / Math.LN10 / 0.25
/** How far players' mistake rates sit around their rating's typical rate: ±0.11 as a share, from 20
 * Lichess players (the spread around `engineErrorRatio`; it includes their own sampling noise, so the
 * true spread is a little smaller and this pull a little weaker than it could be). */
export const PLAYER_SPREAD = 0.11
/** Below this many mistakes a game between the two levels, the exchange rate is too unsteady. */
const MIN_STEP = 0.05

interface Count {
  observed: number
  mine: { ours: number[]; lichess: number[] }
}

function count(analysed: AnalysedGame[], id: RoadId): Count {
  const rule = id === 'all' ? null : RULES.find((r) => r.id === id)!
  const zeros = () => Array<number>(BANDS.length + 1).fill(0)
  const mine = { ours: zeros(), lichess: zeros() }
  let observed = 0
  for (const { game, facts } of analysed) {
    for (const f of facts) {
      if (rule?.situation && !rule.situation(f, game)) continue
      mine[game.evals ? 'lichess' : 'ours'][band(f.before)]++
      if (f.loss >= ERROR_LOSS && (!rule?.error || rule.error(f))) observed++
    }
  }
  return { observed, mine }
}

/** The weight on the player's own mistake count against their level's, for `observed` mistakes where
 * players at their level would make `level`. */
export function ownWeight(observed: number, level: number): number {
  const between = (PLAYER_SPREAD * level) ** 2
  return between / (between + Math.max(observed, 1))
}

function movePart(id: RoadId, c: Count, level: SkillTarget, target: SkillTarget, n: number, perMistake: number, w: number): RoadPart | null {
  const theirs = targetErrors(target, id, c.mine)
  if (theirs === null) return null
  const atLevel = targetErrors(level, id, c.mine) ?? c.observed
  const anchored = atLevel + w * (c.observed - atLevel)
  const spread = Z * Math.sqrt(w * Math.max(c.observed, 1))
  const value = (k: number) => ((k - (c.observed - anchored) - theirs) / n) * perMistake
  return {
    id,
    points: value(c.observed),
    low: value(c.observed - spread),
    high: value(c.observed + spread),
    mine: c.observed / n,
    theirs: theirs / n,
  }
}

function decisivePart(id: 'converting' | 'defending', analysed: AnalysedGame[], target: SkillTarget): RoadPart | null {
  const theirs = target.outcome(id)
  if (!theirs) return null
  const reached = (before: number) => (id === 'converting' ? before >= WINNING : before <= LOSING)
  let games = 0
  let scored = 0
  for (const { game, facts } of analysed) {
    if (facts.some((f) => reached(f.before))) {
      games++
      scored += points(game.outcome)
    }
  }
  if (games < 5) return null
  const n = analysed.length
  const share = scored / games
  const se = Math.sqrt(Math.max(share * (1 - share), 0.01) / games)
  // Points a game the player would gain scoring like the target players from these positions.
  const value = (s: number) => ((theirs.share - s) * games * RATING_PER_SCORE) / n
  return {
    id,
    points: value(share),
    low: value(share + Z * se),
    high: value(share - Z * se),
    mine: scored / n,
    theirs: (theirs.share * games) / n,
  }
}

/**
 * The road from the player's level to `gap` points higher. `level` and `target` are the database's
 * players at the two ratings (useBenchmark's pools). Null when the two levels are too close in the
 * data to price a mistake, or the data is missing.
 */
export function road(analysed: AnalysedGame[], level: SkillTarget, target: SkillTarget, gap: number): Road | null {
  const n = analysed.length
  if (!n || gap <= 0) return null
  // Every move falls in one phase, so the phases' sums are the whole game: the database's rates for
  // "all moves" aren't quite the sum of its per-phase rates, so the phases are used throughout.
  const phaseIds = ['opening', 'middlegame', 'endgame'] as const
  const counts = phaseIds.map((id) => count(analysed, id))
  let atLevel = 0
  let atTarget = 0
  for (const [i, id] of phaseIds.entries()) {
    const l = targetErrors(level, id, counts[i].mine)
    const t = targetErrors(target, id, counts[i].mine)
    if (l === null || t === null) return null
    atLevel += l
    atTarget += t
  }
  const step = (atLevel - atTarget) / n
  if (step < MIN_STEP) return null
  const perMistake = gap / step
  const observed = counts.reduce((a, c) => a + c.observed, 0)
  const w = ownWeight(observed, atLevel)

  const keep = (xs: (RoadPart | null)[]) => xs.filter((x): x is RoadPart => x !== null)
  const phases = keep(phaseIds.map((id, i) => movePart(id, counts[i], level, target, n, perMistake, w)))
  if (phases.length < phaseIds.length) return null
  const points = phases.reduce((a, p) => a + p.points, 0)
  const spread = ((Z * Math.sqrt(w * Math.max(observed, 1))) / n) * perMistake
  const total: RoadPart = {
    id: 'all',
    points,
    low: points - spread,
    high: points + spread,
    mine: observed / n,
    theirs: atTarget / n,
  }
  return {
    games: n,
    gap,
    perMistake,
    weight: w,
    mistakes: { mine: observed / n, level: atLevel / n, target: atTarget / n },
    total,
    phases,
    kinds: keep((['hanging', 'missed', 'timeTrouble', 'rushed'] as const).map((id) => movePart(id, count(analysed, id), level, target, n, perMistake, w))),
    decisive: keep([decisivePart('converting', analysed, target), decisivePart('defending', analysed, target)]),
  }
}

/* ------------------------------------------------------------------------------------------------
 * Progress: mistakes over time against both levels
 * ---------------------------------------------------------------------------------------------- */

export interface ProgressBlock {
  /** First and last game's end time. */
  from: number
  to: number
  games: number
  /** Mistakes per 100 moves: the player's, and players' at their level and at the target, in the same positions. */
  mine: number
  level: number
  target: number
}

/**
 * The analysed games, oldest first, in blocks of `size` (the newest block takes any remainder of
 * at least half a block; a smaller remainder joins the block before). Each block's benchmarks are
 * matched on that block's own positions, so a run of easier games doesn't look like progress.
 */
export function progress(analysed: AnalysedGame[], level: SkillTarget, target: SkillTarget, size = 20): ProgressBlock[] {
  const sorted = [...analysed].sort((a, b) => a.game.endedAt - b.game.endedAt)
  const chunks: AnalysedGame[][] = []
  for (let i = 0; i < sorted.length; i += size) chunks.push(sorted.slice(i, i + size))
  if (chunks.length > 1 && chunks.at(-1)!.length < size / 2) chunks.splice(-2, 2, [...chunks.at(-2)!, ...chunks.at(-1)!])
  const out: ProgressBlock[] = []
  for (const chunk of chunks) {
    const moves = chunk.reduce((a, g) => a + g.facts.length, 0)
    let observed = 0
    let atLevel: number | null = 0
    let atTarget: number | null = 0
    for (const id of ['opening', 'middlegame', 'endgame'] as const) {
      const c = count(chunk, id)
      observed += c.observed
      const l = targetErrors(level, id, c.mine)
      const t = targetErrors(target, id, c.mine)
      atLevel = l === null || atLevel === null ? null : atLevel + l
      atTarget = t === null || atTarget === null ? null : atTarget + t
    }
    if (!moves || atLevel === null || atTarget === null) continue
    out.push({
      from: chunk[0].game.endedAt,
      to: chunk.at(-1)!.game.endedAt,
      games: chunk.length,
      mine: (observed / moves) * 100,
      level: (atLevel / moves) * 100,
      target: (atTarget / moves) * 100,
    })
  }
  return out
}

/** The target for a step: rating + step to the nearest 50, so 1387 + 200 aims at 1600 (a gap of
 * 213) and 1412 + 200 at 1600 too (188). Rounding moves it at most 25 points. */
export function roundTarget(rating: number, step: number): number {
  return Math.round((rating + step) / 50) * 50
}

/**
 * The kind of mistake worth more than the whole total, if any, and what the rest of the player's
 * moves are worth against the target (negative: already ahead there). Kinds overlap the phases, so
 * one can outweigh the total when the player is ahead of the target on their other moves; the page
 * says so rather than leave the bigger number unexplained. Needs a gap of 10 points to count.
 */
export function outweighsTotal(r: Road): { part: RoadPart; rest: number } | null {
  const part = [...r.kinds].sort((a, b) => b.points - a.points)[0]
  if (!part || part.points <= 0 || part.points - Math.max(r.total.points, 0) < 10) return null
  return { part, rest: r.total.points - part.points }
}

/** Rounds to multiples of 5 keeping the sum: each down to 5, then the spare fives to the largest remainders. */
export function roundTo5(xs: number[]): number[] {
  const total = Math.round(xs.reduce((a, b) => a + b, 0) / 5) * 5
  const down = xs.map((x) => Math.floor(x / 5) * 5)
  let spare = Math.round((total - down.reduce((a, b) => a + b, 0)) / 5)
  const order = xs.map((x, i) => ({ i, rem: x - down[i] })).sort((a, b) => b.rem - a.rem)
  for (const { i } of order) {
    if (spare <= 0) break
    down[i] += 5
    spare--
  }
  return down
}
