import type { Colour, Eval, Game, Outcome } from '../types/game'
import { checkResponse, type FetchFn } from './errors'

const BASE = 'https://lichess.org/api/games/user'

interface LichessPlayer {
  user?: { name: string; id: string }
  rating?: number
}

export interface LichessGame {
  id: string
  rated: boolean
  variant: string
  speed: string
  lastMoveAt: number
  status: string
  players: { white: LichessPlayer; black: LichessPlayer }
  winner?: Colour
  opening?: { eco: string; name: string }
  moves?: string
  clock?: { initial: number; increment: number }
  /** Centiseconds left after each ply. */
  clocks?: number[]
  analysis?: { eval?: number; mate?: number }[]
}

/** Statuses for games that never really happened. */
const UNPLAYED = new Set(['created', 'started', 'aborted', 'noStart'])

function toOutcome(winner: Colour | undefined, colour: Colour): Outcome {
  if (!winner) return 'draw'
  return winner === colour ? 'win' : 'loss'
}

function toEvals(analysis: LichessGame['analysis'], plies: number): Eval[] | null {
  if (!analysis || analysis.length !== plies) return null
  const evals: Eval[] = []
  for (const a of analysis) {
    if (a.mate !== undefined) evals.push({ mate: a.mate })
    else if (a.eval !== undefined) evals.push({ cp: a.eval })
    else return null
  }
  return evals
}

/** Converts one Lichess game to a Game, or returns null if BoostElo doesn't analyse it. */
export function normaliseLichessGame(raw: LichessGame, username: string): Game | null {
  if (raw.variant !== 'standard') return null
  if (raw.speed !== 'rapid' && raw.speed !== 'blitz') return null
  if (UNPLAYED.has(raw.status)) return null
  if (!raw.clock) return null

  const id = username.toLowerCase()
  let colour: Colour
  if (raw.players.white.user?.id === id) colour = 'white'
  else if (raw.players.black.user?.id === id) colour = 'black'
  else return null

  const me = raw.players[colour]
  const opponent = raw.players[colour === 'white' ? 'black' : 'white']
  const moves = raw.moves ? raw.moves.split(' ') : []
  // Games that end without a final move (e.g. resignation) carry one extra trailing clock.
  const clocks =
    raw.clocks && raw.clocks.length >= moves.length
      ? raw.clocks.slice(0, moves.length).map((cs) => cs / 100)
      : null

  return {
    id: `lichess:${raw.id}`,
    platform: 'lichess',
    url: `https://lichess.org/${raw.id}`,
    timeClass: raw.speed,
    rated: raw.rated,
    endedAt: raw.lastMoveAt,
    colour,
    outcome: toOutcome(raw.winner, colour),
    termination: raw.status,
    playerRating: me.rating ?? 0,
    opponentRating: opponent.rating ?? 0,
    // Anonymous opponents have no user object.
    opponentName: opponent.user?.name ?? 'Anonymous',
    timeControl: { initial: raw.clock.initial, increment: raw.clock.increment },
    opening: { eco: raw.opening?.eco ?? null, name: raw.opening?.name ?? null },
    moves,
    clocks,
    evals: toEvals(raw.analysis, moves.length),
  }
}

export interface FetchOptions {
  /** Only the newest N games. Default: all of them. */
  max?: number
  signal?: AbortSignal
  fetchFn?: FetchFn
}

/** Fetches a player's rapid and blitz games, newest first, with clocks, evals and openings. */
export async function fetchLichessGames(username: string, opts: FetchOptions = {}): Promise<Game[]> {
  const fetchFn = opts.fetchFn ?? fetch
  const params = new URLSearchParams({
    perfType: 'rapid,blitz',
    clocks: 'true',
    evals: 'true',
    opening: 'true',
  })
  if (opts.max !== undefined) params.set('max', String(opts.max))
  const url = `${BASE}/${encodeURIComponent(username.trim())}?${params}`

  const res = await fetchFn(url, { headers: { Accept: 'application/x-ndjson' }, signal: opts.signal })
  checkResponse(res, url, username)
  const text = await res.text()

  const games: Game[] = []
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    const game = normaliseLichessGame(JSON.parse(line) as LichessGame, username.trim())
    if (game) games.push(game)
  }
  return games
}
