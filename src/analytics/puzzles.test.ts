import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { Game } from '../types/game'
import type { MoveFact } from './moves'
import {
  dueReviews,
  focusFor,
  fromLichess,
  fromOwn,
  isClearPuzzle,
  isSolution,
  nextReview,
  openingFilesFor,
  ownCandidates,
  pickNear,
  bandsNear,
  type RawPuzzle,
} from './puzzles'
import type { AnalysedGame, CategoryResult, SkillProfile } from './weaknesses'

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
    clock: null,
    clockShare: null,
    spent: null,
    opponentLoss: 0,
    leavesPieceEnPrise: false,
    ...opts,
  }
}

describe('Lichess puzzles', () => {
  // A real puzzle from the database: Black's Bxg3 is the setup; White then plays Re7.
  const raw: RawPuzzle = ['00008', 'r6k/pp2r2p/4Rp1Q/3p4/8/1N1P2R1/PqP2bPP/7K b - - 0 24', 'f2g3 e6e7 b2b1 b3c1 b1c1 h6c1', 1866]

  it('plays the setup move and leaves the solver to move', () => {
    const p = fromLichess(raw, 'Hanging pieces')
    expect(p.setup).toBe('f2g3')
    expect(p.line).toEqual(['e6e7', 'b2b1', 'b3c1', 'b1c1', 'h6c1'])
    expect(new Chess(p.fen).turn()).toBe('w')
    expect(p.url).toBe('https://lichess.org/training/00008')
  })

  it('accepts the expected move or any mate', () => {
    // White mates with Qh7 or Qg7 here (back rank and king boxed in).
    const fen = '6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1'
    expect(isSolution(fen, 'd1d8', 'd1d8')).toBe(true)
    expect(isSolution(fen, 'd1d8', 'd1d7')).toBe(false)
    expect(isSolution(fen, 'd1d7', 'd1d8')).toBe(true)
    expect(isSolution(fen, 'd1d8', 'zzzz')).toBe(false)
  })

  it('picks unseen puzzles near the rating, in a stable order', () => {
    const list: RawPuzzle[] = Array.from({ length: 50 }, (_, i) => [`p${i}`, 'fen', 'a b', 1000 + i * 20] as RawPuzzle)
    const picked = pickNear(list, 1300, 5, new Set(['lichess:p15']), 1)
    expect(picked).toHaveLength(5)
    expect(picked.every((p) => p[3] >= 1150 && p[3] <= 1550 && p[0] !== 'p15')).toBe(true)
    expect(pickNear(list, 1300, 5, new Set(), 1)).toEqual(pickNear(list, 1300, 5, new Set(), 1))
  })

  it('widens the range rather than run out', () => {
    const list: RawPuzzle[] = [['a', 'f', 'm', 2400], ['b', 'f', 'm', 2600]]
    expect(pickNear(list, 1000, 1, new Set(), 1)).toHaveLength(1)
  })
})

