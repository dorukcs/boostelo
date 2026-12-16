/* The landing pages' words: one page per search a player makes when they want to use the site, not
 * just read. Kept apart from the components so the home page can link to them without loading those. */
import type { View } from '../lib/router'

export interface ToolPage {
  path: string
  /** The <title> and search snippet. */
  title: string
  description: string
  eyebrow: string
  h1: string
  intro: string
  /** The dashboard page the form opens, and the example's. */
  view?: View
  button: string
  /** Shown in "Related" on the other pages. */
  short: string
  what: { title: string; text: string }[]
  faq: { q: string; a: string }[]
}

const PRIVATE = 'No. There is no sign-up and no password. Your browser downloads your public games straight from Chess.com or Lichess and analyses them on your own device; nothing is sent to BoostElo.'
const TYPES = 'Rapid and blitz games from Chess.com or Lichess. Bullet and daily games are left out. The site starts with whichever of rapid and blitz you play most, and you can switch.'

/** Address and short name of each page: all the home page needs, so it doesn't bundle the rest. */
export const TOOL_LINKS = [
  { path: '/free-chess-weakness-analyser', short: 'Weakness analyser' },
  { path: '/chess-com-profile-analysis', short: 'Chess.com profile analysis' },
  { path: '/analyse-my-chess-games', short: 'Analyse my games' },
  { path: '/chess-playing-style-analyser', short: 'Playing style analyser' },
  { path: '/chess-rating-comparison', short: 'Rating comparison' },
  { path: '/chess-puzzles-from-my-games', short: 'Puzzles from my games' },
] as const

