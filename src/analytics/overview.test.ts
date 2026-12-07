import { describe, expect, it } from 'vitest'
import type { Game, Outcome } from '../types/game'
import { expectedScore, overview, record } from './overview'

const DAY = 24 * 60 * 60 * 1000
const NOW = 100 * DAY

let n = 0
function game(outcome: Outcome, opts: Partial<Game> = {}): Game {
  n++
  return {
    id: `g${n}`,
    platform: 'lichess',
    url: '',
    timeClass: 'rapid',
    rated: true,
    endedAt: NOW,
    colour: 'white',
    outcome,
    termination: 'resign',
    playerRating: 1500,
    ratingAfter: 1500,
    opponentRating: 1500,
    opponentName: 'x',
    timeControl: { initial: 600, increment: 0 },
    opening: { eco: null, name: null },
    moves: [],
    clocks: null,
    evals: null,
    ...opts,
  }
}

describe('expectedScore', () => {
  it('is a half for equal ratings and about 0.76 for a 200-point edge', () => {
    expect(expectedScore(1500, 1500)).toBe(0.5)
    expect(expectedScore(1700, 1500)).toBeCloseTo(0.76, 2)
    expect(expectedScore(1500, 1700)).toBeCloseTo(0.24, 2)
  })
})

describe('record', () => {
  it('counts results and scores draws as half a point', () => {
    const r = record([game('win'), game('draw'), game('loss'), game('win')])
    expect(r).toMatchObject({ games: 4, wins: 2, draws: 1, losses: 1, score: 0.625, expected: 0.5 })
  })
  it('is all zeros with no games', () => {
    expect(record([])).toEqual({ games: 0, wins: 0, draws: 0, losses: 0, score: 0, expected: 0 })
  })
})

describe('overview', () => {
  // Newest first.
  const games = [
    game('win', { endedAt: NOW - 1 * DAY, ratingAfter: 1520, colour: 'black', opponentRating: 1600 }),
    game('loss', { endedAt: NOW - 2 * DAY, ratingAfter: 1510, rated: false }),
    game('draw', { endedAt: NOW - 10 * DAY, ratingAfter: 1560 }),
    game('loss', { endedAt: NOW - 40 * DAY, ratingAfter: 1480, opponentRating: 1400 }),
  ]
  const o = overview(games, NOW)

  it('takes current, peak and 30-day change from rated games only', () => {
    expect(o.currentRating).toBe(1520)
    expect(o.peakRating).toBe(1560)
    expect(o.change30d).toBe(40)
  })

  it('builds the rating series oldest first, without unrated games', () => {
    expect(o.ratingSeries.map((p) => p.rating)).toEqual([1480, 1560, 1520])
  })

  it('splits by colour', () => {
    expect(o.byColour.black.games).toBe(1)
    expect(o.byColour.white).toMatchObject({ games: 3, wins: 0, draws: 1, losses: 2 })
  })

  it('shows only recent windows the player has enough games for', () => {
    expect(o.recent.map((r) => r.label)).toEqual(['Last 4'])
  })

  it('lists form newest first and averages opponents', () => {
    expect(o.form).toEqual(['win', 'loss', 'draw', 'loss'])
    expect(o.averageOpponent).toBe(1500)
  })

  it('has no 30-day change without a rated game before the window', () => {
    expect(overview(games.slice(0, 2), NOW).change30d).toBeNull()
  })

  it('has no 30-day change when nothing was played in the last 30 days', () => {
    const later = overview(games, NOW + 60 * DAY)
    expect(later.change30d).toBeNull()
    expect(later.lastPlayed).toBe(NOW - 1 * DAY)
  })

  it('handles a player with no games', () => {
    const empty = overview([], NOW)
    expect(empty.currentRating).toBeNull()
    expect(empty.recent).toEqual([{ label: 'Last 0', record: record([]) }])
  })
})
