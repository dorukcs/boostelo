import { Chess, type Square } from 'chess.js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { openingFamily } from '../analytics/openings'
import {
  dueReviews,
  focusFor,
  nextReview,
  skillFocus,
  fromLichess,
  fromOwn,
  isClearPuzzle,
  isSolution,
  openingFilesFor,
  ownCandidates,
  pickNear,
  bandsNear,
  ALL_BANDS,
  unseenNear,
  SET_LABEL,
  TIME_TROUBLE_SECONDS,
  type Focus,
  type OpeningFile,
  type Puzzle,
  type RawPuzzle,
  type Review,
} from '../analytics/puzzles'
import { UNKNOWN_OPENING } from '../analytics/openings'
import { focusKind, type CategoryId, type CategoryResult, type SkillProfile } from '../analytics/weaknesses'
import { Board } from '../components/Board'
import { Card, Segmented, VerdictChip } from '../components/ui'
import { Stockfish } from '../engine/stockfish'
import { RESULT_COLOUR, shortDate } from '../lib/format'
import { followLink } from '../lib/router'
import { SKILL } from '../lib/skills'
import { verdictLabel, verdictTone } from '../lib/verdict'
import { MIN_PROFILE_GAMES, useAnalysedGames, useSkillProfile } from '../lib/useSkillProfile'
import type { Game } from '../types/game'

/* ------------------------------------------------------------------------------------------------
 * Storage and data
 * ---------------------------------------------------------------------------------------------- */

type Result = 'solved' | 'failed'
const RESULTS_KEY = 'boostelo:puzzle-results'
const CHECKS_KEY = 'boostelo:own-puzzle-checks'
/** Missed Lichess puzzles waiting to come back, by puzzle id. */
const REVIEWS_KEY = 'boostelo:puzzle-reviews'
/** At most this many reviews open a session. */
const SESSION_REVIEWS = 4

function readJson<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? fallback
  } catch {
    return fallback
  }
}
const writeJson = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage full or blocked: results just aren't remembered.
  }
}

const fileCache = new Map<string, Promise<unknown>>()
function load<T>(path: string): Promise<T> {
  let p = fileCache.get(path)
  if (!p) {
    p = fetch(path).then((r) => {
      if (!r.ok) throw new Error(`Couldn't load ${path}`)
      return r.json()
    })
    fileCache.set(path, p)
  }
  return p as Promise<T>
}

/** Puzzles in a session, and how many come from each focus. */
const SESSION_SIZE = 12
/** The engine's check of a position from the player's games. */
const CHECK_NODES = 300_000
const OWN_CANDIDATES = 30

/* ------------------------------------------------------------------------------------------------
 * Reasons
 * ---------------------------------------------------------------------------------------------- */

/** `them`: who the skills were compared with (players at the player's rating, or their opponents). */
function verdictWords(c: CategoryResult | undefined, profile: SkillProfile | null, them: string): string {
  if (!c) return ''
  switch (focusKind(c)) {
    case 'weakness':
      return 'a weakness of yours'
    case 'likely':
    case 'lean':
      return `slightly worse than ${them}`
    case 'higher':
      return 'where players rated 200 higher pull ahead'
    case 'relative':
      // Only the profile's first focus is "the thinnest margin"; a skill trained by choice may be a strength.
      if (profile?.focus[0]?.id === c.id) return c.verdict === 'strength' ? 'your thinnest margin' : `level with ${them}`
      return c.verdict === 'strength' ? 'one of your strengths' : c.verdict === 'neutral' ? `level with ${them}` : ''
  }
}

function reasonFor(focus: Focus, profile: SkillProfile | null, them: string): string {
  if (!focus.skill) return 'General tactics'
  // A focus from the comparison with stronger players carries that comparison.
  const c = profile?.focus.find((x) => x.id === focus.skill) ?? profile?.categories.find((x) => x.id === focus.skill)
  const words = verdictWords(c, profile, them)
  return `${SKILL[focus.skill].name}${words ? `: ${words}` : ''}`
}

/* ------------------------------------------------------------------------------------------------
 * Page
 * ---------------------------------------------------------------------------------------------- */

type Mode = 'picked' | 'own'

