import { useMemo } from 'react'
import type { FetchProgress } from '../api'
import { overview } from '../analytics/overview'
import { RatingChart } from '../components/RatingChart'
import { FormCard, ResultsCard } from '../components/Results'
import { Card, Logo, Segmented, StatTile } from '../components/ui'
import { pct, PLATFORM_LABEL, shortDate, signed, signedPts } from '../lib/format'
import { dashboardPath, GAME_COUNTS, navigate, type GameCount } from '../lib/router'
import { useGames, useProfile } from '../lib/useGames'
import type { Game, Platform, Profile, TimeClass } from '../types/game'

const countLabel = (c: GameCount) => (c === 'all' ? 'All' : String(c))

export function Dashboard({ platform, username, mode, count }: {
  platform: Platform
  username: string
  mode: TimeClass | null
  count: GameCount
}) {
  const profileState = useProfile(platform, username)
  const profile = profileState.kind === 'ready' ? profileState.profile : null
  // With no game type in the URL, open the one the player plays most.
  const active: TimeClass | null =
    mode ?? (profile ? (profile.modes.blitz.games > profile.modes.rapid.games ? 'blitz' : 'rapid') : null)
  const games = useGames(platform, username, active, count)

  const go = (next: { mode?: TimeClass; count?: GameCount }) =>
    navigate(dashboardPath(platform, username, { mode: next.mode ?? active, count: next.count ?? count }), {
      replace: true,
    })

  return (
    <div className="min-h-screen">
      <header className="border-b border-zinc-800">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <Logo onClick={() => navigate('/')} />
          <button onClick={() => navigate('/')} className="text-sm text-zinc-400 transition hover:text-zinc-100">
            Change player
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">
        {profileState.kind === 'error' && <ErrorState message={profileState.message} />}
        {profileState.kind === 'loading' && <Loading progress={null} platform={platform} count={count} />}
        {profile && active && (
          <>
            <PlayerHeader
              profile={profile}
              platform={platform}
              active={active}
              count={count}
              onMode={(m) => go({ mode: m })}
              onCount={(c) => go({ count: c })}
            />
            {games.kind === 'loading' && <Loading progress={games.progress} platform={platform} count={count} />}
            {games.kind === 'error' && <ErrorState message={games.message} />}
            {games.kind === 'ready' && (
              <Overview games={games.games} complete={games.complete} profile={profile} active={active} />
            )}
          </>
        )}
      </main>
    </div>
  )
}

function PlayerHeader({ profile, platform, active, count, onMode, onCount }: {
  profile: Profile
  platform: Platform
  active: TimeClass
  count: GameCount
  onMode: (m: TimeClass) => void
  onCount: (c: GameCount) => void
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div>
        <p className="text-sm text-zinc-500">Player overview</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight">{profile.username}</h1>
        <p className="mt-1 text-sm text-zinc-400">{PLATFORM_LABEL[platform]}</p>
      </div>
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
    </div>
  )
}

function Overview({ games, complete, profile, active }: {
  games: Game[]
  complete: boolean
  profile: Profile
  active: TimeClass
}) {
  const o = useMemo(() => overview(games), [games])
  const stats = profile.modes[active]
  const rating = stats.rating ?? o.currentRating
  // Chess.com gives an all-time best; otherwise the best is from the games loaded.
  const peak = stats.best !== null ? Math.max(stats.best, o.peakRating ?? 0) : o.peakRating

  if (games.length === 0) {
    return (
      <Card>
        <p className="py-12 text-center text-zinc-400">No {active} games found. Try the other game type.</p>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-400">
        {complete
          ? `Analysing all ${games.length.toLocaleString()} of your ${active} games.`
          : `Analysing your last ${games.length.toLocaleString()} ${active} games.`}
      </p>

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

      <RatingChart series={o.ratingSeries} />

      <div className="grid gap-4 lg:grid-cols-2">
        <ResultsCard o={o} />
        <FormCard o={o} />
      </div>

      <Card title="Skill profile & coach's recommendation">
        <p className="text-sm text-zinc-400">
          Strengths, weaknesses and today's recommendation appear here once engine analysis is built.
          They'll come from how you actually play each move, not just results.
        </p>
      </Card>
    </div>
  )
}

function Loading({ progress, platform, count }: {
  progress: FetchProgress | null
  platform: Platform
  count: GameCount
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
      <p className="text-lg font-medium">Fetching your games</p>
      <p className="mt-2 text-sm text-zinc-400">{detail}</p>
      <div className="mt-6 h-1.5 overflow-hidden rounded-full bg-zinc-800">
        <div
          className={`h-full rounded-full bg-emerald-500 transition-all ${fraction === null ? 'w-1/3 animate-pulse' : ''}`}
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
        className="mt-6 rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-emerald-400"
      >
        Try another player
      </button>
    </div>
  )
}
