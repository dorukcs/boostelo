import { useMemo, useState } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { RatingPoint } from '../analytics/overview'
import { shortDate } from '../lib/format'
import { Card, Segmented } from './ui'

type Range = '30d' | '90d' | 'all'
const DAY = 24 * 60 * 60 * 1000
const RANGE_DAYS: Record<Range, number> = { '30d': 30, '90d': 90, all: Infinity }
/** The brand green; a single series, so it needn't match the results palette. */
const LINE = '#00d58c'

export function RatingChart({ series }: { series: RatingPoint[] }) {
  const [range, setRange] = useState<Range>('all')
  const latest = series.at(-1)?.t ?? 0

  const data = useMemo(() => {
    const from = latest - RANGE_DAYS[range] * DAY
    return series.filter((p) => p.t >= from)
  }, [series, range, latest])

  // A range with fewer than two games has no line to draw.
  const hasEnough = (r: Range) => series.filter((p) => p.t >= latest - RANGE_DAYS[r] * DAY).length >= 2

  return (
    <Card
      title="Rating progression"
      aside={
        <Segmented
          label="Time range"
          size="sm"
          value={range}
          onChange={setRange}
          options={[
            { id: '30d', label: '30D', disabled: !hasEnough('30d') },
            { id: '90d', label: '90D', disabled: !hasEnough('90d') },
            { id: 'all', label: 'All' },
          ]}
        />
      }
    >
      {data.length < 2 ? (
        <p className="py-16 text-center text-sm text-zinc-500">Not enough rated games to draw a chart yet.</p>
      ) : (
        <div className="h-64" role="img" aria-label={`Rating from ${data[0].rating} to ${data.at(-1)!.rating}`}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -12 }}>
              <defs>
                <linearGradient id="rating-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={LINE} stopOpacity={0.25} />
                  <stop offset="100%" stopColor={LINE} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="#27272a" />
              <XAxis
                dataKey="t"
                type="number"
                scale="time"
                domain={['dataMin', 'dataMax']}
                tickFormatter={shortDate}
                tick={{ fill: '#71717a', fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: '#3f3f46' }}
                minTickGap={40}
              />
              <YAxis
                domain={['dataMin - 20', 'dataMax + 20']}
                allowDecimals={false}
                tick={{ fill: '#71717a', fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={52}
              />
              <Tooltip
                cursor={{ stroke: '#52525b', strokeWidth: 1 }}
                content={({ active, payload }) => {
                  const p = payload?.[0]?.payload as RatingPoint | undefined
                  if (!active || !p) return null
                  return (
                    <div className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs shadow-lg">
                      <p className="text-zinc-400">{shortDate(p.t)}</p>
                      <p className="mt-0.5 text-sm font-semibold text-zinc-100 tabular-nums">{p.rating}</p>
                    </div>
                  )
                }}
              />
              <Area
                type="linear"
                dataKey="rating"
                stroke={LINE}
                strokeWidth={2}
                fill="url(#rating-fill)"
                dot={false}
                activeDot={{ r: 4, stroke: '#18181b', strokeWidth: 2, fill: LINE }}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  )
}
