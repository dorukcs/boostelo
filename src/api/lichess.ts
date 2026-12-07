import type { Colour, Eval, FetchedGames, Game, Outcome, Profile, TimeClass } from '../types/game'
import { checkResponse, fetchPolitely, NetworkError, type FetchFn } from './errors'

const BASE = 'https://lichess.org/api/games/user'

interface LichessPlayer {
  user?: { name: string; id: string }
  rating?: number
  ratingDiff?: number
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
  analysis?: { eval?: number; mate?: number; best?: string }[]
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

  const evals = toEvals(raw.analysis, moves.length)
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
    ratingAfter: (me.rating ?? 0) + (me.ratingDiff ?? 0),
    opponentRating: opponent.rating ?? 0,
    // Anonymous opponents have no user object.
    opponentName: opponent.user?.name ?? 'Anonymous',
    timeControl: { initial: raw.clock.initial, increment: raw.clock.increment },
    opening: { eco: raw.opening?.eco ?? null, name: raw.opening?.name ?? null },
    moves,
    clocks,
    evals,
    bestMoves: evals && raw.analysis ? raw.analysis.map((a) => a.best ?? null) : null,
  }
}

export interface FetchOptions {
  /** Only the newest N games. Default: all of them. */
  max?: number
  /** Only this game type. Default: rapid and blitz. */
  timeClass?: TimeClass
  /** Only games against this player. */
  vs?: string
  signal?: AbortSignal
  fetchFn?: FetchFn
  /** Called as games arrive, with the number received so far. */
  onProgress?: (received: number) => void
}

/** Fetches a player's rapid and blitz games, newest first, with clocks, evals and openings. */
export async function fetchLichessGames(username: string, opts: FetchOptions = {}): Promise<FetchedGames> {
  const fetchFn = opts.fetchFn ?? fetch
  const params = new URLSearchParams({
    perfType: opts.timeClass ?? 'rapid,blitz',
    clocks: 'true',
    evals: 'true',
    opening: 'true',
  })
  // Lichess counts games we then drop (aborted, no clock) towards `max`, so ask for a few extra.
  const ask = opts.max === undefined ? undefined : Math.ceil(opts.max * 1.05) + 5
  if (ask !== undefined) params.set('max', String(ask))
  if (opts.vs) params.set('vs', opts.vs.trim())
  const url = `${BASE}/${encodeURIComponent(username.trim())}?${params}`

  const res = await fetchPolitely(fetchFn, url, { headers: { Accept: 'application/x-ndjson' }, signal: opts.signal }, { site: 'Lichess' })
  checkResponse(res, url, username)

  const games: Game[] = []
  let received = 0
  const onLine = (line: string) => {
    if (!line.trim()) return
    received++
    const game = normaliseLichessGame(JSON.parse(line) as LichessGame, username.trim())
    if (game) games.push(game)
  }

  // Lichess streams about 20 games a second, so read lines as they arrive and report progress.
  if (res.body) {
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
    let buffer = ''
    for (;;) {
      let chunk: ReadableStreamReadResult<string>
      try {
        chunk = await reader.read()
      } catch (err) {
        // The connection dropped mid-download.
        if (opts.signal?.aborted) throw err
        throw new NetworkError('Lichess')
      }
      const { done, value } = chunk
      if (done) break
      buffer += value
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      lines.forEach(onLine)
      opts.onProgress?.(received)
    }
    onLine(buffer)
  } else {
    (await res.text()).split('\n').forEach(onLine)
  }
  const newest = games.sort((a, b) => b.endedAt - a.endedAt)
  return {
    games: opts.max === undefined ? newest : newest.slice(0, opts.max),
    // Fewer games than asked for means Lichess ran out: this is the whole history.
    complete: ask === undefined || received < ask,
  }
}

/** Game totals and ratings per game type, from one small request. */
export async function fetchLichessProfile(
  username: string,
  opts: { signal?: AbortSignal; fetchFn?: FetchFn } = {},
): Promise<Profile> {
  const fetchFn = opts.fetchFn ?? fetch
  const url = `https://lichess.org/api/user/${encodeURIComponent(username.trim())}`
  const res = await fetchPolitely(fetchFn, url, { signal: opts.signal }, { site: 'Lichess' })
  checkResponse(res, url, username)
  const user = (await res.json()) as {
    username: string
    disabled?: boolean
    perfs?: Partial<Record<TimeClass, { games: number; rating: number; prov?: boolean }>>
  }
  const mode = (p: { games: number; rating: number } | undefined) => ({
    games: p?.games ?? 0,
    rating: p && p.games > 0 ? p.rating : null,
    best: null,
  })
  return { username: user.username, modes: { rapid: mode(user.perfs?.rapid), blitz: mode(user.perfs?.blitz) } }
}
