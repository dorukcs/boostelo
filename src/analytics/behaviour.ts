import type { Game } from '../types/game'
import { meanEstimate, type Estimate } from './accuracy'
import type { MoveFact } from './moves'
import { expectedScore, points } from './overview'
import type { Phase } from './positions'
import { band, BANDS, ERROR_LOSS, type AnalysedGame } from './weaknesses'
import { meanOf, rateFactor, type Moments, type Pooled } from './benchmarks'

/**
 * Behaviour: how results and mistakes change with the circumstances of a game (the rating gap,
 * the place in a session, the previous result, the clock, the balance of the position).
 *
 * Results are measured as score minus the score expected from the rating gap, in percentage
 * points, so matchmaking and rating changes don't fake a pattern. Mistakes are compared with the
 * opponents in the same games, as on the Skills page. Every comparison gets a p-value, and the
 * page grades each difference:
 * - clear: passes after adjusting for every comparison on the page (Benjamini–Hochberg, a 20%
 *   false discovery rate), since slicing games many ways finds some differences by chance;
 * - likely: p < 0.1 on its own, but not after the adjustment;
 * - slight: p < 0.32 (|z| ≥ 1, as on the other pages) and big enough to matter (each test sets its own minimum), an early sign.
 * Anything else is "no clear difference". These are associations, not causes.
 */

/** A group needs this many games (or moves, for mistakes) before it gets a number. */
export const MIN_GROUP_GAMES = 10
export const MIN_GROUP_MOVES = 40
/** Games starting within this long of the previous one's end are in the same session. */
export const SESSION_GAP = 30 * 60 * 1000
/** Below this share of the starting time counts as time trouble. */
export const LOW_TIME = 0.1
/** Time use by phase replays every game, so it reads only the newest this many. */
export const PHASE_GAMES = 300

/* ------------------------------------------------------------------------------------------------
 * Statistics
 * ---------------------------------------------------------------------------------------------- */

/** Standard normal cumulative distribution (Abramowitz–Stegun 7.1.26, error below 1e-7). */
export function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2
  const t = 1 / (1 + 0.3275911 * x)
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))))
  const erf = 1 - poly * Math.exp(-x * x)
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2
}

/** Two-sided p-value of a z statistic. */
export const pValue = (z: number) => 2 * (1 - normalCdf(Math.abs(z)))

/** Grading thresholds (see the module comment). */
export const FDR = 0.2
export const LIKELY_P = 0.1
export const SLIGHT_P = 0.32

/** Benjamini–Hochberg adjusted p-values (q-values), in the input's order. */
export function benjaminiHochberg(ps: number[]): number[] {
  const m = ps.length
  const order = ps.map((p, i) => ({ p, i })).sort((a, b) => b.p - a.p)
  const out = Array<number>(m)
  let running = 1
  order.forEach(({ p, i }, k) => {
    // k counts from the largest p; its rank from the smallest is m - k.
    running = Math.min(running, (p * m) / (m - k))
    out[i] = running
  })
  return out
}

/** Holm–Bonferroni adjusted p-values, in the input's order. */
export function holm(ps: number[]): number[] {
  const order = ps.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p)
  const out = Array<number>(ps.length)
  let running = 0
  order.forEach(({ p, i }, rank) => {
    running = Math.max(running, Math.min(1, p * (ps.length - rank)))
    out[i] = running
  })
  return out
}

/** A comparison between a group and its benchmark. `clear` is set after the Holm adjustment. */
export type Level = 'clear' | 'likely' | 'slight'

export interface Test {
  p: number
  /** Positive when the group does better than its benchmark. */
  effect: number
  /** The smallest effect worth calling "slight", in the effect's units. */
  small: number
  /** Set by the page-wide grading; null means no clear difference. */
  level: Level | null
  clear: boolean
}

const test = (p: number, effect: number, small: number): Test => ({ p, effect, small, level: null, clear: false })

