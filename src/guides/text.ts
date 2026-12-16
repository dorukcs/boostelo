/* Names, numbers and paths shared by the guide pages and their build script. */
import type { TimeClass } from '../types/game'
import type { BandGuide } from './data'

export const n0 = (x: number) => Math.round(x).toLocaleString('en-GB')
export const n1 = (x: number) => x.toFixed(1)
export const pct = (x: number) => `${Math.round(x * 100)}%`
export const TC: Record<TimeClass, string> = { rapid: 'Rapid', blitz: 'Blitz' }

/** A band's page, by its Chess.com rating (`BandGuide.cc`). */
export const bandPath = (tc: TimeClass, cc: number) => `/guides/${tc}/${cc}`

export function bandTitle(g: BandGuide): string {
  // Titles only say "Elo": it's the word people search, and Google bolds it in results. Copy says "rating".
  return `Is ${g.cc} Elo good in ${g.timeClass}? What ${n0(guideGamesAtLeast(g))}+ games reveal`
}

/** A floor on the distinct games behind a guide: each band counts a game once per player in it, so a game
 *  can count twice across the two bands. Rounded down to the thousand (hundred below 10,000). */
export function guideGamesAtLeast(g: BandGuide): number {
  const games = (g.games + g.targetGames) / 2
  const step = games >= 10000 ? 1000 : 100
  return Math.floor(games / step) * step
}

export function bandDescription(g: BandGuide): string {
  return `At about ${g.cc} on Chess.com, players make ${n1((g.all.level * g.movesPerGame) / 100)} mistakes a ${g.timeClass} game; ${g.ccTarget}s make ${n1((g.all.target * g.movesPerGame) / 100)} in the same positions. See the gap and what to practise.`
}


/** The "How to improve" reports, one per game type. */
export const IMPROVE_PATH: Record<TimeClass, string> = {
  rapid: '/guides/how-to-improve-at-rapid-chess',
  blitz: '/guides/how-to-improve-at-blitz-chess',
}
export const IMPROVE_TITLE: Record<TimeClass, string> = {
  rapid: 'How to improve at rapid chess: what the data shows',
  blitz: 'How to improve at blitz chess: what the data shows',
}
