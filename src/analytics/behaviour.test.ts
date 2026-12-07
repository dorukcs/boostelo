import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { Game } from '../types/game'
import { behaviour, benjaminiHochberg, compareErrors, duration, holm, normalCdf, pValue, residual, sessions } from './behaviour'
import type { MoveFact } from './moves'
import type { AnalysedGame } from './weaknesses'

let n = 0
const MIN = 60 * 1000
function game(opts: Partial<Game> = {}): Game {
  n++
  return {
    id: `g${n}`,
    platform: 'lichess',
    url: `https://lichess.org/g${n}`,
    timeClass: 'rapid',
    rated: true,
    endedAt: n * 1000 * MIN,
    colour: 'white',
    outcome: 'win',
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

function fact(opts: Partial<MoveFact> = {}): MoveFact {
  return {
    ply: 20,
    san: 'Nf3',
    fen: new Chess().fen(),
    phase: 'middlegame',
    before: 50,
    after: 50,
    loss: 0,
    judgement: null,
    best: null,
    clock: 200,
    clockShare: 0.66,
    spent: 5,
    opponentLoss: 0,
    leavesPieceEnPrise: false,
    ...opts,
  }
}

const noPhases = () => []

describe('statistics', () => {
  it('computes the normal distribution and p-values', () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 6)
    expect(normalCdf(1.96)).toBeCloseTo(0.975, 3)
    expect(pValue(1.96)).toBeCloseTo(0.05, 3)
    expect(pValue(-1.96)).toBeCloseTo(0.05, 3)
  })

  it('adjusts p-values with Benjamini–Hochberg, keeping their order', () => {
    const q = benjaminiHochberg([0.01, 0.04, 0.03])
    expect(q[0]).toBeCloseTo(0.03)
    expect(q[1]).toBeCloseTo(0.04)
    expect(q[2]).toBeCloseTo(0.04)
  })

  it('adjusts p-values with Holm, keeping their order', () => {
    expect(holm([0.01, 0.04, 0.03])).toEqual([0.03, 0.06, 0.06])
    expect(holm([0.5])).toEqual([0.5])
  })

  it('measures each result against the rating gap', () => {
    expect(residual(game({ outcome: 'win' }))).toBeCloseTo(50)
    expect(residual(game({ outcome: 'draw', opponentRating: 1500 }))).toBeCloseTo(0)
    expect(residual(game({ outcome: 'loss', opponentRating: 1900 }))).toBeCloseTo(-100 / 11, 1)
  })
})

describe('sessions', () => {
  it('estimates how long a game took from both clocks', () => {
    // After their first moves, each side used 50 seconds.
    expect(duration(game({ clocks: [550, 550, 500, 500] }))).toBe(100 * 1000)
    // A berserked clock starts at half; time is still counted from the first reading.
    expect(duration(game({ clocks: [300, 590, 250, 540] }))).toBe(100 * 1000)
  })

  it('starts a new session after a 30-minute break and counts losing streaks', () => {
    const t0 = 1e12
    const ten = 10 * MIN
    const games = [
      game({ endedAt: t0, outcome: 'loss' }),
      game({ endedAt: t0 + 20 * MIN, outcome: 'loss' }),
      game({ endedAt: t0 + 40 * MIN, outcome: 'win' }),
      // Starts well over 30 minutes after the last one ended.
      game({ endedAt: t0 + 40 * MIN + ten * 5, outcome: 'loss' }),
    ].reverse()
    const s = sessions(games)
    expect(s.map((x) => x.number)).toEqual([1, 2, 3, 1])
    expect(s.map((x) => x.lossStreak)).toEqual([0, 1, 2, 0])
    expect(s[1].previous?.id).toBe(s[0].game.id)
    expect(s[3].previous).toBeNull()
  })
})

