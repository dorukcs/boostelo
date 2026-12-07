import { useMemo } from 'react'
import { replay, type Phase } from '../analytics/positions'
import { analyseGame, skillProfile, type AnalysedGame, type SkillProfile } from '../analytics/weaknesses'
import { useAnalysis } from '../engine/runner'
import type { Game } from '../types/game'

/** The skill profile needs this many analysed games before it says anything. */
export const MIN_PROFILE_GAMES = 20

/** Replays are pure and games don't change, so keep each game's phases for the visit. */
const phaseCache = new Map<string, Phase[]>()
export function phasesOf(game: Game): Phase[] {
  let phases = phaseCache.get(game.id)
  if (!phases) {
    phases = replay(game).phases
    phaseCache.set(game.id, phases)
  }
  return phases
}

/** Move facts for both sides, kept per game and analysis so each game is replayed once. */
const analysedCache = new Map<string, AnalysedGame>()

export interface SkillProfileState {
  profile: SkillProfile | null
  analysed: number
  total: number
}

/** The skill profile of the selected games, updated as the engine finishes each one. */
export function useSkillProfile(games: Game[]): SkillProfileState {
  const a = useAnalysis()
  const analysed = games.filter((g) => a.results.has(g.id))
  const profile = useMemo(() => {
    if (analysed.length < MIN_PROFILE_GAMES) return null
    const list = analysed.map((g) => {
      const result = a.results.get(g.id)!
      const key = `${g.id}:${result.source}:${result.nodes ?? ''}`
      let facts = analysedCache.get(key)
      if (!facts) {
        facts = analyseGame(g, result, phasesOf(g))
        analysedCache.set(key, facts)
      }
      return facts
    })
    return skillProfile(list, games)
    // Recompute when another game finishes, not on every progress tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysed.length, games])
  return { profile, analysed: analysed.length, total: games.length }
}
