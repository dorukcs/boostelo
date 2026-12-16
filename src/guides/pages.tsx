/*
 * The rating guides, rendered to static HTML at build time (scripts/build-guides.tsx) so search
 * engines read them without running the app. Tailwind sees these classes, since they live in src/.
 */
import type { ReactNode } from 'react'
import { SKILL } from '../lib/skills'
import type { TimeClass } from '../types/game'
import type { BandGuide, SkillGap } from './data'
import { bandPath, IMPROVE_PATH, n0, n1, pct, TC } from './text'

const LEVEL = '#a1a1aa'
const TARGET = '#00d58c'
const RAPID = '#338ced'
const BLITZ = '#e76624'

export const BLUNDER_PATH = '/guides/why-chess-players-blunder'

/* ------------------------------------------------------------------------------------------------
 * Shell
 * ---------------------------------------------------------------------------------------------- */

/** `back` is where the back link goes when the visitor didn't come from another BoostElo page. */
export function Shell({ children, back }: { children: ReactNode; back: string }) {
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="border-b border-zinc-900">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-5 py-4">
          <a href="/" className="flex items-center gap-2 font-semibold">
            <img src="/logo.svg" alt="" width={28} height={28} />
            <span>
              Boost<span className="text-brand">Elo</span>
            </span>
          </a>
          <nav className="flex items-center gap-4 text-sm">
            <a href="/guides/" className="text-zinc-400 hover:text-zinc-100">
              Guides
            </a>
            <a href="/" className="rounded-lg bg-brand px-3 py-1.5 font-semibold text-zinc-950 hover:bg-brand-hover">
              Analyse my games
            </a>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-5 pb-20">
        <a href={back} data-back className="mt-6 inline-flex items-center gap-1 text-sm text-zinc-400 hover:text-zinc-100">
          ← Back
        </a>
        {children}
      </main>
      <footer className="border-t border-zinc-900">
        <div className="mx-auto max-w-4xl px-5 py-8 text-xs leading-relaxed text-zinc-500">
          Data from the{' '}
          <a href="https://database.lichess.org" className="underline hover:text-zinc-300">
            Lichess open database
          </a>{' '}
          (CC0), games Lichess analysed with Stockfish. BoostElo is free software under the GPL-3.0 ·{' '}
          <a href="https://github.com/dorukcs/boostelo" className="underline hover:text-zinc-300">
            Source code
          </a>{' '}
          ·{' '}
          <a href="/privacy" className="underline hover:text-zinc-300">
            Privacy
          </a>
        </div>
      </footer>
    </div>
  )
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">{children}</p>
}

export function Section({ title, sub, children }: { title: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-14">
      <h2 className="text-2xl font-bold tracking-tight text-balance">{title}</h2>
      {sub && <p className="mt-2 max-w-2xl text-zinc-400">{sub}</p>}
      <div className="mt-6">{children}</div>
    </section>
  )
}

/** The call to action: a username box that opens the player's dashboard. */
/** `view` opens that dashboard page (skills, behaviour) instead of the overview. */
/** A username box. `mode` is the game type it opens (none: the dashboard picks the one played most); with
 *  `chooseMode` the visitor picks rapid or blitz, starting from `mode`. `top` sits it just under a page's intro. */
