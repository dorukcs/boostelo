import { describe, expect, it } from 'vitest'
import { chesscomToLichess } from './ratingScale'

describe('chesscomToLichess', () => {
  it("reads ChessGoals' blitz table, between its rows too", () => {
    expect(chesscomToLichess(1400, 'blitz')).toBe(1685)
    expect(chesscomToLichess(1425, 'blitz')).toBe(1703)
    expect(chesscomToLichess(2200, 'blitz')).toBe(2210)
  })
  it("uses the same-username fit for rapid, then the narrowing gap above it", () => {
    // Chess.com = 1.0741 × Lichess − 495.04, so Lichess 1200 is Chess.com 794.
    expect(chesscomToLichess(794, 'rapid')).toBe(1200)
    expect(chesscomToLichess(1223.5, 'rapid')).toBe(1600)
    expect(chesscomToLichess(1400, 'rapid')).toBe(1743)
  })
  it('rises steadily, so +200 on Chess.com is always higher on Lichess', () => {
    for (const tc of ['rapid', 'blitz'] as const) {
      for (let r = 400; r < 3000; r += 50) expect(chesscomToLichess(r + 50, tc)).toBeGreaterThan(chesscomToLichess(r, tc))
    }
  })
})
