import { useMemo } from 'react'
import { replay, type Phase, type Replay } from '../analytics/positions'
import { analyseGame, skillProfile, withHigherFocus, type AnalysedGame, type SkillProfile } from '../analytics/weaknesses'
import { LEVEL, OPPONENTS, skillTarget, useBenchmark, type BenchmarkState, type Who } from './useBenchmark'
import { useAnalysis } from '../engine/runner'
import type { Game } from '../types/game'

/** The skill profile (and the engine parts of the behaviour page) need this many analysed games. */
export const MIN_PROFILE_GAMES = 20

/** Replays are pure and games don't change, so keep each one for the visit. */
const replayCache = new Map<string, Replay>()

/** A game's replay (UCI moves and phases), kept per game so each game is replayed once. */
export function replayOf(game: Game): Replay {
  let r = replayCache.get(game.id)
  if (!r) {
    r = replay(game)
    replayCache.set(game.id, r)
  }
  return r
}

export const phasesOf = (game: Game): Phase[] => replayOf(game).phases

/** Move facts for both sides, kept per game and analysis so each game is replayed once. */
const analysedCache = new Map<string, AnalysedGame>()

export interface AnalysedGames {
  /** The selected games the engine (or Lichess) has analysed, with both sides' move facts. */
  analysed: AnalysedGame[]
  total: number
}

/** The selected games' move facts, updated as the engine finishes each game. */
export function useAnalysedGames(games: Game[]): AnalysedGames {
  const a = useAnalysis()
  const done = games.filter((g) => a.results.has(g.id))
  const analysed = useMemo(
    () =>
      done.map((g) => {
        const result = a.results.get(g.id)!
        const key = `${g.id}:${result.source}:${result.nodes ?? ''}`
        let facts = analysedCache.get(key)
        if (!facts) {
          facts = analyseGame(g, result, phasesOf(g))
          analysedCache.set(key, facts)
        }
        return facts
      }),
    // Recompute when another game finishes, not on every progress tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [done.length, games],
  )
  return { analysed, total: games.length }
}

export interface SkillProfileState {
  /** Against players at the player's rating (or the opponents, without the database); its training
   *  focus also counts the gaps to stronger players. */
  profile: SkillProfile | null
  /** Who `profile` compares with. */
  base: Who
  /** The same skills against players rated about 200 higher, when that comparison is available. */
  higher: SkillProfile | null
  bench: BenchmarkState
  analysed: number
  total: number
}

/** The skill profile of the selected games, updated as the engine finishes each one. */
export function useSkillProfile(games: Game[]): SkillProfileState {
  const { analysed, total } = useAnalysedGames(games)
  const bench = useBenchmark(games)
  const ready = bench.kind === 'ready' ? bench.bench : null
  const levelTarget = useMemo(() => ready && skillTarget(ready.levelPool), [ready])
  const base = useMemo(
    () => (analysed.length < MIN_PROFILE_GAMES ? null : skillProfile(analysed, games, levelTarget ?? undefined)),
    [analysed, games, levelTarget],
  )
  const higher = useMemo(() => {
    const target = ready?.targetPool && skillTarget(ready.targetPool)
    return base && target ? skillProfile(analysed, games, target) : null
  }, [base, ready, analysed, games])
  const profile = useMemo(() => (base && higher ? withHigherFocus(base, higher) : base), [base, higher])
  return { profile, base: levelTarget ? LEVEL : OPPONENTS, higher, bench, analysed: analysed.length, total }
}
