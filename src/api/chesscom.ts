import { Chess } from 'chess.js'
import type { Colour, FetchedGames, Game, Outcome, Profile, TimeClass } from '../types/game'
import { checkResponse, fetchPolitely, type FetchFn } from './errors'

const BASE = 'https://api.chess.com/pub/player'

interface ChessComPlayer {
  username: string
  rating: number
  result: string
}

export interface ChessComGame {
  url: string
  uuid?: string
  pgn?: string
  time_control: string
  time_class: string
  rated: boolean
  end_time: number
  rules: string
  white: ChessComPlayer
  black: ChessComPlayer
}

const DRAW_RESULTS = new Set([
  'agreed',
  'repetition',
  'stalemate',
  'insufficient',
  '50move',
  'timevsinsufficient',
])

function toOutcome(result: string): Outcome {
  if (result === 'win') return 'win'
  if (DRAW_RESULTS.has(result)) return 'draw'
  return 'loss'
}

/** "600" → 600s + 0, "180+2" → 180s + 2. Returns null for daily ("1/86400") controls. */
export function parseTimeControl(tc: string): { initial: number; increment: number } | null {
  const m = /^(\d+)(?:\+(\d+))?$/.exec(tc)
  if (!m) return null
  return { initial: Number(m[1]), increment: Number(m[2] ?? 0) }
}

/** "0:09:58.7" → 598.7 seconds. */
function clockToSeconds(clk: string): number {
  return clk.split(':').reduce((total, part) => total * 60 + Number(part), 0)
}

function pgnHeader(pgn: string, name: string): string | null {
  const m = new RegExp(`\\[${name} "([^"]*)"\\]`).exec(pgn)
  return m ? m[1] : null
}

/** Opening name from the ECOUrl header, e.g. ".../openings/Caro-Kann-Defense-Advance-Variation-3...Bf5". */
export function openingNameFromUrl(url: string | null): string | null {
  if (!url) return null
  const slug = url.split('/openings/')[1]
  if (!slug) return null
  // Drop the move-sequence tail (e.g. "-3...Bf5", "-4.Nf3", "...5.Nf3" or "...Qc7") and turn dashes into spaces.
  const name = slug.replace(/(?:-\d+\.{1,3}|\.{3}).*$/, '').replace(/-/g, ' ').trim()
  return name && name !== 'Undefined' ? name : null
}

export function parsePgn(pgn: string): { moves: string[]; clocks: number[] | null } {
  const chess = new Chess()
  chess.loadPgn(pgn)
  const moves = chess.history()
  const clocks = [...pgn.matchAll(/\[%clk ([\d:.]+)\]/g)].map((m) => clockToSeconds(m[1]))
  return { moves, clocks: clocks.length === moves.length ? clocks : null }
}

/** Converts one Chess.com game to a Game, or returns null if BoostElo doesn't analyse it. */
export function normaliseChessComGame(raw: ChessComGame, username: string): Game | null {
  if (raw.rules !== 'chess') return null
  if (raw.time_class !== 'rapid' && raw.time_class !== 'blitz') return null
  if (!raw.pgn) return null
  const timeControl = parseTimeControl(raw.time_control)
  if (!timeControl) return null

  const name = username.toLowerCase()
  let colour: Colour
  if (raw.white.username.toLowerCase() === name) colour = 'white'
  else if (raw.black.username.toLowerCase() === name) colour = 'black'
  else return null

  const me = raw[colour]
  const opponent = raw[colour === 'white' ? 'black' : 'white']
  const { moves, clocks } = parsePgn(raw.pgn)
  const outcome = toOutcome(me.result)

  return {
    id: `chesscom:${raw.uuid ?? raw.url}`,
    platform: 'chesscom',
    url: raw.url,
    timeClass: raw.time_class,
    rated: raw.rated,
    endedAt: raw.end_time * 1000,
    colour,
    outcome,
    // A win's cause ("resigned", "timeout") is recorded on the loser's side.
    termination: outcome === 'win' ? opponent.result : me.result,
    // Chess.com only reports ratings after the game; fillPreGameRatings sets playerRating properly.
    playerRating: me.rating,
    ratingAfter: me.rating,
    opponentRating: opponent.rating,
    opponentName: opponent.username,
    timeControl,
    opening: {
      eco: pgnHeader(raw.pgn, 'ECO'),
      name: openingNameFromUrl(pgnHeader(raw.pgn, 'ECOUrl')),
    },
    moves,
    clocks,
    evals: null,
  }
}

/**
 * Chess.com gives each game's rating after it finished. A game's starting rating is the
 * rating after the player's previous game in the same time class. Games must be newest first;
 * the oldest game of each class keeps its after-rating, as there is nothing earlier to use.
 */
export function fillPreGameRatings(games: Game[]): Game[] {
  const lastAfter = new Map<string, number>()
  const filled = games.slice().reverse().map((g) => {
    const before = lastAfter.get(g.timeClass)
    lastAfter.set(g.timeClass, g.ratingAfter)
    return before === undefined ? g : { ...g, playerRating: before }
  })
  return filled.reverse()
}

