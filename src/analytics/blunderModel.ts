/**
 * The blunder-risk model in the browser: XGBoost trees trained in research/blunders/train.py and
 * exported to public/blunders/model.json as flat arrays. `margin` adds up the trees (log-odds),
 * and `shap` splits that margin into each feature's part with TreeSHAP (Lundberg et al., 2018,
 * Algorithm 2, the path-dependent version XGBoost's `pred_contribs` uses), so the numbers on the
 * page are the ones the research measured. Both are tested against XGBoost's own output.
 */

export interface Tree {
  /** Feature index, or -1 for a leaf. */
  f: number[]
  /** Threshold: go left when x < t. */
  t: number[]
  l: number[]
  r: number[]
  /** 1 when a missing value goes left. */
  m: number[]
  /** Leaf values. */
  v: number[]
  /** Training rows reaching the node (the hessian sum), for SHAP. */
  c: number[]
}

export interface BlunderModel {
  features: string[]
  baseMargin: number
  trees: Tree[]
}

/** XGBoost compares in single precision. */
const f32 = Math.fround

function leafOf(tree: Tree, x: number[]): number {
  let i = 0
  while (tree.f[i] >= 0) {
    const v = x[tree.f[i]]
    i = Number.isNaN(v) ? (tree.m[i] ? tree.l[i] : tree.r[i]) : f32(v) < tree.t[i] ? tree.l[i] : tree.r[i]
  }
  return i
}

/** The model's log-odds of a blunder for one row of features (NaN where missing). */
export function margin(model: BlunderModel, x: number[]): number {
  let m = model.baseMargin
  for (const tree of model.trees) m += tree.v[leafOf(tree, x)]
  return m
}

export const sigmoid = (m: number) => 1 / (1 + Math.exp(-m))

/** The chance of a blunder. */
export const probability = (model: BlunderModel, x: number[]) => sigmoid(margin(model, x))

/* ------------------------------------------------------------------------------------------------
 * TreeSHAP
 * ---------------------------------------------------------------------------------------------- */

// The paths live in one preallocated buffer, a segment per level of the recursion, as in the
// reference C implementation: copying small objects instead made it several times slower.
const BUF = 4096
const pd = new Int32Array(BUF) // feature index (-1 for the root's placeholder)
const pz = new Float64Array(BUF) // share of the cover going this way ("zero" fraction)
const po = new Float64Array(BUF) // 1 when x goes this way ("one" fraction)
const pw = new Float64Array(BUF) // permutation weight

function extend(base: number, ud: number, z: number, o: number, d: number) {
  pd[base + ud] = d
  pz[base + ud] = z
  po[base + ud] = o
  pw[base + ud] = ud === 0 ? 1 : 0
  for (let i = ud - 1; i >= 0; i--) {
    pw[base + i + 1] += (o * pw[base + i] * (i + 1)) / (ud + 1)
    pw[base + i] = (z * pw[base + i] * (ud - i)) / (ud + 1)
  }
}

function unwind(base: number, ud: number, k: number) {
  const o = po[base + k]
  const z = pz[base + k]
  let n = pw[base + ud]
  for (let j = ud - 1; j >= 0; j--) {
    if (o !== 0) {
      const t = pw[base + j]
      pw[base + j] = (n * (ud + 1)) / ((j + 1) * o)
      n = t - (pw[base + j] * z * (ud - j)) / (ud + 1)
    } else {
      pw[base + j] = (pw[base + j] * (ud + 1)) / (z * (ud - j))
    }
  }
  for (let j = k; j < ud; j++) {
    pd[base + j] = pd[base + j + 1]
    pz[base + j] = pz[base + j + 1]
    po[base + j] = po[base + j + 1]
  }
}

function unwoundSum(base: number, ud: number, k: number): number {
  const o = po[base + k]
  const z = pz[base + k]
  let n = pw[base + ud]
  let total = 0
  for (let j = ud - 1; j >= 0; j--) {
    if (o !== 0) {
      const t = (n * (ud + 1)) / ((j + 1) * o)
      total += t
      n = pw[base + j] - (t * z * (ud - j)) / (ud + 1)
    } else {
      total += pw[base + j] / z / ((ud - j) / (ud + 1))
    }
  }
  return total
}

function recurse(tree: Tree, x: number[], phi: Float64Array, node: number, ud: number, parent: number, z: number, o: number, d: number) {
  const base = parent + ud + 1
  for (let i = 0; i < ud; i++) {
    pd[base + i] = pd[parent + i]
    pz[base + i] = pz[parent + i]
    po[base + i] = po[parent + i]
    pw[base + i] = pw[parent + i]
  }
  extend(base, ud, z, o, d)
  const f = tree.f[node]
  if (f < 0) {
    const leaf = tree.v[node]
    for (let i = 1; i <= ud; i++) phi[pd[base + i]] += unwoundSum(base, ud, i) * (po[base + i] - pz[base + i]) * leaf
    return
  }
  const v = x[f]
  const goesLeft = Number.isNaN(v) ? tree.m[node] === 1 : f32(v) < tree.t[node]
  const hot = goesLeft ? tree.l[node] : tree.r[node]
  const cold = goesLeft ? tree.r[node] : tree.l[node]
  let iz = 1
  let io = 1
  // A feature split on again further down: undo its earlier step first.
  let k = 0
  while (k <= ud && pd[base + k] !== f) k++
  if (k <= ud) {
    iz = pz[base + k]
    io = po[base + k]
    unwind(base, ud, k)
    ud--
  }
  const cover = tree.c[node]
  recurse(tree, x, phi, hot, ud + 1, base, (iz * tree.c[hot]) / cover, io, f)
  recurse(tree, x, phi, cold, ud + 1, base, (iz * tree.c[cold]) / cover, 0, f)
}

/** The tree's average output over its training rows: the SHAP baseline it contributes. */
function expectation(tree: Tree, node = 0): number {
  if (tree.f[node] < 0) return tree.v[node]
  const l = tree.l[node]
  const r = tree.r[node]
  return (tree.c[l] * expectation(tree, l) + tree.c[r] * expectation(tree, r)) / tree.c[node]
}

const expectations = new WeakMap<BlunderModel, number>()

/** The model's average margin, the starting point SHAP values add to. */
export function baseValue(model: BlunderModel): number {
  let e = expectations.get(model)
  if (e === undefined) {
    e = model.baseMargin + model.trees.reduce((s, t) => s + expectation(t), 0)
    expectations.set(model, e)
  }
  return e
}

/**
 * Each feature's part of the row's margin (log-odds), in the model's feature order. They add up,
 * with `baseValue`, to `margin(model, x)`.
 */
export function shap(model: BlunderModel, x: number[]): Float64Array {
  const phi = new Float64Array(model.features.length)
  for (const tree of model.trees) recurse(tree, x, phi, 0, 0, 0, 1, 1, -1)
  return phi
}

let loading: Promise<BlunderModel> | null = null

/** The model, fetched once (about a few hundred KB, only when a page asks for it). */
export function loadBlunderModel(): Promise<BlunderModel> {
  loading ??= fetch('/blunders/model.json').then((r) => {
    if (!r.ok) throw new Error(`model: ${r.status}`)
    return r.json() as Promise<BlunderModel>
  })
  loading.catch(() => {
    loading = null
  })
  return loading
}
