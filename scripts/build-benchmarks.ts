// Builds the rating-band benchmarks behind the "Players rated higher" comparisons, from the Lichess
// open database (CC0, https://database.lichess.org).
//
//   npm run benchmarks            (needs `curl` and `zstd`; streams the first ~3 GB of one month)
//   npm run benchmarks -- 2026-11 4000000000      (month, bytes to read)
//
// It reuses the site's own analytics (src/analytics), so every number means exactly what it means
// on the site. For each game type and 100-point rating band it writes, to public/benchmarks/:
// - skills: moves and mistakes per skill and win% band, from games Lichess had analysed (evals),
//   and points from clearly won or lost positions;
// - openings: games, points and expected points per opening family and colour;
// - behaviour: score minus expected by session place, previous result and rating gap, pace after
//   a loss, time trouble, time by phase, and mistakes by clock and balance.
// Bot games are left out. Ratings are the pre-game ratings the database records.

import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { fileURLToPath } from 'node:url'
import { ERROR_LOSS, analyseGame, band as winBand, BANDS, RULES, WINNING, LOSING, type AnalysedGame } from '../src/analytics/weaknesses'
import { replay, type Phase } from '../src/analytics/positions'
import { expectedScore, points } from '../src/analytics/overview'
import { splitLichessName } from '../src/analytics/openings'
import {
  AFTER_GROUPS, BALANCES, CLOCK_BANDS, duration, LOW_TIME, lowestClock, paceOf, playerSide, RATING_GAPS, residual,
  SESSION_GAP, SESSION_GROUPS,
} from '../src/analytics/behaviour'
import type { Colour, Eval, Game, Outcome, TimeClass } from '../src/types/game'

const BAND = 100
const MIN_BAND = 400
const MAX_BAND = 2800
const NB = BANDS.length + 1
const bandOf = (r: number) => Math.min(MAX_BAND, Math.max(MIN_BAND, Math.floor(r / BAND) * BAND))

/* ------------------------------------------------------------------------------------------------
 * PGN
 * ---------------------------------------------------------------------------------------------- */

interface Parsed {
  headers: Record<string, string>
  moves: string[]
  clocks: number[]
  evals: (Eval | null)[]
}

