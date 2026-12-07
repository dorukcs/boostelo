import { describe, expect, it } from 'vitest'
import { enginesForSpeed } from './runner'

describe('enginesForSpeed', () => {
  it('leaves a core free by default and uses every core on Fast', () => {
    expect(enginesForSpeed('balanced', { cores: 10, handheld: false })).toBe(9)
    expect(enginesForSpeed('fast', { cores: 10, handheld: false })).toBe(10)
    expect(enginesForSpeed('balanced', { cores: 4, handheld: false })).toBe(3)
    expect(enginesForSpeed('balanced', { cores: 2, handheld: false })).toBe(1)
  })
  it('runs at most three engines on phones by default, five on Fast', () => {
    expect(enginesForSpeed('balanced', { cores: 8, handheld: true })).toBe(3)
    expect(enginesForSpeed('fast', { cores: 8, handheld: true })).toBe(5)
    expect(enginesForSpeed('balanced', { cores: 2, handheld: true })).toBe(1)
  })
  it('uses about half the cores on Gentle', () => {
    expect(enginesForSpeed('gentle', { cores: 10, handheld: false })).toBe(5)
    expect(enginesForSpeed('gentle', { cores: 2, handheld: false })).toBe(1)
    expect(enginesForSpeed('gentle', { cores: 8, handheld: true })).toBe(2)
  })
})
