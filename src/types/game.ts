export type Platform = 'chesscom' | 'lichess'

/** BoostElo only analyses rapid and blitz, and never mixes them. */
export type TimeClass = 'rapid' | 'blitz'

export type Colour = 'white' | 'black'

export type Outcome = 'win' | 'draw' | 'loss'

/** Engine evaluation from White's point of view. */
export type Eval = { cp: number } | { mate: number }

/** One game, in the same shape whichever platform it came from, seen from the analysed player's side. */
export interface Game {
  /** Platform-prefixed, e.g. "lichess:iet0Heir", so ids never collide across platforms. */
  id: string
  platform: Platform
  url: string
  timeClass: TimeClass
  rated: boolean
  /** Milliseconds since the epoch. */
  endedAt: number
  colour: Colour
  outcome: Outcome
  /** How the game ended, as the platform reports it (e.g. "resigned", "outoftime"). */
  termination: string
  playerRating: number
  opponentRating: number
  opponentName: string
  /** Seconds. */
  timeControl: { initial: number; increment: number }
  opening: { eco: string | null; name: string | null }
  /** SAN moves for both sides, in order. */
  moves: string[]
  /** Seconds left on the mover's clock after each ply, or null when the platform gave none. */
  clocks: number[] | null
  /** One eval per ply when the platform already analysed the game (Lichess only), else null. */
  evals: Eval[] | null
}
