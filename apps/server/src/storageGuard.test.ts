import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  STORAGE_LIMIT_BYTES,
  checkStorage,
  measureBucket,
  resetStorageCache,
  snapshotsAllowed,
} from './storageGuard'

/** A bucket whose objects come back `pageSize` at a time, like R2's list(). */
function fakeBucket(sizes: number[], pageSize = 2) {
  const calls: (string | undefined)[] = []
  return {
    calls,
    async list({ cursor }: { cursor?: string } = {}) {
      calls.push(cursor)
      const start = cursor ? Number(cursor) : 0
      const objects = sizes.slice(start, start + pageSize).map((size) => ({ size }))
      const next = start + pageSize
      return next < sizes.length
        ? { objects, truncated: true, cursor: String(next) }
        : { objects, truncated: false }
    },
  } as unknown as R2Bucket & { calls: (string | undefined)[] }
}

/** Just enough of D1 for one row in storage_usage. */
function fakeDb() {
  let row: { bytes: number } | null = null
  const db = {
    prepare(sql: string) {
      return {
        bind: (...args: number[]) => ({
          run: async () => {
            if (sql.startsWith('insert')) row = { bytes: args[0]! }
          },
        }),
        first: async () => row,
      }
    },
  }
  return db as unknown as D1Database
}

beforeEach(() => {
  resetStorageCache()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('storage guard', () => {
  it('adds up every page of the bucket', async () => {
    const bucket = fakeBucket([100, 200, 300, 400, 500])
    expect(await measureBucket(bucket)).toEqual({ bytes: 1500, objects: 5 })
    expect(bucket.calls).toEqual([undefined, '2', '4'])
  })

  it('allows snapshots before the first measurement and while under the limit', async () => {
    const db = fakeDb()
    expect(await snapshotsAllowed(db)).toBe(true)
    resetStorageCache()
    await checkStorage({ SNAPSHOTS: fakeBucket([1000]), DB: db })
    expect(await snapshotsAllowed(db)).toBe(true)
  })

  it('pauses snapshots once the bucket reaches the limit', async () => {
    const db = fakeDb()
    const usage = await checkStorage({
      SNAPSHOTS: fakeBucket([STORAGE_LIMIT_BYTES / 2, STORAGE_LIMIT_BYTES / 2]),
      DB: db,
    })
    expect(usage.bytes).toBe(STORAGE_LIMIT_BYTES)
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('over limit'))
    expect(await snapshotsAllowed(db)).toBe(false)
  })

  it('caches the answer for an hour', async () => {
    const db = fakeDb()
    expect(await snapshotsAllowed(db, 0)).toBe(true)
    await checkStorage({ SNAPSHOTS: fakeBucket([STORAGE_LIMIT_BYTES]), DB: db })
    expect(await snapshotsAllowed(db, 30 * 60 * 1000)).toBe(true) // still cached
    expect(await snapshotsAllowed(db, 61 * 60 * 1000)).toBe(false)
  })

  it('keeps history going if the check itself fails', async () => {
    const db = {
      prepare: () => ({
        first: async () => {
          throw new Error('D1 down')
        },
      }),
    } as unknown as D1Database
    expect(await snapshotsAllowed(db)).toBe(true)
  })
})
