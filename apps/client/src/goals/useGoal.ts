import { dailyTotals, dayKey, getDailyGoal } from '@spanreed/model'
import type * as Y from 'yjs'
import { docName } from '../data/docStore'
import { useDocValue, useYDoc } from '../data/hooks'

const readGoal = (doc: Y.Doc) => getDailyGoal(doc)
const readTotals = (doc: Y.Doc) => dailyTotals(doc)
const NO_TOTALS = new Map<string, number>()

/** The daily goal and words-per-day, live from the (synced) library doc. */
export function useGoal() {
  const library = useYDoc(docName.library)
  const doc = library?.ready ? library.doc : null
  const goal = useDocValue(doc, readGoal, 0)
  const totals = useDocValue(doc, readTotals, NO_TOTALS)
  return { doc, goal, totals, today: totals.get(dayKey(new Date())) ?? 0 }
}
