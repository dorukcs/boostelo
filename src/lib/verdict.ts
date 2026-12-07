/* Verdicts, shared by Openings, Behaviour and Skills so they look the same everywhere. */
import type { CategoryResult } from '../analytics/weaknesses'
import { RESULT_COLOUR } from './format'

export type Tone = 'good' | 'bad' | 'neutral'
/** clear: statistically clear; slight: points one way but not settled; null: no verdict. */
export type Strength = 'clear' | 'slight' | null

export const TONE_COLOUR: Record<Tone, string> = { good: RESULT_COLOUR.win, bad: RESULT_COLOUR.loss, neutral: '#a1a1aa' }

/** A mark's colour: full for a clear difference, faded for a slight one, grey for none. */
export function verdictColour(tone: Tone, strength: Strength): string {
  if (!strength || tone === 'neutral') return TONE_COLOUR.neutral
  return strength === 'clear' ? TONE_COLOUR[tone] : `${TONE_COLOUR[tone]}99`
}

/** Text colour for a value: the full tone whenever there's a verdict, grey otherwise. */
export const toneText = (tone: Tone, strength: Strength) => (strength && tone !== 'neutral' ? TONE_COLOUR[tone] : '#d4d4d8')

/* Skill verdicts: the words, tone and colour for a skill on Skills, Train first and Compare. */

const VERDICT: Record<CategoryResult['verdict'], string> = {
  weakness: 'Weakness',
  strength: 'Strength',
  neutral: 'No clear difference',
  'not-enough-data': 'Not enough data',
}

export function verdictLabel(c: CategoryResult): string {
  if (c.verdict === 'weakness' && !c.clear) return 'Slightly worse'
  if (c.lean) return c.lean === 'better' ? 'Slightly better' : 'Slightly worse'
  return VERDICT[c.verdict]
}

/** The verdict as a tone and strength, for the site's shared chip and mark colours. */
export function verdictTone(c: CategoryResult): { tone: Tone; strength: Strength } {
  if (c.verdict === 'weakness') return { tone: 'bad', strength: c.clear ? 'clear' : 'slight' }
  if (c.verdict === 'strength') return { tone: 'good', strength: 'clear' }
  if (c.lean) return { tone: c.lean === 'better' ? 'good' : 'bad', strength: 'slight' }
  return { tone: 'neutral', strength: null }
}

export function markColour(c: CategoryResult): string {
  const t = verdictTone(c)
  return verdictColour(t.tone, t.strength)
}

/** Your mistake rate minus your opponents', in percentage points of moves. */
export function rateDiff(c: CategoryResult): string {
  if (!c.rate || c.baseline === null || c.verdict === 'not-enough-data') return '–'
  const d = c.rate.value - c.baseline
  if (Math.abs(d) < 0.05) return 'Same rate'
  return `${Math.abs(d).toFixed(1)} pts ${d > 0 ? 'more' : 'fewer'}`
}