export function Cta({ mode, title, sub, view, chooseMode, button = 'See how you compare →', top }: {
  mode?: TimeClass
  title: string
  sub: string
  view?: string
  chooseMode?: boolean
  button?: string
  top?: boolean
}) {
  return (
    <section className={`${top ? 'mt-8' : 'mt-16'} overflow-hidden rounded-2xl border border-brand/30 bg-zinc-900 p-6 sm:p-8`}>
      <h2 className="text-2xl font-bold tracking-tight text-balance">{title}</h2>
      <p className="mt-2 max-w-xl text-zinc-400">{sub}</p>
      <form data-cta data-mode={mode} data-view={view} className="mt-6 space-y-3">
        <div className="flex flex-wrap gap-2">
        <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-1 text-sm">
          {[
            ['chesscom', 'Chess.com'],
            ['lichess', 'Lichess'],
          ].map(([id, label], i) => (
            <label
              key={id}
              className="cursor-pointer rounded-md px-3 py-1.5 text-zinc-400 has-checked:bg-brand has-checked:font-semibold has-checked:text-zinc-950"
            >
              <input type="radio" name="platform" value={id} defaultChecked={i === 0} className="sr-only" />
              {label}
            </label>
          ))}
        </div>
        {chooseMode && (
        <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-1 text-sm">
          {[
            ['rapid', 'Rapid'],
            ['blitz', 'Blitz'],
          ].map(([id, label]) => (
            <label
              key={id}
              className="cursor-pointer rounded-md px-3 py-1.5 text-zinc-400 has-checked:bg-brand has-checked:font-semibold has-checked:text-zinc-950"
            >
              <input type="radio" name="tc" value={id} defaultChecked={id === mode} className="sr-only" />
              {label}
            </label>
          ))}
        </div>
        )}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            name="username"
            placeholder="Your username"
            aria-label="Username"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-4 py-3 outline-none focus:border-brand"
          />
          <button type="submit" className="rounded-lg bg-brand px-5 py-3 font-semibold text-zinc-950 hover:bg-brand-hover">
            {button}
          </button>
        </div>
        <p className="text-xs text-zinc-500">Free · No sign-up · Your games are analysed in your browser</p>
      </form>
    </section>
  )
}

/** The script behind `Cta`: the only JavaScript on the guide pages. */
// The back link returns to the page the visitor came from on this site, else to its fallback.
export const BACK_SCRIPT = `var r=document.referrer;if(r&&r.indexOf(location.origin+'/')===0&&r!==location.href&&history.length>1)document.querySelectorAll('a[data-back]').forEach(function(a){a.addEventListener('click',function(e){e.preventDefault();history.back()})})`

export const CTA_SCRIPT = `document.querySelectorAll('form[data-cta]').forEach(function(f){f.addEventListener('submit',function(e){e.preventDefault();var u=f.username.value.trim(),m=f.elements.tc?f.elements.tc.value:f.dataset.mode;if(!u){f.username.focus();return}location.href='/'+f.platform.value+'/'+encodeURIComponent(u)+(f.dataset.view?'/'+f.dataset.view:'')+(m?'?mode='+m:'')})})`

/* ------------------------------------------------------------------------------------------------
 * Charts
 * ---------------------------------------------------------------------------------------------- */

function Legend({ level, target }: { level: string; target: string }) {
  return (
    <div className="flex flex-wrap gap-4 text-xs text-zinc-400">
      <span className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-full" style={{ background: LEVEL }} />
        {level}
      </span>
      <span className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-full" style={{ background: TARGET }} />
        {target}
      </span>
    </div>
  )
}

const GAP_NAME: Record<string, string> = {
  opening: 'Opening',
  middlegame: 'Middlegame',
  endgame: 'Endgame',
  hanging: 'Leaving pieces hanging',
  missed: 'Missing winning chances',
  timeTrouble: 'Time trouble',
  rushed: 'Rushed moves',
}
const GAP_UNIT: Record<string, string> = { missed: 'per 100 chances' }

export function TcLegend() {
  return (
    <div className="mb-3 flex gap-4 text-xs text-zinc-400">
      <span className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-full" style={{ background: RAPID }} />
        Rapid
      </span>
      <span className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-full" style={{ background: BLITZ }} />
        Blitz
      </span>
    </div>
  )
}

/** Paired bars: the band's rate and the stronger band's in the same positions, with the gap a game. */
function GapRows({ rows, g }: { rows: SkillGap[]; g: BandGuide }) {
  // Missed chances are counted per chance, not per move, so they get their own scale.
  const scale = (r: SkillGap) =>
    Math.max(...rows.filter((x) => (x.id === 'missed') === (r.id === 'missed')).map((x) => Math.max(x.level, x.target)))
  return (
    <div className="divide-y divide-zinc-800/70 rounded-2xl border border-zinc-800 bg-zinc-900">
      {rows.map((r) => (
        <div key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-4 sm:grid-cols-[11rem_minmax(0,1fr)_6.5rem]">
          <div className="font-medium">
            {GAP_NAME[r.id]}
            <span className="block text-xs font-normal text-zinc-500">{GAP_UNIT[r.id] ?? 'per 100 moves'}</span>
          </div>
          <div className="order-3 col-span-2 space-y-1.5 sm:order-none sm:col-span-1">
            {[
              [r.level, LEVEL],
              [r.target, TARGET],
            ].map(([v, c], i) => (
              <div key={i} className="flex items-center gap-2">
                <div className="h-2.5 rounded-full" style={{ width: `${((v as number) / scale(r)) * 85}%`, background: c as string }} />
                <span className="text-xs tabular-nums text-zinc-300">{n1(v as number)}</span>
              </div>
            ))}
          </div>
          <div className="text-right">
            <span className="text-lg font-semibold tabular-nums text-zinc-100">
              {r.perGame >= 0.005 ? `+${r.perGame.toFixed(2)}` : '≈ 0'}
            </span>
            <span className="block text-xs text-zinc-500">{g.cc}s a game</span>
          </div>
        </div>
      ))}
    </div>
  )
}

