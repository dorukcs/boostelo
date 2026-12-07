import { useEffect, useState, useSyncExternalStore } from 'react'
import {
  loadBenchmarks,
  pool,
  rates,
  engineErrorRatio,
  TARGET_GAP,
  type BenchmarkData,
  type Pooled,
} from '../analytics/benchmarks'
import { chesscomToLichess } from '../analytics/ratingScale'
import type { SkillTarget } from '../analytics/weaknesses'
import type { Game, Platform, TimeClass } from '../types/game'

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
  /** The player's site, and their rating and the stronger players' on that site's scale. */
  platform: Platform
  rating: number
  targetRating: number
  /** The same on Lichess's scale (the comparison data's); converted for Chess.com players. */
  level: number
  target: number
  levelPool: Pooled
  /** Null when the data has too few players 200 above (the very top): only the level compares. */
  targetPool: Pooled | null
  source: string
}

export type BenchmarkState =
  | { kind: 'loading' }
  | { kind: 'unavailable'; reason: string }
  | { kind: 'ready'; bench: Benchmark }

/**
 * The players to compare with: at the player's rating and TARGET_GAP above it on their own site,
 * converted to Lichess's scale for Chess.com players (ratingScale.ts). Loaded whatever the page
 * shows, since training recommendations use it too.
 */
export function useBenchmark(games: Game[], gap = TARGET_GAP): BenchmarkState {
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
  if (!data.data) {
    return {
      kind: 'unavailable',
      reason: "The comparison data couldn't be loaded, so for now the page compares you with your opponents in the same games.",
    }
  }
  return benchmarkFor(games, data.data, gap)
}

export function benchmarkFor(games: Game[], data: BenchmarkData, gap = TARGET_GAP): BenchmarkState {
  const { platform, timeClass, ratingAfter: rating } = games[0]
  const targetRating = rating + gap
  const onLichess = (r: number) => (platform === 'lichess' ? r : chesscomToLichess(r, timeClass))
  const level = onLichess(rating)
  const target = onLichess(targetRating)
  const levelPool = usable(pool(data, level))
  const targetPool = usable(pool(data, target))
  if (!levelPool) {
    return {
      kind: 'unavailable',
      reason:
        "The Lichess database BoostElo compares with has too few games from players at your rating, so you're compared with your opponents in the same games instead.",
    }
  }
  return {
    kind: 'ready',
    bench: { platform, rating, targetRating, level, target, levelPool, targetPool, source: data.source },
  }
}

/** Fewer games than this in a pool (the band and its neighbours) make too noisy a benchmark. */
export const MIN_POOL_GAMES = 500
const usable = (p: Pooled | null) => (p?.engine && p.engine.games >= MIN_POOL_GAMES ? p : null)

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
  if (bench.kind !== 'ready' || !bench.bench.targetPool) return null
  const r = Math.round(bench.bench.targetRating / 25) * 25
  return { them: `players rated about ${r}`, label: `Rated ${r}`, higher: true, database: true }
}

/** The page's choice, falling back to the opponents while the stronger players aren't available. */
export function useWho(bench: BenchmarkState): Who {
  const [choice] = useCompareWith()
  return (choice === 'higher' && higherWho(bench)) || OPPONENTS
}
