import type { ReactNode } from 'react'
import { followLink } from '../lib/router'

const LOGO_SIZE = {
  md: { link: 'gap-2 text-xl', mark: 'h-8' },
  lg: { link: 'gap-2.5 text-3xl', mark: 'h-10' },
}

/** The queen mark and wordmark. The mark is the logo alone, cropped tight, so it isn't lost in padding. */
export function Logo({ onClick, size = 'md' }: { onClick?: () => void; size?: keyof typeof LOGO_SIZE }) {
  return (
    <a
      href="/"
      onClick={(e) => {
        if (!onClick) return
        e.preventDefault()
        onClick()
      }}
      className={`inline-flex items-center font-semibold tracking-tight ${LOGO_SIZE[size].link}`}
    >
      <img src="/logo.svg" alt="" className={`w-auto ${LOGO_SIZE[size].mark}`} />
      <span>
        Boost<span className="text-brand">Elo</span>
      </span>
    </a>
  )
}

export function Card({ title, aside, children, className = '' }: {
  title?: string
  aside?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`rounded-xl border border-zinc-800 bg-zinc-900 p-5 ${className}`}>
      {(title || aside) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="text-sm font-medium text-zinc-300">{title}</h2>}
          {aside}
        </div>
      )}
      {children}
    </section>
  )
}

export function StatTile({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">{label}</p>
      <p className="mt-1.5 text-2xl font-semibold tabular-nums">{value}</p>
      {sub && <p className="mt-1 text-xs text-zinc-500">{sub}</p>}
    </div>
  )
}

/** A small segmented control. */
export function Segmented<T extends string>({ options, value, onChange, label, size = 'md' }: {
  options: { id: T; label: string; disabled?: boolean }[]
  value: T
  onChange: (v: T) => void
  label: string
  size?: 'sm' | 'md'
}) {
  return (
    <div className="inline-flex rounded-lg bg-zinc-800/60 p-1" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          disabled={o.disabled}
          onClick={() => onChange(o.id)}
          className={`rounded-md font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
            size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-4 py-1.5 text-sm'
          } ${value === o.id ? 'bg-brand text-zinc-950' : 'text-zinc-400 hover:text-zinc-100'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export const SOURCE_URL = 'https://github.com/dorukcs/boostelo'

/** Licence notice: the site ships Stockfish (GPL-3.0), so its own source is offered under the GPL too. */
export function Footer() {
  return (
    <footer className="border-t border-zinc-900">
      <p className="mx-auto max-w-6xl px-4 py-6 text-xs sm:px-6 text-zinc-600">
        <a href="/privacy" onClick={(e) => followLink(e, '/privacy')} className="underline hover:text-zinc-400">
          Privacy
        </a>{' '}
        · BoostElo is free software under the GPL-3.0 ·{' '}
        <a href={SOURCE_URL} className="underline hover:text-zinc-400">
          Source code
        </a>{' '}
        · Engine analysis by{' '}
        <a href="https://stockfishchess.org" className="underline hover:text-zinc-400">
          Stockfish
        </a>{' '}
        (GPL-3.0) via{' '}
        <a href="https://github.com/nmrugg/stockfish.js" className="underline hover:text-zinc-400">
          stockfish.js
        </a>{' '}
        · Puzzles from the{' '}
        <a href="https://database.lichess.org/#puzzles" className="underline hover:text-zinc-400">
          Lichess puzzle database
        </a>{' '}
        (CC0) · Board by{' '}
        <a href="https://github.com/lichess-org/chessground" className="underline hover:text-zinc-400">
          chessground
        </a>{' '}
        (GPL-3.0) · Pieces: chessnut by Alexis Luengas (
        <a href="/pieces/chessnut/LICENSE.txt" className="underline hover:text-zinc-400">
          Apache 2.0
        </a>
        ) ·{' '}
        <a href="/licences.txt" className="underline hover:text-zinc-400">
          All licences
        </a>
      </p>
    </footer>
  )
}
