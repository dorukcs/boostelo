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
  return `${TC[g.timeClass]} chess at ${g.cc} on Chess.com: what ${g.ccTarget}s do better`
}

export function bandDescription(g: BandGuide): string {
  return `From ${n0(g.games)} ${g.timeClass} chess games: players rated about ${g.cc} on Chess.com make ${n1((g.all.level * g.movesPerGame) / 100)} mistakes a game, ${g.ccTarget}s ${n1((g.all.target * g.movesPerGame) / 100)} in the same positions. Where the gap is, and what to practise.`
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
