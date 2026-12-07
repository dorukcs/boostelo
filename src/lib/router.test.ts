import { describe, expect, it } from 'vitest'
import { dashboardPath, DEFAULT_COUNT, parseRoute } from './router'

describe('parseRoute', () => {
  it('reads platform, username, mode and game count', () => {
    expect(parseRoute('/lichess/Some_User', '?mode=blitz&games=500')).toEqual({
      page: 'dashboard',
      platform: 'lichess',
      username: 'Some_User',
      mode: 'blitz',
      count: 500,
    })
    expect(parseRoute('/lichess/a', '?games=all')).toMatchObject({ count: 'all' })
  })
  it('falls back to defaults for unknown modes and counts', () => {
    expect(parseRoute('/chesscom/abc', '?mode=bullet&games=37')).toMatchObject({ mode: null, count: DEFAULT_COUNT })
  })
  it('falls back home for unknown paths', () => {
    expect(parseRoute('/', '')).toEqual({ page: 'home' })
    expect(parseRoute('/fide/abc', '')).toEqual({ page: 'home' })
    expect(parseRoute('/lichess', '')).toEqual({ page: 'home' })
  })
})

describe('dashboardPath', () => {
  it('round-trips through parseRoute', () => {
    const path = dashboardPath('chesscom', 'a b', { mode: 'rapid', count: 'all' })
    const [p, q] = path.split('?')
    expect(parseRoute(p, `?${q}`)).toMatchObject({ username: 'a b', mode: 'rapid', count: 'all' })
  })
  it('leaves defaults out of the URL', () => {
    expect(dashboardPath('lichess', 'bob', { count: DEFAULT_COUNT })).toBe('/lichess/bob')
  })
})
