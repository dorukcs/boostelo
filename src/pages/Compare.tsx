import { useEffect, useMemo, useState } from 'react'
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip } from 'recharts'
import { fetchHeadToHead } from '../api'
import { reportGame, summarise } from '../analytics/accuracy'
import { insights, RADAR_SKILLS, standing } from '../analytics/compare'
import { overview } from '../analytics/overview'
import { skillProfile, type CategoryResult, type SkillProfile } from '../analytics/weaknesses'
import { DashboardNav } from '../components/DashboardNav'
import { Card, Logo, Segmented, VerdictChip } from '../components/ui'
import { AUTO_GAMES, setGames, start, useAnalysis } from '../engine/runner'
import { pct, PLATFORM_LABEL, RESULT_COLOUR, shortDate, signedPts } from '../lib/format'
import { comparePath, dashboardPath, GAME_COUNTS, navigate, type GameCount, type PlayerRef } from '../lib/router'
import { SKILL } from '../lib/skills'
import { useAnalysedGames, phasesOf, replayOf } from '../lib/useSkillProfile'
import { useGames, useProfile, type GamesState } from '../lib/useGames'
import { rateDiff, verdictLabel, verdictTone } from '../lib/verdict'
import type { Game, Profile, TimeClass } from '../types/game'

/** Each player needs this many engine-analysed games before the skills are compared. */
export const COMPARE_MIN_GAMES = 50

/** The two players' colours: validated for the dark cards, and apart from the results palette. */
const COLOUR = ['#338ced', '#e76624'] as const

const countLabel = (c: GameCount) => (c === 'all' ? 'All' : String(c))

export default function Compare({ a, b, mode, count }: { a: PlayerRef; b: PlayerRef; mode: TimeClass | null; count: GameCount }) {
  const pa = useProfile(a.platform, a.username)
  const pb = useProfile(b.platform, b.username)
  const profA = pa.kind === 'ready' ? pa.profile : null
  const profB = pb.kind === 'ready' ? pb.profile : null
  // With no game type in the URL, the one the first player plays most.
  const active: TimeClass | null =
    mode ?? (profA ? (profA.modes.blitz.games > profA.modes.rapid.games ? 'blitz' : 'rapid') : null)
  const ga = useGames(a.platform, a.username, active, count)
  const gb = useGames(b.platform, b.username, active, count)
  const gamesA = ga.kind === 'ready' ? ga.games : null
  const gamesB = gb.kind === 'ready' ? gb.games : null

  // The engine works through both players' games together, newest first, alternating.
  useEffect(() => {
    if (!gamesA || !gamesB) return
    const both: Game[] = []
    for (let i = 0; i < Math.max(gamesA.length, gamesB.length); i++) {
      if (gamesA[i]) both.push(gamesA[i])
      if (gamesB[i]) both.push(gamesB[i])
    }
    // The newest AUTO_GAMES of each player.
    void setGames(both, 2 * AUTO_GAMES)
  }, [gamesA, gamesB])

  const go = (next: { mode?: TimeClass; count?: GameCount }) =>
    navigate(comparePath(a, b, { mode: next.mode ?? active, count: next.count ?? count }), { replace: true })
  const error = pa.kind === 'error' ? pa.message : pb.kind === 'error' ? pb.message : ga.kind === 'error' ? ga.message : gb.kind === 'error' ? gb.message : null

  return (
    <div className="min-h-screen">
      <header className="border-b border-zinc-800">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Logo onClick={() => navigate('/')} />
          <div className="flex items-center gap-5">
            {/* A full page load: the guides are static pages, not app routes. */}
            <a href="/guides/" className="text-sm text-zinc-400 transition hover:text-zinc-100">
              Rating guides
            </a>
            <button onClick={() => navigate('/')} className="text-sm text-zinc-400 transition hover:text-zinc-100">
              Change player
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Compare</p>
            <h1 className="mt-1 flex flex-wrap items-baseline gap-x-3 text-3xl font-bold tracking-tight">
              <span style={{ color: COLOUR[0] }}>{profA?.username ?? a.username}</span>
              <span className="text-lg font-medium text-zinc-500">vs</span>
              <span style={{ color: COLOUR[1] }}>{profB?.username ?? b.username}</span>
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              {PLATFORM_LABEL[a.platform]}
              {a.platform !== b.platform ? ` and ${PLATFORM_LABEL[b.platform]}` : ''}
            </p>
          </div>
          {active && (
            <div className="flex flex-wrap items-center gap-3">
              <Segmented
                label="Game type"
                value={active}
                onChange={(m) => go({ mode: m })}
                options={(['rapid', 'blitz'] as const).map((m) => ({ id: m, label: m === 'rapid' ? 'Rapid' : 'Blitz' }))}
              />
              <div className="flex items-center gap-2">
                <span className="text-xs text-zinc-500">Last</span>
                <Segmented
                  label="Number of recent games to compare"
                  size="sm"
                  value={String(count)}
                  onChange={(v) => go({ count: v === 'all' ? 'all' : Number(v) })}
                  options={GAME_COUNTS.map((c) => ({ id: String(c), label: countLabel(c) }))}
                />
              </div>
              <ShareButton />
            </div>
          )}
        </div>

        {/* The first player's tabs stay, so their pages are one click away. */}
        <DashboardNav view={null} href={(v) => dashboardPath(a.platform, a.username, { view: v, mode: active, count })} />

        {error ? (
          <Card>
            <p className="py-8 text-center text-zinc-300">{error}</p>
          </Card>
        ) : !profA || !profB || !gamesA || !gamesB || !active ? (
          <Card>
            <p className="py-12 text-center text-zinc-400">
              Fetching games… {loadingText(a, ga)} · {loadingText(b, gb)}
            </p>
          </Card>
        ) : (
          <Comparison
            players={[
              { ref: a, profile: profA, games: gamesA },
              { ref: b, profile: profB, games: gamesB },
            ]}
            mode={active}
          />
        )}
      </main>
    </div>
  )
}

