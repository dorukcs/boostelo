import { useRef, useState, type FormEvent } from 'react'
import { byTimeClass, fetchGames } from './api'
import type { Game, Platform } from './types/game'

type State =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'done'; username: string; games: Game[] }

const PLATFORMS: { id: Platform; label: string }[] = [
  { id: 'chesscom', label: 'Chess.com' },
  { id: 'lichess', label: 'Lichess' },
]

export default function App() {
  const [platform, setPlatform] = useState<Platform>('chesscom')
  const [username, setUsername] = useState('')
  const [state, setState] = useState<State>({ kind: 'idle' })
  const abort = useRef<AbortController | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const name = username.trim()
    if (!name) return
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setState({ kind: 'loading' })
    try {
      const games = await fetchGames(platform, name, controller.signal)
      setState({ kind: 'done', username: name, games })
    } catch (err) {
      if (controller.signal.aborted) return
      setState({ kind: 'error', message: err instanceof Error ? err.message : 'Something went wrong.' })
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-6 py-16">
      <p className="mb-10 text-lg font-semibold tracking-tight">
        Boost<span className="text-emerald-400">Elo</span>
      </p>
      <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
        Understand your game.
        <br />
        <span className="text-emerald-400">Improve your rating.</span>
      </h1>
      <p className="mt-4 text-zinc-400">Find your weaknesses from your own rapid and blitz games.</p>

      <form onSubmit={onSubmit} className="mt-10 space-y-3">
        <div className="inline-flex rounded-lg bg-zinc-900 p-1" role="radiogroup" aria-label="Platform">
          {PLATFORMS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={platform === p.id}
              onClick={() => setPlatform(p.id)}
              className={`rounded-md px-4 py-1.5 text-sm font-medium transition ${
                platform === p.id ? 'bg-emerald-500 text-zinc-950' : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Your username"
            aria-label="Username"
            autoComplete="off"
            spellCheck={false}
            className="flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-3 outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            disabled={state.kind === 'loading' || !username.trim()}
            className="rounded-lg bg-emerald-500 px-5 py-3 font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
          >
            {state.kind === 'loading' ? 'Fetching…' : 'Analyse my games'}
          </button>
        </div>
      </form>

      <div className="mt-8 min-h-16" aria-live="polite">
        {state.kind === 'error' && <p className="text-red-400">{state.message}</p>}
        {state.kind === 'done' && <Summary username={state.username} games={state.games} />}
      </div>
    </main>
  )
}

function Summary({ username, games }: { username: string; games: Game[] }) {
  const { rapid, blitz } = byTimeClass(games)
  return (
    <div className="grid grid-cols-2 gap-3">
      {[
        { label: 'Rapid', list: rapid },
        { label: 'Blitz', list: blitz },
      ].map(({ label, list }) => (
        <div key={label} className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
          <p className="text-sm text-zinc-400">{label}</p>
          <p className="mt-1 text-2xl font-semibold">{list.length} games</p>
          {list[0] && <p className="mt-1 text-sm text-zinc-500">Current rating {list[0].playerRating}</p>}
        </div>
      ))}
      <p className="col-span-2 text-sm text-zinc-500">Fetched for {username}. Dashboard coming next.</p>
    </div>
  )
}
