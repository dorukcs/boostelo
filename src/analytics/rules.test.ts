import { describe, expect, it } from 'vitest'
import type { Behaviour, Level, ScoreGroup } from './behaviour'
import { personalRules } from './rules'

const group = (label: string, vs: number, level: Level | null = null, games = 40): ScoreGroup => ({
  label,
  games,
  score: 0.5,
  expected: 0.5,
  vsExpected: { value: vs, low: vs - 5, high: vs + 5 },
  test: { p: level ? 0.01 : 0.5, effect: vs, small: 3, level, clear: level === 'clear' },
})

function behaviourWith(over: Partial<Behaviour>): Behaviour {
  return {
    games: 300,
    ratingGap: [],
    sessionNumber: ['1st game', '2nd game', '3rd game', '4th–5th game', '6th game on'].map((l) => group(l, 0)),
    afterResult: ['After a win', 'After a draw', 'After a loss', 'After 2+ losses in a row'].map((l) => group(l, 0)),
    paceAfterLoss: null,
    time: {
      games: 300,
      lowTime: 0.1,
      opponentLowTime: 0.1,
      lowTimeTest: null,
      withTrouble: group('With time trouble', 0),
      withoutTrouble: group('Without', 0),
      phaseShare: null,
      phaseGames: 0,
      openingTest: null,
      lostOnTime: 0,
    },
    clock: null,
    balance: null,
    ...over,
  }
}

describe('personalRules', () => {
  it('has nothing to say when nothing is clear', () => {
    expect(personalRules(behaviourWith({}))).toEqual([])
  })
  it('turns a clear late-session slump into a stopping rule', () => {
    const b = behaviourWith({})
    b.sessionNumber[4] = group('6th game on', -9, 'clear', 77)
    const [rule] = personalRules(b)
    expect(rule.title).toBe('Stop after 5 games in a row')
    expect(rule.rating).toBe(63)
  })
  it('ignores a slump that later games make up for', () => {
    const b = behaviourWith({})
    b.sessionNumber[3] = group('4th–5th game', -8, 'clear')
    b.sessionNumber[4] = group('6th game on', 6)
    expect(personalRules(b)).toEqual([])
  })
  it('prefers the streak rule to the single-loss one', () => {
    const b = behaviourWith({})
    b.afterResult[2] = group('After a loss', -4, 'likely')
    b.afterResult[3] = group('After 2+ losses in a row', -10, 'clear')
    expect(personalRules(b).map((r) => r.id)).toEqual(['afterLosses'])
  })
  it('only asks for time when time trouble costs points', () => {
    const b = behaviourWith({})
    b.time.lowTime = 0.18
    b.time.lowTimeTest = { p: 0.001, effect: -0.07, small: 0.03, level: 'clear', clear: true }
    expect(personalRules(b)).toEqual([])
    b.time.withTrouble = group('With time trouble', -12)
    expect(personalRules(b)[0].id).toBe('clock')
  })
})
