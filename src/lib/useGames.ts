import { useEffect, useState } from 'react'
import { fetchGames, fetchProfile, type FetchedGames, type FetchProgress } from '../api'
import type { Platform, Profile, TimeClass } from '../types/game'
import type { GameCount } from './router'

type Loadable<T> =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | ({ kind: 'ready' } & T)

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong.')

/**
 * Results kept for the session, so switching back to a game type or count already loaded is instant.
 * Keyed by platform, lower-cased username, game type and count.
 */
const gamesCache = new Map<string, FetchedGames>()
const profileCache = new Map<string, Profile>()

export function useProfile(platform: Platform, username: string): Loadable<{ profile: Profile }> {
  const key = `${platform}/${username.toLowerCase()}`
  const [state, setState] = useState<Loadable<{ profile: Profile }>>({ kind: 'loading' })

  useEffect(() => {
    if (profileCache.has(key)) return
    const controller = new AbortController()
    fetchProfile(platform, username, controller.signal).then(
      (profile) => {
        profileCache.set(key, profile)
        setState({ kind: 'ready', profile })
      },
      (err: unknown) => {
        if (!controller.signal.aborted) setState({ kind: 'error', message: errorMessage(err) })
      },
    )
    return () => controller.abort()
  }, [key, platform, username])

  const cached = profileCache.get(key)
  return cached ? { kind: 'ready', profile: cached } : state
}

/**
 * Puts a saved example player's profile and games in the session caches, so the dashboard shows them
 * without fetching (lib/examples.ts).
 */
export function seedPlayer(platform: Platform, username: string, mode: TimeClass, count: GameCount, profile: Profile, fetched: FetchedGames): void {
  profileCache.set(`${platform}/${username.toLowerCase()}`, profile)
  gamesCache.set(`${platform}/${username.toLowerCase()}/${mode}/${count}`, fetched)
}

export type GamesState =
  | { kind: 'loading'; progress: FetchProgress | null }
  | { kind: 'error'; message: string }
  | ({ kind: 'ready' } & FetchedGames)

/** One game type's newest `count` games, fetched once per session. Pass mode null to wait. */
export function useGames(
  platform: Platform,
  username: string,
  mode: TimeClass | null,
  count: GameCount,
): GamesState {
  const key = `${platform}/${username.toLowerCase()}/${mode}/${count}`
  const [state, setState] = useState<{ key: string; value: GamesState }>({
    key,
    value: { kind: 'loading', progress: null },
  })

  useEffect(() => {
    if (!mode || gamesCache.has(key)) return
    const controller = new AbortController()
    fetchGames(platform, username, {
      timeClass: mode,
      limit: count === 'all' ? undefined : count,
      signal: controller.signal,
      onProgress: (progress) => setState({ key, value: { kind: 'loading', progress } }),
    }).then(
      (result) => {
        gamesCache.set(key, result)
        setState({ key, value: { kind: 'ready', ...result } })
      },
      (err: unknown) => {
        if (!controller.signal.aborted) setState({ key, value: { kind: 'error', message: errorMessage(err) } })
      },
    )
    return () => controller.abort()
  }, [key, platform, username, mode, count])

  const cached = gamesCache.get(key)
  if (cached) return { kind: 'ready', ...cached }
  // Ignore state left over from a previous game type or count.
  return state.key === key ? state.value : { kind: 'loading', progress: null }
}
