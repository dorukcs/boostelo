import { describe, expect, it } from 'vitest'
import type { BenchmarkData } from '../analytics/benchmarks'
import type { Game, Platform, TimeClass } from '../types/game'
import blitz from '../../public/benchmarks/blitz.json'
import rapid from '../../public/benchmarks/rapid.json'
import { benchmarkFor, higherWho } from './useBenchmark'

const data = (tc: TimeClass) => (tc === 'rapid' ? rapid : blitz) as unknown as BenchmarkData
const player = (platform: Platform, timeClass: TimeClass, ratingAfter: number) => [{ platform, timeClass, ratingAfter } as Game]

describe('benchmarkFor', () => {
  it('compares a club player with both pools', () => {
    const b = benchmarkFor(player('chesscom', 'rapid', 1400), data('rapid'))
    expect(b.kind).toBe('ready')
    expect(b.kind === 'ready' && b.bench.targetPool).not.toBeNull()
    expect(higherWho(b)?.them).toBe('players rated about 1600')
  })
  it('keeps the level but drops +200 near the top of the data', () => {
    const b = benchmarkFor(player('lichess', 'blitz', 2750), data('blitz'))
    expect(b.kind).toBe('ready')
    expect(b.kind === 'ready' && b.bench.targetPool).toBeNull()
    expect(higherWho(b)).toBeNull()
  })
  it('falls back to the opponents above the data', () => {
    expect(benchmarkFor(player('chesscom', 'blitz', 3300), data('blitz')).kind).toBe('unavailable')
    expect(benchmarkFor(player('chesscom', 'rapid', 2800), data('rapid')).kind).toBe('unavailable')
  })
})
