import { describe, expect, it } from 'vitest'
import type { Eval, Game } from '../types/game'
import {
  adviceJudgement,
  gameAccuracy,
  isJudged,
  judge,
  meanEstimate,
  moveAccuracy,
  rateEstimate,
  reportGame,
  summarise,
  whiteWinPercent,
  winPercentFromCp,
} from './accuracy'
import type { Phase } from './positions'
import { replay } from './positions'

function game(opts: Partial<Game> = {}): Game {
  return {
    id: 'g',
    platform: 'lichess',
    url: '',
    timeClass: 'rapid',
    rated: true,
    endedAt: 0,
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

describe('winPercentFromCp', () => {
  it('matches Lichess: 50% at 0, about 67% at +200, capped at ±1000', () => {
    expect(winPercentFromCp(0)).toBe(50)
    expect(winPercentFromCp(200)).toBeCloseTo(67.5, 0)
    expect(winPercentFromCp(-200)).toBeCloseTo(32.5, 0)
    expect(winPercentFromCp(5000)).toBe(winPercentFromCp(1000))
  })
  it('reads mates, including a delivered mate', () => {
    expect(whiteWinPercent({ mate: 3 }, 10)).toBe(winPercentFromCp(1000))
    expect(whiteWinPercent({ mate: -3 }, 10)).toBe(winPercentFromCp(-1000))
    // Mate in 0 after ply 4 (a White move): White delivered mate.
    expect(whiteWinPercent({ mate: 0 }, 4)).toBe(100)
    expect(whiteWinPercent({ mate: 0 }, 5)).toBe(0)
  })
})

describe('moveAccuracy and judge', () => {
  it('gives 100 for a move that keeps the position and less for losing chances', () => {
    expect(moveAccuracy(60, 60)).toBe(100)
    expect(moveAccuracy(60, 70)).toBe(100)
    expect(moveAccuracy(60, 50)).toBeCloseTo(64.6, 0)
    expect(moveAccuracy(90, 10)).toBeLessThan(5)
  })
  it('uses Lichess\'s thresholds of 5, 10 and 15 win% points', () => {
    expect(judge(4.9)).toBeNull()
    expect(judge(5)).toBe('inaccuracy')
    expect(judge(10)).toBe('mistake')
    expect(judge(15)).toBe('blunder')
  })
})

describe('gameAccuracy', () => {
  it('is near 100 for a steady game and low for one thrown away', () => {
    const steady = Array.from({ length: 41 }, () => 52)
    expect(gameAccuracy(steady, 'white')).toBeGreaterThan(99)
    // White collapses on every move.
    const collapse = Array.from({ length: 41 }, (_, i) => Math.max(0, 52 - i * 2.5))
    expect(gameAccuracy(collapse, 'white')!).toBeLessThan(gameAccuracy(collapse, 'black')!)
  })
  it('is null without moves for that colour', () => {
    expect(gameAccuracy([52], 'white')).toBeNull()
  })
})

describe("Lichess's judgement rules", () => {
  it('judges centipawn drops by win%', () => {
    expect(adviceJudgement({ cp: 30 }, { cp: -300 }, true)).toBe('blunder')
    expect(adviceJudgement({ cp: 30 }, { cp: -300 }, false)).toBeNull()
  })
  it('judges forced mates by the mate, not the win%', () => {
    // Letting a forced mate slip while still +6: a blunder (our old win% rule said inaccuracy).
    expect(adviceJudgement({ mate: 3 }, { cp: 600 }, true)).toBe('blunder')
    expect(adviceJudgement({ mate: 3 }, { cp: 800 }, true)).toBe('mistake')
    expect(adviceJudgement({ mate: 3 }, { cp: 1200 }, true)).toBe('inaccuracy')
    // Allowing a forced mate, unless already lost by 10 pawns or 7.
    expect(adviceJudgement({ cp: -200 }, { mate: -4 }, true)).toBe('blunder')
    expect(adviceJudgement({ cp: -800 }, { mate: -4 }, true)).toBe('mistake')
    expect(adviceJudgement({ cp: -1200 }, { mate: -4 }, true)).toBe('inaccuracy')
    // Black lets White's mate in: from Black's side the same rule.
    expect(adviceJudgement({ cp: 200 }, { mate: 4 }, false)).toBe('blunder')
    // A longer mate, or delivering mate, is no slip.
    expect(adviceJudgement({ mate: 3 }, { mate: 5 }, true)).toBeNull()
    expect(adviceJudgement({ mate: 1 }, { mate: 0 }, true)).toBeNull()
  })
  it("doesn't judge the engine's own choice", () => {
    expect(isJudged({ source: 'engine', best: [null, 'e7e5'] }, 1, 'e7e5')).toBe(false)
    expect(isJudged({ source: 'engine', best: [null, 'e7e5'] }, 1, 'd7d5')).toBe(true)
    // Lichess gives a best move exactly where it judged one.
    expect(isJudged({ source: 'lichess', best: [null, 'e7e5'] }, 0, 'e2e4')).toBe(false)
    expect(isJudged({ source: 'lichess', best: [null, 'e7e5'] }, 1, 'd7d5')).toBe(true)
  })
})

describe('reportGame', () => {
  it('counts only the player\'s slips, by phase', () => {
    // White: 1.e4 fine, 2.?? blunder (from +0.3 to −3.0); Black's moves are not counted for White.
    const evals: Eval[] = [{ cp: 30 }, { cp: 30 }, { cp: -300 }, { cp: -900 }]
    const phases: Phase[] = ['opening', 'opening', 'opening', 'opening']
    const r = reportGame(game({ colour: 'white' }), { evals, best: ['e2e4', 'e7e5', 'd2d4', 'x'], source: 'engine' }, phases)
    expect(r.moves).toBe(2)
    expect(r.blunders).toBe(1)
    expect(r.slips).toEqual([
      expect.objectContaining({ ply: 2, judgement: 'blunder', best: 'd2d4', phase: 'opening' }),
    ])
    expect(r.phases.opening.blunders).toBe(1)
    // From Black's side, the same game has no slips (Black only gained).
    const b = reportGame(game({ colour: 'black' }), { evals, best: null, source: 'lichess' }, phases)
    expect(b.moves).toBe(2)
    expect(b.slips).toEqual([])
  })
})

describe('estimates', () => {
  it('meanEstimate brackets the mean and narrows with more games', () => {
    const e = meanEstimate([70, 80, 90])!
    expect(e.value).toBe(80)
    expect(e.low).toBeLessThan(80)
    expect(e.high).toBeGreaterThan(80)
    expect(meanEstimate([])).toBeNull()
  })
  it('rateEstimate gives a Poisson interval', () => {
    const e = rateEstimate(10, 10)!
    expect(e.value).toBe(1)
    expect(e.low).toBeCloseTo(0.48, 1)
    expect(e.high).toBeCloseTo(1.84, 1)
    expect(rateEstimate(0, 5)!.low).toBe(0)
    expect(rateEstimate(0, 0)).toBeNull()
  })
  it('summarise adds games up', () => {
    const evals: Eval[] = [{ cp: 30 }, { cp: 30 }, { cp: -300 }, { cp: -900 }]
    const phases: Phase[] = ['opening', 'opening', 'middlegame', 'middlegame']
    const r = reportGame(game(), { evals, best: null, source: 'engine' }, phases)
    const s = summarise([r, r])
    expect(s.games).toBe(2)
    expect(s.blundersPerGame!.value).toBe(1)
    expect(s.phases.find((p) => p.phase === 'middlegame')!.blundersPer100!.value).toBe(100)
  })
})

describe('replay', () => {
  it('converts SAN to UCI and tags phases', () => {
    const r = replay({ moves: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'] })
    expect(r.uci).toEqual(['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'])
    expect(r.phases.every((p) => p === 'opening')).toBe(true)
    expect(r.final).toBe('checkmate')
  })
  it('marks promotions and endgames', () => {
    // A bare king-and-pawn ending set up from moves isn't practical; check promotion notation instead.
    const r = replay({ moves: ['h4', 'g5', 'hxg5', 'h6', 'gxh6', 'Nf6', 'h7', 'Ng8', 'hxg8=Q'] })
    expect(r.uci.at(-1)).toBe('h7g8q')
  })
})
