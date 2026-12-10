import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import {
  addWordsToday,
  currentStreak,
  dailyTotals,
  dayKey,
  getDailyGoal,
  setDailyGoal,
} from './libraryDoc'

const day = (d: number) => new Date(2026, 11, d, 15)

describe('word log', () => {
  it('sums devices per day and never goes below zero', () => {
    const doc = new Y.Doc()
    addWordsToday(doc, 'pc', 300, day(10))
    addWordsToday(doc, 'phone', 200, day(10))
    addWordsToday(doc, 'pc', -1000, day(9))
    expect(dailyTotals(doc).get('2026-12-10')).toBe(500)
    expect(dailyTotals(doc).get('2026-12-09')).toBe(0)
  })

  it('keeps both devices’ words when they sync', () => {
    const pc = new Y.Doc()
    const phone = new Y.Doc()
    addWordsToday(pc, 'pc', 300, day(10))
    addWordsToday(phone, 'phone', 450, day(10))
    Y.applyUpdate(pc, Y.encodeStateAsUpdate(phone))
    expect(dailyTotals(pc).get('2026-12-10')).toBe(750)
  })

  it('stores the goal', () => {
    const doc = new Y.Doc()
    expect(getDailyGoal(doc)).toBe(0)
    setDailyGoal(doc, 1000)
    expect(getDailyGoal(doc)).toBe(1000)
  })
})

describe('streak', () => {
  const totals = (entries: [number, number][]) =>
    new Map(entries.map(([d, w]) => [dayKey(day(d)), w]))

  it('counts consecutive days meeting the goal', () => {
    expect(
      currentStreak(
        totals([
          [8, 1200],
          [9, 1000],
          [10, 1500],
        ]),
        1000,
        day(10),
      ),
    ).toBe(3)
  })

  it('is not broken by today being unfinished', () => {
    expect(
      currentStreak(
        totals([
          [8, 1200],
          [9, 1000],
          [10, 200],
        ]),
        1000,
        day(10),
      ),
    ).toBe(2)
  })

  it('breaks on a missed day', () => {
    expect(
      currentStreak(
        totals([
          [7, 1200],
          [9, 1000],
          [10, 1500],
        ]),
        1000,
        day(10),
      ),
    ).toBe(2)
  })

  it('counts any writing when there is no goal', () => {
    expect(
      currentStreak(
        totals([
          [9, 5],
          [10, 1],
        ]),
        0,
        day(10),
      ),
    ).toBe(2)
  })

  it('crosses month boundaries', () => {
    const t = new Map([
      [dayKey(new Date(2026, 10, 30)), 10],
      [dayKey(new Date(2026, 11, 1)), 10],
    ])
    expect(currentStreak(t, 0, new Date(2026, 11, 1, 9))).toBe(2)
  })
})
