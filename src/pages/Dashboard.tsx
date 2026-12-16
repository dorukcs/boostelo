import { lazy, Suspense, useEffect, useMemo, useState, type FormEvent } from 'react'
import type { FetchProgress } from '../api'
import { overview } from '../analytics/overview'
import { FormCard, ResultsCard } from '../components/Results'
import { DashboardNav } from '../components/DashboardNav'
import { Card, Logo, Segmented, StatTile } from '../components/ui'
import { pct, PLATFORM_LABEL, possessive, shortDate, signed, signedPts } from '../lib/format'
import { comparePath, dashboardPath, examplePath, GAME_COUNTS, navigate, type GameCount, type View } from '../lib/router'
import { useGames, useProfile } from '../lib/useGames'
import type { Game, Platform, Profile, TimeClass } from '../types/game'
import { setGames, useAnalysis } from '../engine/runner'
import { track } from '../lib/track'
import { Analysis } from './Analysis'
import { Openings } from './Openings'
import { BehaviourPage } from './Behaviour'
import { Puzzles } from './Puzzles'
import { SkillCard, Skills } from './Skills'

// Recharts is most of the dashboard's code; the overview's chart loads it on its own.
const RatingChart = lazy(() => import('../components/RatingChart').then((m) => ({ default: m.RatingChart })))
// The path page's progress chart needs Recharts too.
const PathPage = lazy(() => import('./Path').then((m) => ({ default: m.Path })))

const countLabel = (c: GameCount) => (c === 'all' ? 'All' : String(c))

export default function Dashboard({ platform, username, view, mode, count, example }: {
  platform: Platform
  username: string
  view: View
  mode: TimeClass | null
  count: GameCount
  /** A saved example player: its pages stay on /example/<slug>, and the game type and count are fixed. */
  example?: { slug: string; capturedAt: number }
}) {
  const profileState = useProfile(platform, username)
  const profile = profileState.kind === 'ready' ? profileState.profile : null
  // With no game type in the URL, open the one the player plays most.
  const active: TimeClass | null =
    mode ?? (profile ? (profile.modes.blitz.games > profile.modes.rapid.games ? 'blitz' : 'rapid') : null)
  const games = useGames(platform, username, active, count)

  const path = (next: { view?: View; mode?: TimeClass; count?: GameCount }) =>
    example ? examplePath(example.slug, next.view ?? view) : dashboardPath(platform, username, {
      view: next.view ?? view,
      mode: next.mode ?? active,
      count: next.count ?? count,
    })
  const go = (next: { mode?: TimeClass; count?: GameCount }) => navigate(path(next), { replace: true })

  // The engine follows the selected games on every page, so analysis carries on between them.
  const ready = games.kind === 'ready' ? games.games : null
  useEffect(() => {
    if (ready) void setGames(ready)
  }, [ready])

  // Anonymous usage counts (lib/track.ts): a player's analysis started, and 20 games analysed, enough for skills.
  const { results } = useAnalysis()
  const analysed = ready ? ready.filter((g) => results.has(g.id)).length : 0
  const player = `${platform}/${username.toLowerCase()}/${active}`
  useEffect(() => {
    if (example || !profile || !active) return
    track('start', player, { platform, mode: active })
    if (analysed >= 20) track('done', player, { platform, mode: active })
  }, [example, profile, active, analysed, player, platform])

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
              {example ? 'Your games' : 'Change player'}
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {profileState.kind === 'error' && <ErrorState message={profileState.message} />}
        {profileState.kind === 'loading' && <Loading progress={null} platform={platform} count={count} player={username} />}
        {profile && active && (
          <>
            {example && <ExampleBanner capturedAt={example.capturedAt} />}
            <PlayerHeader
              example={!!example}
              profile={profile}
              platform={platform}
              active={active}
              count={count}
              onMode={(m) => go({ mode: m })}
              onCount={(c) => go({ count: c })}
            />
            <DashboardNav view={view} href={(v) => path({ view: v })} />
            {games.kind === 'loading' && <Loading progress={games.progress} platform={platform} count={count} player={username} />}
            {games.kind === 'error' && <ErrorState message={games.message} />}
            {games.kind === 'ready' &&
              (games.games.length === 0 ? (
                <Card>
                  <p className="py-12 text-center text-zinc-400">
                    {profile.modes.rapid.games + profile.modes.blitz.games === 0
                      ? 'No rapid or blitz games found. BoostElo analyses rapid and blitz games only, not bullet, daily or variants.'
                      : `No ${active} games found. Try the other game type.`}
                  </p>
                </Card>
              ) : (
                <>
                  <p className="mb-4 text-sm text-zinc-400">
                    {example
                      ? `An example: ${possessive(profile.username)} last ${games.games.length.toLocaleString()} ${active} games.`
                      : games.complete
                      ? `Analysing all ${games.games.length.toLocaleString()} of ${possessive(profile.username)} ${active} games.`
                      : `Analysing ${possessive(profile.username)} last ${games.games.length.toLocaleString()} ${active} games.`}
                  </p>
                  {view === 'path' ? (
                    <Suspense fallback={<Card><p className="py-12 text-center text-sm text-zinc-500">Loading…</p></Card>}>
                      <PathPage
                        games={games.games}
                        analysisHref={path({ view: 'analysis' })}
                        puzzlesHref={path({ view: 'puzzles' })}
                        behaviourHref={path({ view: 'behaviour' })}
                      />
                    </Suspense>
                  ) : view === 'openings' ? (
                    <Openings games={games.games} />
                  ) : view === 'analysis' ? (
                    <Analysis games={games.games} />
                  ) : view === 'puzzles' ? (
                    <Puzzles
                      games={games.games}
                      analysisHref={path({ view: 'analysis' })}
                      skillsHref={path({ view: 'skills' })}
                    />
                  ) : view === 'behaviour' ? (
                    <BehaviourPage games={games.games} analysisHref={path({ view: 'analysis' })} />
                  ) : view === 'skills' ? (
                    <Skills
                      games={games.games}
                      analysisHref={path({ view: 'analysis' })}
                      puzzlesHref={path({ view: 'puzzles' })}
                      openingsHref={path({ view: 'openings' })}
                    />
                  ) : (
                    <Overview
                      games={games.games}
                      profile={profile}
                      platform={platform}
                      active={active}
                      href={(v) => path({ view: v })}
                      example={!!example}
                    />
                  )}
                </>
              ))}
          </>
        )}
      </main>
    </div>
  )
}

