import { useEffect } from 'react'
import type * as Y from 'yjs'
import { isTauri } from '../app/pwa'
import { acquireDoc, docName, releaseDoc } from '../data/docStore'
import { mirrorNow, useMirror } from './mirror'

const DEBOUNCE_MS = 2000

/**
 * Keeps the mirror folder current: on opening the project, a couple of seconds
 * after edits to the project or the open chapter, and when the app goes to the
 * background. Chapters changed by sync while closed are written on the next run.
 */
export function MirrorController({
  projectId,
  projectDoc,
  activeDocId,
}: {
  projectId: string
  projectDoc: Y.Doc | null
  activeDocId: string | null
}) {
  const folder = useMirror((s) => s.folders[projectId])

  useEffect(() => {
    if (!isTauri || !folder || !projectDoc) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const schedule = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => void mirrorNow(projectId), DEBOUNCE_MS)
    }
    const onHide = () => document.visibilityState === 'hidden' && void mirrorNow(projectId)

    projectDoc.on('update', schedule)
    const contentName = activeDocId ? docName.content(activeDocId) : null
    const content = contentName ? acquireDoc(contentName) : null
    content?.doc.on('update', schedule)
    document.addEventListener('visibilitychange', onHide)
    void mirrorNow(projectId)

    return () => {
      if (timer) clearTimeout(timer)
      projectDoc.off('update', schedule)
      content?.doc.off('update', schedule)
      if (contentName) releaseDoc(contentName)
      document.removeEventListener('visibilitychange', onHide)
      void mirrorNow(projectId) // catch the last edits when switching chapter/project
    }
  }, [projectId, projectDoc, activeDocId, folder])

  return null
}