function loadingText(p: PlayerRef, g: GamesState): string {
  if (g.kind === 'ready') return `${p.username}: ${g.games.length} games`
  const progress = g.kind === 'loading' ? g.progress : null
  const n = progress?.kind === 'games' ? progress.received : progress?.kind === 'months' ? progress.games : 0
  return `${p.username}: ${n} games`
}

function ShareButton() {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(location.href).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 2000)
        })
      }}
      className="rounded-lg bg-zinc-800 px-3.5 py-1.5 text-sm font-medium text-zinc-100 hover:bg-zinc-700"
    >
      {copied ? 'Link copied' : 'Copy link'}
    </button>
  )
}

interface Player {
  ref: PlayerRef
  profile: Profile
  games: Game[]
}

/* ------------------------------------------------------------------------------------------------
 * The comparison, once both players' games are in
 * ---------------------------------------------------------------------------------------------- */

function Comparison({ players, mode }: { players: [Player, Player]; mode: TimeClass }) {
  const a = useAnalysis()
  // Like the Analysis page, opening this page starts the engines unless they're paused or waiting.
  useEffect(() => {
    if (a.status === 'idle') start()
  }, [a.status])
  const [A, B] = players
  const anA = useAnalysedGames(A.games)
  const anB = useAnalysedGames(B.games)
  const names: [string, string] = [A.profile.username, B.profile.username]
  const ready = anA.analysed.length >= COMPARE_MIN_GAMES && anB.analysed.length >= COMPARE_MIN_GAMES
  const profiles = useMemo(
    () => (ready ? ([skillProfile(anA.analysed, A.games), skillProfile(anB.analysed, B.games)] as [SkillProfile, SkillProfile]) : null),
    [ready, anA.analysed, anB.analysed, A.games, B.games],
  )

  return (
    <>
      <Card>
        <p className="text-sm text-zinc-300">
          Every skill is measured against each player's own opponents in the same games, who are matched to their
          rating. So the comparison is fair even between players far apart in rating: it shows who does better
          against their own level.
          {A.ref.platform !== B.ref.platform &&
            ' Ratings on Chess.com and Lichess are on different scales, so compare them with care; the skills are comparable.'}
        </p>
      </Card>

      <SideBySide players={players} mode={mode} />

      {!ready || !profiles ? (
        <Progress
          names={names}
          counts={[anA.analysed.length, anB.analysed.length]}
          totals={[A.games.length, B.games.length]}
          status={a.status}
          mode={mode}
        />
      ) : (
        <>
          <Insights names={names} profiles={profiles} games={[A.games, B.games]} />
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
            <SkillRadar names={names} profiles={profiles} />
            <SkillTable names={names} profiles={profiles} />
          </div>
        </>
      )}

      <HeadToHead A={A} B={B} mode={mode} />
    </>
  )
}

