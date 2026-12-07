import { describe, expect, it } from 'vitest'
import type { Game, Outcome } from '../types/game'
import {
  formatLine,
  openingLean,
  commonLine,
  NO_VARIATION,
  nextMovePrefix,
  openingFamily,
  opponentReplies,
  performanceRating,
  repertoire,
  scoreInterval,
  splitChessComName,
  splitLichessName,
  UNKNOWN_OPENING,
} from './openings'

let n = 0
function game(outcome: Outcome, opts: Partial<Game> = {}): Game {
  n++
  return {
    id: `g${n}`,
    platform: 'lichess',
    url: '',
    timeClass: 'rapid',
    rated: true,
    endedAt: n,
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

describe('splitLichessName', () => {
  it('splits family from the first level of variation', () => {
    expect(splitLichessName('Caro-Kann Defense: Advance Variation, Short Variation')).toEqual({
      family: 'Caro-Kann Defense',
      variation: 'Advance Variation',
    })
    expect(splitLichessName('Sicilian Defense')).toEqual({ family: 'Sicilian Defense', variation: null })
    expect(splitLichessName("Queen's Gambit Declined: Exchange Variation")).toMatchObject({
      family: "Queen's Gambit Declined",
    })
  })
})

describe('splitChessComName', () => {
  it('restores punctuation for known families and keeps the rest as the variation', () => {
    expect(splitChessComName('Caro Kann Defense Advance Variation')).toEqual({
      family: 'Caro-Kann Defense',
      variation: 'Advance Variation',
    })
    expect(splitChessComName('Queens Gambit Declined Exchange Variation')).toEqual({
      family: "Queen's Gambit Declined",
      variation: 'Exchange Variation',
    })
    expect(splitChessComName('Queens Pawn Opening Accelerated London System')).toEqual({
      family: "Queen's Pawn Opening",
      variation: 'Accelerated London System',
    })
    expect(splitChessComName('Modern Defense with 1 d4').variation).toBe('with 1.d4')
    expect(splitChessComName('Grunfeld Defense')).toEqual({ family: 'Grünfeld Defense', variation: null })
  })
  it('folds lines Chess.com names separately into their family', () => {
    expect(splitChessComName('Alapin Sicilian Defense Barmen Defense')).toEqual({
      family: 'Sicilian Defense',
      variation: 'Alapin Variation Barmen Defense',
    })
    expect(splitChessComName('Nimzowitsch Larsen Attack Modern Variation').family).toBe('Nimzowitsch-Larsen Attack')
    expect(splitChessComName('Van t Kruijs Opening').family).toBe("Van't Kruijs Opening")
  })
  it('prefers the longest matching family', () => {
    expect(splitChessComName('Queens Gambit Accepted').family).toBe("Queen's Gambit Accepted")
    expect(splitChessComName('Queens Gambit').family).toBe("Queen's Gambit")
  })
  it('falls back to cutting after a word like Defense or Opening', () => {
    expect(splitChessComName('Rat Defense Antal Defense')).toEqual({ family: 'Rat Defense', variation: 'Antal Defense' })
    expect(splitChessComName('Kings Something Attack Main Line')).toEqual({
      family: "King's Something Attack",
      variation: 'Main Line',
    })
  })
})

describe('openingFamily', () => {
  it('uses the platform\'s naming and handles missing names', () => {
    expect(openingFamily(game('win', { opening: { eco: 'B12', name: 'Caro-Kann Defense: Advance Variation' } }))).toEqual({
      family: 'Caro-Kann Defense',
      variation: 'Advance Variation',
    })
    expect(
      openingFamily(game('win', { platform: 'chesscom', opening: { eco: 'B12', name: 'Caro Kann Defense' } })),
    ).toEqual({ family: 'Caro-Kann Defense', variation: NO_VARIATION })
    expect(openingFamily(game('win'))).toEqual({ family: UNKNOWN_OPENING, variation: NO_VARIATION })
  })
})

describe('scoreInterval', () => {
  it('is wide for few games and narrows with more', () => {
    const few = scoreInterval(0.6, 5)
    const many = scoreInterval(0.6, 500)
    expect(few.high - few.low).toBeGreaterThan(0.6)
    expect(many.high - many.low).toBeLessThan(0.1)
    expect(many.low).toBeLessThan(0.6)
    expect(many.high).toBeGreaterThan(0.6)
  })
  it('stays inside 0–1 and is not degenerate at a perfect score', () => {
    const perfect = scoreInterval(1, 3)
    expect(perfect.high).toBe(1)
    expect(perfect.low).toBeGreaterThan(0.3)
    expect(perfect.low).toBeLessThan(1)
    expect(scoreInterval(0, 0)).toEqual({ low: 0, high: 1 })
  })
})

describe('performanceRating', () => {
  it('equals the opponents\' rating for a 50% score', () => {
    expect(performanceRating([game('win'), game('loss')])).toBe(1500)
    expect(performanceRating([game('draw'), game('draw')])).toBe(1500)
  })
  it('is above the opponents for a winning score, about +191 for 75%', () => {
    const perf = performanceRating([game('win'), game('win'), game('win'), game('loss')])!
    expect(perf).toBeGreaterThan(1685)
    expect(perf).toBeLessThan(1697)
  })
  it('stays finite for perfect and zero scores', () => {
    const allWins = performanceRating([game('win'), game('win')])!
    const allLosses = performanceRating([game('loss'), game('loss')])!
    expect(allWins).toBeGreaterThan(1500)
    expect(allWins).toBeLessThan(2500)
    expect(allLosses).toBeLessThan(1500)
    expect(performanceRating([game('win')])).toBe(1900)
    expect(performanceRating([])).toBeNull()
  })
})

describe('opponentReplies', () => {
  const caro = (second: string, outcome: Outcome = 'win') =>
    game(outcome, { colour: 'black', moves: ['e4', 'c6', second, 'd5'] })

  it('finds the opponent\'s replies where they first vary', () => {
    const games = [caro('d4'), caro('d4', 'loss'), caro('d4'), caro('Nc3'), caro('Nf3', 'draw')]
    const r = opponentReplies(games, 'black')!
    expect(r.line).toEqual(['e4', 'c6'])
    expect(r.replies.map((x) => [x.move, x.record.games])).toEqual([
      ['d4', 3],
      ['Nc3', 1],
      ['Nf3', 1],
    ])
    expect(r.replies[0].record.score).toBeCloseTo(2 / 3)
  })
  it('follows the player\'s own main choice', () => {
    const w = (mine: string, reply: string) => game('win', { colour: 'white', moves: ['e4', 'e5', mine, reply] })
    const r = opponentReplies([w('Nf3', 'Nc6'), w('Nf3', 'd6'), w('Nf3', 'Nc6'), w('Bc4', 'Nf6')], 'white')!
    expect(r.line).toEqual(['e4', 'e5', 'Nf3'])
    expect(r.replies.map((x) => x.move)).toEqual(['Nc6', 'd6'])
  })
  it('gives nothing when the games never diverge', () => {
    expect(opponentReplies([caro('d4')], 'black')).toBeNull()
    expect(opponentReplies([], 'black')).toBeNull()
  })
})

describe('repertoire', () => {
  it('groups by family and variation for one colour, most played first', () => {
    const lichess = (name: string, colour: 'white' | 'black' = 'black', outcome: Outcome = 'win') =>
      game(outcome, { colour, opening: { eco: null, name } })
    const games = [
      lichess('Caro-Kann Defense: Advance Variation'),
      lichess('Caro-Kann Defense: Advance Variation, Short Variation', 'black', 'loss'),
      lichess('Caro-Kann Defense: Classical Variation'),
      lichess('Sicilian Defense: Najdorf Variation'),
      lichess('Italian Game', 'white'),
      game('draw', { colour: 'black' }),
      game('draw', { colour: 'black' }),
      game('draw', { colour: 'black' }),
      game('draw', { colour: 'black' }),
    ]
    const r = repertoire(games, 'black')
    expect(r.total.games).toBe(8)
    expect(r.families.map((f) => [f.name, f.record.games])).toEqual([
      ['Caro-Kann Defense', 3],
      ['Sicilian Defense', 1],
      [UNKNOWN_OPENING, 4],
    ])
    const caro = r.families[0]
    expect(caro.variations.map((v) => [v.name, v.record.games])).toEqual([
      ['Advance Variation', 2],
      ['Classical Variation', 1],
    ])
    expect(caro.record.wins).toBe(2)
    // Newest first.
    expect(caro.games[0].endedAt).toBeGreaterThan(caro.games[2].endedAt)
  })
})

describe('formatLine', () => {
  it('numbers moves', () => {
    expect(formatLine(['e4', 'c6', 'd4'])).toBe('1.e4 c6 2.d4')
    expect(nextMovePrefix(['e4', 'c6'])).toBe('2.')
    expect(nextMovePrefix(['e4', 'c6', 'd4'])).toBe('2…')
  })
})

describe('openingLean', () => {
  // No draws: wins make up the score.
  const rec = (games: number, wins: number, expected: number, draws = 0) => ({
    games, wins, draws, losses: games - wins - draws, score: (wins + draws / 2) / games, expected,
  })
  it('is clear when the 95% range leaves out the expected score', () => {
    expect(openingLean(rec(40, 30, 0.5))).toBe('above')
    expect(openingLean(rec(40, 10, 0.5))).toBe('below')
  })
  it('is slight when a z-test gives |z| ≥ 1.15 and the gap is at least 5 points', () => {
    // 2 wins, 5 losses against an expected 49%: z about 1.2.
    expect(openingLean(rec(7, 2, 0.491))).toBe('slightly-below')
    expect(openingLean(rec(20, 13, 0.5))).toBe('slightly-above')
  })
  it('counts draws as half a point with less spread', () => {
    expect(openingLean(rec(10, 4, 0.5, 5))).toBe('slightly-above')
  })
  it('says too few games under 5, level for gaps under 4 points', () => {
    expect(openingLean(rec(4, 3, 0.5))).toBe('few')
    expect(openingLean(rec(0, 0, 0.5))).toBe('few')
    expect(openingLean(rec(300, 159, 0.5))).toBe('level')
    expect(openingLean(rec(100, 53, 0.5))).toBe('level')
    // Any gap of 4 points or more leans once there are 5 games, settled or not.
    expect(openingLean(rec(10, 6, 0.5))).toBe('slightly-above')
  })
})

describe('commonLine', () => {
  const g = (line: string) => ({ moves: line.split(' ') })
  it('follows the moves at least half the games share', () => {
    expect(commonLine([g('d4 Nf6 Bf4 e6'), g('d4 Nf6 Bf4 d5'), g('d4 Nf6 c4 e6'), g('d4 d5 Bf4 Nf6')])).toEqual(['d4', 'Nf6', 'Bf4'])
  })
  it('stops when no move keeps half the games', () => {
    expect(commonLine([g('e4 e5'), g('d4 d5'), g('c4 e5')])).toEqual([])
  })
  it('stops at the ply limit', () => {
    expect(commonLine([g('e4 e5 Nf3 Nc6 Bb5 a6')], 4)).toEqual(['e4', 'e5', 'Nf3', 'Nc6'])
  })
})