export function Puzzles({ games, analysisHref, skillsHref }: { games: Game[]; analysisHref: string; skillsHref: string }) {
  const params = new URLSearchParams(location.search)
  // A link opens one pack: /puzzles?train=endgame, or the mix with train=mix. Without one, the packs.
  const asked = params.get('train')
  const train: PackId | null = asked === 'mix' || (asked && asked in SKILL) ? (asked as PackId) : null
  // The page opens on the player's own mistakes; training links ask for the picked set.
  const [mode, setMode] = useState<Mode>(train || params.get('source') === 'picked' ? 'picked' : 'own')
  const { profile, analysed, base } = useSkillProfile(games)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Puzzle source"
          value={mode}
          onChange={setMode}
          options={[
            { id: 'own', label: 'From your games' },
            { id: 'picked', label: 'Picked for you' },
          ]}
        />
        <p className="text-xs text-zinc-500">
          {mode === 'picked'
            ? 'Puzzles from the Lichess puzzle database, chosen for your weaknesses, rating and openings.'
            : 'Positions where you went wrong, kept only when one move is clearly best.'}
        </p>
      </div>
      {mode === 'picked' ? (
        <Picked games={games} profile={profile} them={base.them} analysed={analysed} skillsHref={skillsHref} train={train} />
      ) : (
        <Own games={games} analysisHref={analysisHref} />
      )}
    </div>
  )
}

/** The puzzle set stops at about 3000 (scripts/build-puzzles.mjs), so above this the hardest are all there is. */
const TOP_PUZZLES = 2900

/** The player's latest rating, for choosing puzzle difficulty. */
const ratingOf = (games: Game[]) => games[0]?.ratingAfter ?? games[0]?.playerRating ?? 1500

/** The player's most played opening families. */
function mainOpenings(games: Game[], n = 2): string[] {
  const counts = new Map<string, number>()
  for (const g of games) {
    const f = openingFamily(g).family
    if (f !== UNKNOWN_OPENING) counts.set(f, (counts.get(f) ?? 0) + 1)
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([f]) => f)
}

/** A pack's practice: the skill's puzzle sets, or for repertoire the openings (weak ones first, else the main ones). */
function packFocus(id: CategoryId, weakOpenings: string[], main: string[]): Focus | null {
  if (id === 'repertoire') {
    const openings = weakOpenings.length ? weakOpenings : main
    return openings.length ? { skill: id, sets: [], openings } : null
  }
  return skillFocus(id, weakOpenings, main)
}

function weakOpeningsOf(profile: SkillProfile | null): string[] {
  const weak = profile?.categories.find((c) => c.id === 'repertoire')
  return weak?.verdict === 'weakness' ? weak.families.map((f) => f.name) : []
}

/** Packs in reading order: clear weaknesses, then leans against, level, leans for, strengths, too little data. */
function packRank(c: CategoryResult | undefined): number {
  if (!c || c.verdict === 'not-enough-data') return 5
  const { tone, strength } = verdictTone(c)
  if (tone === 'bad') return strength === 'clear' ? 0 : 1
  if (tone === 'neutral') return 2
  return strength === 'clear' ? 4 : 3
}

/** One line of evidence for a pack. `them` adds who the player is compared with. */
function packLine(c: CategoryResult | undefined, them?: string): string {
  if (!c || c.verdict === 'not-enough-data') return 'Too few examples in your games yet'
  const vs = (x: string) => (them ? `${x} for ${them}` : x)
  if (c.rate && c.baseline !== null) {
    const what = c.id === 'hanging' ? 'Left a piece hanging on' : 'Mistakes on'
    return `${what} ${c.rate.value.toFixed(1)}% of moves, ${vs(`vs ${c.baseline.toFixed(1)}%`)}`
  }
  if (c.outcome) {
    const o = c.outcome
    if (!o.games) return 'Too few examples in your games yet'
    const theirs = o.opponentGames ? ` ${vs(`vs ${pct(o.opponentPoints / o.opponentGames)}`)}` : ''
    return `Scored ${pct(o.points / o.games)} from ${c.id === 'converting' ? 'winning' : 'lost'} positions,${theirs}`
  }
  if (c.id === 'repertoire') {
    const names = c.families.map((f) => f.name).join(', ')
    if (c.verdict === 'weakness') return `Below what the rating gaps predict: ${names}`
    if (c.verdict === 'strength') return `Above what the rating gaps predict: ${names}`
    return 'Puzzles from the openings you play'
  }
  return ''
}

const pct = (x: number) => `${Math.round(x * 100)}%`

/** Solved and missed puzzles per pack, counted from the first try of each puzzle. */
const PACKS_KEY = 'boostelo:pack-progress'
type PackProgress = Record<string, { solved: number; missed: number }>

type PackId = CategoryId | 'mix'

/** The Puzzles page with a pack open (`train=<pack>`), or the pack list without one. */
function packHref(pack: PackId | null): string {
  const params = new URLSearchParams(location.search)
  params.delete('train')
  if (pack) params.set('train', pack)
  else params.set('source', 'picked')
  const q = params.toString()
  return `${location.pathname}${q ? `?${q}` : ''}`
}

function Picked({ games, profile, them, analysed, skillsHref, train }: {
  games: Game[]
  profile: SkillProfile | null
  them: string
  analysed: number
  skillsHref: string
  train: PackId | null
}) {
  return train ? (
    <PackSession games={games} profile={profile} them={them} analysed={analysed} skillsHref={skillsHref} pack={train} />
  ) : (
    <Packs games={games} profile={profile} them={them} analysed={analysed} />
  )
}

