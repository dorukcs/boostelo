import { describe, expect, it } from 'vitest'
import { dashboardPath, DEFAULT_COUNT, parseRoute } from './router'

describe('parseRoute', () => {
  it('reads platform, username, mode and game count', () => {
    expect(parseRoute('/lichess/Some_User', '?mode=blitz&games=500')).toEqual({
      page: 'dashboard',
      platform: 'lichess',
      username: 'Some_User',
      view: 'overview',
      mode: 'blitz',
      count: 500,
    })
    expect(parseRoute('/lichess/a', '?games=all')).toMatchObject({ count: 'all' })
  })
  it('reads the dashboard page, defaulting to the overview', () => {
    expect(parseRoute('/chesscom/abc/openings', '?mode=rapid')).toMatchObject({ view: 'openings', mode: 'rapid' })
    expect(parseRoute('/chesscom/abc/nonsense', '')).toMatchObject({ view: 'overview' })
    expect(parseRoute('/chesscom/abc/constructor', '')).toMatchObject({ view: 'overview' })
  })

  it('opens renamed pages under their new name', () => {
    expect(parseRoute('/lichess/abc/weaknesses', '')).toMatchObject({ view: 'skills' })
    expect(parseRoute('/lichess/abc/skills', '')).toMatchObject({ view: 'skills' })
  })
  it('falls back to defaults for unknown modes and counts', () => {
    expect(parseRoute('/chesscom/abc', '?mode=bullet&games=37')).toMatchObject({ mode: null, count: DEFAULT_COUNT })
  })
  it('opens the privacy page', () => {
    expect(parseRoute('/privacy', '')).toEqual({ page: 'privacy' })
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
  it('adds a segment for pages other than the overview', () => {
    expect(dashboardPath('lichess', 'bob', { view: 'openings', mode: 'blitz' })).toBe('/lichess/bob/openings?mode=blitz')
    expect(dashboardPath('lichess', 'bob', { view: 'overview' })).toBe('/lichess/bob')
  })
  it('leaves defaults out of the URL', () => {
    expect(dashboardPath('lichess', 'bob', { count: DEFAULT_COUNT })).toBe('/lichess/bob')
  })
})