/** Smallest differences worth mentioning: score points, mistakes per 100 moves, shares, pace. */
const SMALL_SCORE = 3
const SMALL_ERRORS = 1
const SMALL_SHARE = 0.03
const SMALL_PACE = 0.05

function welch(a: number[], b: number[], small: number): Test | null {
  if (a.length < MIN_GROUP_GAMES || b.length < MIN_GROUP_GAMES) return null
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length
  const variance = (xs: number[], m: number) => xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1)
  const ma = mean(a)
  const mb = mean(b)
  const se = Math.sqrt(variance(a, ma) / a.length + variance(b, mb) / b.length)
  if (!(se > 0)) return null
  return test(pValue((ma - mb) / se), ma - mb, small)
}

/* ------------------------------------------------------------------------------------------------
 * Results against expectation
 * ---------------------------------------------------------------------------------------------- */

/** Score minus expected score for one game, in percentage points. */
export const residual = (g: Game) => (points(g.outcome) - expectedScore(g.playerRating, g.opponentRating)) * 100

export interface ScoreGroup {
  label: string
  games: number
  score: number
  expected: number
  /** Score minus expected, percentage points, 95% interval; null below the minimum. */
  vsExpected: Estimate | null
  /** Against the rest of the games in the comparison (or, against stronger players, their score). */
  test: Test | null
  /** Against stronger players: their score minus expected in the same situation; null without data. */
  reference?: number | null
}

function scoreGroup(label: string, games: Game[], rest: Game[]): ScoreGroup {
  const n = games.length
  return {
    label,
    games: n,
    score: n ? games.reduce((s, g) => s + points(g.outcome), 0) / n : 0,
    expected: n ? games.reduce((s, g) => s + expectedScore(g.playerRating, g.opponentRating), 0) / n : 0,
    vsExpected: n >= MIN_GROUP_GAMES ? meanEstimate(games.map(residual)) : null,
    test: welch(games.map(residual), rest.map(residual), SMALL_SCORE),
  }
}

/** Splits games into labelled groups and compares each with all the others. */
function scoreGroups(games: Game[], groups: { label: string; test: (g: Game) => boolean }[]): ScoreGroup[] {
  return groups.map(({ label, test }) => {
    const inside = games.filter(test)
    const outside = games.filter((g) => !test(g))
    return scoreGroup(label, inside, outside)
  })
}

/** Rating gap: opponent minus player. */
const gap = (g: Game) => g.opponentRating - g.playerRating

export const RATING_GAPS = [
  { label: '200+ lower', test: (g: Game) => gap(g) <= -200 },
  { label: '100–200 lower', test: (g: Game) => gap(g) > -200 && gap(g) <= -100 },
  { label: 'Within 100', test: (g: Game) => Math.abs(gap(g)) < 100 },
  { label: '100–200 higher', test: (g: Game) => gap(g) >= 100 && gap(g) < 200 },
  { label: '200+ higher', test: (g: Game) => gap(g) >= 200 },
]

/* ------------------------------------------------------------------------------------------------
 * Clocks and sessions
 * ---------------------------------------------------------------------------------------------- */

/**
 * A side's clock at the start: its first reading, less the increment that move earned. Not the
 * time control's starting time, since Lichess arena players can berserk (halve their clock).
 */
function startClock(g: Game, side: 0 | 1): number | null {
  const first = g.clocks?.[side]
  return first === undefined ? null : Math.max(1, first - g.timeControl.increment)
}

/** Seconds a side used after its first move, from its clock readings; null without clocks. */
function timeUsed(g: Game, side: 0 | 1): { used: number; moves: number } | null {
  const start = startClock(g, side)
  if (!g.clocks || start === null) return null
  const own = g.clocks.filter((_, ply) => ply % 2 === side)
  return { used: Math.max(0, start + g.timeControl.increment * own.length - own[own.length - 1]), moves: own.length }
}

