import { useEffect, useState } from 'react'
import { Logo } from '../components/ui'
import { loadExample, type ExampleData } from '../lib/examples'
import { navigate, type View } from '../lib/router'
import { track } from '../lib/track'
import Dashboard from './Dashboard'

/** A saved example player's dashboard: loads the snapshot, then shows it like any player's. */
export default function Example({ slug, view }: { slug: string; view: View }) {
  const [state, setState] = useState<{ slug: string; data: ExampleData | null; error: string | null }>({ slug, data: null, error: null })
  useEffect(() => track('example', slug), [slug])
  useEffect(() => {
    let live = true
    loadExample(slug).then(
      (data) => live && setState({ slug, data, error: null }),
      (err: unknown) => live && setState({ slug, data: null, error: err instanceof Error ? err.message : 'Something went wrong.' }),
    )
    return () => {
      live = false
    }
  }, [slug])

  const data = state.slug === slug ? state.data : null
  if (data)
    return (
      <Dashboard
        platform={data.platform}
        username={data.username}
        view={view}
        mode={data.mode}
        count={data.count}
        example={{ slug, capturedAt: data.capturedAt }}
      />
    )
  return (
    <div className="min-h-screen">
      <header className="border-b border-zinc-800">
        <div className="mx-auto flex max-w-6xl items-center px-4 py-4 sm:px-6">
          <Logo onClick={() => navigate('/')} />
        </div>
      </header>
      <p className="py-24 text-center text-sm text-zinc-400">{state.error ?? 'Loading the example…'}</p>
    </div>
  )
}
