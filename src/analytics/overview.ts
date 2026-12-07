import type { Colour, Game, Outcome } from '../types/game'

export function points(outcome: Outcome): number {
  return outcome === 'win' ? 1 : outcome === 'draw' ? 0.5 : 0
}

/** Expected score from the rating gap, using the standard logistic rating formula. */
export function expectedScore(playerRating: number, opponentRating: number): number {
  return 1 / (1 + 10 ** ((opponentRating - playerRating) / 400))
}

export interface Record3 {
  games: number
  wins: number
  draws: number
  losses: number
  /** Points per game, 0–1 (a draw is half a point). */
  score: number
  /** Average expected score from the rating gaps, 0–1. */
  expected: number
}

export function record(games: Game[]): Record3 {
  let wins = 0
  let draws = 0
  let total = 0
  let expected = 0
  for (const g of games) {
    if (g.outcome === 'win') wins++
    else if (g.outcome === 'draw') draws++
    total += points(g.outcome)
    expected += expectedScore(g.playerRating, g.opponentRating)
  }
  const n = games.length
  return {
    games: n,
    wins,
    draws,
    losses: n - wins - draws,
    score: n ? total / n : 0,
    expected: n ? expected / n : 0,
  }
}

export interface RatingPoint {
  /** Milliseconds since the epoch. */
  t: number
  rating: number
}

export interface Overview {
  all: Record3
  byColour: Record<Colour, Record3>
  /** Newest N games, for N = 10, 30 and 100 (fewer if the player has fewer games). */
  recent: { label: string; record: Record3 }[]
  /** Newest first. */
  form: Outcome[]
  currentRating: number | null
  peakRating: number | null
  /** Rating change over the last 30 days; null unless there are rated games both in and before that window. */
  change30d: number | null
  /** When the newest game ended, or null with no games. */
  lastPlayed: number | null
  averageOpponent: number | null
  /** Oldest first, rated games only. */
  ratingSeries: RatingPoint[]
}

const DAY = 24 * 60 * 60 * 1000

/** Summary of one time class. `games` must be newest first and all from one time class. */
export function overview(games: Game[], now = Date.now()): Overview {
  const rated = games.filter((g) => g.rated)
  const ratingSeries = rated
    .map((g) => ({ t: g.endedAt, rating: g.ratingAfter }))
    .reverse()

  const currentRating = rated[0]?.ratingAfter ?? null
  const before30 = rated.find((g) => g.endedAt <= now - 30 * DAY)

  return {
    all: record(games),
    byColour: {
      white: record(games.filter((g) => g.colour === 'white')),
      black: record(games.filter((g) => g.colour === 'black')),
    },
    recent: [10, 30, 100]
      .filter((_n, i, all) => i === 0 || games.length > all[i - 1])
      .map((n) => ({ label: `Last ${Math.min(n, games.length)}`, record: record(games.slice(0, n)) })),
    form: games.slice(0, 10).map((g) => g.outcome),
    currentRating,
    peakRating: rated.length ? Math.max(...rated.map((g) => g.ratingAfter)) : null,
    change30d:
      currentRating !== null && before30 && rated[0].endedAt > now - 30 * DAY
        ? currentRating - before30.ratingAfter
        : null,
    lastPlayed: games[0]?.endedAt ?? null,
    averageOpponent: games.length
      ? Math.round(games.reduce((sum, g) => sum + g.opponentRating, 0) / games.length)
      : null,
    ratingSeries,
  }
}
