import type { Behaviour, Level, ScoreGroup, Test } from './behaviour'
import { RATING_PER_SCORE } from './road'

/**
 * Personal rules: the Behaviour page's findings turned into something to do, kept only when the
 * evidence is clear or likely (the page's grading), and only where the pattern costs the player.
 * Each carries its evidence and a rating equivalent: how far below their own rating the player
 * performs in those games (score against expectation through the Elo slope near an even score).
 * They're associations in the player's games, not proven causes.
 */

export interface PersonalRule {
  id: 'session' | 'afterLosses' | 'afterLoss' | 'pace' | 'clock'
  /** What to do, e.g. "Stop after 5 games in a row". */
  title: string
  /** The evidence in one sentence. */
  evidence: string
  /** Rating points below the player's level in the games concerned (positive = costs them). */
  rating: number
  games: number
  level: Level
}

const strong = (t: Test | null): t is Test & { level: 'clear' | 'likely' } => t?.level === 'clear' || t?.level === 'likely'
const below = (g: ScoreGroup) => (g.vsExpected ? -g.vsExpected.value : 0)
const ratingOf = (scorePoints: number) => Math.round((scorePoints / 100) * RATING_PER_SCORE)
const pts = (x: number) => `${Math.round(x)} ${Math.round(x) === 1 ? 'point' : 'points'}`

/** Sessions: the first place in a session from which every later group does worse. */
function sessionRule(b: Behaviour): PersonalRule | null {
  // Groups: 1st, 2nd, 3rd, 4th–5th, 6th on. A rule "stop after N games" covers a group and all later ones.
  const stopAfter = [0, 1, 2, 3, 5]
  for (let i = 1; i < b.sessionNumber.length; i++) {
    const g = b.sessionNumber[i]
    const later = b.sessionNumber.slice(i)
    if (!strong(g.test) || g.test.effect >= 0) continue
    if (later.some((x) => x.vsExpected && x.vsExpected.value > 0)) continue
    const games = later.reduce((a, x) => a + x.games, 0)
    const n = stopAfter[i]
    return {
      id: 'session',
      title: `Stop after ${n} ${n === 1 ? 'game' : 'games'} in a row`,
      evidence: `From game ${n + 1} of a session on, you score ${pts(below(g))} below what the rating gaps predict (${g.games} games).`,
      rating: ratingOf(below(g)),
      games,
      level: g.test.level,
    }
  }
  return null
}

function afterRule(b: Behaviour): PersonalRule | null {
  const streak = b.afterResult.find((g) => g.label.startsWith('After 2+'))
  const loss = b.afterResult.find((g) => g.label === 'After a loss')
  for (const [g, id, title] of [
    [streak, 'afterLosses', 'Take a break after two losses in a row'],
    [loss, 'afterLoss', 'Take a break after a loss'],
  ] as const) {
    if (!g || !strong(g.test) || g.test.effect >= 0) continue
    return {
      id,
      title,
      evidence: `${g.label}, you score ${pts(below(g))} below what the rating gaps predict (${g.games} games).`,
      rating: ratingOf(below(g)),
      games: g.games,
      level: g.test.level,
    }
  }
  return null
}

function paceRule(b: Behaviour): PersonalRule | null {
  const p = b.paceAfterLoss
  if (!p || !strong(p.test) || p.ratio >= 0.9) return null
  const loss = b.afterResult.find((g) => g.label === 'After a loss')
  // Only a rule when the faster games also go worse.
  if (!loss?.vsExpected || loss.vsExpected.value >= 0) return null
  return {
    id: 'pace',
    title: 'Slow down after a loss',
    evidence: `After a loss you play ${Math.round((1 - p.ratio) * 100)}% faster than otherwise, and score ${pts(below(loss))} below expectation (${p.games} games).`,
    rating: ratingOf(below(loss)),
    games: p.games,
    level: p.test.level,
  }
}

function clockRule(b: Behaviour): PersonalRule | null {
  const t = b.time
  // lowTimeTest compares the opponents' share with the player's: negative means the player is short more often.
  if (!strong(t.lowTimeTest) || t.lowTimeTest.effect >= 0) return null
  const trouble = t.withTrouble
  if (!trouble.vsExpected || trouble.vsExpected.value >= 0) return null
  return {
    id: 'clock',
    title: 'Save time for the end of the game',
    evidence: `You get under 10% of your clock in ${Math.round(t.lowTime * 100)}% of games (your opponents ${Math.round(
      t.opponentLowTime * 100,
    )}%), and score ${pts(below(trouble))} below expectation in them (${trouble.games} games).`,
    rating: ratingOf(below(trouble)),
    games: trouble.games,
    level: t.lowTimeTest.level,
  }
}

/** The rules that apply, clearest and costliest first. */
export function personalRules(b: Behaviour): PersonalRule[] {
  const rules = [sessionRule(b), afterRule(b), paceRule(b), clockRule(b)].filter((r): r is PersonalRule => r !== null)
  return rules.sort((a, c) => (a.level === c.level ? c.rating - a.rating : a.level === 'clear' ? -1 : 1))
}
