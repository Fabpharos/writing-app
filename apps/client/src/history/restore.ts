import { acquireDoc, docName, releaseDoc } from '../data/docStore'
import { addSnapshot } from '../data/history'

/**
 * Replaces a chapter's text with an earlier version. The current text is saved to
 * history first, so a restore can itself be undone from the history panel.
 * It's an ordinary edit, so it syncs to other devices like typing would.
 */
export async function restoreVersion(docId: string, text: string): Promise<void> {
  const name = docName.content(docId)
  const open = acquireDoc(name)
  try {
    await open.ready
    const body = open.doc.getText('body')
    const current = body.toString()
    if (current === text) return
    await addSnapshot(docId, current, 'before-restore')
    open.doc.transact(() => {
      body.delete(0, body.length)
      body.insert(0, text)
    })
  } finally {
    releaseDoc(name)
  }
}

export async function currentText(docId: string): Promise<string> {
  const name = docName.content(docId)
  const open = acquireDoc(name)
  try {
    await open.ready
    return open.doc.getText('body').toString()
  } finally {
    releaseDoc(name)
  }
}
