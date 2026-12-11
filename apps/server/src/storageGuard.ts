/*
 * Keeps server version history inside R2's free 10 GB.
 *
 * A daily cron adds up the snapshot bucket and records the total in D1. Sync rooms
 * read that record (cached for an hour) and skip new snapshots while the bucket is
 * over STORAGE_LIMIT_BYTES. Writing and syncing carry on; devices keep their own
 * history; snapshots resume once old ones expire (the bucket's 180-day lifecycle
 * rule) or the limit is raised.
 */

/** Decimal GB, so it stays under Cloudflare's 10 GB with room to spare. */
export const STORAGE_LIMIT_BYTES = 9_000_000_000

const CACHE_MS = 60 * 60 * 1000

export interface StorageUsage {
  bytes: number
  objects: number
  measuredAt: number
}

type Listable = Pick<R2Bucket, 'list'>

/** Sums every object's size, a page (up to 1,000 objects) at a time. */
export async function measureBucket(bucket: Listable): Promise<{ bytes: number; objects: number }> {
  let bytes = 0
  let objects = 0
  let cursor: string | undefined
  do {
    const page = await bucket.list({ cursor, limit: 1000 })
    for (const obj of page.objects) {
      bytes += obj.size
      objects++
    }
    cursor = page.truncated ? page.cursor : undefined
  } while (cursor)
  return { bytes, objects }
}

/** The cron job: measure, record, and log loudly when over the limit. */
export async function checkStorage(
  env: { SNAPSHOTS: Listable; DB: D1Database },
  now = Date.now(),
): Promise<StorageUsage> {
  const { bytes, objects } = await measureBucket(env.SNAPSHOTS)
  await env.DB.prepare(
    `insert into "storage_usage" ("id", "bytes", "objects", "measuredAt") values (1, ?, ?, ?)
     on conflict ("id") do update set "bytes" = excluded."bytes", "objects" = excluded."objects",
       "measuredAt" = excluded."measuredAt"`,
  )
    .bind(bytes, objects, now)
    .run()
  const gb = (bytes / 1e9).toFixed(2)
  if (bytes >= STORAGE_LIMIT_BYTES) {
    console.error(`snapshot storage over limit: ${gb} GB in ${objects} objects; snapshots paused`)
  } else {
    console.log(`snapshot storage: ${gb} GB in ${objects} objects`)
  }
  return { bytes, objects, measuredAt: now }
}

let cached: { allowed: boolean; at: number } | null = null

/** Whether rooms may write new snapshots. Unknown (never measured) counts as allowed. */
export async function snapshotsAllowed(db: D1Database, now = Date.now()): Promise<boolean> {
  if (cached && now - cached.at < CACHE_MS) return cached.allowed
  let allowed = true
  try {
    const row = await db
      .prepare('select "bytes" from "storage_usage" where "id" = 1')
      .first<{ bytes: number }>()
    allowed = !row || row.bytes < STORAGE_LIMIT_BYTES
  } catch (err) {
    // Don't stop history over a failed read; the cron will report real trouble.
    console.error('storage check failed', err)
  }
  cached = { allowed, at: now }
  return allowed
}

/** For tests. */
export function resetStorageCache(): void {
  cached = null
}
