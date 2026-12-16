import { useState, type FormEvent } from 'react'
import { Logo, Segmented } from '../components/ui'
import { TOOL_LINKS } from '../guides/toolData'
import { EXAMPLES } from '../lib/examples'
import { dashboardPath, DEFAULT_COUNT, examplePath, followLink, GAME_COUNTS, navigate, type GameCount } from '../lib/router'
import type { Platform } from '../types/game'

const STEPS = [
  { title: 'Enter your username', text: 'From Chess.com or Lichess. No account or password needed.' },
  { title: 'Your games are analysed', text: 'Stockfish, the chess engine, checks every move inside your browser. Nothing is uploaded.' },
  { title: 'See what to train', text: 'Your weakest skill, how you compare with players 200 points higher, and puzzles from your own games.' },
]

const FAQ = [
  {
    q: 'What is BoostElo?',
    a: 'A free coach for your online chess. It looks through your recent games, finds the mistakes that cost you the most points, compares you with players rated a little higher, and gives you practice built from your own positions.',
  },
  {
    q: 'What are Chess.com and Lichess?',
    a: 'The two biggest websites for playing chess online. Chess.com is the largest; Lichess is free and run by a charity. BoostElo works with either: choose the site where you play and enter your username there.',
  },
  {
    q: 'What are rapid and blitz?',
    a: 'They describe how much time each player has. Blitz games are fast, roughly 3 to 10 minutes each. Rapid games are slower, about 10 minutes or more each. BoostElo starts with the one you play most, and you can switch between them on your results.',
  },
  {
    q: 'Why is my rating different on each site, or in rapid and blitz?',
    a: 'Each site and each time control has its own rating pool, so the numbers are not interchangeable. Lichess ratings usually run a few hundred points higher than Chess.com ratings for the same player. BoostElo always compares you with players on your own site and time control.',
  },
  {
    q: 'How long does the analysis take?',
    a: 'It depends on your device and how many games you choose. Your results appear straight away and fill in as each game is analysed. Keep the tab open and in front: browsers slow it right down in the background. Games are only analysed once, so a second visit is much quicker.',
  },
  {
    q: 'Do I need an account? Is my data private?',
    a: 'No account, no sign-up and no cookies. Your browser downloads your public games directly from Chess.com or Lichess and analyses them on your own device; nothing is sent to BoostElo.',
  },
  {
    q: 'Where do I start once my games are analysed?',
    a: 'Open the Skills tab. It lists your weaknesses in the order to train them, shows how players 200 points higher do on each, and has a button to start practice made from your own games.',
  },
]

const FAQ_SCHEMA = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQ.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
})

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

      <section aria-labelledby="how" className="mt-10">
        <h2 id="how" className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">
          How it works
        </h2>
        <ol className="mt-3 grid gap-3 sm:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title} className="flex gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 px-4 py-3 sm:block sm:p-4">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand/15 text-xs font-bold text-brand" aria-hidden="true">
                {i + 1}
              </span>
              <div>
                <p className="font-semibold text-zinc-100 sm:mt-2">{step.title}</p>
                <p className="mt-0.5 text-sm text-zinc-400 sm:mt-1">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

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

      <nav aria-label="Free tools" className="mt-6 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-zinc-500">Free tools:</span>
        {TOOL_LINKS.map((t) => (
          <a key={t.path} href={t.path} className="rounded-lg border border-zinc-800 px-3 py-1 text-zinc-300 hover:border-brand/60 hover:text-zinc-100">
            {t.short}
          </a>
        ))}
      </nav>

      <section aria-labelledby="faq" className="mt-14">
        <h2 id="faq" className="text-xl font-bold tracking-tight text-zinc-100">
          Questions
        </h2>
        <div className="mt-4 divide-y divide-zinc-800 rounded-xl border border-zinc-800 bg-zinc-900/60">
          {FAQ.map((f) => (
            <details key={f.q} className="group px-4 py-3">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium text-zinc-100 marker:hidden [&::-webkit-details-marker]:hidden">
                {f.q}
                <span className="shrink-0 text-brand transition-transform group-open:rotate-45" aria-hidden="true">
                  +
                </span>
              </summary>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">{f.a}</p>
            </details>
          ))}
        </div>
        <p className="mt-3 text-sm text-zinc-500">
          More detail on what is kept in your browser:{' '}
          <a href="/privacy" onClick={(ev) => followLink(ev, '/privacy')} className="text-brand hover:text-brand-hover">
            Privacy
          </a>
          .
        </p>
      </section>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: FAQ_SCHEMA }} />
    </main>
  )
}
