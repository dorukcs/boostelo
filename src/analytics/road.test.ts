import { describe, expect, it } from 'vitest'
import type { Game } from '../types/game'
import type { MoveFact } from './moves'
import { outweighsTotal, ownWeight, progress, RATING_PER_SCORE, road, roundTarget, roundTo5, type Road, type RoadPart } from './road'
import type { AnalysedGame, SkillTarget } from './weaknesses'

/** A database pool erring at `rate` on every kind of move, converting `share` of won positions. */
const pool = (rate: number, share = 0.8): SkillTarget => ({
  expectedErrors: (_id, weights) => rate * weights.reduce((a, b) => a + b, 0),
  outcome: () => ({ share, games: 1000 }),
  engineRatio: 1,
})

const fact = (ply: number, loss: number, before = 50): MoveFact =>
  ({ ply, loss, before, phase: ply < 20 ? 'opening' : ply < 60 ? 'middlegame' : 'endgame', clockShare: 0.5, spent: 5, opponentLoss: 0, leavesPieceEnPrise: false }) as MoveFact

/** `games` games of 40 moves each, `errors` of them mistakes, spread over the game. */
function player(games: number, errors: number, outcome: Game['outcome'] = 'win'): AnalysedGame[] {
  return Array.from({ length: games }, (_, i) => ({
    game: { id: `g${i}`, endedAt: i * 1000, outcome, timeControl: { initial: 600, increment: 0 } } as Game,
    facts: Array.from({ length: 40 }, (_, k) => fact(k * 2, k < errors ? 20 : 0)),
    opponent: [],
  }))
}

describe('road', () => {
  it('prices a mistake from the gap between the two levels', () => {
    // 40 moves a game: 4 mistakes at the level's 10%, 3.2 at the target's 8%.
    const r = road(player(50, 4), pool(0.1), pool(0.08), 200)!
    expect(r.perMistake).toBeCloseTo(200 / 0.8)
    // Playing exactly like the level: the whole 200 points are left.
    expect(r.total.points).toBeCloseTo(200)
    expect(r.total.low).toBeLessThan(200)
    expect(r.total.high).toBeGreaterThan(200)
  })
  it('splits the total exactly between the phases', () => {
    const r = road(player(50, 6), pool(0.1), pool(0.08), 200)!
    const sum = r.phases.reduce((a, p) => a + p.points, 0)
    expect(sum).toBeCloseTo(r.total.points)
    // Mistakes are the first 6 moves, all in the opening: it carries more than its share.
    expect(r.phases[0].points).toBeGreaterThan(r.phases[1].points)
  })
  it('shows a player already better than the target as ahead', () => {
    const r = road(player(50, 2), pool(0.1), pool(0.08), 200)!
    expect(r.total.points).toBeLessThan(0)
  })
  it('needs the two levels to differ', () => {
    expect(road(player(50, 4), pool(0.1), pool(0.1), 200)).toBeNull()
  })
  it('leans on the rating with few games and on the games with many', () => {
    // 6 mistakes a game where the level makes 4: 20 games are pulled further towards the level than 250.
    const few = road(player(20, 6), pool(0.1), pool(0.08), 200)!
    const many = road(player(250, 6), pool(0.1), pool(0.08), 200)!
    const raw = ((6 - 3.2) / 0.8) * 200
    expect(few.total.points).toBeLessThan(many.total.points)
    expect(many.total.points).toBeLessThan(raw)
    expect(few.weight).toBeCloseTo(ownWeight(120, 80))
    // A player exactly at their level isn't moved at all.
    expect(road(player(20, 4), pool(0.1), pool(0.08), 200)!.total.points).toBeCloseTo(200)
  })
  it('weights a count by how sure it is', () => {
    // 340 mistakes where the level makes 340 (100 games): 80% own; 68 (20 games): under half.
    expect(ownWeight(340, 340)).toBeCloseTo(0.8, 1)
    expect(ownWeight(68, 68)).toBeLessThan(0.5)
  })
  it('turns results from won positions into rating through the Elo slope', () => {
    // Half the games reach a won position and are drawn; the target players convert 80%.
    const games = player(40, 4, 'draw')
    games.forEach((g, i) => (g.facts[30].before = i % 2 ? 90 : 50))
    const conv = road(games, pool(0.1), pool(0.08, 0.8), 200)!.decisive.find((d) => d.id === 'converting')!
    expect(conv.points).toBeCloseTo((0.8 - 0.5) * 0.5 * RATING_PER_SCORE)
  })
})

describe('progress', () => {
  it('measures each block against both levels in its own positions', () => {
    const blocks = progress(player(45, 4), pool(0.1), pool(0.08), 20)
    // 20, then 25: the last 5, under half a block, join the block before.
    expect(blocks.map((b) => b.games)).toEqual([20, 25])
    expect(blocks[0].mine).toBeCloseTo(10)
    expect(blocks[0].level).toBeCloseTo(10)
    expect(blocks[0].target).toBeCloseTo(8)
  })
})

describe('roundTarget', () => {
  it('aims at the nearest 50', () => {
    expect(roundTarget(1387, 200)).toBe(1600)
    expect(roundTarget(1412, 200)).toBe(1600)
    expect(roundTarget(1403, 100)).toBe(1500)
    expect(roundTarget(1500, 400)).toBe(1900)
    expect(roundTarget(1474, 100)).toBe(1550)
  })
})

describe('outweighsTotal', () => {
  const part = (id: RoadPart['id'], points: number): RoadPart => ({ id, points, low: points, high: points, mine: 0, theirs: 0 })
  const make = (total: number, kinds: RoadPart[]): Road => ({
    games: 100, gap: 200, perMistake: 700, weight: 1, mistakes: { mine: 3, level: 3, target: 3 },
    total: part('all', total), phases: [], kinds, decisive: [],
  })
  it('finds a kind bigger than the total and what the other moves are worth', () => {
    const r = make(75, [part('hanging', 5), part('missed', 180), part('rushed', -35)])
    expect(outweighsTotal(r)).toEqual({ part: r.kinds[1], rest: -105 })
  })
  it('is null when every kind fits inside the total', () => {
    expect(outweighsTotal(make(150, [part('missed', 115), part('hanging', 25)]))).toBeNull()
  })
})

describe('roundTo5', () => {
  it('keeps the rounded sum', () => {
    // 36 + 77 + 77 = 190, but each on its own rounds to 35 + 75 + 75 = 185: one spare five goes to a 77.
    expect(roundTo5([36, 77, 77])).toEqual([35, 80, 75])
    expect(roundTo5([36, 77, 77]).reduce((a, b) => a + b, 0)).toBe(190)
    expect(roundTo5([12, 12, 12]).reduce((a, b) => a + b, 0)).toBe(35)
  })
})
