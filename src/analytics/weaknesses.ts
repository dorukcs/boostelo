import { CLEAR_Z, SLIGHT_GAP, SLIGHT_RATE_GAP } from './thresholds'
import type { Colour, Game } from '../types/game'
import { rateEstimate, type Estimate, type GameAnalysis } from './accuracy'
import { moveFacts, moveLabel, moveUrl, uciToSan, type MoveFact } from './moves'
import { repertoire, UNKNOWN_OPENING } from './openings'
import type { Phase } from './positions'

/**
 * Weakness detection. Each category is a situation (e.g. "low on the clock") and a kind of error
 * in it. An error is a mistake or blunder: a move that lowered the mover's winning chances by
 * 10 points or more (Lichess's thresholds).
 *
 * The benchmark is the player's opponents in the same games. Matchmaking pairs players of
 * similar rating, so the opponents are players at the player's level, facing the same kinds of
 * positions. That matters because some situations are easier for everyone (the opening, quick
 * recaptures) and some barely register on the win% scale (positions already lost), so comparing
 * with the player's own other moves, or with a model built on strong players, would hand every
 * club player the same strengths and weaknesses.
 *
 * For move categories, the player's error rate in the situation is compared with the opponents'
 * rate in the same situation at the same balance (win% band). Converting and defending compare
 * results: points from clearly winning (or clearly lost) positions, the player's against the
 * opponents'. Categories are ranked by their *excess* cost: winning chances lost per game beyond
 * what the player would lose erring as often as the opponents. These are associations, not causes.
 */

export type CategoryId =
  | 'hanging'
  | 'missed'
  | 'opening'
  | 'middlegame'
  | 'endgame'
  | 'timeTrouble'
  | 'rushed'
  | 'converting'
  | 'defending'
  | 'repertoire'

/** A move costing this many win% points or more counts as an error (a mistake or worse). */
export const ERROR_LOSS = 10
/** Below this, a weakness shows "not enough data" rather than a verdict. */
export const MIN_ERRORS = 5
export const MIN_ERROR_GAMES = 3
/** A strength needs this many of the player's moves in the situation, and this many expected errors. */
export const MIN_SITUATION_MOVES = 40
export const MIN_EXPECTED_ERRORS = 3
/** Converting and defending need this many games on each side. */
export const MIN_OUTCOME_GAMES = 5
/** Repertoire families need this many games to be judged. */
export const MIN_FAMILY_GAMES = 10
/**
 * A category with no clear verdict can still lean one way, "slightly better" or "slightly worse":
 * a gap of SLIGHT_RATE_GAP mistakes per 100 moves, or SLIGHT_GAP points (thresholds.ts).
 */
/** Clearly winning or clearly lost, in the mover's win%. */
export const WINNING = 85
export const LOSING = 15

interface Rule {
  id: Exclude<CategoryId, 'repertoire' | 'converting' | 'defending'>
  /** The moves where this kind of error can happen; null when every move can. */
  situation: ((f: MoveFact, g: Game) => boolean) | null
  /** Extra condition on an error, beyond its size. */
  error?: (f: MoveFact) => boolean
}

/** Faster than this (seconds) with plenty of time left counts as rushing. */
const rushLimit = (g: Game) => Math.max(2, g.timeControl.initial * 0.005)

export const RULES: Rule[] = [
  { id: 'hanging', situation: null, error: (f) => f.leavesPieceEnPrise },
  { id: 'missed', situation: (f) => (f.opponentLoss ?? 0) >= ERROR_LOSS },
  { id: 'opening', situation: (f) => f.phase === 'opening' },
  { id: 'middlegame', situation: (f) => f.phase === 'middlegame' },
  { id: 'endgame', situation: (f) => f.phase === 'endgame' },
  { id: 'timeTrouble', situation: (f) => f.clockShare !== null && f.clockShare < 0.1 },
  {
    id: 'rushed',
    // Past move 8, so premoved opening moves don't count, and with at least 30% of the clock left.
    situation: (f, g) =>
      f.ply >= 16 && f.spent !== null && f.clockShare !== null && f.clockShare >= 0.3 && f.spent < rushLimit(g),
  },
]

