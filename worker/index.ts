/* The site's only server code. Cloudflare serves every file in dist/ directly; only /api/* reaches this
 * Worker (wrangler.jsonc `run_worker_first`).
 *   POST /api/event  one anonymous usage event from src/lib/track.ts, stored in D1
 *   GET  /api/stats  totals for the private /stats page, with the STATS_KEY secret in x-stats-key */

interface D1Result<T> {
  results: T[]
}
interface D1Statement {
  bind(...values: unknown[]): D1Statement
  run(): Promise<unknown>
  all<T>(): Promise<D1Result<T>>
}
interface D1Database {
  prepare(sql: string): D1Statement
}
interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
  DB: D1Database
  STATS_KEY?: string
}

const TYPES = new Set(['visit', 'start', 'done', 'example'])
const BACK = new Set(['new', '0', '1-7', '8-30', '30+', 'first-0', 'first-1-7', 'first-8-30', 'first-30+'])
const WORD = /^[a-z0-9._-]{0,60}$/
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit/i

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

async function event(request: Request, env: Env): Promise<Response> {
  if (BOT.test(request.headers.get('user-agent') ?? '')) return new Response(null, { status: 204 })
  let e: Record<string, unknown>
  try {
    const text = await request.text()
    if (text.length > 1000) return new Response(null, { status: 413 })
    e = JSON.parse(text)
  } catch {
    return new Response(null, { status: 400 })
  }
  const word = (k: string) => (typeof e[k] === 'string' && WORD.test(e[k] as string) ? (e[k] as string) : null)
  const [type, page, source, campaign, back] = [word('type'), word('page'), word('source'), word('campaign'), word('back')]
  const platform = word('platform') ?? ''
  const mode = word('mode') ?? ''
  if (!type || !TYPES.has(type) || page === null || !source || campaign === null || !back || !BACK.has(back)) {
    return new Response(null, { status: 400 })
  }
  const country = String((request as Request & { cf?: { country?: string } }).cf?.country ?? 'XX').slice(0, 2)
  await env.DB.prepare('INSERT INTO events (day, type, page, source, campaign, back, country, platform, mode) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(new Date().toISOString().slice(0, 10), type, page || 'other', source, campaign, back, country, platform, mode)
    .run()
  return new Response(null, { status: 204 })
}

const COUNTS = `SUM(type = 'visit') AS visits, SUM(type = 'start') AS starts, SUM(type = 'done') AS done,
  SUM(type = 'start' AND back = 'new') AS newStarts, SUM(type = 'start' AND back NOT IN ('new', '0')) AS returningStarts,
  SUM(type = 'example') AS examples`

async function stats(request: Request, env: Env, url: URL): Promise<Response> {
  if (!env.STATS_KEY || request.headers.get('x-stats-key') !== env.STATS_KEY) return json({ error: 'Wrong key' }, 401)
  const days = Math.min(365, Math.max(1, Number(url.searchParams.get('days')) || 30))
  const since = new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10)
  const q = <T,>(sql: string, ...args: unknown[]) => env.DB.prepare(sql).bind(...args).all<T>().then((r) => r.results)
  const [totals, daily, countries, sources, pages, retention] = await Promise.all([
    q(`SELECT ${COUNTS} FROM events WHERE day >= ?`, since),
    q(`SELECT day, ${COUNTS} FROM events WHERE day >= ? GROUP BY day ORDER BY day`, since),
    q(`SELECT country, ${COUNTS} FROM events WHERE day >= ? GROUP BY country ORDER BY starts DESC, visits DESC LIMIT 25`, since),
    q(`SELECT source, campaign, ${COUNTS} FROM events WHERE day >= ? GROUP BY source, campaign ORDER BY starts DESC, visits DESC LIMIT 25`, since),
    q(`SELECT page, COUNT(*) AS visits FROM events WHERE day >= ? AND type = 'visit' GROUP BY page ORDER BY visits DESC LIMIT 25`, since),
    // New analysers old enough to have had a week to come back, and first returns within a week, per country.
    q(
      `SELECT country,
        SUM(back = 'new' AND day >= ? AND day <= date('now', '-7 days')) AS cohort,
        SUM(back = 'first-1-7' AND day >= ?) AS cameBack
       FROM events WHERE type = 'start' GROUP BY country`,
      since,
      since,
    ),
  ])
  return json({ days, since, totals: totals[0], daily, countries, sources, pages, retention })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/api/event' && request.method === 'POST') return event(request, env)
    if (url.pathname === '/api/stats' && request.method === 'GET') return stats(request, env, url)
    if (url.pathname.startsWith('/api/')) return new Response(null, { status: 404 })
    return env.ASSETS.fetch(request)
  },
}
