import { describe, expect, it } from 'vitest'
import blitz from '../../public/examples/blitz.json'
import rapid from '../../public/examples/rapid.json'
import { EXAMPLES, type ExampleData } from './examples'

const FILES: Record<string, ExampleData> = { rapid: rapid as unknown as ExampleData, blitz: blitz as unknown as ExampleData }

describe('example players', () => {
  it('has a saved file for every home card', () => {
    expect(EXAMPLES.map((e) => e.slug).sort()).toEqual(Object.keys(FILES).sort())
  })
  for (const e of EXAMPLES) {
    it(`${e.slug}: the home card matches the saved file, and every game is analysed`, () => {
      const data = FILES[e.slug]
      expect(data.mode).toBe(e.mode)
      expect(data.platform).toBe(e.platform)
      expect(data.profile.modes[data.mode].rating).toBe(e.rating)
      expect(data.games).toHaveLength(data.count)
      expect(data.games.every((g) => g.timeClass === data.mode)).toBe(true)
      expect(data.games.every((g) => data.analyses[g.id]?.evals.length === g.moves.length)).toBe(true)
    })
  }
})
