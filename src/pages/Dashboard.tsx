import { useMemo, useState } from 'react'
import type { FetchProgress } from '../api'
import { overview } from '../analytics/overview'
import { RatingChart } from '../components/RatingChart'
import { FormCard, ResultsCard } from '../components/Results'
import { Card, Logo, Segmented, StatTile } from '../components/ui'
import { pct, PLATFORM_LABEL, shortDate, signed, signedPts } from '../lib/format'
import { dashboardPath, navigate } from '../lib/router'
import { FIRST_LOAD, useGames } from '../lib/useGames'
import type { Game, Platform, TimeClass } from '../types/game'

export function Dashboard({ platform, username, mode }: {
  platform: Platform
  username: string
  mode: TimeClass | null
}) {
  const [full, setFull] = useState(false)
  const state = useGames(platform, username, full)

  return (
    <div className="min-h-screen">
      <header className="border-b border-zinc-800">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <Logo onClick={() => navigate('/')} />
          <button
            onClick={() => navigate('/')}
            className="text-sm text-zinc-400 transition hover:text-zinc-100"
          >
            Change player
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">
        {state.kind === 'loading' && <Loading progress={state.progress} platform={platform} full={full} />}
        {state.kind === 'error' && <ErrorState message={state.message} />}
        {state.kind === 'ready' && (
          <Ready
            games={state.games}
            complete={state.complete}
            onLoadAll={() => setFull(true)}
            platform={platform}
            username={username}
            mode={mode}
          />
        )}
      </main>
    </div>
  )
}

function Ready({ games, complete, onLoadAll, platform, username, mode }: {
  games: Game[]
  complete: boolean
  onLoadAll: () => void
  platform: Platform
  username: string
  mode: TimeClass | null
}) {
  const counts = {
    rapid: games.filter((g) => g.timeClass === 'rapid').length,
    blitz: games.filter((g) => g.timeClass === 'blitz').length,
  }
  // With no mode in the URL, open the one the player plays most.
  const active: TimeClass = mode ?? (counts.blitz > counts.rapid ? 'blitz' : 'rapid')
  const modeGames = useMemo(() => games.filter((g) => g.timeClass === active), [games, active])
  const o = useMemo(() => overview(modeGames), [modeGames])
  const setMode = (m: TimeClass) => navigate(dashboardPath(platform, username, m), { replace: true })

  return (
    <>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-zinc-500">Player overview</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">{username}</h1>
          <p className="mt-1 text-sm text-zinc-400">{PLATFORM_LABEL[platform]}</p>
        </div>
        <Segmented
          label="Game type"
          value={active}
          onChange={setMode}
          options={[
            { id: 'rapid', label: `Rapid · ${counts.rapid}` },
            { id: 'blitz', label: `Blitz · ${counts.blitz}` },
          ]}
        />
      </div>

      {!complete && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 px-4 py-3 text-sm">
          <p className="text-zinc-400">
            Showing your newest {games.length.toLocaleString()} rapid and blitz games. Peak rating and
            totals cover these games only.
          </p>
          <button onClick={onLoadAll} className="font-medium text-emerald-400 hover:text-emerald-300">
            Load full history →
          </button>
        </div>
      )}

      {modeGames.length === 0 ? (
        <Card>
          <p className="py-12 text-center text-zinc-400">
            No {active} games found for this player. Try the other game type.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <StatTile
              label="Rating"
              value={o.currentRating ?? '–'}
              sub={
                o.change30d !== null
                  ? `${signed(o.change30d)} in 30 days`
                  : o.lastPlayed !== null
                    ? `Last played ${shortDate(o.lastPlayed)}`
                    : undefined
              }
            />
            <StatTile label="Peak rating" value={o.peakRating ?? '–'} sub="Highest after a rated game" />
            <StatTile
              label="Games played"
              value={o.all.games}
              sub={`${o.all.wins}W · ${o.all.draws}D · ${o.all.losses}L`}
            />
            <StatTile
              label="Score"
              value={pct(o.all.score)}
              sub={`${signedPts(o.all.score - o.all.expected)} vs expected`}
            />
            <StatTile label="Avg opponent" value={o.averageOpponent ?? '–'} sub="Rating at the time" />
          </div>

          <RatingChart series={o.ratingSeries} />

          <div className="grid gap-4 lg:grid-cols-2">
            <ResultsCard o={o} />
            <FormCard o={o} />
          </div>

          <Card title="Skill profile & coach's recommendation">
            <p className="text-sm text-zinc-400">
              Strengths, weaknesses and today's recommendation appear here once engine analysis is
              built. They'll come from how you actually play each move, not just results.
            </p>
          </Card>
        </div>
      )}
    </>
  )
}

function Loading({ progress, platform, full }: {
  progress: FetchProgress | null
  platform: Platform
  full: boolean
}) {
  let detail = `Contacting ${PLATFORM_LABEL[platform]}…`
  let fraction: number | null = null
  if (progress?.kind === 'months') {
    const months = progress.total ? progress.done / progress.total : 0
    if (full) {
      detail = `Fetched ${progress.done} of ${progress.total} months of games`
      fraction = months
    } else {
      // Loading stops at FIRST_LOAD games or the last month, whichever comes first.
      detail = `Collected ${Math.min(progress.games, FIRST_LOAD).toLocaleString()} of up to ${FIRST_LOAD.toLocaleString()} games`
      fraction = Math.max(months, progress.games / FIRST_LOAD)
    }
  } else if (progress?.kind === 'games') {
    detail = full
      ? `Received ${progress.received.toLocaleString()} games…`
      : `Received ${progress.received.toLocaleString()} of up to ${FIRST_LOAD.toLocaleString()} games`
    if (!full) fraction = progress.received / FIRST_LOAD
  }
  return (
    <div className="mx-auto max-w-md py-24 text-center" aria-live="polite">
      <p className="text-lg font-medium">{full ? 'Fetching your full history' : 'Fetching your games'}</p>
      <p className="mt-2 text-sm text-zinc-400">{detail}</p>
      <div className="mt-6 h-1.5 overflow-hidden rounded-full bg-zinc-800">
        <div
          className={`h-full rounded-full bg-emerald-500 transition-all ${fraction === null ? 'w-1/3 animate-pulse' : ''}`}
          style={fraction === null ? undefined : { width: `${Math.max(fraction * 100, 4)}%` }}
        />
      </div>
      {platform === 'lichess' && (
        <p className="mt-4 text-xs text-zinc-500">Lichess sends about 20 games a second, so big histories take a minute.</p>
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
