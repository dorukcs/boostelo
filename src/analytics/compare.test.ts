import { describe, expect, it } from 'vitest'
import type { Game } from '../types/game'
import { headToHead, insights, standing } from './compare'
import type { CategoryResult, SkillProfile } from './weaknesses'

let n = 0
function game(opts: Partial<Game> = {}): Game {
  n++
  return {
    id: `g${n}`,
    platform: 'lichess',
    url: `https://lichess.org/g${n}`,
    timeClass: 'rapid',
    rated: true,
    endedAt: n,
    colour: 'white',
    outcome: 'loss',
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

/** A move skill with the player's mistake rate and the opponents', per 100 moves. */
const rated = (id: CategoryResult['id'], rate: number, baseline: number) =>
  ({ id, verdict: 'neutral', rate: { value: rate, low: rate, high: rate }, baseline, outcome: null }) as unknown as CategoryResult
const profile = (cats: CategoryResult[]) => ({ categories: cats }) as unknown as SkillProfile

describe('standing', () => {
  it('is 0 when level, positive with fewer mistakes, and stops at three times either way', () => {
    expect(standing(rated('endgame', 6, 6))).toBeCloseTo(0)
    expect(standing(rated('endgame', 3, 6))).toBeGreaterThan(0)
    expect(standing(rated('endgame', 12, 6))).toBeLessThan(0)
    expect(standing(rated('endgame', 0, 6))).toBe(1)
    expect(standing(rated('endgame', 60, 6))).toBe(-1)
  })
  it('reads decisive positions from points, and is null without data', () => {
    const conv = { id: 'converting', verdict: 'neutral', rate: null, baseline: null, outcome: { games: 10, points: 9, opponentGames: 10, opponentPoints: 6 } } as unknown as CategoryResult
    expect(standing(conv)).toBeGreaterThan(0)
    expect(standing({ ...conv, verdict: 'not-enough-data' })).toBeNull()
    expect(standing(undefined)).toBeNull()
  })
})

describe('headToHead', () => {
  it('finds games against the other player on the same platform, any case', () => {
    const games = [game({ opponentName: 'Bob' }), game({ opponentName: 'bob', platform: 'chesscom' }), game({ opponentName: 'carol' })]
    expect(headToHead(games, { platform: 'lichess', username: 'BOB' })).toEqual([games[0]])
  })
})

describe('insights', () => {
  const name = (id: string) => (id === 'endgame' ? 'Endgame' : id)
  it("names each player's biggest edge", () => {
    const a = profile([rated('endgame', 8, 6), rated('opening', 2, 6)])
    const b = profile([rated('endgame', 3, 6), rated('opening', 6, 6)])
    const out = insights(['alice', 'bob'], [a, b], [[], []], name).map((i) => i.text)
    expect(out[0]).toMatch(/^bob's biggest edge over alice is endgame: 3\.0 pts fewer mistakes/)
    expect(out[1]).toMatch(/^alice's biggest edge over bob is opening/)
  })
  it('points to the better player’s games in an opening both play', () => {
    const caro = (outcome: Game['outcome']) => ({ colour: 'black' as const, outcome, opening: { eco: null, name: 'Caro-Kann Defense' } })
    const aGames = [...Array(6)].map(() => game(caro('loss')))
    const bGames = [...Array(6)].map(() => game(caro('win')))
    const out = insights(['alice', 'bob'], [profile([]), profile([])], [aGames, bGames], name)
    expect(out).toHaveLength(1)
    expect(out[0].text).toContain('Both play the Caro-Kann Defense as black')
    expect(out[0].games).toEqual([...bGames].reverse().slice(0, 5))
  })
})