interface Pack {
  id: PackId
  name: string
  focus: Focus[]
  c?: CategoryResult
}

function Packs({ games, profile, them, analysed }: { games: Game[]; profile: SkillProfile | null; them: string; analysed: number }) {
  const rating = ratingOf(games)
  const [open, setOpen] = useState<Pack | null>(null)
  const { mix, packs } = useMemo(() => {
    const weak = weakOpeningsOf(profile)
    const main = mainOpenings(games)
    const mixFocus = focusFor(profile, weak, main).slice(0, 3)
    const byId = new Map(profile?.categories.map((c) => [c.id, c]))
    const list: Pack[] = []
    for (const id of Object.keys(SKILL) as CategoryId[]) {
      const f = packFocus(id, weak, main)
      if (f) list.push({ id, name: SKILL[id].name, focus: [f], c: byId.get(id) })
    }
    // A stable sort keeps the skills' own order within each verdict.
    if (profile) list.sort((a, b) => packRank(a.c) - packRank(b.c))
    return { mix: { id: 'mix', name: 'Your training mix', focus: mixFocus } as Pack, packs: list }
  }, [profile, games])
  const progress = readJson<PackProgress>(PACKS_KEY, {})
  // Read once when the packs open: reviews fall due by the day.
  const [due] = useState(() => dueReviews(readJson<Record<string, Review>>(REVIEWS_KEY, {}), Date.now(), SESSION_REVIEWS).length)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(mix)}
        className="flex w-full items-center gap-4 rounded-xl border border-brand/40 bg-zinc-900 p-5 text-left transition-colors hover:border-brand"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-zinc-100">Your training mix</span>
          <span className="mt-0.5 block text-sm text-zinc-400">
            {mixWords(mix.focus)}
            {due > 0 && `, plus ${due} missed ${due === 1 ? 'puzzle' : 'puzzles'} due for review`}
          </span>
        </span>
        <span className="shrink-0 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-zinc-950">Open</span>
      </button>
      {!profile && (
        <p className="text-xs text-zinc-500">
          Packs show how each skill compares once {MIN_PROFILE_GAMES} games are analysed ({analysed} so far).
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {packs.map((p) => (
          <PackCard key={p.id} pack={p} progress={progress[p.id]} onOpen={() => setOpen(p)} />
        ))}
      </div>
      {open && (
        <PackDialog
          pack={open}
          them={them}
          rating={rating}
          progress={open.id === 'mix' ? undefined : progress[open.id]}
          due={open.id === 'mix' ? due : 0}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  )
}

function mixWords(focus: Focus[]): string {
  const names = focus.map((f) => (f.skill ? SKILL[f.skill].name.toLowerCase() : 'general tactics'))
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]
  return `${list[0].toUpperCase()}${list.slice(1)}`
}

function Chip({ c }: { c?: CategoryResult }) {
  if (!c) return null
  const { tone, strength } = verdictTone(c)
  return (
    <VerdictChip tone={tone} strength={strength}>
      {verdictLabel(c)}
    </VerdictChip>
  )
}

function PackCard({ pack, progress, onOpen }: { pack: Pack; progress?: { solved: number; missed: number }; onOpen: () => void }) {
  const done = progress ? progress.solved + progress.missed : 0
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-28 flex-col items-start gap-2 rounded-xl border border-zinc-800 bg-zinc-900 p-3.5 text-left transition-colors hover:border-zinc-600"
    >
      <span className="text-sm font-semibold text-zinc-100">{pack.name}</span>
      <Chip c={pack.c} />
      <span className="mt-auto text-xs text-zinc-500">
        {done ? `${progress!.solved} of ${done} solved` : 'Not started'}
      </span>
    </button>
  )
}

