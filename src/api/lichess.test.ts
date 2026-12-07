import { describe, expect, it, vi } from 'vitest'
import { RateLimitError } from './errors'
import { fetchLichessGames, fetchLichessProfile, normaliseLichessGame, type LichessGame } from './lichess'

function game(overrides: Partial<LichessGame> = {}): LichessGame {
  return {
    id: 'iet0Heir',
    rated: true,
    variant: 'standard',
    speed: 'blitz',
    lastMoveAt: 1_700_000_000_000,
    status: 'mate',
    players: {
      white: { user: { name: 'Alice', id: 'alice' }, rating: 1500, ratingDiff: -6 },
      black: { user: { name: 'Bob', id: 'bob' }, rating: 1550, ratingDiff: 6 },
    },
    winner: 'black',
    opening: { eco: 'C00', name: 'French Defense' },
    moves: 'e4 e6 d4 d5',
    clock: { initial: 300, increment: 3 },
    clocks: [30000, 30000, 29850, 29700],
    analysis: [{ eval: 20 }, { eval: 25 }, { eval: 30 }, { mate: -3 }],
    ...overrides,
  }
}

describe('normaliseLichessGame', () => {
  it('normalises a game with clocks and evals', () => {
    expect(normaliseLichessGame(game(), 'Alice')).toEqual({
      id: 'lichess:iet0Heir',
      platform: 'lichess',
      url: 'https://lichess.org/iet0Heir',
      timeClass: 'blitz',
      rated: true,
      endedAt: 1_700_000_000_000,
      colour: 'white',
      outcome: 'loss',
      termination: 'mate',
      playerRating: 1500,
      ratingAfter: 1494,
      opponentRating: 1550,
      opponentName: 'Bob',
      timeControl: { initial: 300, increment: 3 },
      opening: { eco: 'C00', name: 'French Defense' },
      moves: ['e4', 'e6', 'd4', 'd5'],
      clocks: [300, 300, 298.5, 297],
      evals: [{ cp: 20 }, { cp: 25 }, { cp: 30 }, { mate: -3 }],
      bestMoves: [null, null, null, null],
    })
  })

  it('drops the extra trailing clock Lichess adds on resignation', () => {
    const g = normaliseLichessGame(game({ status: 'resign', clocks: [30000, 30000, 29850, 29700, 29000] }), 'alice')!
    expect(g.clocks).toEqual([300, 300, 298.5, 297])
  })

  it('treats a game with no winner as a draw', () => {
    expect(normaliseLichessGame(game({ winner: undefined, status: 'draw' }), 'bob')!.outcome).toBe('draw')
  })

  it('keeps Lichess\'s best moves alongside the evals', () => {
    const g = normaliseLichessGame(
      game({ analysis: [{ eval: 20 }, { eval: 25 }, { eval: 300, best: 'e7e5' }, { mate: -3 }] }),
      'alice',
    )!
    expect(g.bestMoves).toEqual([null, null, 'e7e5', null])
  })

  it('leaves evals null when the game was not analysed', () => {
    expect(normaliseLichessGame(game({ analysis: undefined }), 'alice')!.evals).toBeNull()
  })

  it('skips aborted, bullet, variant and correspondence games', () => {
    expect(normaliseLichessGame(game({ status: 'aborted' }), 'alice')).toBeNull()
    expect(normaliseLichessGame(game({ speed: 'bullet' }), 'alice')).toBeNull()
    expect(normaliseLichessGame(game({ variant: 'chess960' }), 'alice')).toBeNull()
    expect(normaliseLichessGame(game({ clock: undefined }), 'alice')).toBeNull()
  })

  it('names anonymous opponents', () => {
    const g = normaliseLichessGame(game({ players: { white: { user: { name: 'Alice', id: 'alice' }, rating: 1500 }, black: {} } }), 'alice')!
    expect(g.opponentName).toBe('Anonymous')
  })
})

describe('fetchLichessGames', () => {
  it('asks for ndjson with clocks, evals and openings, and parses each line', async () => {
    const body = [game(), game({ id: 'two' })].map((g) => JSON.stringify(g)).join('\n') + '\n'
    const fetchFn = vi.fn(async () => new Response(body))
    const { games, complete } = await fetchLichessGames('Alice', { max: 50, fetchFn: fetchFn as unknown as typeof fetch })

    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    const params = new URL(url).searchParams
    expect(url.startsWith('https://lichess.org/api/games/user/Alice?')).toBe(true)
    expect(params.get('perfType')).toBe('rapid,blitz')
    expect(params.get('clocks')).toBe('true')
    expect(params.get('evals')).toBe('true')
    // A few extra, since Lichess counts games we drop.
    expect(params.get('max')).toBe('58')
    expect(init.headers).toEqual({ Accept: 'application/x-ndjson' })
    expect(games.map((g) => g.id)).toEqual(['lichess:iet0Heir', 'lichess:two'])
    expect(complete).toBe(true)
  })

  it('trims to max and is incomplete when Lichess sent every game asked for', async () => {
    // max 1 asks for 7; send 7, one of them a variant game that gets dropped.
    const raws = [game({ id: 'v', variant: 'chess960' }), ...Array.from({ length: 6 }, (_, i) => game({ id: `g${i}`, lastMoveAt: i }))]
    const body = raws.map((g) => JSON.stringify(g)).join('\n')
    const res = await fetchLichessGames('alice', { max: 1, fetchFn: async () => new Response(body) })
    expect(res.games.map((g) => g.id)).toEqual(['lichess:g5'])
    expect(res.complete).toBe(false)
  })

  it('asks for one game type when given', async () => {
    const fetchFn = vi.fn(async () => new Response(''))
    await fetchLichessGames('alice', { timeClass: 'rapid', fetchFn: fetchFn as unknown as typeof fetch })
    const [url] = fetchFn.mock.calls[0] as unknown as [string]
    expect(new URL(url).searchParams.get('perfType')).toBe('rapid')
  })

  it('waits a minute after rate limiting, and reports it if it persists', async () => {
    vi.useFakeTimers()
    try {
      let calls = 0
      const fetchFn = async () => (calls++, new Response('', { status: 429 }))
      const result = expect(fetchLichessGames('alice', { fetchFn })).rejects.toBeInstanceOf(RateLimitError)
      await vi.advanceTimersByTimeAsync(120_000)
      await result
      expect(calls).toBe(3)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('fetchLichessProfile', () => {
  it('reads game totals and ratings per type', async () => {
    const fetchFn = async () =>
      Response.json({ username: 'Alice', perfs: { blitz: { games: 120, rating: 1650 }, rapid: { games: 0, rating: 1500 } } })
    expect(await fetchLichessProfile('alice', { fetchFn })).toEqual({
      username: 'Alice',
      modes: { rapid: { games: 0, rating: null, best: null }, blitz: { games: 120, rating: 1650, best: null } },
    })
  })
})
