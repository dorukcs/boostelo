/* Verdicts, shared by Openings, Behaviour and Skills so they look the same everywhere. */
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
