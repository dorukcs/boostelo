import { useEffect, useState, type ReactNode } from 'react'
import { focusKind, type CategoryId, type CategoryResult, type Evidence, type FocusKind } from '../analytics/weaknesses'
import { Card, ExpandIcon, HoverValue, VerdictChip } from '../components/ui'
import { markColour, rateDiff, toneText, verdictLabel, verdictTone } from '../lib/verdict'
import { start, useAnalysis } from '../engine/runner'
import { pct, possessive, RESULT_COLOUR, shortDate } from '../lib/format'
import { followLink } from '../lib/router'
import { pickedHref, SKILL, trainHref } from '../lib/skills'
import { MIN_PROFILE_GAMES, useSkillProfile, type SkillProfileState } from '../lib/useSkillProfile'
import { higherWho, OPPONENTS, useCompareWith, type Who } from '../lib/useBenchmark'
import { CompareWithToggle } from '../components/CompareWith'
import type { Game } from '../types/game'

/* ------------------------------------------------------------------------------------------------
 * Copy
 * ---------------------------------------------------------------------------------------------- */

const MOVE_CATEGORIES: CategoryId[] = ['hanging', 'missed', 'opening', 'middlegame', 'endgame', 'timeTrouble', 'rushed']
const OUTCOME_CATEGORIES: CategoryId[] = ['converting', 'defending']

const gamesLabel = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'game' : 'games'}`
const ratePct = (x: number) => `${x.toFixed(1)}%`

/** One or two sentences comparing the player with their opponents (or stronger players). */
function summary(c: CategoryResult, who: Who = OPPONENTS): string {
  const copy = SKILL[c.id]
  if (c.rate && c.baseline !== null) {
    const what =
      c.id === 'hanging'
        ? `${ratePct(c.rate.value)} of your moves were mistakes that left a piece hanging`
        : `You made a mistake or blunder on ${ratePct(c.rate.value)} of your ${copy.moves}`
    const base = `${what}; ${who.them}, in equally balanced positions, on ${ratePct(c.baseline)}.`
    return c.excessPerGame > 0
      ? `${base} Compared with them, that costs you about ${c.excessPerGame.toFixed(1)} percentage points of winning chances a game.`
      : base
  }
  if (c.outcome) {
    const o = c.outcome
    const from = c.id === 'converting' ? 'clearly winning' : 'clearly lost'
    const mine = o.games ? pct(o.points / o.games) : '–'
    const theirs = o.opponentGames ? pct(o.opponentPoints / o.opponentGames) : '–'
    const base = who.database
      ? `From ${from} positions you scored ${mine} of the points (${gamesLabel(o.games)}); ${who.them}, from the same, about ${theirs}.`
      : `From ${from} positions you scored ${mine} of the points (${gamesLabel(o.games)}); your opponents, from the same, ${theirs} (${gamesLabel(o.opponentGames)}).`
    return c.excessPerGame > 0
      ? `${base} Compared with them, that's about ${Math.round(c.excessPerGame)} points lost per 100 games.`
      : base
  }
  if (c.id === 'repertoire') {
    if (c.verdict === 'neutral') return 'None of your openings with 10 or more games scores clearly above or below what the rating gaps predict.'
    const names = c.families.map((f) => `${f.name} (${f.colour})`).join(', ')
    return c.verdict === 'weakness'
      ? `${c.families.length === 1 ? 'One opening scores' : `${c.families.length} openings score`} clearly below what the rating gaps predict: ${names}. That's about ${Math.round(c.excessPerGame)} points lost per 100 games.`
      : `${c.families.length === 1 ? 'One opening scores' : `${c.families.length} openings score`} clearly above what the rating gaps predict: ${names}.`
  }
  return ''
}

