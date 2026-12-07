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

  stop() {
    this.worker.terminate()
  }
}

/**
 * Engine evaluations for a whole game: the eval after each ply (from White's side) and the best
 * move before each ply. `isCancelled` is checked between positions so a pause takes effect quickly.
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
    const { score, best: next } = await engine.analyse(uci.slice(0, ply + 1), nodes)
    // After an even ply (White's move) Black is to move, so flip to White's side.
    const whiteToMove = ply % 2 === 1
    evals.push(toWhite(score, whiteToMove))
    if (ply + 1 < uci.length) best.push(next)
  }
  return { evals, best }
}

function toWhite(score: Eval, whiteToMove: boolean): Eval {
  if (whiteToMove) return score
  // Mate in 0 stays 0: whiteWinPercent reads it from the ply instead of the sign.
  return 'cp' in score ? { cp: -score.cp } : { mate: score.mate === 0 ? 0 : -score.mate }
}