export interface Evidence {
  game: Game
  ply: number
  /** E.g. "23…Qxd4". */
  label: string
  /** The engine's preferred move in SAN, where known. */
  best: string | null
  before: number
  after: number
  loss: number
  /** Position before the move. */
  fen: string
  url: string
}

export interface FamilyEvidence {
  name: string
  colour: Colour
  games: number
  score: number
  expected: number
}

export interface OutcomeSummary {
  /** Games where the player reached the situation, and the points they scored in them. */
  games: number
  points: number
  /** The same for the opponents, from their side. */
  opponentGames: number
  opponentPoints: number
}

export type Verdict = 'weakness' | 'strength' | 'neutral' | 'not-enough-data'

export interface CategoryResult {
  id: CategoryId
  verdict: Verdict
  /** The difference from the opponents is statistically clear (90%), not just suggested. */
  clear: boolean
  /** For a neutral verdict: a slight lean either way, or null. */
  lean: 'better' | 'worse' | null
  /** Set when this result compares with players rated higher instead of the opponents. */
  against?: 'higher'
  /** The player's errors of this kind, and the games they happened in. */
  errors: number
  gamesWithErrors: number
  /** The player's moves in the situation, or null for categories without one. */
  situationMoves: number | null
  /** The player's errors per 100 moves in the situation, with a 90% interval. */
  rate: Estimate | null
  /** Errors per 100 moves expected at the opponents' rate, matched on balance. */
  baseline: number | null
  /** Win% points lost per game to these errors (converting, defending, repertoire: score points). */
  costPerGame: number
  /** The part of the cost beyond the opponents' benchmark: the ranking key. */
  excessPerGame: number
  /** The costliest examples, one per game first. */
  evidence: Evidence[]
  families: FamilyEvidence[]
  outcome: OutcomeSummary | null
}

export interface SkillProfile {
  /** Analysed games and the player's moves in them. */
  games: number
  moves: number
  categories: CategoryResult[]
  /** Largest excess cost first, at most three. */
  weaknesses: CategoryResult[]
  /** Clearest first. */
  strengths: CategoryResult[]
  /**
   * What to train, most valuable first, at most three: weaknesses, then slight leans against the
   * player, then the move skills where they come closest to (or furthest behind) their opponents.
   * Never empty when any move skill has enough data, so even a strong player gets a next step.
   */
  focus: CategoryResult[]
}

/** How a training focus stands: against the opponents, or behind players rated higher. */
export type FocusKind = 'weakness' | 'likely' | 'lean' | 'higher' | 'relative'
export function focusKind(c: CategoryResult): FocusKind {
  if (c.against === 'higher') return 'higher'
  if (c.verdict === 'weakness') return c.clear ? 'weakness' : 'likely'
  if (c.lean === 'worse') return 'lean'
  return 'relative'
}

/** The player's mistake rate as a multiple of the opponents' (1 = the same), or null. */
export function relativeRate(c: CategoryResult): number | null {
  return c.rate && c.baseline ? c.rate.value / c.baseline : null
}

export interface AnalysedGame {
  game: Game
  /** The player's moves. */
  facts: MoveFact[]
  /** The opponent's moves, from the opponent's side: the benchmark. */
  opponent: MoveFact[]
}

/** Both sides' move facts for one analysed game. */
export function analyseGame(game: Game, analysis: GameAnalysis, phases: Phase[]): AnalysedGame {
  const other: Colour = game.colour === 'white' ? 'black' : 'white'
  return {
    game,
    facts: moveFacts(game, analysis, phases),
    opponent: moveFacts({ ...game, colour: other }, analysis, phases),
  }
}

