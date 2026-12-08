import { useEffect, useMemo, useState } from 'react'
import { CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { behaviour } from '../analytics/behaviour'
import { progress, road, roundTarget, type RoadPart, type ProgressBlock } from '../analytics/road'
import { personalRules, type PersonalRule } from '../analytics/rules'
import { Fingerprint } from '../components/Fingerprint'
import { Card, Segmented } from '../components/ui'
import { start, useAnalysis } from '../engine/runner'
import { PLATFORM_LABEL, RESULT_COLOUR, shortDate } from '../lib/format'
import { followLink } from '../lib/router'
import { SKILL, trainHref } from '../lib/skills'
import { about, skillTarget, useBenchmark, type BenchmarkState } from '../lib/useBenchmark'
import { MIN_PROFILE_GAMES, phasesOf, useAnalysedGames, useSkillProfile } from '../lib/useSkillProfile'
import type { Game } from '../types/game'
import { NotReady } from './Skills'

const GAPS = [100, 200, 400] as const
type Gap = (typeof GAPS)[number]
const GAP_KEY = 'boostelo:road-gap'

function readGap(): Gap {
  try {
    const n = Number(localStorage.getItem(GAP_KEY))
    return (GAPS as readonly number[]).includes(n) ? (n as Gap) : 200
  } catch {
    return 200
  }
}

const round5 = (x: number) => Math.round(x / 5) * 5
const pointsText = (x: number) => `${Math.abs(round5(x))} ${Math.abs(round5(x)) === 1 ? 'point' : 'points'}`
/** Colours: behind the target uses the loss red, ahead the win green (the results palette). */
const BEHIND = RESULT_COLOUR.loss
const AHEAD = RESULT_COLOUR.win

export function Road({ games, analysisHref, puzzlesHref, behaviourHref }: {
  games: Game[]
  analysisHref: string
  puzzlesHref: string
  behaviourHref: string
}) {
  const a = useAnalysis()
  // Like Skills, this page needs the engine, so opening it starts it unless paused.
  useEffect(() => {
    if (a.status === 'idle') start()
  }, [a.status])

  const [gap, setGapState] = useState<Gap>(readGap)
  const setGap = (g: Gap) => {
    setGapState(g)
    try {
      localStorage.setItem(GAP_KEY, String(g))
    } catch {
      // Private browsing: the choice lasts this visit.
    }
  }
  // Targets are round numbers: the rating plus the step, to the nearest 50 (1387 + 200 aims at 1600).
  const rating = games[0]?.ratingAfter ?? 0
  const targetOf = (g: Gap) => roundTarget(rating, g)
  const gapOf = (g: Gap) => targetOf(g) - rating
  const benches = { 100: useBenchmark(games, gapOf(100)), 200: useBenchmark(games, gapOf(200)), 400: useBenchmark(games, gapOf(400)) }
  const usable = (g: Gap) => benches[g].kind === 'ready' && !!(benches[g].kind === 'ready' && benches[g].bench.targetPool)
  const chosen = usable(gap) ? gap : (GAPS.filter(usable).at(-1) ?? gap)
  const bench = benches[chosen]

  const state = useSkillProfile(games)
  const enough = state.analysed >= MIN_PROFILE_GAMES
  const { analysed } = useAnalysedGames(games)
  const pools = bench.kind === 'ready' && bench.bench.targetPool ? bench.bench : null
  // Cheap to rebuild: a few passes over the analysed moves.
  const level = pools && skillTarget(pools.levelPool)
  const target = pools?.targetPool && skillTarget(pools.targetPool)
  const r = enough && level && target ? road(analysed, level, target, gapOf(chosen)) : null
  const blocks = enough && level && target ? progress(analysed, level, target) : []
  const rules = useMemo(() => personalRules(behaviour(games, phasesOf, enough ? analysed : null)), [games, analysed, enough])

  if (!state.profile) return <NotReady state={state} analysisHref={analysisHref} title="Road to your next rating" />
  const site = PLATFORM_LABEL[games[0].platform]
  const targetRating = targetOf(chosen)
  const left = state.total - state.analysed

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-zinc-100">
            Road to <span className="text-brand">{targetRating}</span>
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            You're {rating} on {site}. Based on {state.analysed.toLocaleString()} games analysed by the engine
            {left > 0 && (
              <>
                {' '}
                ({left.toLocaleString()} more{' '}
                <a href={analysisHref} onClick={(e) => followLink(e, analysisHref)} className="text-brand hover:text-brand-hover">
                  can be analysed
                </a>
                )
              </>
            )}
            .
          </p>
        </div>
        <Segmented
          label="Target"
          size="sm"
          value={String(chosen)}
          onChange={(v) => setGap(Number(v) as Gap)}
          options={GAPS.map((g) => ({ id: String(g), label: String(targetOf(g)), disabled: !usable(g) }))}
        />
      </div>

      {r ? (
        <Breakdown r={r} rating={rating} targetRating={targetRating} site={site} puzzlesHref={puzzlesHref} />
      ) : (
        <Card title="Where the points are">
          <p className="text-sm text-zinc-400">{unavailable(bench)}</p>
        </Card>
      )}

      <Rules rules={rules} games={games.length} behaviourHref={behaviourHref} />

      {blocks.length >= 2 && pools ? (
        <Progress blocks={blocks} levelName={about(pools.rating)} targetName={about(targetRating)} />
      ) : (
        <Card title="Progress">
          <p className="text-sm text-zinc-400">
            Progress needs at least {2 * 20} analysed games, in blocks of 20; {state.analysed} so far.
          </p>
        </Card>
      )}

      <Fingerprint games={games} profile={state.profile} them={state.base.them} road={r} targetRating={targetRating} />

      <Card title="How to read this">
        <ul className="space-y-2 text-sm text-zinc-400">
          <li>
            The points come from the Lichess open database. In your own positions, players rated {about(rating)} and
            players rated {about(targetRating)} on {site} make different numbers of mistakes a game; the {targetRating - rating} points
            between them are worth that difference. Each skill's share is your extra mistakes in it, beyond the
            stronger players', at that rate.
          </li>
          <li>
            The opening, middlegame and endgame cover every move, so they add up to the total. Hanging pieces, missed
            chances and the clock cut across them, and results from won or lost positions follow from the same
            mistakes, so those overlap and don't add up.
          </li>
          <li>
            Ranges are 90%, from how many games you've played; the exchange rate itself is an estimate too. Treat
            the points as a guide to where your rating is, not a promise.
          </li>
        </ul>
      </Card>
    </div>
  )
}

