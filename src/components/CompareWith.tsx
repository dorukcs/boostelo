import { TARGET_GAP } from '../analytics/benchmarks'
import { about, useCompareWith, type BenchmarkState } from '../lib/useBenchmark'
import { Segmented } from './ui'

/** "Compare with: your opponents | players rated 200 higher", with what the second one means. */
export function CompareWithToggle({ bench }: { bench: BenchmarkState }) {
  const [choice, setChoice] = useCompareWith()
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-zinc-500">Compare with</span>
        <Segmented
          label="Compare with"
          size="sm"
          value={choice}
          onChange={setChoice}
          options={[
            { id: 'opponents', label: 'Your opponents' },
            { id: 'higher', label: `Players rated ${TARGET_GAP} higher` },
          ]}
        />
      </div>
      {choice === 'higher' && (
        <p className="max-w-3xl text-xs text-zinc-500">
          {bench.kind === 'ready' ? (
            <>
              Lichess players rated {about(bench.bench.target)}, {TARGET_GAP} above your level (
              {bench.bench.placed === 'rating'
                ? `your Lichess rating, ${bench.bench.level}`
                : `a rough placement, give or take about 200: your opponents make mistakes about as often as Lichess players rated ${about(bench.bench.level)}`}
              ), in the same kinds of positions. From games in the Lichess open database: a guide to the next step
              up, not a verdict.
            </>
          ) : bench.kind === 'loading' ? (
            'Loading the comparison…'
          ) : (
            <>{bench.reason} Until then, the page compares you with your opponents.</>
          )}
        </p>
      )}
    </div>
  )
}
