import { openDB, type DBSchema, type IDBPDatabase } from 'idb'

/*
 * Version history kept on this device: plain-text snapshots of each chapter/note.
 * Separate from the Yjs data, so history survives anything that happens to a doc,
 * and works without an account. (Signed-in projects also get server snapshots.)
 */

export type SnapshotReason = 'opened' | 'autosave' | 'closed' | 'before-restore'

export interface Snapshot {
  docId: string
  /** Milliseconds since the epoch. */
  at: number
  text: string
  reason: SnapshotReason
}

interface HistoryDB extends DBSchema {
  snapshots: {
    key: [string, number]
    value: Snapshot
    indexes: { byDoc: string }
  }
}

let dbPromise: Promise<IDBPDatabase<HistoryDB>> | null = null

function db() {
  dbPromise ??= openDB<HistoryDB>('spanreed-history', 1, {
    upgrade(d) {
      const store = d.createObjectStore('snapshots', { keyPath: ['docId', 'at'] })
      store.createIndex('byDoc', 'docId')
    },
  })
  return dbPromise
}

/** Newest first. */
export async function listSnapshots(docId: string): Promise<Snapshot[]> {
  const all = await (await db()).getAllFromIndex('snapshots', 'byDoc', docId)
  return all.sort((a, b) => b.at - a.at)
}

/** Saves a snapshot unless the text is identical to the newest one. */
export async function addSnapshot(
  docId: string,
  text: string,
  reason: SnapshotReason,
  at = Date.now(),
): Promise<boolean> {
  const existing = await listSnapshots(docId)
  if (existing[0]?.text === text) return false
  if (!text.trim() && !existing.length) return false // nothing worth keeping yet
  await (await db()).put('snapshots', { docId, at, text, reason })
  const drop = snapshotsToPrune([{ docId, at, text, reason }, ...existing], at)
  if (drop.length) {
    const tx = (await db()).transaction('snapshots', 'readwrite')
    await Promise.all(drop.map((s) => tx.store.delete([s.docId, s.at])))
    await tx.done
  }
  return true
}

export async function deleteSnapshots(docId: string): Promise<void> {
  const d = await db()
  const keys = await d.getAllKeysFromIndex('snapshots', 'byDoc', docId)
  const tx = d.transaction('snapshots', 'readwrite')
  await Promise.all(keys.map((k) => tx.store.delete(k)))
  await tx.done
}

const DAY = 24 * 60 * 60 * 1000
export const KEEP_RECENT = 40
export const KEEP_DAYS = 365

/**
 * Retention: keep the newest KEEP_RECENT snapshots, then one per day (the latest of
 * each day) for a year. Older than a year: one per month. Returns what to delete.
 */
export function snapshotsToPrune(snapshots: Snapshot[], now = Date.now()): Snapshot[] {
  const sorted = [...snapshots].sort((a, b) => b.at - a.at)
  const keep = new Set(sorted.slice(0, KEEP_RECENT))
  const buckets = new Set<string>()
  for (const s of sorted.slice(KEEP_RECENT)) {
    const d = new Date(s.at)
    const bucket =
      now - s.at < KEEP_DAYS * DAY
        ? `d${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
        : `m${d.getFullYear()}-${d.getMonth()}`
    if (!buckets.has(bucket)) {
      buckets.add(bucket)
      keep.add(s)
    }
  }
  return sorted.filter((s) => !keep.has(s))
}