const isError = (f: MoveFact) => f.loss >= ERROR_LOSS

function evidenceFor(errors: { f: MoveFact; g: Game }[], limit = 5): Evidence[] {
  const sorted = [...errors].sort((a, b) => b.f.loss - a.f.loss)
  // One example per game first, so a single disaster doesn't fill the list.
  const seen = new Set<string>()
  const firsts = sorted.filter(({ g }) => (seen.has(g.id) ? false : (seen.add(g.id), true)))
  const rest = sorted.filter((e) => !firsts.includes(e))
  return [...firsts, ...rest].slice(0, limit).map(({ f, g }) => ({
    game: g,
    ply: f.ply,
    label: moveLabel(f.ply, f.san),
    best: uciToSan(f.fen, f.best),
    before: f.before,
    after: f.after,
    loss: f.loss,
    fen: f.fen,
    url: moveUrl(g, f.ply),
  }))
}

/** Win% bands for matching positions of similar balance (also used by the behaviour page). */
export const BANDS = [10, 25, 40, 60, 75, 90]
export function band(before: number): number {
  const i = BANDS.findIndex((b) => before < b)
  return i === -1 ? BANDS.length : i
}

function scoreRule(rule: Rule, analysed: AnalysedGame[], target?: SkillTarget): CategoryResult {
  const n = analysed.length
  const inSituation = (f: MoveFact, g: Game) => (rule.situation ? rule.situation(f, g) : true)
  const isRuleError = (f: MoveFact) => isError(f) && (rule.error ? rule.error(f) : true)

  // The opponents' moves and errors in the situation, by balance band.
  const oppMoves = Array<number>(BANDS.length + 1).fill(0)
  const oppErrors = Array<number>(BANDS.length + 1).fill(0)
  const mine: MoveFact[] = []
  const errors: { f: MoveFact; g: Game }[] = []
  const errorGames = new Set<string>()
  // The player's moves by balance band, apart for games our engine analysed and Lichess's.
  const mineByEngine = { ours: Array<number>(BANDS.length + 1).fill(0), lichess: Array<number>(BANDS.length + 1).fill(0) }
  let cost = 0
  for (const { game, facts, opponent } of analysed) {
    for (const f of opponent) {
      if (!inSituation(f, game)) continue
      oppMoves[band(f.before)]++
      if (isRuleError(f)) oppErrors[band(f.before)]++
    }
    for (const f of facts) {
      if (!inSituation(f, game)) continue
      mine.push(f)
      mineByEngine[game.evals ? 'lichess' : 'ours'][band(f.before)]++
      if (isRuleError(f)) {
        errors.push({ f, g: game })
        errorGames.add(game.id)
        cost += f.loss
      }
    }
  }

  const oppTotal = oppMoves.reduce((a, b) => a + b, 0)
  const oppRate = oppTotal ? oppErrors.reduce((a, b) => a + b, 0) / oppTotal : null
  const observed = errors.length
  // Errors the player would have made erring as often as the benchmark at the same balance: the
  // database's players when there's a target, else the opponents in the same games.
  const expected = target
    ? targetErrors(target, rule.id, mineByEngine)
    : oppRate === null
      ? null
      : mine.reduce((sum, f) => {
          const b = band(f.before)
          return sum + (oppMoves[b] ? oppErrors[b] / oppMoves[b] : oppRate)
        }, 0)

  const est = mine.length ? rateEstimate(observed, mine.length, CLEAR_Z)! : null
  const rate = est && { value: est.value * 100, low: est.low * 100, high: est.high * 100 }
  const baseline = expected !== null && mine.length ? (expected / mine.length) * 100 : null
  const costPerGame = n ? cost / n : 0
  const excessPerGame =
    // A small tolerance keeps rounding from turning "the same as the opponents" into a weakness.
    expected === null ? 0 : observed > expected + 1e-9 ? costPerGame * (1 - expected / observed) : 0

  const enough = observed >= MIN_ERRORS && errorGames.size >= MIN_ERROR_GAMES
  let verdict: Verdict = 'neutral'
  let clear = false
  if (rate && baseline !== null && expected !== null) {
    if (mine.length >= MIN_SITUATION_MOVES && expected >= MIN_EXPECTED_ERRORS && rate.high < baseline) {
      verdict = 'strength'
      clear = true
    } else if (!enough) {
      verdict = 'not-enough-data'
    } else if (excessPerGame > 0 && (rate.low > baseline || rate.value - baseline >= SLIGHT_RATE_GAP)) {
      verdict = 'weakness'
      clear = rate.low > baseline
    }
  } else {
    verdict = 'not-enough-data'
  }

  let lean: CategoryResult['lean'] = null
  // Same gap, same grade, in both directions: the shown difference decides a slight lean.
  if (verdict === 'neutral' && rate && baseline !== null && enough) {
    const gap = rate.value - baseline
    if (Math.abs(gap) >= SLIGHT_RATE_GAP) lean = gap > 0 ? 'worse' : 'better'
  }

  return {
    id: rule.id,
    verdict,
    clear,
    lean,
    errors: observed,
    gamesWithErrors: errorGames.size,
    situationMoves: rule.situation ? mine.length : null,
    rate,
    baseline,
    costPerGame,
    excessPerGame,
    evidence: evidenceFor(errors),
    families: [],
    outcome: null,
  }
}

