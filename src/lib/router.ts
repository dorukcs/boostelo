import { useEffect, useState } from 'react'
import type { Platform, TimeClass } from '../types/game'

/** How many recent games to analyse: a number, or the whole history. */
export type GameCount = number | 'all'
export const GAME_COUNTS: GameCount[] = [50, 100, 250, 500, 1000, 'all']
export const DEFAULT_COUNT: GameCount = 250
/** Comparing two players analyses both, so it starts with fewer games each. */
export const COMPARE_DEFAULT_COUNT: GameCount = 100

/** The dashboard's pages. The overview has no path segment, so older links still open it. */
export type View = 'overview' | 'path' | 'skills' | 'behaviour' | 'puzzles' | 'openings' | 'analysis'
export const VIEWS: View[] = ['overview', 'analysis', 'openings', 'behaviour', 'skills', 'path', 'puzzles']
/** Old page names that still open the page they became. */
const VIEW_ALIASES = new Map<string, View>([['weaknesses', 'skills'], ['road', 'path']])

export interface PlayerRef {
  platform: Platform
  username: string
}

export type Route =
  | { page: 'home' }
  | { page: 'privacy' }
  /** A saved example player's dashboard: /example/<slug>[/<view>]. */
  | { page: 'example'; slug: string; view: View }
  | { page: 'compare'; a: PlayerRef; b: PlayerRef; mode: TimeClass | null; count: GameCount }
  | {
      page: 'dashboard'
      platform: Platform
      username: string
      view: View
      mode: TimeClass | null
      count: GameCount
    }

const PLATFORMS: Platform[] = ['chesscom', 'lichess']

function parseCount(value: string | null, fallback = DEFAULT_COUNT): GameCount {
  if (value === 'all') return 'all'
  const n = Number(value)
  return GAME_COUNTS.includes(n) ? n : fallback
}

export function parseRoute(pathname: string, search: string): Route {
  const [platform, username, view, platformB, usernameB] = pathname.split('/').filter(Boolean)
  if (platform === 'privacy' && !username) return { page: 'privacy' }
  if (platform === 'example' && username && /^[a-z0-9-]+$/.test(username)) {
    // The page is the third segment, like a player's dashboard.
    return { page: 'example', slug: username, view: VIEWS.includes(view as View) ? (view as View) : (VIEW_ALIASES.get(view) ?? 'overview') }
  }
  // /lichess/alice/compare/chesscom/bob: two players, either platform.
  if (
    view === 'compare' &&
    PLATFORMS.includes(platform as Platform) &&
    PLATFORMS.includes(platformB as Platform) &&
    username &&
    usernameB
  ) {
    const params = new URLSearchParams(search)
    const mode = params.get('mode')
    return {
      page: 'compare',
      a: { platform: platform as Platform, username: decodeURIComponent(username) },
      b: { platform: platformB as Platform, username: decodeURIComponent(usernameB) },
      mode: mode === 'rapid' || mode === 'blitz' ? mode : null,
      count: parseCount(params.get('games'), COMPARE_DEFAULT_COUNT),
    }
  }
  if (PLATFORMS.includes(platform as Platform) && username) {
    const params = new URLSearchParams(search)
    const mode = params.get('mode')
    return {
      page: 'dashboard',
      platform: platform as Platform,
      username: decodeURIComponent(username),
      view: VIEWS.includes(view as View) ? (view as View) : (VIEW_ALIASES.get(view) ?? 'overview'),
      mode: mode === 'rapid' || mode === 'blitz' ? mode : null,
      count: parseCount(params.get('games')),
    }
  }
  return { page: 'home' }
}

export function dashboardPath(
  platform: Platform,
  username: string,
  { view, mode, count }: { view?: View; mode?: TimeClass | null; count?: GameCount } = {},
): string {
  const params = new URLSearchParams()
  if (mode) params.set('mode', mode)
  if (count !== undefined && count !== DEFAULT_COUNT) params.set('games', String(count))
  const query = params.toString()
  const page = view && view !== 'overview' ? `/${view}` : ''
  return `/${platform}/${encodeURIComponent(username)}${page}${query ? `?${query}` : ''}`
}

/** A saved example's dashboard page. */
export function examplePath(slug: string, view: View = 'overview'): string {
  return `/example/${slug}${view === 'overview' ? '' : `/${view}`}`
}

export function comparePath(a: PlayerRef, b: PlayerRef, { mode, count }: { mode?: TimeClass | null; count?: GameCount } = {}): string {
  const params = new URLSearchParams()
  if (mode) params.set('mode', mode)
  if (count !== undefined && count !== COMPARE_DEFAULT_COUNT) params.set('games', String(count))
  const query = params.toString()
  const one = (p: PlayerRef) => `${p.platform}/${encodeURIComponent(p.username)}`
  return `/${one(a)}/compare/${one(b)}${query ? `?${query}` : ''}`
}

/** A plain left click on an in-app link: navigate without reloading. Other clicks (new tab) pass through. */
export function followLink(e: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; button: number; preventDefault: () => void }, href: string): void {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
  e.preventDefault()
  navigate(href)
  window.scrollTo(0, 0)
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
