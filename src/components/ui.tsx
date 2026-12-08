import type { ReactNode } from 'react'
import { followLink } from '../lib/router'
import { TONE_COLOUR, type Strength, type Tone } from '../lib/verdict'

const LOGO_SIZE = {
  md: 'text-xl',
  lg: 'text-3xl',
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
      className={`inline-flex items-baseline gap-[0.2em] font-semibold tracking-tight ${LOGO_SIZE[size]}`}
    >
      <img src="/logo.svg" alt="" className="h-[0.92em] w-auto translate-y-[0.07em]" />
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
      <p className="mx-auto max-w-6xl px-4 py-6 text-xs text-zinc-500 sm:px-6">
        {/* A full page load: the guides are static pages, not app routes. */}
        <a href="/guides/" className="underline hover:text-zinc-400">
          Rating guides
        </a>{' '}
        ·{' '}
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
        · Puzzles and rating comparisons from the{' '}
        <a href="https://database.lichess.org/" className="underline hover:text-zinc-400">
          Lichess open database
        </a>{' '}
        (CC0) · Board by{' '}
        <a href="https://github.com/lichess-org/chessground" className="underline hover:text-zinc-400">
          chessground
        </a>{' '}
        (GPL-3.0) · Pieces by Colin M.L. Burnett (GPLv2+) ·{' '}
        <a href="/licences.txt" className="underline hover:text-zinc-400">
          All licences
        </a>
      </p>
    </footer>
  )
}

/* ------------------------------------------------------------------------------------------------
 * Verdicts, shared by Openings, Behaviour and Skills so they look the same everywhere
 * ---------------------------------------------------------------------------------------------- */

/** The verdict label: a tinted chip, stronger for clear findings. */
export function VerdictChip({ tone, strength, children, className = '' }: {
  tone: Tone
  strength: Strength
  children: ReactNode
  className?: string
}) {
  const c = strength && tone !== 'neutral' ? TONE_COLOUR[tone] : TONE_COLOUR.neutral
  const bg = strength && tone !== 'neutral' ? (strength === 'clear' ? '26' : '14') : '1a'
  return (
    <span
      className={`inline-block shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-center text-xs font-medium ${className}`}
      style={{ color: c, background: `${c}${bg}` }}
    >
      {children}
    </span>
  )
}

/** The round chevron on a row that opens: makes it obvious the row can be clicked. */
export function ExpandIcon({ open }: { open: boolean }) {
  return (
    <span
      aria-hidden
      className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-zinc-300 transition group-hover:bg-zinc-700 group-hover:text-zinc-100"
    >
      <svg viewBox="0 0 16 16" className={`size-3 transition ${open ? 'rotate-90' : ''}`}>
        <path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  )
}

/** A small label above a plot's dot, shown while the row is hovered. `left` is a CSS position. */
export function HoverValue({ left, colour, children }: { left: string; colour: string; children: ReactNode }) {
  return (
    <span
      className="pointer-events-none absolute bottom-full z-10 mb-1 -translate-x-1/2 whitespace-nowrap rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 text-xs font-semibold tabular-nums opacity-0 transition group-hover:opacity-100"
      style={{ left, color: colour }}
    >
      {children}
    </span>
  )
}
