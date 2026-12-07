import { useState, type FormEvent } from 'react'
import { Logo, Segmented } from '../components/ui'
import { dashboardPath, DEFAULT_COUNT, GAME_COUNTS, navigate, type GameCount } from '../lib/router'
import type { Platform } from '../types/game'

export function Home() {
  const [platform, setPlatform] = useState<Platform>('chesscom')
  const [username, setUsername] = useState('')
  const [count, setCount] = useState<GameCount>(DEFAULT_COUNT)

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const name = username.trim()
    if (name) navigate(dashboardPath(platform, name, { count }))
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-6 py-16">
      <div className="mb-10">
        <Logo size="lg" />
      </div>
      {/* Sized to the screen so each line stays whole on phones; Safari draws the system font wider than Chrome. */}
      <h1 className="text-[clamp(1.5rem,7.2vw,2.25rem)] font-bold tracking-tight sm:text-5xl">
        <span className="whitespace-nowrap">Understand your game.</span>
        <br />
        <span className="whitespace-nowrap text-brand">Improve your rating.</span>
      </h1>
      <p className="mt-4 text-zinc-400">Free chess coaching from your own Chess.com and Lichess games: find your weaknesses in rapid and blitz.</p>

      <form onSubmit={onSubmit} className="mt-10 space-y-3">
        <Segmented
          label="Platform"
          value={platform}
          onChange={setPlatform}
          options={[
            { id: 'chesscom', label: 'Chess.com' },
            { id: 'lichess', label: 'Lichess' },
          ]}
        />
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Your username"
            aria-label="Username"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            className="flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-3 outline-none focus:border-brand"
          />
          <button
            type="submit"
            disabled={!username.trim()}
            className="rounded-lg bg-brand px-5 py-3 font-semibold text-zinc-950 transition hover:bg-brand-hover disabled:opacity-50"
          >
            Analyse my games →
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <span className="text-sm text-zinc-400">Recent games</span>
          <Segmented
            label="Number of recent games to analyse"
            size="sm"
            value={String(count)}
            onChange={(v) => setCount(v === 'all' ? 'all' : Number(v))}
            options={GAME_COUNTS.map((c) => ({ id: String(c), label: c === 'all' ? 'All' : String(c) }))}
          />
        </div>
        <p className="pt-2 text-xs text-zinc-500">Free · No sign-up · Uses public game data only</p>
      </form>
    </main>
  )
}