function parsePgn(headerLines: string[], movetext: string): Parsed {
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
function speedOf(tc: string): { timeClass: TimeClass; initial: number; increment: number } | null {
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
function toGame(p: Parsed): Game | null {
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

function flip(g: Game, white: string, black: string): Game {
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

/* ------------------------------------------------------------------------------------------------
 * Engine-analysed games (in worker threads): skills, mistakes by clock and balance, time by phase
 * ---------------------------------------------------------------------------------------------- */

const zeros = () => Array<number>(NB).fill(0)

interface EngineBand {
  games: number
  /** Per skill (and 'all' moves): moves and mistakes by win% band. */
  moves: Record<string, number[]>
  errors: Record<string, number[]>
  /** [games reaching the position, points scored]. */
  converting: [number, number]
  defending: [number, number]
  clockMoves: Record<string, number[]>
  clockErrors: Record<string, number[]>
  balanceMoves: Record<string, number[]>
  balanceErrors: Record<string, number[]>
  /** [games, sum of opening share, middlegame share, endgame share] of the time used. */
  phaseShare: [number, number, number, number]
}

const newEngineBand = (): EngineBand => ({
  games: 0,
  moves: {},
  errors: {},
  converting: [0, 0],
  defending: [0, 0],
  clockMoves: {},
  clockErrors: {},
  balanceMoves: {},
  balanceErrors: {},
  phaseShare: [0, 0, 0, 0],
})

function add(rec: Record<string, number[]>, key: string, wb: number, n = 1) {
  ;(rec[key] ??= zeros())[wb] += n
}

function engineSide(b: EngineBand, a: AnalysedGame, phases: Phase[]) {
  const { game, facts } = a
  b.games++
  for (const f of facts) {
    const wb = winBand(f.before)
    const err = f.loss >= ERROR_LOSS
    add(b.moves, 'all', wb)
    if (err) add(b.errors, 'all', wb)
    for (const rule of RULES) {
      if (rule.situation && !rule.situation(f, game)) continue
      add(b.moves, rule.id, wb)
      if (err && (rule.error ? rule.error(f) : true)) add(b.errors, rule.id, wb)
    }
    for (const c of CLOCK_BANDS) {
      if (f.clockShare === null || !c.test(f.clockShare)) continue
      add(b.clockMoves, c.label, wb)
      if (err) add(b.clockErrors, c.label, wb)
    }
    for (const c of BALANCES) {
      if (!c.test(f.before)) continue
      add(b.balanceMoves, c.label, wb)
      if (err) add(b.balanceErrors, c.label, wb)
    }
  }
  const pts = points(game.outcome)
  if (facts.some((f) => f.before >= WINNING)) {
    b.converting[0]++
    b.converting[1] += pts
  }
  if (facts.some((f) => f.before <= LOSING)) {
    b.defending[0]++
    b.defending[1] += pts
  }
  // Time by phase, as behaviour.ts measures it: from each side's second move.
  if (game.clocks && game.clocks.length >= 20) {
    const side = playerSide(game)
    const spent = { opening: 0, middlegame: 0, endgame: 0 }
    for (let ply = 2 + side; ply < Math.min(game.clocks.length, phases.length); ply += 2) {
      spent[phases[ply]] += Math.max(0, game.clocks[ply - 2] - game.clocks[ply] + game.timeControl.increment)
    }
    const total = spent.opening + spent.middlegame + spent.endgame
    if (total > 0) {
      b.phaseShare[0]++
      b.phaseShare[1] += spent.opening / total
      b.phaseShare[2] += spent.middlegame / total
      b.phaseShare[3] += spent.endgame / total
    }
  }
}

type EngineStats = Record<TimeClass, Record<number, EngineBand>>

function runWorker() {
  const stats: EngineStats = { rapid: {}, blitz: {} }
  parentPort!.on('message', (msg: { pgns?: [string[], string][]; done?: boolean }) => {
    if (msg.done) {
      parentPort!.postMessage(stats)
      return
    }
    for (const [headerLines, movetext] of msg.pgns!) {
      try {
        const p = parsePgn(headerLines, movetext)
        const g = toGame(p)
        if (!g || !g.evals) continue
        const analysis = { evals: g.evals, best: null, source: 'lichess' as const }
        const phases = replay(g).phases
        const white = analyseGame(g, analysis, phases)
        const blackGame = flip(g, p.headers.White, p.headers.Black)
        const black: AnalysedGame = { game: blackGame, facts: white.opponent, opponent: white.facts }
        const per = stats[g.timeClass]
        engineSide((per[bandOf(g.playerRating)] ??= newEngineBand()), white, phases)
        engineSide((per[bandOf(blackGame.playerRating)] ??= newEngineBand()), black, phases)
      } catch {
        // An illegal or unreadable game: skip it.
      }
    }
    parentPort!.postMessage({ ack: true })
  })
}

/* ------------------------------------------------------------------------------------------------
 * Every game (main thread, in order): openings and results-based behaviour
 * ---------------------------------------------------------------------------------------------- */

/** [n, sum, sum of squares] of score minus expected, in percentage points. */
type Moments = [number, number, number]
const moments = (): Moments => [0, 0, 0]
const push = (m: Moments, x: number) => {
  m[0]++
  m[1] += x
  m[2] += x * x
}

interface ResultBand {
  games: number
  ratingGap: Record<string, Moments>
  session: Record<string, Moments>
  after: Record<string, Moments>
  /** Pace (time per move against a 40-move budget) after a loss, and after a win or draw. */
  paceAfterLoss: Moments
  paceOtherwise: Moments
  /** Games with clocks, and those where the player's clock fell below 10%. */
  lowTime: [number, number]
  withTrouble: Moments
  withoutTrouble: Moments
  /** Per colour and opening family: [games, points, expected points]. */
  openings: Record<Colour, Record<string, [number, number, number]>>
}

const newResultBand = (): ResultBand => ({
  games: 0,
  ratingGap: {},
  session: {},
  after: {},
  paceAfterLoss: moments(),
  paceOtherwise: moments(),
  lowTime: [0, 0],
  withTrouble: moments(),
  withoutTrouble: moments(),
  openings: { white: {}, black: {} },
})

interface SessionState {
  end: number
  number: number
  outcome: Outcome
  lossStreak: number
}

function resultSide(b: ResultBand, g: Game, start: number, players: Map<string, SessionState>, name: string) {
  b.games++
  const r = residual(g)
  for (const gap of RATING_GAPS) if (gap.test(g)) push((b.ratingGap[gap.label] ??= moments()), r)

  // A fresh copy: the name is a slice of a 64 KB chunk of text, which a Map key would keep alive.
  name = Buffer.from(name, 'utf8').toString('utf8')
  const prev = players.get(name)
  const same = prev !== undefined && start - prev.end <= SESSION_GAP && start >= prev.end - 60_000
  const place = {
    number: same ? prev.number + 1 : 1,
    previous: same ? { outcome: prev.outcome } : null,
    lossStreak: same ? (prev.outcome === 'loss' ? prev.lossStreak + 1 : 0) : 0,
  }
  players.set(name, { end: g.endedAt, number: place.number, outcome: g.outcome, lossStreak: place.lossStreak })
  for (const s of SESSION_GROUPS) if (s.test(place)) push((b.session[s.label] ??= moments()), r)
  if (place.previous) {
    for (const s of AFTER_GROUPS) if (s.test(place)) push((b.after[s.label] ??= moments()), r)
    const pace = paceOf(g)
    if (pace !== null) push(place.previous.outcome === 'loss' ? b.paceAfterLoss : b.paceOtherwise, pace)
  }

  if (g.clocks && g.clocks.length >= 20) {
    b.lowTime[0]++
    const trouble = (lowestClock(g, playerSide(g)) ?? 1) < LOW_TIME
    if (trouble) b.lowTime[1]++
    push(trouble ? b.withTrouble : b.withoutTrouble, r)
  }

  const family = g.opening.name ? splitLichessName(g.opening.name).family : null
  if (family) {
    const o = (b.openings[g.colour][family] ??= [0, 0, 0])
    o[0]++
    o[1] += points(g.outcome)
    o[2] += expectedScore(g.playerRating, g.opponentRating)
  }
}

/* ------------------------------------------------------------------------------------------------
 * Main
 * ---------------------------------------------------------------------------------------------- */

const round = (x: number, d = 4) => Math.round(x * 10 ** d) / 10 ** d

/** Smaller files: rounded sums, and opening families with too few games dropped. */
function compact(b: ResultBand) {
  const mom = (m: Moments) => [m[0], round(m[1], 2), round(m[2], 1)]
  const rec = (r: Record<string, Moments>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, mom(v)]))
  const openings = (c: Colour) =>
    Object.fromEntries(
      Object.entries(b.openings[c])
        .filter(([, v]) => v[0] >= 30)
        .map(([k, v]) => [k, [v[0], round(v[1], 1), round(v[2], 1)]]),
    )
  return {
    games: b.games,
    ratingGap: rec(b.ratingGap),
    session: rec(b.session),
    after: rec(b.after),
    paceAfterLoss: mom(b.paceAfterLoss),
    paceOtherwise: mom(b.paceOtherwise),
    lowTime: b.lowTime,
    withTrouble: mom(b.withTrouble),
    withoutTrouble: mom(b.withoutTrouble),
    openings: { white: openings('white'), black: openings('black') },
  }
}

function mergeEngine(into: EngineStats, from: EngineStats) {
  for (const tc of ['rapid', 'blitz'] as const) {
    for (const [k, b] of Object.entries(from[tc])) {
      const t = (into[tc][+k] ??= newEngineBand())
      t.games += b.games
      for (const f of ['moves', 'errors', 'clockMoves', 'clockErrors', 'balanceMoves', 'balanceErrors'] as const) {
        for (const [key, arr] of Object.entries(b[f])) arr.forEach((n, i) => add(t[f], key, i, n))
      }
      t.converting = [t.converting[0] + b.converting[0], t.converting[1] + b.converting[1]]
      t.defending = [t.defending[0] + b.defending[0], t.defending[1] + b.defending[1]]
      t.phaseShare = t.phaseShare.map((x, i) => x + b.phaseShare[i]) as EngineBand['phaseShare']
    }
  }
}

async function main() {
  const month = process.argv[2] ?? '2026-11'
  const bytes = process.argv[3] ?? '3000000000'
  const url = `https://database.lichess.org/standard/lichess_db_standard_rated_${month}.pgn.zst`
  console.log(`Reading the first ${(+bytes / 1e9).toFixed(1)} GB of ${url}`)

  const curl = spawn('curl', ['-s', '-r', `0-${bytes}`, url])
  const zstd = spawn('zstd', ['-dc'], { stdio: ['pipe', 'pipe', 'ignore'] })
  curl.stdout.pipe(zstd.stdin)
  zstd.stdin.on('error', () => {})

  const workers = Array.from({ length: Math.max(1, availableParallelism() - 2) }, () => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { worker: true } })
    return { w, busy: 0 }
  })
  const BATCH = 200
  let batch: [string[], string][] = []
  const send = async () => {
    // Keep a few batches in flight per worker so reading never waits long.
    for (;;) {
      const free = workers.find((x) => x.busy < 3)
      if (free) {
        free.busy++
        free.w.postMessage({ pgns: batch })
        batch = []
        return
      }
      await new Promise((r) => setTimeout(r, 5))
    }
  }
  for (const x of workers) x.w.on('message', (m: { ack?: boolean }) => m.ack && x.busy--)

  const results: Record<TimeClass, Record<number, ResultBand>> = { rapid: {}, blitz: {} }
  const players: Record<TimeClass, Map<string, SessionState>> = { rapid: new Map(), blitz: new Map() }
  let games = 0
  let evaluated = 0
  let headerLines: string[] = []
  const started = Date.now()
  // Reading chunk by chunk and awaiting the workers holds the stream back (readline would buffer
  // everything the workers haven't caught up with, and run out of memory).
  let rest = ''
  async function* lines() {
    zstd.stdout.setEncoding('utf8')
    for await (const chunk of zstd.stdout as AsyncIterable<string>) {
      const text = rest + chunk
      const parts = text.split('\n')
      rest = parts.pop() ?? ''
      yield parts
    }
    if (rest) yield [rest]
  }
  for await (const part of lines()) for (const line of part) {
    if (line.startsWith('[')) {
      headerLines.push(line)
      continue
    }
    if (!line.trim() || !headerLines.length) continue
    // The movetext line: the game is complete.
    const lines = headerLines
    headerLines = []
    games++
    if (games % 500_000 === 0) {
      const s = (Date.now() - started) / 1000
      const mb = Math.round(process.memoryUsage().heapUsed / 1e6)
      console.log(`${(games / 1e6).toFixed(1)}M games, ${evaluated.toLocaleString()} with evals, ${s.toFixed(0)} s, ${mb} MB`)
    }
    const hasEval = line.includes('[%eval')
    try {
      const p = parsePgn(lines, hasEval ? line.replace(/\[%eval[^\]]*\]/g, '') : line)
      const g = toGame(p)
      if (!g) continue
      const start = Date.parse(`${(p.headers.UTCDate ?? '').replace(/\./g, '-')}T${p.headers.UTCTime ?? '00:00:00'}Z`)
      const per = results[g.timeClass]
      const black = flip(g, p.headers.White, p.headers.Black)
      resultSide((per[bandOf(g.playerRating)] ??= newResultBand()), g, start, players[g.timeClass], p.headers.White)
      resultSide((per[bandOf(black.playerRating)] ??= newResultBand()), black, start, players[g.timeClass], p.headers.Black)
      if (hasEval) {
        evaluated++
        batch.push([lines, line])
        if (batch.length >= BATCH) await send()
      }
    } catch {
      // Skip unreadable games.
    }
  }
  if (batch.length) await send()

  const engine: EngineStats = { rapid: {}, blitz: {} }
  await Promise.all(
    workers.map(
      ({ w }) =>
        new Promise<void>((resolve) => {
          w.on('message', (m: EngineStats & { ack?: boolean }) => {
            if (m.ack) return
            mergeEngine(engine, m)
            void w.terminate()
            resolve()
          })
          w.postMessage({ done: true })
        }),
    ),
  )

  mkdirSync('public/benchmarks', { recursive: true })
  for (const tc of ['rapid', 'blitz'] as const) {
    const bands: Record<number, unknown> = {}
    for (let b = MIN_BAND; b <= MAX_BAND; b += BAND) {
      const r = results[tc][b]
      const e = engine[tc][b]
      if (!r) continue
      bands[b] = { results: compact(r), engine: e ?? null }
    }
    const out = {
      source: `Lichess open database, ${month} (first ${(+bytes / 1e9).toFixed(1)} GB), CC0`,
      bandWidth: BAND,
      winBands: BANDS,
      bands,
    }
    writeFileSync(`public/benchmarks/${tc}.json`, JSON.stringify(out))
    console.log(`public/benchmarks/${tc}.json`)
  }
  console.log(`${games.toLocaleString()} games read, ${evaluated.toLocaleString()} with evals.`)
  curl.kill()
}

if (isMainThread) void main()
else if ((workerData as { worker?: boolean })?.worker) runWorker()