const pointsFor = (outcome: Game['outcome']) => (outcome === 'win' ? 1 : outcome === 'draw' ? 0.5 : 0)

/**
 * Converting (clearly winning, then scoring) or defending (clearly lost, then saving points),
 * the player's average score against the opponents' in the same situation, with a two-sample
 * z-test (draws make the variance slightly smaller, so the test is a little conservative).
 */
function scoreOutcome(id: 'converting' | 'defending', analysed: AnalysedGame[], target?: SkillTarget): CategoryResult {
  const reached = (f: MoveFact) => (id === 'converting' ? f.before >= WINNING : f.before <= LOSING)
  const n = analysed.length
  let games = 0
  let points = 0
  let oppGames = 0
  let oppPoints = 0
  const shortfalls: { f: MoveFact; g: Game }[] = []
  for (const { game, facts, opponent } of analysed) {
    const mine = pointsFor(game.outcome)
    const first = facts.find(reached)
    if (first) {
      games++
      points += mine
      // Where the result fell short, the costliest move after the position was reached is the example.
      const worst = facts.filter((f) => f.ply >= first.ply).sort((a, b) => b.loss - a.loss)[0]
      const shortfall = id === 'converting' ? mine < 1 : mine === 0
      if (shortfall && worst && isError(worst)) shortfalls.push({ f: worst, g: game })
    }
    if (opponent.some(reached)) {
      oppGames++
      oppPoints += 1 - mine
    }
  }

  // With a target, the database's players from the same positions stand in for the opponents.
  const theirs = target ? target.outcome(id) : undefined
  if (theirs) {
    oppGames = theirs.games
    oppPoints = theirs.share * theirs.games
  }
  const outcome = { games, points, opponentGames: oppGames, opponentPoints: oppPoints }
  if (games < MIN_OUTCOME_GAMES || oppGames < MIN_OUTCOME_GAMES || theirs === null) {
    return outcomeResult(id, 'not-enough-data', false, 0, outcome, shortfalls)
  }
  const p1 = points / games
  const p2 = oppPoints / oppGames
  const pooled = (points + oppPoints) / (games + oppGames)
  const se = Math.sqrt(Math.max(pooled * (1 - pooled), 0.01) * (1 / games + 1 / oppGames))
  const z = (p1 - p2) / se
  // Points per game given away beyond the opponents' rate.
  const excess = n ? (Math.max(0, p2 - p1) * games * 100) / n : 0
  if (z >= CLEAR_Z) return outcomeResult(id, 'strength', true, 0, outcome, shortfalls)
  if (z <= -CLEAR_Z) return outcomeResult(id, 'weakness', true, excess, outcome, shortfalls)
  // Not clear either way: any gap of SLIGHT_GAP or more leans, the same in both directions.
  if (p2 - p1 >= SLIGHT_GAP) return outcomeResult(id, 'weakness', false, excess, outcome, shortfalls)
  const lean = p1 - p2 >= SLIGHT_GAP ? 'better' : null
  return outcomeResult(id, 'neutral', false, 0, outcome, shortfalls, lean)
}

