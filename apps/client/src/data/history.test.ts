import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import {
  addSnapshot,
  deleteSnapshots,
  KEEP_RECENT,
  listSnapshots,
  snapshotsToPrune,
  type Snapshot,
} from './history'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

describe('local history', () => {
  it('stores snapshots newest first and skips unchanged text', async () => {
    expect(await addSnapshot('d1', 'one', 'opened', 1000)).toBe(true)
    expect(await addSnapshot('d1', 'one', 'autosave', 2000)).toBe(false)
    expect(await addSnapshot('d1', 'two', 'autosave', 3000)).toBe(true)
    expect((await listSnapshots('d1')).map((s) => s.text)).toEqual(['two', 'one'])
  })

  it('does not save an empty first snapshot', async () => {
    expect(await addSnapshot('d2', '  ', 'opened')).toBe(false)
    expect(await listSnapshots('d2')).toEqual([])
  })

  it('keeps docs separate and deletes per doc', async () => {
    await addSnapshot('d3', 'a', 'opened', 1)
    await addSnapshot('d4', 'b', 'opened', 1)
    await deleteSnapshots('d3')
    expect(await listSnapshots('d3')).toEqual([])
    expect(await listSnapshots('d4')).toHaveLength(1)
  })
})

describe('retention', () => {
  const snap = (at: number): Snapshot => ({ docId: 'x', at, text: String(at), reason: 'autosave' })
  const now = Date.UTC(2026, 11, 10, 12)

  it('keeps everything up to the recent limit', () => {
    const list = Array.from({ length: KEEP_RECENT }, (_, i) => snap(now - i * HOUR))
    expect(snapshotsToPrune(list, now)).toEqual([])
  })

  it('thins older snapshots to one per day, keeping the latest of each day', () => {
    const recent = Array.from({ length: KEEP_RECENT }, (_, i) => snap(now - i * 60_000))
    const dayStart = Date.UTC(2026, 10, 1, 9) // 1 Nov
    const older = [
      snap(dayStart),
      snap(dayStart + HOUR),
      snap(dayStart + 2 * HOUR),
      snap(dayStart - DAY),
    ]
    const pruned = snapshotsToPrune([...recent, ...older], now)
    expect(pruned.map((s) => s.at).sort()).toEqual([dayStart, dayStart + HOUR].sort())
  })

  it('keeps one per month after a year', () => {
    const recent = Array.from({ length: KEEP_RECENT }, (_, i) => snap(now - i * 60_000))
    const old = [
      snap(Date.UTC(2024, 2, 3)),
      snap(Date.UTC(2024, 2, 20)),
      snap(Date.UTC(2024, 4, 1)),
    ]
    const pruned = snapshotsToPrune([...recent, ...old], now)
    expect(pruned.map((s) => s.at)).toEqual([Date.UTC(2024, 2, 3)])
  })
})
