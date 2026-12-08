import type { CategoryId } from '../analytics/weaknesses'

/** Names, descriptions and general advice for the ten skills. */
export interface SkillCopy {
  name: string
  /** What the category counts. */
  about: string
  /** The moves it looks at, finishing "…on X% of your ___". */
  moves?: string
  /** General advice, not a measured number. */
  tip: string
}

export const SKILL: Record<CategoryId, SkillCopy> = {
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

/** The puzzles page with the training mix open: the skills most worth training, mixed. */
export function pickedHref(puzzlesHref: string): string {
  return `${puzzlesHref}${puzzlesHref.includes('?') ? '&' : '?'}train=mix`
}

/** Link to the Puzzles page with one skill's pack open. */

export function trainHref(puzzlesHref: string, id: CategoryId): string {
  return `${puzzlesHref}${puzzlesHref.includes('?') ? '&' : '?'}train=${id}`
}