function caveat(c: CategoryResult, games: number): string | null {
  if (c.verdict === 'weakness' && !c.clear)
    return `With ${gamesLabel(games)} the gap isn't statistically clear yet, so treat it as a lead rather than a verdict.`
  if (c.verdict === 'not-enough-data') return 'Too few examples to compare yet. More analysed games will fill this in.'
  if (c.lean) return `A slight lean ${c.lean === 'better' ? 'in your favour' : 'against you'}, not yet clear: more games may confirm it or wash it out.`
  return null
}

/* ------------------------------------------------------------------------------------------------
 * Overview card
 * ---------------------------------------------------------------------------------------------- */

const FOCUS_HEADING: Record<FocusKind, string> = {
  weakness: 'Your biggest weakness',
  likely: 'Where you slip more than players at your rating',
  lean: 'Where you slip slightly more than players at your rating',
  higher: 'Where players rated 200 higher pull ahead',
  relative: 'Your best training opportunity',
}

/** The overview's skill profile: what to train first in plain words, then the rest in brief. */
export function SkillCard({ player, games, skillsHref, analysisHref, puzzlesHref }: {
  player: string
  games: Game[]
  skillsHref: string
  analysisHref: string
  puzzlesHref: string
}) {
  const state = useSkillProfile(games)
  const { profile } = state
  const title = `${possessive(player)} skill profile`
  if (!profile) return <NotReady state={state} analysisHref={analysisHref} title={title} />

  const [top, ...rest] = profile.focus
  const kind = top && focusKind(top)
  const left = state.total - state.analysed
  return (
    <Card
      title={title}
      aside={
        <span className="text-xs text-zinc-500">
          {state.analysed.toLocaleString()} of {gamesLabel(state.total)} analysed by Stockfish
        </span>
      }
    >
      {top && kind ? (
        <>
          <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">{FOCUS_HEADING[kind]}</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight">{SKILL[top.id].name}</p>
          {kind === 'relative' && (
            <p className="mt-2 max-w-3xl text-sm text-zinc-400">
              No weakness stands out: you match or beat {state.base.them} everywhere we measure. This is where
              your margin over them is thinnest, so it's the best place to gain more.
            </p>
          )}
          <p className="mt-2 max-w-3xl text-sm text-zinc-300">
            {summary(top, (top.against === 'higher' && higherWho(state.bench)) || state.base)}
          </p>
          {caveat(top, profile.games) && kind !== 'relative' && (
            <p className="mt-1 text-xs text-zinc-500">{caveat(top, profile.games)}</p>
          )}
          {top.evidence.length > 0 && <EvidenceChips evidence={top.evidence.slice(0, 3)} />}
          {top.families.length === 0 && (
            <p className="mt-3 max-w-3xl text-sm text-zinc-400">
              <span className="text-zinc-200">Try this: </span>
              {SKILL[top.id].tip}
            </p>
          )}
        </>
      ) : (
        <>
          <p className="text-lg font-semibold">Too few mistakes to compare yet</p>
          <p className="mt-1 text-sm text-zinc-400">
            None of the skills has enough examples in these games. More analysed games will fill this in; until
            then, general tactics are the best training.
          </p>
        </>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <a
          href={pickedHref(puzzlesHref)}
          onClick={(e) => followLink(e, pickedHref(puzzlesHref))}
          className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-brand-hover"
        >
          Start personalised training
        </a>
        <span className="text-xs text-zinc-500">12 puzzles picked for {top ? 'these skills' : 'you'}, near your rating</span>
      </div>
      <div className="mt-4 grid gap-4 border-t border-zinc-800 pt-4 text-sm sm:grid-cols-2">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Then work on</p>
          <p className="mt-1 text-zinc-200">
            {rest.length ? (
              rest.map((c, i) => (
                <span key={c.id}>
                  {i > 0 && ' · '}
                  <a
                    href={trainHref(puzzlesHref, c.id)}
                    onClick={(e) => followLink(e, trainHref(puzzlesHref, c.id))}
                    className="hover:text-brand"
                  >
                    {SKILL[c.id].name}
                  </a>
                  {focusKind(c) === 'relative' && (
                    <span className="text-zinc-500">{c.verdict === 'strength' ? ' (already ahead)' : ' (level)'}</span>
                  )}
                </span>
              ))
            ) : (
              <span className="text-zinc-400">Mixed tactics, to keep the rest sharp</span>
            )}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Strengths</p>
          <p className="mt-1 text-zinc-200">
            {profile.strengths.length ? profile.strengths.map((c) => SKILL[c.id].name).join(' · ') : 'None clear yet'}
          </p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <a href={skillsHref} onClick={(e) => followLink(e, skillsHref)} className="font-medium text-brand hover:text-brand-hover">
          See all ten skills →
        </a>
        {left > 0 && (
          <a href={analysisHref} onClick={(e) => followLink(e, analysisHref)} className="text-zinc-400 hover:text-zinc-200">
            Based on {gamesLabel(state.analysed)} so far; {left.toLocaleString()} still to analyse →
          </a>
        )}
      </div>
    </Card>
  )
}

export function NotReady({ state, analysisHref, title }: { state: SkillProfileState; analysisHref: string; title: string }) {
  const needed = Math.min(MIN_PROFILE_GAMES, state.total)
  return (
    <Card title={title}>
      <p className="text-sm text-zinc-300">
        {state.total < MIN_PROFILE_GAMES
          ? `The skill profile needs at least ${MIN_PROFILE_GAMES} games. Choose more recent games above.`
          : `The skill profile needs ${needed} analysed games; ${state.analysed} of ${state.total} are analysed so far.`}
      </p>
      {state.total >= MIN_PROFILE_GAMES && (
        <a
          href={analysisHref}
          onClick={(e) => followLink(e, analysisHref)}
          className="mt-3 inline-block rounded-lg bg-brand px-3.5 py-1.5 text-sm font-semibold text-zinc-950 hover:bg-brand-hover"
        >
          Analyse my games
        </a>
      )}
    </Card>
  )
}

function EvidenceChips({ evidence }: { evidence: Evidence[] }) {
  return (
    <ul className="mt-3 flex flex-wrap gap-2">
      {evidence.map((e) => (
        <li key={`${e.game.id}:${e.ply}`}>
          <a
            href={e.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 px-2.5 py-1 text-xs text-zinc-300 transition hover:border-zinc-600 hover:text-zinc-100"
          >
            <span className="font-medium text-zinc-100">{e.label}</span>
            <span className="text-zinc-500">vs {e.game.opponentName}</span>
            <span className="tabular-nums" title="Your winning chances before and after the move">
              {Math.round(e.before)}% → <span style={{ color: RESULT_COLOUR.loss }}>{Math.round(e.after)}%</span>
            </span>
            <span aria-hidden className="text-zinc-600">↗</span>
          </a>
        </li>
      ))}
    </ul>
  )
}

/* ------------------------------------------------------------------------------------------------
 * Skills page
 * ---------------------------------------------------------------------------------------------- */

export function Skills({ games, analysisHref, openingsHref, puzzlesHref }: {
  games: Game[]
  analysisHref: string
  openingsHref: string
  puzzlesHref: string
}) {
  const a = useAnalysis()
  // Like the Analysis page, this page needs the engine, so opening it starts it unless paused.
  useEffect(() => {
    if (a.status === 'idle') start()
  }, [a.status])
  const state = useSkillProfile(games)
  const [choice] = useCompareWith()
  const higher = higherWho(state.bench)
  const who = (choice === 'higher' && higher) || state.base
  const { profile } = state
  if (!profile) return <NotReady state={state} analysisHref={analysisHref} title="Skills" />

  // The rows follow the toggle; Train first always weighs both comparisons.
  const shown = who.higher && state.higher ? state.higher : profile
  const byId = new Map(shown.categories.map((c) => [c.id, c]))
  const left = state.total - state.analysed
  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-400">
        Based on {gamesLabel(profile.games)} analysed with the engine
        {left > 0 && (
          <>
            {' '}
            ({left.toLocaleString()} still to go;{' '}
            <a href={analysisHref} onClick={(e) => followLink(e, analysisHref)} className="text-brand hover:text-brand-hover">
              see progress
            </a>
            ). This page updates as more games finish
          </>
        )}
        . Every skill is compared with players at your rating in the same kinds of positions, or with
        players rated 200 higher, to see where the next step up is.
      </p>
      {profile.focus.length > 0 && (
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Train first</p>
              <ol className="mt-2 space-y-2">
                {profile.focus.map((c, i) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <span className="w-40 font-medium text-zinc-100">
                      {i + 1}. {SKILL[c.id].name}
                    </span>
                    <VerdictChip {...verdictTone(c)} className="w-32">
                      {verdictLabel(c)}
                    </VerdictChip>
                    <span className="text-zinc-400">{focusReason(c, i, profile.focus, c.against === 'higher' && higher ? higher : state.base)}</span>
                  </li>
                ))}
              </ol>
            </div>
            <a
              href={pickedHref(puzzlesHref)}
              onClick={(e) => followLink(e, pickedHref(puzzlesHref))}
              className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-brand-hover"
            >
              Start personalised training
            </a>
          </div>
          <p className="mt-3 text-xs text-zinc-500">
            Clear weaknesses come first, then the skill where players rated 200 higher pull furthest ahead of you,
            then skills where you're slightly worse than {state.base.them}, then where your edge over them is smallest.
          </p>
        </Card>
      )}

      <CompareWithToggle bench={state.bench} level />

      <Card title={`Mistakes compared with ${who.them}`}>
        <div className="mb-1 hidden grid-cols-[10rem_minmax(0,1fr)_9rem_8rem] gap-4 text-xs text-zinc-500 md:grid">
          <span />
          <div className="flex justify-between">
            <span>More mistakes</span>
            <span>Same</span>
            <span>Fewer</span>
          </div>
          <span className="text-right">Difference</span>
          <span />
        </div>
        <ul className="divide-y divide-zinc-800/70">
          {MOVE_CATEGORIES.map((id) => (
            <SkillRow key={id} c={byId.get(id)!} who={who} games={profile.games} plot={<RatePlot c={byId.get(id)!} />} puzzlesHref={puzzlesHref}>
              {rateDiff(byId.get(id)!)}
            </SkillRow>
          ))}
        </ul>
        <p className="mt-3 text-xs text-zinc-500">
          Share of moves in each situation that were mistakes or blunders (10 or more points of winning chances
          lost). Left of the centre line means more mistakes than {who.them}, right means fewer; the dot is your rate and the line its 90% range. The difference is in percentage points of moves: "1.8 pts more" means mistakes on 1.8 more moves in every 100. The chart runs from three times their rate to a third of it; an arrow at the edge means further still.
        </p>
      </Card>

      <Card title="Results from decisive positions">
        <ul className="divide-y divide-zinc-800/70">
          {OUTCOME_CATEGORIES.map((id) => (
            <SkillRow key={id} c={byId.get(id)!} who={who} games={profile.games} plot={<OutcomeBars c={byId.get(id)!} who={who} />} puzzlesHref={puzzlesHref} />
          ))}
        </ul>
      </Card>

      <Card title="Repertoire">
        <RepertoireBlock c={byId.get('repertoire')!} openingsHref={openingsHref} puzzlesHref={puzzlesHref} />
      </Card>

      <Card title="How to read this">
        <ul className="space-y-2 text-sm text-zinc-400">
          <li>
            The benchmark is Lichess players at your rating, from games in the Lichess open database. Some
            situations are easier for everyone (the opening, for example), so comparing with them shows what's
            yours rather than what's normal at your level. Lichess analysed those games with a deeper search
            that finds more mistakes than ours (about as many at 1000, about 20% more at 2000), so their rates
            are scaled to ours.{' '}
            {state.bench.kind === 'ready' && state.bench.bench.platform === 'chesscom'
              ? 'Chess.com ratings are converted to Lichess\'s scale with published comparisons of players on both sites, give or take about 100. '
              : ''}
            {state.base.database ? '' : 'Until the comparison data is available, the benchmark is your opponents in the same games.'}
          </li>
          <li>
            Mistakes are compared at the same balance: your moves in roughly level positions against theirs in
            roughly level positions, and so on. Weaknesses are ranked by how many winning chances they cost you
            beyond what {state.base.them} lose the same way.
          </li>
          <li>
            "Slightly better" or "slightly worse" means a gap of at least 1.5 mistakes per 100 moves (4 points for
            converting and defending) that isn't statistically clear (90%) yet: more games may confirm it or wash
            it out.
          </li>
          <li>
            These are associations in your games, not proven causes: time trouble, for example, can be a symptom
            of a hard position.
          </li>
          <li>
            Hanging pieces are spotted with a simple rule (undefended, or attacked by a cheaper
            piece), so a deliberate sacrifice can be counted as one.
          </li>
        </ul>
      </Card>
    </div>
  )
}

function SkillRow({ c, who, games, plot, puzzlesHref, children }: {
  c: CategoryResult
  who: Who
  games: number
  plot: ReactNode
  puzzlesHref: string
  children?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="group -mx-2 grid w-[calc(100%+1rem)] cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 rounded-lg px-2 py-3 text-left transition hover:bg-zinc-800/40 md:grid-cols-[10rem_minmax(0,1fr)_7rem_auto]"
      >
        <span className="text-sm font-medium text-zinc-100">{SKILL[c.id].name}</span>
        <span className="order-last col-span-2 md:order-none md:col-span-1">{plot}</span>
        <span className="hidden text-right text-xs tabular-nums text-zinc-300 md:block">{children}</span>
        <span className="flex items-center justify-end gap-2">
          <VerdictChip {...verdictTone(c)} className="w-32">
            {verdictLabel(c)}
          </VerdictChip>
          <ExpandIcon open={open} />
        </span>
      </button>
      {open && <SkillDetail c={c} who={who} games={games} puzzlesHref={puzzlesHref} />}
    </li>
  )
}

function SkillDetail({ c, who, games, puzzlesHref }: { c: CategoryResult; who: Who; games: number; puzzlesHref: string }) {
  const train = trainHref(puzzlesHref, c.id)
  const copy = SKILL[c.id]
  return (
    <div className="space-y-2 pb-4 text-sm">
      <p className="text-zinc-400">{copy.about}</p>
      <p className="text-zinc-300">{summary(c, who)}</p>
      {caveat(c, games) && <p className="text-xs text-zinc-500">{caveat(c, games)}</p>}
      {c.evidence.length > 0 && (
        <div>
          <p className="mt-3 text-xs font-medium uppercase tracking-wide text-zinc-500">
            {c.verdict === 'strength' ? 'Your costliest slips here' : 'Your costliest examples'}
          </p>
          <EvidenceList evidence={c.evidence} />
        </div>
      )}
      {c.verdict === 'weakness' && (
        <p className="text-zinc-400">
          <span className="text-zinc-200">Try this: </span>
          {copy.tip}
        </p>
      )}
      <a href={train} onClick={(e) => followLink(e, train)} className="inline-block font-medium text-brand hover:text-brand-hover">
        Practise {copy.name.toLowerCase()} with puzzles →
      </a>
    </div>
  )
}

function EvidenceList({ evidence }: { evidence: Evidence[] }) {
  return (
    <ul className="mt-1 space-y-1">
      {evidence.map((e) => (
        <li key={`${e.game.id}:${e.ply}`}>
          <a
            href={e.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 rounded-md px-2 py-1.5 transition hover:bg-zinc-800/60"
          >
            <span className="w-20 shrink-0 font-medium text-zinc-100">{e.label}</span>
            <span className="min-w-0 flex-1 truncate text-zinc-400">
              vs {e.game.opponentName}
              {e.best && <span className="text-zinc-500"> · best was {e.best}</span>}
            </span>
            <span className="shrink-0 text-xs tabular-nums text-zinc-400">
              {Math.round(e.before)}% → {Math.round(e.after)}%
            </span>
            <span className="hidden shrink-0 text-xs tabular-nums text-zinc-500 sm:inline">{shortDate(e.game.endedAt)}</span>
            <span aria-hidden className="text-zinc-600">↗</span>
          </a>
        </li>
      ))}
    </ul>
  )
}

const rateTitle = (c: CategoryResult) =>
  c.rate && c.baseline !== null
    ? `Mistakes on ${ratePct(c.rate.value)} of your moves, against ${ratePct(c.baseline)} for the comparison`
    : undefined

/** Why a skill is on the Train first list, in a few words. */
function focusReason(c: CategoryResult, i: number, focus: CategoryResult[], who: Who): string {
  const kind = focusKind(c)
  if (c.rate && c.baseline !== null) {
    const d = c.rate.value - c.baseline
    const gap = Math.abs(d) < 0.05 ? `The same mistake rate as ${who.them}` : `${rateDiff(c)} mistakes than ${who.them}`
    // Among skills you're level on or better at, the first one listed is the smallest edge.
    const firstRelative = kind === 'relative' && focus.findIndex((f) => focusKind(f) === 'relative') === i
    return firstRelative && d <= 0 ? `${gap}: your smallest edge` : gap
  }
  if (c.outcome) {
    const o = c.outcome
    const mine = o.games ? pct(o.points / o.games) : '–'
    const theirs = o.opponentGames ? pct(o.opponentPoints / o.opponentGames) : '–'
    return `You scored ${mine} from these positions, ${who.them} ${theirs}`
  }
  return kind === 'weakness' ? 'Costs you points against expectation' : ''
}

/** log(ratio) is clipped to this: a third of the opponents' rate to three times it; beyond, an arrow at the edge. */
const LOG_RANGE = Math.log(3)

/** Your mistake rate as a multiple of your opponents', on a log scale: more mistakes on the left. */
function RatePlot({ c }: { c: CategoryResult }) {
  if (!c.rate || !c.baseline) return <span className="text-xs text-zinc-500">Not enough moves to compare</span>
  // Position on the log scale, before clipping: beyond ±1 is off the chart.
  const raw = (rate: number) => -Math.log(Math.max(rate, 1e-3) / c.baseline!) / LOG_RANGE
  const pos = (rate: number) => ((Math.max(-1, Math.min(1, raw(rate))) + 1) / 2) * 100
  const x = (rate: number) => `${pos(rate)}%`
  // The dot can't be drawn beyond the scale: an arrow at the edge says "even further this way".
  const off = raw(c.rate.value) > 1 ? 'right' : raw(c.rate.value) < -1 ? 'left' : null
  const colour = markColour(c)
  const t = verdictTone(c)
  return (
    <div className="flex items-center gap-3" title={rateTitle(c)}>
      <div className="relative h-4 flex-1">
        <div aria-hidden className="absolute inset-x-0 top-1/2 h-px bg-zinc-800" />
        <div aria-hidden className="absolute -inset-y-0.5 left-1/2 w-0.5 -translate-x-1/2 rounded-full bg-zinc-400" />
        <div
          className="absolute top-1/2 h-0.5 -translate-y-1/2 rounded-full"
          style={{
            // Off the scale, the range runs into the edge: keep a stretch of it visible up to the arrow.
            left: `${off === 'right' ? Math.min(pos(c.rate.high), 90) : pos(c.rate.high)}%`,
            right: `${100 - (off === 'left' ? Math.max(pos(c.rate.low), 10) : pos(c.rate.low))}%`,
            background: colour,
            opacity: 0.7,
          }}
        />
        {off ? (
          <svg
            aria-hidden
            viewBox="0 0 10 12"
            className={`absolute top-1/2 h-3 w-2.5 -translate-y-1/2 ${off === 'right' ? 'right-0' : 'left-0 rotate-180'}`}
          >
            <path d="M0 0 L10 6 L0 12 Z" fill={colour} />
          </svg>
        ) : (
          <div
            className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-zinc-900"
            style={{ left: x(c.rate.value), background: colour }}
          />
        )}
        <HoverValue left={x(c.rate.value)} colour={toneText(t.tone, t.strength)}>
          {rateDiff(c)}
        </HoverValue>
      </div>
      <span className="w-24 shrink-0 text-right text-xs tabular-nums text-zinc-300 md:hidden">{rateDiff(c)}</span>
    </div>
  )
}

/** The player's and opponents' average score from the situation, as two bars. */
function OutcomeBars({ c, who }: { c: CategoryResult; who: Who }) {
  const o = c.outcome
  if (!o) return null
  const rows = [
    { label: 'You', points: o.points, games: o.games, colour: markColour(c) },
    { label: who.label, points: o.opponentPoints, games: o.opponentGames, colour: '#71717a' },
  ]
  return (
    <div className="space-y-1">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-2 text-xs">
          <span className="w-20 shrink-0 text-zinc-500">{r.label}</span>
          <div className="h-2 flex-1 rounded-full bg-zinc-800">
            {r.games > 0 && (
              <div className="h-2 rounded-full" style={{ width: `${(r.points / r.games) * 100}%`, background: r.colour }} />
            )}
          </div>
          <span className="w-28 shrink-0 text-right tabular-nums text-zinc-400">
            {r.games ? pct(r.points / r.games) : '–'}
            {r.label === who.label && who.database ? '' : ` of ${gamesLabel(r.games)}`}
          </span>
        </div>
      ))}
    </div>
  )
}

