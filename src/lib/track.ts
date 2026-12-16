/* Anonymous usage counts, sent to the site's own Worker (worker/index.ts). No cookies, no user IDs:
 * each event says only what happened, where the visit came from and how long since this browser last
 * analysed games. Only boostelo.app sends anything; local builds and previews stay silent. */
import type { Platform, TimeClass } from '../types/game'

/**
 * Counts a visit once per tab session, and keeps where it came from (utm_source / utm_campaign, else the
 * referring site) for the session's later events. Self-contained, because the static guide pages inline
 * it as source text (`String(sendVisit)`).
 */
export function sendVisit() {
  try {
    if (!/^(www\.)?boostelo\.app$/.test(location.hostname) || sessionStorage.getItem('boostelo:visit')) return
    const q = new URLSearchParams(location.search)
    const ref = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : ''
    const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 60)
    const source = clean(q.get('utm_source') || (ref && ref !== 'boostelo.app' ? ref : 'direct')) || 'direct'
    const campaign = clean(q.get('utm_campaign') || '')
    sessionStorage.setItem('boostelo:visit', JSON.stringify({ source, campaign }))
    const p = location.pathname
    // Dashboard addresses hold a username: send only the kind of page.
    const page = p === '/' ? 'home' : /^\/(chesscom|lichess)\//.test(p) ? 'dashboard' : p.startsWith('/example/') ? 'example' : clean(p.replace(/\//g, '_')) || 'other'
    const last = localStorage.getItem('boostelo:last-analysed')
    const days = last ? Math.floor((Date.now() - Date.parse(last)) / 86_400_000) : -1
    const back = days < 0 ? 'new' : days < 1 ? '0' : days <= 7 ? '1-7' : days <= 30 ? '8-30' : '30+'
    navigator.sendBeacon('/api/event', JSON.stringify({ type: 'visit', page, source, campaign, back }))
  } catch {
    // Counting must never break the page.
  }
}

const LAST = 'boostelo:last-analysed'
const FIRST = 'boostelo:first-analysed'
const RETURNED = 'boostelo:came-back'
const SENT = 'boostelo:events-sent'
const today = () => new Date().toISOString().slice(0, 10)
const daysSince = (date: string) => Math.floor((Date.now() - Date.parse(date)) / 86_400_000)
const bucket = (days: number) => (days < 1 ? '0' : days <= 7 ? '1-7' : days <= 30 ? '8-30' : '30+')

/**
 * How long since this browser last analysed, for the stats. The first start is 'new'; the first return
 * on a later day is 'first-<days since the first start>', counted once per browser, so the share of new
 * analysers who come back can be estimated without any ID. Dates stay on the device; only buckets are sent.
 */
function backBucket(starting: boolean): string {
  const first = localStorage.getItem(FIRST)
  const last = localStorage.getItem(LAST)
  if (!starting) return last ? bucket(daysSince(last)) : 'new'
  localStorage.setItem(LAST, today())
  if (!first) {
    localStorage.setItem(FIRST, today())
    return 'new'
  }
  if (!localStorage.getItem(RETURNED) && daysSince(first) >= 1) {
    localStorage.setItem(RETURNED, '1')
    return `first-${bucket(daysSince(first))}`
  }
  return last ? bucket(daysSince(last)) : '0'
}

/**
 * start: a player's dashboard opened; done: 20 of their games analysed (enough for their skills);
 * example: a saved example opened. Each once per tab session and player.
 */
export function track(type: 'start' | 'done' | 'example', key: string, extra: { platform?: Platform; mode?: TimeClass | null } = {}) {
  try {
    if (!/^(www\.)?boostelo\.app$/.test(location.hostname)) return
    const sent: string[] = JSON.parse(sessionStorage.getItem(SENT) ?? '[]')
    const id = `${type}:${key}`
    if (sent.includes(id)) return
    sessionStorage.setItem(SENT, JSON.stringify([...sent, id]))
    const visit = JSON.parse(sessionStorage.getItem('boostelo:visit') ?? '{}') as { source?: string; campaign?: string }
    const body = {
      type,
      page: type === 'example' ? 'example' : 'dashboard',
      source: visit.source ?? 'direct',
      campaign: visit.campaign ?? '',
      back: backBucket(type === 'start'),
      platform: extra.platform ?? '',
      mode: extra.mode ?? '',
    }
    navigator.sendBeacon('/api/event', JSON.stringify(body))
  } catch {
    // Counting must never break the page.
  }
}
