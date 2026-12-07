import { useSyncExternalStore } from 'react'
import type { GameAnalysis } from '../analytics/accuracy'
import { replay } from '../analytics/positions'
import type { Game } from '../types/game'
import { loadAnalyses, saveAnalysis } from './cache'
import { analyseMoves, Stockfish } from './stockfish'

/** Nodes searched per position: about depth 15 and 0.15 s on a laptop. */
export const NODES = 100_000

/** Analysis runs newest game first and reports these checkpoints on the way to the whole set. */
export const CHECKPOINTS = [20, 100]

export type RunStatus = 'idle' | 'running' | 'paused' | 'done' | 'error'

export interface AnalysisSnapshot {
  status: RunStatus
  /** Every analysis known this visit, by game id (not only the current games). */
  results: ReadonlyMap<string, GameAnalysis>
  /** Games the engines are working on now. */
  inProgress: number
  engines: number
  /** Average seconds per game for one engine, once a game has finished. */
  secondsPerGame: number | null
  error: string | null
}

const results = new Map<string, GameAnalysis>()
let snapshot: AnalysisSnapshot = {
  status: 'idle',
  results,
  inProgress: 0,
  engines: 0,
  secondsPerGame: null,
  error: null,
}
const listeners = new Set<() => void>()

function update(patch: Partial<AnalysisSnapshot> = {}) {
  snapshot = { ...snapshot, ...patch, results }
  listeners.forEach((l) => l())
}

/** The games being analysed, newest first; ids of games an engine has taken. */
let job: Game[] = []
const taken = new Set<string>()
let engines: Stockfish[] = []
let running = false
/** Bumped on every pause, so engines abandon the game they're on. */
let generation = 0
let totalSeconds = 0
let finishedGames = 0

function engineCount(): number {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2
  return Math.max(1, Math.min(4, cores - 1))
}

const remaining = () => job.filter((g) => !results.has(g.id) && !taken.has(g.id))

/**
 * Sets the games to analyse (the dashboard's current selection, newest first) and loads what's
 * already known: Lichess's own analysis, then this browser's cache.
 */
export async function setGames(games: Game[]): Promise<void> {
  job = games
  for (const g of games) {
    if (g.evals && !results.has(g.id)) results.set(g.id, { evals: g.evals, best: null, source: 'lichess' })
  }
  const missing = games.filter((g) => !results.has(g.id)).map((g) => g.id)
  if (missing.length) {
    const cached = await loadAnalyses(missing)
    if (job !== games) return
    cached.forEach((a, id) => results.set(id, a))
  }
  const left = remaining().length
  if (running) {
    if (left) void startEngines()
  } else {
    update({ status: left ? (snapshot.status === 'paused' ? 'paused' : 'idle') : 'done' })
  }
}

export function start(): void {
  if (running) return
  running = true
  void startEngines()
}

export function pause(): void {
  if (!running) return
  running = false
  generation++
  taken.clear()
  update({ status: 'paused', inProgress: 0 })
}

/** Shared by overlapping calls, so engines are only created once. */
let loading: Promise<void> | null = null

async function startEngines() {
  update({ status: 'running', error: null })
  try {
    loading ??= (async () => {
      const want = engineCount()
      while (engines.length < want) engines.push(await Stockfish.start())
    })()
    await loading
  } catch (err) {
    loading = null
    running = false
    update({ status: 'error', error: err instanceof Error ? err.message : 'The engine failed to load.' })
    return
  }
  if (!running) return
  update({ engines: engines.length })
  engines.forEach((e) => {
    if (!busy.has(e)) void work(e)
  })
}

const busy = new Set<Stockfish>()

async function work(engine: Stockfish) {
  busy.add(engine)
  const gen = generation
  try {
    while (running && gen === generation) {
      const game = remaining()[0]
      if (!game) break
      taken.add(game.id)
      update({ inProgress: taken.size })
      const started = performance.now()
      const { uci } = replay(game)
      const out = await analyseMoves(engine, uci, NODES, () => !running || gen !== generation)
      taken.delete(game.id)
      if (!out) break
      const analysis: GameAnalysis = { ...out, source: 'engine' }
      results.set(game.id, analysis)
      void saveAnalysis(game.id, analysis)
      totalSeconds += (performance.now() - started) / 1000
      finishedGames++
      update({ inProgress: taken.size, secondsPerGame: totalSeconds / finishedGames })
    }
  } finally {
    busy.delete(engine)
  }
  // Paused and resumed while this engine was finishing a position: carry on with the new run.
  if (running && gen !== generation) {
    void work(engine)
    return
  }
  if (gen === generation && running && busy.size === 0 && remaining().length === 0) {
    running = false
    update({ status: 'done', inProgress: 0 })
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useAnalysis(): AnalysisSnapshot {
  return useSyncExternalStore(subscribe, () => snapshot)
}
