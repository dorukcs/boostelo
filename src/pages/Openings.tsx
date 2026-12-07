import { useMemo, useState, type ReactNode } from 'react'
import {
  formatLine,
  nextMovePrefix,
  NO_VARIATION,
  UNKNOWN_OPENING,
  LEAN_MIN_GAMES,
  openingLean,
  repertoire,
  type OpeningLean,
  scoreInterval,
  type OpeningFamily,
  type OpeningStats,
  type Replies,
} from '../analytics/openings'
import { CompareWithToggle } from '../components/CompareWith'
import { ResultBar } from '../components/Results'
import { openingRecord, type Pooled } from '../analytics/benchmarks'
import { useBenchmark, useWho, type Who } from '../lib/useBenchmark'
import { useAnalysedGames } from '../lib/useSkillProfile'
import { Card, ExpandIcon, HoverValue, Segmented, VerdictChip } from '../components/ui'
import { toneText, verdictColour, type Strength, type Tone } from '../lib/verdict'
import { pct, RESULT_COLOUR, shortDate, signedPts } from '../lib/format'
import type { Colour, Game } from '../types/game'

/** Below this many games a performance rating says more about luck than play. */
const MIN_PERFORMANCE_GAMES = 5
const FIRST_FAMILIES = 12
const FIRST_GAMES = 5

/**
 * With the "rated 200 higher" comparison: how far above expectation stronger players score with
 * each opening and colour, which becomes the line the player is measured against. Null below
 * 30 of their games.
 */
type RefFor = (family: string) => number | null

export function Openings({ games }: { games: Game[] }) {
  const [colour, setColour] = useState<Colour>('white')
  const { analysed } = useAnalysedGames(games)
  const bench = useBenchmark(games, analysed)
  const who = useWho(bench)
  const target = bench.kind === 'ready' ? bench.bench.targetPool : null
  const refFor: RefFor | null =
    who.higher && target
      ? (family) => {
          const o = openingRecord(target.results, colour, family)
          return o && o[0] >= 30 ? (o[1] - o[2]) / o[0] : null
        }
      : null
  const both = useMemo(
    () => ({ white: repertoire(games, 'white'), black: repertoire(games, 'black') }),
    [games],
  )
  const r = both[colour]
  const named = r.families.filter((f) => f.name !== UNKNOWN_OPENING).length

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Colour"
          value={colour}
          onChange={setColour}
          options={(['white', 'black'] as const).map((c) => ({
            id: c,
            label: `As ${c} · ${both[c].total.games.toLocaleString()}`,
          }))}
        />
        {r.total.games > 0 && (
          <p className="text-sm text-zinc-400">
            {named} {named === 1 ? 'opening' : 'openings'} · score {pct(r.total.score)} ·{' '}
            {signedPts(r.total.score - r.total.expected)} vs expected
          </p>
        )}
      </div>

      <CompareWithToggle bench={bench} />

      {r.total.games === 0 ? (
        <Card>
          <p className="py-12 text-center text-zinc-400">No games as {colour} in this selection.</p>
        </Card>
      ) : (
        <Repertoire key={colour} families={r.families} colour={colour} who={who} refFor={refFor} target={target} />
      )}

      <Card title="How to read this">
        <ul className="space-y-2 text-sm text-zinc-400">
          <li>
            <span className="text-zinc-200">Score</span> counts a draw as half a point. The range under it is
            where your true score with the opening probably lies (90% interval): with few games it's wide, so
            don't read much into it.
          </li>
          <li>
            <span className="text-zinc-200">Vs expected</span> compares your score with the score expected from
            the rating gap with each opponent. The dot is the difference and the line its 90% range.{' '}
            <span className="text-zinc-200">Strength</span> or <span className="text-zinc-200">Weakness</span> means
            the whole range is above or below zero. <span className="text-zinc-200">Slightly better</span> or{' '}
            <span className="text-zinc-200">worse</span> means a gap of at least 4 points over {LEAN_MIN_GAMES} or
            more games that isn't settled yet. Grey means the games can't tell: "Too few games" under{' '}
            {LEAN_MIN_GAMES} games, "No clear difference" for a gap under 4 points.
          </li>
          <li>
            <span className="text-zinc-200">Performance</span> is the rating at which your results would be
            exactly as expected, shown from {MIN_PERFORMANCE_GAMES} games.
          </li>
          <li>
            Opening names come from the platform. Games it names only by the opening are listed by the moves most of them share. These are associations, not causes: a low score with an opening can come from the positions it
            leads to, from the opponents who allow it, or from chance.
          </li>
        </ul>
      </Card>
    </div>
  )
}

