/* The private /stats page: the owner's view of the anonymous usage counts (worker/index.ts). Static HTML
 * with this script; the numbers load only with the STATS_KEY secret, kept in this browser once typed. */

export const STATS_BODY = `
<main class="mx-auto max-w-5xl px-5 py-10 text-zinc-100">
  <h1 class="text-3xl font-bold tracking-tight">BoostElo stats</h1>
  <p class="mt-2 text-sm text-zinc-400">Anonymous counts: no cookies or user IDs. Each visit, analysis and return is counted once per tab session.</p>
  <form id="f" class="mt-6 flex flex-wrap items-center gap-2">
    <input id="key" type="password" placeholder="Stats key" autocomplete="current-password" class="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm outline-none focus:border-brand" />
    <select id="days" class="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm">
      <option value="7">Last 7 days</option><option value="30" selected>Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last year</option>
    </select>
    <button class="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-brand-hover">Show</button>
    <span id="msg" class="text-sm text-zinc-400"></span>
  </form>
  <div id="out"></div>
</main>`

export const STATS_SCRIPT = String(function stats() {
  const $ = (id: string) => document.getElementById(id) as HTMLInputElement
  const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
  const n = (x: unknown) => Number(x ?? 0)
  const pc = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '–')
  const eur = (x: number) => `€${x.toFixed(2)}`
  type Row = Record<string, string | number>
  const SPEND = 'boostelo:stats-spend'
  const spend: Record<string, number> = JSON.parse(localStorage.getItem(SPEND) ?? '{}')

  const tile = (label: string, value: string, hint = '') =>
    `<div class="rounded-xl border border-zinc-800 bg-zinc-900 p-4"><p class="text-xs text-zinc-400">${label}</p><p class="mt-1 text-2xl font-bold">${value}</p>${hint ? `<p class="mt-1 text-xs text-zinc-500">${hint}</p>` : ''}</div>`
  const table = (title: string, sub: string, head: string[], rows: string[][]) =>
    `<section class="mt-10"><h2 class="text-xl font-bold">${title}</h2>${sub ? `<p class="mt-1 text-sm text-zinc-400">${sub}</p>` : ''}
    <div class="mt-3 overflow-x-auto rounded-xl border border-zinc-800"><table class="w-full text-sm">
    <thead class="bg-zinc-900 text-left text-zinc-400"><tr>${head.map((h, i) => `<th class="px-3 py-2 font-medium ${i ? 'text-right' : ''}">${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr class="border-t border-zinc-800">${r.map((c, i) => `<td class="px-3 py-2 ${i ? 'text-right tabular-nums' : ''}">${c}</td>`).join('')}</tr>`).join('') || `<tr><td class="px-3 py-3 text-zinc-500" colspan="${head.length}">Nothing yet</td></tr>`}</tbody>
    </table></div></section>`

  function render(d: { days: number; totals: Row; daily: Row[]; countries: Row[]; sources: Row[]; pages: Row[]; retention: Row[] }) {
    const t = d.totals
    const cohort = d.retention.reduce((a, r) => a + n(r.cohort), 0)
    const back = d.retention.reduce((a, r) => a + n(r.cameBack), 0)
    const ret = new Map(d.retention.map((r) => [r.country, r]))
    const totalSpend = Object.values(spend).reduce((a, b) => a + b, 0)
    $('out').innerHTML =
      `<div class="mt-8 grid gap-3 sm:grid-cols-3">
        ${tile('Visits', String(n(t.visits)))}
        ${tile('Analyses started', String(n(t.starts)), `${pc(n(t.starts), n(t.visits))} of visits · ${n(t.newStarts)} by new analysers`)}
        ${tile('Got results (20+ games analysed)', String(n(t.done)), `${pc(n(t.done), n(t.starts))} of analyses started`)}
        ${tile('Came back within a week', pc(back, cohort), `estimate: ${back} of ${cohort} new analysers with a week behind them`)}
        ${tile('Cost per analysing user', totalSpend && n(t.starts) ? eur(totalSpend / n(t.starts)) : '–', totalSpend ? `${eur(totalSpend)} spend typed below, over all analyses started` : 'type ad spend in the sources table')}
        ${tile('Examples opened', String(n(t.examples)))}
      </div>` +
      table(
        'Where visitors come from',
        'Tag ad and post links with ?utm_source=…&utm_campaign=…; others show the referring site. Type what you spent in this period to get the cost per analysing user (kept in this browser only).',
        ['Source', 'Campaign', 'Visits', 'Started', 'Visit → start', 'Got results', 'Spend (€)', '€ per start', '€ per result'],
        d.sources.map((r) => {
          const k = `${r.source}|${r.campaign}`
          const s = spend[k] ?? 0
          return [
            esc(r.source), esc(r.campaign) || '–', String(n(r.visits)), String(n(r.starts)), pc(n(r.starts), n(r.visits)), String(n(r.done)),
            `<input data-spend="${esc(k)}" value="${s || ''}" inputmode="decimal" class="w-20 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-right" />`,
            s && n(r.starts) ? eur(s / n(r.starts)) : '–', s && n(r.done) ? eur(s / n(r.done)) : '–',
          ]
        }),
      ) +
      table(
        'Countries',
        '"Came back" is the share of new analysers from the period, at least a week old, who returned on a later day within 7 days (an estimate, without IDs).',
        ['Country', 'Visits', 'Started', 'Visit → start', 'Got results', 'Returning starts', 'Came back in a week'],
        d.countries.map((r) => {
          const x = ret.get(r.country) ?? {}
          return [esc(r.country), String(n(r.visits)), String(n(r.starts)), pc(n(r.starts), n(r.visits)), String(n(r.done)), String(n(r.returningStarts)), `${pc(n(x.cameBack), n(x.cohort))} <span class="text-zinc-500">(${n(x.cameBack)}/${n(x.cohort)})</span>`]
        }),
      ) +
      table('Landing pages', 'The first page of each visit.', ['Page', 'Visits'], d.pages.map((r) => [esc(String(r.page).replace(/_/g, '/')), String(n(r.visits))])) +
      table('By day', '', ['Day', 'Visits', 'Started', 'Got results', 'New analysers', 'Returning'], d.daily.slice().reverse().map((r) => [esc(r.day), String(n(r.visits)), String(n(r.starts)), String(n(r.done)), String(n(r.newStarts)), String(n(r.returningStarts))]))
    document.querySelectorAll<HTMLInputElement>('input[data-spend]').forEach((input) =>
      input.addEventListener('change', () => {
        const v = Number(input.value.replace(',', '.'))
        if (v > 0) spend[input.dataset.spend!] = v
        else delete spend[input.dataset.spend!]
        localStorage.setItem(SPEND, JSON.stringify(spend))
        render(d)
      }),
    )
  }

  async function load() {
    const key = $('key').value.trim()
    if (!key) return
    $('msg').textContent = 'Loading…'
    const res = await fetch(`/api/stats?days=${$('days').value}`, { headers: { 'x-stats-key': key } }).catch(() => null)
    if (!res || !res.ok) {
      $('msg').textContent = res?.status === 401 ? 'Wrong key.' : 'Could not load the stats.'
      return
    }
    localStorage.setItem('boostelo:stats-key', key)
    $('msg').textContent = ''
    render(await res.json())
  }

  $('key').value = localStorage.getItem('boostelo:stats-key') ?? ''
  $('f').addEventListener('submit', (e) => {
    e.preventDefault()
    void load()
  })
  $('days').addEventListener('change', () => void load())
  void load()
})