function PackDialog({ pack, them, rating, progress, due, onClose }: {
  pack: Pack
  them: string
  rating: number
  progress?: { solved: number; missed: number }
  due: number
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])
  const href = packHref(pack.id)
  const skill = pack.id === 'mix' ? null : SKILL[pack.id]
  const f = pack.focus
  const sets = [...new Set(f.flatMap((x) => x.sets))].map((s) => SET_LABEL[s])
  const openings = [...new Set(f.flatMap((x) => x.openings))]
  const timed = f.some((x) => x.skill === 'timeTrouble')
  const done = progress ? progress.solved + progress.missed : 0
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      // A click on the backdrop lands on the dialog itself.
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-zinc-700 bg-zinc-900 p-0 text-zinc-100 backdrop:bg-black/70"
    >
      <div className="p-5">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold">{pack.name}</h2>
            {pack.c && (
              <div className="mt-1.5">
                <Chip c={pack.c} />
              </div>
            )}
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={() => ref.current?.close()}
            className="-mr-1 -mt-1 rounded-md px-2 py-1 text-xl leading-none text-zinc-500 hover:text-zinc-200"
          >
            ×
          </button>
        </div>
        <div className="mt-3 space-y-2 text-sm text-zinc-300">
          {pack.id === 'mix' ? (
            <p>
              The skills most worth training, mixed: {mixWords(f).toLowerCase()}
              {due > 0 && `, starting with ${due} missed ${due === 1 ? 'puzzle' : 'puzzles'} due for review`}.
            </p>
          ) : (
            <>
              {pack.c && <p>{packLine(pack.c, them)}.</p>}
              <p className="text-zinc-400">{skill!.about}</p>
              <p className="text-zinc-400">
                <span className="text-zinc-300">Tip: </span>
                {skill!.tip}
              </p>
            </>
          )}
        </div>
        <p className="mt-4 text-xs text-zinc-500">
          {SESSION_SIZE} puzzles {rating >= TOP_PUZZLES ? 'from the hardest in the set' : `around your rating (${rating})`}
          {timed && `, against a ${TIME_TROUBLE_SECONDS}-second clock`}.
          {sets.length > 0 && ` Sets: ${sets.join(' · ')}.`}
          {openings.length > 0 && ` Openings: ${openings.join(', ')}.`}
          {done > 0 && ` You've solved ${progress!.solved} of ${done} here so far.`}
        </p>
        <div className="mt-5 flex items-center gap-3">
          <a
            href={href}
            onClick={(e) => followLink(e, href)}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-brand-hover"
          >
            {pack.id === 'mix' ? 'Start the mix' : 'Start pack'}
          </a>
          <button type="button" onClick={() => ref.current?.close()} className="text-sm text-zinc-400 hover:text-zinc-200">
            Close
          </button>
        </div>
      </div>
    </dialog>
  )
}

function PackSession({ games, profile, them, analysed, skillsHref, pack }: {
  games: Game[]
  profile: SkillProfile | null
  them: string
  analysed: number
  skillsHref: string
  pack: PackId
}) {
  const rating = ratingOf(games)
  const single = pack !== 'mix'
  const focus = useMemo(() => {
    const weak = weakOpeningsOf(profile)
    const main = mainOpenings(games)
    const one = single && packFocus(pack, weak, main)
    return one ? [one] : focusFor(profile, weak, main).slice(0, 3)
  }, [profile, games, pack, single])
  const c = single ? profile?.categories.find((x) => x.id === pack) : undefined
  const allHref = packHref(null)

  const [loaded, setLoaded] = useState<{ key: string; puzzles: Puzzle[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [round, setRound] = useState(0)
  const key = `${single ? 'one' : 'mix'}|${focus.map((f) => `${f.skill}:${f.sets.join()}:${f.openings.join()}`).join('|')}`
  const sessionKey = `${key}:${rating}:${round}`
  const puzzles = loaded?.key === sessionKey ? loaded.puzzles : null

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const seen = new Set(Object.keys(readJson<Record<string, Result>>(RESULTS_KEY, {})))
        const index = await load<OpeningFile[]>('/puzzles/openings.json')
        const seed = Math.floor(Date.now() / 86_400_000) * 31 + round
        // Missed puzzles that are due come back first, in the mixed sessions.
        const reviews = single ? [] : dueReviews(readJson<Record<string, Review>>(REVIEWS_KEY, {}), Date.now(), SESSION_REVIEWS)
        const review = reviews.map((r) => ({ ...fromLichess(r.raw, `Review · ${r.reason}`), seconds: r.seconds }))
        const perFocus = Math.ceil((SESSION_SIZE - review.length) / focus.length)
        const groups: Puzzle[][] = []
        for (const f of focus) {
          const dirs = [
            ...f.sets.map((s) => `/puzzles/${s}`),
            ...f.openings.flatMap((o) => openingFilesFor(o, index)).map((o) => `/puzzles/openings/${o.file}`),
          ]
          // Only the bands near the rating load; all of them once those have run out.
          const read = async (bands: string[]) =>
            (await Promise.all(dirs.flatMap((d) => bands.map((b) => load<RawPuzzle[]>(`${d}/${b}`))))).flat()
          let list = await read(bandsNear(rating))
          if (unseenNear(list, rating, seen) < perFocus) list = await read(ALL_BANDS)
          const picked = pickNear(list, rating, perFocus, seen, seed)
          // Time trouble is trained against a clock: the pressure is the point.
          const seconds = f.skill === 'timeTrouble' ? TIME_TROUBLE_SECONDS : undefined
          const pk = f.skill ?? undefined
          groups.push(picked.map((raw) => ({ ...fromLichess(raw, reasonFor(f, profile, them)), seconds, pack: pk })))
        }
        // Interleave the focuses, so a session isn't all one theme.
        const mixed: Puzzle[] = [...review]
        for (let i = 0; mixed.length < SESSION_SIZE && groups.some((g) => i < g.length); i++)
          for (const g of groups) if (g[i] && mixed.length < SESSION_SIZE) mixed.push(g[i])
        if (!cancelled) setLoaded({ key: sessionKey, puzzles: mixed })
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Couldn’t load puzzles.')
      }
    })()
    return () => {
      cancelled = true
    }
    // The focus key stands in for the focus list and profile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionKey])

  return (
    <>
      <Card>
        <a href={allHref} onClick={(e) => followLink(e, allHref)} className="text-sm text-brand hover:text-brand-hover">
          ← All packs
        </a>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold">{single ? SKILL[pack as CategoryId].name : 'Your training mix'}</h2>
          <Chip c={c} />
        </div>
        <p className="mt-1 text-sm text-zinc-400">
          {rating >= TOP_PUZZLES
            ? `The hardest puzzles in the set (your rating, ${rating}, is above most of them)`
            : `Puzzles around your rating (${rating})`}
          {single ? (c ? `. ${packLine(c, them)}.` : '.') : `: ${mixWords(focus).toLowerCase()}. `}
          {!single &&
            (profile ? (
              <a href={skillsHref} onClick={(e) => followLink(e, skillsHref)} className="text-brand hover:text-brand-hover">
                Why these?
              </a>
            ) : (
              <span className="text-zinc-500">
                Puzzles follow your weaknesses once {MIN_PROFILE_GAMES} games are analysed ({analysed} so far).
              </span>
            ))}
        </p>
      </Card>
      {error ? (
        <Card>
          <p className="text-sm text-zinc-400">{error}</p>
        </Card>
      ) : puzzles === null ? (
        <Card>
          <p className="py-10 text-center text-sm text-zinc-400">Choosing your puzzles…</p>
        </Card>
      ) : puzzles.length === 0 ? (
        <Card>
          <p className="py-10 text-center text-sm text-zinc-400">You've done every puzzle we have for this pack.</p>
        </Card>
      ) : (
        <Session key={`${key}:${round}`} puzzles={puzzles} onMore={() => setRound((r) => r + 1)} />
      )}
    </>
  )
}

