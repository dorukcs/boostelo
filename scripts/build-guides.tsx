// Pre-renders the rating guides (/guides) into dist/ as plain HTML, after `vite build`, so search
// engines can read them without running the app, and writes the sitemap with every page.
//   npm run build   (runs this last)
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { BenchmarkData } from '../src/analytics/benchmarks'
import { blunderCurve, guideBands, type BlunderReference } from '../src/guides/data'
import { improveDescription, improveRows, plans, pooled } from '../src/guides/improve'
import { BlitzPage, RapidPage } from '../src/guides/improvePages'
import {
  BandPage,
  BLUNDER_DESCRIPTION,
  BLUNDER_PATH,
  BLUNDER_TITLE,
  BlunderPage,
  BACK_SCRIPT,
  CTA_SCRIPT,
  IndexPage,
  Shell,
  type BlunderResearch,
} from '../src/guides/pages'
import { bandDescription, bandPath, bandTitle, IMPROVE_PATH, IMPROVE_TITLE } from '../src/guides/text'
import { TOOLS } from '../src/guides/toolData'
import { ToolLanding } from '../src/guides/tools'
import { Home } from '../src/pages/Home'
import { sendVisit } from '../src/lib/track'
import { STATS_BODY, STATS_SCRIPT } from '../src/guides/stats'

const SITE = 'https://boostelo.app'
const DIST = 'dist'
const json = <T,>(p: string) => JSON.parse(readFileSync(p, 'utf8')) as T

// The site's stylesheet, so the guides look like the rest of it.
const built = readFileSync(`${DIST}/index.html`, 'utf8')
const css = built.match(/<link rel="stylesheet"[^>]*>/)?.[0]
if (!css) throw new Error('No stylesheet in dist/index.html: run vite build first')
const icons = [...built.matchAll(/<link rel="(?:icon|apple-touch-icon|manifest)"[^>]*>/g)].map((m) => m[0]).join('')

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

function page(path: string, title: string, description: string, body: ReactNode, back = path === '/guides/' ? '/' : '/guides/') {
  const url = `${SITE}${path}`
  const html = `<!doctype html><html lang="en-GB"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${esc(title)} | BoostElo</title><meta name="description" content="${esc(description)}" /><link rel="canonical" href="${url}" />
<meta property="og:type" content="article" /><meta property="og:site_name" content="BoostElo" /><meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" /><meta property="og:url" content="${url}" /><meta property="og:image" content="${SITE}/icon-512.png" />
<meta name="twitter:card" content="summary" /><meta name="theme-color" content="#09090b" />${icons}${css}</head>
<body class="bg-zinc-950">${renderToStaticMarkup(<Shell back={back}>{body}</Shell>)}<script>${BACK_SCRIPT};${CTA_SCRIPT};(${String(sendVisit)})()</script></body></html>`
  // /guides/ is a folder index; every other page is a .html file, served without the extension.
  const file = path.endsWith('/') ? `${DIST}${path}index.html` : `${DIST}${path}.html`
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, html)
  return url
}

const ref = json<BlunderReference>('public/blunders/reference.json')
const research = json<BlunderResearch>('research/blunders/results.json')
const bench = { rapid: json<BenchmarkData>('public/benchmarks/rapid.json'), blitz: json<BenchmarkData>('public/benchmarks/blitz.json') }
const rapid = guideBands(bench.rapid, ref, 'rapid')
const blitz = guideBands(bench.blitz, ref, 'blitz')
const curves = { rapid: blunderCurve(ref, 'rapid'), blitz: blunderCurve(ref, 'blitz') }

