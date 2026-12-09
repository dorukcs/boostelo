import { useEffect, useMemo, useState } from 'react'
import { reportGame, summarise, type Estimate, type GameReport } from '../analytics/accuracy'
import { Card, Segmented, StatTile } from '../components/ui'
import {
  changeSettings,
  CHECKPOINTS,
  enginesForSpeed,
  pause,
  start,
  useAnalysis,
  type AnalysisSnapshot,
  type Speed,
} from '../engine/runner'
import { RESULT_COLOUR, shortDate } from '../lib/format'
import type { Phase } from '../analytics/positions'
import { phasesOf, replayOf } from '../lib/useSkillProfile'
import type { Game } from '../types/game'

export function Analysis({ games }: { games: Game[] }) {
  const a = useAnalysis()

  // Opening this page starts the engines, unless the player paused them or already has results and chose more games.
  useEffect(() => {
    if (a.status === 'idle') start()
  }, [a.status])

  const analysed = games.filter((g) => a.results.has(g.id))
  const reports = useMemo(
    () => analysed.map((g) => reportGame(g, a.results.get(g.id)!, phasesOf(g), replayOf(g).uci)),
    // Recompute when another game finishes, not on every progress tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [analysed.length, games],
  )
  const s = useMemo(() => summarise(reports), [reports])

  return (
    <div className="space-y-4">
      <Progress a={a} games={games} done={analysed.length} />

      {reports.length === 0 ? (
        <Card>
          <p className="py-10 text-center text-sm text-zinc-400">
            Results appear here as soon as the first game is analysed.
          </p>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatTile
              label="Accuracy"
              value={s.accuracy ? `${s.accuracy.value.toFixed(1)}%` : '–'}
              sub={`${range(s.accuracy, (x) => x.toFixed(1))} · ${gamesLabel(s.games)}`}
            />
            <StatTile
              label="Blunders per game"
              value={fixed(s.blundersPerGame)}
              sub={`${range(s.blundersPerGame, (x) => x.toFixed(2))} · ${gamesLabel(s.games)}`}
            />
            <StatTile
              label="Mistakes per game"
              value={fixed(s.mistakesPerGame)}
              sub={`${range(s.mistakesPerGame, (x) => x.toFixed(2))} · ${gamesLabel(s.games)}`}
            />
            <StatTile
              label="Inaccuracies per game"
              value={fixed(s.inaccuraciesPerGame)}
              sub={`${range(s.inaccuraciesPerGame, (x) => x.toFixed(2))} · ${gamesLabel(s.games)}`}
            />
          </div>

          <PhaseCard s={s} />
          <GamesCard reports={reports} />

          <Card title="How to read this">
            <ul className="space-y-2 text-sm text-zinc-400">
              <li>
                Every one of your moves is judged by how much it lowered your chance of winning, using
                Lichess's published formula: a drop of 5 percentage points or more is an{' '}
                <span className="text-zinc-200">inaccuracy</span>, 10 a{' '}
                <span className="text-zinc-200">mistake</span>, 15 a{' '}
                <span className="text-zinc-200">blunder</span>. Accuracy combines all your moves the same
                way Lichess does.
              </li>
              <li>
                Ranges in small print are 95% intervals: with few games they're wide. The opening is your first
                10 moves; the endgame starts once six or fewer queens, rooks, bishops and knights are left.
              </li>
              <li>
                Games Lichess already analysed use Lichess's deeper analysis; the rest use Stockfish 19 (lite)
                in your browser, with close calls checked again four times deeper (on 130 games Lichess had
                analysed, per-game blunder counts were within one of Lichess's for 243 of 260 players). Results are kept in this browser, so each game is only analysed once.
              </li>
            </ul>
          </Card>
        </>
      )}
    </div>
  )
}

const gamesLabel = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'game' : 'games'}`
const fixed = (e: Estimate | null) => (e ? e.value.toFixed(2) : '–')

function range(e: Estimate | null, f: (x: number) => string): string {
  if (!e || !Number.isFinite(e.low)) return 'Range needs more games'
  return `${f(Math.max(0, e.low))}–${f(Math.min(e.high, 100))}`
}

/* ------------------------------------------------------------------------------------------------
 * Progress
 * ---------------------------------------------------------------------------------------------- */

function Progress({ a, games, done }: { a: AnalysisSnapshot; games: Game[]; done: number }) {
  // Browsers throttle background tabs, and the engine with them (about 9 times slower in one test: roughly 67 s a game per engine against 7 s), so
  // say so when the player comes back to a run that went on behind another tab.
  const [wasHidden, setWasHidden] = useState(false)
  const running = a.status === 'running'
  useEffect(() => {
    if (!running) return
    const onChange = () => {
      if (document.hidden) setWasHidden(true)
    }
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [running])
  const total = games.length
  const fromLichess = games.filter((g) => a.results.get(g.id)?.source === 'lichess').length
  const left = total - done
  // While the engines work through only the newest games, progress counts towards those.
  const doneInRun = games.slice(0, a.limit).filter((g) => a.results.has(g.id)).length
  const goal = a.status === 'running' && a.limit < total ? Math.min(total, a.limit) : total
  const shown = goal < total ? doneInRun : done
  const leftInRun = goal - shown
  const checkpoint = [...CHECKPOINTS.filter((c) => c < goal), goal].find((c) => c > shown) ?? goal
  const minutes =
    a.status === 'running' && a.secondsPerGame && a.engines
      ? Math.ceil((leftInRun * a.secondsPerGame) / a.engines / 60)
      : null

  let status: string
  if (a.status === 'error')
    status =
      "The engine couldn't start, so only games analysed before are shown. Try again, or reload the page; the engine needs a recent Chrome, Firefox, Safari or Edge."
  else if (left === 0) status = `All ${total.toLocaleString()} games analysed.`
  else if (a.status === 'paused') status = 'Paused.'
  else if (a.status === 'waiting')
    status = `${done.toLocaleString()} games analysed. The other ${left.toLocaleString()} wait until you start them.`
  else if (a.status === 'running')
    status =
      goal < total
        ? `Analysing your newest ${goal.toLocaleString()} games with Stockfish in your browser, ${a.engines || '…'} at a time. The other ${(total - goal).toLocaleString()} wait until you ask for them.`
        : `Analysing with Stockfish in your browser, ${a.engines || '…'} ${a.engines === 1 ? 'game' : 'games'} at a time.`
  else status = 'Starting the engine…'

  return (
    <Card
      title="Engine analysis"
      aside={
        a.status === 'error' ? (
          <button
            type="button"
            onClick={start}
            className="rounded-lg bg-brand px-3.5 py-1.5 text-sm font-semibold text-zinc-950 transition hover:bg-brand-hover"
          >
            Try again
          </button>
        ) : left > 0 ? (
          <button
            type="button"
            onClick={a.status === 'running' ? pause : start}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition ${
              a.status === 'running'
                ? 'bg-zinc-800 text-zinc-100 hover:bg-zinc-700'
                : 'bg-brand text-zinc-950 hover:bg-brand-hover'
            }`}
          >
            {a.status === 'running'
              ? 'Pause'
              : a.status === 'waiting'
                ? `Analyse ${left.toLocaleString()} more ${left === 1 ? 'game' : 'games'}`
                : 'Resume'}
          </button>
        ) : undefined
      }
    >
      <p className="text-sm text-zinc-300">{status}</p>
      <div className="relative mt-3 h-2 overflow-hidden rounded-full bg-zinc-800">
        <div
          className="h-full rounded-full bg-brand transition-all"
          style={{ width: `${goal ? Math.max((shown / goal) * 100, shown ? 1 : 0) : 0}%` }}
        />
      </div>
      <p className="mt-2 text-xs tabular-nums text-zinc-500">
        {shown.toLocaleString()} of {goal.toLocaleString()} {goal < total ? 'newest games' : 'games'}
        {fromLichess > 0 && ` (${fromLichess} already analysed by Lichess)`}
        {leftInRun > 0 && checkpoint < goal && ` · next checkpoint: ${checkpoint} games`}
        {minutes !== null && leftInRun > 0 && ` · about ${minutes} min left`}
      </p>
      {left > 0 && a.status === 'running' && (
        <p className="mt-1 text-xs text-zinc-500">
          It keeps running while you look at other pages here. Browsers slow it right down while this tab is in the
          background, so keep it open in front to finish quickly. Closing the tab pauses it, and finished games are
          saved.
        </p>
      )}
      {left > 0 && a.status === 'running' && wasHidden && (
        <p className="mt-2 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-300">
          This tab was in the background, where your browser held the engine back. It's back to full speed now.
        </p>
      )}
      {left > 0 && <EngineSettings a={a} />}
    </Card>
  )
}

