import type { Game, Platform, TimeClass } from '../types/game'
import { fetchChessComGames } from './chesscom'
import { fetchLichessGames } from './lichess'

export { PlayerNotFoundError, RateLimitError, ApiError } from './errors'

export function fetchGames(platform: Platform, username: string, signal?: AbortSignal): Promise<Game[]> {
  return platform === 'chesscom'
    ? fetchChessComGames(username, { signal })
    : fetchLichessGames(username, { signal })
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
