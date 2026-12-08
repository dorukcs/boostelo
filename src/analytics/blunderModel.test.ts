import { describe, expect, it } from 'vitest'
import { baseValue, margin, shap, type BlunderModel } from './blunderModel'
import fixture from './blunderModel.fixture.json'
import trained from '../../public/blunders/model.json'

/** One split on feature 0 at 5: left (x < 5) is worth 1 over 30 rows, right −1 over 70. */
const stump: BlunderModel = {
  features: ['a', 'b'],
  baseMargin: 0.5,
  trees: [{ f: [0, -1, -1], t: [5, 0, 0], l: [1, -1, -1], r: [2, -1, -1], m: [0, 0, 0], v: [0, 1, -1], c: [100, 30, 70] }],
}

describe('blunder model', () => {
  it('follows XGBoost: left when x < threshold, missing values their own way', () => {
    expect(margin(stump, [3, 0])).toBeCloseTo(1.5)
    expect(margin(stump, [5, 0])).toBeCloseTo(-0.5)
    expect(margin(stump, [NaN, 0])).toBeCloseTo(-0.5)
  })

  it('splits a stump exactly: the feature takes the gap from the average', () => {
    // Average output 0.3 × 1 + 0.7 × −1 = −0.4, so going left is worth 1.4 to feature a.
    expect(baseValue(stump)).toBeCloseTo(0.1)
    const phi = shap(stump, [3, 0])
    expect(phi[0]).toBeCloseTo(1.4)
    expect(phi[1]).toBeCloseTo(0)
  })

  it('matches XGBoost on the trained model, margins and SHAP values alike', () => {
    const model = trained as BlunderModel
    for (const row of fixture as { x: (number | null)[]; margin: number; shap: number[] }[]) {
      const x = row.x.map((v) => (v === null ? NaN : v))
      expect(margin(model, x)).toBeCloseTo(row.margin, 4)
      const phi = shap(model, x)
      phi.forEach((v, i) => expect(v).toBeCloseTo(row.shap[i], 3))
      // XGBoost's last column is the bias: the average margin.
      expect(baseValue(model)).toBeCloseTo(row.shap[row.shap.length - 1], 3)
    }
  })
})
