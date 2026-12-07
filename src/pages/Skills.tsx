import { useEffect, useState, type ReactNode } from 'react'
import type { CategoryId, CategoryResult, Evidence } from '../analytics/weaknesses'
import { Card } from '../components/ui'
import { start, useAnalysis } from '../engine/runner'
import { pct, RESULT_COLOUR, shortDate } from '../lib/format'
import { followLink } from '../lib/router'
import { MIN_PROFILE_GAMES, useSkillProfile, type SkillProfileState } from '../lib/useSkillProfile'
import type { Game } from '../types/game'

/* ------------------------------------------------------------------------------------------------
 * Copy
 * ---------------------------------------------------------------------------------------------- */

interface SkillCopy {
  name: string
  /** What the category counts. */
  about: string
  /** The moves it looks at, finishing "…on X% of your ___". */
  moves?: string
  /** General advice, not a measured number. */
  tip: string
}

const SKILL: Record<CategoryId, SkillCopy> = {
  hanging: {
    name: 'Hanging pieces',
    about: 'Mistakes that leave a piece undefended, or attacked by a cheaper piece.',
    moves: 'moves',
    tip: 'Before you let go of a piece, check what attacks the square it lands on, and what it was defending before it moved.',
  },
  missed: {
    name: 'Missed chances',
    about: "Your replies to your opponent's mistakes. Going wrong there lets them off the hook.",
    moves: "replies to your opponent's mistakes",
    tip: "When your opponent's move surprises you, look for checks, captures and threats before anything else.",
  },
  opening: {
    name: 'Opening',
    about: 'Mistakes in your first 10 moves.',
    moves: 'opening moves',
    tip: 'Learn the ideas behind your main openings, not only the moves: where your pieces belong and which pawn breaks you want.',
  },
  middlegame: {
    name: 'Middlegame',
    about: 'Mistakes between the opening and the endgame.',
    moves: 'middlegame moves',
    tip: 'Before each move, list the checks, captures and threats for both sides. Most middlegame mistakes are tactics one side missed.',
  },
  endgame: {
    name: 'Endgame',
    about: 'Mistakes once six or fewer queens, rooks, bishops and knights are left.',
    moves: 'endgame moves',
    tip: 'Study the basic endgames (king and pawn, rook endgames, the opposition) and bring your king into play early.',
  },
  timeTrouble: {
    name: 'Time trouble',
    about: 'Mistakes with less than 10% of your starting time left.',
    moves: 'moves with less than 10% of your time left',
    tip: 'Spend less time in the opening and in positions you know well, so you have time left when it matters.',
  },
  rushed: {
    name: 'Rushed moves',
    about: 'Mistakes played in a couple of seconds while you still had at least 30% of your time.',
    moves: 'quick moves with time to spare',
    tip: "When you have time, spend a few seconds on every move asking what your opponent's last move threatens.",
  },
  converting: {
    name: 'Converting wins',
    about: 'Points scored after reaching a clearly winning position (85% winning chances or more).',
    tip: "When you're winning, simplify: trade pieces, take away counterplay, and check every check and capture your opponent has.",
  },
  defending: {
    name: 'Defending',
    about: 'Points saved after reaching a clearly lost position (15% winning chances or less).',
    tip: "When you're lost, keep pieces on, make the position complicated and set problems. Don't resign too early.",
  },
  repertoire: {
    name: 'Repertoire',
    about: 'Opening families you score clearly below (or above) what the rating gaps predict, with 10 or more games.',
    tip: 'Swap a struggling opening for a line with clearer plans, or go through the games you lost with it.',
  },
}

const MOVE_CATEGORIES: CategoryId[] = ['hanging', 'missed', 'opening', 'middlegame', 'endgame', 'timeTrouble', 'rushed']
const OUTCOME_CATEGORIES: CategoryId[] = ['converting', 'defending']

