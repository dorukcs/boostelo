export class PlayerNotFoundError extends Error {
  readonly username: string
  constructor(username: string) {
    super(`No player called "${username}" was found.`)
    this.name = 'PlayerNotFoundError'
    this.username = username
  }
}

export class RateLimitError extends Error {
  constructor() {
    super('The chess platform is limiting requests. Please wait a minute and try again.')
    this.name = 'RateLimitError'
  }
}

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, url: string) {
    super(`Request to ${url} failed with status ${status}.`)
    this.name = 'ApiError'
    this.status = status
  }
}

export type FetchFn = typeof fetch

/** Turns a non-OK response into one of the errors above. */
export function checkResponse(res: Response, url: string, username: string): void {
  if (res.ok) return
  if (res.status === 404) throw new PlayerNotFoundError(username)
  if (res.status === 429) throw new RateLimitError()
  throw new ApiError(res.status, url)
}

export class NetworkError extends Error {
  constructor(site: string) {
    super(`Couldn't reach ${site}. Check your connection and try again.`)
    this.name = 'NetworkError'
  }
}

/** Waits `ms`, or rejects early if the request is aborted. */
function wait(ms: number, signal?: AbortSignal | null): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason)
    const t = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => (clearTimeout(t), reject(signal.reason)), { once: true })
  })
}

export interface PoliteOptions {
  /** Shown in the error when the site can't be reached, e.g. "Lichess". */
  site: string
  /** How long to wait after a 429 without a Retry-After header. Lichess asks for a full minute. */
  waitMs?: number
  retries?: number
  sleep?: (ms: number, signal?: AbortSignal | null) => Promise<void>
}

/**
 * Fetch that backs off when the site limits requests (429: waits as asked, then retries) and
 * retries a dropped connection once, so a long download isn't lost to one hiccup.
 */
export async function fetchPolitely(fetchFn: FetchFn, url: string, init: RequestInit, opts: PoliteOptions): Promise<Response> {
  const { site, waitMs = 60_000, retries = 2, sleep = wait } = opts
  for (let attempt = 0; ; attempt++) {
    let res: Response
    try {
      res = await fetchFn(url, init)
    } catch (err) {
      if (init.signal?.aborted) throw err
      if (attempt >= 1) throw new NetworkError(site)
      await sleep(2000, init.signal)
      continue
    }
    if (res.status !== 429 || attempt >= retries) return res
    const after = Number(res.headers.get('Retry-After'))
    await sleep(after > 0 ? after * 1000 : waitMs, init.signal)
  }
}