/* ------------------------------------------------------------------------------------------------
 * Table
 * ---------------------------------------------------------------------------------------------- */

const GRID = 'md:grid md:grid-cols-[minmax(0,1fr)_3.5rem_7rem_5.5rem_19rem_5.5rem] md:items-center md:gap-4'

function Repertoire({ families, colour, who, refFor, target }: {
  families: OpeningFamily[]
  colour: Colour
  who: Who
  refFor: RefFor | null
  target: Pooled | null
}) {
  const [open, setOpen] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)
  const shown = showAll ? families : families.slice(0, FIRST_FAMILIES)

  return (
    <Card className="!p-0">
      <div className={`hidden px-5 pb-2 pt-4 text-xs font-medium text-zinc-500 ${GRID}`} aria-hidden>
        <span>Opening</span>
        <span className="text-right">Games</span>
        <span>Results</span>
        <span className="text-right">Score</span>
        <span className="text-center">{refFor ? `Vs ${who.label.toLowerCase()}` : 'Vs expected'}</span>
        <span className="text-right">Performance</span>
      </div>
      <ul className="divide-y divide-zinc-800 border-t border-zinc-800 md:border-t-0">
        {shown.map((f) => {
          const isOpen = open === f.name
          return (
            <li key={f.name}>
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : f.name)}
                aria-expanded={isOpen}
                className="group block w-full cursor-pointer px-5 py-3 text-left transition hover:bg-zinc-800/40"
              >
                <StatsRow
                  stats={f}
                  ref_={refFor ? { value: refFor(f.name) } : null}
                  name={
                    <span className="flex min-w-0 items-center gap-2">
                      <ExpandIcon open={isOpen} />
                      <span className="truncate font-medium text-zinc-100">{f.name}</span>
                    </span>
                  }
                />
              </button>
              {isOpen && (
                <FamilyDetail family={f} colour={colour} ref_={refFor ? { value: refFor(f.name) } : null} who={who} target={target} />
              )}
            </li>
          )
        })}
      </ul>
      {families.length > FIRST_FAMILIES && (
        <div className="border-t border-zinc-800 px-5 py-3">
          <button
            type="button"
            onClick={() => setShowAll(!showAll)}
            className="text-sm font-medium text-brand hover:text-brand-hover"
          >
            {showAll ? 'Show fewer openings' : `Show all ${families.length} openings`}
          </button>
        </div>
      )}
    </Card>
  )
}

/** One opening's numbers: a grid row on wider screens, stacked lines on phones. */
/** `ref_`: with the higher comparison, stronger players' score above expectation (null: no data). */
type Ref = { value: number | null } | null

function StatsRow({ stats, name, ref_ }: { stats: OpeningStats; name: ReactNode; ref_: Ref }) {
  const r = stats.record
  const perf = r.games >= MIN_PERFORMANCE_GAMES ? stats.performance : null
  return (
    <div className={GRID}>
      <div className="flex items-baseline justify-between gap-3 md:block">
        {name}
        <span className="shrink-0 text-sm tabular-nums text-zinc-400 md:hidden">
          {r.games} {r.games === 1 ? 'game' : 'games'}
        </span>
      </div>
      <span className="hidden text-right text-sm tabular-nums md:block">{r.games}</span>
      <div className="mt-2 md:mt-0" title={`${count(r.wins, 'win')}, ${count(r.draws, 'draw')}, ${count(r.losses, 'loss', 'losses')}`}>
        <ResultBar r={r} height="h-2" />
        <p className="mt-1 text-[11px] tabular-nums text-zinc-500">
          {r.wins}W · {r.draws}D · {r.losses}L
        </p>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 md:mt-0 md:contents">
        <div className="text-sm tabular-nums md:text-right">
          <span className="font-semibold">{pct(r.score)}</span>
          <span className="text-zinc-500 md:hidden"> score</span>
          <p className="text-[11px] text-zinc-500">
            {pct(stats.interval.low)}–{pct(stats.interval.high)}
          </p>
        </div>
        <VsExpected stats={stats} ref_={ref_} />
        <div className="text-right text-sm tabular-nums md:block">
          <span className={perf === null ? 'text-zinc-600' : ''}>{perf ?? '–'}</span>
          <p className="text-[11px] text-zinc-500 md:hidden">performance</p>
        </div>
      </div>
    </div>
  )
}

