import { useState, type FormEvent } from 'react'
import { Logo, Segmented } from '../components/ui'
import { EXAMPLES } from '../lib/examples'
import { dashboardPath, DEFAULT_COUNT, examplePath, followLink, GAME_COUNTS, navigate, type GameCount } from '../lib/router'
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
      <h1 className="text-[clamp(1.75rem,8vw,2.25rem)] font-bold leading-tight tracking-tight text-balance sm:text-5xl sm:leading-[1.1]">
        Discover what separates your <span className="text-brand">chess</span> from the next rating level.
      </h1>
      <p className="mt-4 text-zinc-400">Enter your Chess.com or Lichess username to see where you lose points and what to train next.</p>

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

      <section aria-labelledby="examples" className="mt-8">
        <h2 id="examples" className="text-sm text-zinc-400">
          Or see an example first: a real player's weakest skill, how they compare with stronger players, and what to train.
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {EXAMPLES.map((e) => {
            const href = examplePath(e.slug, 'skills')
            return (
              <a
                key={e.slug}
                href={href}
                onClick={(ev) => followLink(ev, href)}
                className="group flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 transition-colors hover:border-brand/60"
              >
                <span>
                  <span className="block font-semibold text-zinc-100">{e.mode === 'rapid' ? 'Rapid' : 'Blitz'} player, rated {e.rating}</span>
                  <span className="block text-xs text-zinc-500">Chess.com · last 100 games, fully analysed</span>
                </span>
                <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-brand group-hover:text-brand-hover">See it →</span>
              </a>
            )
          })}
        </div>
      </section>
      {/* Full page loads: the guides are static pages, not app routes. */}
      <div className="mt-14 grid gap-3 sm:grid-cols-2">
        <a
          href="/guides/"
          className="group rounded-xl border border-zinc-800 bg-zinc-900 p-5 transition-colors hover:border-brand/60"
        >
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">Rating guides</p>
          <p className="mt-2 font-semibold text-zinc-100">What separates each rating from the next?</p>
          <p className="mt-1 text-sm text-zinc-400">Mistakes, blunders and what to practise, rating by rating.</p>
          <p className="mt-3 text-sm font-semibold text-brand group-hover:text-brand-hover">Find your rating →</p>
        </a>
        <a
          href="/guides/why-chess-players-blunder"
          className="group rounded-xl border border-zinc-800 bg-zinc-900 p-5 transition-colors hover:border-brand/60"
        >
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">Research</p>
          <p className="mt-2 font-semibold text-zinc-100">Why do chess players blunder?</p>
          <p className="mt-1 text-sm text-zinc-400">What 8 million moves show about when blunders happen.</p>
          <p className="mt-3 text-sm font-semibold text-brand group-hover:text-brand-hover">Read it →</p>
        </a>
        <a
          href="/guides/how-to-improve-at-rapid-chess"
          className="group rounded-xl border border-zinc-800 bg-zinc-900 p-5 transition-colors hover:border-brand/60"
        >
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">Report</p>
          <p className="mt-2 font-semibold text-zinc-100">How to improve at rapid chess</p>
          <p className="mt-1 text-sm text-zinc-400">What really changes from rating to rating, and a training plan for yours.</p>
          <p className="mt-3 text-sm font-semibold text-brand group-hover:text-brand-hover">Read it →</p>
        </a>
        <a
          href="/guides/how-to-improve-at-blitz-chess"
          className="group rounded-xl border border-zinc-800 bg-zinc-900 p-5 transition-colors hover:border-brand/60"
        >
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">Report</p>
          <p className="mt-2 font-semibold text-zinc-100">How to improve at blitz chess</p>
          <p className="mt-1 text-sm text-zinc-400">Why the clock decides so many blitz games, and what to practise at your rating.</p>
          <p className="mt-3 text-sm font-semibold text-brand group-hover:text-brand-hover">Read it →</p>
        </a>
      </div>
    </main>
  )
}