export const playerSide = (g: Game): 0 | 1 => (g.colour === 'white' ? 0 : 1)
const opponentSide = (g: Game): 0 | 1 => (g.colour === 'white' ? 1 : 0)

/** About how long the game lasted, in milliseconds: both clocks' use, or a guess without clocks. */
export function duration(g: Game): number {
  const a = timeUsed(g, 0)
  const b = timeUsed(g, 1)
  const { initial, increment } = g.timeControl
  const seconds = a && b ? a.used + b.used : initial * 1.4 + increment * 60
  return seconds * 1000
}

export interface SessionGame {
  game: Game
  /** 1 for the first game of a session. */
  number: number
  /** The previous game in the same session, if any. */
  previous: Game | null
  /** Losses in a row just before this game, within the session. */
  lossStreak: number
}

type SessionPlace = Pick<SessionGame, 'number' | 'lossStreak'> & { previous: Pick<Game, 'outcome'> | null }

/** The place in a session, and the result before (later games of a session only). */
export const SESSION_GROUPS: { label: string; test: (s: SessionPlace) => boolean }[] = [
  { label: '1st game', test: (s) => s.number === 1 },
  { label: '2nd game', test: (s) => s.number === 2 },
  { label: '3rd game', test: (s) => s.number === 3 },
  { label: '4th–5th game', test: (s) => s.number === 4 || s.number === 5 },
  { label: '6th game on', test: (s) => s.number >= 6 },
]
export const AFTER_GROUPS: { label: string; test: (s: SessionPlace) => boolean }[] = [
  { label: 'After a win', test: (s) => s.previous?.outcome === 'win' },
  { label: 'After a draw', test: (s) => s.previous?.outcome === 'draw' },
  { label: 'After a loss', test: (s) => s.previous?.outcome === 'loss' },
  { label: 'After 2+ losses in a row', test: (s) => s.lossStreak >= 2 },
]

/**
 * Groups games into sessions: a game starting within 30 minutes of the previous one's end
 * continues the session. Only this game type is loaded, so games of other types in between
 * aren't seen. Returns oldest first.
 */
export function sessions(games: Game[]): SessionGame[] {
  const sorted = [...games].sort((a, b) => a.endedAt - b.endedAt)
  const out: SessionGame[] = []
  for (const [i, game] of sorted.entries()) {
    const prev = sorted[i - 1]
    const same = prev && game.endedAt - duration(game) - prev.endedAt <= SESSION_GAP
    const last = out[i - 1]
    out.push({
      game,
      number: same ? last.number + 1 : 1,
      previous: same ? prev : null,
      lossStreak: same ? (prev.outcome === 'loss' ? last.lossStreak + 1 : 0) : 0,
    })
  }
  return out
}

/** The player's time per move as a share of a 40-move budget, so time controls can be mixed. */
export function paceOf(g: Game): number | null {
  const t = timeUsed(g, playerSide(g))
  if (!t || t.moves < 10) return null
  const budget = g.timeControl.initial / 40 + g.timeControl.increment
  return budget > 0 ? t.used / t.moves / budget : null
}

/** The lowest the side's clock got, as a share of its starting time. */
export function lowestClock(g: Game, side: 0 | 1): number | null {
  const start = startClock(g, side)
  if (!g.clocks || start === null) return null
  let low = Infinity
  for (let ply = side; ply < g.clocks.length; ply += 2) low = Math.min(low, g.clocks[ply])
  return Number.isFinite(low) ? low / start : null
}

/* ------------------------------------------------------------------------------------------------
 * Mistakes against the opponents
 * ---------------------------------------------------------------------------------------------- */

export interface ErrorGroup {
  label: string
  /** The player's moves in the situation and the mistakes among them. */
  moves: number
  errors: number
  /** Per 100 moves: the player's rate and the opponents' rate at the same balance. */
  rate: number | null
  baseline: number | null
  test: Test | null
}