export interface FetchOptions {
  /** Only the newest N monthly archives. Default: all of them. */
  maxMonths?: number
  /** Stop once at least this many games are collected, and keep only the newest this many. */
  maxGames?: number
  /** Only this game type. Default: rapid and blitz. */
  timeClass?: TimeClass
  /** Only games against this player: reads only the months both played in. */
  vs?: string
  signal?: AbortSignal
  fetchFn?: FetchFn
  /** Called after each monthly archive with months fetched, total months and games collected so far. */
  onProgress?: (done: number, total: number, games: number) => void
}

/** "2024/03" from a monthly archive URL. */
const monthOf = (url: string) => url.split('/').slice(-2).join('/')

/**
 * Fetches a player's rapid and blitz games, newest month first.
 * Requests run one at a time, as Chess.com asks of API clients.
 */
export async function fetchChessComGames(username: string, opts: FetchOptions = {}): Promise<FetchedGames> {
  const fetchFn = opts.fetchFn ?? fetch
  const user = encodeURIComponent(username.trim().toLowerCase())
  const archivesUrl = `${BASE}/${user}/games/archives`

  const res = await fetchPolitely(fetchFn, archivesUrl, { signal: opts.signal }, { site: 'Chess.com', waitMs: 10_000 })
  checkResponse(res, archivesUrl, username)
  const { archives } = (await res.json()) as { archives: string[] }

  let months = archives.slice().reverse().slice(0, opts.maxMonths ?? archives.length)
  const vs = opts.vs?.trim().toLowerCase()
  if (vs) {
    // Chess.com has no head-to-head search, so only the months both players have games in are read.
    const theirUrl = `${BASE}/${encodeURIComponent(vs)}/games/archives`
    const theirRes = await fetchPolitely(fetchFn, theirUrl, { signal: opts.signal }, { site: 'Chess.com', waitMs: 10_000 })
    checkResponse(theirRes, theirUrl, opts.vs!)
    const theirs = new Set(((await theirRes.json()) as { archives: string[] }).archives.map(monthOf))
    months = months.filter((m) => theirs.has(monthOf(m)))
  }
  const games: Game[] = []
  let complete = vs ? true : months.length === archives.length
  for (const [i, monthUrl] of months.entries()) {
    const monthRes = await fetchPolitely(fetchFn, monthUrl, { signal: opts.signal }, { site: 'Chess.com', waitMs: 10_000 })
    checkResponse(monthRes, monthUrl, username)
    const data = (await monthRes.json()) as { games: ChessComGame[] }
    for (const raw of data.games) {
      const game = normaliseChessComGame(raw, username)
      if (game && (!opts.timeClass || game.timeClass === opts.timeClass) && (!vs || game.opponentName.toLowerCase() === vs)) {
        games.push(game)
      }
    }
    opts.onProgress?.(i + 1, months.length, games.length)
    if (opts.maxGames !== undefined && games.length >= opts.maxGames) {
      complete = i === months.length - 1 && complete && games.length === opts.maxGames
      break
    }
  }
  const newest = games.sort((a, b) => b.endedAt - a.endedAt)
  return {
    games: fillPreGameRatings(opts.maxGames === undefined ? newest : newest.slice(0, opts.maxGames)),
    complete,
  }
}

interface ChessComStats {
  last?: { rating: number }
  best?: { rating: number }
  record?: { win: number; loss: number; draw: number }
}

/** Game totals and ratings per game type, from two small requests. */
export async function fetchChessComProfile(
  username: string,
  opts: { signal?: AbortSignal; fetchFn?: FetchFn } = {},
): Promise<Profile> {
  const fetchFn = opts.fetchFn ?? fetch
  const user = encodeURIComponent(username.trim().toLowerCase())
  const profileUrl = `${BASE}/${user}`
  const statsUrl = `${BASE}/${user}/stats`

  const profileRes = await fetchPolitely(fetchFn, profileUrl, { signal: opts.signal }, { site: 'Chess.com', waitMs: 10_000 })
  checkResponse(profileRes, profileUrl, username)
  const profile = (await profileRes.json()) as { username?: string; url?: string }
  const statsRes = await fetchPolitely(fetchFn, statsUrl, { signal: opts.signal }, { site: 'Chess.com', waitMs: 10_000 })
  checkResponse(statsRes, statsUrl, username)
  const stats = (await statsRes.json()) as Record<string, ChessComStats | undefined>

  const mode = (s: ChessComStats | undefined) => ({
    games: s?.record ? s.record.win + s.record.loss + s.record.draw : 0,
    rating: s?.last?.rating ?? null,
    best: s?.best?.rating ?? null,
  })
  // The profile URL keeps the player's own capitalisation; the username field is lower case.
  const shown = profile.url?.split('/member/')[1] ?? profile.username ?? username
  return { username: decodeURIComponent(shown), modes: { rapid: mode(stats.chess_rapid), blitz: mode(stats.chess_blitz) } }
}