/** Checks the player's mistakes with the engine, a few at a time, and keeps the fair ones. */
function Own({ games, analysisHref }: { games: Game[]; analysisHref: string }) {
  const { analysed } = useAnalysedGames(games)
  const candidates = useMemo(() => ownCandidates(analysed, OWN_CANDIDATES), [analysed])
  const [started, setStarted] = useState(false)
  const ids = candidates.map((c) => `${c.game.id}:${c.ply}`).join()
  // The scan belongs to one candidate list; a new list starts it again.
  const [scan, setScan] = useState<{ ids: string; found: Puzzle[]; checked: number }>({ ids, found: [], checked: 0 })
  const { found, checked } = scan.ids === ids ? scan : { found: [], checked: 0 }

  useEffect(() => {
    if (!candidates.length) return
    let cancelled = false
    let engine: Stockfish | null = null
    const update = (f: (s: { found: Puzzle[]; checked: number }) => { found: Puzzle[]; checked: number }) =>
      setScan((s) => ({ ids, ...f(s.ids === ids ? s : { found: [], checked: 0 }) }))
    // Each run starts from nothing: with every check cached the loop finishes before the first
    // await, so a re-run (React's dev double effect, a remount) would otherwise add them twice.
    update(() => ({ found: [], checked: 0 }))
    void (async () => {
      const checks = readJson<Record<string, boolean>>(CHECKS_KEY, {})
      for (const [i, c] of candidates.entries()) {
        if (cancelled) return
        const id = `own:${c.game.id}:${c.ply}`
        let clear = checks[id]
        if (clear === undefined) {
          engine ??= await Stockfish.start()
          if (cancelled) break
          clear = isClearPuzzle(await engine.topMoves(c.fen, CHECK_NODES, 2), c.best)
          checks[id] = clear
          writeJson(CHECKS_KEY, checks)
        }
        if (cancelled) break
        if (clear) {
          const reason = `Your game vs ${c.game.opponentName}, ${shortDate(c.game.endedAt)}`
          update((s) => (s.found.some((p) => p.id === id) ? s : { ...s, found: [...s.found, fromOwn(c, reason)] }))
        }
        update((s) => ({ ...s, checked: i + 1 }))
      }
      engine?.stop()
      engine = null
    })()
    return () => {
      cancelled = true
      engine?.stop()
    }
    // The candidate ids stand in for the candidate list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids])

  if (analysed.length === 0)
    return (
      <Card>
        <p className="text-sm text-zinc-400">
          Puzzles from your games need analysed games.{' '}
          <a href={analysisHref} onClick={(e) => followLink(e, analysisHref)} className="text-brand hover:text-brand-hover">
            Analyse my games
          </a>
        </p>
      </Card>
    )

  const done = checked >= candidates.length
  return (
    <>
      <Card>
        <p className="text-sm text-zinc-300">
          {done
            ? `${found.length} of your ${candidates.length} costliest mistakes have one clearly best move.`
            : `Checking your costliest mistakes with the engine: ${checked} of ${candidates.length} checked, ${found.length} kept so far.`}
        </p>
        <p className="mt-1 text-xs text-zinc-500">
          A position is kept only when the engine's best move beats every other move by at least 15 points of
          winning chances, so there's one right answer.
        </p>
      </Card>
      {found.length === 0 ? (
        <Card>
          <p className="py-10 text-center text-sm text-zinc-400">
            {done ? 'None of these mistakes has a single clear answer. More analysed games will add some.' : 'Finding the first puzzle…'}
          </p>
        </Card>
      ) : started || done || found.length >= 3 ? (
        <Session puzzles={found} />
      ) : (
        <Card>
          <button
            type="button"
            onClick={() => setStarted(true)}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-brand-hover"
          >
            Start with {found.length} {found.length === 1 ? 'puzzle' : 'puzzles'}
          </button>
        </Card>
      )}
    </>
  )
}

/* ------------------------------------------------------------------------------------------------
 * Solving
 * ---------------------------------------------------------------------------------------------- */

function Session({ puzzles, onMore }: { puzzles: Puzzle[]; onMore?: () => void }) {
  const [index, setIndex] = useState(0)
  const [results, setResults] = useState<Record<string, Result>>({})
  const current = puzzles[Math.min(index, puzzles.length - 1)]
  const finished = index >= puzzles.length

  const record = useCallback((puzzle: Puzzle, result: Result) => {
    const id = puzzle.id
    setResults((r) => (r[id] ? r : { ...r, [id]: result }))
    const all = readJson<Record<string, Result>>(RESULTS_KEY, {})
    if (!all[id]) {
      writeJson(RESULTS_KEY, { ...all, [id]: result })
      if (puzzle.pack) {
        const packs = readJson<PackProgress>(PACKS_KEY, {})
        const p = packs[puzzle.pack] ?? { solved: 0, missed: 0 }
        packs[puzzle.pack] = result === 'solved' ? { ...p, solved: p.solved + 1 } : { ...p, missed: p.missed + 1 }
        writeJson(PACKS_KEY, packs)
      }
    }
    // Lichess puzzles missed now (or reviewed) are scheduled to come back.
    const reviews = readJson<Record<string, Review>>(REVIEWS_KEY, {})
    const next = nextReview(reviews[id], puzzle, result, Date.now())
    if (next) reviews[id] = next
    else delete reviews[id]
    writeJson(REVIEWS_KEY, reviews)
  }, [])

  const solved = Object.values(results).filter((r) => r === 'solved').length
  const missedLichess = puzzles.filter((p) => p.source === 'lichess' && results[p.id] === 'failed').length
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,34rem)_minmax(0,1fr)]">
      {finished ? (
        <Card className="lg:col-span-2">
          <p className="text-lg font-semibold">Session done</p>
          <p className="mt-1 text-sm text-zinc-400">
            {solved} of {puzzles.length} solved at the first try.
            {missedLichess > 0 &&
              ` The ${missedLichess === 1 ? 'one' : missedLichess} you missed will come back tomorrow, then after 3 and 7 days until you solve ${missedLichess === 1 ? 'it' : 'them'} each time.`}
          </p>
          {onMore && (
            <button
              type="button"
              onClick={onMore}
              className="mt-4 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-brand-hover"
            >
              More puzzles
            </button>
          )}
        </Card>
      ) : (
        <Solver key={current.id} puzzle={current} onResult={(r) => record(current, r)} onNext={() => setIndex(index + 1)}>
          <Progress puzzles={puzzles} index={index} results={results} />
        </Solver>
      )}
    </div>
  )
}

