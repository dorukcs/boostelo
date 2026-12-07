import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Estimate } from '../analytics/accuracy'
import {
  againstStronger,
  behaviour,
  LOW_TIME,
  SESSION_GAP,
  type Behaviour as BehaviourData,
  type ErrorGroup,
  type Level,
  type ScoreGroup,
  type Test,
} from '../analytics/behaviour'
import type { Phase } from '../analytics/positions'
import { CompareWithToggle } from '../components/CompareWith'
import { Card, ExpandIcon, VerdictChip } from '../components/ui'
import { OPPONENTS, useBenchmark, useWho, type Who } from '../lib/useBenchmark'
import { start, useAnalysis } from '../engine/runner'
import { pct, RESULT_COLOUR } from '../lib/format'
import { followLink } from '../lib/router'
import { MIN_PROFILE_GAMES, phasesOf, useAnalysedGames } from '../lib/useSkillProfile'
import type { Game } from '../types/game'

type Tone = 'good' | 'bad' | 'neutral'

/** A question's one-line answer: the strongest finding, or "no clear pattern". */
interface Answer {
  text: string
  tone: Tone
  /** How sure the finding is; null for no finding. */
  level: Level | null
  /** Other clear findings under the same question. */
  more: string[]
}

const TONE_COLOUR: Record<Tone, string> = { good: RESULT_COLOUR.win, bad: RESULT_COLOUR.loss, neutral: '#a1a1aa' }
const GREY = '#71717a'

