import { Chess } from 'chess.js'
import type { Eval, Game } from '../types/game'
import { winPercentFromCp } from './accuracy'
import { moveLabel, moveUrl } from './moves'
import { nameKey } from './openings'
import { ERROR_LOSS, type AnalysedGame, type CategoryId, type SkillProfile } from './weaknesses'

/**
 * Puzzles: positions from the player's own mistakes, checked by the engine to have one clearly
 * best move, and puzzles from the Lichess puzzle database (CC0) chosen for the player's
 * weaknesses, rating and openings (built by scripts/build-puzzles.mjs into /puzzles).
 */

/** The training sets built from the Lichess database. */
export type PuzzleSet =
  | 'hanging'
  | 'tactics'
  | 'opening'
  | 'endgame'
  | 'quick'
  | 'calculation'
  | 'converting'
  | 'defending'

/** Which sets train each skill. Repertoire uses the player's weak openings instead. */
export const SETS_FOR: Record<CategoryId, PuzzleSet[]> = {
  hanging: ['hanging'],
  missed: ['tactics'],
  opening: ['opening'],
  middlegame: ['tactics'],
  endgame: ['endgame'],
  timeTrouble: ['quick'],
  rushed: ['calculation'],
  converting: ['converting'],
  defending: ['defending'],
  repertoire: [],
}

export const SET_LABEL: Record<PuzzleSet, string> = {
  hanging: 'Hanging pieces',
  tactics: 'Middlegame tactics',
  opening: 'Opening traps and tactics',
  endgame: 'Endgames',
  quick: 'Quick tactics',
  calculation: 'Longer calculations',
  converting: 'Finishing off a winning position',
  defending: 'Defensive moves',
}

/** A Lichess puzzle as stored: [id, FEN before the opponent's move, moves (UCI), rating]. */
export type RawPuzzle = [string, string, string, number]

export interface Puzzle {
  /** "lichess:abc12" or "own:<game id>:<ply>". */
  id: string
  source: 'lichess' | 'own'
  /** The position the solver faces. */
  fen: string
  /** The opponent's move that led to it, to show first (Lichess puzzles only). */
  setup: string | null
  /** The solver's moves and the opponent's replies after the setup, alternating, solver first. */
  line: string[]
  rating: number | null
  /** Why this puzzle was picked, e.g. "Hanging pieces". */
  reason: string
  /** Own puzzles: the game, the move played and where. */
  game?: Game
  played?: string
  label?: string
  /** Own puzzles: the best move (SAN), and the player's win% before and after the move played. */
  bestSan?: string
  before?: number
  after?: number
  /** Lichess puzzles: the stored row, so a missed puzzle can come back for review. */
  raw?: RawPuzzle
  url: string
  /** A countdown in seconds, for time-trouble training; running out counts as a miss. */
  seconds?: number
  /** The skill pack it was picked for, to count progress per pack. */
  pack?: CategoryId
}

/** The clock on a time-trouble puzzle: quick tactics should take well under this. */
export const TIME_TROUBLE_SECONDS = 15

/** Turns a stored Lichess puzzle into a puzzle, playing the opponent's setup move. */
export function fromLichess(raw: RawPuzzle, reason: string): Puzzle {
  const [id, fen, moves, rating] = raw
  const [setup, ...line] = moves.split(' ')
  const chess = new Chess(fen)
  chess.move({ from: setup.slice(0, 2), to: setup.slice(2, 4), promotion: setup[4] })
  return {
    id: `lichess:${id}`,
    source: 'lichess',
    fen: chess.fen(),
    setup,
    line,
    rating,
    reason,
    raw,
    url: `https://lichess.org/training/${id}`,
  }
}

/**
 * Whether a move solves the step: the expected move, or any move that mates (Lichess accepts
 * every mate in one on the last move, and a mate always ends the line).
 */
export function isSolution(fen: string, expected: string, played: string): boolean {
  if (played === expected) return true
  try {
    const chess = new Chess(fen)
    chess.move({ from: played.slice(0, 2), to: played.slice(2, 4), promotion: played[4] })
    return chess.isCheckmate()
  } catch {
    return false
  }
}

/**
 * Lichess puzzles near the player's rating, not already seen, in a stable shuffled order so
 * the same session doesn't repeat itself. `seed` varies the order between visits.
 */
