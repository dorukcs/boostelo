import { describe, expect, it, vi } from 'vitest'
import type { Game } from '../types/game'
import {
  fetchChessComGames,
  fetchChessComProfile,
  fillPreGameRatings,
  normaliseChessComGame,
  openingNameFromUrl,
  parseTimeControl,
  type ChessComGame,
} from './chesscom'
import { PlayerNotFoundError } from './errors'

const PGN = `[Event "Live Chess"]
[Site "Chess.com"]
[White "Alice"]
[Black "Bob"]
[Result "0-1"]
[ECO "B12"]
[ECOUrl "https://www.chess.com/openings/Caro-Kann-Defense-Advance-Variation-3...Bf5"]
[TimeControl "600"]

1. e4 {[%clk 0:09:58.1]} 1... c6 {[%clk 0:09:57]} 2. d4 {[%clk 0:09:50.5]} 2... d5 {[%clk 0:09:55]} 3. e5 {[%clk 0:09:40]} 3... Bf5 {[%clk 0:09:30.2]} 0-1`

function game(overrides: Partial<ChessComGame> = {}): ChessComGame {
  return {
    url: 'https://www.chess.com/game/live/1',
    uuid: 'abc',
    pgn: PGN,
    time_control: '600',
    time_class: 'rapid',
    rated: true,
    end_time: 1_700_000_000,
    rules: 'chess',
    white: { username: 'Alice', rating: 1400, result: 'resigned' },
    black: { username: 'Bob', rating: 1450, result: 'win' },
    ...overrides,
  }
}

describe('parseTimeControl', () => {
  it('reads base and increment', () => {
    expect(parseTimeControl('600')).toEqual({ initial: 600, increment: 0 })
    expect(parseTimeControl('180+2')).toEqual({ initial: 180, increment: 2 })
  })
  it('rejects daily controls', () => {
    expect(parseTimeControl('1/86400')).toBeNull()
  })
})

describe('openingNameFromUrl', () => {
  it('drops the move tail', () => {
    expect(
      openingNameFromUrl('https://www.chess.com/openings/Caro-Kann-Defense-Advance-Variation-3...Bf5'),
    ).toBe('Caro Kann Defense Advance Variation')
    expect(openingNameFromUrl('https://www.chess.com/openings/Italian-Game-4.Nf3')).toBe('Italian Game')
    expect(
      openingNameFromUrl('https://www.chess.com/openings/Alapin-Sicilian-Defense-Barmen-Defense...10.O-O-Bxc3'),
    ).toBe('Alapin Sicilian Defense Barmen Defense')
  })
  it('handles missing urls', () => {
    expect(openingNameFromUrl(null)).toBeNull()
    expect(openingNameFromUrl('https://www.chess.com/openings/Undefined')).toBeNull()
  })
})

describe('normaliseChessComGame', () => {
  it('normalises from the loser’s side', () => {
    const g = normaliseChessComGame(game(), 'alice')!
    expect(g).toMatchObject({
      id: 'chesscom:abc',
      platform: 'chesscom',
      timeClass: 'rapid',
      colour: 'white',
      outcome: 'loss',
      termination: 'resigned',
      playerRating: 1400,
      ratingAfter: 1400,
      opponentRating: 1450,
      opponentName: 'Bob',
      endedAt: 1_700_000_000_000,
      timeControl: { initial: 600, increment: 0 },
      opening: { eco: 'B12', name: 'Caro Kann Defense Advance Variation' },
      moves: ['e4', 'c6', 'd4', 'd5', 'e5', 'Bf5'],
      evals: null,
    })
    expect(g.clocks).toEqual([598.1, 597, 590.5, 595, 580, 570.2])
  })

  it('normalises from the winner’s side, recording how the opponent lost', () => {
    const g = normaliseChessComGame(game(), 'BOB')!
    expect(g.colour).toBe('black')
    expect(g.outcome).toBe('win')
    expect(g.termination).toBe('resigned')
  })

  it('treats agreed and repetition as draws', () => {
    const g = normaliseChessComGame(
      game({
        white: { username: 'Alice', rating: 1400, result: 'agreed' },
        black: { username: 'Bob', rating: 1450, result: 'agreed' },
      }),
      'alice',
    )!
    expect(g.outcome).toBe('draw')
  })

  it('skips bullet, daily, variants and other players’ games', () => {
    expect(normaliseChessComGame(game({ time_class: 'bullet' }), 'alice')).toBeNull()
    expect(normaliseChessComGame(game({ time_class: 'daily' }), 'alice')).toBeNull()
    expect(normaliseChessComGame(game({ rules: 'chess960' }), 'alice')).toBeNull()
    expect(normaliseChessComGame(game(), 'carol')).toBeNull()
  })
})

