/*
 * "How to improve at rapid chess" and "How to improve at blitz chess": data-led reports from the
 * same database pools as the rating guides, rendered to static HTML by scripts/build-guides.tsx.
 * The two pages share charts but not their story: each leads with what its own data shows.
 */
import type { ReactNode } from 'react'
import { SKILL } from '../lib/skills'
import type { TimeClass } from '../types/game'
import { HIGH, LOW, near, type ImproveRow, type Plan } from './improve'
import { BLUNDER_PATH, Cta, Eyebrow, Section } from './pages'
import { bandPath, IMPROVE_PATH, n0, n1 } from './text'


/** Phases: the set the Path tab validated for the dark cards. */
const PHASE = { opening: '#338ced', middlegame: '#d28e05', endgame: '#e24d8b' } as const
const BRAND = '#00d58c'
const GRID = '#27272a'
const AXIS = '#85858e'


export interface Pooled {
  label: string
  mean: number
  se: number
  n: number
}

export interface ImproveProps {
  tc: TimeClass
  rows: ImproveRow[]
  plans: Plan[]
  /** Score against expectation by game number in a session, and after wins and losses, pooled over every band. */
  session: Pooled[]
  after: Pooled[]
  /** The other game type's score after two losses in a row, for comparison. */
  otherLosses?: Pooled
  /** This game type's rating guides: the band's Chess.com rating and the one it's compared with. */
  bands: { cc: number; target: number }[]
  /** Fewest distinct games the records can come from (half the records, since a game gives up to two). */
  games: number
  /** Player-game records behind the page. */
  records: number
}


/* ------------------------------------------------------------------------------------------------
 * Charts
 * ---------------------------------------------------------------------------------------------- */

interface Series {
  name: string
  colour: string
  value: (r: ImproveRow) => number
}

/** Lines across Chess.com ratings, labelled at their right-hand end, with a native tooltip on every point. */
function LineChart({ rows, series, unit, format = n1, label, height = 280, fromZero = true, compact = false }: {
  rows: ImproveRow[]
  series: Series[]
  unit: string
  format?: (x: number) => string
  label: string
  height?: number
  fromZero?: boolean
  /** For charts shown two side by side: a narrower drawing, so the text stays readable. */
  compact?: boolean
}) {
  const W = compact ? 340 : 640
  const H = (compact ? 190 : height) + 16
  const named = series.length > 1
  const pad = { l: compact ? 30 : 40, r: named ? 92 : compact ? 12 : 20, t: 14, b: 46 }
  const xs = rows.map((r) => r.cc)
  const x0 = Math.min(...xs)
  const x1 = Math.max(...xs)
  const all = series.flatMap((s) => rows.map(s.value))
  const step = niceStep(Math.max(...all) - (fromZero ? 0 : Math.min(...all)))
  const y0 = fromZero ? 0 : Math.floor(Math.min(...all) / step) * step
  const y1 = Math.ceil(Math.max(...all) / step) * step
  const x = (v: number) => pad.l + ((v - x0) / (x1 - x0)) * (W - pad.l - pad.r)
  const y = (v: number) => pad.t + (1 - (v - y0) / (y1 - y0)) * (H - pad.t - pad.b)
  const yt = Array.from({ length: Math.round((y1 - y0) / step) + 1 }, (_, i) => y0 + i * step)
  const xt = Array.from({ length: 12 }, (_, i) => i * (compact ? 800 : 400)).filter((v) => v >= x0 && v <= x1)
  // End labels, nudged apart so they don't overlap.
  const ends = series.map((s) => ({ s, at: y(s.value(rows[rows.length - 1])) })).sort((a, b) => a.at - b.at)
  for (let i = 1; i < ends.length; i++) ends[i].at = Math.max(ends[i].at, ends[i - 1].at + 15)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={label}>
      {yt.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke={GRID} />
          <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill={AXIS}>
            {Number.isInteger(t) ? t : t.toFixed(1)}
          </text>
        </g>
      ))}
      {xt.map((v) => (
        <text key={v} x={x(v)} y={H - 26} textAnchor="middle" fontSize="11" fill={AXIS}>
          {v}
        </text>
      ))}
      <text x={(pad.l + W - pad.r) / 2} y={H - 6} textAnchor="middle" fontSize="11" fill={AXIS}>
        approx. Chess.com rating
      </text>
      {series.map((s) => (
        <g key={s.name}>
          <polyline
            points={rows.map((r) => `${x(r.cc)},${y(s.value(r))}`).join(' ')}
            fill="none"
            stroke={s.colour}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {rows.map((r) => (
            <circle key={r.cc} cx={x(r.cc)} cy={y(s.value(r))} r="9" fill="transparent">
              <title>{`${s.name}, rated ${r.cc}: ${format(s.value(r))} ${unit}`}</title>
            </circle>
          ))}
        </g>
      ))}
      {named &&
        ends.map(({ s, at }) => (
          <text key={s.name} x={W - pad.r + 8} y={at + 4} fontSize="12" fill="#d4d4d8">
            {s.name}
          </text>
        ))}
    </svg>
  )
}