function PlayerHeader({ profile, platform, active, count, onMode, onCount, example }: {
  example: boolean
  profile: Profile
  platform: Platform
  active: TimeClass
  count: GameCount
  onMode: (m: TimeClass) => void
  onCount: (c: GameCount) => void
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div>
        <h1 className="mt-1 text-3xl font-bold tracking-tight">{profile.username}</h1>
        <p className="mt-1 text-sm text-zinc-400">{PLATFORM_LABEL[platform]}</p>
      </div>
      {example ? (
        <p className="text-sm text-zinc-400">
          {active === 'rapid' ? 'Rapid' : 'Blitz'} · rated {profile.modes[active].rating ?? '–'} · last {String(count)} games
        </p>
      ) : (
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label="Game type"
          value={active}
          onChange={onMode}
          options={(['rapid', 'blitz'] as const).map((m) => ({
            id: m,
            label: `${m === 'rapid' ? 'Rapid' : 'Blitz'} · ${profile.modes[m].games.toLocaleString()}`,
          }))}
        />
        <div className="flex items-center gap-2">
          <span className="text-xs text-zinc-500">Last</span>
          <Segmented
            label="Number of recent games to analyse"
            size="sm"
            value={String(count)}
            onChange={(v) => onCount(v === 'all' ? 'all' : Number(v))}
            options={GAME_COUNTS.map((c) => ({ id: String(c), label: countLabel(c) }))}
          />
        </div>
      </div>
      )}
    </div>
  )
}

/** Above a saved example: what it is, and the way to the visitor's own games. */
function ExampleBanner({ capturedAt }: { capturedAt: number }) {
  return (
    <div className="mb-6 flex flex-col gap-3 rounded-xl border border-brand/30 bg-zinc-900 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-zinc-300">
        <span className="font-semibold text-brand">Example analysis.</span> A real player's games, saved{' '}
        {shortDate(capturedAt)} with their permission. Explore this saved analysis, or enter your username to analyse your own games.
      </p>
      <button
        onClick={() => navigate('/')}
        className="shrink-0 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-brand-hover"
      >
        Analyse my games →
      </button>
    </div>
  )
}


