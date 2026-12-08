import { useEffect, useMemo, useState } from 'react'
import { loadBlunderModel, type BlunderModel } from '../analytics/blunderModel'
import {
  blunderRisk,
  referenceBand,
  riskFactors,
  riskMoves,
  shapSums,
  spread,
  type BlunderRisk,
  type RiskFactor,
  type RiskReference,
} from '../analytics/blunderRisk'
import { chesscomToLichess, lichessToChesscom } from '../analytics/ratingScale'
import type { AnalysedGame } from '../analytics/weaknesses'
import type { Game } from '../types/game'

/** Moves sampled for SHAP: enough for a steady average, quick enough to work out in the page. */
export const SHAP_MOVES = 1000

let reference: Promise<RiskReference> | null = null
function loadReference(): Promise<RiskReference> {
  reference ??= fetch('/blunders/reference.json').then((r) => {
    if (!r.ok) throw new Error(`reference: ${r.status}`)
    return r.json() as Promise<RiskReference>
  })
  reference.catch(() => {
    reference = null
  })
  return reference
}

export interface BlunderRiskState {
  status: 'waiting' | 'loading' | 'ready' | 'failed'
  risk: BlunderRisk | null
  /** Null while SHAP is being worked out (or with no typical players at the rating). */
  factors: RiskFactor[] | null
  /** How many moves the factors come from. */
  factorMoves: number
  /** The player's rating on Lichess's scale, which the model reads. */
  lichessRating: number | null
  /** Beyond the database's ratings (too few players there): expected is then for the nearest
   *  players it has, rated about `edge` on the player's own site, and the factors can't be compared. */
  outside: { side: 'above' | 'below'; edge: number } | null
}

/**
 * Blunder risk for the selection's analysed games, once there are `enough`. The model and the
 * reference figures load only then; SHAP runs in small slices so the page stays responsive.
 */
export function useBlunderRisk(games: Game[], analysed: AnalysedGame[], enough: boolean): BlunderRiskState {
  const [model, setModel] = useState<BlunderModel | null>(null)
  const [ref, setRef] = useState<RiskReference | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!enough) return
    let live = true
    Promise.all([loadBlunderModel(), loadReference()])
      .then(([m, r]) => {
        if (!live) return
        setModel(m)
        setRef(r)
      })
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [enough])

  const timeClass = games[0]?.timeClass ?? 'rapid'
  const platform = games[0]?.platform
  const moves = useMemo(() => {
    if (!model || !enough) return null
    const toLichess = platform === 'chesscom' ? (r: number) => chesscomToLichess(r, timeClass) : (r: number) => r
    return riskMoves(model, analysed, games, toLichess)
  }, [model, enough, analysed, games, platform, timeClass])
  const risk = useMemo(() => (moves ? blunderRisk(moves, timeClass) : null), [moves, timeClass])
  const lichessRating = useMemo(() => {
    const r = games[0]?.ratingAfter
    if (!r) return null
    return platform === 'chesscom' ? chesscomToLichess(r, timeClass) : r
  }, [games, platform, timeClass])

  const [factors, setFactors] = useState<{ for: unknown; list: RiskFactor[] | null; moves: number } | null>(null)
  useEffect(() => {
    if (!model || !ref || !moves?.length || lichessRating === null) return
    const band = referenceBand(ref, timeClass, lichessRating)
    const sample = spread(moves, SHAP_MOVES)
    const sums = new Float64Array(model.features.length)
    let i = 0
    let timer = 0
    const step = () => {
      const t0 = performance.now()
      while (i < sample.length && performance.now() - t0 < 12) shapSums(model, [sample[i++]], sums)
      if (i < sample.length) {
        timer = window.setTimeout(step, 0)
        return
      }
      const mean = Array.from(sums, (s) => s / sample.length)
      setFactors({ for: moves, list: band ? riskFactors(mean, band.shap) : null, moves: sample.length })
    }
    timer = window.setTimeout(step, 0)
    return () => window.clearTimeout(timer)
  }, [model, ref, moves, timeClass, lichessRating])

  const outside = useMemo(() => {
    if (!ref || lichessRating === null) return null
    const bands = Object.keys(ref.bands[timeClass]).map(Number)
    if (!bands.length) return null
    const lo = Math.min(...bands)
    const hi = Math.max(...bands) + 100
    // The edge in the player's own site's terms, so a Chess.com player never reads a Lichess rating.
    const own = (r: number) => (platform === 'chesscom' ? Math.round(lichessToChesscom(r, timeClass) / 50) * 50 : r)
    if (lichessRating >= hi + 100) return { side: 'above' as const, edge: own(hi) }
    if (lichessRating < lo - 100) return { side: 'below' as const, edge: own(lo) }
    return null
  }, [ref, lichessRating, timeClass, platform])

  const current = factors && factors.for === moves ? factors : null
  return {
    status: failed ? 'failed' : !enough ? 'waiting' : risk ? 'ready' : 'loading',
    risk,
    factors: current?.list ?? null,
    factorMoves: current?.moves ?? 0,
    lichessRating,
    outside,
  }
}
