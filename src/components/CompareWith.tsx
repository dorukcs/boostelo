import { TARGET_GAP } from '../analytics/benchmarks'
import { about, useCompareWith, type Benchmark, type BenchmarkState } from '../lib/useBenchmark'
import { Segmented } from './ui'

/**
 * "Compare with: your opponents | players rated 200 higher", with what the database comparison
 * means. With `level` (Skills) the first choice is the database's players at the player's rating.
 */
export function CompareWithToggle({ bench, level = false }: { bench: BenchmarkState; level?: boolean }) {
  const [choice, setChoice] = useCompareWith()
  const fromDatabase = choice === 'higher' || level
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
            { id: 'opponents', label: level ? 'Players at your rating' : 'Your opponents' },
            { id: 'higher', label: `Players rated ${TARGET_GAP} higher` },
          ]}
        />
      </div>
      {fromDatabase && (
        <p className="max-w-3xl text-xs text-zinc-500">
          {bench.kind === 'ready' ? (
            <DatabaseNote bench={bench.bench} higher={choice === 'higher'} />
          ) : bench.kind === 'loading' ? (
            'Loading the comparison…'
          ) : (
            <>{bench.reason} Until then, the page compares you with your opponents in the same games.</>
          )}
        </p>
      )}
    </div>
  )
}

function DatabaseNote({ bench, higher }: { bench: Benchmark; higher: boolean }) {
  const site = bench.platform === 'lichess' ? 'Lichess' : 'Chess.com'
  return (
    <>
      {higher
        ? `Players rated ${about(bench.targetRating)} on ${site}, ${TARGET_GAP} above your ${bench.rating}, in the same kinds of positions. A guide to the next step up, not a verdict.`
        : `Players rated ${about(bench.rating)} on ${site}, like you, in the same kinds of positions.`}
    </>
  )
}
