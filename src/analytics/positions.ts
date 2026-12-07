import { Chess } from 'chess.js'
import type { Game } from '../types/game'

export type Phase = 'opening' | 'middlegame' | 'endgame'

export interface Replay {
  /** Each ply in UCI notation (e.g. "e2e4", "e7e8q"), for the engine. */
  uci: string[]
  /** The game phase of the position before each ply. */
  phases: Phase[]
  /** How the final position ended the game, if it did on the board. */
  final: 'checkmate' | 'stalemate' | null
}

/** Plies before this count as the opening, unless the position is already an endgame. */
export const OPENING_PLIES = 20

/**
 * An endgame here means at most six queens, rooks, bishops and knights left on the board in all,
 * close to the material rule Lichess uses to split games into phases.
 */
const ENDGAME_PIECES = 6

/** Replays a game's SAN moves. Stops early if a move is illegal (it shouldn't be). */
export function replay(game: Pick<Game, 'moves'>): Replay {
  const chess = new Chess()
  const uci: string[] = []
  const phases: Phase[] = []
  for (const [ply, san] of game.moves.entries()) {
    phases.push(phaseOf(chess, ply))
    let move
    try {
      move = chess.move(san)
    } catch {
      break
    }
    uci.push(move.from + move.to + (move.promotion ?? ''))
  }
  return {
    uci,
    phases,
    final: chess.isCheckmate() ? 'checkmate' : chess.isStalemate() ? 'stalemate' : null,
  }
}

function phaseOf(chess: Chess, ply: number): Phase {
  let pieces = 0
  for (const row of chess.board()) {
    for (const sq of row) if (sq && sq.type !== 'p' && sq.type !== 'k') pieces++
  }
  if (pieces <= ENDGAME_PIECES) return 'endgame'
  return ply < OPENING_PLIES ? 'opening' : 'middlegame'
}