/** The scale of the vs-expected plot, in score points either side of zero. */
const PLOT_RANGE = 0.5

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** The site's shared verdict words: an opening is a strength or weakness like any skill. */
const LEAN: Record<OpeningLean, { label: string; tone: Tone; strength: Strength }> = {
  above: { label: 'Strength', tone: 'good', strength: 'clear' },
  'slightly-above': { label: 'Slightly better', tone: 'good', strength: 'slight' },
  level: { label: 'No clear difference', tone: 'neutral', strength: null },
  'slightly-below': { label: 'Slightly worse', tone: 'bad', strength: 'slight' },
  below: { label: 'Weakness', tone: 'bad', strength: 'clear' },
  few: { label: 'Too few games', tone: 'neutral', strength: null },
}

/**
 * A dot for score minus expected and a line for its 90% range, on a shared scale. Against stronger
 * players the centre line is their score above expectation with the opening instead of zero.
 */
function VsExpected({ stats, ref_ }: { stats: OpeningStats; ref_: Ref }) {
  const { record, interval } = stats
  if (ref_ && ref_.value === null) {
    return (
      <div className="order-last flex min-w-0 basis-full items-center justify-end gap-3 md:order-none md:basis-auto">
        <span className="text-xs text-zinc-500">Too few of their games</span>
        <VerdictChip tone="neutral" strength={null} className="w-32">
          No comparison
        </VerdictChip>
      </div>
    )
  }
  const shift = ref_?.value ?? 0
  const r = { ...record, expected: record.expected + shift }
  const diff = r.score - r.expected
  const low = interval.low - r.expected
  const high = interval.high - r.expected
  const lean = LEAN[openingLean(r)]
  const colour = verdictColour(lean.tone, lean.strength)
  const x = (v: number) => `${((Math.max(-PLOT_RANGE, Math.min(PLOT_RANGE, v)) + PLOT_RANGE) / (2 * PLOT_RANGE)) * 100}%`
  return (
    <div
      className="order-last flex min-w-0 basis-full items-center gap-3 md:order-none md:basis-auto"
      title={`${signedPts(diff)} ${ref_ ? 'against stronger players' : 'vs expected'} (90% range ${signedPts(low)} to ${signedPts(high)}): ${lean.label.toLowerCase()}`}
    >
      <div className="relative h-4 min-w-16 flex-1">
        <div aria-hidden className="absolute -inset-y-0.5 left-1/2 w-0.5 -translate-x-1/2 rounded-full bg-zinc-400" />
        <div
          aria-hidden
          className="absolute top-1/2 h-0.5 -translate-y-1/2 rounded-full"
          style={{ left: x(low), right: `calc(100% - ${x(high)})`, background: colour, opacity: 0.7 }}
        />
        <div
          aria-hidden
          className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-zinc-900"
          style={{ left: x(diff), background: colour }}
        />
        <HoverValue left={x(diff)} colour={toneText(lean.tone, lean.strength)}>
          {signedPts(diff)}
        </HoverValue>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className="text-xs tabular-nums text-zinc-300">{signedPts(diff)}</span>
        <VerdictChip tone={lean.tone} strength={lean.strength} className="w-32">
          {lean.label}
        </VerdictChip>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------------------------------------
 * Expanded opening
 * ---------------------------------------------------------------------------------------------- */

function FamilyDetail({ family, colour, ref_, who, target }: {
  family: OpeningFamily
  colour: Colour
  ref_: Ref
  who: Who
  target: Pooled | null
}) {
  const onlyFamily = family.variations.length === 1 && family.variations[0].name === NO_VARIATION
  const theirs = target && openingRecord(target.results, colour, family.name)
  const total = target ? Object.values(target.results.openings[colour]).reduce((a, o) => a + o[0], 0) : 0
  return (
    <div className="space-y-5 bg-zinc-950/40 px-5 pb-5 pt-1">
      {ref_ && (
        <p className="pt-2 text-sm text-zinc-400">
          {theirs && ref_.value !== null ? (
            <>
              {who.them[0].toUpperCase() + who.them.slice(1)} play it in {pct(theirs[0] / Math.max(1, total))} of their
              games as {colour} and score {signedPts(ref_.value)} against expectation with it ({theirs[0].toLocaleString()}{' '}
              games). Your line is measured against that{family.variations.length > 1 ? ', variations included' : ''}.
            </>
          ) : (
            <>Too few games by {who.them} with this opening as {colour} to compare.</>
          )}
        </p>
      )}
      {!onlyFamily && (
        <section>
          <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">Variations</h3>
          <ul className="divide-y divide-zinc-800/70">
            {family.variations.map((v) => (
              <li key={v.name} className="py-2.5">
                <StatsRow
                  stats={v}
                  ref_={ref_}
                  name={
                    <span className="truncate pl-5 text-sm text-zinc-300">
                      {v.name !== NO_VARIATION ? v.name : v.line.length > 0 ? formatLine(v.line) : 'Other lines'}
                    </span>
                  }
                />
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="grid gap-5 lg:grid-cols-2">
        <RepliesList replies={family.replies} colour={colour} />
        <GameList games={family.games} />
      </div>
    </div>
  )
}

function RepliesList({ replies, colour }: { replies: Replies | null; colour: Colour }) {
  return (
    <section>
      <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">Opponent replies</h3>
      {!replies ? (
        <p className="text-sm text-zinc-500">
          Not enough games that differ to show your opponents' choices yet.
        </p>
      ) : (
        <>
          <p className="mb-2 text-sm text-zinc-400">
            {replies.line.length ? (
              <>
                After <span className="font-mono text-zinc-200">{formatLine(replies.line)}</span>
              </>
            ) : (
              'On move one'
            )}
            , {colour === 'white' ? 'Black' : 'White'} played:
          </p>
          <table className="w-full text-sm">
            <thead className="sr-only">
              <tr>
                <th>Move</th>
                <th>Games</th>
                <th>Score</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {replies.replies.map((x) => {
                const interval = scoreInterval(x.record.score, x.record.games)
                return (
                  <tr key={x.move} className="border-t border-zinc-800/70">
                    <td className="py-1.5 font-mono text-zinc-100">
                      {nextMovePrefix(replies.line)}
                      {x.move}
                    </td>
                    <td className="py-1.5 text-right text-zinc-400">
                      {x.record.games} {x.record.games === 1 ? 'game' : 'games'}
                    </td>
                    <td className="py-1.5 pl-3 text-right">
                      {pct(x.record.score)}{' '}
                      <span className="text-xs text-zinc-500">
                        ({pct(interval.low)}–{pct(interval.high)})
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </>
      )}
    </section>
  )
}

const RESULT_LETTER = { win: 'W', draw: 'D', loss: 'L' } as const

function GameList({ games }: { games: Game[] }) {
  const [all, setAll] = useState(false)
  const shown = all ? games.slice(0, 50) : games.slice(0, FIRST_GAMES)
  return (
    <section>
      <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">Recent games</h3>
      <ul className="space-y-1">
        {shown.map((g) => (
          <li key={g.id}>
            <a
              href={g.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 rounded-md px-2 py-1.5 text-sm transition hover:bg-zinc-800/60"
            >
              <span
                className="grid size-6 shrink-0 place-items-center rounded text-[11px] font-bold text-zinc-950"
                style={{ background: RESULT_COLOUR[g.outcome] }}
                aria-label={g.outcome}
              >
                {RESULT_LETTER[g.outcome]}
              </span>
              <span className="min-w-0 flex-1 truncate">
                <span className="text-zinc-200">{g.opponentName}</span>{' '}
                <span className="tabular-nums text-zinc-500">({g.opponentRating})</span>
                {g.opening.name && <span className="hidden text-zinc-500 sm:inline"> · {g.opening.name}</span>}
              </span>
              <span className="shrink-0 text-xs tabular-nums text-zinc-500">{shortDate(g.endedAt)}</span>
              <span aria-hidden className="text-zinc-600">↗</span>
            </a>
          </li>
        ))}
      </ul>
      {games.length > FIRST_GAMES && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="mt-2 px-2 text-sm font-medium text-brand hover:text-brand-hover"
        >
          {all ? 'Show fewer' : `Show ${Math.min(games.length, 50) - FIRST_GAMES} more`}
        </button>
      )}
    </section>
  )
}
