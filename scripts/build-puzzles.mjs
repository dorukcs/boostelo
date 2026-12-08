// Builds the puzzle files the site serves from the Lichess puzzle database (CC0).
//
//   1. Download https://database.lichess.org/lichess_db_puzzle.csv.zst into data/raw/ (about 300 MB).
//   2. node scripts/build-puzzles.mjs   (needs the `zstd` command)
//
// It keeps well-tested puzzles (rating deviation ≤ 80, popularity ≥ 90%, 300+ plays) and, for
// each training set and 200-point rating band, the most played ones. Output goes to
// public/puzzles/: a folder per set and per opening family (openings/<family>/), with one file per
// band named by its lowest rating (400.json covers everything under 600, 2800.json everything from
// 2800), so a session loads only the bands near the player's rating; and an index of the families.
// Each puzzle is [id, fen, moves, rating]: the FEN is before the opponent's move, the first move
// is the opponent's, and the solver plays every other move after it (Lichess's format).

import { spawn } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

const SOURCE = 'data/raw/lichess_db_puzzle.csv.zst'
const OUT = 'public/puzzles'

const MAX_DEVIATION = 80
const MIN_POPULARITY = 90
const MIN_PLAYS = 300
const BAND = 200
const MIN_RATING = 400
const MAX_RATING = 3000
/** Puzzles kept per set and band, and per opening family and band. */
const PER_BAND = 1200
const PER_OPENING_BAND = 150
/** Opening families need this many good puzzles to get a file. */
const MIN_OPENING_PUZZLES = 200

const TACTICS = [
  'fork', 'pin', 'skewer', 'discoveredAttack', 'deflection', 'attraction', 'capturingDefender',
  'intermezzo', 'xRayAttack', 'interference', 'clearance', 'doubleCheck', 'discoveredCheck',
]

/** The training sets, each a test on a puzzle's themes. Lichess's theme names are CC0. */
const SETS = {
  hanging: (t) => t.has('hangingPiece') || t.has('trappedPiece'),
  tactics: (t) => t.has('middlegame') && TACTICS.some((x) => t.has(x)),
  opening: (t) => t.has('opening'),
  endgame: (t) => t.has('endgame'),
  quick: (t) => t.has('oneMove') || (t.has('short') && t.has('middlegame')),
  calculation: (t) => t.has('long') || t.has('veryLong'),
  converting: (t) => t.has('crushing') && (t.has('long') || t.has('veryLong')),
  defending: (t) => t.has('defensiveMove') || t.has('equality'),
}

const band = (rating) => Math.min(Math.floor((MAX_RATING - MIN_RATING) / BAND) - 1, Math.max(0, Math.floor((rating - MIN_RATING) / BAND)))

/** Keeps the `limit` most played puzzles without holding every candidate. */
class Top {
  constructor(limit) {
    this.limit = limit
    this.items = []
  }
  add(plays, puzzle) {
    this.items.push({ plays, puzzle })
    if (this.items.length > this.limit * 4) this.trim()
  }
  trim() {
    this.items.sort((a, b) => b.plays - a.plays)
    this.items.length = Math.min(this.items.length, this.limit)
  }
  result() {
    this.trim()
    return this.items.map((x) => x.puzzle)
  }
}

const slug = (name) =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

const sets = Object.fromEntries(Object.keys(SETS).map((k) => [k, new Map()]))
const openings = new Map()
const openingCounts = new Map()

const topFor = (map, key, limit) => {
  let top = map.get(key)
  if (!top) map.set(key, (top = new Top(limit)))
  return top
}

const zstd = spawn('zstd', ['-dc', SOURCE], { stdio: ['ignore', 'pipe', 'inherit'] })
const lines = createInterface({ input: zstd.stdout })
let total = 0
let kept = 0
let header = true
for await (const line of lines) {
  if (header) {
    header = false
    continue
  }
  total++
  // No field contains a comma, so a plain split is safe.
  const [id, fen, moves, rating, deviation, popularity, plays, themes, , openingTags] = line.split(',')
  const r = Number(rating)
  if (Number(deviation) > MAX_DEVIATION || Number(popularity) < MIN_POPULARITY || Number(plays) < MIN_PLAYS) continue
  if (r < MIN_RATING - BAND || r > MAX_RATING + BAND) continue
  kept++
  const puzzle = [id, fen, moves, r]
  const t = new Set(themes.split(' '))
  const b = band(r)
  for (const [name, test] of Object.entries(SETS)) if (test(t)) topFor(sets[name], b, PER_BAND).add(Number(plays), puzzle)
  const family = openingTags?.split(' ')[0]
  if (family) {
    const name = family.replace(/_/g, ' ')
    openingCounts.set(name, (openingCounts.get(name) ?? 0) + 1)
    if (!openings.has(name)) openings.set(name, new Map())
    topFor(openings.get(name), b, PER_OPENING_BAND).add(Number(plays), puzzle)
  }
}

const BANDS = Math.floor((MAX_RATING - MIN_RATING) / BAND)

/** Writes one file per band (empty bands too, so the site never asks for a missing file); returns the total. */
function writeBands(dir, bands) {
  mkdirSync(dir, { recursive: true })
  let n = 0
  for (let b = 0; b < BANDS; b++) {
    const list = (bands.get(b)?.result() ?? []).sort((x, y) => x[3] - y[3])
    writeFileSync(`${dir}/${MIN_RATING + b * BAND}.json`, JSON.stringify(list))
    n += list.length
  }
  return n
}

rmSync(OUT, { recursive: true, force: true })
mkdirSync(`${OUT}/openings`, { recursive: true })
const summary = {}
for (const [name, bands] of Object.entries(sets)) summary[name] = writeBands(`${OUT}/${name}`, bands)
const index = []
for (const [name, counts] of openingCounts) {
  if (counts < MIN_OPENING_PUZZLES) continue
  const file = slug(name)
  index.push({ name, file, puzzles: writeBands(`${OUT}/openings/${file}`, openings.get(name)) })
}
index.sort((a, b) => a.name.localeCompare(b.name))
writeFileSync(`${OUT}/openings.json`, JSON.stringify(index))
console.log(`Read ${total.toLocaleString()} puzzles, ${kept.toLocaleString()} well tested.`)
console.log('Sets:', summary)
console.log(`Opening families: ${index.length}`)