describe('own puzzles', () => {
  it('takes the costliest mistakes with a best move, one per game first', () => {
    const g1 = game()
    const g2 = game()
    const analysed: AnalysedGame[] = [
      { game: g1, facts: [fact({ loss: 40, best: 'e2e4' }), fact({ ply: 30, loss: 35, best: 'd2d4' }), fact({ loss: 50 })], opponent: [] },
      { game: g2, facts: [fact({ loss: 20, best: 'g1f3' }), fact({ loss: 5, best: 'b1c3' })], opponent: [] },
    ]
    const c = ownCandidates(analysed)
    expect(c.map((x) => x.loss)).toEqual([40, 20, 35])
    expect(c[0].label).toBe('11.Nf3')
  })

  it('needs the best move to stand clearly above the second', () => {
    expect(isClearPuzzle([{ move: 'e2e4', score: { cp: 300 } }, { move: 'd2d4', score: { cp: 0 } }], 'e2e4')).toBe(true)
    expect(isClearPuzzle([{ move: 'e2e4', score: { cp: 300 } }, { move: 'd2d4', score: { cp: 250 } }], 'e2e4')).toBe(false)
    expect(isClearPuzzle([{ move: 'd2d4', score: { cp: 300 } }, { move: 'e2e4', score: { cp: 0 } }], 'e2e4')).toBe(false)
    expect(isClearPuzzle([{ move: 'e2e4', score: { mate: 2 } }, { move: 'd2d4', score: { cp: 100 } }], 'e2e4')).toBe(true)
    expect(isClearPuzzle([{ move: 'e2e4', score: { cp: 300 } }], 'e2e4')).toBe(false)
  })

  it('links to the position before the move', () => {
    const g = game({ url: 'https://lichess.org/abc' })
    const p = fromOwn(
      { game: g, ply: 20, fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', best: 'e2e4', played: 'Nf3', label: '11.Nf3', before: 60, after: 30, loss: 30 },
      'Middlegame',
    )
    expect(p.url).toBe('https://lichess.org/abc#20')
    expect(p.line).toEqual(['e2e4'])
    expect(p.bestSan).toBe('e4')
    expect([p.before, p.after]).toEqual([60, 30])
  })
})

describe('what to train', () => {
  const cat = (id: CategoryResult['id'], verdict: CategoryResult['verdict'], lean: CategoryResult['lean'] = null) =>
    ({ id, verdict, lean }) as CategoryResult
  const profile = (cats: CategoryResult[]) =>
    ({
      categories: cats,
      weaknesses: cats.filter((c) => c.verdict === 'weakness'),
      strengths: [],
      focus: [...cats.filter((c) => c.verdict === 'weakness'), ...cats.filter((c) => c.lean === 'worse')],
    }) as unknown as SkillProfile

  it('trains weaknesses first, then slight leans, without repeating a set', () => {
    const p = profile([cat('middlegame', 'weakness'), cat('missed', 'weakness'), cat('endgame', 'neutral', 'worse'), cat('opening', 'neutral', 'better')])
    expect(focusFor(p, []).map((f) => f.sets)).toEqual([['tactics'], ['endgame']])
  })

  it('falls back to tactics, and uses weak openings for the repertoire', () => {
    expect(focusFor(null, [])).toEqual([{ skill: null, sets: ['tactics'], openings: [] }])
    const p = profile([cat('repertoire', 'weakness')])
    expect(focusFor(p, ['French Defense'])[0].openings).toEqual(['French Defense'])
  })

  it('matches opening families across spellings and branches', () => {
    const index = [
      { name: 'Kings Gambit', file: 'kings-gambit', puzzles: 10 },
      { name: 'Kings Gambit Accepted', file: 'kings-gambit-accepted', puzzles: 10 },
      { name: 'Kings Indian Defense', file: 'kings-indian-defense', puzzles: 10 },
    ]
    expect(openingFilesFor("King's Gambit", index).map((f) => f.file)).toEqual(['kings-gambit', 'kings-gambit-accepted'])
  })
})

describe('reviewing missed puzzles', () => {
  const raw: RawPuzzle = ['abc', '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'e1d1 e8d8 e2e4', 1500]
  const puzzle = fromLichess(raw, 'Endgames')
  const day = 86_400_000

  it('brings a miss back after a day, then further out, and retires it after three solves', () => {
    const missed = nextReview(undefined, puzzle, 'failed', 0)!
    expect(missed.due).toBe(day)
    const once = nextReview(missed, puzzle, 'solved', day)!
    expect(once.due).toBe(day + 3 * day)
    const twice = nextReview(once, puzzle, 'solved', 4 * day)!
    expect(twice.due).toBe(4 * day + 7 * day)
    expect(nextReview(twice, puzzle, 'solved', 11 * day)).toBeNull()
    expect(nextReview(twice, puzzle, 'failed', 11 * day)!.streak).toBe(0)
  })

  it('never adds a puzzle solved at the first try, and lists only due reviews', () => {
    expect(nextReview(undefined, puzzle, 'solved', 0)).toBeNull()
    const r = nextReview(undefined, puzzle, 'failed', 0)!
    expect(dueReviews({ a: r }, day - 1, 5)).toEqual([])
    expect(dueReviews({ a: r }, day, 5)).toEqual([r])
  })

  it('keeps the clock of a missed time-trouble puzzle', () => {
    expect(nextReview(undefined, { ...puzzle, seconds: 15 }, 'failed', 0)!.seconds).toBe(15)
    expect(nextReview(undefined, puzzle, 'failed', 0)!).not.toHaveProperty('seconds')
  })
})

describe('bandsNear', () => {
  it('covers 150 below to 250 above the rating, clamped to the files there are', () => {
    expect(bandsNear(1500)).toEqual(['1200.json', '1400.json', '1600.json'])
    expect(bandsNear(1450)).toEqual(['1200.json', '1400.json', '1600.json'])
    expect(bandsNear(1350)).toEqual(['1200.json', '1400.json', '1600.json'])
    expect(bandsNear(300)).toEqual(['400.json'])
    expect(bandsNear(3200)).toEqual(['2800.json'])
  })
})
