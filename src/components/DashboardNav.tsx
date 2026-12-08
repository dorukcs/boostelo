import { followLink, type View } from '../lib/router'

/** Tab order: the summary, then the coaching pages, then the detail behind them. */
const VIEW_LABEL: Record<View, string> = {
  overview: 'Overview',
  analysis: 'Analysis',
  openings: 'Openings',
  behaviour: 'Behaviour',
  skills: 'Skills',
  puzzles: 'Puzzles',
  path: 'Path',
}

/** The dashboard's pages, as links so each can be opened in a new tab or shared. */
export function DashboardNav({ view, href }: { view: View | null; href: (v: View) => string }) {
  return (
    <nav aria-label="Dashboard" className="mb-6 border-b border-zinc-800">
      <ul className="-mb-px flex justify-between gap-0 overflow-x-auto min-[400px]:gap-2 sm:justify-start sm:gap-6">
        {(Object.keys(VIEW_LABEL) as View[]).map((v) => (
          <li key={v}>
            <a
              href={href(v)}
              onClick={(e) => followLink(e, href(v))}
              aria-current={v === view ? 'page' : undefined}
              className={`block whitespace-nowrap border-b-2 pb-3 text-[11.5px] font-medium transition min-[400px]:text-[13px] sm:text-sm ${
                v === view
                  ? 'border-brand text-zinc-100'
                  : 'border-transparent text-zinc-400 hover:border-zinc-600 hover:text-zinc-100'
              }`}
            >
              {VIEW_LABEL[v]}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
