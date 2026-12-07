import type { FetchedGames, Game, Platform, TimeClass } from '../types/game'
import { fetchChessComGames } from './chesscom'
import { fetchLichessGames } from './lichess'

export type { FetchedGames } from '../types/game'
export { PlayerNotFoundError, RateLimitError, ApiError } from './errors'

export interface FetchGamesOptions {
  /** Newest this many games only. Default: the whole history. */
  limit?: number
  signal?: AbortSignal
  onProgress?: (progress: FetchProgress) => void
}

/** Chess.com reports months fetched out of the total; Lichess only knows how many games have arrived. */
export type FetchProgress =
  | { kind: 'months'; done: number; total: number; games: number }
  | { kind: 'games'; received: number }

/** A player's rapid and blitz games, newest first. */
export function fetchGames(
  platform: Platform,
  username: string,
  opts: FetchGamesOptions = {},
): Promise<FetchedGames> {
  return platform === 'chesscom'
    ? fetchChessComGames(username, {
        maxGames: opts.limit,
        signal: opts.signal,
        onProgress: (done, total, games) => opts.onProgress?.({ kind: 'months', done, total, games }),
      })
    : fetchLichessGames(username, {
        max: opts.limit,
        signal: opts.signal,
        onProgress: (received) => opts.onProgress?.({ kind: 'games', received }),
      })
}

/** Drops duplicate ids, keeping the first, so re-fetching overlapping ranges is safe. */
export function dedupe(games: Game[]): Game[] {
  const seen = new Set<string>()
  return games.filter((g) => (seen.has(g.id) ? false : (seen.add(g.id), true)))
}

export function byTimeClass(games: Game[]): Record<TimeClass, Game[]> {
  return {
    rapid: games.filter((g) => g.timeClass === 'rapid'),
    blitz: games.filter((g) => g.timeClass === 'blitz'),
  }
}