const urls = [`${SITE}/`]
urls.push(
  page(
    '/guides/',
    'What separates each chess rating from the next level',
    `Mistakes, blunders and what to practise at every Chess.com rating from ${Math.min(rapid[0].cc, blitz[0].cc)} to ${Math.max(rapid.at(-1)!.cc, blitz.at(-1)!.cc)}, from analysed chess games.`,
    <IndexPage rapid={rapid} blitz={blitz} curves={curves} />,
  ),
)
urls.push(page(BLUNDER_PATH, BLUNDER_TITLE, BLUNDER_DESCRIPTION, <BlunderPage r={research} curves={curves} />))
// The "How to improve" reports.
for (const tc of ['rapid', 'blitz'] as const) {
  const rows = improveRows(bench[tc], ref, tc)
  // Each band counts a game once per player in it, so the games themselves are about half that.
  const games = Math.floor(rows.reduce((a, r) => a + r.games, 0) / 2 / 1000) * 1000
  const other = tc === 'rapid' ? 'blitz' : 'rapid'
  const props = {
    tc,
    rows,
    games,
    plans: plans(bench[tc], ref, tc, rows),
    session: pooled(bench[tc], 'session'),
    after: pooled(bench[tc], 'after'),
    otherLosses: pooled(bench[other], 'after').find((a) => a.label === 'After 2+ losses in a row'),
    bands: (tc === 'rapid' ? rapid : blitz).map((g) => ({ cc: g.cc, target: g.ccTarget })),
    records: rows.reduce((a, r) => a + r.games, 0),
  }
  urls.push(page(IMPROVE_PATH[tc], IMPROVE_TITLE[tc], improveDescription(tc, rows, games), tc === 'rapid' ? <RapidPage {...props} /> : <BlitzPage {...props} />))
}
for (const [list, other] of [
  [rapid, blitz],
  [blitz, rapid],
] as const) {
  const bands = list.map((g) => g.cc)
  const otherBands = other.map((g) => g.cc)
  for (const g of list) {
    urls.push(
      page(bandPath(g.timeClass, g.cc), bandTitle(g), bandDescription(g), (
        <BandPage g={g} bands={bands} other={otherBands} curve={curves[g.timeClass]} />
      )),
    )
  }
}
// Landing pages for searches that want the tool itself.
for (const t of TOOLS) urls.push(page(t.path, t.title, t.description, <ToolLanding t={t} />, '/'))
urls.push(`${SITE}/privacy`)

// The first guides (live for a few hours) used Lichess ratings in their addresses: send each old
// address to its band's page, unless the new Chess.com addresses reuse it.
const live = new Set(urls.map((u) => u.slice(SITE.length)))
const redirects: string[] = []
for (const g of [...rapid, ...blitz]) {
  const old = `/guides/${g.timeClass}/${g.rating}`
  if (!live.has(old)) redirects.push(`${old} ${bandPath(g.timeClass, g.cc)} 301`)
}
for (const old of ['/guides/rapid/500', '/guides/blitz/600', '/guides/blitz/700'])
  if (!live.has(old)) redirects.push(`${old} /guides/ 301`)
// A rating typed into the address that has no page of its own (every 50 from 0 to 3000) goes to the
// nearest band's page, temporarily, so the target can move when the data does.
const taken = new Set([...live, ...redirects.map((r) => r.split(' ')[0])])
for (const list of [rapid, blitz]) {
  for (let cc = 0; cc <= 3000; cc += 50) {
    const path = `/guides/${list[0].timeClass}/${cc}`
    if (taken.has(path)) continue
    const near = list.reduce((a, b) => (Math.abs(b.cc - cc) < Math.abs(a.cc - cc) ? b : a))
    redirects.push(`${path} ${bandPath(near.timeClass, near.cc)} 302`)
  }
}
writeFileSync(`${DIST}/_redirects`, redirects.join('\n') + '\n')

writeFileSync(
  `${DIST}/sitemap.xml`,
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${u}</loc></url>`).join('\n')}\n</urlset>\n`,
)
console.log(`Guides: ${urls.length - 2} pages (${rapid.length} rapid, ${blitz.length} blitz bands)`)

// The owner's private stats page: not in the sitemap, and hidden from search engines.
writeFileSync(
  `${DIST}/stats.html`,
  `<!doctype html><html lang="en-GB"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><meta name="robots" content="noindex, nofollow" /><title>Stats | BoostElo</title>${icons}${css}</head><body class="bg-zinc-950">${STATS_BODY}<script>(${STATS_SCRIPT})()</script></body></html>`,
)

// The home page, rendered into index.html, so search engines that don't run JavaScript still see its
// headline. React replaces it on load. index.html also serves the app's other addresses, which hide it
// (the data-app attribute set in index.html) until the app draws.
if (!built.includes('<div id="root"></div>')) throw new Error('dist/index.html has no empty root: run vite build first')
writeFileSync(`${DIST}/index.html`, built.replace('<div id="root"></div>', `<div id="root"><div data-prerender>${renderToStaticMarkup(<Home />)}</div></div>`))