/** Puzzle files come one per 200-point band, named by the band's lowest rating (scripts/build-puzzles.mjs). */
const BAND_LOW = 400
const BAND = 200
const BANDS = 13
const bandOf = (r: number) => Math.min(BANDS - 1, Math.max(0, Math.floor((r - BAND_LOW) / BAND)))
const bandFile = (b: number) => `${BAND_LOW + b * BAND}.json`

/** The band files covering `pickNear`'s window around a rating. */
export function bandsNear(rating: number): string[] {
  const out: string[] = []
  for (let b = bandOf(rating - NEAR_BELOW); b <= bandOf(rating + NEAR_ABOVE); b++) out.push(bandFile(b))
  return out
}

/** Every band file, for when the bands near the rating have run out. */
export const ALL_BANDS = Array.from({ length: BANDS }, (_, b) => bandFile(b))

/** Unseen puzzles within `pickNear`'s window. */
export function unseenNear(list: RawPuzzle[], rating: number, seen: Set<string>): number {
  return list.filter((p) => p[3] >= rating - NEAR_BELOW && p[3] <= rating + NEAR_ABOVE && !seen.has(`lichess:${p[0]}`)).length
}

const NEAR_BELOW = 150
const NEAR_ABOVE = 250

export function pickNear(list: RawPuzzle[], rating: number, count: number, seen: Set<string>, seed: number): RawPuzzle[] {
  // A little above the player's rating: puzzles should stretch them, not bore them.
  const low = rating - NEAR_BELOW
  const high = rating + NEAR_ABOVE
  let pool = list.filter((p) => p[3] >= low && p[3] <= high && !seen.has(`lichess:${p[0]}`))
  if (pool.length < count) {
    // Widen towards the nearest ratings rather than run out.
    pool = [...list]
      .filter((p) => !seen.has(`lichess:${p[0]}`))
      .sort((a, b) => Math.abs(a[3] - rating - 50) - Math.abs(b[3] - rating - 50))
      .slice(0, Math.max(count * 3, 30))
  }
  return [...pool].sort((a, b) => hash(a[0], seed) - hash(b[0], seed)).slice(0, count)
}

