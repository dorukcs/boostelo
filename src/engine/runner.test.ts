import { describe, expect, it } from 'vitest'
import { enginesForSpeed } from './runner'

describe('enginesForSpeed', () => {
  it('leaves two cores free by default and uses every spare core on Fast', () => {
    expect(enginesForSpeed('balanced', { cores: 10, handheld: false })).toBe(8)
    expect(enginesForSpeed('fast', { cores: 10, handheld: false })).toBe(9)
    expect(enginesForSpeed('balanced', { cores: 4, handheld: false })).toBe(2)
    expect(enginesForSpeed('balanced', { cores: 2, handheld: false })).toBe(1)
  })
  it('runs at most two engines on phones by default, four on Fast', () => {
    expect(enginesForSpeed('balanced', { cores: 8, handheld: true })).toBe(2)
    expect(enginesForSpeed('fast', { cores: 8, handheld: true })).toBe(4)
    expect(enginesForSpeed('balanced', { cores: 2, handheld: true })).toBe(1)
  })
  it('always runs one engine on Gentle', () => {
    expect(enginesForSpeed('gentle', { cores: 16, handheld: false })).toBe(1)
  })
})
