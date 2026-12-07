import { CLEAR_Z, LEAN_Z } from './thresholds'
import type { Colour, Game } from '../types/game'
import { expectedScore, points, record, type Record3 } from './overview'

/* ------------------------------------------------------------------------------------------------
 * Names
 * ---------------------------------------------------------------------------------------------- */

/** Lower case, no accents or apostrophes, words separated by single spaces: for matching names. */
export function nameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * Opening families whose names Chess.com's ECOUrl can't be split or spelt from alone
 * (its slugs drop hyphens and apostrophes, and some families are several words long).
 * Longer names must win over shorter ones, which `splitChessComName` handles.
 */
const CHESSCOM_FAMILIES = [
  "Queen's Gambit Declined",
  "Queen's Gambit Accepted",
  "Queen's Gambit",
  "Queen's Pawn Opening",
  "Queen's Indian Defense",
  "King's Pawn Opening",
  "King's Indian Defense",
  "King's Indian Attack",
  "King's Gambit Accepted",
  "King's Gambit Declined",
  "King's Gambit",
  "King's Fianchetto Opening",
  "Bishop's Opening",
  "Alekhine's Defense",
  "Petrov's Defense",
  "Owen's Defense",
  "Bird's Opening",
  "Van't Kruijs Opening",
  'Caro-Kann Defense',
  'Nimzo-Indian Defense',
  'Nimzowitsch-Larsen Attack',
  'Neo-Grünfeld Defense',
  'Bogo-Indian Defense',
  'Old Indian Defense',
  'Semi-Slav Defense',
  'Slav Defense',
  'Grünfeld Defense',
  'Réti Opening',
  'Ruy Lopez Opening',
  'Four Knights Game',
  'Three Knights Opening',
  'Two Knights Defense',
  'Center Game',
  'Danish Gambit',
  'Scotch Game',
  'Vienna Game',
  'Italian Game',
  'Philidor Defense',
  'Pirc Defense',
  'Modern Defense',
  'Scandinavian Defense',
  'Sicilian Defense',
  'French Defense',
  'Dutch Defense',
  'English Opening',
  'Indian Game',
  'London System',
  'Colle System',
  'Trompowsky Attack',
  'Torre Attack',
  'Tarrasch Defense',
  'Catalan Opening',
  'Benoni Defense',
  'Benko Gambit',
  'Budapest Gambit',
  'Englund Gambit',
  'Ponziani Opening',
  'Polish Opening',
  'Zukertort Opening',
  'Mieses Opening',
  'Elephant Gambit',
  'Latvian Gambit',
  'Nimzowitsch Defense',
  'Hippopotamus Defense',
  'Grob Opening',
  'Saragossa Opening',
  'Ware Opening',
  'Anderssen Opening',
  'Clemenz Opening',
  'Amar Opening',
  'Barnes Opening',
  'Kadas Opening',
]
const FAMILY_BY_KEY = new Map<string, { family: string; variation?: string }>([
  ...CHESSCOM_FAMILIES.map((family) => [nameKey(family), { family }] as const),
  // Chess.com names a few lines as families of their own; they belong to a larger family.
  ['alapin sicilian defense', { family: 'Sicilian Defense', variation: 'Alapin Variation' }],
  ['closed sicilian defense', { family: 'Sicilian Defense', variation: 'Closed' }],
  ['magnus sicilian', { family: 'Sicilian Defense', variation: 'Magnus Sicilian' }],
  ['giuoco piano game', { family: 'Italian Game', variation: 'Giuoco Piano' }],
  ['van t kruijs opening', { family: "Van't Kruijs Opening" }],
])

/** Words that end a family name when it isn't in the list above, e.g. "Rat Defense". */
const FAMILY_ENDINGS = new Set(['opening', 'defense', 'defence', 'game', 'gambit', 'attack', 'system', 'countergambit'])

/** Chess.com slugs drop apostrophes; put back the common ones. */
const APOSTROPHES: Record<string, string> = {
  queens: "Queen's",
  kings: "King's",
  bishops: "Bishop's",
  alekhines: "Alekhine's",
  petrovs: "Petrov's",
  owens: "Owen's",
  birds: "Bird's",
  larsens: "Larsen's",
}

/** Restores apostrophes and move numbers, e.g. "Kings Indian Attack with 1 e4" → "King's … with 1.e4". */
const tidyWords = (words: string[]) =>
  words
    .map((w) => APOSTROPHES[w.toLowerCase()] ?? w)
    .join(' ')
    .replace(/\bwith (\d+) ([a-hNBRQKO]\S*)/g, 'with $1.$2')