const VERDICT: Record<CategoryResult['verdict'], string> = {
  weakness: 'Weakness',
  strength: 'Strength',
  neutral: 'No clear difference',
  'not-enough-data': 'Not enough data',
}

function verdictLabel(c: CategoryResult): string {
  if (c.verdict === 'weakness' && !c.clear) return 'Likely weakness'
  if (c.lean) return c.lean === 'better' ? 'Slightly better' : 'Slightly worse'
  return VERDICT[c.verdict]
}

/** Full colour for a clear verdict, faded for a likely weakness or a slight lean, grey otherwise. */
function verdictColour(c: CategoryResult): string {
  if (c.verdict === 'weakness') return c.clear ? RESULT_COLOUR.loss : `${RESULT_COLOUR.loss}cc`
  if (c.verdict === 'strength') return RESULT_COLOUR.win
  if (c.lean) return c.lean === 'better' ? `${RESULT_COLOUR.win}99` : `${RESULT_COLOUR.loss}99`
  return '#71717a'
}

const gamesLabel = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'game' : 'games'}`
const ratePct = (x: number) => `${x.toFixed(1)}%`

/** One or two sentences comparing the player with their opponents. */
function summary(c: CategoryResult): string {
  const copy = SKILL[c.id]
  if (c.rate && c.baseline !== null) {
    const what =
      c.id === 'hanging'
        ? `${ratePct(c.rate.value)} of your moves were mistakes that left a piece hanging`
        : `You made a mistake or blunder on ${ratePct(c.rate.value)} of your ${copy.moves}`
    const base = `${what}; your opponents, in equally balanced positions, on ${ratePct(c.baseline)}.`
    return c.excessPerGame > 0
      ? `${base} Compared with them, that costs you about ${c.excessPerGame.toFixed(1)} percentage points of winning chances a game.`
      : base
  }
  if (c.outcome) {
    const o = c.outcome
    const from = c.id === 'converting' ? 'clearly winning' : 'clearly lost'
    const mine = o.games ? pct(o.points / o.games) : '–'
    const theirs = o.opponentGames ? pct(o.opponentPoints / o.opponentGames) : '–'
    const base = `From ${from} positions you scored ${mine} of the points (${gamesLabel(o.games)}); your opponents, from the same, ${theirs} (${gamesLabel(o.opponentGames)}).`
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

/** The overview's skill profile: the biggest weakness in plain words, then the rest in brief. */
export function SkillCard({ games, skillsHref, analysisHref }: {
  games: Game[]
  skillsHref: string
  analysisHref: string
}) {
  const state = useSkillProfile(games)
  const { profile } = state
  if (!profile) return <NotReady state={state} analysisHref={analysisHref} title="Skill profile" />

  const [top, ...rest] = profile.weaknesses
  return (
    <Card
      title="Skill profile"
      aside={<span className="text-xs text-zinc-500">{gamesLabel(profile.games)} analysed</span>}
    >
      {top ? (
        <>
          <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
            {top.clear ? 'Your biggest weakness' : 'Your most likely weakness'}
          </p>
          <p className="mt-1 text-2xl font-semibold tracking-tight">{SKILL[top.id].name}</p>
          <p className="mt-2 max-w-3xl text-sm text-zinc-300">{summary(top)}</p>
          {caveat(top, profile.games) && <p className="mt-1 text-xs text-zinc-500">{caveat(top, profile.games)}</p>}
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
          <p className="text-lg font-semibold">No weakness stands out</p>
          <p className="mt-1 text-sm text-zinc-400">
            In these games you don't make more mistakes than your opponents in any situation we measure. More
            games may still reveal one.
          </p>
        </>
      )}
      <div className="mt-4 grid gap-4 border-t border-zinc-800 pt-4 text-sm sm:grid-cols-2">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Next to work on</p>
          <p className="mt-1 text-zinc-200">{rest.length ? rest.map((c) => SKILL[c.id].name).join(' · ') : 'Nothing else stands out'}</p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Strengths</p>
          <p className="mt-1 text-zinc-200">
            {profile.strengths.length ? profile.strengths.map((c) => SKILL[c.id].name).join(' · ') : 'None clear yet'}
          </p>
        </div>
      </div>
      <a
        href={skillsHref}
        onClick={(e) => followLink(e, skillsHref)}
        className="mt-4 inline-block text-sm font-medium text-brand hover:text-brand-hover"
      >
        See all ten skills →
      </a>
    </Card>
  )
}

function NotReady({ state, analysisHref, title }: { state: SkillProfileState; analysisHref: string; title: string }) {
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

export function Skills({ games, analysisHref, openingsHref }: {
  games: Game[]
  analysisHref: string
  openingsHref: string
}) {
  const a = useAnalysis()
  // Like the Analysis page, this page needs the engine, so opening it starts it unless paused.
  useEffect(() => {
    if (a.status === 'idle') start()
  }, [a.status])
  const state = useSkillProfile(games)
  const { profile } = state
  if (!profile) return <NotReady state={state} analysisHref={analysisHref} title="Skills" />

  const byId = new Map(profile.categories.map((c) => [c.id, c]))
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
        . Every skill is compared with your opponents in the same games: players at your level, in the same
        kinds of positions.
      </p>

      <Card title="Mistakes compared with your opponents">
        <div className="mb-1 hidden grid-cols-[10rem_minmax(0,1fr)_9rem_8rem] gap-4 text-xs text-zinc-500 md:grid">
          <span />
          <div className="flex justify-between">
            <span>More mistakes</span>
            <span>Same</span>
            <span>Fewer</span>
          </div>
          <span className="text-right">You · opponents</span>
          <span />
        </div>
        <ul className="divide-y divide-zinc-800/70">
          {MOVE_CATEGORIES.map((id) => (
            <SkillRow key={id} c={byId.get(id)!} games={profile.games} plot={<RatePlot c={byId.get(id)!} />}>
              {rateText(byId.get(id)!)}
            </SkillRow>
          ))}
        </ul>
        <p className="mt-3 text-xs text-zinc-500">
          Share of moves in each situation that were mistakes or blunders (10 or more points of winning chances
          lost). Left of the centre line means more mistakes than your opponents, right means fewer; the dot is your rate and the line its 95% range.
        </p>
      </Card>

      <Card title="Results from decisive positions">
        <ul className="divide-y divide-zinc-800/70">
          {OUTCOME_CATEGORIES.map((id) => (
            <SkillRow key={id} c={byId.get(id)!} games={profile.games} plot={<OutcomeBars c={byId.get(id)!} />} />
          ))}
        </ul>
      </Card>

      <Card title="Repertoire">
        <RepertoireBlock c={byId.get('repertoire')!} openingsHref={openingsHref} />
      </Card>

      <Card title="How to read this">
        <ul className="space-y-2 text-sm text-zinc-400">
          <li>
            Your opponents are the benchmark because matchmaking pairs you with players of a similar rating. Some
            situations are easier for everyone (the opening, for example), so comparing with them shows what's
            yours rather than what's normal at your level.
          </li>
          <li>
            Mistakes are compared at the same balance: your moves in roughly level positions against theirs in
            roughly level positions, and so on. Weaknesses are ranked by how many winning chances they cost you
            beyond what your opponents lose the same way.
          </li>
          <li>
            "Slightly better" or "slightly worse" means a difference big enough to matter that more games may
            confirm or wash out.
          </li>
          <li>
            "Likely" means the gap points one way but isn't statistically clear (95%) yet. These are associations
            in your games, not proven causes: time trouble, for example, can be a symptom of a hard position.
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

function SkillRow({ c, games, plot, children }: {
  c: CategoryResult
  games: number
  plot: ReactNode
  children?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-3 text-left md:grid-cols-[10rem_minmax(0,1fr)_9rem_8rem]"
      >
        <span className="text-sm font-medium text-zinc-100">{SKILL[c.id].name}</span>
        <span className="order-last col-span-2 md:order-none md:col-span-1">{plot}</span>
        <span className="hidden text-right text-xs tabular-nums text-zinc-400 md:block">{children}</span>
        <span className="flex items-center justify-end gap-2 text-xs" style={{ color: verdictColour(c) }}>
          {verdictLabel(c)}
          <span aria-hidden className={`text-zinc-500 transition ${open ? 'rotate-90' : ''}`}>
            ›
          </span>
        </span>
      </button>
      {open && <SkillDetail c={c} games={games} />}
    </li>
  )
}

function SkillDetail({ c, games }: { c: CategoryResult; games: number }) {
  const copy = SKILL[c.id]
  return (
    <div className="space-y-2 pb-4 text-sm">
      <p className="text-zinc-400">{copy.about}</p>
      <p className="text-zinc-300">{summary(c)}</p>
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

const rateText = (c: CategoryResult) =>
  c.rate && c.baseline ? `${ratePct(c.rate.value)} · ${ratePct(c.baseline)}` : '–'

/** log(ratio) is clipped to this: a third of the opponents' rate to three times it. */
const LOG_RANGE = Math.log(3)

/** Your mistake rate as a multiple of your opponents', on a log scale: more mistakes on the left. */
function RatePlot({ c }: { c: CategoryResult }) {
  if (!c.rate || !c.baseline) return <span className="text-xs text-zinc-500">Not enough moves to compare</span>
  const x = (rate: number) => {
    const v = Math.max(-LOG_RANGE, Math.min(LOG_RANGE, -Math.log(Math.max(rate, 1e-3) / c.baseline!)))
    return `${((v + LOG_RANGE) / (2 * LOG_RANGE)) * 100}%`
  }
  const colour = c.verdict === 'not-enough-data' ? '#52525b' : verdictColour(c)
  return (
    <div className="flex items-center gap-3">
      <div className="relative h-4 flex-1" aria-hidden>
        <div className="absolute inset-x-0 top-1/2 h-px bg-zinc-800" />
        <div className="absolute inset-y-0 left-1/2 w-px bg-zinc-600" />
        <div
          className="absolute top-1/2 h-0.5 -translate-y-1/2 rounded-full"
          style={{ left: x(c.rate.high), right: `calc(100% - ${x(c.rate.low)})`, background: colour, opacity: 0.7 }}
        />
        <div
          className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-zinc-900"
          style={{ left: x(c.rate.value), background: colour }}
        />
      </div>
      <span className="w-24 shrink-0 text-right text-xs tabular-nums text-zinc-400 md:hidden">{rateText(c)}</span>
    </div>
  )
}

/** The player's and opponents' average score from the situation, as two bars. */
function OutcomeBars({ c }: { c: CategoryResult }) {
  const o = c.outcome
  if (!o) return null
  const rows = [
    { label: 'You', points: o.points, games: o.games, colour: verdictColour(c) },
    { label: 'Opponents', points: o.opponentPoints, games: o.opponentGames, colour: '#71717a' },
  ]
  return (
    <div className="space-y-1">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-2 text-xs">
          <span className="w-16 shrink-0 text-zinc-500">{r.label}</span>
          <div className="h-2 flex-1 rounded-full bg-zinc-800">
            {r.games > 0 && (
              <div className="h-2 rounded-full" style={{ width: `${(r.points / r.games) * 100}%`, background: r.colour }} />
            )}
          </div>
          <span className="w-28 shrink-0 text-right tabular-nums text-zinc-400">
            {r.games ? pct(r.points / r.games) : '–'} of {gamesLabel(r.games)}
          </span>
        </div>
      ))}
    </div>
  )
}

function RepertoireBlock({ c, openingsHref }: { c: CategoryResult; openingsHref: string }) {
  return (
    <div className="text-sm">
      <p className="mb-1 text-xs" style={{ color: verdictColour(c) }}>
        {verdictLabel(c)}
      </p>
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
    </div>
  )
}

