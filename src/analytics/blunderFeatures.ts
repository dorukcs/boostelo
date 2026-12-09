import { Chess, type Color } from 'chess.js'
import type { Game, Outcome } from '../types/game'
import { hasPieceEnPrise, type MoveFact } from './moves'
import type { AnalysedGame } from './weaknesses'

/**
 * The facts about a move the blunder-risk model reads, all known when the move is played: the
 * position before it and everything else known beforehand, plus the time spent on the move itself. The same code builds the training data from the Lichess
 * database (scripts/build-blunder-data.ts) and the rows for a player's own games on the site, so
 * a feature means exactly the same in both. Missing values are NaN, which the model handles.
 *
 * The order is the model's: never reorder or remove a feature without retraining.
 */
export const FEATURES = [
  'rating',
  'ratingGap',
  'blitz',
  'initial',
  'increment',
  'ply',
  'phase',
  'winBefore',
  'clockShare',
  'clock',
  'spent',
  'legalMoves',
  'inCheck',
  'ownMaterial',
  'oppMaterial',
  'ownEnPrise',
  'oppEnPrise',
  'opponentLoss',
  'sessionGame',
  'previousResult',
  'lossStreak',
] as const

export type Feature = (typeof FEATURES)[number]

/** Where the game sits in the player's session (`behaviour.sessions`). */
export interface Place {
  number: number
  previous: Outcome | null
  lossStreak: number
}

export interface BlunderRow {
  fact: MoveFact
  x: number[]
  /** Lichess's judgement: the move was a blunder. */
  blunder: boolean
}

const PHASE = { opening: 0, middlegame: 1, endgame: 2 } as const
const RESULT: Record<Outcome, number> = { loss: -1, draw: 0, win: 1 }
const MATERIAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 }

/** Each side's material in pawns (kings left out), from a FEN's board. */
export function material(fen: string): { w: number; b: number } {
  const out = { w: 0, b: 0 }
  for (const c of fen.split(' ')[0]) {
    const v = MATERIAL[c.toLowerCase()]
    if (v) out[c === c.toLowerCase() ? 'b' : 'w'] += v
  }
  return out
}

const num = (x: number | null | undefined) => (x === null || x === undefined || !Number.isFinite(x) ? NaN : x)

/**
 * One row per move of the player in an analysed game. `rating` and `opponentRating` are on
 * Lichess's scale (Chess.com ratings converted with `chesscomToLichess`), since the model was
 * trained on Lichess games.
 */
export function blunderRows(a: AnalysedGame, place: Place, rating: number, opponentRating: number): BlunderRow[] {
  const { game, facts } = a
  if (!facts.length) return []
  const byPly = new Map(facts.map((f) => [f.ply, f]))
  const me: Color = game.colour === 'white' ? 'w' : 'b'
  const enemy: Color = me === 'w' ? 'b' : 'w'
  const chess = new Chess()
  const rows: BlunderRow[] = []
  const last = facts[facts.length - 1].ply
  for (let ply = 0; ply <= last; ply++) {
    const f = byPly.get(ply)
    if (f) {
      const m = material(f.fen)
      rows.push({
        fact: f,
        blunder: f.judgement === 'blunder',
        x: [
          rating,
          opponentRating - rating,
          game.timeClass === 'blitz' ? 1 : 0,
          game.timeControl.initial,
          game.timeControl.increment,
          ply,
          PHASE[f.phase],
          f.before,
          num(f.clockShare),
          num(f.clock),
          num(f.spent),
          chess.moves().length,
          chess.inCheck() ? 1 : 0,
          m[me],
          m[enemy],
          hasPieceEnPrise(chess, me) ? 1 : 0,
          hasPieceEnPrise(chess, enemy) ? 1 : 0,
          num(f.opponentLoss),
          place.number,
          place.previous ? RESULT[place.previous] : NaN,
          place.lossStreak,
        ],
      })
    }
    try {
      chess.move(game.moves[ply])
    } catch {
      break
    }
  }
  return rows
}

/** A game's place from `behaviour.sessions`, in the shape `blunderRows` takes. */
export const placeOf = (s: { number: number; previous: Pick<Game, 'outcome'> | null; lossStreak: number }): Place => ({
  number: s.number,
  previous: s.previous?.outcome ?? null,
  lossStreak: s.lossStreak,
})
