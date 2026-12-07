import { describe, expect, it, vi } from 'vitest'
import { RateLimitError } from './errors'
import { fetchLichessGames, normaliseLichessGame, type LichessGame } from './lichess'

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
    })
  })

  it('drops the extra trailing clock Lichess adds on resignation', () => {
    const g = normaliseLichessGame(game({ status: 'resign', clocks: [30000, 30000, 29850, 29700, 29000] }), 'alice')!
    expect(g.clocks).toEqual([300, 300, 298.5, 297])
  })

  it('treats a game with no winner as a draw', () => {
    expect(normaliseLichessGame(game({ winner: undefined, status: 'draw' }), 'bob')!.outcome).toBe('draw')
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
    expect(params.get('max')).toBe('50')
    expect(init.headers).toEqual({ Accept: 'application/x-ndjson' })
    expect(games.map((g) => g.id)).toEqual(['lichess:iet0Heir', 'lichess:two'])
    expect(complete).toBe(true)
  })

  it('is incomplete when Lichess sent as many games as asked, even if some were filtered out', async () => {
    const body = [game(), game({ id: 'b', variant: 'chess960' })].map((g) => JSON.stringify(g)).join('\n')
    const res = await fetchLichessGames('alice', { max: 2, fetchFn: async () => new Response(body) })
    expect(res.games).toHaveLength(1)
    expect(res.complete).toBe(false)
  })

  it('reports rate limiting', async () => {
    const fetchFn = async () => new Response('', { status: 429 })
    await expect(fetchLichessGames('alice', { fetchFn })).rejects.toBeInstanceOf(RateLimitError)
  })
})