function niceStep(range: number): number {
  const raw = range / 4
  const p = 10 ** Math.floor(Math.log10(raw))
  const m = raw / p
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p
}

function Legend({ items }: { items: { name: string; colour: string }[] }) {
  return (
    <div className="mb-3 flex flex-wrap gap-4 text-xs text-zinc-400">
      {items.map((i) => (
        <span key={i.name} className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full" style={{ background: i.colour }} />
          {i.name}
        </span>
      ))}
    </div>
  )
}

/** A chart in a card, with a caption that says what it shows. */
function Figure({ title, caption, children }: { title?: string; caption: ReactNode; children: ReactNode }) {
  return (
    <figure className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 sm:p-6">
      {title && <p className="mb-3 text-sm font-semibold text-zinc-200">{title}</p>}
      {children}
      <figcaption className="mt-3 text-xs leading-relaxed text-zinc-500">{caption}</figcaption>
    </figure>
  )
}

/** Score against expectation for a few groups: bars either side of zero, with a 95% interval. */
function Diverging({ rows, max }: { rows: Pooled[]; max: number }) {
  return (
    <div className="space-y-3">
      {rows.map((r) => {
        const w = (Math.abs(r.mean) / max) * 50
        const ci = ((1.96 * r.se) / max) * 50
        const left = r.mean < 0
        return (
          <div key={r.label} className="grid grid-cols-[9.5rem_minmax(0,1fr)_3.5rem] items-center gap-3 text-sm sm:grid-cols-[12rem_minmax(0,1fr)_4rem]">
            <span className="text-zinc-300">{r.label}</span>
            <div className="relative h-5">
              <div className="absolute inset-y-0 left-1/2 w-px bg-zinc-600" />
              <div
                className="absolute top-1 h-3 rounded-sm"
                style={{ background: left ? '#e5484d' : '#00b878', width: `${w}%`, left: left ? `${50 - w}%` : '50%' }}
                title={`${r.label}: ${r.mean >= 0 ? '+' : ''}${n1(r.mean)} points against expected, ${n0(r.n)} games`}
              />
              <div
                className="absolute top-2 h-1 bg-zinc-300/60"
                style={{ left: `${50 + ((r.mean / max) * 50) - ci}%`, width: `${2 * ci}%` }}
              />
            </div>
            <span className="text-right tabular-nums text-zinc-200">
              {r.mean >= 0 ? '+' : '−'}
              {n1(Math.abs(r.mean))}
            </span>
          </div>
        )
      })}
    </div>
  )
}

function Tile({ label, value, note, accent }: { label: string; value: ReactNode; note: ReactNode; accent?: boolean }) {
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
      <p className="text-sm text-zinc-400">{label}</p>
      <p className={`mt-2 text-3xl font-bold tabular-nums ${accent ? 'text-brand' : ''}`}>{value}</p>
      <p className="mt-1 text-xs leading-relaxed text-zinc-500">{note}</p>
    </div>
  )
}

/* ------------------------------------------------------------------------------------------------
 * Sections shared by both pages
 * ---------------------------------------------------------------------------------------------- */