describe('fetchChessComGames', () => {
  it('fetches months newest first and respects maxMonths', async () => {
    const fetchFn = vi.fn(async (url: string) => {
      if (url.endsWith('/archives')) {
        return Response.json({ archives: ['m/2024/01', 'm/2024/02', 'm/2024/03'] })
      }
      return Response.json({ games: [game({ uuid: url, end_time: url.endsWith('03') ? 3 : 2 })] })
    })
    const { games, complete } = await fetchChessComGames('Alice', { maxMonths: 2, fetchFn: fetchFn as typeof fetch })
    expect(fetchFn.mock.calls.map((c) => c[0])).toEqual([
      'https://api.chess.com/pub/player/alice/games/archives',
      'm/2024/03',
      'm/2024/02',
    ])
    expect(games.map((g) => g.id)).toEqual(['chesscom:m/2024/03', 'chesscom:m/2024/02'])
    expect(complete).toBe(false)
  })

  it('stops once maxGames are collected and says the history is incomplete', async () => {
    const fetchFn = vi.fn(async (url: string) =>
      url.endsWith('/archives')
        ? Response.json({ archives: ['m/1', 'm/2', 'm/3'] })
        : Response.json({ games: [game({ uuid: `${url}a` }), game({ uuid: `${url}b` })] }),
    )
    const res = await fetchChessComGames('alice', { maxGames: 3, fetchFn: fetchFn as typeof fetch })
    expect(fetchFn).toHaveBeenCalledTimes(3) // archives + two months
    expect(res.games).toHaveLength(3)
    expect(res.complete).toBe(false)
  })

  it('is complete when every month was fetched', async () => {
    const fetchFn = async (url: string) =>
      url.endsWith('/archives') ? Response.json({ archives: ['m/1'] }) : Response.json({ games: [game()] })
    const res = await fetchChessComGames('alice', { maxGames: 5, fetchFn: fetchFn as typeof fetch })
    expect(res.complete).toBe(true)
  })

  it('reports unknown players', async () => {
    const fetchFn = async () => new Response('{}', { status: 404 })
    await expect(fetchChessComGames('nobody', { fetchFn })).rejects.toBeInstanceOf(PlayerNotFoundError)
  })
})

describe('fillPreGameRatings', () => {
  const g = (id: string, timeClass: Game['timeClass'], ratingAfter: number) =>
    ({ id, timeClass, playerRating: ratingAfter, ratingAfter }) as Game

  it('starts each game from the previous same-class game’s rating', () => {
    // Newest first.
    const out = fillPreGameRatings([
      g('r3', 'rapid', 1420),
      g('b1', 'blitz', 1300),
      g('r2', 'rapid', 1410),
      g('r1', 'rapid', 1400),
    ])
    expect(out.map((x) => [x.id, x.playerRating, x.ratingAfter])).toEqual([
      ['r3', 1410, 1420],
      ['b1', 1300, 1300],
      ['r2', 1400, 1410],
      ['r1', 1400, 1400],
    ])
  })
})

describe('fetchChessComGames with a time class', () => {
  it('keeps and counts only that game type', async () => {
    const fetchFn = async (url: string) =>
      url.endsWith('/archives')
        ? Response.json({ archives: ['m/1', 'm/2'] })
        : Response.json({ games: [game({ uuid: `${url}r` }), game({ uuid: `${url}b`, time_class: 'blitz' })] })
    const res = await fetchChessComGames('alice', { timeClass: 'blitz', maxGames: 1, fetchFn: fetchFn as typeof fetch })
    expect(res.games.map((g) => g.id)).toEqual(['chesscom:m/2b'])
    expect(res.complete).toBe(false)
  })
})

describe('fetchChessComProfile', () => {
  it('reads totals, current and best ratings, and the capitalised name', async () => {
    const fetchFn = async (url: string) =>
      url.endsWith('/stats')
        ? Response.json({
            chess_rapid: { last: { rating: 1417 }, best: { rating: 1450 }, record: { win: 300, loss: 250, draw: 70 } },
          })
        : Response.json({ username: 'alice', url: 'https://www.chess.com/member/Alice' })
    expect(await fetchChessComProfile('ALICE', { fetchFn: fetchFn as typeof fetch })).toEqual({
      username: 'Alice',
      modes: {
        rapid: { games: 620, rating: 1417, best: 1450 },
        blitz: { games: 0, rating: null, best: null },
      },
    })
  })
})
