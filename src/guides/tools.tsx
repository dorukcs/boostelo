/* Short landing pages (words in toolData.ts): each opens on the username box and says plainly what the
 * visitor gets. Pre-rendered by build-guides. */
import { EXAMPLES } from '../lib/examples'
import { examplePath } from '../lib/router'
import { Cta, Eyebrow, Section } from './pages'
import { TOOLS, type ToolPage } from './toolData'

export function ToolLanding({ t }: { t: ToolPage }) {
  const example = EXAMPLES[0]
  const schema = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: t.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  })
  return (
    <>
      <header className="mt-8 max-w-2xl">
        <Eyebrow>{t.eyebrow}</Eyebrow>
        <h1 className="mt-3 text-4xl font-bold tracking-tight text-balance sm:text-5xl">{t.h1}</h1>
        <p className="mt-4 text-lg text-zinc-400">{t.intro}</p>
      </header>

      <Cta
        top
        view={t.view}
        title="Enter your username"
        sub="Your Chess.com or Lichess username. Rapid and blitz games are both covered."
        button={t.button}
      />
      <p className="mt-3 text-sm text-zinc-400">
        Want to look first?{' '}
        <a href={examplePath(example.slug, t.view ?? 'overview')} className="font-semibold text-brand hover:text-brand-hover">
          See an example analysis →
        </a>
      </p>

      <Section title="What you get">
        <div className="grid gap-3 sm:grid-cols-2">
          {t.what.map((w) => (
            <div key={w.title} className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
              <p className="font-semibold text-zinc-100">{w.title}</p>
              <p className="mt-1 text-sm text-zinc-400">{w.text}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Questions">
        <div className="divide-y divide-zinc-800 rounded-xl border border-zinc-800 bg-zinc-900/60">
          {t.faq.map((f) => (
            <details key={f.q} className="group px-4 py-3">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium text-zinc-100 [&::-webkit-details-marker]:hidden">
                {f.q}
                <span className="shrink-0 text-brand transition-transform group-open:rotate-45" aria-hidden="true">
                  +
                </span>
              </summary>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">{f.a}</p>
            </details>
          ))}
        </div>
      </Section>

      <Section title="More free tools">
        <div className="flex flex-wrap gap-2">
          {TOOLS.filter((o) => o.path !== t.path).map((o) => (
            <a key={o.path} href={o.path} className="rounded-lg border border-zinc-800 px-3 py-1.5 text-sm text-zinc-300 hover:border-brand/60 hover:text-zinc-100">
              {o.short}
            </a>
          ))}
          <a href="/guides/" className="rounded-lg border border-zinc-800 px-3 py-1.5 text-sm text-zinc-300 hover:border-brand/60 hover:text-zinc-100">
            Rating guides
          </a>
        </div>
      </Section>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: schema }} />
    </>
  )
}