function Phases({ tc, rows }: { tc: TimeClass; rows: ImproveRow[] }) {
  const lo = near(rows, LOW)
  const hi = near(rows, HIGH[tc])
  const mid = near(rows, 1200)
  const series: Series[] = [
    { name: 'Opening', colour: PHASE.opening, value: (r) => r.opening },
    { name: 'Middlegame', colour: PHASE.middlegame, value: (r) => r.middlegame },
    { name: 'Endgame', colour: PHASE.endgame, value: (r) => r.endgame },
  ]
  return (
    <Section
      title="The opening improves first, the middlegame decides the rest"
      sub={`Between ${lo.cc} and ${hi.cc}, opening mistakes fall from ${n1(lo.opening)} to ${n1(hi.opening)} per 100 moves. Middlegame mistakes fall far less, from ${n1(lo.middlegame)} to ${n1(hi.middlegame)}, and endgame mistakes hardly change (${n1(lo.endgame)} to ${n1(hi.endgame)}).`}
    >
      <Figure
        caption={`Mistakes per 100 moves in each phase, by Chess.com rating, ${tc} games. A mistake loses 10 or more points of winning chances. Hover a line for the exact number.`}
      >
        <Legend items={series} />
        <LineChart rows={rows} series={series} unit="mistakes per 100 moves" label={`Mistakes per 100 moves by phase, ${tc}`} />
      </Figure>
      <p className="mt-4 max-w-2xl text-sm leading-relaxed text-zinc-400">
        The middlegame has the most moves, so it's where most mistakes happen at every rating. A {tc} game at {mid.cc} has about{' '}
        {n1(mid.perGame[1])} middlegame mistakes, {n1(mid.perGame[0])} in the opening and {n1(mid.perGame[2])} in the endgame. The
        opening is the quickest to fix; the middlegame is where the rest of the climb happens.
      </p>
    </Section>
  )
}

function CheapPoints({ tc, rows }: { tc: TimeClass; rows: ImproveRow[] }) {
  const lo = near(rows, LOW)
  const hi = near(rows, HIGH[tc])
  return (
    <Section
      title="The cheapest points: hanging pieces and missed chances"
      sub="Two habits separate the ratings more steadily than anything else, and neither needs theory."
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Figure
          title="Moves that leave a piece hanging"
          caption={`Per 100 moves: ${n1(lo.hanging)} at ${lo.cc}, ${n1(hi.hanging)} at ${hi.cc}. ${SKILL.hanging.tip}`}
        >
          <LineChart rows={rows} series={[{ name: 'Hanging pieces', colour: BRAND, value: (r) => r.hanging }]} unit="per 100 moves" label="Hanging pieces per 100 moves by rating" compact />
        </Figure>
        <Figure
          title="Opponent mistakes left unpunished"
          caption={`Per 100 chances: ${n0(lo.missed)} at ${lo.cc}, ${n0(hi.missed)} at ${hi.cc}. ${SKILL.missed.tip}`}
        >
          <LineChart rows={rows} series={[{ name: 'Missed chances', colour: BRAND, value: (r) => r.missed }]} unit="per 100 chances" format={n0} label="Missed chances per 100 by rating" compact fromZero={false} />
        </Figure>
      </div>
    </Section>
  )
}

function Converting({ tc, rows }: { tc: TimeClass; rows: ImproveRow[] }) {
  const lo = near(rows, LOW)
  const hi = near(rows, HIGH[tc])
  return (
    <Section
      title="A winning position still has to be won"
      sub={`Players rated ${lo.cc} score ${n0(lo.converting)}% from games where they reached a winning position (85% or better). At ${hi.cc}, ${n0(hi.converting)}%.`}
    >
      <Figure caption={`Points scored, out of 100, from ${tc} games where the player reached 85% or better winning chances, by Chess.com rating. ${SKILL.converting.tip}`}>
        <LineChart rows={rows} series={[{ name: 'Converting', colour: BRAND, value: (r) => r.converting }]} unit="% of points" format={n0} label="Points scored from winning positions by rating" height={220} fromZero={false} />
      </Figure>
    </Section>
  )
}

