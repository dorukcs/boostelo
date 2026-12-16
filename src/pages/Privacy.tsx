import { useState, type ReactNode } from 'react'
import { Logo, SOURCE_URL } from '../components/ui'
import { navigate } from '../lib/router'

/** Everything BoostElo keeps in the browser: localStorage and sessionStorage keys, and one IndexedDB database. */
const PREFIX = 'boostelo:'
const DATABASE = 'boostelo'

type ClearState = 'idle' | 'clearing' | 'done' | 'blocked' | 'failed'

function clearData(): Promise<ClearState> {
  for (const store of [localStorage, sessionStorage]) {
    for (const key of Object.keys(store)) if (key.startsWith(PREFIX)) store.removeItem(key)
  }
  return new Promise((resolve) => {
    if (!('indexedDB' in window)) return resolve('done')
    const req = indexedDB.deleteDatabase(DATABASE)
    req.onsuccess = () => resolve('done')
    req.onerror = () => resolve('failed')
    // Another BoostElo tab still has the database open.
    req.onblocked = () => resolve('blocked')
  })
}

export function Privacy() {
  const [state, setState] = useState<ClearState>('idle')
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <Logo onClick={() => navigate('/')} />
      <h1 className="mt-10 text-3xl font-bold tracking-tight">Privacy</h1>
      <p className="mt-3 text-zinc-400">
        Short version: there are no accounts, no cookies and no adverts, and your games are analysed on your own
        device. Updated 16 December 2026.
      </p>

      <Section title="Your games">
        <p>
          When you enter a username, your browser downloads that player's public games straight from Chess.com or
          Lichess. They don't pass through BoostElo: our only server code counts visits (below) and never sees
          your games or username. Chess.com and Lichess see the request as they see any visit to their sites, under their own privacy
          policies.
        </p>
        <p>
          Stockfish, the chess engine, runs inside your browser. Every statistic is calculated on your device.
        </p>
      </Section>

      <Section title="What's kept in your browser">
        <p>To save you waiting twice, your browser keeps:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>engine results for each analysed game (IndexedDB), so a game is only analysed once;</li>
          <li>your engine speed setting;</li>
          <li>which puzzles you've done, and when missed ones are due back;</li>
          <li>downloaded games, in memory only, until you close or reload the tab;</li>
          <li>the dates this browser first and last analysed games, and whether it has come back, used only to work
            out the time-since buckets described below.</li>
        </ul>
        <p>None of this leaves your device. You can delete it all here:</p>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={state === 'clearing'}
            onClick={async () => {
              setState('clearing')
              setState(await clearData())
            }}
            className="rounded-lg bg-zinc-800 px-4 py-2 text-sm font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-60"
          >
            Delete my BoostElo data
          </button>
          <span className="text-sm text-zinc-400" role="status">
            {state === 'done'
              ? 'Deleted.'
              : state === 'blocked'
                ? 'Settings and puzzles deleted. Close your other BoostElo tabs, then try again to delete the engine results.'
                : state === 'failed'
                  ? "Your browser wouldn't delete the engine results. Clearing this site's data in its settings will."
                  : ''}
          </span>
        </div>
      </Section>

      <Section title="Visitor numbers">
        <p>
          We count visits with Cloudflare Web Analytics, which doesn't use cookies or track you across sites. It
          tells us how many people visit, which pages they open and roughly where from, in totals only. The site is
          hosted by Cloudflare, which, like any web host, briefly handles your IP address to deliver the pages.
        </p>
        <p>
          To see whether the site is useful, it also counts a few anonymous events: a visit, an analysis started, 20
          games analysed and an example opened. Each event holds only the day, the kind of page (never a username),
          where the visit came from (a campaign tag in the link, or the referring site), the country Cloudflare sees,
          rapid or blitz, and how long since this browser last analysed games, in rough buckets such as "1–7 days".
          There are no cookies, no user IDs and no IP addresses in it, so events can't be linked to you or to each
          other.
        </p>
      </Section>

      <Section title="Open source">
        <p>
          BoostElo is free software under the GNU GPL, version 3 or later. You can read every line of it, including
          what's described here, in the{' '}
          <a href={SOURCE_URL} className="text-brand hover:text-brand-hover">
            source code
          </a>
          . Licences for the engine, puzzles, board, pieces and libraries it uses are in{' '}
          <a href="/licences.txt" className="text-brand hover:text-brand-hover">
            licences.txt
          </a>
          .
        </p>
        <p>
          Questions:{' '}
          <a href={`${SOURCE_URL}/issues`} className="text-brand hover:text-brand-hover">
            open an issue on GitHub
          </a>
          .
        </p>
      </Section>
    </main>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="mt-2 space-y-3 text-sm leading-relaxed text-zinc-300">{children}</div>
    </section>
  )
}