function outcomeResult(
  id: CategoryId,
  verdict: Verdict,
  clear: boolean,
  excess: number,
  outcome: OutcomeSummary,
  shortfalls: { f: MoveFact; g: Game }[],
  lean: CategoryResult['lean'] = null,
): CategoryResult {
  return {
    id,
    verdict,
    clear,
    lean,
    errors: shortfalls.length,
    gamesWithErrors: shortfalls.length,
    situationMoves: null,
    rate: null,
    baseline: null,
    costPerGame: excess,
    excessPerGame: excess,
    evidence: evidenceFor(shortfalls),
    families: [],
    outcome,
  }
}

/**
 * Openings the player scores clearly below (or above) expectation with, the expectation coming
 * from the rating gap with each opponent. Uses every game in the selection, analysed or not.
 */
function scoreRepertoire(games: Game[]): CategoryResult {
  const weak: FamilyEvidence[] = []
  const strong: FamilyEvidence[] = []
  let deficit = 0
  for (const colour of ['white', 'black'] as const) {
    for (const f of repertoire(games, colour).families) {
      if (f.name === UNKNOWN_OPENING || f.record.games < MIN_FAMILY_GAMES) continue
      const fam = { name: f.name, colour, games: f.record.games, score: f.record.score, expected: f.record.expected }
      if (f.interval.high < f.record.expected) {
        weak.push(fam)
        deficit += (f.record.expected - f.record.score) * f.record.games
      } else if (f.interval.low > f.record.expected) {
        strong.push(fam)
      }
    }
  }
  const costPerGame = games.length ? (deficit / games.length) * 100 : 0
  const verdict: Verdict = weak.length ? 'weakness' : strong.length ? 'strength' : 'neutral'
  return {
    id: 'repertoire',
    verdict,
    clear: verdict !== 'neutral',
    lean: null,
    errors: 0,
    gamesWithErrors: weak.reduce((a, f) => a + f.games, 0),
    situationMoves: null,
    rate: null,
    baseline: null,
    costPerGame,
    excessPerGame: costPerGame,
    evidence: [],
    families: verdict === 'strength' ? strong : weak,
    outcome: null,
  }
}

/**
 * Compare with players from the Lichess database (benchmarks.ts) instead of the opponents: their
 * mistake rate per win% band for each skill, their share of points from clearly won or lost
 * positions, and how often our engine calls a move a mistake relative to their analysis. Null
 * where the data is too thin.
 */
export interface SkillTarget {
  /** Errors expected at their rates, given the player's moves in each win% band. */
  expectedErrors: (id: CategoryId | 'all', weights: number[]) => number | null
  outcome: (id: 'converting' | 'defending') => { share: number; games: number } | null
  engineRatio: number
}

/** Expected errors at the target's rates, on our engine's footing for the games it analysed. */
export function targetErrors(target: SkillTarget, id: CategoryId | 'all', mine: { ours: number[]; lichess: number[] }): number | null {
  const ours = mine.ours.some((w) => w > 0) ? target.expectedErrors(id, mine.ours) : 0
  const lichess = mine.lichess.some((w) => w > 0) ? target.expectedErrors(id, mine.lichess) : 0
  return ours === null || lichess === null ? null : ours * target.engineRatio + lichess
}

