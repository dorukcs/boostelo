import { describe, expect, it } from 'vitest'
import { comparePath, dashboardPath, DEFAULT_COUNT, examplePath, parseRoute } from './router'

describe('parseRoute', () => {
  it('reads a saved example and its page', () => {
    expect(parseRoute('/example/rapid/skills', '')).toEqual({ page: 'example', slug: 'rapid', view: 'skills' })
    expect(parseRoute('/example/blitz', '')).toEqual({ page: 'example', slug: 'blitz', view: 'overview' })
    expect(parseRoute('/example/Bad_Slug', '')).toEqual({ page: 'home' })
    expect(examplePath('rapid', 'skills')).toBe('/example/rapid/skills')
    expect(examplePath('rapid')).toBe('/example/rapid')
  })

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
    expect(parseRoute('/lichess/abc/road', '')).toMatchObject({ view: 'path' })
    expect(parseRoute('/lichess/abc/path', '')).toMatchObject({ view: 'path' })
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

describe('comparePath', () => {
  it('round-trips two players on different sites', () => {
    const path = comparePath({ platform: 'chesscom', username: 'alice' }, { platform: 'lichess', username: 'b o' }, { mode: 'blitz', count: 500 })
    expect(path).toBe('/chesscom/alice/compare/lichess/b%20o?mode=blitz&games=500')
    const [p, q] = path.split('?')
    expect(parseRoute(p, `?${q}`)).toEqual({
      page: 'compare',
      a: { platform: 'chesscom', username: 'alice' },
      b: { platform: 'lichess', username: 'b o' },
      mode: 'blitz',
      count: 500,
    })
  })
  it('compares 100 games each unless the link says otherwise', () => {
    expect(parseRoute('/chesscom/alice/compare/lichess/bob', '')).toMatchObject({ count: 100 })
    expect(comparePath({ platform: 'chesscom', username: 'a' }, { platform: 'lichess', username: 'b' }, { count: 100 })).toBe(
      '/chesscom/a/compare/lichess/b',
    )
  })
  it('falls back home when the second player is missing or on an unknown site', () => {
    expect(parseRoute('/chesscom/alice/compare', '').page).not.toBe('compare')
    expect(parseRoute('/chesscom/alice/compare/foo/bob', '').page).not.toBe('compare')
  })
})