function Overview({ games, profile, platform, active, href, example }: {
  example: boolean
  games: Game[]
  profile: Profile
  platform: Platform
  active: TimeClass
  href: (v: View) => string
}) {
  const o = useMemo(() => overview(games), [games])
  const stats = profile.modes[active]
  const rating = stats.rating ?? o.currentRating
  // Chess.com gives an all-time best; otherwise the best is from the games loaded.
  const peak = stats.best !== null ? Math.max(stats.best, o.peakRating ?? 0) : o.peakRating

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatTile
          label="Rating"
          value={rating ?? '–'}
          sub={
            o.change30d !== null
              ? `${signed(o.change30d)} in 30 days`
              : o.lastPlayed !== null
                ? `Last played ${shortDate(o.lastPlayed)}`
                : undefined
          }
        />
        <StatTile
          label="Peak rating"
          value={peak ?? '–'}
          sub={stats.best !== null ? 'All-time best' : 'Best in these games'}
        />
        <StatTile label="Games" value={o.all.games} sub={`${o.all.wins}W · ${o.all.draws}D · ${o.all.losses}L`} />
        <StatTile label="Score" value={pct(o.all.score)} sub={`${signedPts(o.all.score - o.all.expected)} vs expected`} />
        <StatTile label="Avg opponent" value={o.averageOpponent ?? '–'} sub="Rating at the time" />
      </div>

      <Suspense fallback={<Card title="Rating progression"><div className="h-64" /></Card>}>
        <RatingChart series={o.ratingSeries} />
      </Suspense>

      <div className="grid gap-4 lg:grid-cols-2">
        <ResultsCard o={o} />
        <FormCard o={o} />
      </div>

      <SkillCard player={profile.username} games={games} skillsHref={href('skills')} analysisHref={href('analysis')} puzzlesHref={href('puzzles')} />

      {!example && <CompareBox me={{ platform, username: profile.username }} active={active} />}
    </div>
  )
}

/** Opens the Compare page against another player, on either site. */
function CompareBox({ me, active }: { me: { platform: Platform; username: string }; active: TimeClass }) {
  const [platform, setPlatform] = useState<Platform>(me.platform)
  const [username, setUsername] = useState('')
  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const name = username.trim()
    if (name) navigate(comparePath(me, { platform, username: name }, { mode: active }))
  }
  return (
    <Card title="Compare with another player">
      <p className="text-sm text-zinc-400">
        A friend, a rival or a stronger player: see both skill profiles side by side, measured against each player's own
        opponents, and what one could learn from the other.
      </p>
      <form onSubmit={onSubmit} className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <Segmented
          label="Their platform"
          size="sm"
          value={platform}
          onChange={setPlatform}
          options={[
            { id: 'chesscom', label: 'Chess.com' },
            { id: 'lichess', label: 'Lichess' },
          ]}
        />
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Their username"
          aria-label="Username to compare with"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          className="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-brand"
        />
        <button
          type="submit"
          disabled={!username.trim()}
          className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-brand-hover disabled:opacity-50"
        >
          Compare →
        </button>
      </form>
    </Card>
  )
}

function Loading({ progress, platform, count, player }: {
  progress: FetchProgress | null
  platform: Platform
  count: GameCount
  player: string
}) {
  const limit = count === 'all' ? null : count
  let detail = `Contacting ${PLATFORM_LABEL[platform]}…`
  let fraction: number | null = null
  if (progress?.kind === 'months') {
    const months = progress.total ? progress.done / progress.total : 0
    // Loading stops at the chosen number of games or the last month, whichever comes first.
    detail = limit
      ? `Collected ${Math.min(progress.games, limit).toLocaleString()} of up to ${limit.toLocaleString()} games`
      : `Fetched ${progress.done} of ${progress.total} months of games`
    fraction = limit ? Math.max(months, progress.games / limit) : months
  } else if (progress?.kind === 'games') {
    detail = limit
      ? `Received ${Math.min(progress.received, limit).toLocaleString()} of up to ${limit.toLocaleString()} games`
      : `Received ${progress.received.toLocaleString()} games…`
    if (limit) fraction = Math.min(progress.received / limit, 1)
  }
  return (
    <div className="mx-auto max-w-md py-24 text-center" aria-live="polite">
      <p className="text-lg font-medium">Fetching {possessive(player)} games</p>
      <p className="mt-2 text-sm text-zinc-400">{detail}</p>
      <div className="mt-6 h-1.5 overflow-hidden rounded-full bg-zinc-800">
        <div
          className={`h-full rounded-full bg-brand transition-all ${fraction === null ? 'w-1/3 animate-pulse' : ''}`}
          style={fraction === null ? undefined : { width: `${Math.max(fraction * 100, 4)}%` }}
        />
      </div>
      {platform === 'lichess' && (limit === null || limit > 250) && (
        <p className="mt-4 text-xs text-zinc-500">Lichess sends about 20 games a second, so this can take a minute.</p>
      )}
    </div>
  )
}

function ErrorState({ message }: { message: string }) {
  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <p className="text-lg font-medium">Couldn't load games</p>
      <p className="mt-2 text-sm text-zinc-400">{message}</p>
      <button
        onClick={() => navigate('/')}
        className="mt-6 rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-brand-hover"
      >
        Try another player
      </button>
    </div>
  )
}
