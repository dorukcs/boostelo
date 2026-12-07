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