/**
 * The player's skill profile from their analysed games; `all` is the whole selection. With a
 * target, each skill is compared with the database's players at a rating rather than with the
 * opponents in the same games.
 */
export function skillProfile(analysed: AnalysedGame[], all: Game[], target?: SkillTarget): SkillProfile {
  const categories = [
    ...RULES.map((r) => scoreRule(r, analysed, target)),
    scoreOutcome('converting', analysed, target),
    scoreOutcome('defending', analysed, target),
    scoreRepertoire(all),
  ]
  const weaknesses = categories
    .filter((c) => c.verdict === 'weakness')
    .sort((a, b) => b.excessPerGame - a.excessPerGame)
    .slice(0, 3)
  const strengths = categories
    .filter((c) => c.verdict === 'strength')
    .sort((a, b) => strengthMargin(b) - strengthMargin(a))
  return {
    games: analysed.length,
    moves: analysed.reduce((a, g) => a + g.facts.length, 0),
    categories,
    weaknesses,
    strengths,
    focus: trainingFocus(categories, weaknesses),
  }
}

/** Up to this many skills to train. */
const FOCUS_SIZE = 3

function trainingFocus(categories: CategoryResult[], weaknesses: CategoryResult[]): CategoryResult[] {
  const byRelative = (a: CategoryResult, b: CategoryResult) => (relativeRate(b) ?? 0) - (relativeRate(a) ?? 0)
  const leaning = categories.filter((c) => c.verdict === 'neutral' && c.lean === 'worse').sort(byRelative)
  // Then the other move skills, highest mistake rate relative to the opponents first: for a player
  // who beats their opponents everywhere, where the margin is thinnest.
  const relative = categories
    .filter((c) => !weaknesses.includes(c) && !leaning.includes(c) && relativeRate(c) !== null && c.verdict !== 'not-enough-data')
    .sort(byRelative)
  return [...weaknesses, ...leaning, ...relative].slice(0, FOCUS_SIZE)
}

/**
 * The training focus once stronger players are known: clear weaknesses against the opponents,
 * then the skill where the player falls furthest behind players rated about 200 higher (the next
 * step up), then slight leans against the opponents, other gaps to stronger players, and the
 * thinnest margins over the opponents.
 */
export function withHigherFocus(base: SkillProfile, higher: SkillProfile): SkillProfile {
  const own = base.focus.filter((c) => focusKind(c) !== 'relative')
  const taken = new Set(own.map((c) => c.id))
  const behind = higher.categories
    .filter((c) => !taken.has(c.id) && c.id !== 'repertoire' && (c.verdict === 'weakness' || c.lean === 'worse'))
    .sort((a, b) => b.excessPerGame - a.excessPerGame || (relativeRate(b) ?? 0) - (relativeRate(a) ?? 0))
    .map((c): CategoryResult => ({ ...c, against: 'higher' }))
  behind.forEach((c) => taken.add(c.id))
  const rest = base.focus.filter((c) => !taken.has(c.id))
  // Clear weaknesses first; then the biggest gap to stronger players keeps a place ahead of the
  // slight leans, so the next step up always shapes training unless three weaknesses fill it.
  const clear = own.filter((c) => focusKind(c) === 'weakness')
  const leans = own.filter((c) => focusKind(c) !== 'weakness')
  return { ...base, focus: [...clear, ...behind.slice(0, 1), ...leans, ...behind.slice(1), ...rest].slice(0, FOCUS_SIZE) }
}

/** How far better than the benchmark, as a share of it. */
function strengthMargin(c: CategoryResult): number {
  if (c.outcome) {
    const p1 = c.outcome.points / Math.max(1, c.outcome.games)
    const p2 = c.outcome.opponentPoints / Math.max(1, c.outcome.opponentGames)
    return p2 ? p1 / p2 - 1 : p1
  }
  if (c.rate && c.baseline) return 1 - c.rate.value / c.baseline
  return 0
}