describe('behaviour', () => {
  it('finds a clear drop late in sessions', () => {
    const games: Game[] = []
    let t = 1e12
    // 40 sessions of six games: the first three won, the rest lost.
    for (let s = 0; s < 40; s++) {
      for (let i = 0; i < 6; i++) {
        t += 15 * MIN
        games.push(game({ endedAt: t, outcome: i < 3 ? 'win' : 'loss' }))
      }
      t += 5 * 60 * MIN
    }
    const b = behaviour(games.reverse(), noPhases, null)
    const first = b.sessionNumber[0]
    const late = b.sessionNumber[3]
    expect(first.games).toBe(40)
    expect(first.vsExpected!.value).toBeCloseTo(50)
    expect(late.vsExpected!.value).toBeCloseTo(-50)
    expect(late.test!.clear).toBe(true)
    expect(late.test!.effect).toBeLessThan(0)
  })

  it('keeps small groups without a number', () => {
    const games = Array.from({ length: 30 }, (_, i) => game({ outcome: i % 2 ? 'win' : 'loss' }))
    const b = behaviour(games, noPhases, null)
    // Every game is its own session, so no game follows another.
    expect(b.afterResult.every((g) => g.games === 0 && g.vsExpected === null)).toBe(true)
    expect(b.ratingGap.find((g) => g.label === 'Within 100')!.games).toBe(30)
    expect(b.ratingGap.find((g) => g.label === '200+ higher')!.vsExpected).toBeNull()
  })

  it('measures time trouble against the opponents', () => {
    // The player drops under 10% of their clock in half the games; the opponent never does.
    const games = Array.from({ length: 40 }, (_, i) =>
      game({
        clocks: Array.from({ length: 30 }, (_, ply) => (ply % 2 === 0 ? (i % 2 ? 600 - ply * 20 : 500) : 500)),
        outcome: i % 2 ? 'loss' : 'win',
      }),
    )
    const b = behaviour(games, noPhases, null)
    expect(b.time.games).toBe(40)
    expect(b.time.lowTime).toBeCloseTo(0.5)
    expect(b.time.opponentLowTime).toBe(0)
    expect(b.time.withTrouble.score).toBe(0)
    expect(b.time.withoutTrouble.score).toBe(1)
  })
})

describe('compareErrors', () => {
  const analysedGame = (mine: MoveFact[], theirs: MoveFact[]): AnalysedGame => ({ game: game(), facts: mine, opponent: theirs })

  it('compares mistakes with the opponents at the same balance', () => {
    // In equal positions the player errs on 20% of moves, the opponents on 5%.
    const games = Array.from({ length: 10 }, () =>
      analysedGame(
        Array.from({ length: 20 }, (_, i) => fact({ loss: i < 4 ? 20 : 0 })),
        Array.from({ length: 20 }, (_, i) => fact({ loss: i < 1 ? 20 : 0 })),
      ),
    )
    const g = compareErrors('Equal', games, () => true)
    expect(g.moves).toBe(200)
    expect(g.rate).toBeCloseTo(20)
    expect(g.baseline).toBeCloseTo(5)
    expect(g.test!.effect).toBeCloseTo(-15)
    expect(g.test!.p).toBeLessThan(0.001)
  })

  it('matches on balance, so harder positions for the player are not held against them', () => {
    // The player's moves are all in lost positions, where the opponents also err 20% of the time.
    const games = Array.from({ length: 10 }, () =>
      analysedGame(
        Array.from({ length: 20 }, (_, i) => fact({ before: 5, loss: i < 4 ? 20 : 0 })),
        [
          ...Array.from({ length: 20 }, (_, i) => fact({ before: 5, loss: i < 4 ? 20 : 0 })),
          ...Array.from({ length: 20 }, () => fact({ before: 50 })),
        ],
      ),
    )
    const g = compareErrors('All', games, () => true)
    expect(g.baseline).toBeCloseTo(20)
    expect(g.test!.effect).toBeCloseTo(0)
  })
})