function RepertoireBlock({ c, openingsHref, puzzlesHref }: { c: CategoryResult; openingsHref: string; puzzlesHref: string }) {
  return (
    <div className="text-sm">
      <VerdictChip {...verdictTone(c)} className="mb-2 w-32">
        {verdictLabel(c)}
      </VerdictChip>
      <p className="text-zinc-300">{summary(c)}</p>
      {c.families.length > 0 && (
        <ul className="mt-3 space-y-1">
          {c.families.map((f) => (
            <li key={`${f.colour}:${f.name}`} className="flex items-center gap-3 text-zinc-300">
              <span className="min-w-0 flex-1 truncate">
                {f.name} <span className="text-zinc-500">as {f.colour}</span>
              </span>
              <span className="shrink-0 text-xs tabular-nums text-zinc-400">
                {pct(f.score)} scored · {pct(f.expected)} expected · {gamesLabel(f.games)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {c.verdict === 'weakness' && (
        <p className="mt-3 text-zinc-400">
          <span className="text-zinc-200">Try this: </span>
          {SKILL.repertoire.tip}
        </p>
      )}
      <a
        href={openingsHref}
        onClick={(e) => followLink(e, openingsHref)}
        className="mt-3 inline-block font-medium text-brand hover:text-brand-hover"
      >
        See every opening →
      </a>
      {c.verdict === 'weakness' && (
        <a
          href={trainHref(puzzlesHref, 'repertoire')}
          onClick={(e) => followLink(e, trainHref(puzzlesHref, 'repertoire'))}
          className="ml-5 mt-3 inline-block font-medium text-brand hover:text-brand-hover"
        >
          Puzzles from these openings →
        </a>
      )}
    </div>
  )
}