function Progress({ puzzles, index, results }: { puzzles: Puzzle[]; index: number; results: Record<string, Result> }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" aria-label={`Puzzle ${index + 1} of ${puzzles.length}`}>
      {puzzles.map((p, i) => (
        <span
          key={p.id}
          className={`size-2.5 rounded-full ${i === index ? 'ring-2 ring-zinc-400 ring-offset-2 ring-offset-zinc-900' : ''}`}
          style={{
            background: results[p.id] === 'solved' ? RESULT_COLOUR.win : results[p.id] === 'failed' ? RESULT_COLOUR.loss : '#3f3f46',
          }}
        />
      ))}
      <span className="ml-2 text-xs text-zinc-500">
        {index + 1} of {puzzles.length}
      </span>
    </div>
  )
}

type Status = 'playing' | 'wrong' | 'solved' | 'shown'

/** Why the move played in the game was a mistake, in winning chances. */
function ownExplanation(p: Puzzle): string {
  const played = `In the game you played ${p.label}`
  if (p.before === undefined || p.after === undefined) return `${played}.`
  const fell = `${played}, and your winning chances fell from ${Math.round(p.before)}% to ${Math.round(p.after)}%.`
  return p.bestSan ? `${fell} ${p.bestSan} keeps them at about ${Math.round(p.before)}%.` : fell
}

