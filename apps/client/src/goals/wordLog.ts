import { addWordsToday } from '@spanreed/model'
import { acquireDoc, docName } from '../data/docStore'

/** A random id for this device/browser, so each device keeps its own daily count. */
export function deviceId(): string {
  let id = localStorage.getItem('spanreed:device')
  if (!id) {
    id = crypto.randomUUID().slice(0, 8)
    localStorage.setItem('spanreed:device', id)
  }
  return id
}

// The library doc stays open for the app's lifetime anyway (App holds it).
let library: ReturnType<typeof acquireDoc> | null = null

/** Adds words you just typed (or removed) to today's count, which syncs with the library. */
export function recordTypedWords(delta: number): void {
  if (!delta) return
  library ??= acquireDoc(docName.library)
  const open = library
  void open.ready.then(() => addWordsToday(open.doc, deviceId(), delta))
}
