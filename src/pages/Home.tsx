import { useState, type FormEvent } from 'react'
import { Logo, Segmented } from '../components/ui'
import { dashboardPath, navigate } from '../lib/router'
import type { Platform } from '../types/game'

export function Home() {
  const [platform, setPlatform] = useState<Platform>('chesscom')
  const [username, setUsername] = useState('')

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const name = username.trim()
    if (name) navigate(dashboardPath(platform, name))
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-6 py-16">
      <div className="mb-10">
        <Logo />
      </div>
      <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
        Understand your game.
        <br />
        <span className="text-emerald-400">Improve your rating.</span>
      </h1>
      <p className="mt-4 text-zinc-400">Find your weaknesses from your own rapid and blitz games.</p>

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
            className="flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-3 outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            disabled={!username.trim()}
            className="rounded-lg bg-emerald-500 px-5 py-3 font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
          >
            Analyse my games →
          </button>
        </div>
        <p className="text-xs text-zinc-500">Free · No sign-up · Uses public game data only</p>
      </form>
    </main>
  )
}