function unavailable(bench: BenchmarkState): string {
  if (bench.kind === 'loading') return 'Loading the comparison data…'
  if (bench.kind === 'unavailable') return bench.reason
  return "The comparison data can't price the gap to this target: the two ratings make about the same number of mistakes in your positions."
}

/* ------------------------------------------------------------------------------------------------
 * Breakdown
 * ---------------------------------------------------------------------------------------------- */

function Breakdown({ r, rating, targetRating, site, puzzlesHref }: {
  r: NonNullable<ReturnType<typeof road>>
  rating: number
  targetRating: number
  site: string
  puzzlesHref: string
}) {
  const all = [...r.phases, ...r.kinds, ...r.decisive]
  const scale = Math.max(r.gap, ...all.map((p) => Math.abs(p.high)), ...all.map((p) => Math.abs(p.low)))
  const total = r.total
  const ahead = total.high < 0
  return (
    <Card title="Where the points are">
      <p className="text-sm text-zinc-300">
        Players rated {about(targetRating)} on {site} make{' '}
        <span className="text-zinc-100">{r.mistakes.target.toFixed(1)} mistakes a game</span> in positions like yours;
        you make <span className="text-zinc-100">{r.mistakes.mine.toFixed(1)}</span> (players at your rating{' '}
        {r.mistakes.level.toFixed(1)}). So each mistake a game is worth about {pointsText(r.perMistake)} at your level.
      </p>
      <p className="mt-3 text-lg font-semibold text-zinc-100">
        {ahead
          ? `You already make fewer mistakes than players rated ${about(targetRating)}.`
          : `Your mistakes account for about ${pointsText(total.points)} of the ${r.gap} to ${targetRating}.`}
      </p>
      <p className="text-xs text-zinc-500">
        {ahead
          ? 'The rest of the gap is in results from decisive positions, the clock or things the engine doesn\'t measure.'
          : `Range ${round5(total.low)} to ${round5(total.high)}, from ${r.games} games.`}
      </p>

      {!ahead && <GapPie r={r} targetRating={targetRating} />}

      <Section title="By phase" note="These add up to the total.">
        {r.phases.map((p) => (
          <PartRow key={p.id} p={p} scale={scale} puzzlesHref={puzzlesHref} unit="mistakes" />
        ))}
      </Section>
      <Section title="By kind of mistake" note="These cut across the phases, so they overlap.">
        {r.kinds.map((p) => (
          <PartRow key={p.id} p={p} scale={scale} puzzlesHref={puzzlesHref} unit="mistakes" />
        ))}
      </Section>
      {r.decisive.length > 0 && (
        <Section title="Results from decisive positions" note="These follow from mistakes too, so they overlap the rest.">
          {r.decisive.map((p) => (
            <PartRow key={p.id} p={p} scale={scale} puzzlesHref={puzzlesHref} unit="points" />
          ))}
        </Section>
      )}
      <p className="mt-4 text-xs text-zinc-500">
        Red bars are points between you and {targetRating}; green bars mean you're already ahead of players rated{' '}
        {about(targetRating)} there. The thin line is the 90% range. Start from {rating}: fix the longest red bars first.
      </p>
    </Card>
  )
}

