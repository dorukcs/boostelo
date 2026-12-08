// Builds the training data for the blunder-risk model (research/blunders) from the Lichess open
// database (CC0, https://database.lichess.org): one row per move in games Lichess had analysed,
// with the features in src/analytics/blunderFeatures.ts and whether the move was a blunder.
//
//   npm run blunder-data                      (needs `curl` and `zstd`)
//   npm run blunder-data -- 2026-11 60000     (month, analysed games to keep per game type)
//
// Rows go to data/blunders/part-N.csv (git ignores data/). Bot games are left out. Each game's
// place in its players' sessions is worked out from every game read, as on the site.

import { createWriteStream, mkdirSync, rmSync, type WriteStream } from 'node:fs'
import { availableParallelism } from 'node:os'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { fileURLToPath } from 'node:url'
import { analyseGame } from '../src/analytics/weaknesses'
import { replay } from '../src/analytics/positions'
import { SESSION_GAP } from '../src/analytics/behaviour'
import { blunderRows, FEATURES, type Place } from '../src/analytics/blunderFeatures'
import type { Outcome, TimeClass } from '../src/types/game'
import { flip, parsePgn, streamMonth, toGame } from './lichessDb'

const OUT = 'data/blunders'

interface Job {
  headerLines: string[]
  movetext: string
  white: Place
  black: Place
}

const fmt = (x: number) => (Number.isNaN(x) ? '' : Number.isInteger(x) ? String(x) : x.toFixed(2))

function runWorker() {
  const { index } = workerData as { index: number }
  const out: WriteStream = createWriteStream(`${OUT}/part-${index}.csv`)
  out.write(['player', 'game', ...FEATURES, 'blunder'].join(',') + '\n')
  parentPort!.on('message', (msg: { jobs?: Job[]; done?: boolean }) => {
    if (msg.done) {
      out.end(() => parentPort!.postMessage({ finished: true }))
      return
    }
    let text = ''
    for (const j of msg.jobs!) {
      try {
        const p = parsePgn(j.headerLines, j.movetext)
        const g = toGame(p)
        if (!g || !g.evals) continue
        const analysis = { evals: g.evals, best: null, source: 'lichess' as const }
        const phases = replay(g).phases
        const white = analyseGame(g, analysis, phases)
        const blackGame = flip(g, p.headers.White, p.headers.Black)
        const black = { game: blackGame, facts: white.opponent, opponent: white.facts }
        const id = g.id.replace(/^https?:\/\/lichess\.org\//, '')
        for (const [side, a, place, name] of [
          ['w', white, j.white, p.headers.White],
          ['b', black, j.black, p.headers.Black],
        ] as const) {
          const rows = blunderRows(a, place, a.game.playerRating, a.game.opponentRating)
          for (const r of rows) text += `${name},${id}:${side},${r.x.map(fmt).join(',')},${r.blunder ? 1 : 0}\n`
        }
      } catch {
        // An illegal or unreadable game: skip it.
      }
    }
    out.write(text, () => parentPort!.postMessage({ ack: true }))
  })
}

interface SessionState {
  end: number
  number: number
  outcome: Outcome
  lossStreak: number
}

/** The game's place in the player's session, and the state after it (as `behaviour.sessions`). */
function placeIn(players: Map<string, SessionState>, rawName: string, start: number, end: number, outcome: Outcome): Place {
  // A fresh copy: the name is a slice of a large chunk of text, which a Map key would keep alive.
  const name = Buffer.from(rawName, 'utf8').toString('utf8')
  const prev = players.get(name)
  const same = prev !== undefined && start - prev.end <= SESSION_GAP && start >= prev.end - 60_000
  const place: Place = {
    number: same ? prev.number + 1 : 1,
    previous: same ? prev.outcome : null,
    lossStreak: same ? (prev.outcome === 'loss' ? prev.lossStreak + 1 : 0) : 0,
  }
  players.set(name, { end, number: place.number, outcome, lossStreak: place.lossStreak })
  return place
}

async function main() {
  const month = process.argv[2] ?? '2026-11'
  const cap = +(process.argv[3] ?? '60000')
  rmSync(OUT, { recursive: true, force: true })
  mkdirSync(OUT, { recursive: true })
  const { url, curl, text } = streamMonth(month, '20000000000')
  console.log(`Reading ${url} until ${cap.toLocaleString()} analysed games per game type`)

  const workers = Array.from({ length: Math.max(1, availableParallelism() - 2) }, (_, index) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { worker: true, index } })
    const x = { w, busy: 0 }
    w.on('message', (m: { ack?: boolean }) => m.ack && x.busy--)
    return x
  })
  let jobs: Job[] = []
  const send = async () => {
    for (;;) {
      const free = workers.find((x) => x.busy < 3)
      if (free) {
        free.busy++
        free.w.postMessage({ jobs })
        jobs = []
        return
      }
      await new Promise((r) => setTimeout(r, 5))
    }
  }

  const players: Record<TimeClass, Map<string, SessionState>> = { rapid: new Map(), blitz: new Map() }
  const kept: Record<TimeClass, number> = { rapid: 0, blitz: 0 }
  let games = 0
  let headerLines: string[] = []
  let rest = ''
  const started = Date.now()
  outer: for await (const chunk of text) {
    const parts = (rest + chunk).split('\n')
    rest = parts.pop() ?? ''
    for (const line of parts) {
      if (line.startsWith('[')) {
        headerLines.push(line)
        continue
      }
      if (!line.trim() || !headerLines.length) continue
      const lines = headerLines
      headerLines = []
      games++
      if (games % 500_000 === 0) {
        const s = ((Date.now() - started) / 1000).toFixed(0)
        console.log(`${(games / 1e6).toFixed(1)}M games, kept rapid ${kept.rapid.toLocaleString()}, blitz ${kept.blitz.toLocaleString()}, ${s} s`)
      }
      const hasEval = line.includes('[%eval')
      try {
        // Sessions need every game, so read the headers of all of them (evals stripped: faster).
        const p = parsePgn(lines, hasEval ? line.replace(/\[%eval[^\]]*\]/g, '') : line)
        const g = toGame(p)
        if (!g) continue
        const start = Date.parse(`${(p.headers.UTCDate ?? '').replace(/\./g, '-')}T${p.headers.UTCTime ?? '00:00:00'}Z`)
        const black = flip(g, p.headers.White, p.headers.Black)
        const map = players[g.timeClass]
        const white = placeIn(map, p.headers.White, start, g.endedAt, g.outcome)
        const blackPlace = placeIn(map, p.headers.Black, start, g.endedAt, black.outcome)
        if (hasEval && kept[g.timeClass] < cap) {
          kept[g.timeClass]++
          jobs.push({ headerLines: lines, movetext: line, white, black: blackPlace })
          if (jobs.length >= 200) await send()
        }
        if (kept.rapid >= cap && kept.blitz >= cap) break outer
      } catch {
        // Skip unreadable games.
      }
    }
  }
  curl.kill()
  if (jobs.length) await send()
  await Promise.all(
    workers.map(
      ({ w }) =>
        new Promise<void>((resolve) => {
          w.on('message', (m: { finished?: boolean }) => {
            if (!m.finished) return
            void w.terminate()
            resolve()
          })
          w.postMessage({ done: true })
        }),
    ),
  )
  console.log(`${games.toLocaleString()} games read; kept rapid ${kept.rapid.toLocaleString()}, blitz ${kept.blitz.toLocaleString()}. Rows in ${OUT}/`)
}

if (isMainThread) void main()
else if ((workerData as { worker?: boolean })?.worker) runWorker()