/**
 * The player's mistakes in a situation against the opponents' in the same situation, matched on
 * balance (win% band). The test allows for the uncertainty in both rates.
 */
export function compareErrors(
  label: string,
  analysed: AnalysedGame[],
  situation: (f: MoveFact, g: Game) => boolean,
): ErrorGroup {
  const nb = BANDS.length + 1
  const oppMoves = Array<number>(nb).fill(0)
  const oppErrors = Array<number>(nb).fill(0)
  const myMoves = Array<number>(nb).fill(0)
  let errors = 0
  for (const { game, facts, opponent } of analysed) {
    for (const f of opponent) {
      if (!situation(f, game)) continue
      oppMoves[band(f.before)]++
      if (f.loss >= ERROR_LOSS) oppErrors[band(f.before)]++
    }
    for (const f of facts) {
      if (!situation(f, game)) continue
      myMoves[band(f.before)]++
      if (f.loss >= ERROR_LOSS) errors++
    }
  }
  const moves = myMoves.reduce((a, b) => a + b, 0)
  const oppTotal = oppMoves.reduce((a, b) => a + b, 0)
  const pooled = oppTotal ? oppErrors.reduce((a, b) => a + b, 0) / oppTotal : null
  let expected = 0
  let variance = 0
  for (let b = 0; b < nb; b++) {
    if (!myMoves[b]) continue
    const p = oppMoves[b] ? oppErrors[b] / oppMoves[b] : (pooled ?? 0)
    expected += myMoves[b] * p
    // Binomial variance of the player's count, plus the uncertainty of the opponents' rate.
    variance += myMoves[b] * p * (1 - p) + (oppMoves[b] ? (myMoves[b] ** 2 * p * (1 - p)) / oppMoves[b] : 0)
  }
  const enough = moves >= MIN_GROUP_MOVES && oppTotal >= MIN_GROUP_MOVES && pooled !== null
  return {
    label,
    moves,
    errors,
    rate: moves ? (errors / moves) * 100 : null,
    baseline: enough ? (expected / moves) * 100 : null,
    // Fewer mistakes than expected is better, so the effect is expected minus observed, per 100 moves.
    test:
      enough && variance > 0
        ? test(pValue((errors - expected) / Math.sqrt(variance)), ((expected - errors) / moves) * 100, SMALL_ERRORS)
        : null,
  }
}

export const CLOCK_BANDS = [
  { label: 'Over 50% left', test: (s: number) => s >= 0.5 },
  { label: '20–50% left', test: (s: number) => s >= 0.2 && s < 0.5 },
  { label: '10–20% left', test: (s: number) => s >= 0.1 && s < 0.2 },
  { label: 'Under 10% left', test: (s: number) => s < 0.1 },
]

export const BALANCES = [
  { label: 'Lost', test: (w: number) => w < 15 },
  { label: 'Worse', test: (w: number) => w >= 15 && w < 40 },
  { label: 'Equal', test: (w: number) => w >= 40 && w <= 60 },
  { label: 'Better', test: (w: number) => w > 60 && w <= 85 },
  { label: 'Winning', test: (w: number) => w > 85 },
]

/* ------------------------------------------------------------------------------------------------
 * The page
 * ---------------------------------------------------------------------------------------------- */

export interface TimeUse {
  /** Games with clocks. */
  games: number
  /** Share of games where the clock fell below 10%: the player's and the opponents'. */
  lowTime: number
  opponentLowTime: number
  lowTimeTest: Test | null
  /** Score against expectation in games with and without time trouble. */
  withTrouble: ScoreGroup
  withoutTrouble: ScoreGroup
  /** Average share of the player's used time spent in each phase, and the opponents'. */
  phaseShare: Record<Phase, { mine: number; theirs: number }> | null
  /** Games the phase shares come from (the newest, at most PHASE_GAMES). */
  phaseGames: number
  /** Paired test on the opening share. Positive effect: the player spends less there. */
  openingTest: Test | null
  /** Games lost on time. */
  lostOnTime: number
}

