// Reading the Lichess open database (CC0, https://database.lichess.org): PGN games into the
// site's own Game type, shared by the build scripts so they all read games the same way.

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { duration } from '../src/analytics/behaviour'
import type { Eval, Game, Outcome, TimeClass } from '../src/types/game'

/* ------------------------------------------------------------------------------------------------
 * PGN
 * ---------------------------------------------------------------------------------------------- */

export interface Parsed {
  headers: Record<string, string>
  moves: string[]
  clocks: number[]
  evals: (Eval | null)[]
}

export function parsePgn(headerLines: string[], movetext: string): Parsed {
  const headers: Record<string, string> = {}
  for (const l of headerLines) {
    const m = /^\[(\w+) "(.*)"\]$/.exec(l)
    if (m) headers[m[1]] = m[2]
  }
  const moves: string[] = []
  const clocks: number[] = []
  const evals: (Eval | null)[] = []
  // Tokens: a comment, or a move (move numbers and the result are skipped).
  const re = /\{([^}]*)\}|([^\s{}]+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(movetext))) {
    if (m[1] !== undefined) {
      const c = m[1]
      const clk = /\[%clk (\d+):(\d+):(\d+(?:\.\d+)?)\]/.exec(c)
      if (clk && clocks.length < moves.length) clocks.push(+clk[1] * 3600 + +clk[2] * 60 + +clk[3])
      const ev = /\[%eval (#?)(-?\d+(?:\.\d+)?)\]/.exec(c)
      if (ev && evals.length < moves.length) evals.push(ev[1] ? { mate: +ev[2] } : { cp: Math.round(+ev[2] * 100) })
    } else {
      const t = m[2]
      if (/^\d+\.+$/.test(t) || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(t) || /^\$\d+$/.test(t)) continue
      // Pad evals so they stay aligned with the moves.
      while (evals.length < moves.length) evals.push(null)
      moves.push(t.replace(/[?!]+$/, ''))
    }
  }
  return { headers, moves, clocks, evals }
}

/** Lichess's speed from the estimated game length (initial + 40 × increment). */
export function speedOf(tc: string): { timeClass: TimeClass; initial: number; increment: number } | null {
  const m = /^(\d+)\+(\d+)$/.exec(tc)
  if (!m) return null
  const initial = +m[1]
  const increment = +m[2]
  const est = initial + 40 * increment
  if (est >= 180 && est < 480) return { timeClass: 'blitz', initial, increment }
  if (est >= 480 && est < 1500) return { timeClass: 'rapid', initial, increment }
  return null
}

/** The game from White's side; `flip` gives Black's. */
export function toGame(p: Parsed): Game | null {
  const h = p.headers
  if (h.WhiteTitle === 'BOT' || h.BlackTitle === 'BOT') return null
  const speed = speedOf(h.TimeControl ?? '')
  if (!speed) return null
  const we = +h.WhiteElo
  const be = +h.BlackElo
  if (!we || !be || p.moves.length < 2) return null
  const result = h.Result
  const outcome: Outcome = result === '1-0' ? 'win' : result === '0-1' ? 'loss' : result === '1/2-1/2' ? 'draw' : ('' as Outcome)
  if (!outcome) return null
  const start = Date.parse(`${(h.UTCDate ?? '').replace(/\./g, '-')}T${h.UTCTime ?? '00:00:00'}Z`)
  const clocks = p.clocks.length === p.moves.length ? p.clocks : null
  let evals: Eval[] | null = null
  const plies = p.moves.length
  const ev = p.evals.slice(0, plies)
  // The mating move carries no eval: the side to move is mated.
  if (ev.length === plies - 1 && p.moves[plies - 1].endsWith('#')) ev.push({ mate: 0 })
  if (ev.length === plies && ev.every((e) => e !== null)) evals = ev as Eval[]
  const game: Game = {
    id: h.Site ?? '',
    platform: 'lichess',
    url: h.Site ?? '',
    timeClass: speed.timeClass,
    rated: true,
    endedAt: start,
    colour: 'white',
    outcome,
    termination: h.Termination ?? '',
    playerRating: we,
    ratingAfter: we + (+h.WhiteRatingDiff || 0),
    opponentRating: be,
    opponentName: h.Black ?? '',
    timeControl: { initial: speed.initial, increment: speed.increment },
    opening: { eco: h.ECO ?? null, name: h.Opening ?? null },
    moves: p.moves,
    clocks,
    evals,
  }
  // Ends when both clocks' use says it did.
  game.endedAt = start + duration(game)
  return game
}

export function flip(g: Game, white: string, black: string): Game {
  return {
    ...g,
    colour: 'black',
    outcome: g.outcome === 'win' ? 'loss' : g.outcome === 'loss' ? 'win' : 'draw',
    playerRating: g.opponentRating,
    opponentRating: g.playerRating,
    opponentName: white,
    ratingAfter: g.opponentRating,
    id: `${g.id}:${black}`,
  }
}

/**
 * Streams the start of one month's database file, decompressed, as UTF-8 text chunks. A local
 * copy of the file's start (data/raw/lichess-<month>-head.pgn.zst) is read instead when present,
 * since a long download can drop.
 */
export function streamMonth(month: string, bytes: string) {
  const url = `https://database.lichess.org/standard/lichess_db_standard_rated_${month}.pgn.zst`
  const local = `data/raw/lichess-${month}-head.pgn.zst`
  const source = existsSync(local) ? spawn('cat', [local]) : spawn('curl', ['-s', '-r', `0-${bytes}`, url])
  const zstd = spawn('zstd', ['-dc'], { stdio: ['pipe', 'pipe', 'ignore'] })
  source.stdout.pipe(zstd.stdin)
  zstd.stdin.on('error', () => {})
  zstd.stdout.setEncoding('utf8')
  return { url: existsSync(local) ? local : url, curl: source, text: zstd.stdout as AsyncIterable<string> }
}
