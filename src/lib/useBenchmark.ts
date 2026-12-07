import { useEffect, useState, useSyncExternalStore } from 'react'
import {
  loadBenchmarks,
  placeOnScale,
  pool,
  rates,
  engineErrorRatio,
  TARGET_GAP,
  type BenchmarkData,
  type Pooled,
} from '../analytics/benchmarks'
import type { AnalysedGame, SkillTarget } from '../analytics/weaknesses'
import type { Game, TimeClass } from '../types/game'
import { MIN_PROFILE_GAMES } from './useSkillProfile'

/** What the Skills and Behaviour pages compare the player with. */
export type CompareWith = 'opponents' | 'higher'

const KEY = 'boostelo:compare-with'
const listeners = new Set<() => void>()

function read(): CompareWith {
  try {
    return localStorage.getItem(KEY) === 'higher' ? 'higher' : 'opponents'
  } catch {
    return 'opponents'
  }
}

/** The choice is remembered, and shared by every page. */
export function useCompareWith(): [CompareWith, (c: CompareWith) => void] {
  const value = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    read,
    () => 'opponents' as CompareWith,
  )
  const set = (c: CompareWith) => {
    try {
      localStorage.setItem(KEY, c)
    } catch {
      // Private browsing: the choice lasts for this page only.
    }
    listeners.forEach((l) => l())
  }
  return [value, set]
}

export interface Benchmark {
  /** The player's level and the stronger players', on Lichess's rating scale. */
  level: number
  target: number
  /** From the player's Lichess rating, or placed from their opponents' mistakes (Chess.com). */
  placed: 'rating' | 'scale'
  levelPool: Pooled
  targetPool: Pooled
  source: string
}

export type BenchmarkState =
  | { kind: 'loading' }
  | { kind: 'unavailable'; reason: string }
  | { kind: 'ready'; bench: Benchmark }

/**
 * The stronger players to compare with. Lichess players are placed by their rating; Chess.com
 * players (another scale) by how often their opponents make mistakes, which needs
 * MIN_PROFILE_GAMES engine-analysed games. Loaded whatever the page shows, since training
 * recommendations use it too.
 */
export function useBenchmark(games: Game[], analysed: AnalysedGame[]): BenchmarkState {
  const timeClass: TimeClass | undefined = games[0]?.timeClass
  const [data, setData] = useState<{ timeClass: TimeClass; data: BenchmarkData | null } | null>(null)
  useEffect(() => {
    if (!timeClass) return
    let live = true
    void loadBenchmarks(timeClass).then((d) => live && setData({ timeClass, data: d }))
    return () => {
      live = false
    }
  }, [timeClass])

  if (!timeClass) return { kind: 'unavailable', reason: 'No games to compare.' }
  if (!data || data.timeClass !== timeClass) return { kind: 'loading' }
  if (!data.data) return { kind: 'unavailable', reason: "The comparison data couldn't be loaded." }
  return benchmarkFor(games, analysed, data.data)
}

export function benchmarkFor(games: Game[], analysed: AnalysedGame[], data: BenchmarkData): BenchmarkState {
  let level: number | null
  let placed: Benchmark['placed']
  if (games[0].platform === 'lichess') {
    level = games[0].ratingAfter
    placed = 'rating'
  } else {
    if (analysed.length < MIN_PROFILE_GAMES) {
      return {
        kind: 'unavailable',
        reason: `Chess.com ratings are on a different scale from the comparison data (Lichess), so BoostElo places you on it from your games: that needs ${MIN_PROFILE_GAMES} games analysed by the engine (${analysed.length} so far).`,
      }
    }
    level = placeOnScale(analysed, data)
    placed = 'scale'
  }
  const target = level === null ? null : level + TARGET_GAP
  const levelPool = level === null ? null : pool(data, level)
  const targetPool = target === null ? null : pool(data, target)
  if (level === null || target === null || !levelPool || !targetPool) {
    return { kind: 'unavailable', reason: 'There are too few players at this level in the comparison data.' }
  }
  return { kind: 'ready', bench: { level, target, placed, levelPool, targetPool, source: data.source } }
}

/** Skills against the stronger players (see weaknesses.ts). */
/** Skills against the database's players in a pool: at the player's level or 200 above. */
export function skillTarget(p: Pooled): SkillTarget | undefined {
  const e = p.engine
  if (!e) return undefined
  return {
    expectedErrors: (id, weights) => {
      const r = rates(e.moves[id], e.errors[id])
      return r && weights.reduce((sum, w, i) => sum + w * r[i], 0)
    },
    outcome: (id) => {
      const [games, points] = e[id]
      return games >= 100 ? { share: points / games, games } : null
    },
    engineRatio: engineErrorRatio(p.rating),
  }
}

/** "about 1750": ratings rounded to 25, since the placement is approximate. */
export const about = (r: number) => `about ${Math.round(r / 25) * 25}`

/** How a page names the players it compares with. */
export interface Who {
  /** "your opponents" or "players rated about 1750". */
  them: string
  /** A short label for charts: "Opponents" or "Rated 1750". */
  label: string
  higher: boolean
  /** Players from the Lichess database rather than the opponents in the player's own games. */
  database: boolean
}

export const OPPONENTS: Who = { them: 'your opponents', label: 'Opponents', higher: false, database: false }

/** The database's players at the player's own level (Skills' default). */
export const LEVEL: Who = { them: 'players at your rating', label: 'Your rating', higher: false, database: true }

export function higherWho(bench: BenchmarkState): Who | null {
  if (bench.kind !== 'ready') return null
  const r = Math.round(bench.bench.target / 25) * 25
  return { them: `players rated about ${r}`, label: `Rated ${r}`, higher: true, database: true }
}

/** The page's choice, falling back to the opponents while the stronger players aren't available. */
export function useWho(bench: BenchmarkState): Who {
  const [choice] = useCompareWith()
  return (choice === 'higher' && higherWho(bench)) || OPPONENTS
}
