import type { GameAnalysis } from '../analytics/accuracy'

/**
 * Engine results kept in IndexedDB, so a game is only ever analysed once per browser, at whichever
 * depth it was analysed. Bump ANALYSIS_VERSION when the engine changes, to re-analyse old entries.
 */
export const ANALYSIS_VERSION = 'sf19-lite'
/** Entries from before depth was a setting were all searched at 100k nodes. */
const LEGACY = { version: 'sf19-lite-100k', nodes: 100_000 }

const DB = 'boostelo'
const STORE = 'analysis'

interface Stored {
  id: string
  version: string
  evals: GameAnalysis['evals']
  best: GameAnalysis['best']
  nodes?: number
}

let opening: Promise<IDBDatabase | null> | null = null

/** Null when IndexedDB isn't available (e.g. some private windows): analysis then lasts the visit. */
function open(): Promise<IDBDatabase | null> {
  opening ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' })
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return opening
}

/** Cached engine analyses for these game ids. */
export async function loadAnalyses(ids: string[]): Promise<Map<string, GameAnalysis>> {
  const found = new Map<string, GameAnalysis>()
  const db = await open()
  if (!db) return found
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, 'readonly')
    const store = tx.objectStore(STORE)
    for (const id of ids) {
      const req = store.get(id)
      req.onsuccess = () => {
        const s = req.result as Stored | undefined
        if (s?.version === ANALYSIS_VERSION) {
          found.set(id, { evals: s.evals, best: s.best, source: 'engine', nodes: s.nodes })
        } else if (s?.version === LEGACY.version) {
          found.set(id, { evals: s.evals, best: s.best, source: 'engine', nodes: LEGACY.nodes })
        }
      }
    }
    tx.oncomplete = () => resolve(found)
    tx.onerror = () => resolve(found)
  })
}

export async function saveAnalysis(id: string, analysis: GameAnalysis): Promise<void> {
  const db = await open()
  if (!db) return
  const record: Stored = {
    id,
    version: ANALYSIS_VERSION,
    evals: analysis.evals,
    best: analysis.best,
    nodes: analysis.nodes,
  }
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(record)
    tx.oncomplete = () => resolve()
    tx.onerror = () => resolve()
  })
}
