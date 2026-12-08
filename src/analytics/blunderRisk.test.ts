import { describe, expect, it } from 'vitest'
import type { Game } from '../types/game'
import { blunderRows, FEATURES, material } from './blunderFeatures'
import { referenceBand, riskFactors, riskGroup, spread, type RiskMove, type RiskReference } from './blunderRisk'
import { replay } from './positions'
import { analyseGame } from './weaknesses'

const game = (moves: string[], evals: Game['evals']): Game => ({
  id: 'g1',
  platform: 'lichess',
  url: 'https://lichess.org/g1',
  timeClass: 'blitz',
  rated: true,
  endedAt: 0,
  colour: 'white',
  outcome: 'win',
  termination: 'mate',
  playerRating: 1500,
  ratingAfter: 1508,
  opponentRating: 1450,
  opponentName: 'x',
  timeControl: { initial: 180, increment: 2 },
  opening: { eco: null, name: null },
  moves,
  clocks: moves.map((_, i) => 180 - i),
  evals,
})

const move = (expected: number, blunder: boolean): RiskMove =>
  ({ expected, blunder, x: [], game: {} as Game, fact: {} as RiskMove['fact'] }) as RiskMove

describe('blunder features', () => {
  it('counts material by side, kings left out', () => {
    expect(material('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toEqual({ w: 39, b: 39 })
    expect(material('4k3/8/8/8/8/8/8/R3K3 w - - 0 1')).toEqual({ w: 5, b: 0 })
  })

  it('builds one row per move of the player, with the position before it', () => {
    // 1.e4 e5 2.Qh5 Nc6 3.Bc4 Nf6?? 4.Qxf7#
    const g = game(['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'], [
      { cp: 30 }, { cp: 30 }, { cp: 10 }, { cp: 20 }, { cp: 20 }, { mate: 1 }, { mate: 0 },
    ])
    const a = analyseGame(g, { evals: g.evals!, best: null, source: 'lichess' }, replay(g).phases)
    const rows = blunderRows(a, { number: 2, previous: 'loss', lossStreak: 1 }, 1500, 1450)
    expect(rows).toHaveLength(4)
    const col = (r: number, f: (typeof FEATURES)[number]) => rows[r].x[FEATURES.indexOf(f)]
    expect(col(0, 'legalMoves')).toBe(20)
    expect(col(0, 'ratingGap')).toBe(-50)
    expect(col(0, 'blitz')).toBe(1)
    expect(col(0, 'previousResult')).toBe(-1)
    expect(col(0, 'sessionGame')).toBe(2)
    expect(col(3, 'ply')).toBe(6)
    // Before 4.Qxf7#, Black's f7 pawn isn't a piece, but the white queen is attacked by nothing.
    expect(col(3, 'inCheck')).toBe(0)
    expect(rows.every((r) => r.x.length === FEATURES.length)).toBe(true)
    expect(rows.some((r) => r.blunder)).toBe(false)
  })
})

describe('blunder risk', () => {
  it('compares blunders with the sum of the chances', () => {
    const moves = [...Array(200)].map((_, i) => move(0.05, i < 20))
    const g = riskGroup('All', moves)
    expect(g.expected).toBeCloseTo(10)
    expect(g.ratio).toBeCloseTo(2)
    expect(g.test!.effect).toBeLessThan(0)
    expect(g.test!.p).toBeLessThan(0.01)
  })

  it('needs enough moves and expected blunders to test', () => {
    expect(riskGroup('Few', [...Array(30)].map(() => move(0.05, false))).test).toBeNull()
  })

  it('takes moves evenly through a list', () => {
    expect(spread([1, 2, 3, 4, 5, 6], 3)).toEqual([1, 3, 5])
    expect(spread([1, 2], 3)).toEqual([1, 2])
  })

  it('finds the nearest band within 100 points', () => {
    const ref = { features: [], bands: { blitz: { 1500: { moves: 1, blunderRate: 0, predicted: 0, shap: [] } }, rapid: {} } } as unknown as RiskReference
    expect(referenceBand(ref, 'blitz', 1550)).not.toBeNull()
    expect(referenceBand(ref, 'blitz', 1650)).not.toBeNull()
    expect(referenceBand(ref, 'blitz', 1750)).toBeNull()
    expect(referenceBand(ref, 'rapid', 1500)).toBeNull()
  })

  it('adds up SHAP by factor and ranks by the gap to typical', () => {
    const mine = FEATURES.map((f) => (f === 'clockShare' ? 0.3 : f === 'clock' ? 0.1 : 0))
    const typical = FEATURES.map(() => 0)
    const [top] = riskFactors(mine, typical)
    expect(top.id).toBe('clock')
    expect(top.diff).toBeCloseTo(0.4)
  })
})