export interface Behaviour {
  games: number
  ratingGap: ScoreGroup[]
  sessionNumber: ScoreGroup[]
  afterResult: ScoreGroup[]
  /** Time per move after a loss against after a win or draw, as a ratio (1 = the same). */
  paceAfterLoss: { ratio: number; test: Test | null; games: number; reference?: number | null } | null
  time: TimeUse
  /** Null until enough games are analysed. */
  clock: ErrorGroup[] | null
  balance: ErrorGroup[] | null
}

const isTimeout = (g: Game) => /time|outoftime|timeout/i.test(g.termination)

function timeUse(games: Game[], phasesOf: (g: Game) => Phase[]): TimeUse {
  const withClocks = games.filter((g) => g.clocks && g.clocks.length >= 20)
  const trouble = (g: Game) => (lowestClock(g, playerSide(g)) ?? 1) < LOW_TIME
  const oppTrouble = (g: Game) => (lowestClock(g, opponentSide(g)) ?? 1) < LOW_TIME
  const mine = withClocks.map((g) => (trouble(g) ? 1 : 0))
  const theirs = withClocks.map((g) => (oppTrouble(g) ? 1 : 0))
  const share = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

  // Time spent in each phase, for both sides of each game.
  const shares: { mine: Record<Phase, number>; theirs: Record<Phase, number> }[] = []
  for (const g of withClocks.slice(0, PHASE_GAMES)) {
    const phases = phasesOf(g)
    const spent = [{ opening: 0, middlegame: 0, endgame: 0 }, { opening: 0, middlegame: 0, endgame: 0 }]
    const { increment } = g.timeControl
    // From each side's second move: the first move's time isn't known once a clock can be halved.
    for (let ply = 2; ply < Math.min(g.clocks!.length, phases.length); ply++) {
      spent[ply % 2][phases[ply]] += Math.max(0, g.clocks![ply - 2] - g.clocks![ply] + increment)
    }
    const norm = (s: Record<Phase, number>) => {
      const total = s.opening + s.middlegame + s.endgame
      return total > 0 ? { opening: s.opening / total, middlegame: s.middlegame / total, endgame: s.endgame / total } : null
    }
    const m = norm(spent[playerSide(g)])
    const t = norm(spent[opponentSide(g)])
    if (m && t) shares.push({ mine: m, theirs: t })
  }
  const avg = (phase: Phase, who: 'mine' | 'theirs') => share(shares.map((s) => s[who][phase]))
  const phaseShare = shares.length
    ? {
        opening: { mine: avg('opening', 'mine'), theirs: avg('opening', 'theirs') },
        middlegame: { mine: avg('middlegame', 'mine'), theirs: avg('middlegame', 'theirs') },
        endgame: { mine: avg('endgame', 'mine'), theirs: avg('endgame', 'theirs') },
      }
    : null
  const diffs = shares.map((s) => s.theirs.opening - s.mine.opening)
  const est = diffs.length >= MIN_GROUP_GAMES ? meanEstimate(diffs) : null
  const openingTest =
    est && est.high > est.low ? test(pValue(est.value / ((est.high - est.value) / 1.96)), est.value, SMALL_SHARE) : null

  return {
    games: withClocks.length,
    lowTime: share(mine),
    opponentLowTime: share(theirs),
    lowTimeTest: welch(theirs, mine, SMALL_SHARE),
    withTrouble: scoreGroup('With time trouble', withClocks.filter(trouble), withClocks.filter((g) => !trouble(g))),
    withoutTrouble: scoreGroup('Without', withClocks.filter((g) => !trouble(g)), withClocks.filter(trouble)),
    phaseShare,
    phaseGames: shares.length,
    openingTest,
    lostOnTime: games.filter((g) => g.outcome === 'loss' && isTimeout(g)).length,
  }
}

