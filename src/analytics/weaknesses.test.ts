import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { Eval, Game } from '../types/game'
import { hasPieceEnPrise, moveFacts, moveLabel, moveUrl, uciToSan, type MoveFact } from './moves'
import { focusKind, skillProfile, withHigherFocus, type AnalysedGame, type SkillTarget } from './weaknesses'

let n = 0
function game(opts: Partial<Game> = {}): Game {
  n++
  return {
    id: `g${n}`,
    platform: 'lichess',
    url: `https://lichess.org/g${n}`,
    timeClass: 'blitz',
    rated: true,
    endedAt: n,
    colour: 'white',
    outcome: 'win',
    termination: 'resign',
    playerRating: 1500,
    ratingAfter: 1500,
    opponentRating: 1500,
    opponentName: 'x',
    timeControl: { initial: 300, increment: 0 },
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

describe('hasPieceEnPrise', () => {
  it('finds undefended pieces and pieces attacked by something cheaper', () => {
    // Black knight on d5, undefended, attacked by the queen.
    expect(hasPieceEnPrise(new Chess('4k3/8/8/3n4/8/8/8/3QK3 b - - 0 1'), 'b')).toBe(true)
    // Black bishop on d5 defended by a pawn, but attacked by a White pawn.
    expect(hasPieceEnPrise(new Chess('4k3/8/4p3/3b4/2P5/8/8/4K3 b - - 0 1'), 'b')).toBe(true)
    // Black knight on d5 defended by a pawn and attacked only by the queen: not en prise.
    expect(hasPieceEnPrise(new Chess('4k3/8/4p3/3n4/8/8/8/3QK3 b - - 0 1'), 'b')).toBe(false)
    // Pawns don't count.
    expect(hasPieceEnPrise(new Chess('4k3/8/8/3p4/8/8/8/3QK3 b - - 0 1'), 'b')).toBe(false)
  })
})

describe('moveFacts', () => {
  it('reads the player\'s win%, clock, time spent and the opponent\'s last move', () => {
    const evals: Eval[] = [{ cp: 20 }, { cp: 400 }, { cp: -300 }, { cp: -300 }]
    const g = game({
      colour: 'black',
      moves: ['e4', 'Nf6', 'e5', 'Ng8'],
      clocks: [300, 290, 298, 280],
      timeControl: { initial: 300, increment: 2 },
    })
    const facts = moveFacts(g, { evals, best: [null, 'g8f6', null, 'f6d5'], source: 'engine' }, [
      'opening',
      'opening',
      'opening',
      'opening',
    ])
    expect(facts.map((f) => f.san)).toEqual(['Nf6', 'Ng8'])
    const [first, second] = facts
    // Black's first move: clock 300 before, 290 after, +2 increment = 12 s spent.
    expect(first.clock).toBe(300)
    expect(first.spent).toBe(12)
    // 1…Nf6 dropped Black from about 49% to about 19%.
    expect(first.loss).toBeGreaterThan(25)
    expect(first.judgement).toBe('blunder')
    // Before 2…Ng8, White's 2.e5 had thrown the advantage away.
    expect(second.opponentLoss).toBeGreaterThan(40)
    expect(second.clock).toBe(290)
    expect(second.clockShare).toBeCloseTo(290 / 300)
    expect(second.best).toBe('f6d5')
  })
})

describe('labels and links', () => {
  it('formats moves, converts engine moves and links to the move', () => {
    expect(moveLabel(0, 'e4')).toBe('1.e4')
    expect(moveLabel(45, 'Qxd4')).toBe('23…Qxd4')
    expect(uciToSan(new Chess().fen(), 'g1f3')).toBe('Nf3')
    expect(uciToSan(new Chess().fen(), 'e2e5')).toBeNull()
    expect(moveUrl({ platform: 'lichess', url: 'https://lichess.org/abc' }, 22)).toBe('https://lichess.org/abc#23')
  })
})

describe('skillProfile', () => {
  const error = (opts: Partial<MoveFact>) => fact({ loss: 20, before: 55, after: 35, judgement: 'blunder', ...opts })
  const quiet = (k: number, opts: Partial<MoveFact> = {}) => Array.from({ length: k }, () => fact(opts))

  /** Ten games of 30 quiet moves a side, plus what `mine` and `theirs` add to each game. */
  function games(mine: (i: number) => MoveFact[], theirs: (i: number) => MoveFact[] = () => []): AnalysedGame[] {
    return Array.from({ length: 10 }, (_, i) => ({
      game: game(),
      facts: [...quiet(30), ...mine(i)],
      opponent: [...quiet(30), ...theirs(i)],
    }))
  }
  const category = (p: ReturnType<typeof skillProfile>, id: string) => p.categories.find((c) => c.id === id)!

  /** A database benchmark erring on `rate` of moves in every win% band. */
  const target = (rate: number | null, share: number | null = 0.8, engineRatio = 1): SkillTarget => ({
    expectedErrors: (_, weights) => (rate === null ? null : weights.reduce((a, w) => a + w * rate, 0)),
    outcome: () => (share === null ? null : { share, games: 1000 }),
    engineRatio,
  })

  it("compares with the database's players instead of the opponents", () => {
    // The same errors as the opponents: level with them, but behind players who err half as often.
    const g = games((i) => (i < 6 ? [error({ phase: 'endgame', ply: 30 + i })] : []), (i) => (i < 6 ? [error({ phase: 'endgame' })] : []))
    const vsOpponents = category(skillProfile(g, []), 'endgame')
    const rate = vsOpponents.baseline! / 100
    expect(category(skillProfile(g, [], target(rate)), 'endgame').baseline).toBeCloseTo(vsOpponents.baseline!)
    expect(category(skillProfile(g, [], target(rate / 2)), 'endgame').baseline).toBeCloseTo(vsOpponents.baseline! / 2)
    // Our engine finds fewer mistakes than the database's analysis: their rate is scaled to ours.
    expect(category(skillProfile(g, [], target(rate, 0.8, 0.9)), 'endgame').baseline).toBeCloseTo(vsOpponents.baseline! * 0.9)
    // No data: not enough data rather than a guess.
    const none = skillProfile(g, [], target(null, null))
    expect(category(none, 'middlegame').verdict).toBe('not-enough-data')
    expect(category(none, 'converting').verdict).toBe('not-enough-data')
  })

  it('adds the gaps to stronger players to the training focus, after weaknesses', () => {
    // Hanging pieces: a weakness against the opponents. Middlegame: level with them, behind stronger players.
    const g = games(
      (i) => (i < 6 ? [error({ leavesPieceEnPrise: true, phase: 'endgame', ply: 30 + i }), error({ ply: 40 + i })] : []),
      (i) => (i < 6 ? [error({ ply: 41 + i }), ...(i === 0 ? [error({ leavesPieceEnPrise: true, phase: 'endgame' })] : [])] : []),
    )
    const base = skillProfile(g, [])
    // Middlegame: the opponents' rate, then a fifth of it for stronger players.
    const middle = category(base, 'middlegame').baseline! / 100
    const higher = skillProfile(g, [], target(middle / 5, null))
    const focus = withHigherFocus(base, higher).focus
    expect(focus[0].id).toBe('hanging')
    expect(focusKind(focus[0])).toBe('weakness')
    // Next, the biggest gap to stronger players among the other skills.
    expect(focusKind(focus[1])).toBe('higher')
    expect(['middlegame', 'endgame']).toContain(focus[1].id)
  })

  it('ranks hanging pieces as a weakness when the player hangs more than their opponents', () => {
    const p = skillProfile(
      games(
        (i) => (i < 6 ? [error({ leavesPieceEnPrise: true, ply: 30 + i })] : []),
        (i) => (i === 0 ? [error({ leavesPieceEnPrise: true })] : []),
      ),
      [],
    )
    const hanging = category(p, 'hanging')
    expect(hanging.verdict).toBe('weakness')
    expect(hanging.errors).toBe(6)
    expect(hanging.costPerGame).toBeCloseTo(12)
    // A sixth of the cost is what the opponents' rate would give anyway.
    expect(hanging.excessPerGame).toBeCloseTo(10, 0)
    expect(hanging.evidence).toHaveLength(5)
    expect(p.weaknesses[0].id).toBe('hanging')
    expect(p.focus[0].id).toBe('hanging')
    expect(focusKind(p.focus[0])).toBe('weakness')
  })

  it('still names a training focus when the player beats their opponents everywhere', () => {
    const p = skillProfile(
      games(
        (i) => [error({ ply: 30 + i })],
        () => [error({}), error({}), error({})],
      ),
      [],
    )
    expect(p.weaknesses).toEqual([])
    expect(p.focus.length).toBeGreaterThan(0)
    expect(focusKind(p.focus[0])).toBe('relative')
  })

  it('compares a situation with the opponents in the same situation', () => {
    const p = skillProfile(
      games(
        () => [error({ clockShare: 0.05 }), fact({ clockShare: 0.05 })],
        () => quiet(2, { clockShare: 0.05 }),
      ),
      [],
    )
    const time = category(p, 'timeTrouble')
    expect(time.verdict).toBe('weakness')
    expect(time.clear).toBe(true)
    expect(time.rate!.value).toBe(50)
    expect(time.baseline).toBe(0)
  })

  it('does not flag a situation that is just as hard for the opponents', () => {
    // Both sides err in one endgame move in ten.
    const endgame = () => [error({ phase: 'endgame' }), ...quiet(9, { phase: 'endgame' })]
    const p = skillProfile(games(endgame, endgame), [])
    expect(category(p, 'endgame').excessPerGame).toBe(0)
    expect(category(p, 'endgame').verdict).toBe('neutral')
  })

  it('does not call an easy phase a strength when it is easy for the opponents too', () => {
    // Nobody errs in the opening; both sides err in the middlegame.
    const both = () => [error({}), error({}), ...quiet(10, { phase: 'opening' })]
    const p = skillProfile(games(both, both), [])
    expect(category(p, 'opening').verdict).not.toBe('strength')
  })

  it('finds strengths where the player errs clearly less than the opponents', () => {
    const p = skillProfile(
      games(
        () => quiet(6, { phase: 'endgame' }),
        () => [error({ phase: 'endgame' }), ...quiet(5, { phase: 'endgame' })],
      ),
      [],
    )
    expect(p.strengths.map((s) => s.id)).toContain('endgame')
  })

  it('says when there is not enough data', () => {
    const p = skillProfile(games((i) => (i === 0 ? [error({ phase: 'endgame' })] : [])), [])
    expect(category(p, 'endgame').verdict).toBe('not-enough-data')
  })

  it('judges converting by results against the opponents\' results from winning positions', () => {
    const g = (outcome: Game['outcome'], iWin: boolean): AnalysedGame => ({
      game: game({ outcome }),
      facts: iWin
        ? [fact({ ply: 30, before: 90, after: 90 }), error({ ply: 32, before: 90, after: 30, loss: 60 })]
        : [fact({ before: 10, after: 10 })],
      opponent: iWin ? [fact({ before: 10, after: 10 })] : [fact({ before: 90, after: 90 })],
    })
    // Clearly winning in eight games but won two; the opponents won all eight of theirs.
    const p = skillProfile(
      [
        ...Array.from({ length: 6 }, () => g('loss', true)),
        g('win', true),
        g('win', true),
        ...Array.from({ length: 8 }, () => g('loss', false)),
      ],
      [],
    )
    const c = category(p, 'converting')
    expect(c.outcome).toEqual({ games: 8, points: 2, opponentGames: 8, opponentPoints: 8 })
    expect(c.verdict).toBe('weakness')
    expect(c.clear).toBe(true)
    expect(c.evidence[0].label).toBe('17.Nf3')
  })
})
