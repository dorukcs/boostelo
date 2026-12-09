import { useSyncExternalStore } from 'react'
import type { GameAnalysis } from '../analytics/accuracy'
import { replay } from '../analytics/positions'
import type { Game } from '../types/game'
import { loadAnalyses, saveAnalysis } from './cache'
import { analyseMoves, Stockfish } from './stockfish'

/**
 * Nodes searched per position (close calls get 4×, decided positions less; see analyseMoves).
 * 35k matched 50k against Lichess's analysis on 130 games, and twice 50k (the old "Thorough"
 * setting) moved accuracy by under a point, so there's no depth choice.
 */
export const NODES = 35_000

/** How many engines run at once: Gentle about half the cores, Balanced all but one, Fast all; phones and tablets get fewer. */
export type Speed = 'gentle' | 'balanced' | 'fast'

export interface Settings {
  speed: Speed
}

const DEFAULT_SETTINGS: Settings = { speed: 'balanced' }
const SETTINGS_KEY = 'boostelo:engine-settings'

function readSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<Settings>
    return {
      speed: saved.speed === 'gentle' || saved.speed === 'fast' ? saved.speed : DEFAULT_SETTINGS.speed,
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

/** The device's cores, and whether it's a phone or tablet (a coarse pointer, i.e. a touchscreen). */
function device(): { cores: number; handheld: boolean } {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2
  let handheld = false
  try {
    handheld = matchMedia('(pointer: coarse)').matches
  } catch {
    // No matchMedia: treat as a computer.
  }
  return { cores, handheld }
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

/** Engines to run for each speed on this device. */
export function enginesForSpeed(speed: Speed, d = device()): number {
  if (speed === 'gentle') return d.handheld ? clamp(Math.floor(d.cores / 2), 1, 2) : clamp(Math.floor(d.cores / 2), 1, 8)
  if (speed === 'fast') return d.handheld ? clamp(d.cores - 1, 1, 5) : clamp(d.cores, 1, 16)
  return d.handheld ? clamp(d.cores - 1, 1, 3) : clamp(d.cores - 1, 1, 12)
}

/** Analysis runs newest game first and reports these checkpoints on the way to the whole set. */
export const CHECKPOINTS = [20, 100]

/**
 * idle: nothing analysed yet for these games, so opening an engine page starts it.
 * waiting: some games already analysed by the engine and more selected; it waits for the player to ask.
 */
export type RunStatus = 'idle' | 'waiting' | 'running' | 'paused' | 'done' | 'error'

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
  settings: Settings
  /** How many of the newest selected games this run covers (AUTO_GAMES until the player asks for all). */
  limit: number
}

const results = new Map<string, GameAnalysis>()
let snapshot: AnalysisSnapshot = {
  status: 'idle',
  results,
  inProgress: 0,
  engines: 0,
  secondsPerGame: null,
  error: null,
  settings: readSettings(),
  limit: 100,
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
const busy = new Set<Stockfish>()
let running = false
/** Bumped on every pause, so engines abandon the game they're on. */
let generation = 0
let totalSeconds = 0
let finishedGames = 0

/** Resolved whenever the last busy engine stops, so a settings change can wait for it. */
let onIdle: (() => void)[] = []
const whenIdle = () => (busy.size === 0 ? Promise.resolve() : new Promise<void>((r) => onIdle.push(r)))

/**
 * Changes the speed and remembers the choice in this browser. A running analysis restarts
 * with the new settings; the games the engines were on start again.
 */
export async function changeSettings(patch: Partial<Settings>): Promise<void> {
  const settings = { ...snapshot.settings, ...patch }
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    // Storage blocked: the choice lasts this visit.
  }
  const wasRunning = running
  if (wasRunning) pause()
  update({ settings })
  await whenIdle()
  const want = enginesForSpeed(settings.speed)
  while (engines.length > want) engines.pop()!.stop()
  update({ engines: engines.length })
  if (wasRunning) start()
}

/**
 * How many of the newest games the engines analyse on their own. The rest of the selection waits
 * for an "Analyse N more games" click, so a big selection doesn't keep the engines busy for long.
 */
export const AUTO_GAMES = 100
let limit = AUTO_GAMES

const unanalysed = (games: Game[]) => games.filter((g) => !results.has(g.id) && !taken.has(g.id))
const remaining = () => unanalysed(job.slice(0, limit))

/**
 * Sets the games to analyse (the dashboard's current selection, newest first) and loads what's
 * already known: Lichess's own analysis, then this browser's cache.
 */
export async function setGames(games: Game[], auto = AUTO_GAMES): Promise<void> {
  job = games
  if (!running) {
    limit = auto
    update({ limit })
  }
  for (const g of games) {
    if (g.evals && !results.has(g.id)) {
      results.set(g.id, { evals: g.evals, best: g.bestMoves ?? null, source: 'lichess' })
    }
  }
  const missing = games.filter((g) => !results.has(g.id)).map((g) => g.id)
  if (missing.length) {
    const cached = await loadAnalyses(missing)
    if (job !== games) return
    cached.forEach((a, id) => results.set(id, a))
  }
  if (running) {
    if (remaining().length) void startEngines()
  } else {
    const someAnalysed = games.some((g) => results.get(g.id)?.source === 'engine')
    update({
      status: !unanalysed(games).length
        ? 'done'
        : snapshot.status === 'paused'
          ? 'paused'
          : someAnalysed || !remaining().length
            ? 'waiting'
            : 'idle',
    })
  }
}

/** Adds analyses known in advance (a saved example's), so the engines skip those games. */
export function seedAnalyses(analyses: Iterable<[string, GameAnalysis]>): void {
  for (const [id, a] of analyses) results.set(id, a)
  update()
}

/** Starts or resumes the engines. From 'waiting' (the player asked for more), every selected game. */
export function start(): void {
  if (running) return
  if (snapshot.status === 'waiting') {
    limit = Infinity
    update({ limit })
  }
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
      while (engines.length < enginesForSpeed(snapshot.settings.speed)) engines.push(await Stockfish.start())
    })()
    await loading
    loading = null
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
      const nodes = NODES
      const out = await analyseMoves(engine, uci, nodes, () => !running || gen !== generation)
      taken.delete(game.id)
      if (!out) break
      const analysis: GameAnalysis = { ...out, source: 'engine', nodes }
      results.set(game.id, analysis)
      void saveAnalysis(game.id, analysis)
      totalSeconds += (performance.now() - started) / 1000
      finishedGames++
      update({ inProgress: taken.size, secondsPerGame: totalSeconds / finishedGames })
    }
  } finally {
    busy.delete(engine)
    if (busy.size === 0) {
      onIdle.forEach((r) => r())
      onIdle = []
    }
  }
  // Paused and resumed while this engine was finishing a position: carry on with the new run.
  if (running && gen !== generation) {
    void work(engine)
    return
  }
  if (gen === generation && running && busy.size === 0 && remaining().length === 0) {
    running = false
    update({ status: unanalysed(job).length ? 'waiting' : 'done', inProgress: 0 })
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useAnalysis(): AnalysisSnapshot {
  return useSyncExternalStore(subscribe, () => snapshot)
}
