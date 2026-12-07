import type { Colour, Game, Platform } from '../types/game'
import { repertoire, UNKNOWN_OPENING } from './openings'
import type { CategoryId, CategoryResult, SkillProfile } from './weaknesses'

/**
 * Comparing two players. Every skill is measured against each player's own opponents in the
 * same games (rating-matched by matchmaking), so two players far apart in rating can still be
 * compared fairly: the comparison is of how each does against their own level.
 */

/** Skills on the radar: the move skills, then the two decisive-position skills. Repertoire is left out. */
export const RADAR_SKILLS: CategoryId[] = [
  'hanging',
  'missed',
  'opening',
  'middlegame',
  'endgame',
  'timeTrouble',
  'rushed',
  'converting',
  'defending',
]

/** The radar's reach either side of "level with own opponents": three times better or worse. */
const RANGE = Math.log(3)

/**
 * How a player stands against their own opponents in a skill, from −1 (three times worse or
 * more) through 0 (level) to 1 (three times better or more). Mistake rates compare as
 * opponents' rate over the player's; decisive positions as the player's points over the
 * opponents'. Null without enough data.
 */
export function standing(c: CategoryResult | undefined): number | null {
  if (!c || c.verdict === 'not-enough-data') return null
  let ratio: number | null = null
  if (c.rate && c.baseline) ratio = c.baseline / Math.max(c.rate.value, c.baseline / 100)
  else if (c.outcome && c.outcome.games && c.outcome.opponentGames) {
    const mine = c.outcome.points / c.outcome.games
    const theirs = c.outcome.opponentPoints / c.outcome.opponentGames
    if (theirs > 0) ratio = Math.max(mine, theirs / 100) / theirs
  }
  if (ratio === null) return null
  return Math.max(-1, Math.min(1, Math.log(ratio) / RANGE))
}

/** Games between the two players, from the first player's games (same platform only). */
export function headToHead(games: Game[], opponent: { platform: Platform; username: string }): Game[] {
  const name = opponent.username.toLowerCase()
  return games.filter((g) => g.platform === opponent.platform && g.opponentName.toLowerCase() === name)
}

export interface Insight {
  text: string
  /** Games to study, newest first, from the player who does better. */
  games?: Game[]
}

/** A gap in standing at least this big (on the −1…1 scale) is worth a sentence. */
const MIN_STANDING_GAP = 0.15
/** Shared openings need this many games each and this gap in score against expected. */
const MIN_SHARED_GAMES = 5
const MIN_SHARED_GAP = 0.1

const describeGap = (c: CategoryResult): string => {
  if (c.rate && c.baseline !== null) {
    const d = c.rate.value - c.baseline
    if (Math.abs(d) < 0.05) return 'as many mistakes as their opponents'
    return `${Math.abs(d).toFixed(1)} pts ${d > 0 ? 'more' : 'fewer'} mistakes than their opponents`
  }
  if (c.outcome) {
    const mine = Math.round((c.outcome.points / Math.max(1, c.outcome.games)) * 100)
    const theirs = Math.round((c.outcome.opponentPoints / Math.max(1, c.outcome.opponentGames)) * 100)
    return `${mine}% of the points against their opponents' ${theirs}%`
  }
  return ''
}

const signedPts = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(0)} pts`

/**
 * Plain-language findings: the biggest skill gap each way, then openings both play with the
 * same colour where one scores clearly better against expectation, with that player's games
 * in it to study. `skillName` turns a category id into its name.
 */
export function insights(
  names: [string, string],
  profiles: [SkillProfile, SkillProfile],
  games: [Game[], Game[]],
  skillName: (id: CategoryId) => string,
): Insight[] {
  const out: Insight[] = []
  const gaps = RADAR_SKILLS.map((id) => {
    const a = profiles[0].categories.find((c) => c.id === id)
    const b = profiles[1].categories.find((c) => c.id === id)
    const sa = standing(a)
    const sb = standing(b)
    return sa === null || sb === null || !a || !b ? null : { id, a, b, gap: sb - sa }
  }).filter((g) => g !== null)

  for (const side of [1, 0] as const) {
    const best = gaps
      .filter((g) => (side === 1 ? g.gap : -g.gap) >= MIN_STANDING_GAP)
      .sort((x, y) => (side === 1 ? y.gap - x.gap : x.gap - y.gap))[0]
    if (!best) continue
    const [better, worse] = side === 1 ? [best.b, best.a] : [best.a, best.b]
    const [bn, wn] = side === 1 ? [names[1], names[0]] : [names[0], names[1]]
    out.push({
      text: `${bn}'s biggest edge over ${wn} is ${skillName(best.id).toLowerCase()}: ${describeGap(better)}, where ${wn} has ${describeGap(worse)}.`,
    })
  }

  for (const colour of ['white', 'black'] as Colour[]) {
    const ra = repertoire(games[0], colour).families
    const rb = repertoire(games[1], colour).families
    const shared = ra
      .filter((f) => f.name !== UNKNOWN_OPENING && f.record.games >= MIN_SHARED_GAMES)
      .map((fa) => ({ fa, fb: rb.find((f) => f.name === fa.name && f.record.games >= MIN_SHARED_GAMES) }))
      .filter((p) => p.fb !== undefined)
      .map(({ fa, fb }) => {
        const da = fa.record.score - fa.record.expected
        const db = fb!.record.score - fb!.record.expected
        return { name: fa.name, fa, fb: fb!, da, db, gap: Math.abs(db - da) }
      })
      .filter((p) => p.gap >= MIN_SHARED_GAP)
      .sort((x, y) => y.gap - x.gap)
    for (const p of shared.slice(0, 1)) {
      const bBetter = p.db > p.da
      const better = bBetter ? names[1] : names[0]
      const study = (bBetter ? p.fb : p.fa).games.slice(0, 5)
      out.push({
        text: `Both play the ${p.name} as ${colour}: ${names[0]} scores ${signedPts(p.da)} against expected, ${names[1]} ${signedPts(p.db)}. ${better}'s recent games in it:`,
        games: study,
      })
    }
  }
  return out
}
