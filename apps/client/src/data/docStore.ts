import { IndexeddbPersistence } from 'y-indexeddb'
import * as Y from 'yjs'

/*
 * Opens Y.Docs by name and keeps each one saved in IndexedDB.
 * Every edit is written to IndexedDB as it happens (y-indexeddb stores each update),
 * so nothing waits on a timer or the network.
 *
 * Docs are reference-counted: the first `acquire` opens it, the last `release`
 * closes it a little later (so quickly switching back doesn't reload).
 */

export const docName = {
  library: 'spanreed:library',
  project: (id: string) => `spanreed:project:${id}`,
  content: (id: string) => `spanreed:doc:${id}`,
}

export interface OpenDoc {
  doc: Y.Doc
  /** Resolves once the saved state has been loaded from IndexedDB. */
  ready: Promise<void>
  isReady: () => boolean
}

interface Entry extends OpenDoc {
  refs: number
  persistence: IndexeddbPersistence
  closeTimer: ReturnType<typeof setTimeout> | null
}

const CLOSE_DELAY_MS = 30_000
const open = new Map<string, Entry>()

export function acquireDoc(name: string): OpenDoc {
  let entry = open.get(name)
  if (!entry) {
    const doc = new Y.Doc()
    const persistence = new IndexeddbPersistence(name, doc)
    let loaded = false
    const ready = persistence.whenSynced.then(() => {
      loaded = true
    })
    entry = { doc, ready, isReady: () => loaded, persistence, refs: 0, closeTimer: null }
    open.set(name, entry)
  }
  if (entry.closeTimer) {
    clearTimeout(entry.closeTimer)
    entry.closeTimer = null
  }
  entry.refs++
  return entry
}

export function releaseDoc(name: string): void {
  const entry = open.get(name)
  if (!entry) return
  entry.refs--
  if (entry.refs > 0) return
  entry.closeTimer = setTimeout(() => {
    if (entry.refs > 0) return
    open.delete(name)
    void entry.persistence.destroy().then(() => entry.doc.destroy())
  }, CLOSE_DELAY_MS)
}

/** Permanently removes a doc's saved data (used when emptying the trash). */
export async function deleteDocData(name: string): Promise<void> {
  const entry = open.get(name)
  if (entry) {
    open.delete(name)
    if (entry.closeTimer) clearTimeout(entry.closeTimer)
    await entry.persistence.clearData()
    entry.doc.destroy()
    return
  }
  const doc = new Y.Doc()
  const p = new IndexeddbPersistence(name, doc)
  await p.whenSynced
  await p.clearData()
  doc.destroy()
}

/** Asks the browser not to evict our storage under pressure (important on iOS). */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}