const SPEED_LABEL: Record<Speed, string> = { gentle: 'Gentle', balanced: 'Balanced', fast: 'Fast' }

function speedInfo(speed: Speed, n: number): string {
  const games = `${n} ${n === 1 ? 'game' : 'games'} at a time on this device`
  if (speed === 'gentle') return `${games}, about half the cores. Easier on the battery and keeps the device cool, but slower.`
  if (speed === 'fast') return `${games}, using every core. The quickest; the device may get warm and fans may spin.`
  return `${games}, leaving a core free for everything else you're doing. The default.`
}

/** The speed control; the choice is remembered in this browser. */
function EngineSettings({ a }: { a: AnalysisSnapshot }) {
  const { speed } = a.settings
  return (
    <div className="mt-5 max-w-xl border-t border-zinc-800 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Speed</span>
        <Segmented
          label="Analysis speed"
          size="sm"
          value={speed}
          onChange={(v) => void changeSettings({ speed: v })}
          options={(['gentle', 'balanced', 'fast'] as const).map((id) => ({ id, label: SPEED_LABEL[id] }))}
        />
      </div>
      <p className="mt-2 text-xs text-zinc-500">{speedInfo(speed, enginesForSpeed(speed))}</p>
    </div>
  )
}

/* ------------------------------------------------------------------------------------------------
 * Phases
 * ---------------------------------------------------------------------------------------------- */

