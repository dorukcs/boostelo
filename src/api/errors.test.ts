import { describe, expect, it } from 'vitest'
import { fetchPolitely, NetworkError } from './errors'

const response = (status: number, headers: Record<string, string> = {}) => new Response('', { status, headers })

describe('fetchPolitely', () => {
  it('waits as asked after a 429 and retries', async () => {
    const replies = [response(429, { 'Retry-After': '5' }), response(429), response(200)]
    const waits: number[] = []
    const res = await fetchPolitely(async () => replies.shift()!, 'u', {}, {
      site: 'Lichess',
      sleep: async (ms) => void waits.push(ms),
    })
    expect(res.status).toBe(200)
    expect(waits).toEqual([5000, 60_000])
  })

  it('gives up after the retries, returning the 429 for the caller to report', async () => {
    const res = await fetchPolitely(async () => response(429), 'u', {}, { site: 'Lichess', retries: 1, sleep: async () => {} })
    expect(res.status).toBe(429)
  })

  it('retries a dropped connection once, then says the site is unreachable', async () => {
    let calls = 0
    const flaky = async () => {
      calls++
      if (calls === 1) throw new TypeError('Failed to fetch')
      return response(200)
    }
    expect((await fetchPolitely(flaky, 'u', {}, { site: 'Lichess', sleep: async () => {} })).status).toBe(200)
    const down = async (): Promise<Response> => {
      throw new TypeError('Failed to fetch')
    }
    await expect(fetchPolitely(down, 'u', {}, { site: 'Chess.com', sleep: async () => {} })).rejects.toBeInstanceOf(NetworkError)
  })
})
