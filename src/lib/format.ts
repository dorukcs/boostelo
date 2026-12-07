export const pct = (x: number) => `${Math.round(x * 100)}%`

/** Signed percentage points, e.g. "+3.2 pts". */
export const signedPts = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(1)} pts`

export const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n)}`

export const shortDate = (t: number) =>
  new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: '2-digit' })

export const PLATFORM_LABEL = { chesscom: 'Chess.com', lichess: 'Lichess' } as const

/** Result colours, validated for the dark surface (zinc-900). Always shown with a text label too. */
export const RESULT_COLOUR = { win: '#10b981', draw: '#6b8ac9', loss: '#e5484d' } as const
