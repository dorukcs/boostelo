export type Platform = 'chesscom' | 'lichess'

/** Totals and ratings from the player's profile, so the page knows them before loading games. */
export interface Profile {
  /** The name as the platform spells it. */
  username: string
  modes: Record<TimeClass, { games: number; rating: number | null; best: number | null }>
}

export interface FetchedGames {
  /** Newest first. */
  games: Game[]
  /** False when a limit cut the history short. */
  complete: boolean
}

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
  /** The player's rating going into the game (the one expected scores use). */
  playerRating: number
  /** The player's rating once the game was over. */
  ratingAfter: number
  /** The opponent's rating; on Chess.com this is their rating after the game, a few points off. */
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
  /**
   * With `evals`: Lichess's best move (UCI) in the position before each ply, given only where the
   * move played was an inaccuracy or worse.
   */
  bestMoves?: (string | null)[] | null
}
