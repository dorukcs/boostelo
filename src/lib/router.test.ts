import { describe, expect, it } from 'vitest'
import { dashboardPath, parseRoute } from './router'

describe('parseRoute', () => {
  it('reads platform, username and mode', () => {
    expect(parseRoute('/lichess/Some_User', '?mode=blitz')).toEqual({
      page: 'dashboard',
      platform: 'lichess',
      username: 'Some_User',
      mode: 'blitz',
    })
  })
  it('ignores unknown modes and falls back home for unknown paths', () => {
    expect(parseRoute('/chesscom/abc', '?mode=bullet')).toMatchObject({ mode: null })
    expect(parseRoute('/', '')).toEqual({ page: 'home' })
    expect(parseRoute('/fide/abc', '')).toEqual({ page: 'home' })
    expect(parseRoute('/lichess', '')).toEqual({ page: 'home' })
  })
  it('round-trips through dashboardPath', () => {
    const path = dashboardPath('chesscom', 'a b', 'rapid')
    const [p, q] = path.split('?')
    expect(parseRoute(p, `?${q}`)).toMatchObject({ username: 'a b', mode: 'rapid' })
  })
})