/** Blunders per 100 moves across ratings, with the band and its target marked. */
function BlunderCurve({ lines, marks = [] }: {
  lines: { name: string; colour: string; points: { rating: number; rate: number }[] }[]
  marks?: { rating: number; colour: string; label: string }[]
}) {
  const W = 640
  const H = 260
  const pad = { l: 40, r: 16, t: 16, b: 34 }
  const all = lines.flatMap((l) => l.points)
  const x0 = Math.min(...all.map((p) => p.rating))
  const x1 = Math.max(...all.map((p) => p.rating))
  const y1 = Math.ceil(Math.max(...all.map((p) => p.rate)) / 2) * 2
  const x = (r: number) => pad.l + ((r - x0) / (x1 - x0)) * (W - pad.l - pad.r)
  const y = (v: number) => pad.t + (1 - v / y1) * (H - pad.t - pad.b)
  const ticks = Array.from({ length: y1 / 2 + 1 }, (_, i) => i * 2)
  const xt = Array.from({ length: Math.floor((x1 - x0) / 400) + 1 }, (_, i) => Math.ceil(x0 / 400) * 400 + i * 400).filter((r) => r <= x1)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Blunders per 100 moves by rating">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#27272a" />
          <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#85858e">
            {t}
          </text>
        </g>
      ))}
      {xt.map((r) => (
        <text key={r} x={x(r)} y={H - 10} textAnchor="middle" fontSize="11" fill="#85858e">
          {r}
        </text>
      ))}
      {lines.map((l) => (
        <polyline
          key={l.name}
          points={l.points.map((p) => `${x(p.rating)},${y(p.rate)}`).join(' ')}
          fill="none"
          stroke={l.colour}
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ))}
      {marks.map((m) => {
        const p = lines[0].points.find((q) => q.rating === m.rating)
        if (!p) return null
        return (
          <g key={m.label}>
            <circle cx={x(p.rating)} cy={y(p.rate)} r="6" fill={m.colour} stroke="#18181b" strokeWidth="2" />
            <text x={x(p.rating)} y={y(p.rate) - 12} textAnchor="middle" fontSize="12" fontWeight="600" fill="#e4e4e7">
              {m.label}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

function Stat({ label, level, target, g, format }: { label: string; level: number; target: number; g: BandGuide; format: (x: number) => string }) {
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
      <p className="text-sm text-zinc-400">{label}</p>
      <div className="mt-3 flex items-end gap-5">
        <div>
          <p className="text-3xl font-bold tabular-nums" style={{ color: '#e4e4e7' }}>
            {format(level)}
          </p>
          <p className="text-xs text-zinc-500">{g.cc}s</p>
        </div>
        <div>
          <p className="text-3xl font-bold tabular-nums text-brand">{format(target)}</p>
          <p className="text-xs text-zinc-500">{g.ccTarget}s</p>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------------------------------------
 * A rating band
 * ---------------------------------------------------------------------------------------------- */

export function BandPage({ g, bands, other, curve }: {
  g: BandGuide
  /** Chess.com ratings of this game type's pages, and of the other game type's. */
  bands: number[]
  other: number[]
  curve: { rating: number; rate: number }[]
}) {
  const perGame = (r: number) => (r * g.movesPerGame) / 100
  const fewer = 1 - g.all.target / g.all.level
  const rows = [...g.phases, ...g.kinds].sort((a, b) => b.perGame - a.perGame)
  const top = rows.filter((r) => r.perGame > 0).slice(0, 2)
  const otherTc: TimeClass = g.timeClass === 'rapid' ? 'blitz' : 'rapid'
  // The other game type's page nearest the same Chess.com rating.
  const near = other.length ? other.reduce((a, b) => (Math.abs(b - g.cc) < Math.abs(a - g.cc) ? b : a)) : null
  const tilt = g.tilt.filter((t) => Math.abs(t.mean) >= 2 * t.se && Math.abs(t.mean) >= 0.5 && !t.label.startsWith('Against'))
  return (
    <>
      <div className="pt-6 sm:pt-8">
        <Eyebrow>
          {TC[g.timeClass]} · Chess.com ratings · Lichess {g.rating}–{g.rating + 99}
        </Eyebrow>
        <h1 className="mt-3 text-[clamp(2rem,6vw,3.25rem)] font-bold leading-[1.08] tracking-tight text-balance">
          {TC[g.timeClass]} chess at {g.cc}: what <span className="text-brand">{g.ccTarget}s</span> do better
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-zinc-400">
          <span className="font-semibold text-zinc-100">Is {g.cc} good?</span> That depends on who you compare it with. What the
          games can show is the gap to the next level: players rated about {g.ccTarget} make{' '}
          <span className="text-zinc-100">{pct(fewer)} fewer mistakes</span>, about {g.all.perGame.toFixed(1)} fewer a game.
        </p>
        <p className="mt-3 max-w-2xl text-zinc-400">
          From {n0(g.games)} {g.timeClass} games by players rated about {g.cc} on Chess.com and {n0(g.targetGames)} by players
          rated about {g.ccTarget}, compared in the same kinds of positions.
        </p>
      </div>

      <div className="mt-10 grid gap-3 sm:grid-cols-3">
        <Stat label="Mistakes a game" level={perGame(g.all.level)} target={perGame(g.all.target)} g={g} format={n1} />
        {g.blunders && <Stat label="Blunders per 100 moves" level={g.blunders.level} target={g.blunders.target} g={g} format={n1} />}
        {g.converting && (
          <Stat label="Points won from winning positions" level={g.converting.level} target={g.converting.target} g={g} format={pct} />
        )}
      </div>

      <Section
        title={`Where the ${g.ccTarget - g.cc} points are`}
        sub={`Mistakes by phase and by kind, with the ${g.ccTarget}s measured in the ${g.cc}s' own positions. The right-hand number is how many more mistakes a game the ${g.cc}s make.`}
      >
        <div className="mb-4">
          <Legend level={`Players rated ${g.cc}`} target={`Players rated ${g.ccTarget}`} />
        </div>
        <GapRows rows={rows} g={g} />
        <p className="mt-3 text-xs text-zinc-500">
          Phases add up to the whole game; kinds of mistake overlap with them. Missed chances count the moves where a winning
          shot was there to find.
        </p>
      </Section>

      {top.length > 0 && (
        <Section title="What to practise first" sub={`The two biggest gaps between ${g.cc} and ${g.ccTarget}, in mistakes a game.`}>
          <div className="grid gap-3 sm:grid-cols-2">
            {top.map((r, i) => (
              <div key={r.id} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
                <div className="flex items-center gap-3">
                  <span className="flex size-8 items-center justify-center rounded-full bg-brand/15 text-sm font-bold text-brand">{i + 1}</span>
                  <h3 className="font-semibold">{GAP_NAME[r.id]}</h3>
                </div>
                <p className="mt-3 text-sm text-zinc-400">
                  {r.perGame.toFixed(2)} more mistakes a game than {g.ccTarget}s ({n1(r.level)} against {n1(r.target)}{' '}
                  {GAP_UNIT[r.id] ?? 'per 100 moves'}).
                </p>
                <p className="mt-3 text-sm text-zinc-300">{SKILL[r.id as keyof typeof SKILL].tip}</p>
              </div>
            ))}
          </div>
        </Section>
      )}

      {curve.length > 3 && (
        <Section
          title="Blunders fall steadily with rating"
          sub={`A blunder is a move that throws away 15 or more points of winning chances. ${TC[g.timeClass]} players, per 100 moves.`}
        >
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 sm:p-6">
            <BlunderCurve
              lines={[{ name: g.timeClass, colour: '#52525b', points: curve }]}
              marks={[
                { rating: g.cc, colour: LEVEL, label: String(g.cc) },
                { rating: g.ccTarget, colour: TARGET, label: String(g.ccTarget) },
              ]}
            />
          </div>
          <p className="mt-3 text-sm text-zinc-400">
            Why do players blunder at all? <a href={BLUNDER_PATH} className="text-brand hover:text-brand-hover">We modelled 8 million moves to find out →</a>
          </p>
          <p className="mt-1 text-sm text-zinc-400">
            The whole picture for {g.timeClass}, from beginner to expert:{' '}
            <a href={IMPROVE_PATH[g.timeClass]} className="text-brand hover:text-brand-hover">
              how to improve at {g.timeClass} chess →
            </a>
          </p>
        </Section>
      )}

      {tilt.length > 0 && (
        <Section
          title="Results and mood"
          sub={`How players rated ${g.cc} scored against what the ratings predicted, in percentage points. These are associations, not causes.`}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            {tilt.map((t) => (
              <div key={t.label} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
                <p className="text-sm text-zinc-400">{t.label}</p>
                <p className="mt-2 text-3xl font-bold tabular-nums" style={{ color: t.mean < 0 ? '#e5484d' : '#00b878' }}>
                  {t.mean > 0 ? '+' : '−'}
                  {n1(Math.abs(t.mean))}
                </p>
                <p className="text-xs text-zinc-500">points against expected · {n0(t.n)} games</p>
              </div>
            ))}
          </div>
        </Section>
      )}

      <Cta
        mode={g.timeClass}
        title={`Are you making the mistakes of a ${g.cc} or a ${g.ccTarget}?`}
        sub="BoostElo reads your own Chess.com or Lichess games, runs Stockfish in your browser and shows where you stand against players at your rating and 200 higher."
      />

      <Section title={`${TC[g.timeClass]} guides by rating`}>
        <div className="flex flex-wrap gap-2">
          {bands.map((r) => (
            <a
              key={r}
              href={bandPath(g.timeClass, r)}
              className={`rounded-lg border px-3 py-1.5 text-sm tabular-nums ${r === g.cc ? 'border-brand bg-brand/10 text-brand' : 'border-zinc-800 text-zinc-300 hover:border-zinc-600'}`}
            >
              {r}
            </a>
          ))}
        </div>
        {near !== null && (
          <p className="mt-4 text-sm text-zinc-400">
            Play {otherTc} instead?{' '}
            <a href={bandPath(otherTc, near)} className="text-brand hover:text-brand-hover">
              {TC[otherTc]} at {near} →
            </a>
          </p>
        )}
      </Section>

      <Method />
    </>
  )
}

function Method() {
  return (
    <section className="mt-14 rounded-2xl border border-zinc-800/70 p-5 text-sm leading-relaxed text-zinc-400">
      <h2 className="font-semibold text-zinc-200">How these numbers were made</h2>
      <p className="mt-2">
        Games from the Lichess open database (November 2026) that Lichess had analysed with Stockfish. A mistake is a move that
        loses 10 or more points of winning chances, Lichess's own formula. To compare like with like, the stronger players'
        mistake rates are measured in each band of winning chances and weighted the way the lower band's own moves fall, so
        neither side gets easier positions. The games are grouped by Lichess rating in 100-point bands; the ratings shown are
        the Chess.com equivalents, from published comparisons of players on both sites, rounded to 50 and rough, give or
        take about 100. Players 200 points apart on Lichess are a little more apart on Chess.com, so the gaps vary. People ask Lichess to analyse their messier games more
        often, so the rates run a little higher than in all games.
      </p>
    </section>
  )
}

/* ------------------------------------------------------------------------------------------------
 * The index
 * ---------------------------------------------------------------------------------------------- */

export function IndexPage({ rapid, blitz, curves }: {
  rapid: BandGuide[]
  blitz: BandGuide[]
  curves: Record<TimeClass, { rating: number; rate: number }[]>
}) {
  // Each game counts once in each player's band, so the games are at least half the sides.
  const sides = [...rapid, ...blitz].reduce((a, g) => a + g.games, 0)
  const games = Math.floor(sides / 2 / 10_000) * 10_000
  return (
    <>
      <div className="pt-6 sm:pt-8">
        <Eyebrow>Chess by the numbers</Eyebrow>
        <h1 className="mt-3 text-[clamp(2rem,6vw,3.25rem)] font-bold leading-[1.08] tracking-tight text-balance">
          What separates each rating from the <span className="text-brand">next level</span>
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-zinc-400">
          At least {n0(games)} analysed chess games, split into 100-point Lichess rating bands, shown with approximate Chess.com ratings. Pick your rating to see how many mistakes players
          there make, where players at the next level do better, and what to practise first.
        </p>
      </div>

      <a
        href={BLUNDER_PATH}
        className="group mt-10 grid gap-6 rounded-2xl border border-zinc-800 bg-zinc-900 p-6 transition-colors hover:border-zinc-600 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center"
      >
        <div>
          <Eyebrow>Research</Eyebrow>
          <h2 className="mt-2 text-2xl font-bold tracking-tight">Why do chess players blunder?</h2>
          <p className="mt-2 text-zinc-400">We trained a model on 8 million moves to see which situations make a blunder likely.</p>
          <p className="mt-4 text-sm font-semibold text-brand group-hover:text-brand-hover">Read it →</p>
        </div>
        <div>
        <TcLegend />
        <BlunderCurve
          lines={[
            { name: 'rapid', colour: RAPID, points: curves.rapid },
            { name: 'blitz', colour: BLITZ, points: curves.blitz },
          ]}
        />
        <p className="text-center text-xs text-zinc-500">Blunders per 100 moves, by Chess.com rating</p>
        </div>
      </a>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {(['rapid', 'blitz'] as const).map((tc) => (
          <a key={tc} href={IMPROVE_PATH[tc]} className="group rounded-2xl border border-zinc-800 bg-zinc-900 p-5 transition-colors hover:border-zinc-600">
            <Eyebrow>Report</Eyebrow>
            <p className="mt-2 text-lg font-semibold">How to improve at {tc} chess</p>
            <p className="mt-1 text-sm text-zinc-400">
              {tc === 'rapid' ? 'What changes from rating to rating, and a training plan for yours.' : 'Why the clock decides so many blitz games, and a training plan for your rating.'}
            </p>
            <p className="mt-3 text-sm font-semibold text-brand group-hover:text-brand-hover">Read it →</p>
          </a>
        ))}
      </div>

      {(
        [
          ['rapid', rapid],
          ['blitz', blitz],
        ] as const
      ).map(([tc, list]) => (
        <Section key={tc} title={`${TC[tc]}`} sub="Chess.com ratings, with mistakes a game and how many fewer the next level makes. They're converted from the Lichess games the data comes from, so they're rough, give or take about 100.">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {list.map((g) => (
              <a
                key={g.cc}
                href={bandPath(tc, g.cc)}
                className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 transition-colors hover:border-brand/60"
              >
                <p className="text-xs text-zinc-500">Chess.com</p>
                <p className="text-2xl font-bold tabular-nums">{g.cc}</p>
                <p className="text-xs text-zinc-400">Lichess {g.rating}</p>
                <p className="mt-3 text-sm text-zinc-300">
                  {n1((g.all.level * g.movesPerGame) / 100)} mistakes a game
                </p>
                <p className="text-sm text-brand">
                  −{g.all.perGame.toFixed(1)} at {g.ccTarget}
                </p>
              </a>
            ))}
          </div>
        </Section>
      ))}

      <Cta
        mode="rapid"
        chooseMode
        title="Where do you stand?"
        sub="Enter your Chess.com or Lichess username and pick rapid or blitz: BoostElo compares your own games with players at your rating and 200 Lichess points higher."
      />
      <Method />
    </>
  )
}

/* ------------------------------------------------------------------------------------------------
 * Why players blunder
 * ---------------------------------------------------------------------------------------------- */

export interface BlunderResearch {
  data: { moves: number; sides: number; players: number; blunderRate: number; testMoves: number; testPlayers: number }
  test: { model: { auc: number }; baseline: { auc: number } }
  groups: Record<string, { moves: number; observed: number }>
  players: { withAtLeast300Moves: number; correlationActualExpected: number }
  shapImportance: Record<string, number>
}

const FACTOR: Record<string, string> = {
  winBefore: 'Your winning chances before the move',
  ply: 'Move number',
  opponentLoss: "How much the opponent's last move threw away",
  rating: 'Your rating',
  spent: 'Time spent on the move',
  oppMaterial: 'Material the opponent has left',
  ownMaterial: 'Material you have left',
  increment: 'Increment per move',
  legalMoves: 'Number of legal moves',
  clock: 'Seconds left on your clock',
  clockShare: 'Share of your starting time left',
  phase: 'Opening, middlegame or endgame',
  initial: 'Starting time of the game',
  ownEnPrise: 'One of your pieces can be taken',
  oppEnPrise: 'One of their pieces can be taken',
  ratingGap: 'Rating gap to the opponent',
  blitz: 'Rapid or blitz',
  previousResult: "Last game's result",
  lossStreak: 'Losses in a row',
  sessionGame: 'Game number in the session',
  inCheck: 'In check',
}

// Which way a factor pushes, only where the notes below the chart say so.
const FACTOR_HINT: Record<string, string> = {
  winBefore: 'Riskiest when the game is unclear (20–45% or 65–85%), not when clearly won or lost',
  opponentLoss: 'Risk jumps right after the opponent makes a mistake',
  spent: 'Long thinks go with blunders',
}

export const BLUNDER_TITLE = 'Why do chess players blunder? What 8 million moves show'
export const BLUNDER_DESCRIPTION =
  'A model trained on 8 million chess moves shows which situations make a blunder likely, from what is known when each move is played. Position, move number and a sudden tactical turn matter most; tilt barely shows.'

export function BlunderPage({ r, curves }: { r: BlunderResearch; curves: Record<TimeClass, { rating: number; rate: number }[]> }) {
  const imp = Object.entries(r.shapImportance).sort((a, b) => b[1] - a[1])
  const top = imp[0][1]
  const phases = (['opening', 'middlegame', 'endgame'] as const).map((p) => ({ p, ...r.groups[p] }))
  const maxPhase = Math.max(...phases.map((p) => p.observed))
  return (
    <>
      <div className="pt-6 sm:pt-8">
        <Eyebrow>Research · {n0(r.data.moves)} moves</Eyebrow>
        <h1 className="mt-3 text-[clamp(2rem,6vw,3.25rem)] font-bold leading-[1.08] tracking-tight text-balance">
          Why do chess players <span className="text-brand">blunder</span>?
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-zinc-400">
          We trained a machine-learning model on {n0(r.data.moves)} moves by {n0(r.data.players)} players, using only what
          is known when each move is played: the position, the clock, how long the player took on the move, the players and their
          session. It tells blunders from safe moves far
          better than rating and position alone, and it shows which situations raise the risk.
        </p>
      </div>

      <div className="mt-10 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
          <p className="text-sm text-zinc-400">How often players blunder</p>
          <p className="mt-2 text-3xl font-bold tabular-nums">{n1(r.data.blunderRate * 100)}%</p>
          <p className="mt-1 text-xs text-zinc-500">of all moves are blunders: about one in {Math.round(1 / r.data.blunderRate)}</p>
        </div>
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
          <p className="text-sm text-zinc-400">How well the model spots them</p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-brand">{pct(r.test.model.auc)}</p>
          <p className="mt-1 text-xs text-zinc-500">
            Given one blunder and one safe move by players it never saw, it picks the blunder {pct(r.test.model.auc)} of the time.
            Guessing gets 50%.
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
          <p className="text-sm text-zinc-400">Knowing only rating and position</p>
          <p className="mt-2 text-3xl font-bold tabular-nums">{pct(r.test.baseline.auc)}</p>
          <p className="mt-1 text-xs text-zinc-500">
            The same test without the clock, the move number or the session. Adding them lifts it to {pct(r.test.model.auc)}.
          </p>
        </div>
      </div>

      <Section title="Fewer blunders at every rating step" sub="Blunders per 100 moves, by Chess.com rating. A blunder throws away 15 or more points of winning chances.">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 sm:p-6">
          <TcLegend />
          <BlunderCurve
            lines={[
              { name: 'rapid', colour: RAPID, points: curves.rapid },
              { name: 'blitz', colour: BLITZ, points: curves.blitz },
            ]}
          />
        </div>
      </Section>

      <Section title="The middlegame is where games are thrown away" sub={`Share of moves that are blunders, by phase, in the held-out test set: ${n0(r.data.testMoves)} moves by ${n0(r.data.testPlayers)} players the model never saw in training, so the counts add up to less than the ${n0(r.data.moves)} in all.`}>
        <div className="grid gap-3 sm:grid-cols-3">
          {phases.map(({ p, observed, moves }) => (
            <div key={p} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
              <p className="text-sm capitalize text-zinc-400">{p}</p>
              <p className="mt-2 text-3xl font-bold tabular-nums">{n1(observed * 100)}%</p>
              <div className="mt-3 h-2 rounded-full bg-zinc-800">
                <div className="h-2 rounded-full bg-brand" style={{ width: `${(observed / maxPhase) * 100}%` }} />
              </div>
              <p className="mt-2 text-xs text-zinc-500">{n0(moves)} moves</p>
            </div>
          ))}
        </div>
      </Section>

      <Section
        title="What makes a blunder likely"
        sub="A longer bar means the factor changes the predicted chance of a blunder more. It shows how much a factor matters, not which way it pushes; where the direction is clear, it's written underneath."
      >
        <div className="space-y-2.5 rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
          {imp.slice(0, 12).map(([k, v]) => (
            <div key={k} className="grid gap-1 text-sm sm:grid-cols-[17rem_minmax(0,1fr)] sm:items-center sm:gap-3">
              <span className="text-zinc-300">
                {FACTOR[k] ?? k}
                {FACTOR_HINT[k] && <span className="block text-xs text-zinc-500">{FACTOR_HINT[k]}</span>}
              </span>
              <div className="h-2.5 rounded-full bg-brand" style={{ width: `${Math.max(2, (v / top) * 100)}%`, opacity: 0.35 + 0.65 * (v / top) }} />
            </div>
          ))}
        </div>
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          {[
            ['Unclear positions are the dangerous ones', 'Risk peaks with 20–45% and 65–85% winning chances: slightly worse or clearly better, where one move can still swing the game. In lost positions there is little left to throw away.'],
            ['A sudden tactical turn', "When the opponent's last move was itself a mistake, the position has just turned sharp, and the chance of a blunder in reply jumps. Look for the punishment before anything else."],
            ['Long thinks go with blunders', 'Moves played after a long think are blunders more often. Hard positions take longer, so this is almost certainly the position, not the thinking: an association, not a cause.'],
            ['Tilt is small on average', 'Losses in a row, the previous result and the game number barely change the risk once the position and clock are known. Some individual players still tilt, which BoostElo tests in your own games.'],
          ].map(([h, t]) => (
            <div key={h} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
              <h3 className="font-semibold">{h}</h3>
              <p className="mt-2 text-sm text-zinc-400">{t}</p>
            </div>
          ))}
        </div>
      </Section>

      <Cta
        mode="rapid"
        title="When do you blunder?"
        sub="BoostElo runs this model on your own games, in your browser, and shows where you blunder more or less than players at your rating would in the same positions."
      />

      <div className="mt-14 grid gap-3 sm:grid-cols-2">
        {(['rapid', 'blitz'] as const).map((tc) => (
          <a key={tc} href={IMPROVE_PATH[tc]} className="group rounded-2xl border border-zinc-800 bg-zinc-900 p-5 transition-colors hover:border-zinc-600">
            <Eyebrow>Report</Eyebrow>
            <p className="mt-2 text-lg font-semibold">How to improve at {tc} chess</p>
            <p className="mt-1 text-sm text-zinc-400">
              {tc === 'rapid' ? 'What changes from rating to rating, and a training plan for yours.' : 'Why the clock decides so many blitz games, and a training plan for your rating.'}
            </p>
            <p className="mt-3 text-sm font-semibold text-brand group-hover:text-brand-hover">Read it →</p>
          </a>
        ))}
      </div>

      <section className="mt-14 rounded-2xl border border-zinc-800/70 p-5 text-sm leading-relaxed text-zinc-400">
        <h2 className="font-semibold text-zinc-200">How the model works</h2>
        <p className="mt-2">
          XGBoost with 398 trees, trained on rapid and blitz games from the Lichess open database (November 2026) that Lichess had
          analysed. Players were split so that no one appears in both the training and the test data. A blunder is Lichess's own
          judgement. The inputs are what is known when the move is played: the position before it, both clocks, the time the
          player took on this move, the ratings, the game type and the session so far. The time taken is only known once the move
          is made, so the model explains blunders rather than warning before one. On held-out players with 300 or more moves, the blunders the model expected and the ones they made correlate
          at {r.players.correlationActualExpected.toFixed(2)}. The full write-up and code are{' '}
          <a href="https://github.com/dorukcs/boostelo/tree/main/research/blunders" className="text-brand hover:text-brand-hover">
            on GitHub
          </a>
          .
        </p>
      </section>
    </>
  )
}
