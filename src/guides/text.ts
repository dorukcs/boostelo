/* Names, numbers and paths shared by the guide pages and their build script. */
import type { TimeClass } from '../types/game'
import type { BandGuide } from './data'

export const n0 = (x: number) => Math.round(x).toLocaleString('en-GB')
export const n1 = (x: number) => x.toFixed(1)
export const pct = (x: number) => `${Math.round(x * 100)}%`
export const TC: Record<TimeClass, string> = { rapid: 'Rapid', blitz: 'Blitz' }

/** A Chess.com equivalent; the conversion stops at 100, so the lowest bands read "≤ 100". */
export const chesscomLabel = (r: number) => (r <= 100 ? '≤ 100' : String(r))

export const bandPath = (tc: TimeClass, r: number) => `/guides/${tc}/${r}`

export function bandTitle(g: BandGuide): string {
  return `${TC[g.timeClass]} chess at ${g.rating}: what ${g.target}s do better`
}

export function bandDescription(g: BandGuide): string {
  return `From ${n0(g.games)} ${g.timeClass} chess games: players rated ${g.rating} make ${n1((g.all.level * g.movesPerGame) / 100)} mistakes a game, ${g.target}s ${n1((g.all.target * g.movesPerGame) / 100)} in the same positions. Where the gap is, and what to practise.`
}

