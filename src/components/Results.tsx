import type { Overview, Record3 } from '../analytics/overview'
import { pct, RESULT_COLOUR, signedPts } from '../lib/format'
import type { Outcome } from '../types/game'
import { Card } from './ui'

const LABEL: Record<Outcome, string> = { win: 'Wins', draw: 'Draws', loss: 'Losses' }
const LETTER: Record<Outcome, string> = { win: 'W', draw: 'D', loss: 'L' }
const SINGULAR: Record<Outcome, string> = { win: 'Win', draw: 'Draw', loss: 'Loss' }

/** A horizontal stacked bar of wins, draws and losses, with a 2px gap between segments. */
export function ResultBar({ r, height = 'h-3' }: { r: Record3; height?: string }) {
  const parts: [Outcome, number][] = [
    ['win', r.wins],
    ['draw', r.draws],
    ['loss', r.losses],
  ]
  return (
    <div className={`flex ${height} gap-[2px] overflow-hidden rounded`}>
      {parts
        .filter(([, n]) => n > 0)
        .map(([o, n]) => (
          <div
            key={o}
            title={`${LABEL[o]}: ${n} (${pct(n / r.games)})`}
            style={{ width: `${(n / r.games) * 100}%`, background: RESULT_COLOUR[o] }}
            className="first:rounded-l last:rounded-r"
          />
        ))}
    </div>
  )
}

function Legend({ r }: { r: Record3 }) {
  return (
    <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
      {(['win', 'draw', 'loss'] as const).map((o) => {
        const n = o === 'win' ? r.wins : o === 'draw' ? r.draws : r.losses
        return (
          <div key={o}>
            <dt className="flex items-center gap-1.5 text-xs text-zinc-400">
              <span className="size-2.5 rounded-sm" style={{ background: RESULT_COLOUR[o] }} />
              {LABEL[o]}
            </dt>
            <dd className="mt-0.5 font-semibold tabular-nums">
              {n} <span className="font-normal text-zinc-500">· {pct(r.games ? n / r.games : 0)}</span>
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

export function ResultsCard({ o }: { o: Overview }) {
  return (
    <Card title="Game results">
      <ResultBar r={o.all} />
      <Legend r={o.all} />
      <div className="mt-6 space-y-4 border-t border-zinc-800 pt-5">
        {(['white', 'black'] as const).map((c) => {
          const r = o.byColour[c]
          return (
            <div key={c}>
              <div className="mb-1.5 flex items-baseline justify-between text-sm">
                <span className="flex items-center gap-2">
                  <span
                    className={`size-3 rounded-sm border border-zinc-600 ${c === 'white' ? 'bg-zinc-100' : 'bg-zinc-950'}`}
                  />
                  As {c}
                  <span className="text-zinc-500">· {r.games} games</span>
                </span>
                <span className="tabular-nums">
                  {r.games ? pct(r.score) : '–'} <span className="text-zinc-500">score</span>
                </span>
              </div>
              {r.games > 0 && <ResultBar r={r} height="h-2" />}
            </div>
          )
        })}
      </div>
    </Card>
  )
}

export function FormCard({ o }: { o: Overview }) {
  return (
    <Card title="Recent form">
      <div className="flex flex-wrap gap-1.5" aria-label="Last 10 results, newest first">
        {o.form.map((r, i) => (
          <span
            key={i}
            title={SINGULAR[r]}
            className="grid size-8 place-items-center rounded-md text-xs font-bold text-zinc-950"
            style={{ background: RESULT_COLOUR[r] }}
          >
            {LETTER[r]}
          </span>
        ))}
      </div>
      <p className="mt-2 text-xs text-zinc-500">Newest first</p>

      <table className="mt-5 w-full text-sm">
        <caption className="sr-only">Score against the score expected from ratings</caption>
        <thead>
          <tr className="text-left text-xs text-zinc-500">
            <th className="pb-2 font-medium">Games</th>
            <th className="pb-2 text-right font-medium">Score</th>
            <th className="pb-2 text-right font-medium">Expected</th>
            <th className="pb-2 text-right font-medium">Difference</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {o.recent.map(({ label, record: r }) => {
            const diff = r.score - r.expected
            return (
              <tr key={label} className="border-t border-zinc-800">
                <td className="py-2">{label}</td>
                <td className="py-2 text-right">{pct(r.score)}</td>
                <td className="py-2 text-right text-zinc-400">{pct(r.expected)}</td>
                <td className="py-2 text-right">
                  <span aria-hidden className={diff >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                    {diff >= 0 ? '▲' : '▼'}{' '}
                  </span>
                  {signedPts(diff)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-zinc-500">
        Expected score comes from the rating gap with each opponent. Beating it means you're
        playing above your rating.
      </p>
    </Card>
  )
}