/**
 * Everything on the behaviour page. `games` is the selection (newest first), `phasesOf` replays
 * a game's phases, and `analysed` holds the engine-analysed games (or null if too few).
 */
export function behaviour(
  games: Game[],
  phasesOf: (g: Game) => Phase[],
  analysed: AnalysedGame[] | null,
): Behaviour {
  const s = sessions(games)
  const numberOf = new Map(s.map((x) => [x.game.id, x]))
  const at = (g: Game) => numberOf.get(g.id)!

  const sessionNumber = scoreGroups(games, SESSION_GROUPS.map(({ label, test }) => ({ label, test: (g: Game) => test(at(g)) })))

  // After a result: only later games of a session, compared with the session's other later games.
  const later = games.filter((g) => at(g).previous)
  const afterResult = scoreGroups(later, AFTER_GROUPS.map(({ label, test }) => ({ label, test: (g: Game) => test(at(g)) })))

  const paces = later.map((g) => ({ g, pace: paceOf(g) })).filter((x) => x.pace !== null)
  const afterLoss = paces.filter((x) => at(x.g).previous!.outcome === 'loss').map((x) => x.pace!)
  const otherwise = paces.filter((x) => at(x.g).previous!.outcome !== 'loss').map((x) => x.pace!)
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
  const paceAfterLoss =
    afterLoss.length && otherwise.length
      ? { ratio: mean(afterLoss) / mean(otherwise), test: welch(afterLoss, otherwise, SMALL_PACE), games: afterLoss.length }
      : null

  const clock = analysed
    ? CLOCK_BANDS.map((b) => compareErrors(b.label, analysed, (f) => f.clockShare !== null && b.test(f.clockShare)))
    : null
  const balance = analysed ? BALANCES.map((b) => compareErrors(b.label, analysed, (f) => b.test(f.before))) : null

  const result: Behaviour = {
    games: games.length,
    ratingGap: scoreGroups(games, RATING_GAPS),
    sessionNumber,
    afterResult,
    paceAfterLoss,
    time: timeUse(games, phasesOf),
    clock,
    balance,
  }
  adjust(result)
  return result
}

/**
 * The same page against players rated higher (benchmarks.ts): each result group against their
 * score in the same situation, time trouble and time by phase against theirs, and mistakes against
 * the opponents' rate scaled down to the stronger band's. Regraded across the page.
 */