/** Splits a Chess.com opening name (from its ECOUrl) into a family and the rest. */
export function splitChessComName(name: string): { family: string; variation: string | null } {
  const words = name.split(/\s+/).filter(Boolean)
  // The longest known family the name starts with.
  for (let n = Math.min(words.length, 5); n >= 1; n--) {
    const known = FAMILY_BY_KEY.get(nameKey(words.slice(0, n).join(' ')))
    if (known) {
      const rest = [...(known.variation ? [known.variation] : []), ...words.slice(n)]
      return { family: known.family, variation: rest.length ? tidyWords(rest) : null }
    }
  }
  const end = words.findIndex((w) => FAMILY_ENDINGS.has(w.toLowerCase()))
  const cut = end === -1 ? words.length : end + 1
  const rest = words.slice(cut)
  return { family: tidyWords(words.slice(0, cut)), variation: rest.length ? tidyWords(rest) : null }
}

/**
 * Lichess names are "Family: Variation, Subvariation". Only the first level of variation
 * is kept, so lines group into a manageable number of rows.
 */
export function splitLichessName(name: string): { family: string; variation: string | null } {
  const [family, rest] = name.split(/:\s*/, 2)
  const variation = rest?.split(/,\s*/)[0]?.trim()
  return { family: family.trim(), variation: variation || null }
}

export const UNKNOWN_OPENING = 'Unknown opening'
export const NO_VARIATION = 'No named variation'

export function openingFamily(game: Game): { family: string; variation: string } {
  const name = game.opening.name?.trim()
  if (!name) return { family: UNKNOWN_OPENING, variation: NO_VARIATION }
  const { family, variation } = game.platform === 'lichess' ? splitLichessName(name) : splitChessComName(name)
  return { family, variation: variation ?? NO_VARIATION }
}

/* ------------------------------------------------------------------------------------------------
 * Statistics
 * ---------------------------------------------------------------------------------------------- */

/**
 * 95% Wilson interval for a score (points per game). Draws count as half a point, and a score
 * with draws varies less than a win/loss proportion, so the interval is slightly conservative.
 */
export function scoreInterval(score: number, n: number, z = 1.96): { low: number; high: number } {
  if (n === 0) return { low: 0, high: 1 }
  const z2 = z * z
  const centre = (score + z2 / (2 * n)) / (1 + z2 / n)
  const half = (z / (1 + z2 / n)) * Math.sqrt((score * (1 - score)) / n + z2 / (4 * n * n))
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) }
}

/**
 * The rating at which the expected score against these opponents equals the points scored.
 * A perfect or zero score has no finite answer, so it counts as half a point less (or more),
 * a common convention. Null with no games.
 */
export function performanceRating(games: Pick<Game, 'opponentRating' | 'outcome'>[]): number | null {
  const n = games.length
  if (n === 0) return null
  const scored = games.reduce((sum, g) => sum + points(g.outcome), 0)
  const target = Math.min(Math.max(scored, 0.5), n - 0.5)
  // Less than half a point to work with (one game): the convention can't apply.
  if (n === 1) {
    return games[0].opponentRating + (games[0].outcome === 'win' ? 400 : games[0].outcome === 'loss' ? -400 : 0)
  }
  let low = -1000
  let high = 5000
  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2
    const expected = games.reduce((sum, g) => sum + expectedScore(mid, g.opponentRating), 0)
    if (expected < target) low = mid
    else high = mid
  }
  return Math.round((low + high) / 2)
}

export interface Reply {
  /** The opponent's move, in SAN. */
  move: string
  record: Record3
}

export interface Replies {
  /** The moves before the replies, in SAN, from the start of the game. */
  line: string[]
  /** Most played first. */
  replies: Reply[]
}

/**
 * The opponent's replies at the first point where they really vary: the first opponent move
 * where no single reply is played in at least 80% of the games still on the line. Where the
 * player is to move, their most common choice is followed, so the replies are always to one
 * position. Null when the games never vary (e.g. a single game).
 */
export function opponentReplies(games: Game[], colour: Colour, limit = 4): Replies | null {
  if (games.length === 0) return null
  const line: string[] = []
  let following = games
  const myTurn = (ply: number) => (ply % 2 === 0) === (colour === 'white')

  for (let ply = 0; ply < 24; ply++) {
    const counts = countMoves(following, ply)
    const [top] = counts
    if (!top) return null
    const nearlyAlways = top[1].length >= following.length * 0.8
    if (!myTurn(ply) && !nearlyAlways) {
      return {
        line,
        replies: counts.slice(0, limit).map(([move, gs]) => ({ move, record: record(gs) })),
      }
    }
    line.push(top[0])
    following = top[1]
  }
  return null
}

/** Moves played at `ply`, most common first, with the games that played them. */
function countMoves(games: Game[], ply: number): [string, Game[]][] {
  const byMove = new Map<string, Game[]>()
  for (const g of games) {
    const move = g.moves[ply]
    if (move === undefined) continue
    const list = byMove.get(move)
    if (list) list.push(g)
    else byMove.set(move, [g])
  }
  return [...byMove].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
}

export interface OpeningStats {
  name: string
  record: Record3
  /** 90% interval for the score (CLEAR_Z). */
  interval: { low: number; high: number }
  performance: number | null
  /** Newest first. */
  games: Game[]
  /** The moves most of these games share from the start (at least half of them), up to 8 plies. */
  line: string[]
}