function Plans({ tc, plans }: { tc: TimeClass; plans: Plan[] }) {
  return (
    <Section
      title="Your training plan, by rating"
      sub={`For each range: the three biggest gaps to players 200 Lichess points higher, in extra mistakes a game, with the stronger players' rates weighted to the same mix of winning chances${tc === 'blitz' ? ', with the clock first, since it decides so many blitz games' : ''}.`}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {plans.map((p) => (
          <div key={p.label} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-lg font-semibold">{p.label}</h3>
              <span className="text-xs text-zinc-500">{n0(p.games)} player-game records</span>
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              Compared with players 200 Lichess points higher: about {p.targetLow === p.targetHigh ? p.targetLow : `${p.targetLow}–${p.targetHigh}`} on
              Chess.com.
            </p>
            <ol className="mt-4 space-y-3 text-sm">
              {tc === 'blitz' && (
                <li className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-2">
                  <span className="font-semibold text-brand">1</span>
                  <span>
                    <span className="font-medium text-zinc-100">Save your clock.</span>{' '}
                    <span className="text-zinc-400">
                      {n0(p.troubleGames)}% of games here reach under 10% of the clock, and they score about {n0(-p.troubleCost)} percentage
                      points worse, relative to the ratings, than games that don't (hard positions use up the clock too). Play your opening moves fast: about {n0(p.openingTime)}% of the time goes there now.
                    </span>
                  </span>
                </li>
              )}
              {p.items.map((it, i) => (
                <li key={it.id} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-2">
                  <span className="font-semibold text-brand">{i + (tc === 'blitz' ? 2 : 1)}</span>
                  <span>
                    <span className="font-medium text-zinc-100">{SKILL[it.id].name}</span>{' '}
                    <span className="tabular-nums text-zinc-500">+{it.perGame.toFixed(2)} mistakes a game</span>{' '}
                    <span className="block text-zinc-400">{SKILL[it.id].tip}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-zinc-500">
        Phases add up to the whole game; hanging pieces and missed chances overlap with them. Your own games may differ from the
        average: BoostElo measures yours.
      </p>
    </Section>
  )
}

function Guides({ tc, bands }: { tc: TimeClass; bands: { cc: number; target: number }[] }) {
  const other: TimeClass = tc === 'rapid' ? 'blitz' : 'rapid'
  return (
    <Section title={`${tc === 'rapid' ? 'Rapid' : 'Blitz'} guides for every rating`} sub="What players at each rating do, and what players 200 Lichess points higher do better, with both weighted to the same mix of winning chances. Each guide compares the first rating with the second.">
      <div className="flex flex-wrap gap-2">
        {bands.map((b) => (
          <a key={b.cc} href={bandPath(tc, b.cc)} className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-sm tabular-nums text-zinc-300 hover:border-brand hover:text-zinc-100">
            {b.cc} <span className="text-zinc-500">vs</span> {b.target}
          </a>
        ))}
      </div>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <a href={IMPROVE_PATH[other]} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5 hover:border-zinc-700">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">Report</p>
          <p className="mt-2 font-semibold">How to improve at {other} chess</p>
          <p className="mt-1 text-sm text-zinc-400">The same data, for {other}: {other === 'blitz' ? 'where the clock takes over' : 'where the opening and tilt matter more'}.</p>
        </a>
        <a href={BLUNDER_PATH} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5 hover:border-zinc-700">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">Research</p>
          <p className="mt-2 font-semibold">Why do chess players blunder?</p>
          <p className="mt-1 text-sm text-zinc-400">A model of 8 million moves: which situations make a blunder likely.</p>
        </a>
      </div>
    </Section>
  )
}

function Method({ tc, rows, games, records, plans }: { tc: TimeClass; rows: ImproveRow[]; games: number; records: number; plans: Plan[] }) {
  return (
    <section className="mt-14 rounded-2xl border border-zinc-800/70 p-5 text-sm leading-relaxed text-zinc-400">
      <h2 className="font-semibold text-zinc-200">How we measured this</h2>
      <p className="mt-2">
        {n0(records)} player-game records from {tc} games in the Lichess open database (November 2026) that Lichess had analysed
        with Stockfish. A game gives one record for each player whose rating band is included, so up to two: the records come from
        at least {n0(games)} different games. There are {rows.length} rating bands of 100 Lichess points, each with 2,000 or more
        records. A mistake is a move that loses 10
        or more points of winning chances, Lichess's own formula; time trouble is under 10% of the starting clock. Scores against
        expected come from the rating gap with each opponent, in percentage points. The ratings shown are Chess.com equivalents of
        the Lichess bands, from published comparisons of players on both sites, rounded to 50 and give or take about 100. Training
        plans compare each band with the band 200 Lichess points higher, with the stronger band's mistake rate in each band of winning chances (under 10%, 10–25%, 25–40%, 40–60%, 60–75%, 75–90%, over 90%) weighted to the lower band's own mix of them, so neither group is flattered by reaching easier or harder positions more often; on Chess.com's
        scale the stronger group is about {Math.min(...plans.map((p) => p.targetLow))} to{' '}
        {Math.max(...plans.map((p) => p.targetHigh))}, depending on the range.
      </p>
      <p className="mt-2">
        These are associations across many players, not causes: stronger players differ in many ways at once. People ask Lichess to
        analyse their messier games more often, so the mistake rates run a little higher than in all games.
      </p>
      <details className="mt-3">
        <summary className="cursor-pointer text-zinc-300 hover:text-zinc-100">Show the numbers</summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[36rem] text-right text-xs tabular-nums">
            <thead className="text-zinc-500">
              <tr>
                {['Chess.com (approx.)', 'Records', 'Mistakes /100', 'Opening', 'Middlegame', 'Endgame', 'Hanging', 'Time trouble games', 'Converting'].map((h) => (
                  <th key={h} className="px-2 py-1 font-normal">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.cc} className="border-t border-zinc-800/70 text-zinc-300">
                  <td className="px-2 py-1">{r.cc}</td>
                  <td className="px-2 py-1">{n0(r.games)}</td>
                  <td className="px-2 py-1">{n1(r.all)}</td>
                  <td className="px-2 py-1">{n1(r.opening)}</td>
                  <td className="px-2 py-1">{n1(r.middlegame)}</td>
                  <td className="px-2 py-1">{n1(r.endgame)}</td>
                  <td className="px-2 py-1">{n1(r.hanging)}</td>
                  <td className="px-2 py-1">{n0(r.troubleGames)}%</td>
                  <td className="px-2 py-1">{n0(r.converting)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  )
}

/* ------------------------------------------------------------------------------------------------
 * The pages
 * ---------------------------------------------------------------------------------------------- */

function Hero({ tc, rows, games, children }: { tc: TimeClass; rows: ImproveRow[]; games: number; children: ReactNode }) {
  return (
    <>
      <div className="pt-6 sm:pt-8">
        <Eyebrow>Report · at least {n0(games)} {tc} games</Eyebrow>
        <h1 className="mt-3 text-[clamp(2rem,6vw,3.25rem)] font-bold leading-[1.08] tracking-tight text-balance">
          How to improve at <span className="text-brand">{tc}</span> chess
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-zinc-400">
          Not generic advice: what actually changes between players rated about {near(rows, LOW).cc} and {near(rows, HIGH[tc]).cc},
          measured move by move in at least {n0(games)} {tc} games, and what to practise first at your rating.
        </p>
        <p className="mt-3 text-sm text-zinc-500">Based on Lichess games, with approximate Chess.com ratings shown throughout.</p>
      </div>
      <div className="mt-10 grid gap-3 sm:grid-cols-3">{children}</div>
    </>
  )
}

export function RapidPage(p: ImproveProps) {
  const { rows, games } = p
  const lo = near(rows, LOW)
  const hi = near(rows, HIGH.rapid)
  const losses = p.after.find((a) => a.label === 'After 2+ losses in a row')
  const tilt = [...p.after].sort((a, b) => b.mean - a.mean)
  return (
    <>
      <Hero tc="rapid" rows={rows} games={games}>
        <Tile label="Mistakes per 100 moves" value={`${n1(lo.all)} → ${n1(hi.all)}`} note={`From ${lo.cc} to ${hi.cc}: ${n0(100 * (1 - hi.all / lo.all))}% fewer mistakes, move for move.`} />
        <Tile label="Opening mistakes" value={`${n1(lo.opening / hi.opening)}× fewer`} note={`The steepest fall of any phase: ${n1(lo.opening)} to ${n1(hi.opening)} per 100 opening moves.`} accent />
        <Tile label="Games that reach time trouble" value={`${n0(lo.troubleGames)}% → ${n0(hi.troubleGames)}%`} note={`Stronger rapid players use their clock. At ${lo.cc}, ${n0(100 - lo.troubleGames)}% of games never get near the flag.`} />
      </Hero>

      <Phases tc="rapid" rows={rows} />

      <Section
        title="Use your clock: rapid is not blitz"
        sub={`Only ${n0(lo.troubleGames)}% of games at ${lo.cc} get anywhere near the flag; at ${hi.cc}, ${n0(hi.troubleGames)}%. Stronger players also move faster in the opening and save the time for the middlegame.`}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Figure title="Games that reach under 10% of the clock" caption="Share of rapid games, by Chess.com rating. It rises with rating, in step with stronger players spending more of their time.">
            <LineChart rows={rows} series={[{ name: 'Time trouble games', colour: BRAND, value: (r) => r.troubleGames }]} unit="% of games" format={n0} label="Share of rapid games reaching time trouble by rating" compact />
          </Figure>
          <Figure title="Share of thinking time spent in the opening" caption={`Out of each player's total time, by Chess.com rating: ${n0(lo.timeShare[0])}% at ${lo.cc}, ${n0(hi.timeShare[0])}% at ${hi.cc}.`}>
            <LineChart rows={rows} series={[{ name: 'Opening time', colour: PHASE.opening, value: (r) => r.timeShare[0] }]} unit="% of time" format={n0} label="Share of time spent in the opening by rating" compact fromZero={false} />
          </Figure>
        </div>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-zinc-400">
          The habit to copy: in a 10- or 15-minute game, take a few seconds on every move to ask what your opponent's last move
          threatens, and spend real time on the moves that change the position: captures, pawn breaks, trades. Time trouble does
          cost games: at around {hi.cc}, games where a player reached it scored about {n0(-hi.troubleCost)} percentage points worse,
          relative to the ratings, than games where they didn't, though hard positions use up the clock too. But in rapid the more
          common problem is the reverse: moving too fast.
        </p>
      </Section>

      <CheapPoints tc="rapid" rows={rows} />

      {losses && (
        <Section
          title="Rapid players scored worse after two straight losses"
          sub={`After two losses in a row, rapid players scored ${n1(Math.abs(losses.mean))} percentage points below what their ratings predict.${p.otherLosses ? ` In blitz the same dip is ${n1(Math.abs(p.otherLosses.mean))}.` : ''}`}
        >
          <Figure caption={`Score against the score expected from the rating gap, in percentage points, after the previous game's result. Every rapid rating band together; the thin line is a 95% interval; both report pages use the same ±3-point scale. ${n0(tilt.reduce((a, t) => a + t.n, 0))} results, one per player in each game.`}>
            <Diverging rows={tilt} max={Math.max(3, ...tilt.map((t) => Math.abs(t.mean) + 2 * t.se))} />
          </Figure>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-zinc-400">
            This is an association, not proof of tilt: players on a bad run may be out of form, tired or facing tougher opponents
            than their rating suggests, and these are averages across many players. Still, a break after two losses in a row costs
            little and is worth trying. BoostElo's Behaviour page tests it in
            your own games.
          </p>
        </Section>
      )}

      <Converting tc="rapid" rows={rows} />
      <Plans tc="rapid" plans={p.plans} />
      <Cta mode="rapid" view="skills" title="Which of these is costing you points?" sub="Enter your Chess.com or Lichess username: BoostElo analyses your own rapid games in your browser and compares every skill with players at your rating and 200 Lichess points higher, at the same winning chances." />
      <Guides tc="rapid" bands={p.bands} />
      <Method tc="rapid" rows={rows} games={games} records={p.records} plans={p.plans} />
    </>
  )
}

export function BlitzPage(p: ImproveProps) {
  const { rows, games } = p
  const lo = near(rows, LOW)
  const hi = near(rows, HIGH.blitz)
  const mid = near(rows, 1200)
  const session = p.session
  const firstLowest = session.length > 1 && session[0].mean === Math.min(...session.map((s) => s.mean))
  return (
    <>
      <Hero tc="blitz" rows={rows} games={games}>
        <Tile label="Games that reach time trouble" value={`${n0(mid.troubleGames)}%`} note={`About one in five at ${mid.cc}, rising to ${n0(hi.troubleGames)}% at ${hi.cc}.`} />
        <Tile label="What time trouble goes with" value={`−${n0(-mid.troubleCost)} pts`} note={`At around ${mid.cc}: percentage points worse, relative to the ratings, than games without time trouble.`} />
        <Tile label="Mistakes per 100 moves" value={`${n1(lo.all)} → ${n1(hi.all)}`} note={`From ${lo.cc} to ${hi.cc}: ${n0(100 * (1 - hi.all / lo.all))}% fewer mistakes, move for move.`} accent />
      </Hero>

      <Section
        title="In blitz, the clock is a piece"
        sub={`At every rating, about one blitz game in five or more ends up under 10% of the clock. At around ${mid.cc}, games where a player reached time trouble scored about ${n0(-mid.troubleCost)} percentage points worse, relative to the ratings, than games where they didn't.`}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Figure title="Games that reach under 10% of the clock" caption="Share of blitz games, by Chess.com rating. It rises with rating: strong players reach the last seconds more often, not less.">
            <LineChart rows={rows} series={[{ name: 'Time trouble games', colour: BRAND, value: (r) => r.troubleGames }]} unit="% of games" format={n0} label="Share of blitz games reaching time trouble by rating" compact />
          </Figure>
          <Figure title="How much worse those games score" caption="Score against the ratings in games where the player reached time trouble, minus the same band's games without it, in percentage points. Hard positions use up the clock too, so this is an association.">
            <LineChart rows={rows} series={[{ name: 'Cost', colour: '#e5484d', value: (r) => -r.troubleCost }]} unit="percentage points worse than games without time trouble" format={n1} label="Points lost in time-trouble games by rating" compact fromZero={false} />
          </Figure>
        </div>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-zinc-400">
          Strong blitz players spend their clock differently: {n0(hi.timeShare[0])}% of their time goes
          into the opening, against {n0(lo.timeShare[0])}% at {lo.cc}, which leaves more for the middlegame. Know your first ten moves
          well enough to play them fast. Some of the cost is the other way round, since hard positions eat the clock, so treat
          this as an association, not a cause.
        </p>
      </Section>

      <Phases tc="blitz" rows={rows} />
      <CheapPoints tc="blitz" rows={rows} />
      <Converting tc="blitz" rows={rows} />

      <Section
        title="Long blitz sessions aren't the problem"
        sub="The usual advice is to stop after a few games. On average, blitz players score slightly better, not worse, the longer a session goes, partly because players who are doing well keep playing."
      >
        <Figure caption={`Score against the score expected from the rating gap, in percentage points, by game number within a session (the next game starting within 30 minutes). Every blitz rating band together; the thin line is a 95% interval; both report pages use the same ±3-point scale. ${n0(session.reduce((a, s) => a + s.n, 0))} results, one per player in each game.`}>
          <Diverging rows={session} max={Math.max(3, ...session.map((t) => Math.abs(t.mean) + 2 * t.se))} />
        </Figure>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-zinc-400">
          {firstLowest ? 'The first game of a session scores lowest: a few puzzles before it may help. ' : ''}Averages hide individual
          players, though, and some do get worse as a session goes on. BoostElo's Behaviour page checks your own sessions.
        </p>
      </Section>

      <Plans tc="blitz" plans={p.plans} />
      <Cta mode="blitz" view="behaviour" title="Does the clock cost you games?" sub="Enter your Chess.com or Lichess username: BoostElo analyses your own blitz games in your browser, from time trouble and sessions to every skill, against players at your rating." />
      <Guides tc="blitz" bands={p.bands} />
      <Method tc="blitz" rows={rows} games={games} records={p.records} plans={p.plans} />
    </>
  )
}