export function againstStronger(b: Behaviour, level: Pooled, target: Pooled): Behaviour {
  const t = target.results
  const vsTheirs = (g: ScoreGroup, m: Moments | undefined): ScoreGroup => {
    const theirs = meanOf(m)
    if (!theirs) return { ...g, reference: null, test: null }
    if (!g.vsExpected || g.games < MIN_GROUP_GAMES) return { ...g, reference: theirs.mean, test: null }
    const diff = g.vsExpected.value - theirs.mean
    const se = Math.hypot((g.vsExpected.high - g.vsExpected.value) / 1.96, theirs.se)
    return { ...g, reference: theirs.mean, test: se > 0 ? test(pValue(diff / se), diff, SMALL_SCORE) : null }
  }
  const groups = (gs: ScoreGroup[], rec: Record<string, Moments>) => gs.map((g) => vsTheirs(g, rec[g.label]))

  const le = level.engine
  const te = target.engine
  const scaled = (g: ErrorGroup, kind: 'clock' | 'balance'): ErrorGroup => {
    const moves = kind === 'clock' ? 'clockMoves' : 'balanceMoves'
    const errors = kind === 'clock' ? 'clockErrors' : 'balanceErrors'
    const weights = le?.[moves][g.label]
    const factor =
      le && te && weights
        ? rateFactor({ moves: le[moves], errors: le[errors] }, { moves: te[moves], errors: te[errors] }, g.label, weights)
        : null
    if (factor === null || g.baseline === null) return { ...g, baseline: null, test: null }
    const baseline = g.baseline * factor
    const expected = (baseline / 100) * g.moves
    const z = expected > 0 ? (g.errors - expected) / Math.sqrt(expected) : 0
    return { ...g, baseline, test: expected > 0 ? test(pValue(z), ((expected - g.errors) / g.moves) * 100, SMALL_ERRORS) : null }
  }

  // Time trouble: the player's share of games against theirs.
  const time = b.time
  const [n2, k2] = t.lowTime
  const p2 = n2 ? k2 / n2 : 0
  const lowTimeTest =
    time.games >= MIN_GROUP_GAMES && n2 >= 100
      ? (() => {
          const se = Math.sqrt((time.lowTime * (1 - time.lowTime)) / time.games + (p2 * (1 - p2)) / n2)
          return se > 0 ? test(pValue((p2 - time.lowTime) / se), p2 - time.lowTime, SMALL_SHARE) : null
        })()
      : null
  const ps = te?.phaseShare
  const phaseShare =
    time.phaseShare && ps && ps[0] >= 100
      ? {
          opening: { mine: time.phaseShare.opening.mine, theirs: ps[1] / ps[0] },
          middlegame: { mine: time.phaseShare.middlegame.mine, theirs: ps[2] / ps[0] },
          endgame: { mine: time.phaseShare.endgame.mine, theirs: ps[3] / ps[0] },
        }
      : null

  // Pace after a loss: their ratio, for the text; not tested against theirs.
  const pl = meanOf(t.paceAfterLoss)
  const po = meanOf(t.paceOtherwise)
  const result: Behaviour = {
    ...b,
    ratingGap: groups(b.ratingGap, t.ratingGap),
    sessionNumber: groups(b.sessionNumber, t.session),
    afterResult: groups(b.afterResult, t.after),
    paceAfterLoss: b.paceAfterLoss && { ...b.paceAfterLoss, test: null, reference: pl && po ? pl.mean / po.mean : null },
    time: {
      ...time,
      opponentLowTime: p2,
      lowTimeTest,
      withTrouble: vsTheirs(time.withTrouble, t.withTrouble),
      withoutTrouble: vsTheirs(time.withoutTrouble, t.withoutTrouble),
      phaseShare,
      openingTest: null,
    },
    clock: b.clock && b.clock.map((g) => scaled(g, 'clock')),
    balance: b.balance && b.balance.map((g) => scaled(g, 'balance')),
  }
  adjust(result)
  return result
}

/** Grades every test on the page together: clear, likely, slight or nothing. */
function adjust(b: Behaviour): void {
  const tests: Test[] = [
    ...b.ratingGap.map((g) => g.test),
    ...b.sessionNumber.map((g) => g.test),
    ...b.afterResult.map((g) => g.test),
    b.paceAfterLoss?.test ?? null,
    b.time.lowTimeTest,
    b.time.withTrouble.test,
    b.time.openingTest,
    ...(b.clock ?? []).map((g) => g.test),
    ...(b.balance ?? []).map((g) => g.test),
  ].filter((t): t is Test => t !== null)
  grade(tests)
}

/**
 * Grades a set of findings together: clear under Benjamini–Hochberg across the set, likely at
 * p < 0.1 alone, slight at p < 0.32 with an effect big enough to mention.
 */
export function grade(tests: Test[]): void {
  const q = benjaminiHochberg(tests.map((t) => t.p))
  tests.forEach((t, i) => {
    t.level =
      q[i] < FDR ? 'clear' : t.p < LIKELY_P ? 'likely' : t.p < SLIGHT_P && Math.abs(t.effect) >= t.small ? 'slight' : null
    t.clear = t.level === 'clear'
  })
}

/** A finding from a p-value, an effect (positive is better) and the smallest effect worth "slight". */
export const makeTest = test