/** Phase colours: blue, yellow and magenta from the dataviz palette's dark steps, which pass the
 * colour-blind checks as a set on the card (no green, which means "ahead" on this page). */
const PHASE_COLOUR = ['#338ced', '#d28e05', '#e24d8b']
const REST_COLOUR = '#3f3f46'

interface Slice { name: string; value: number; colour: string; note: string }

/** The gap to the target as a pie: each phase's points, and whatever the mistakes don't explain. */
function GapPie({ r, targetRating }: { r: NonNullable<ReturnType<typeof road>>; targetRating: number }) {
  const slices: Slice[] = r.phases.flatMap((p, i) => {
    const value = round5(p.points)
    if (value <= 0) return []
    const id = p.id === 'all' ? null : p.id
    return [{ name: id ? SKILL[id].name : 'Every move', value, colour: PHASE_COLOUR[i % PHASE_COLOUR.length], note: 'in your mistakes' }]
  })
  const inMistakes = slices.reduce((s, x) => s + x.value, 0)
  if (inMistakes <= 0) return null
  const rest = Math.round(r.gap - inMistakes)
  if (rest > 0) slices.push({ name: 'Rest of the gap', value: rest, colour: REST_COLOUR, note: 'not in the mistakes we measure' })
  const whole = slices.reduce((s, x) => s + x.value, 0)
  return (
    <div className="mt-5 flex flex-col items-center gap-5 sm:flex-row sm:gap-8">
      <div className="relative h-44 w-44 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="value"
              nameKey="name"
              innerRadius="62%"
              outerRadius="100%"
              startAngle={90}
              endAngle={-270}
              stroke="#18181b"
              strokeWidth={2}
              isAnimationActive={false}
            >
              {slices.map((s) => (
                <Cell key={s.name} fill={s.colour} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                const s = active && payload?.[0] ? (payload[0].payload as Slice) : null
                if (!s) return null
                return (
                  <div className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-200 shadow">
                    <p className="font-medium text-zinc-100">{s.name}</p>
                    <p>
                      {`${s.value} points`} {s.note} ({Math.round((s.value / whole) * 100)}%)
                    </p>
                  </div>
                )
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xl font-semibold tabular-nums text-zinc-100">{whole}</span>
          <span className="text-xs text-zinc-400">{rest > 0 ? `points to ${targetRating}` : 'points in mistakes'}</span>
        </div>
      </div>
      <ul className="w-full space-y-2 text-sm sm:w-auto">
        {slices.map((s) => (
          <li key={s.name} className="flex items-center gap-3">
            <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: s.colour }} />
            <span className="flex-1 text-zinc-200">{s.name}</span>
            <span className="tabular-nums text-zinc-300">{`${s.value} points`}</span>
            <span className="w-10 text-right tabular-nums text-zinc-500">{Math.round((s.value / whole) * 100)}%</span>
          </li>
        ))}
        {rest > 0 && (
          <li className="pt-1 text-xs text-zinc-500">
            The rest of the gap isn't in the mistakes we measure: results, the clock or your rating catching up.
          </li>
        )}
      </ul>
    </div>
  )
}

function Section({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-xs font-medium uppercase tracking-wide text-zinc-500">{title}</h3>
        <span className="text-xs text-zinc-500">{note}</span>
      </div>
      <ul className="mt-2 divide-y divide-zinc-800/70">{children}</ul>
    </div>
  )
}

function PartRow({ p, scale, puzzlesHref, unit }: { p: RoadPart; scale: number; puzzlesHref: string; unit: 'mistakes' | 'points' }) {
  const id = p.id === 'all' ? null : p.id
  const name = id ? SKILL[id].name : 'Every move'
  const pos = (x: number) => 50 + (Math.max(-scale, Math.min(scale, x)) / scale) * 50
  const behind = p.points > 0
  const left = Math.min(pos(0), pos(p.points))
  const width = Math.abs(pos(p.points) - pos(0))
  const detail =
    unit === 'mistakes'
      ? `${p.mine.toFixed(2)} mistakes a game; theirs ${p.theirs.toFixed(2)}`
      : `${p.mine.toFixed(2)} points a game from these positions; theirs ${p.theirs.toFixed(2)}`
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 py-2.5 sm:grid-cols-[10rem_minmax(0,1fr)_8rem]">
      <div className="min-w-0">
        <p className="truncate text-sm text-zinc-100">{name}</p>
        {id && behind && (
          <a
            href={trainHref(puzzlesHref, id)}
            onClick={(e) => followLink(e, trainHref(puzzlesHref, id))}
            className="text-xs text-brand hover:text-brand-hover"
          >
            Train this
          </a>
        )}
      </div>
      <div className="relative order-last col-span-2 h-5 sm:order-none sm:col-span-1" title={detail}>
        <div className="absolute inset-y-0 left-1/2 w-px bg-zinc-600" />
        <div
          className="absolute top-1/2 h-px -translate-y-1/2 bg-zinc-500"
          style={{ left: `${pos(p.low)}%`, width: `${Math.max(0, pos(p.high) - pos(p.low))}%` }}
        />
        <div
          className="absolute top-1/2 h-2.5 -translate-y-1/2 rounded-sm"
          style={{ left: `${left}%`, width: `${Math.max(width, 0.5)}%`, background: behind ? BEHIND : AHEAD }}
        />
      </div>
      <p className="text-right text-sm tabular-nums text-zinc-300">
        {Math.abs(round5(p.points)) < 5 ? 'about level' : `${pointsText(p.points)}${behind ? '' : ' ahead'}`}
      </p>
    </li>
  )
}