function Solver({ puzzle, onResult, onNext, children }: {
  puzzle: Puzzle
  onResult: (r: Result) => void
  onNext: () => void
  children: React.ReactNode
}) {
  const chess = useRef(new Chess(puzzle.fen))
  // The side to move in the FEN is the solver.
  const solverColour = puzzle.fen.split(' ')[1] === 'w' ? 'white' : 'black'
  const [fen, setFen] = useState(puzzle.fen)
  const [lastMove, setLastMove] = useState<[string, string] | null>(
    puzzle.setup ? [puzzle.setup.slice(0, 2), puzzle.setup.slice(2, 4)] : null,
  )
  const [step, setStep] = useState(0)
  const [status, setStatus] = useState<Status>('playing')
  const [hint, setHint] = useState(0)
  /** The last wrong try, kept red on the board until the next good move. */
  const [wrong, setWrong] = useState<[string, string] | null>(null)
  const failed = useRef(false)
  const clock = useClock(puzzle.seconds, status === 'playing' || status === 'wrong')
  const timers = useRef<number[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms))

  const fail = () => {
    if (!failed.current) {
      failed.current = true
      onResult('failed')
    }
  }

  // Running out of time counts as a miss; the puzzle can still be finished.
  useEffect(() => {
    if (clock.out) fail()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clock.out])

  const play = (uci: string) => {
    chess.current.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    setFen(chess.current.fen())
    setLastMove([uci.slice(0, 2), uci.slice(2, 4)])
  }

  const onMove = (from: Square, to: Square) => {
    if (status !== 'playing' && status !== 'wrong') return
    const expected = puzzle.line[step]
    const piece = chess.current.get(from)
    const promoting = piece?.type === 'p' && (to[1] === '8' || to[1] === '1')
    const promo = promoting ? (expected.startsWith(from + to) && expected[4] ? expected[4] : 'q') : ''
    const uci = from + to + promo
    if (!isSolution(chess.current.fen(), expected, uci)) {
      setStatus('wrong')
      setWrong([from, to])
      fail()
      // Show the move briefly, then take it back.
      const before = chess.current.fen()
      const trial = new Chess(before)
      try {
        trial.move({ from, to, promotion: promo || undefined })
        setFen(trial.fen())
      } catch {
        // Not legal: the board won't have allowed it.
      }
      later(() => setFen(before), 450)
      return
    }
    play(uci)
    setHint(0)
    setWrong(null)
    if (chess.current.isCheckmate() || step + 1 >= puzzle.line.length) {
      setStatus('solved')
      if (!failed.current) onResult('solved')
      return
    }
    setStatus('playing')
    const reply = puzzle.line[step + 1]
    later(() => {
      play(reply)
      setStep(step + 2)
    }, 350)
    setStep(step + 1)
  }

  const showSolution = () => {
    fail()
    setStatus('shown')
    setHint(0)
    setWrong(null)
    // Waiting for the opponent's reply: `step` is odd until it lands, so start from the next even step.
    const rest = puzzle.line.slice(step % 2 ? step + 1 : step)
    // Slow enough to follow each move: the first after a moment, then one every 1.2 s.
    rest.forEach((uci, i) => later(() => play(uci), 700 + 1200 * i))
  }

  const expected = puzzle.line[step]
  const solving = status === 'playing' || status === 'wrong'
  // Hint 1 colours the piece to move; hint 2 adds its destination and an arrow, all in blue.
  const shapes =
    solving && hint >= 2 && expected
      ? [{ orig: expected.slice(0, 2) as never, dest: expected.slice(2, 4) as never, brush: 'blue' }]
      : []
  const squares: Record<string, 'hint' | 'wrong'> = {}
  if (solving && wrong) {
    squares[wrong[0]] = 'wrong'
    squares[wrong[1]] = 'wrong'
  }
  if (solving && hint >= 1 && expected) squares[expected.slice(0, 2)] = 'hint'
  if (solving && hint >= 2 && expected) squares[expected.slice(2, 4)] = 'hint'

  const side = solverColour === 'white' ? 'White' : 'Black'
  return (
    <>
      <div className="mx-auto w-full max-w-[34rem]">
        <Board
          fen={fen}
          orientation={solverColour}
          movable={status === 'playing' || status === 'wrong' ? solverColour : null}
          lastMove={lastMove}
          shapes={shapes}
          squares={squares}
          onMove={onMove}
        />
      </div>
      <Card className="self-start">
        {children}
        <p className="mt-4 text-xs font-medium uppercase tracking-wide text-zinc-500">{puzzle.reason}</p>
        {puzzle.seconds && <ClockBar seconds={puzzle.seconds} elapsed={clock.elapsed} status={status} />}
        <p className="mt-2 text-lg font-semibold">
          {status === 'solved'
            ? clock.out
              ? 'Solved, but out of time'
              : 'Solved'
            : status === 'shown'
              ? 'Solution shown'
              : clock.out
                ? 'Out of time. Finish it anyway'
                : status === 'wrong'
                  ? 'Not that one. Try again'
                : puzzle.source === 'own'
                  ? `Find the better move for ${side}`
                  : `Find the best move for ${side}`}
        </p>
        <p className="mt-1 text-sm text-zinc-400">
          {puzzle.source === 'own' && puzzle.label
            ? status === 'solved' || status === 'shown'
              ? ownExplanation(puzzle)
              : 'This is a position from your game where you went wrong.'
            : status === 'playing' && step > 0
              ? 'Good. Keep going.'
              : puzzle.rating
                ? `Puzzle rated ${puzzle.rating}.`
                : ''}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {status === 'solved' || status === 'shown' ? (
            <button
              type="button"
              onClick={onNext}
              className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-brand-hover"
            >
              Next puzzle
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setHint(Math.min(2, hint + 1))
                  fail()
                }}
                className="rounded-lg bg-zinc-800 px-3.5 py-2 text-sm font-medium text-zinc-100 hover:bg-zinc-700"
              >
                {hint === 0 ? 'Hint' : hint === 1 ? 'Show the move' : 'Hint shown'}
              </button>
              <button
                type="button"
                onClick={showSolution}
                className="rounded-lg px-3.5 py-2 text-sm font-medium text-zinc-400 hover:text-zinc-100"
              >
                Show solution
              </button>
            </>
          )}
        </div>
        <p className="mt-4 text-xs text-zinc-500">
          {puzzle.source === 'lichess' ? (
            <>
              From the{' '}
              <a href={puzzle.url} target="_blank" rel="noopener noreferrer" className="underline hover:text-zinc-300">
                Lichess puzzle database
              </a>
              . A hint or a wrong move counts as not solved at the first try.
            </>
          ) : (
            <>
              <a href={puzzle.url} target="_blank" rel="noopener noreferrer" className="underline hover:text-zinc-300">
                Open the game at this move
              </a>
              . The answer is the engine's best move.
            </>
          )}
        </p>
      </Card>
    </>
  )
}