const PHASE_LABEL: Record<Phase, string> = { opening: 'Opening', middlegame: 'Middlegame', endgame: 'Endgame' }

function PhaseCard({ s }: { s: ReturnType<typeof summarise> }) {
  return (
    <Card title="By game phase">
      <div className="-mx-5 overflow-x-auto px-5">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-zinc-500">
              <th className="pb-2 font-medium">Phase</th>
              <th className="pb-2 pl-3 text-right font-medium">
                <Short short="Moves" long="Your moves" />
              </th>
              <th className="pb-2 pl-3 text-right font-medium">Accuracy</th>
              <th className="pb-2 pl-3 text-right font-medium">Blunders / 100</th>
              <th className="hidden pb-2 pl-3 text-right font-medium sm:table-cell">Mistakes / 100</th>
              <th className="hidden pb-2 pl-3 text-right font-medium sm:table-cell">Inaccuracies / 100</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {s.phases.map((p) => (
              <tr key={p.phase} className="border-t border-zinc-800">
                <td className="py-2.5">{PHASE_LABEL[p.phase]}</td>
                <td className="py-2.5 pl-3 text-right text-zinc-400">{p.moves.toLocaleString()}</td>
                <td className="py-2.5 pl-3 text-right">{p.accuracy === null ? '–' : `${p.accuracy.toFixed(1)}%`}</td>
                {[p.blundersPer100, p.mistakesPer100, p.inaccuraciesPer100].map((e, i) => (
                  <td key={i} className={`py-2.5 pl-3 text-right ${i > 0 ? 'hidden sm:table-cell' : ''}`}>
                    {e ? e.value.toFixed(1) : '–'}
                    {e && (
                      <span className="block text-[11px] text-zinc-500">
                        {e.low.toFixed(1)}–{e.high.toFixed(1)}
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-zinc-500">
        Accuracy here is the average of your move accuracies in each phase. Phases differ in how hard they are,
        so compare them with care: these are associations, not causes. On a phone, turn sideways or use a
        wider screen to see mistakes and inaccuracies too.
      </p>
    </Card>
  )
}

/* ------------------------------------------------------------------------------------------------
 * Games
 * ---------------------------------------------------------------------------------------------- */

const RESULT_LETTER = { win: 'W', draw: 'D', loss: 'L' } as const

/** A column heading that abbreviates on phones, with the full word for screen readers. */
function Short({ short, long }: { short: string; long: string }) {
  return (
    <>
      <span className="sm:hidden" aria-hidden title={long}>
        {short}
      </span>
      <span className="sr-only sm:not-sr-only">{long}</span>
    </>
  )
}
const FIRST_GAMES = 10

function GamesCard({ reports }: { reports: GameReport[] }) {
  const [all, setAll] = useState(false)
  const shown = all ? reports : reports.slice(0, FIRST_GAMES)
  return (
    <Card title="Analysed games" aside={<span className="text-xs text-zinc-500">Newest first</span>}>
      <div className="-mx-5 overflow-x-auto px-5">
        <table className="w-full table-fixed text-sm">
          <thead>
            <tr className="text-left text-xs text-zinc-500">
              <th className="pb-2 font-medium">Game</th>
              <th className="w-14 pb-2 text-right font-medium sm:w-24">
                <Short short="Acc." long="Accuracy" />
              </th>
              <th className="w-9 pb-2 pl-3 text-right font-medium sm:w-28">
                <Short short="B" long="Blunders" />
              </th>
              <th className="w-9 pb-2 pl-3 text-right font-medium sm:w-28">
                <Short short="M" long="Mistakes" />
              </th>
              <th className="w-9 pb-2 pl-3 text-right font-medium sm:w-28">
                <Short short="I" long="Inaccuracies" />
              </th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {shown.map((r) => (
              <tr key={r.game.id} className="border-t border-zinc-800">
                <td className="py-2">
                  <a
                    href={r.game.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2.5 hover:text-brand"
                  >
                    <span
                      className="grid size-6 shrink-0 place-items-center rounded text-[11px] font-bold text-zinc-950"
                      style={{ background: RESULT_COLOUR[r.game.outcome] }}
                      aria-label={r.game.outcome}
                    >
                      {RESULT_LETTER[r.game.outcome]}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate">
                        {r.game.opponentName} <span className="text-zinc-500">({r.game.opponentRating})</span>
                      </span>
                      <span className="block truncate text-xs text-zinc-500">
                        {shortDate(r.game.endedAt)}
                        {r.source === 'lichess' && ' · Lichess analysis'}
                      </span>
                    </span>
                  </a>
                </td>
                <td className="py-2 text-right">{r.accuracy === null ? '–' : `${r.accuracy.toFixed(0)}%`}</td>
                <td className={`py-2 pl-3 text-right ${r.blunders ? 'text-zinc-100' : 'text-zinc-600'}`}>{r.blunders}</td>
                <td className={`py-2 pl-3 text-right ${r.mistakes ? 'text-zinc-100' : 'text-zinc-600'}`}>{r.mistakes}</td>
                <td className={`py-2 pl-3 text-right ${r.inaccuracies ? 'text-zinc-100' : 'text-zinc-600'}`}>
                  {r.inaccuracies}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {reports.length > FIRST_GAMES && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="mt-3 text-sm font-medium text-brand hover:text-brand-hover"
        >
          {all ? 'Show fewer' : `Show all ${reports.length} games`}
        </button>
      )}
    </Card>
  )
}
