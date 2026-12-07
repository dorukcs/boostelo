import { useEffect, useState } from 'react'
import type { Platform, TimeClass } from '../types/game'

export type Route =
  | { page: 'home' }
  | { page: 'dashboard'; platform: Platform; username: string; mode: TimeClass | null }

const PLATFORMS: Platform[] = ['chesscom', 'lichess']

export function parseRoute(pathname: string, search: string): Route {
  const [platform, username] = pathname.split('/').filter(Boolean)
  if (PLATFORMS.includes(platform as Platform) && username) {
    const mode = new URLSearchParams(search).get('mode')
    return {
      page: 'dashboard',
      platform: platform as Platform,
      username: decodeURIComponent(username),
      mode: mode === 'rapid' || mode === 'blitz' ? mode : null,
    }
  }
  return { page: 'home' }
}

export function dashboardPath(platform: Platform, username: string, mode?: TimeClass | null): string {
  const path = `/${platform}/${encodeURIComponent(username)}`
  return mode ? `${path}?mode=${mode}` : path
}

/** Changes the URL without reloading. `replace` keeps the back button from collecting every toggle. */
export function navigate(path: string, { replace = false } = {}): void {
  if (replace) history.replaceState(null, '', path)
  else history.pushState(null, '', path)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

export function useRoute(): Route {
  const read = () => parseRoute(location.pathname, location.search)
  const [route, setRoute] = useState(read)
  useEffect(() => {
    const onChange = () => setRoute(read())
    window.addEventListener('popstate', onChange)
    return () => window.removeEventListener('popstate', onChange)
  }, [])
  return route
}