/* ------------------------------------------------------------------------------------------------
 * Clock, for time-trouble puzzles
 * ---------------------------------------------------------------------------------------------- */

/** Seconds since the puzzle appeared, ticking while `running`; `out` once past the limit. */
function useClock(seconds: number | undefined, running: boolean): { elapsed: number; out: boolean } {
  const [elapsed, setElapsed] = useState(0)
  // The Solver remounts for every puzzle, so the clock starts when the puzzle appears.
  const started = useRef<number | null>(null)
  useEffect(() => {
    started.current = performance.now()
  }, [])
  useEffect(() => {
    if (!seconds || !running) return
    const id = window.setInterval(() => setElapsed((performance.now() - (started.current ?? performance.now())) / 1000), 100)
    return () => clearInterval(id)
  }, [seconds, running])
  return { elapsed, out: !!seconds && elapsed >= seconds }
}

/** A draining bar with the seconds left, red for the last third; the time taken once it's over. */
function ClockBar({ seconds, elapsed, status }: { seconds: number; elapsed: number; status: Status }) {
  const left = Math.max(0, seconds - elapsed)
  const done = status === 'solved' || status === 'shown'
  const colour = left <= seconds / 3 ? RESULT_COLOUR.loss : '#00d58c'
  return (
    <div className="mt-3" role="timer" aria-label={`${Math.ceil(left)} seconds left`}>
      <div className="flex items-baseline justify-between text-xs tabular-nums">
        <span className="text-zinc-400">
          {done && status === 'solved'
            ? `Solved in ${elapsed.toFixed(1)} s`
            : left === 0
              ? 'Out of time'
              : `${seconds} s on the clock, like a real time scramble`}
        </span>
        <span className="font-semibold" style={{ color: left === 0 ? RESULT_COLOUR.loss : '#e4e4e7' }}>
          {Math.ceil(left)} s
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-800">
        <div
          className="h-full rounded-full transition-[width] duration-100 ease-linear"
          style={{ width: `${(left / seconds) * 100}%`, background: colour }}
        />
      </div>
    </div>
  )
}