/* ------------------------------------------------------------------------------------------------
 * Rules
 * ---------------------------------------------------------------------------------------------- */

function Rules({ rules, games, behaviourHref }: { rules: PersonalRule[]; games: number; behaviourHref: string }) {
  return (
    <Card title="Your rules">
      {rules.length ? (
        <ul className="space-y-4">
          {rules.map((r) => (
            <li key={r.id}>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <p className="font-semibold text-zinc-100">{r.title}</p>
                <span className="text-xs text-zinc-500">{r.level === 'clear' ? 'Clear pattern' : 'Likely pattern'}</span>
              </div>
              <p className="mt-1 text-sm text-zinc-400">{r.evidence}</p>
              <p className="mt-1 text-sm text-zinc-300">
                In those games you play about <span className="text-zinc-100">{pointsText(r.rating)}</span> below your
                rating.
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-zinc-400">
          No rule stands out in your {games.toLocaleString()} games: none of your session, losing-streak or clock
          patterns is clear enough to act on. That's good news.
        </p>
      )}
      <p className="mt-4 text-xs text-zinc-500">
        From the patterns on the{' '}
        <a href={behaviourHref} onClick={(e) => followLink(e, behaviourHref)} className="text-brand hover:text-brand-hover">
          Behaviour
        </a>{' '}
        page that are clear or likely. They're associations in your games, not proven causes.
      </p>
    </Card>
  )
}

/* ------------------------------------------------------------------------------------------------
 * Progress
 * ---------------------------------------------------------------------------------------------- */

const LINE = { mine: '#00d58c', level: '#9a9aa3', target: '#6b8ac9' }

function Progress({ blocks, levelName, targetName }: { blocks: ProgressBlock[]; levelName: string; targetName: string }) {
  const data = blocks.map((b) => ({ ...b, label: `${shortDate(b.from)} – ${shortDate(b.to)}` }))
  const names = { mine: 'You', level: `Players rated ${levelName}`, target: `Players rated ${targetName}` }
  return (
    <Card title="Progress">
      <p className="text-sm text-zinc-400">
        Mistakes per 100 moves in each block of 20 analysed games, oldest first, against both levels in the same
        positions. Getting closer to the blue line is progress towards your target.
      </p>
      <div className="mt-3 flex flex-wrap gap-4 text-xs text-zinc-400">
        {(['mine', 'level', 'target'] as const).map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4" style={{ background: LINE[k] }} />
            {names[k]}
          </span>
        ))}
      </div>
      <div className="mt-2 h-60" role="img" aria-label="Your mistakes per 100 moves over time against both levels">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid vertical={false} stroke="#27272a" />
            <XAxis
              dataKey="to"
              tickFormatter={shortDate}
              tick={{ fill: '#a1a1aa', fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: '#3f3f46' }}
              minTickGap={30}
            />
            <YAxis
              domain={['auto', 'auto']}
              tickFormatter={(v: number) => v.toFixed(0)}
              tick={{ fill: '#a1a1aa', fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={44}
            />
            <Tooltip
              cursor={{ stroke: '#52525b', strokeWidth: 1 }}
              content={({ active, payload }) => {
                const b = payload?.[0]?.payload as (ProgressBlock & { label: string }) | undefined
                if (!active || !b) return null
                return (
                  <div className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs shadow-lg">
                    <p className="text-zinc-400">
                      {b.label} · {b.games} games
                    </p>
                    {(['mine', 'level', 'target'] as const).map((k) => (
                      <p key={k} className="mt-0.5 tabular-nums text-zinc-200">
                        <span style={{ color: LINE[k] }}>●</span> {names[k]}: {b[k].toFixed(1)}
                      </p>
                    ))}
                  </div>
                )
              }}
            />
            <Line type="linear" dataKey="level" stroke={LINE.level} strokeWidth={2} strokeDasharray="4 4" dot={false} isAnimationActive={false} />
            <Line type="linear" dataKey="target" stroke={LINE.target} strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line
              type="linear"
              dataKey="mine"
              stroke={LINE.mine}
              strokeWidth={2}
              dot={{ r: 4, fill: LINE.mine, stroke: '#18181b', strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Card>
  )
}
