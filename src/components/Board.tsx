import { Chessground } from '@lichess-org/chessground'
import type { Api } from '@lichess-org/chessground/api'
import type { Config } from '@lichess-org/chessground/config'
import type { DrawShape } from '@lichess-org/chessground/draw'
import type { Key } from '@lichess-org/chessground/types'
import { Chess, type Square } from 'chess.js'
import { useEffect, useRef } from 'react'
import './board.css'

/** Legal moves by square, as chessground wants them. */
function destsOf(chess: Chess): Map<Key, Key[]> {
  const dests = new Map<Key, Key[]>()
  for (const m of chess.moves({ verbose: true })) {
    const list = dests.get(m.from as Key) ?? []
    list.push(m.to as Key)
    dests.set(m.from as Key, list)
  }
  return dests
}

export interface BoardProps {
  fen: string
  orientation: 'white' | 'black'
  /** Who may move; null for a board that only shows. */
  movable: 'white' | 'black' | null
  lastMove?: [string, string] | null
  shapes?: DrawShape[]
  /** Whole squares to colour, by square: 'hint' (blue) or 'wrong' (red), styled in board.css. */
  squares?: Record<string, 'hint' | 'wrong'>
  onMove?: (from: Square, to: Square) => void
}

/** A chessground board driven by props: the position always comes from the parent. */
export function Board({ fen, orientation, movable, lastMove, shapes, squares, onMove }: BoardProps) {
  const el = useRef<HTMLDivElement>(null)
  const api = useRef<Api | null>(null)
  const move = useRef(onMove)
  useEffect(() => {
    move.current = onMove
  }, [onMove])

  useEffect(() => {
    api.current = Chessground(el.current!, {
      animation: { duration: 200 },
      highlight: { lastMove: true, check: true },
      drawable: { enabled: true, visible: true },
      movable: { free: false, showDests: true, events: { after: (from, to) => move.current?.(from as Square, to as Square) } },
      premovable: { enabled: false },
    })
    return () => api.current?.destroy()
  }, [])

  useEffect(() => {
    const chess = new Chess(fen)
    const turn = chess.turn() === 'w' ? 'white' : 'black'
    const config: Config = {
      fen,
      orientation,
      turnColor: turn,
      check: chess.inCheck(),
      lastMove: lastMove ? (lastMove as Key[]) : undefined,
      movable: { color: movable ?? undefined, dests: movable === turn ? destsOf(chess) : new Map() },
      highlight: { lastMove: true, check: true, custom: new Map(Object.entries(squares ?? {}) as [Key, string][]) },
    }
    api.current?.set(config)
    api.current?.setAutoShapes(shapes ?? [])
  }, [fen, orientation, movable, lastMove, shapes, squares])

  return <div ref={el} className="aspect-square w-full [container-type:inline-size]" />
}
