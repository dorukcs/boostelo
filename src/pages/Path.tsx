import { useEffect, useMemo, useState } from 'react'
import { CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { behaviour } from '../analytics/behaviour'
import { outweighsTotal, progress, road, roundTarget, roundTo5, type RoadPart, type ProgressBlock } from '../analytics/road'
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

export function Path({ games, analysisHref, puzzlesHref, behaviourHref }: {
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
  const state = useSkillProfile(games)
  const enough = state.analysed >= MIN_PROFILE_GAMES
  const { analysed } = useAnalysedGames(games)
  // Each target's road, from the pools at the player's level and at that target. Cheap to
  // rebuild: a few passes over the analysed moves. Null when the data can't price that gap
  // (the pools too close together), so that target is greyed out like one with no pool.
  const plan = (g: Gap) => {
    const b = benches[g]
    if (b.kind !== 'ready' || !b.bench.targetPool) return null
    const level = skillTarget(b.bench.levelPool)
    const target = skillTarget(b.bench.targetPool)
    if (!level || !target) return null
    return { level, target, road: enough ? road(analysed, level, target, gapOf(g)) : null }
  }
  const plans = { 100: plan(100), 200: plan(200), 400: plan(400) }
  const usable = (g: Gap) => plans[g] !== null && (!enough || plans[g]!.road !== null)
  const chosen = usable(gap) ? gap : (GAPS.filter(usable).at(-1) ?? gap)
  const chosenPlan = plans[chosen]
  const bench = benches[chosen]
  const pools = bench.kind === 'ready' && bench.bench.targetPool ? bench.bench : null
  const r = chosenPlan?.road ?? null
  const blocks = enough && chosenPlan ? progress(analysed, chosenPlan.level, chosenPlan.target) : []
  const rules = useMemo(() => personalRules(behaviour(games, phasesOf, enough ? analysed : null)), [games, analysed, enough])

  const [stop, setStop] = useState<string | null>(null)
  const choose = (id: string) => {
    setStop(id)
    // On a phone the details sit under the path, so bring them into view.
    if (window.matchMedia('(max-width: 767px)').matches) {
      requestAnimationFrame(() => document.getElementById('path-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }
  }

  if (!state.profile) return <NotReady state={state} analysisHref={analysisHref} title="Path to your next rating" />
  const site = PLATFORM_LABEL[games[0].platform]
  const targetRating = targetOf(chosen)
  const left = state.total - state.analysed

  const stops = pathStops(r, rules.length, targetRating, rating)
  const sel = stops.find((x) => x.id === stop) ?? stops.find((x) => x.kind === 'phase') ?? stops[0]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-zinc-100">
            Path to <span className="text-brand">{targetRating}</span>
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
            . Tap a stop on the path for its details.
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

      <div className="grid gap-4 md:grid-cols-[340px_minmax(0,1fr)] md:items-start">
        <div id="path-map" className="rounded-xl border border-zinc-800 bg-zinc-900 py-4">
          <PathMap stops={stops} selected={sel.id} onSelect={choose} />
        </div>
        <div id="path-detail" className="scroll-mt-4 space-y-4 md:sticky md:top-4">
          <button
            type="button"
            onClick={() => document.getElementById('path-map')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="text-sm text-brand hover:text-brand-hover md:hidden"
          >
            ↑ Back to the path
          </button>
          {sel.id === 'start' ? (
            r ? (
              <Breakdown r={r} rating={rating} targetRating={targetRating} site={site} />
            ) : (
              <Card title={`You: ${rating}`}>
                <p className="text-sm text-zinc-400">{unavailable(bench)}</p>
              </Card>
            )
          ) : sel.kind === 'phase' && sel.part && r ? (
            <PhaseDetail p={sel.part} colour={sel.colour} r={r} targetRating={targetRating} puzzlesHref={puzzlesHref} />
          ) : sel.id === 'kinds' && r ? (
            <Card title="Kinds of mistake">
              <Section title="Across every phase" note="These cut across the phases, so they overlap.">
                {r.kinds.map((p) => (
                  <PartRow key={p.id} p={p} scale={scaleOf(r)} puzzlesHref={puzzlesHref} unit="mistakes" />
                ))}
              </Section>
              <BarNote targetRating={targetRating} />
              <OutweighsNote r={r} targetRating={targetRating} />
            </Card>
          ) : sel.id === 'decisive' && r ? (
            <Card title="Winning and losing positions">
              <Section title="Results from decisive positions" note="These follow from mistakes too, so they overlap the rest.">
                {r.decisive.map((p) => (
                  <PartRow key={p.id} p={p} scale={scaleOf(r)} puzzlesHref={puzzlesHref} unit="points" />
                ))}
              </Section>
              <BarNote targetRating={targetRating} />
            </Card>
          ) : sel.id === 'rules' ? (
            <Rules rules={rules} games={games.length} behaviourHref={behaviourHref} />
          ) : (
            <>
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
            </>
          )}
        </div>
      </div>

      <Card title="How to read this">
        <ul className="space-y-2 text-sm text-zinc-400">
          <li>
            The path runs from your rating at the bottom to {targetRating} at the top. The phase stops are in order of
            how many points they hold, biggest first; the stops after them cut across the phases.
          </li>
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
            Your rating comes from far more games than the ones analysed here, so each number is pulled towards what
            a typical player rated {about(rating)} makes, less as more games are analysed (players' mistake rates
            sit about 11% either side of their rating's). That keeps the numbers from jumping with every few games.
          </li>
          <li>
            The ranges are 90%. They're wide because players a few hundred points apart differ by only a fraction
            of a mistake a game, so a small uncertainty in your own count is a lot of rating points. Four times the
            games makes them about half as wide. The exchange rate itself is an estimate too, so treat the points as a
            guide, not a promise.
          </li>
        </ul>
      </Card>
    </div>
  )
}

function unavailable(bench: BenchmarkState): string {
  if (bench.kind === 'loading') return 'Loading the comparison data…'
  // The shared reasons speak of comparing with the opponents instead, which Path can't do.
  if (bench.kind === 'unavailable') {
    return bench.reason.startsWith("The comparison data couldn't")
      ? "The comparison data couldn't be loaded, so the path can't be priced right now. Try reloading the page."
      : 'The Lichess database BoostElo compares with has too few games from players at your rating or above, so there is no path to price from here.'
  }
  if (!bench.bench.targetPool) return 'The Lichess database BoostElo compares with has too few games from players at these targets, so there is no path to price from here.'
  return "The comparison data can't price the gap to this target: the two ratings make about the same number of mistakes in your positions."
}

/** Why the ranges are wide, said where they're shown. */
const RANGE_NOTE = 'More games narrow it.'

/* ------------------------------------------------------------------------------------------------
 * Breakdown
 * ---------------------------------------------------------------------------------------------- */

function Breakdown({ r, rating, targetRating, site }: {
  r: RoadResult
  rating: number
  targetRating: number
  site: string
}) {
  const total = r.total
  const ahead = total.high < 0
  return (
    <Card title={`You: ${rating}`}>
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
          : `Likely between ${round5(total.low)} and ${round5(total.high)}, from ${r.games} games. ${RANGE_NOTE}`}
      </p>
      {r.weight < 0.95 && (
        <p className="mt-1 text-xs text-zinc-500">
          With {r.games} games, the points lean {Math.round((1 - r.weight) * 100)}% towards a typical player rated{' '}
          {about(rating)}, since your rating comes from far more games. More analysed games make them more your own
          and steadier.
        </p>
      )}
      {!ahead && <GapPie r={r} targetRating={targetRating} />}
    </Card>
  )
}

type RoadResult = NonNullable<ReturnType<typeof road>>

const scaleOf = (r: RoadResult) => {
  const all = [...r.phases, ...r.kinds, ...r.decisive]
  return Math.max(r.gap, ...all.map((p) => Math.abs(p.high)), ...all.map((p) => Math.abs(p.low)))
}

function BarNote({ targetRating }: { targetRating: number }) {
  return (
    <p className="mt-4 text-xs text-zinc-500">
      Red bars are points between you and {targetRating}; green bars mean you're already ahead of players rated{' '}
      {about(targetRating)} there. The thin line is the 90% range.
    </p>
  )
}

/** Says why one kind of mistake can be worth more than all the mistakes together. */
function OutweighsNote({ r, targetRating }: { r: RoadResult; targetRating: number }) {
  const o = outweighsTotal(r)
  if (!o || o.part.id === 'all') return null
  const name = SKILL[o.part.id].name
  const total = Math.max(0, round5(r.total.points))
  const rest = round5(o.rest)
  return (
    <p className="mt-4 rounded-lg border border-zinc-800 bg-zinc-950/50 p-3 text-sm text-zinc-300">
      <span className="text-zinc-100">{name}</span> alone is worth about {pointsText(o.part.points)}, more than the{' '}
      {total} in all your mistakes together.{' '}
      {rest < 0
        ? `On your other moves you're already slightly ahead of players rated ${about(targetRating)}, worth about ${pointsText(rest)}, and that hides it in the total. `
        : ''}
      Each mistake a game is worth about {pointsText(r.perMistake)} here, so small differences in mistake rates
      become big numbers: read these as which kind of mistake matters most, not exact amounts. {name} is the
      biggest step on your path.
    </p>
  )
}

/** A phase's points as shown: the phases behind the target are rounded together (`roundTo5`), so
 * the path, the phase's card and the pie all show the same figures and they add up. */
function phaseShown(r: RoadResult, p: RoadPart): number {
  if (p.points <= 0) return round5(p.points)
  const behind = r.phases.filter((x) => x.points > 0)
  return roundTo5(behind.map((x) => x.points))[behind.indexOf(p)]
}

/** One phase's stop: its points, the mistake rates behind them and how to train it. */
function PhaseDetail({ p, colour, r, targetRating, puzzlesHref }: {
  p: RoadPart
  colour: string
  r: RoadResult
  targetRating: number
  puzzlesHref: string
}) {
  const id = p.id === 'all' ? null : p.id
  if (!id) return null
  const copy = SKILL[id]
  const behind = p.points > 0
  const v = phaseShown(r, p)
  const level = Math.abs(v) < 5
  const rank = [...r.phases].sort((a, b) => b.points - a.points).findIndex((x) => x.id === p.id)
  return (
    <Card title={copy.name}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="h-3 w-3 shrink-0 self-center rounded-full" style={{ background: colour }} />
        <p className="text-2xl font-bold tabular-nums text-zinc-100">
          {level ? 'About level' : behind ? `About ${pointsText(v)}` : `${pointsText(v)} ahead`}
        </p>
        <p className="text-sm text-zinc-400">
          {level
            ? `with players rated ${about(targetRating)}`
            : behind
              ? `of the ${r.gap} to ${targetRating}${rank === 0 ? ', your biggest leak' : ''}`
              : `of players rated ${about(targetRating)}: a strength`}
        </p>
      </div>
      <p className="mt-1 text-xs text-zinc-500">
        Likely between {round5(p.low)} and {round5(p.high)}, from {r.games} games. {RANGE_NOTE}
      </p>
      <p className="mt-4 text-sm text-zinc-300">
        You make <span className="text-zinc-100">{p.mine.toFixed(2)} mistakes a game</span> here; players rated{' '}
        {about(targetRating)} would make {p.theirs.toFixed(2)} in the same positions.
      </p>
      <p className="mt-2 text-sm text-zinc-400">{copy.about}</p>
      <p className="mt-4 rounded-lg border border-zinc-800 bg-zinc-950/50 p-3 text-sm text-zinc-300">
        <span className="text-zinc-500">Tip: </span>
        {copy.tip}
      </p>
      {behind && !level && (
        <a
          href={trainHref(puzzlesHref, id)}
          onClick={(e) => followLink(e, trainHref(puzzlesHref, id))}
          className="mt-4 inline-block rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-brand-hover"
        >
          Train {copy.name.toLowerCase()}
        </a>
      )}
    </Card>
  )
}

/** Phase colours: blue, yellow and magenta from the dataviz palette's dark steps, which pass the
 * colour-blind checks as a set on the card (no green, which means "ahead" on this page). */
const PHASE_COLOUR = ['#338ced', '#d28e05', '#e24d8b']
const REST_COLOUR = '#3f3f46'

interface Slice { name: string; value: number; colour: string }

/** The gap to the target as a pie: each phase's points, and whatever the mistakes don't explain. */
function GapPie({ r, targetRating }: { r: RoadResult; targetRating: number }) {
  const [active, setActive] = useState<number | null>(null)
  // Rounded to 5 so the slices add up to their rounded sum (largest remainders get the spare fives),
  // which is the headline figure when every phase is behind.
  const behind = r.phases.map((p, i) => ({ p, i })).filter(({ p }) => p.points > 0)
  const values = roundTo5(behind.map(({ p }) => p.points))
  const slices: Slice[] = behind.flatMap(({ p, i }, k) => {
    const value = values[k]
    if (value <= 0) return []
    const id = p.id === 'all' ? null : p.id
    return [{ name: id ? SKILL[id].name : 'Every move', value, colour: PHASE_COLOUR[i % PHASE_COLOUR.length] }]
  })
  const inMistakes = slices.reduce((s, x) => s + x.value, 0)
  if (inMistakes <= 0) return null
  const rest = Math.round(r.gap - inMistakes)
  if (rest > 0) slices.push({ name: 'Rest of the gap', value: rest, colour: REST_COLOUR })
  const whole = slices.reduce((s, x) => s + x.value, 0)
  // Hovering or tapping a slice (or its legend row) shows it in the ring's centre, so no floating
  // tooltip covers the total.
  const on = active !== null ? slices[active] : null
  return (
    <div className="mt-5 flex flex-col items-center gap-5 sm:flex-row sm:gap-8" onMouseLeave={() => setActive(null)}>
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
              onMouseEnter={(_, i) => setActive(i)}
              onClick={(_, i) => setActive(i)}
            >
              {slices.map((s, i) => (
                <Cell key={s.name} fill={s.colour} fillOpacity={active === null || active === i ? 1 : 0.35} className="cursor-pointer outline-none" />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
          {on ? (
            <>
              <span className="text-xl font-semibold tabular-nums text-zinc-100">{on.value}</span>
              <span className="text-xs leading-tight text-zinc-300">{on.name}</span>
              <span className="text-xs tabular-nums text-zinc-500">{Math.round((on.value / whole) * 100)}%</span>
            </>
          ) : (
            <>
              <span className="text-xl font-semibold tabular-nums text-zinc-100">{whole}</span>
              <span className="text-xs text-zinc-400">{rest > 0 ? `points to ${targetRating}` : 'points in mistakes'}</span>
            </>
          )}
        </div>
      </div>
      <ul className="w-full space-y-2 text-sm sm:w-auto">
        {slices.map((s, i) => (
          <li
            key={s.name}
            onMouseEnter={() => setActive(i)}
            className={`flex items-center gap-3 rounded px-1 transition ${active === i ? 'bg-zinc-800' : ''}`}
          >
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

/* ------------------------------------------------------------------------------------------------
 * The path
 * ---------------------------------------------------------------------------------------------- */

interface Stop {
  id: string
  kind: 'start' | 'phase' | 'info' | 'target'
  label: string
  sub: string
  colour: string
  part?: RoadPart
}

const INFO_COLOUR = '#71717a'

/** The stops from the player's rating (first) to the target (last): the phases biggest leak first,
 * then the parts that cut across them, the rules and the target with progress and the card. */
function pathStops(r: RoadResult | null, rules: number, targetRating: number, rating: number): Stop[] {
  const stops: Stop[] = [
    { id: 'start', kind: 'start', label: `You · ${rating}`, sub: r ? `Mistakes: about ${round5(Math.max(0, r.total.points))} points` : 'Your numbers', colour: '#00d58c' },
  ]
  if (r) {
    const phases = r.phases.map((p, i) => ({ p, colour: PHASE_COLOUR[i % PHASE_COLOUR.length] }))
    phases.sort((a, b) => b.p.points - a.p.points)
    for (const { p, colour } of phases) {
      const id = p.id === 'all' ? null : p.id
      if (!id) continue
      const v = phaseShown(r, p)
      const level = Math.abs(v) < 5
      stops.push({
        id,
        kind: 'phase',
        label: SKILL[id].name,
        sub: level ? 'About level' : p.points > 0 ? `About ${pointsText(v)}` : `${pointsText(v)} ahead`,
        colour: level || p.points > 0 ? colour : AHEAD,
        part: p,
      })
    }
    const worst = [...r.kinds].sort((a, b) => b.points - a.points)[0]
    if (worst) {
      const id = worst.id === 'all' ? null : worst.id
      stops.push({
        id: 'kinds',
        kind: 'info',
        label: 'Kinds of mistake',
        sub: id && round5(worst.points) >= 5 ? `Most: ${SKILL[id].name.toLowerCase()}` : 'None stands out',
        colour: INFO_COLOUR,
      })
    }
    if (r.decisive.length) stops.push({ id: 'decisive', kind: 'info', label: 'Won and lost positions', sub: 'Converting, defending', colour: INFO_COLOUR })
  }
  stops.push({ id: 'rules', kind: 'info', label: 'Your rules', sub: rules ? `${rules} ${rules === 1 ? 'rule' : 'rules'}` : 'None stands out', colour: INFO_COLOUR })
  stops.push({ id: 'target', kind: 'target', label: `${targetRating}`, sub: 'Progress, your card', colour: '#00d58c' })
  return stops
}

const MAP_W = 320
const STEP = 84
const EDGE = 40

/** A winding path drawn bottom to top, one button per stop. */
function PathMap({ stops, selected, onSelect }: { stops: Stop[]; selected: string; onSelect: (id: string) => void }) {
  const n = stops.length
  const h = EDGE * 2 + (n - 1) * STEP
  const at = stops.map((_, i) => ({
    x: i === 0 || i === n - 1 ? MAP_W / 2 : i % 2 ? 78 : MAP_W - 78,
    y: h - EDGE - i * STEP,
  }))
  const d = at
    .map((p, i) => {
      if (i === 0) return `M ${p.x} ${p.y}`
      const q = at[i - 1]
      return `C ${q.x} ${q.y - STEP / 2}, ${p.x} ${p.y + STEP / 2}, ${p.x} ${p.y}`
    })
    .join(' ')
  return (
    <div className="relative mx-auto" style={{ width: MAP_W, height: h }}>
      <svg width={MAP_W} height={h} className="absolute inset-0" aria-hidden="true">
        <path d={d} fill="none" stroke="#27272a" strokeWidth={20} strokeLinecap="round" />
        <path d={d} fill="none" stroke="#52525b" strokeWidth={2} strokeDasharray="6 9" strokeLinecap="round" />
      </svg>
      <ol className="contents">
        {stops.map((s, i) => {
          const p = at[i]
          const end = s.kind === 'start' || s.kind === 'target'
          const size = end ? 40 : 30
          const on = s.id === selected
          const right = p.x <= MAP_W / 2
          return (
            <li key={s.id} className="contents">
              <button
                type="button"
                onClick={() => onSelect(s.id)}
                aria-pressed={on}
                aria-label={`${s.label}: ${s.sub}`}
                className={`absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-[3px] transition hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-100 ${
                  on ? 'scale-110 ring-2 ring-zinc-100 ring-offset-2 ring-offset-zinc-900' : ''
                }`}
                style={{
                  left: p.x,
                  top: p.y,
                  width: size,
                  height: size,
                  background: s.kind === 'target' ? '#18181b' : s.colour,
                  borderColor: s.kind === 'target' ? s.colour : '#18181b',
                }}
              >
                {s.kind === 'target' && <span className="text-lg leading-none text-brand">♛</span>}
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={() => onSelect(s.id)}
                className={`absolute -translate-y-1/2 rounded px-1 text-left ${right ? '' : 'text-right'}`}
                style={right ? { left: p.x + size / 2 + 10, top: p.y } : { right: MAP_W - p.x + size / 2 + 10, top: p.y }}
              >
                <span className={`block whitespace-nowrap text-sm ${on ? 'font-semibold text-zinc-100' : 'text-zinc-200'}`}>{s.label}</span>
                <span className="block whitespace-nowrap text-xs text-zinc-400">{s.sub}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
