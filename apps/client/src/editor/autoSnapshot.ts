import type * as Y from 'yjs'
import { addSnapshot } from '../data/history'

export const SNAPSHOT_EVERY_MS = 10 * 60 * 1000

/**
 * Takes local history snapshots of a chapter while it's open:
 *  - "opened": the text as it was before your first edit this time,
 *  - "autosave": every 10 minutes while you keep writing,
 *  - "closed": when you leave the chapter or the app goes to the background.
 * Only your own typing triggers snapshots; edits arriving by sync don't.
 * Returns a function that stops watching (and takes the "closed" snapshot).
 */
export function watchForSnapshots(docId: string, ytext: Y.Text): () => void {
  const openedText = ytext.toString()
  let lastAt = 0
  let dirty = false

  const snap = (reason: 'opened' | 'autosave' | 'closed', text = ytext.toString()) => {
    void addSnapshot(docId, text, reason).catch(() => {
      // History is a safety net; failing to save one must never disturb writing.
    })
  }

  const onChange = (event: Y.YTextEvent) => {
    if (!event.transaction.local) return
    const now = Date.now()
    if (!lastAt) {
      snap('opened', openedText)
      lastAt = now
    } else if (now - lastAt >= SNAPSHOT_EVERY_MS) {
      snap('autosave')
      lastAt = now
      dirty = false
      return
    }
    dirty = true
  }

  const onHide = () => {
    if (document.visibilityState === 'hidden' && dirty) {
      snap('closed')
      dirty = false
    }
  }

  ytext.observe(onChange)
  document.addEventListener('visibilitychange', onHide)
  return () => {
    ytext.unobserve(onChange)
    document.removeEventListener('visibilitychange', onHide)
    if (dirty) snap('closed')
  }
}