function hash(s: string, seed: number): number {
  let h = 2166136261 ^ seed
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/* ------------------------------------------------------------------------------------------------
 * The player's own mistakes
 * ---------------------------------------------------------------------------------------------- */

export interface OwnCandidate {
  game: Game
  ply: number
  fen: string
  /** The engine's preferred move (UCI) and the move played (SAN). */
  best: string
  played: string
  label: string
  /** The player's win% before and after the move. */
  before: number
  after: number
  loss: number
}

/** The player's costliest mistakes with a known best move, one per game first, newest games first on ties. */
export function ownCandidates(analysed: AnalysedGame[], limit = 40): OwnCandidate[] {
  const all: OwnCandidate[] = []
  for (const { game, facts } of analysed) {
    for (const f of facts) {
      if (f.loss < ERROR_LOSS || !f.best) continue
      all.push({
        game,
        ply: f.ply,
        fen: f.fen,
        best: f.best,
        played: f.san,
        label: moveLabel(f.ply, f.san),
        before: f.before,
        after: f.after,
        loss: f.loss,
      })
    }
  }
  all.sort((a, b) => b.loss - a.loss || b.game.endedAt - a.game.endedAt)
  const seen = new Set<string>()
  const firsts = all.filter((c) => (seen.has(c.game.id) ? false : (seen.add(c.game.id), true)))
  const rest = all.filter((c) => !firsts.includes(c))
  return [...firsts, ...rest].slice(0, limit)
}

/** The engine's top lines for a position: move and score from the side to move. */
export interface EngineLine {
  move: string
  score: Eval
}

/** Win% for the side to move. */
export function lineWin(score: Eval): number {
  if ('mate' in score) return score.mate > 0 ? 100 : 0
  return winPercentFromCp(score.cp)
}

/** The best move must beat the second by this many win% points: one clear answer. */
export const CLEAR_GAP = 15

/**
 * Whether the position makes a fair puzzle: the engine still prefers the stored best move, and
 * it's clearly better than any other (or the only legal move isn't the point, so one-move
 * positions don't count).
 */
export function isClearPuzzle(lines: EngineLine[], best: string): boolean {
  if (lines.length < 2 || lines[0].move !== best) return false
  return lineWin(lines[0].score) - lineWin(lines[1].score) >= CLEAR_GAP
}

export function fromOwn(c: OwnCandidate, reason: string): Puzzle {
  let bestSan: string | undefined
  try {
    bestSan = new Chess(c.fen).move({ from: c.best.slice(0, 2), to: c.best.slice(2, 4), promotion: c.best[4] }).san
  } catch {
    bestSan = undefined
  }
  return {
    id: `own:${c.game.id}:${c.ply}`,
    source: 'own',
    fen: c.fen,
    setup: null,
    line: [c.best],
    rating: null,
    reason,
    game: c.game,
    played: c.played,
    label: c.label,
    bestSan,
    before: c.before,
    after: c.after,
    // The position before the move: after the previous ply.
    url: moveUrl(c.game, c.ply - 1),
  }
}

/* ------------------------------------------------------------------------------------------------
 * What to train
 * ---------------------------------------------------------------------------------------------- */

export interface Focus {
  /** The skill this trains, or null for general practice. */
  skill: CategoryId | null
  sets: PuzzleSet[]
  /** Opening families (as in the Lichess index) for opening practice. */
  openings: string[]
}

/** Practice for one skill, or null when there's nothing to practise it with (no weak openings). */
export function skillFocus(id: CategoryId, weakOpenings: string[], mainOpenings: string[] = []): Focus | null {
  if (id === 'repertoire') return weakOpenings.length ? { skill: id, sets: [], openings: weakOpenings } : null
  return { skill: id, sets: SETS_FOR[id], openings: id === 'opening' ? mainOpenings : [] }
}

/** An opening family file from /puzzles/openings.json. */
export interface OpeningFile {
  name: string
  file: string
  puzzles: number
}

/** Lichess opening files for a family the player plays: the same family or a named branch of it. */
export function openingFilesFor(family: string, index: OpeningFile[]): OpeningFile[] {
  const key = nameKey(family)
  return index.filter((f) => {
    const k = nameKey(f.name)
    return k === key || k.startsWith(`${key} `)
  })
}

/**
 * What to practise, most important first: the profile's training focus (weaknesses, slight leans,
 * then where the player is closest to their opponents), or general tactics without a profile. Opening practice uses the player's most
 * played openings (`mainOpenings`), repertoire practice the ones they score poorly with.
 */
export function focusFor(profile: SkillProfile | null, weakOpenings: string[], mainOpenings: string[] = []): Focus[] {
  const out: Focus[] = []
  if (profile) {
    for (const c of profile.focus) {
      const f = skillFocus(c.id, weakOpenings, mainOpenings)
      if (f && !out.some((o) => o.sets.join() === f.sets.join() && o.openings.join() === f.openings.join())) out.push(f)
    }
  }
  if (!out.length) out.push({ skill: null, sets: ['tactics'], openings: [] })
  return out
}

/* ------------------------------------------------------------------------------------------------
 * Reviewing missed puzzles
 * ---------------------------------------------------------------------------------------------- */

/** A missed Lichess puzzle waiting to come back. */
export interface Review {
  raw: RawPuzzle
  reason: string
  /** The clock it was missed with, so a time-trouble puzzle comes back timed. */
  seconds?: number
  /** Solved reviews in a row so far, and when it's next due (ms). */
  streak: number
  due: number
}

const DAY = 86_400_000
/** Days until the next review after 0, 1 and 2 solved reviews in a row; the third retires it. */
export const REVIEW_DAYS = [1, 3, 7]

/**
 * The review entry after an attempt: a miss (re)starts it a day later, a solve pushes it further
 * out, and solving it on the last interval retires it (null). A first solve never adds one.
 */
export function nextReview(entry: Review | undefined, puzzle: Puzzle, result: 'solved' | 'failed', now: number): Review | null {
  if (result === 'failed') {
    if (!puzzle.raw) return entry ?? null
    const seconds = entry?.seconds ?? puzzle.seconds
    return {
      raw: puzzle.raw,
      reason: entry?.reason ?? puzzle.reason,
      ...(seconds ? { seconds } : {}),
      streak: 0,
      due: now + REVIEW_DAYS[0] * DAY,
    }
  }
  if (!entry) return null
  const streak = entry.streak + 1
  return streak >= REVIEW_DAYS.length ? null : { ...entry, streak, due: now + REVIEW_DAYS[streak] * DAY }
}

/** Reviews due now, longest overdue first. */
export function dueReviews(reviews: Record<string, Review>, now: number, limit: number): Review[] {
  return Object.values(reviews)
    .filter((r) => r.due <= now)
    .sort((a, b) => a.due - b.due)
    .slice(0, limit)
}
