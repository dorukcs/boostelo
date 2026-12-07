import { useEffect, useState } from 'react'
import { fetchGames, type FetchedGames, type FetchProgress } from '../api'
import type { Platform } from '../types/game'

export type GamesState =
  | { kind: 'loading'; progress: FetchProgress | null }
  | { kind: 'error'; message: string }
  | ({ kind: 'ready' } & FetchedGames)

/** The first visit loads this many games, so it takes under a minute even on Lichess. */
export const FIRST_LOAD = 1000

/**
 * Fetches a player's newest games (or all of them when `full`), cancelling if the inputs change.
 * The dashboard is keyed by player, so a new player always starts from the initial loading state.
 */
export function useGames(platform: Platform, username: string, full: boolean): GamesState {
  const [state, setState] = useState<GamesState>({ kind: 'loading', progress: null })

  useEffect(() => {
    const controller = new AbortController()
    fetchGames(platform, username, {
      limit: full ? undefined : FIRST_LOAD,
      signal: controller.signal,
      onProgress: (progress) => setState({ kind: 'loading', progress }),
    }).then(
      (result) => setState({ kind: 'ready', ...result }),
      (err: unknown) => {
        if (controller.signal.aborted) return
        setState({ kind: 'error', message: err instanceof Error ? err.message : 'Something went wrong.' })
      },
    )
    return () => controller.abort()
  }, [platform, username, full])

  return state
}
