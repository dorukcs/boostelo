import type { GameAnalysis } from '../analytics/accuracy'
import { seedAnalyses, setGames } from '../engine/runner'
import type { Game, Platform, Profile, TimeClass } from '../types/game'
import { seedPlayer } from './useGames'

/**
 * Example players a visitor can open from the home page without typing a username: a saved
 * snapshot of real games and their engine analysis (public/examples/<slug>.json, captured with the
 * players' agreement), so the dashboard opens at once and never changes as their ratings do.
 */
export interface ExampleCard {
  slug: string
  /** Shown on the home page card. */
  mode: TimeClass
  rating: number
  platform: Platform
}

/** The home page's example cards. Their numbers come from the saved files (checked in a test). */
export const EXAMPLES: ExampleCard[] = [
  { slug: 'rapid', mode: 'rapid', rating: 1364, platform: 'chesscom' },
  { slug: 'blitz', mode: 'blitz', rating: 797, platform: 'chesscom' },
]

/** A saved example, as written by the capture (see public/examples). */
export interface ExampleData {
  platform: Platform
  username: string
  mode: TimeClass
  count: number
  /** When the games were saved, ms since the epoch. */
  capturedAt: number
  profile: Profile
  games: Game[]
  analyses: Record<string, GameAnalysis>
}

const loaded = new Map<string, Promise<ExampleData>>()

/** Loads an example once per visit and puts its games and analyses where the dashboard looks. */
export function loadExample(slug: string): Promise<ExampleData> {
  let p = loaded.get(slug)
  if (!p) {
    p = fetch(`/examples/${slug}.json`).then(async (r) => {
      if (!r.ok) throw new Error('That example is no longer available.')
      const data = (await r.json()) as ExampleData
      seedPlayer(data.platform, data.username, data.mode, data.count, data.profile, { games: data.games, complete: false })
      seedAnalyses(Object.entries(data.analyses))
      // Hand the runner the games now, so it reads 'done' before any page asks it to start.
      await setGames(data.games)
      return data
    })
    p.catch(() => loaded.delete(slug))
    loaded.set(slug, p)
  }
  return p
}
