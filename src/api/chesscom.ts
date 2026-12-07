import { Chess } from 'chess.js'
import type { Colour, Game, Outcome } from '../types/game'
import { checkResponse, type FetchFn } from './errors'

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
  // Drop the move-sequence tail (e.g. "-3...Bf5" or "-4.Nf3") and turn dashes into spaces.
  const name = slug.replace(/-\d+\.{1,3}.*$/, '').replace(/-/g, ' ').trim()
  return name || null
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
    playerRating: me.rating,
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

export interface FetchOptions {
  /** Only the newest N monthly archives. Default: all of them. */
  maxMonths?: number
  signal?: AbortSignal
  fetchFn?: FetchFn
  /** Called after each monthly archive, so the UI can show progress. */
  onProgress?: (done: number, total: number) => void
}

/**
 * Fetches a player's rapid and blitz games, newest month first.
 * Requests run one at a time, as Chess.com asks of API clients.
 */
export async function fetchChessComGames(username: string, opts: FetchOptions = {}): Promise<Game[]> {
  const fetchFn = opts.fetchFn ?? fetch
  const user = encodeURIComponent(username.trim().toLowerCase())
  const archivesUrl = `${BASE}/${user}/games/archives`

  const res = await fetchFn(archivesUrl, { signal: opts.signal })
  checkResponse(res, archivesUrl, username)
  const { archives } = (await res.json()) as { archives: string[] }

  const months = archives.slice().reverse().slice(0, opts.maxMonths ?? archives.length)
  const games: Game[] = []
  for (const [i, monthUrl] of months.entries()) {
    const monthRes = await fetchFn(monthUrl, { signal: opts.signal })
    checkResponse(monthRes, monthUrl, username)
    const data = (await monthRes.json()) as { games: ChessComGame[] }
    for (const raw of data.games) {
      const game = normaliseChessComGame(raw, username)
      if (game) games.push(game)
    }
    opts.onProgress?.(i + 1, months.length)
  }
  return games.sort((a, b) => b.endedAt - a.endedAt)
}