const gamesLabel = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'game' : 'games'}`
const capitalise = (s: string) => s[0].toUpperCase() + s.slice(1)
const ptsAway = (v: number) => {
  const n = Math.round(Math.abs(v))
  return n === 0 ? 'right at expectation' : `${n} point${n === 1 ? '' : 's'} ${v < 0 ? 'below' : 'above'} expectation`
}

/* ------------------------------------------------------------------------------------------------
 * Answers
 * ---------------------------------------------------------------------------------------------- */

/** How each group reads in a sentence, e.g. "after a loss". */
const PHRASE: Record<string, string> = {
  '1st game': 'in the first game of a session',
  '2nd game': 'in the second game of a session',
  '3rd game': 'in the third game of a session',
  '4th–5th game': 'in games 4–5 of a session',
  '6th game on': 'from game 6 of a session on',
  'After a win': 'after a win',
  'After a draw': 'after a draw',
  'After a loss': 'after a loss',
  'After 2+ losses in a row': 'after two or more losses in a row',
  '200+ lower': 'against opponents rated 200+ below you',
  '100–200 lower': 'against opponents rated 100–200 below you',
  'Within 100': 'against opponents within 100 of your rating',
  '100–200 higher': 'against opponents rated 100–200 above you',
  '200+ higher': 'against opponents rated 200+ above you',
}

interface Finding {
  text: string
  test: Test
}

const scoreFinding = (g: ScoreGroup, who: Who = OPPONENTS): Finding | null =>
  g.test && g.vsExpected
    ? {
        text:
          who.higher && g.reference != null
            ? `${capitalise(PHRASE[g.label] ?? g.label)}, you score ${ptsAway(g.vsExpected.value)}; ${who.them}, ${ptsAway(g.reference)} (${gamesLabel(g.games)}).`
            : `${capitalise(PHRASE[g.label] ?? g.label)}, you score ${ptsAway(g.vsExpected.value)} (${gamesLabel(g.games)}).`,
        test: g.test,
      }
    : null

const errorFinding = (g: ErrorGroup, where: string, who: Who = OPPONENTS): Finding | null =>
  g.test && g.rate !== null && g.baseline !== null
    ? {
        text: `${g.test.effect < 0 ? 'More' : 'Fewer'} mistakes than ${who.them} ${where}: ${g.rate.toFixed(1)}% of moves against ${g.baseline.toFixed(1)}%.`,
        test: g.test,
      }
    : null

const LEVEL_RANK: Record<Level, number> = { clear: 0, likely: 1, slight: 2 }

/**
 * The strongest finding first: clear ones (largest effect first), then likely, then slight.
 * Other findings at the same level are listed under it; with none, the fallback.
 */
function answer(findings: (Finding | null)[], fallback: string): Answer {
  const graded = findings
    .filter((f): f is Finding => f !== null && f.test.level !== null)
    .sort((a, b) => LEVEL_RANK[a.test.level!] - LEVEL_RANK[b.test.level!] || a.test.p - b.test.p)
  if (!graded.length) return { text: fallback, tone: 'neutral', level: null, more: [] }
  const [top, ...rest] = graded
  return {
    text: top.text,
    tone: top.test.effect >= 0 ? 'good' : 'bad',
    level: top.test.level,
    more: rest.filter((f) => f.test.level === top.test.level).map((f) => f.text),
  }
}

/** The label shown before an answer: "Strength", "Weakness", "Slightly better" or "Slightly worse". */
function levelLabel(level: Level, tone: Tone): string {
  if (level === 'clear') return tone === 'good' ? 'Strength' : 'Weakness'
  return tone === 'good' ? 'Slightly better' : 'Slightly worse'
}

const enoughGroups = (groups: ScoreGroup[]) => groups.some((g) => g.vsExpected)

const CLOCK_WHERE: Record<string, string> = {
  'Over 50% left': 'with over half your time left',
  '20–50% left': 'with 20–50% of your time left',
  '10–20% left': 'with 10–20% of your time left',
  'Under 10% left': 'with under 10% of your time left',
}

const BALANCE_WHERE: Record<string, string> = {
  Lost: 'in lost positions',
  Worse: 'in worse positions',
  Equal: 'in equal positions',
  Better: 'in better positions',
  Winning: 'in winning positions',
}

function clockFindings(b: BehaviourData, who: Who): (Finding | null)[] {
  const t = b.time
  const findings: (Finding | null)[] = []
  if (t.lowTimeTest)
    findings.push({
      text: `You get into time trouble ${t.lowTimeTest.effect > 0 ? 'less' : 'more'} often than ${who.them}: in ${pct(t.lowTime)} of games against ${pct(t.opponentLowTime)}.`,
      test: t.lowTimeTest,
    })
  if (t.withTrouble.test && t.withTrouble.vsExpected)
    findings.push({
      text:
        who.higher && t.withTrouble.reference != null
          ? `In games where you get into time trouble you score ${ptsAway(t.withTrouble.vsExpected.value)}; ${who.them}, ${ptsAway(t.withTrouble.reference)} (${gamesLabel(t.withTrouble.games)}).`
          : `In games where you get into time trouble you score ${ptsAway(t.withTrouble.vsExpected.value)} (${gamesLabel(t.withTrouble.games)}).`,
      test: t.withTrouble.test,
    })
  if (t.openingTest && t.phaseShare)
    findings.push({
      text: `You spend ${pct(t.phaseShare.opening.mine)} of your time in the opening; ${who.them}, ${pct(t.phaseShare.opening.theirs)}.`,
      test: t.openingTest,
    })
  for (const g of b.clock ?? []) findings.push(errorFinding(g, CLOCK_WHERE[g.label], who))
  return findings
}

function resultFindings(b: BehaviourData, who: Who): (Finding | null)[] {
  const findings = b.afterResult.map((g) => scoreFinding(g, who))
  const p = b.paceAfterLoss
  // Playing faster after a loss is the usual sign of tilt; playing slower isn't a problem.
  if (p?.test && p.ratio < 1)
    findings.push({
      text: `After a loss you play ${Math.abs((p.ratio - 1) * 100).toFixed(0)}% faster than after a win or draw (${gamesLabel(p.games)}).`,
      test: p.test,
    })
  return findings
}

/* ------------------------------------------------------------------------------------------------
 * Page
 * ---------------------------------------------------------------------------------------------- */

export function BehaviourPage({ games, analysisHref }: { games: Game[]; analysisHref: string }) {
  const a = useAnalysis()
  // The clock and position questions need the engine, so opening the page starts it unless paused.
  useEffect(() => {
    if (a.status === 'idle') start()
  }, [a.status])
  const { analysed, total } = useAnalysedGames(games)
  const enough = analysed.length >= MIN_PROFILE_GAMES
  const bench = useBenchmark(games)
  const who = useWho(bench)
  const ready = bench.kind === 'ready' ? bench.bench : null
  const own = useMemo(() => behaviour(games, phasesOf, enough ? analysed : null), [games, analysed, enough])
  const b = useMemo(
    () => (who.higher && ready?.targetPool ? againstStronger(own, ready.levelPool, ready.targetPool) : own),
    [own, who.higher, ready],
  )
  const engineNote = `Needs ${MIN_PROFILE_GAMES} analysed games; ${analysed.length} of ${total} so far.`

  const questions: { title: string; answer: Answer; body: ReactNode }[] = [
    {
      title: 'Do you play worse late in a session?',
      answer: enoughGroups(b.sessionNumber)
        ? answer(b.sessionNumber.map((g) => scoreFinding(g, who)), 'Your results hold up through a session.')
        : { text: 'Not enough games yet.', tone: 'neutral', level: null, more: [] },
      body: (
        <>
          <ScoreRows groups={b.sessionNumber} who={who} />
          <Note>
            A session is a run of games, each starting within {SESSION_GAP / 60000} minutes of the previous one ending.
            Only {games[0]?.timeClass ?? 'these'} games are counted, so games of other types in between aren't seen.
          </Note>
        </>
      ),
    },
    {
      title: 'Does a result affect your next game?',
      answer: enoughGroups(b.afterResult)
        ? answer(resultFindings(b, who), 'Your next game goes about the same whatever happened before.')
        : { text: 'Not enough games played back to back yet.', tone: 'neutral', level: null, more: [] },
      body: (
        <>
          <ScoreRows groups={b.afterResult} who={who} />
          {b.paceAfterLoss && (
            <p className="mt-3 text-sm text-zinc-300">
              Your time per move after a loss is {Math.abs((b.paceAfterLoss.ratio - 1) * 100).toFixed(0)}%{' '}
              {b.paceAfterLoss.ratio < 1 ? 'less' : 'more'} than after a win or draw
              {who.higher && b.paceAfterLoss.reference != null
                ? `; for ${who.them}, ${Math.abs((b.paceAfterLoss.reference - 1) * 100).toFixed(0)}% ${b.paceAfterLoss.reference < 1 ? 'less' : 'more'}.`
                : '.'}{' '}
              <span className="text-zinc-500">Playing faster after a loss is a common sign of tilt.</span>
            </p>
          )}
          <Note>Only games in the same session as the previous one count here: a loss yesterday isn't tilt.</Note>
        </>
      ),
    },
    {
      title: 'How do you handle the clock?',
      answer: b.time.games >= 10
        ? answer(
            clockFindings(b, who),
            `Time trouble in ${pct(b.time.lowTime)} of your games, ${pct(b.time.opponentLowTime)} of ${who.higher ? `the games of ${who.them}` : "your opponents'"}.`,
          )
        : { text: 'These games have no clock times.', tone: 'neutral', level: null, more: [] },
      body: <ClockBody b={b} who={who} engineNote={enough ? null : engineNote} />,
    },
    {
      title: 'How do you play when ahead or behind?',
      answer: b.balance
        ? answer(
            b.balance.map((g) => errorFinding(g, BALANCE_WHERE[g.label], who)),
            `You make about as many mistakes as ${who.them}, whatever the position.`,
          )
        : { text: engineNote, tone: 'neutral', level: null, more: [] },
      body: b.balance ? (
        <>
          <ErrorRows groups={b.balance} who={who} />
          <Note>
            Positions by your winning chances before the move: lost under 15%, worse 15–40%, equal 40–60%, better
            60–85%, winning over 85%. In lost and won positions few moves change the result much, so mistakes there
            are rare for everyone.
          </Note>
        </>
      ) : (
        <EngineNeeded note={engineNote} analysisHref={analysisHref} />
      ),
    },
    {
      title: 'How do you do against stronger and weaker opponents?',
      answer: enoughGroups(b.ratingGap)
        ? answer(b.ratingGap.map((g) => scoreFinding(g, who)), 'You score about as the rating gap predicts at every gap.')
        : { text: 'Not enough games yet.', tone: 'neutral', level: null, more: [] },
      body: (
        <>
          <ScoreRows groups={b.ratingGap} who={who} />
          <Note>
            Expected scores come from the rating gap with each opponent, so beating weaker players is already
            allowed for.
          </Note>
        </>
      ),
    },
  ]

  return (
    <div className="space-y-4">
      <CompareWithToggle bench={bench} />
      <Card>
        <ul className="divide-y divide-zinc-800/70">
          {questions.map((q) => (
            <Question key={q.title} title={q.title} answer={q.answer}>
              {q.body}
            </Question>
          ))}
        </ul>
      </Card>

      <Card title="How to read this">
        <ul className="space-y-2 text-sm text-zinc-400">
          <li>
            Results are measured as score minus the score expected from the rating gap, in percentage points, so a
            stronger or weaker field doesn't fake a pattern. Mistakes are compared with your opponents in the same
            games, at the same balance.
          </li>
          <li>
            Slicing games many ways turns up some differences by chance, so each finding is graded.{' '}
            <span className="text-zinc-200">Strength</span> or <span className="text-zinc-200">weakness</span>: clear
            even after allowing for every comparison on this page.{' '}
            <span className="text-zinc-200">Slightly better</span> or{' '}
            <span className="text-zinc-200">slightly worse</span>: points one way, but more games may confirm it or
            wash it out. Faded marks in the charts are slight; grey means no clear difference.
          </li>
          <li>
            With <span className="text-zinc-200">players rated 200 higher</span>, each result is set against how
            stronger players score in the same situation (their score minus expected, from the Lichess open
            database), and mistakes against your opponents' rate scaled to how much less often stronger players err.
          </li>
          <li>
            These are associations, not causes. Scoring worse late in a session could be tiredness, or playing on to
            win back a loss; time trouble can be a symptom of a hard position rather than its cause.
          </li>
        </ul>
      </Card>
    </div>
  )
}

function Question({ title, answer, children }: { title: string; answer: Answer; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="group -mx-2 grid w-[calc(100%+1rem)] cursor-pointer grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 rounded-lg px-2 py-4 text-left transition hover:bg-zinc-800/40"
      >
        <span className="text-sm font-medium text-zinc-100">{title}</span>
        <span className="row-span-2 self-center">
          <ExpandIcon open={open} />
        </span>
        <span className="flex flex-col items-start gap-1.5 text-sm text-zinc-300 sm:flex-row sm:items-baseline sm:gap-3">
          {/* A fixed-width chip, so every answer's text starts in the same place and wraps under itself. */}
          <VerdictChip tone={answer.level ? answer.tone : 'neutral'} strength={answer.level ? (answer.level === 'clear' ? 'clear' : 'slight') : null} className="sm:w-32">
            {answer.level ? levelLabel(answer.level, answer.tone) : 'No clear difference'}
          </VerdictChip>
          <span className="min-w-0">
            {answer.text}
            {answer.more.length > 0 && <span className="text-zinc-500"> +{answer.more.length} more</span>}
          </span>
        </span>
      </button>
      {open && (
        <div className="pb-5">
          {answer.more.length > 0 && (
            <ul className="mb-4 space-y-1 text-sm text-zinc-300">
              {answer.more.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
          {children}
        </div>
      )}
    </li>
  )
}

const Note = ({ children }: { children: ReactNode }) => <p className="mt-3 text-xs text-zinc-500">{children}</p>

function EngineNeeded({ note, analysisHref }: { note: string; analysisHref: string }) {
  return (
    <p className="text-sm text-zinc-400">
      {note}{' '}
      <a href={analysisHref} onClick={(e) => followLink(e, analysisHref)} className="text-brand hover:text-brand-hover">
        See progress
      </a>
    </p>
  )
}

/** A mark's colour: full for a clear difference, faded for a slight one, grey for none. */
function markColour(t: Test | null): string {
  if (!t?.level) return GREY
  const c = TONE_COLOUR[t.effect >= 0 ? 'good' : 'bad']
  return t.level === 'clear' ? c : `${c}99`
}

/* ------------------------------------------------------------------------------------------------
 * Charts
 * ---------------------------------------------------------------------------------------------- */

/** Score against expectation for each group: a dot with its 95% range, centred on zero. */
function ScoreRows({ groups, who }: { groups: ScoreGroup[]; who: Who }) {
  return (
    <div className="max-w-2xl">
      <div className="mb-1 flex justify-between text-xs text-zinc-500 sm:hidden">
        <span>← Below expected</span>
        <span>Above →</span>
      </div>
      <div className="mb-1 hidden grid-cols-[10rem_minmax(0,1fr)_7rem] gap-3 text-xs text-zinc-500 sm:grid">
        <span />
        <div className="flex justify-between">
          <span>Below expected</span>
          <span>Above</span>
        </div>
        <span className="text-right">vs expected</span>
      </div>
      {groups.map((g) => (
        <div
          key={g.label}
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-1.5 text-sm sm:grid-cols-[10rem_minmax(0,1fr)_7rem]"
        >
          <span className="text-zinc-300">
            {g.label} <span className="text-xs text-zinc-500">· {g.games}</span>
          </span>
          <span className="order-last col-span-2 sm:order-none sm:col-span-1">
            {g.vsExpected ? (
              <DiffPlot est={g.vsExpected} range={40} colour={markColour(g.test)} reference={who.higher ? g.reference : null} />
            ) : (
              <span className="text-xs text-zinc-500">Too few games</span>
            )}
          </span>
          <span className="text-right text-xs tabular-nums text-zinc-400">
            {g.vsExpected ? `${g.vsExpected.value >= 0 ? '+' : '−'}${Math.abs(g.vsExpected.value).toFixed(1)} pts` : '–'}
            {who.higher && g.reference != null && (
              <span className="block text-[11px] text-zinc-500">
                {who.label}: {g.reference >= 0 ? '+' : '−'}
                {Math.abs(g.reference).toFixed(1)}
              </span>
            )}
          </span>
        </div>
      ))}
      {who.higher && (
        <Note>The light tick on each line marks {who.them}: their score against expectation in the same situation.</Note>
      )}
    </div>
  )
}

function DiffPlot({ est, range, colour, reference }: { est: Estimate; range: number; colour: string; reference?: number | null }) {
  const x = (v: number) => `${((Math.max(-range, Math.min(range, v)) + range) / (2 * range)) * 100}%`
  return (
    <div className="relative h-4" aria-hidden>
      <div className="absolute inset-x-0 top-1/2 h-px bg-zinc-800" />
      <div className="absolute inset-y-0 left-1/2 w-px bg-zinc-600" />
      {reference != null && (
        <div className="absolute -inset-y-0.5 w-0.5 -translate-x-1/2 rounded-full bg-zinc-300" style={{ left: x(reference) }} />
      )}
      <div
        className="absolute top-1/2 h-0.5 -translate-y-1/2 rounded-full"
        style={{ left: x(est.low), right: `calc(100% - ${x(est.high)})`, background: colour, opacity: 0.7 }}
      />
      <div
        className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-zinc-900"
        style={{ left: x(est.value), background: colour }}
      />
    </div>
  )
}

/** The player's mistake rate against the opponents' at the same balance, as two bars per group. */
function ErrorRows({ groups, who }: { groups: ErrorGroup[]; who: Who }) {
  const max = Math.max(5, ...groups.flatMap((g) => [g.rate ?? 0, g.baseline ?? 0]))
  return (
    <div className="max-w-2xl space-y-3">
      {groups.map((g) => (
        <div key={g.label} className="grid gap-x-3 gap-y-1 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]">
          <span className="text-zinc-300">
            {g.label} <span className="text-xs text-zinc-500">· {g.moves} moves</span>
          </span>
          {g.baseline === null || g.rate === null ? (
            <span className="text-xs text-zinc-500">Too few moves</span>
          ) : (
            <div className="space-y-1">
              <Bar label="You" value={g.rate} max={max} colour={markColour(g.test)} />
              <Bar label={who.label} value={g.baseline} max={max} colour="#3f3f46" />
            </div>
          )}
        </div>
      ))}
      <Note>Share of moves that were mistakes or blunders (10 or more points of winning chances lost).</Note>
    </div>
  )
}

function Bar({ label, value, max, colour, text }: { label: string; value: number; max: number; colour: string; text?: string }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-16 shrink-0 text-zinc-500">{label}</span>
      <div className="h-2 flex-1 rounded-full bg-zinc-800">
        <div className="h-2 rounded-full" style={{ width: `${Math.min(100, (value / max) * 100)}%`, background: colour }} />
      </div>
      <span className="w-12 shrink-0 text-right tabular-nums text-zinc-400">{text ?? `${value.toFixed(1)}%`}</span>
    </div>
  )
}

const PHASES: Phase[] = ['opening', 'middlegame', 'endgame']
const PHASE_LABEL: Record<Phase, string> = { opening: 'Opening', middlegame: 'Middlegame', endgame: 'Endgame' }
const PHASE_COLOUR: Record<Phase, string> = { opening: '#6b8ac9', middlegame: '#52525b', endgame: '#a1a1aa' }

function ClockBody({ b, who: w, engineNote }: { b: BehaviourData; who: Who; engineNote: string | null }) {
  const t = b.time
  if (t.games < 10) return <p className="text-sm text-zinc-400">These games have no clock times.</p>
  return (
    <div className="space-y-5">
      <section>
        <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">
          Games with under {LOW_TIME * 100}% of your time left at some point
        </h3>
        <div className="max-w-md space-y-1">
          <Bar label="You" value={t.lowTime * 100} max={100} colour={markColour(t.lowTimeTest)} text={pct(t.lowTime)} />
          <Bar label={w.label} value={t.opponentLowTime * 100} max={100} colour="#3f3f46" text={pct(t.opponentLowTime)} />
        </div>
        <p className="mt-2 text-sm text-zinc-300">
          {t.withTrouble.vsExpected
            ? `In those games you score ${ptsAway(t.withTrouble.vsExpected.value)}; in the rest, ${t.withoutTrouble.vsExpected ? ptsAway(t.withoutTrouble.vsExpected.value) : '–'}.`
            : `Too few games with time trouble (${t.withTrouble.games}) to compare results.`}{' '}
          {t.lostOnTime > 0 && <span className="text-zinc-500">You lost {gamesLabel(t.lostOnTime)} on time.</span>}
        </p>
      </section>

      {t.phaseShare && (
        <section>
          <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">Where your time goes</h3>
          <div className="max-w-md space-y-1.5">
            {(['mine', 'theirs'] as const).map((who) => (
              <div key={who} className="flex items-center gap-2 text-xs">
                <span className="w-16 shrink-0 text-zinc-500">{who === 'mine' ? 'You' : w.label}</span>
                <div className="flex h-2.5 flex-1 gap-0.5 overflow-hidden rounded-full">
                  {PHASES.map((p) => (
                    <div
                      key={p}
                      title={`${PHASE_LABEL[p]}: ${pct(t.phaseShare![p][who])}`}
                      style={{ width: `${t.phaseShare![p][who] * 100}%`, background: PHASE_COLOUR[p] }}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400">
            {PHASES.map((p) => (
              <span key={p} className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-sm" style={{ background: PHASE_COLOUR[p] }} />
                {PHASE_LABEL[p]} {pct(t.phaseShare![p].mine)} · {pct(t.phaseShare![p].theirs)}
              </span>
            ))}
          </p>
          <Note>
            From your newest {gamesLabel(t.phaseGames)} with clock times. Each
            side's first move isn't counted, since Lichess arena players can halve their clock.
          </Note>
        </section>
      )}

      <section>
        <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">Mistakes by time left</h3>
        {b.clock ? <ErrorRows groups={b.clock} who={w} /> : <p className="text-sm text-zinc-400">{engineNote}</p>}
      </section>
    </div>
  )
}