export interface OpeningFamily extends OpeningStats {
  /** Most played first. */
  variations: OpeningStats[]
  replies: Replies | null
}

export interface Repertoire {
  colour: Colour
  total: Record3
  /** Most played first. */
  families: OpeningFamily[]
}

function stats(name: string, games: Game[]): OpeningStats {
  const r = record(games)
  return {
    name,
    record: r,
    interval: scoreInterval(r.score, r.games, CLEAR_Z),
    performance: performanceRating(games),
    games,
    line: commonLine(games),
  }
}

/**
 * The moves most of the games share from the start: follows the most played move while at least
 * half of all the games are still on it, up to `maxPlies`. Gives games the platform didn't name
 * a line to show instead.
 */
export function commonLine(games: Pick<Game, 'moves'>[], maxPlies = 8): string[] {
  const line: string[] = []
  let following = games
  for (let ply = 0; ply < maxPlies; ply++) {
    const counts = new Map<string, Pick<Game, 'moves'>[]>()
    for (const g of following) {
      const m = g.moves[ply]
      if (m) counts.set(m, [...(counts.get(m) ?? []), g])
    }
    const top = [...counts].sort((a, b) => b[1].length - a[1].length)[0]
    if (!top || top[1].length * 2 < games.length) break
    line.push(top[0])
    following = top[1]
  }
  return line
}

const byGames = (a: OpeningStats, b: OpeningStats) =>
  b.record.games - a.record.games || a.name.localeCompare(b.name)

/** The player's openings with one colour, grouped by family and variation. `games` newest first. */
export function repertoire(games: Game[], colour: Colour): Repertoire {
  const mine = games.filter((g) => g.colour === colour)
  const families = new Map<string, Map<string, Game[]>>()
  for (const g of mine) {
    const { family, variation } = openingFamily(g)
    const variations = families.get(family) ?? new Map<string, Game[]>()
    families.set(family, variations)
    const list = variations.get(variation)
    if (list) list.push(g)
    else variations.set(variation, [g])
  }

  const result: OpeningFamily[] = [...families].map(([family, variations]) => {
    const all = [...variations.values()].flat().sort((a, b) => b.endedAt - a.endedAt)
    return {
      ...stats(family, all),
      variations: [...variations].map(([name, gs]) => stats(name, gs)).sort(byGames),
      replies: opponentReplies(all, colour),
    }
  })
  result.sort((a, b) => {
    // Unknown openings go last, however many there are.
    if ((a.name === UNKNOWN_OPENING) !== (b.name === UNKNOWN_OPENING)) return a.name === UNKNOWN_OPENING ? 1 : -1
    return byGames(a, b)
  })
  return { colour, total: record(mine), families: result }
}

/** Writes a line of SAN moves with move numbers, e.g. "1.e4 c6 2.d4". */
export function formatLine(moves: string[]): string {
  return moves.map((m, i) => (i % 2 === 0 ? `${i / 2 + 1}.${m}` : m)).join(' ')
}

/** The move number prefix for the ply after `line`, e.g. "2." for White's or "2…" for Black's. */
export function nextMovePrefix(line: string[]): string {
  const ply = line.length
  return ply % 2 === 0 ? `${ply / 2 + 1}.` : `${(ply + 1) / 2}…`
}

export type OpeningLean = 'above' | 'slightly-above' | 'level' | 'slightly-below' | 'below' | 'few'

/** A lean needs at least this many games and a gap of at least this many score points. */
export const LEAN_MIN_GAMES = 5
export const LEAN_MIN_GAP = 0.05

/** A slight lean needs |z| ≥ LEAN_Z, the Skills and Behaviour pages' threshold. */
export { LEAN_Z }

/**
 * How an opening's score compares with the expected score. Clear when the 90% interval leaves out
 * the expected score. Slight when a z-test on the points per game (draws counted as half) gives
 * |z| ≥ 1, the gap is at least 5 points and there are 5 or more games. 'few' below 5 games.
 */
export function openingLean(r: Pick<Record3, 'games' | 'wins' | 'draws' | 'losses' | 'score' | 'expected'>): OpeningLean {
  if (r.games === 0) return 'few'
  const wide = scoreInterval(r.score, r.games, CLEAR_Z)
  if (wide.low > r.expected) return 'above'
  if (wide.high < r.expected) return 'below'
  if (r.games < LEAN_MIN_GAMES) return 'few'
  const gap = r.score - r.expected
  if (Math.abs(gap) < LEAN_MIN_GAP) return 'level'
  const p = r.score
  const variance = (r.wins * (1 - p) ** 2 + r.draws * (0.5 - p) ** 2 + r.losses * p ** 2) / r.games
  // An all-wins or all-losses record has no spread: give it a quarter point's, the binomial floor.
  const se = Math.sqrt(Math.max(variance, 0.25 / r.games) / r.games)
  if (Math.abs(gap) / se < LEAN_Z) return 'level'
  return gap > 0 ? 'slightly-above' : 'slightly-below'
}