export const TOOLS: ToolPage[] = [
  {
    ...TOOL_LINKS[0],
    title: 'Free Chess Weakness Analyser for Chess.com & Lichess',
    description: 'Find the weaknesses costing you the most rating points. BoostElo analyses your Chess.com or Lichess games free and ranks what to train first.',
    eyebrow: 'Weakness analyser',
    h1: 'Find your chess weaknesses, free',
    intro: 'Enter your username and BoostElo checks every move of your recent games with Stockfish. It ranks your weaknesses by how many points they cost, against players rated 200 higher, so you know what to train first.',
    view: 'skills',
    button: 'Find my weaknesses →',
    what: [
      { title: 'Weaknesses in training order', text: 'Hanging pieces, missed chances, converting winning positions, the opening, middlegame and endgame: each one rated against players at your level and players 200 points higher.' },
      { title: 'Based on your own games', text: 'Every move is checked with Stockfish, and each verdict shows how many games and moves it rests on.' },
      { title: 'Practice for each weakness', text: 'Start training straight from the weakness, with puzzles picked for that skill at your rating.' },
    ],
    faq: [
      { q: 'How does it decide what my weaknesses are?', a: 'Each skill is compared with players at your rating, in the same kinds of positions. A skill where you lose clearly more than they do is a weakness; the gap to players 200 points higher sets the order to train them.' },
      { q: 'Do I need an account?', a: PRIVATE },
      { q: 'Which games does it use?', a: TYPES },
    ],
  },
  {
    ...TOOL_LINKS[1],
    title: 'Chess.com Profile Analysis: Free, From Your Games',
    description: 'Enter a Chess.com username for a free analysis of the profile: strengths, weaknesses, openings, when you blunder and what to practise next.',
    eyebrow: 'Chess.com profile analysis',
    h1: 'Analyse any Chess.com profile',
    intro: 'Type a Chess.com username to see what its games say: the skills that win and lose points, which openings work, when blunders happen and what to practise next. It works for Lichess profiles too.',
    button: 'Analyse this profile →',
    what: [
      { title: 'Strengths and weaknesses', text: 'Every skill compared with players at the same rating and players 200 points higher.' },
      { title: 'Openings', text: 'How each opening scores against what the ratings would predict, as White and as Black.' },
      { title: 'Habits', text: 'When blunders happen: short on time, after a loss, late in a session.' },
      { title: 'A path to the next rating', text: 'What would add the most points, and rules to play by.' },
    ],
    faq: [
      { q: 'Can I analyse someone else’s profile?', a: 'Yes. Chess.com games are public, so any username works: a friend, an upcoming opponent or a player you follow. You can also compare two players side by side.' },
      { q: 'Do I need to sign in to Chess.com?', a: PRIVATE },
      { q: 'Which games does it use?', a: TYPES },
    ],
  },
  {
    ...TOOL_LINKS[2],
    title: 'Analyse My Chess Games Free, No Sign-up',
    description: 'Free analysis of your recent Chess.com or Lichess games with Stockfish, in your browser. See every mistake, your patterns and what to practise.',
    eyebrow: 'Game analysis',
    h1: 'Analyse your chess games for free',
    intro: 'Analyse (or analyze) your recent games in one go. Stockfish, the strongest chess engine, runs in your browser and checks every move, then BoostElo turns hundreds of games into a few clear things to work on.',
    button: 'Analyse my games →',
    what: [
      { title: 'Every move checked', text: 'Accuracy, blunders, mistakes and inaccuracies for every game, and by opening, middlegame and endgame.' },
      { title: 'Patterns across games', text: 'Not just one game: which mistakes keep coming back across 50, 100 or all of your recent games.' },
      { title: 'What to practise', text: 'Your weakest skills, ranked, with puzzles built from your own positions.' },
    ],
    faq: [
      { q: 'How many games can I analyse?', a: 'You choose: 50, 100, 250, 500, 1,000 or all of your recent games. The newest 100 are analysed straight away and the rest with one click. Each game is analysed once and remembered in your browser, so coming back is quicker.' },
      { q: 'How long does it take?', a: 'It depends on your device and how many games you choose. Results fill in as games are analysed. Keep the tab open and in front: browsers slow it right down in the background.' },
      { q: 'Is it really free?', a: 'Yes, with no sign-up and no adverts. The analysis runs on your own device, so there is nothing to pay for.' },
    ],
  },
  {
    ...TOOL_LINKS[3],
    title: 'Chess Playing Style Analyser: Your Chess Fingerprint',
    description: 'What kind of chess player are you? See the skills you win and lose with, your openings and your habits, from your own Chess.com or Lichess games.',
    eyebrow: 'Playing style',
    h1: 'What kind of chess player are you?',
    intro: 'Your games show how you play: where you are stronger than players at your rating, where you are weaker, which openings suit you and when your play slips. BoostElo puts it on one shareable card, your chess fingerprint.',
    view: 'path',
    button: 'Show my style →',
    what: [
      { title: 'Your chess fingerprint', text: 'A card with a radar of your skills, your strongest one and where you have most to gain, to save or share.' },
      { title: 'Skill by skill', text: 'Missed chances, hanging pieces, converting and defending, the opening, middlegame and endgame, each measured against players at your rating.' },
      { title: 'Openings and habits', text: 'The openings that score best for you, and when blunders happen: short on time, after a loss, late in a session.' },
    ],
    faq: [
      { q: 'Is this a personality quiz?', a: 'No. Everything comes from the moves in your real games, analysed with Stockfish and compared with players at your rating.' },
      { q: 'Do I need an account?', a: PRIVATE },
      { q: 'Which games does it use?', a: TYPES },
    ],
  },
  {
    ...TOOL_LINKS[4],
    title: 'Chess Rating Comparison: You vs Stronger Players',
    description: 'Compare your chess with players 200 points higher, skill by skill, or put two Chess.com or Lichess players side by side. Free, from real games.',
    eyebrow: 'Rating comparison',
    h1: 'Compare your chess with stronger players',
    intro: 'A rating is one number. BoostElo breaks it down: how you compare with players 200 points higher in every skill, so you can see exactly where the points are. You can also compare yourself with a friend or rival.',
    view: 'skills',
    button: 'Compare my games →',
    what: [
      { title: 'You vs 200 points higher', text: 'Each skill compared with stronger players in the same kinds of positions, so the gap is fair.' },
      { title: 'Two players side by side', text: 'Any two Chess.com or Lichess players, even across sites, skill by skill. On the same site you also see their games against each other.' },
      { title: 'Rating guides', text: 'What separates every rating band from the next, from analysed games.' },
    ],
    faq: [
      { q: 'How do I compare two players?', a: 'Analyse one player, then use “Compare with another player” on their Overview. Either player can be on Chess.com or Lichess.' },
      { q: 'Can I compare Chess.com and Lichess ratings?', a: 'The numbers are on different scales, so BoostElo compares skills rather than ratings. Lichess ratings usually run a few hundred points higher than Chess.com for the same player.' },
      { q: 'Do I need an account?', a: PRIVATE },
    ],
  },
  {
    ...TOOL_LINKS[5],
    title: 'Personalised Chess Puzzles From Your Own Games, Free',
    description: 'Practise the positions you actually got wrong. BoostElo builds free chess puzzles from your Chess.com or Lichess games, plus packs for your weakest skills.',
    eyebrow: 'Personalised puzzles',
    h1: 'Chess puzzles made from your own games',
    intro: 'Generic puzzles train generic tactics. BoostElo starts from your own games: the positions where you missed the best move, and themed puzzles picked for the skills that cost you the most points.',
    view: 'puzzles',
    button: 'Make my puzzles →',
    what: [
      { title: 'Your real mistakes', text: 'Your costliest mistakes, kept only where the best move was clearly best, taken from your recent games.' },
      { title: 'Packs for your weakest skills', text: 'Themed puzzles near your rating for each skill, weaknesses first, plus a training mix of your top three.' },
      { title: 'Missed ones come back', text: 'A themed puzzle you get wrong returns after 1, 3 and 7 days, so the pattern sticks.' },
    ],
    faq: [
      { q: 'How are the puzzles chosen?', a: 'Stockfish checks every move of your games. Positions where you missed a clearly better move become puzzles. The themed packs come from the Lichess puzzle database, chosen for the skills your games show you most need to train.' },
      { q: 'Do I need an account?', a: 'No. Your progress is kept in your own browser, with no sign-up and nothing sent to BoostElo.' },
      { q: 'Which games does it use?', a: TYPES },
    ],
  },
]
