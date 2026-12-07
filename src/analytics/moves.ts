import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js'
import type { Game } from '../types/game'
import { adviceJudgement, INITIAL_CP, isJudged, whiteWinPercent, winPercentFromCp, type GameAnalysis, type Judgement } from './accuracy'
import { OPENING_PLIES, type Phase } from './positions'

/** Everything known about one of the player's moves. */
export interface MoveFact {
  ply: number
  san: string
  /** Position before the move, for showing it on a board and for the engine's best move. */
  fen: string
  phase: Phase
  /** The player's win% before and after the move, and the drop between them (0 if it rose). */
  before: number
  after: number
  loss: number
  judgement: Judgement | null
  /** The engine's preferred move (UCI) where known. */
  best: string | null
  /** Seconds on the player's clock before the move, and as a share of the starting time. */
  clock: number | null
  clockShare: number | null
  /** Seconds spent on the move. */
  spent: number | null
  /** How much the opponent's previous move lowered their own win% (0 when it didn't). */
  opponentLoss: number | null
  /** After the move, a knight, bishop, rook or queen can be taken for free or by a cheaper piece. */
  leavesPieceEnPrise: boolean
}

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }

/** True when one of `side`'s pieces worth 3 or more is attacked and either undefended or attackable by something cheaper. */
export function hasPieceEnPrise(chess: Chess, side: Color): boolean {
  const enemy: Color = side === 'w' ? 'b' : 'w'
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq || sq.color !== side || VALUE[sq.type] < 3 || sq.type === 'k') continue
      const attackers = chess.attackers(sq.square as Square, enemy)
      if (attackers.length === 0) continue
      const defended = chess.attackers(sq.square as Square, side).length > 0
      const cheapest = Math.min(...attackers.map((a) => VALUE[chess.get(a)!.type]))
      // Undefended: anything can take it, the king included.
      if (!defended) return true
      if (cheapest < VALUE[sq.type]) return true
    }
  }
  return false
}

/**
 * The player's moves in one analysed game, with the facts the weakness categories use.
 * `phases[i]` is the phase before ply i (from `replay`).
 */
export function moveFacts(game: Game, analysis: GameAnalysis, phases: Phase[]): MoveFact[] {
  const chess = new Chess()
  const me: Color = game.colour === 'white' ? 'w' : 'b'
  const plies = Math.min(game.moves.length, analysis.evals.length)
  // White's win% before the first move and after every ply.
  const wins = [winPercentFromCp(INITIAL_CP)]
  for (let i = 0; i < plies; i++) wins.push(whiteWinPercent(analysis.evals[i], i))
  const mine = (w: number) => (me === 'w' ? w : 100 - w)

  const { initial, increment } = game.timeControl
  const facts: MoveFact[] = []
  for (let ply = 0; ply < plies; ply++) {
    const fen = chess.fen()
    const isMine = (ply % 2 === 0) === (me === 'w')
    let played: string
    try {
      const m = chess.move(game.moves[ply])
      played = m.from + m.to + (m.promotion ?? '')
    } catch {
      break
    }
    if (!isMine) continue

    const before = mine(wins[ply])
    const after = mine(wins[ply + 1])
    const loss = Math.max(0, before - after)
    const clocks = game.clocks
    const clock = clocks ? (ply >= 2 ? clocks[ply - 2] : initial) : null
    const spent = clocks && clock !== null ? Math.max(0, clock - clocks[ply] + increment) : null
    facts.push({
      ply,
      san: game.moves[ply],
      fen,
      phase: phases[ply] ?? (ply < OPENING_PLIES ? 'opening' : 'middlegame'),
      before,
      after,
      loss,
      judgement: isJudged(analysis, ply, played)
        ? adviceJudgement(ply === 0 ? { cp: INITIAL_CP } : analysis.evals[ply - 1], analysis.evals[ply], me === 'w')
        : null,
      best: analysis.best?.[ply] ?? null,
      clock,
      clockShare: clock !== null && initial > 0 ? clock / initial : null,
      spent,
      // The opponent's previous move, from their side: their win% fell by what ours rose.
      opponentLoss: ply >= 1 ? Math.max(0, mine(wins[ply]) - mine(wins[ply - 1])) : null,
      leavesPieceEnPrise: hasPieceEnPrise(chess, me),
    })
  }
  return facts
}

/** The move number and SAN as a reader expects them, e.g. "23.Qxd4" or "23…Qxd4". */
export function moveLabel(ply: number, san: string): string {
  const n = Math.floor(ply / 2) + 1
  return ply % 2 === 0 ? `${n}.${san}` : `${n}…${san}`
}

/** The engine's UCI move in SAN for the position `fen`, or null if it doesn't fit. */
export function uciToSan(fen: string, uci: string | null): string | null {
  if (!uci) return null
  try {
    const chess = new Chess(fen)
    return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san
  } catch {
    return null
  }
}

/** A link to the game at this move, where the platform supports one. */
export function moveUrl(game: Pick<Game, 'platform' | 'url'>, ply: number): string {
  return game.platform === 'lichess' ? `${game.url}#${ply + 1}` : `${game.url}?move=${ply + 1}`
}
