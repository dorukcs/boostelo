import { describe, expect, it } from 'vitest'
import { meanOf, pool, rateFactor, rates, type BenchmarkData, type EngineBand, type ResultBand } from './benchmarks'

const results = (games: number): ResultBand => ({
  games,
  ratingGap: {},
  session: { '1st game': [games, games * -1, games * 400] },
  after: {},
  paceAfterLoss: [0, 0, 0],
  paceOtherwise: [0, 0, 0],
  lowTime: [games, games / 4],
  withTrouble: [0, 0, 0],
  withoutTrouble: [0, 0, 0],
})

/** A band where every move in every win% band is a mistake `rate` of the time. */
const engine = (rate: number, moves = 1000): EngineBand => ({
  games: 100,
  moves: { all: Array(7).fill(moves), endgame: Array(7).fill(moves) },
  errors: { all: Array(7).fill(moves * rate), endgame: Array(7).fill(moves * rate * 2) },
  converting: [100, 70],
  defending: [100, 20],
  clockMoves: {},
  clockErrors: {},
  balanceMoves: {},
  balanceErrors: {},
  phaseShare: [0, 0, 0, 0],
})

const data: BenchmarkData = {
  source: 'test',
  bandWidth: 100,
  winBands: [10, 25, 40, 60, 75, 90],
  bands: {
    1400: { results: results(100), engine: engine(0.14) },
    1500: { results: results(100), engine: engine(0.12) },
    1600: { results: results(100), engine: engine(0.1) },
    1700: { results: results(100), engine: engine(0.08) },
    1800: { results: results(100), engine: engine(0.06) },
  },
}

describe('pool', () => {
  it('adds the band and its neighbours', () => {
    const p = pool(data, 1550)!
    expect(p.rating).toBe(1550)
    expect(p.results.games).toBe(300)
    expect(p.engine!.moves.all[0]).toBe(3000)
  })
  it('is null outside the data', () => {
    expect(pool(data, 2500)).toBeNull()
  })
})

describe('rates and rateFactor', () => {
  it('borrows the overall rate for thin win% bands', () => {
    expect(rates([10, 1000], [5, 100])).toEqual([105 / 1010, 0.1])
    expect(rates([10, 10], [1, 1])).toBeNull()
  })
  it('gives how many times the stronger band errs', () => {
    expect(rateFactor(engine(0.12), engine(0.08), 'all', Array(7).fill(1))).toBeCloseTo(2 / 3)
    expect(rateFactor(engine(0.12), engine(0.08), 'missing', Array(7).fill(1))).toBeNull()
  })
})

describe('meanOf', () => {
  it('turns moments into a mean and standard error', () => {
    const m = meanOf([4, 8, 20], 2)!
    expect(m.mean).toBe(2)
    expect(m.se).toBeCloseTo(Math.sqrt(((20 / 4 - 4) * (4 / 3)) / 4))
    expect(meanOf([4, 8, 20], 30)).toBeNull()
  })
})
