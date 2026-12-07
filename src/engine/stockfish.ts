import { INITIAL_CP, whiteWinPercent, winPercentFromCp } from '../analytics/accuracy'
import type { Eval } from '../types/game'

/** Stockfish 19, lite network, single-threaded: 1.8 MB and needs no cross-origin isolation. */
const ENGINE_URL = '/engine/stockfish-19-lite-single.js'

export interface EngineResult {
  /** From the side to move's point of view. */
  score: Eval
  /** UCI, or null in a finished position. */
  best: string | null
}

/** One Stockfish instance in a Web Worker, spoken to over UCI. */
export class Stockfish {
  private worker: Worker
  private waiting: { match: (line: string) => boolean; resolve: () => void } | null = null
  private lastScore: Eval | null = null
  /** Extra handler for every line while a multi-line search runs. */
  private listener: ((line: string) => void) | null = null

  private constructor() {
    this.worker = new Worker(ENGINE_URL)
    this.worker.onmessage = (e: MessageEvent<string>) => this.onLine(String(e.data))
  }

  static async start(): Promise<Stockfish> {
    const engine = new Stockfish()
    await engine.command('uci', (l) => l === 'uciok')
    engine.send('setoption name Hash value 16')
    await engine.command('isready', (l) => l === 'readyok')
    return engine
  }

  private send(cmd: string) {
    this.worker.postMessage(cmd)
  }

  private command(cmd: string, done: (line: string) => boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      this.waiting = { match: done, resolve }
      this.worker.onerror = (e) => reject(new Error(e.message || 'The engine failed to load.'))
      this.send(cmd)
    })
  }

  private onLine(line: string) {
    this.listener?.(line)
    if (line.startsWith('info') && line.includes(' score ') && !line.includes('bound')) {
      const m = / score (cp|mate) (-?\d+)/.exec(line)
      if (m) this.lastScore = m[1] === 'cp' ? { cp: Number(m[2]) } : { mate: Number(m[2]) }
    }
    if (this.waiting?.match(line)) {
      const { resolve } = this.waiting
      this.waiting = null
      resolve()
    }
  }

  /** Clears the hash table between games, so one game's search doesn't leak into the next. */
  async newGame(): Promise<void> {
    this.send('ucinewgame')
    await this.command('isready', (l) => l === 'readyok')
  }

  /** Searches the position reached by `moves` (UCI, from the start) for `nodes` nodes. */
  async analyse(moves: string[], nodes: number): Promise<EngineResult> {
    this.lastScore = null
    this.send(`position startpos${moves.length ? ` moves ${moves.join(' ')}` : ''}`)
    let bestLine = ''
    await this.command(`go nodes ${nodes}`, (l) => {
      if (!l.startsWith('bestmove')) return false
      bestLine = l
      return true
    })
    const best = bestLine.split(' ')[1]
    return {
      score: this.lastScore ?? { cp: 0 },
      best: best && best !== '(none)' ? best : null,
    }
  }

  /**
   * The engine's `lines` best moves in a position (FEN), each with its score from the side to
   * move, best first. Used to check that a puzzle has one clearly best move.
   */
  async topMoves(fen: string, nodes: number, lines = 2): Promise<{ move: string; score: Eval }[]> {
    const found = new Map<number, { move: string; score: Eval }>()
    this.listener = (line) => {
      if (!line.startsWith('info') || line.includes('bound')) return
      const m = / multipv (\d+) .*?score (cp|mate) (-?\d+).*? pv (\S+)/.exec(line)
      if (m) found.set(Number(m[1]), { move: m[4], score: m[2] === 'cp' ? { cp: Number(m[3]) } : { mate: Number(m[3]) } })
    }
    this.send('ucinewgame')
    this.send(`setoption name MultiPV value ${lines}`)
    this.send(`position fen ${fen}`)
    await this.command(`go nodes ${nodes}`, (l) => l.startsWith('bestmove'))
    this.listener = null
    this.send('setoption name MultiPV value 1')
    return [...found.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v)
  }

  stop() {
    this.worker.terminate()
  }
}

/** Moves losing this much win% (5, 10 and 15 are Lichess's lines) are close calls, checked deeper. */
const CLOSE_CALL = { low: 7, high: 23 }
/** How many times the first search's nodes a close call gets. */
const RECHECK_FACTOR = 4
/**
 * Nodes for a position when the one before it was already decided (beyond ±10 pawns, or a forced
 * mate): win% barely moves there, so a light search tells the same story.
 */
const DECIDED_NODES = 10_000
const decided = (e: Eval) => 'mate' in e || Math.abs(e.cp) > 1000

/**
 * Engine evaluations for a whole game: the eval after each ply (from White's side) and the best
 * move before each ply. `isCancelled` is checked between positions so a pause takes effect quickly.
 *
 * A quick search wobbles by a few points of win%, enough to tip a move over a judgement line
 * either way. So after the first pass, close calls (a loss of 7 to 23 points, when the move played
 * wasn't the engine's choice) have the positions before and after them searched four times
 * deeper. On 130 Lichess-analysed games (260 sides), dropping the re-check cost 12 exact per-game
 * blunder counts (157 → 145). With it, 35k nodes, a 140k re-check and light searches in decided
 * positions matched the old 50k/200k exactly (163 exact, 243 vs 244 within one, accuracy within
 * 0.1) in 37% less time.
 */
export async function analyseMoves(
  engine: Stockfish,
  uci: string[],
  nodes: number,
  isCancelled: () => boolean,
): Promise<{ evals: Eval[]; best: (string | null)[] } | null> {
  await engine.newGame()
  const evals: Eval[] = []
  // The first move is from the opening book, so the starting position isn't searched.
  const best: (string | null)[] = [null]
  for (let ply = 0; ply < uci.length; ply++) {
    if (isCancelled()) return null
    const n = ply > 0 && decided(evals[ply - 1]) ? Math.min(nodes, DECIDED_NODES) : nodes
    const { score, best: next } = await engine.analyse(uci.slice(0, ply + 1), n)
    // After an even ply (White's move) Black is to move, so flip to White's side.
    evals.push(toWhite(score, ply % 2 === 1))
    if (ply + 1 < uci.length) best.push(next)
  }

  const recheck = new Set<number>()
  for (let ply = 0; ply < evals.length; ply++) {
    const mover = ply % 2 === 0 ? 1 : -1
    const before = ply === 0 ? winPercentFromCp(INITIAL_CP) : whiteWinPercent(evals[ply - 1], ply - 1)
    const loss = (before - whiteWinPercent(evals[ply], ply)) * mover
    if (loss >= CLOSE_CALL.low && loss <= CLOSE_CALL.high && best[ply] !== uci[ply]) {
      if (ply > 0) recheck.add(ply - 1)
      recheck.add(ply)
    }
  }
  for (const ply of [...recheck].sort((a, b) => a - b)) {
    if (isCancelled()) return null
    const { score } = await engine.analyse(uci.slice(0, ply + 1), nodes * RECHECK_FACTOR)
    evals[ply] = toWhite(score, ply % 2 === 1)
  }
  return { evals, best }
}

function toWhite(score: Eval, whiteToMove: boolean): Eval {
  if (whiteToMove) return score
  // Mate in 0 stays 0: whiteWinPercent reads it from the ply instead of the sign.
  return 'cp' in score ? { cp: -score.cp } : { mate: score.mate === 0 ? 0 : -score.mate }
}