function Progress({ names, counts, totals, status, mode }: {
  names: [string, string]
  mode: TimeClass
  counts: [number, number]
  totals: [number, number]
  status: string
}) {
  const short = totals.findIndex((t) => t < COMPARE_MIN_GAMES)
  return (
    <Card title="Skills">
      {short >= 0 ? (
        <p className="text-sm text-zinc-300">
          {totals[short] === 0
            ? `${names[short]} has no ${mode} games on this site. Try the other game type above.`
            : `${names[short]} has only ${totals[short]} ${totals[short] === 1 ? 'game' : 'games'} in this selection. Comparing skills needs ${COMPARE_MIN_GAMES} each: choose more games or the other game type above.`}
        </p>
      ) : (
        <>
          <p className="text-sm text-zinc-300">
            Comparing skills needs {COMPARE_MIN_GAMES} games analysed by the engine for each player.
            {status === 'paused' && ' The engine is paused.'}
          </p>
          <div className="mt-3 space-y-2">
            {names.map((n, i) => (
              <div key={n} className="flex items-center gap-3 text-xs tabular-nums">
                <span className="w-32 truncate text-zinc-300">{n}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${Math.min(1, counts[i] / COMPARE_MIN_GAMES) * 100}%`, background: COLOUR[i] }}
                  />
                </div>
                <span className="w-16 text-right text-zinc-400">
                  {Math.min(counts[i], COMPARE_MIN_GAMES)} of {COMPARE_MIN_GAMES}
                </span>
              </div>
            ))}
          </div>
          {(status === 'paused' || status === 'waiting' || status === 'idle') && (
            <button
              type="button"
              onClick={start}
              className="mt-4 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-brand-hover"
            >
              Analyse their games
            </button>
          )}
          <p className="mt-3 text-xs text-zinc-500">Stockfish runs in your browser; finished games are kept for next time.</p>
        </>
      )}
    </Card>
  )
}

/* ------------------------------------------------------------------------------------------------
 * Side by side
 * ---------------------------------------------------------------------------------------------- */

function SideBySide({ players, mode }: { players: [Player, Player]; mode: TimeClass }) {
  const a = useAnalysis()
  const rows = players.map((p) => {
    const o = overview(p.games)
    const reports = p.games.filter((g) => a.results.has(g.id)).map((g) => reportGame(g, a.results.get(g.id)!, phasesOf(g), replayOf(g).uci))
    const s = summarise(reports)
    return {
      rating: p.profile.modes[mode].rating,
      platform: PLATFORM_LABEL[p.ref.platform],
      games: o.all.games,
      vsExpected: o.all.games ? o.all.score - o.all.expected : null,
      accuracy: s.accuracy?.value ?? null,
      blunders: s.blundersPerGame?.value ?? null,
      analysed: reports.length,
    }
  })
  const line = (label: string, f: (r: (typeof rows)[number]) => string, note?: string) => (
    <tr className="border-t border-zinc-800">
      <th scope="row" className="py-2.5 pr-4 text-left font-normal text-zinc-400">
        {label}
        {note && <span className="block text-xs text-zinc-500">{note}</span>}
      </th>
      {rows.map((r, i) => (
        <td key={i} className="py-2.5 text-right tabular-nums text-zinc-100">
          {f(r)}
        </td>
      ))}
    </tr>
  )
  return (
    <Card title="Side by side">
      <table className="w-full text-sm">
        <thead>
          <tr>
            <th />
            {players.map((p, i) => (
              <th key={p.ref.username} className="pb-2 text-right font-semibold" style={{ color: COLOUR[i] }}>
                {p.profile.username}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {line('Rating', (r) => (r.rating ? `${r.rating} · ${r.platform}` : '–'))}
          {line('Games compared', (r) => r.games.toLocaleString())}
          {line('Score vs expected', (r) => (r.vsExpected === null ? '–' : signedPts(r.vsExpected)), 'From the rating gap in each game')}
          {line('Accuracy', (r) => (r.accuracy === null ? '–' : `${r.accuracy.toFixed(1)}%`), 'Engine-analysed games')}
          {line('Blunders per game', (r) => (r.blunders === null ? '–' : r.blunders.toFixed(2)))}
          {line('Analysed by the engine', (r) => `${r.analysed} of ${r.games}`)}
        </tbody>
      </table>
    </Card>
  )
}

/* ------------------------------------------------------------------------------------------------
 * Skills
 * ---------------------------------------------------------------------------------------------- */

const byId = (p: SkillProfile, id: CategoryResult['id']) => p.categories.find((c) => c.id === id)

function SkillRadar({ names, profiles }: { names: [string, string]; profiles: [SkillProfile, SkillProfile] }) {
  // Only skills both players have data for: a missing point would bend the shape.
  const data = RADAR_SKILLS.map((id) => {
    const sa = standing(byId(profiles[0], id))
    const sb = standing(byId(profiles[1], id))
    return sa === null || sb === null ? null : { skill: SKILL[id].name, a: sa + 1, b: sb + 1, level: 1 }
  }).filter((d) => d !== null)
  return (
    <Card title="Skills against their own opponents">
      {data.length < 3 ? (
        <p className="text-sm text-zinc-400">Too few skills with enough data for both players to draw.</p>
      ) : (
        <>
          <div className="h-80" role="img" aria-label="Radar chart of both players' skills; the table beside it has the numbers">
            <ResponsiveContainer>
              <RadarChart data={data} outerRadius="62%" margin={{ top: 8, right: 24, bottom: 8, left: 24 }}>
                <PolarGrid stroke="#3f3f46" />
                <PolarAngleAxis dataKey="skill" tick={AxisLabel} />
                <PolarRadiusAxis domain={[0, 2]} tick={false} axisLine={false} />
                <Radar name="Level with own opponents" dataKey="level" stroke="#a1a1aa" strokeDasharray="4 4" fill="none" isAnimationActive={false} />
                <Radar name={names[0]} dataKey="a" stroke={COLOUR[0]} fill={COLOUR[0]} fillOpacity={0.15} strokeWidth={2} isAnimationActive={false} />
                <Radar name={names[1]} dataKey="b" stroke={COLOUR[1]} fill={COLOUR[1]} fillOpacity={0.15} strokeWidth={2} isAnimationActive={false} />
                <Tooltip
                  content={({ active, payload }) => {
                    const d = active ? (payload?.[0]?.payload as (typeof data)[number] | undefined) : undefined
                    if (!d) return null
                    return (
                      <div className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs shadow-lg">
                        <p className="mb-1 font-medium text-zinc-100">{d.skill}</p>
                        {[d.a, d.b].map((v, i) => (
                          <p key={i} className="flex items-center gap-1.5 text-zinc-300">
                            <span className="size-2 rounded-full" style={{ background: COLOUR[i] }} />
                            {names[i]}: {standingWords(v - 1)}
                          </p>
                        ))}
                      </div>
                    )
                  }}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-300">
            {names.map((n, i) => (
              <span key={n} className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full" style={{ background: COLOUR[i] }} />
                {n}
              </span>
            ))}
            <span className="flex items-center gap-1.5 text-zinc-400">
              <span className="w-4 border-t border-dashed border-zinc-400" />
              Level with own opponents
            </span>
          </div>
          <p className="mt-2 text-xs text-zinc-500">
            Further out is better: fewer mistakes than their opponents (or more points from decisive positions). The
            edge is three times better; the centre three times worse.
          </p>
        </>
      )}
    </Card>
  )
}

/** Skill names on two lines, so they fit round the radar on a phone. */
function AxisLabel({ x, y, textAnchor, payload }: { x?: number | string; y?: number | string; textAnchor?: string; payload?: { value?: string } }) {
  const words = String(payload?.value ?? '').split(' ')
  const lines = words.length > 1 ? [words.slice(0, -1).join(' '), words[words.length - 1]] : words
  return (
    <text x={x} y={y} textAnchor={textAnchor as 'start' | 'middle' | 'end'} fill="#bcbcc4" fontSize={11}>
      {lines.map((l, i) => (
        <tspan key={i} x={x} dy={i === 0 ? (lines.length > 1 ? '-0.2em' : '0.35em') : '1.1em'}>
          {l}
        </tspan>
      ))}
    </text>
  )
}

function standingWords(s: number): string {
  if (Math.abs(s) < 0.03) return 'Level with their opponents'
  const times = Math.exp(Math.abs(s) * Math.log(3))
  return `${times.toFixed(1)}× ${s > 0 ? 'better' : 'worse'} than their opponents`
}

function SkillTable({ names, profiles }: { names: [string, string]; profiles: [SkillProfile, SkillProfile] }) {
  const cell = (c: CategoryResult | undefined) =>
    c ? (
      <div className="flex flex-col items-end gap-1">
        <span className="text-xs tabular-nums text-zinc-300">{c.rate ? rateDiff(c) : outcomeText(c)}</span>
        <VerdictChip {...verdictTone(c)} className="w-full max-w-32 whitespace-normal! sm:whitespace-nowrap!">
          {verdictLabel(c)}
        </VerdictChip>
      </div>
    ) : (
      '–'
    )
  return (
    <Card title="Skill by skill">
      <table className="w-full text-sm">
        <thead>
          <tr>
            <th className="pb-2 text-left text-xs font-normal text-zinc-500">
              <span className="hidden sm:inline">Mistakes against their opponents</span>
            </th>
            {names.map((n, i) => (
              <th key={n} className="pb-2 text-right font-semibold" style={{ color: COLOUR[i] }}>
                {n}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {RADAR_SKILLS.map((id) => (
            <tr key={id} className="border-t border-zinc-800">
              <th scope="row" className="py-2.5 pr-3 text-left font-medium text-zinc-100">
                {SKILL[id].name}
              </th>
              <td className="py-2.5 pl-2 text-right">{cell(byId(profiles[0], id))}</td>
              <td className="py-2.5 pl-2 text-right">{cell(byId(profiles[1], id))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-zinc-500">
        "pts more" or "fewer" is how many more of every 100 moves were mistakes than their opponents made in the same
        kinds of positions. Strength, weakness and "slightly" use the same tests as the Skills page.
      </p>
    </Card>
  )
}

function outcomeText(c: CategoryResult): string {
  const o = c.outcome
  if (!o || !o.games) return '–'
  return `${pct(o.points / o.games)} vs ${o.opponentGames ? pct(o.opponentPoints / o.opponentGames) : '–'}`
}

function Insights({ names, profiles, games }: { names: [string, string]; profiles: [SkillProfile, SkillProfile]; games: [Game[], Game[]] }) {
  const list = useMemo(() => insights(names, profiles, games, (id) => SKILL[id].name), [names, profiles, games])
  if (!list.length) return null
  return (
    <Card title="What stands out">
      <ul className="space-y-3 text-sm text-zinc-300">
        {list.map((i) => (
          <li key={i.text}>
            {i.text}
            {i.games && <GameLinks games={i.games} />}
          </li>
        ))}
      </ul>
    </Card>
  )
}

function GameLinks({ games }: { games: Game[] }) {
  return (
    <ul className="mt-1.5 space-y-1">
      {games.map((g) => (
        <li key={g.id}>
          <a
            href={g.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 rounded-md px-2 py-1 text-xs transition hover:bg-zinc-800/60"
          >
            <span className="w-10 font-medium capitalize" style={{ color: RESULT_COLOUR[g.outcome] }}>
              {g.outcome}
            </span>
            <span className="min-w-0 flex-1 truncate text-zinc-300">
              vs {g.opponentName} ({g.opponentRating})
            </span>
            <span className="text-zinc-500">{shortDate(g.endedAt)}</span>
            <span aria-hidden className="text-zinc-600">
              ↗
            </span>
          </a>
        </li>
      ))}
    </ul>
  )
}

/* ------------------------------------------------------------------------------------------------
 * Head to head
 * ---------------------------------------------------------------------------------------------- */

const headToHeadCache = new Map<string, Game[]>()

type H2HState = { key: string; kind: 'loading'; checked: string } | { key: string; kind: 'ready'; games: Game[] } | { key: string; kind: 'error'; message: string }

/** Every game between the two in this game type, not just the selection: fetched on its own. */
function HeadToHead({ A, B, mode }: { A: Player; B: Player; mode: TimeClass }) {
  const same = A.ref.platform === B.ref.platform
  const key = `${A.ref.platform}/${A.ref.username.toLowerCase()}/${B.ref.username.toLowerCase()}/${mode}`
  const [state, setState] = useState<H2HState>({ key, kind: 'loading', checked: '' })
  const [all, setAll] = useState(false)
  useEffect(() => {
    if (!same || headToHeadCache.has(key)) return
    const controller = new AbortController()
    fetchHeadToHead(A.ref.platform, A.ref.username, B.ref.username, mode, {
      signal: controller.signal,
      onProgress: (p) =>
        setState({ key, kind: 'loading', checked: p.kind === 'months' ? `${p.done} of ${p.total} months checked` : `${p.received} games found` }),
    }).then(
      (games) => {
        headToHeadCache.set(key, games)
        setState({ key, kind: 'ready', games })
      },
      (err: unknown) => {
        if (!controller.signal.aborted) setState({ key, kind: 'error', message: err instanceof Error ? err.message : 'Something went wrong.' })
      },
    )
    return () => controller.abort()
  }, [same, key, A.ref.platform, A.ref.username, B.ref.username, mode])
  if (!same) return null
  const cached = headToHeadCache.get(key)
  const current: H2HState = cached ? { key, kind: 'ready', games: cached } : state.key === key ? state : { key, kind: 'loading', checked: '' }
  const title = `Head to head · ${mode === 'rapid' ? 'Rapid' : 'Blitz'}`
  if (current.kind !== 'ready') {
    return (
      <Card title={title}>
        <p className="text-sm text-zinc-400">
          {current.kind === 'error' ? current.message : `Finding their games against each other… ${current.checked}`}
        </p>
      </Card>
    )
  }
  const games = current.games
  const w = games.filter((g) => g.outcome === 'win').length
  const d = games.filter((g) => g.outcome === 'draw').length
  const l = games.length - w - d
  return (
    <Card title={title}>
      {games.length === 0 ? (
        <p className="text-sm text-zinc-400">They haven't played each other at {mode}.</p>
      ) : (
        <>
          <p className="text-sm text-zinc-300">
            {games.length} {games.length === 1 ? 'game' : 'games'} in all: {A.profile.username} won {w}, drew {d} and lost {l}.
          </p>
          <GameLinks games={all ? games : games.slice(0, 10)} />
          {games.length > 10 && (
            <button type="button" onClick={() => setAll(!all)} className="mt-2 px-2 text-xs text-zinc-400 hover:text-zinc-100">
              {all ? 'Show the newest 10' : `Show all ${games.length}`}
            </button>
          )}
        </>
      )}
    </Card>
  )
}
