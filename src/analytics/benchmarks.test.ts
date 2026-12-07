import { describe, expect, it } from 'vitest'
import { meanOf, openingRecord, placeOnScale, pool, rateFactor, rates, type BenchmarkData, type EngineBand, type ResultBand } from './benchmarks'
import type { MoveFact } from './moves'
import type { AnalysedGame } from './weaknesses'
import type { Game } from '../types/game'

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
  openings: { white: { 'Italian Game': [games, games / 2, games / 2] }, black: {} },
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
    expect(p.results.openings.white['Italian Game'][0]).toBe(300)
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

describe('placeOnScale', () => {
  const fact = (loss: number): MoveFact =>
    ({ before: 50, loss, ply: 20 }) as MoveFact
  const analysed = (rate: number): AnalysedGame[] =>
    Array.from({ length: 10 }, () => ({
      game: {} as Game,
      facts: [],
      opponent: Array.from({ length: 100 }, (_, i) => fact(i < rate * 100 ? 20 : 0)),
    }))
  it('finds the rating whose players err as often as the opponents', () => {
    expect(placeOnScale(analysed(0.12), data, 1)).toBe(1550)
    // Halfway between the 1500s' 12% and the 1600s' 10%.
    expect(placeOnScale(analysed(0.11), data, 1)).toBe(1600)
  })
  it("puts our engine on the database's footing", () => {
    // Our engine finds 12% where the database would show 11% / 0.92: the 1500s' 12%.
    expect(placeOnScale(analysed(0.11), data, 0.11 / 0.12)).toBe(1550)
  })
  it('stops at the ends of the data', () => {
    expect(placeOnScale(analysed(0.3), data)).toBe(1450)
    expect(placeOnScale(analysed(0.01), data)).toBe(1850)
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

describe('openingRecord', () => {
  const results = {
    openings: { white: { "Queen's Pawn Game": [100, 55, 50] as [number, number, number], 'Réti Opening': [40, 20, 20] as [number, number, number] }, black: {} },
  } as unknown as ResultBand
  it("reads Chess.com's names in Lichess's", () => {
    expect(openingRecord(results, 'white', "Queen's Pawn Opening")?.[0]).toBe(100)
    expect(openingRecord(results, 'white', 'Reti Opening')?.[0]).toBe(40)
    expect(openingRecord(results, 'black', 'Reti Opening')).toBeUndefined()
  })
})
