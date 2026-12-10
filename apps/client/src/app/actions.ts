import {
  addProject,
  expiredTrash,
  initProject,
  listProjects,
  newId,
  purgeDoc,
  updateProjectEntry,
} from '@spanreed/model'
import type * as Y from 'yjs'
import { acquireDoc, deleteDocData, docName, releaseDoc } from '../data/docStore'
import { deleteSnapshots } from '../data/history'

/** Creates a project in the library and fills its doc with starter content. */
export async function createProject(library: Y.Doc, title = 'Untitled story'): Promise<string> {
  const id = newId()
  const name = docName.project(id)
  const open = acquireDoc(name)
  try {
    await open.ready
    initProject(open.doc, title)
    addProject(library, title, new Date(), id)
  } finally {
    releaseDoc(name)
  }
  return id
}

let firstProject: Promise<string> | null = null

/** Makes sure there's at least one project, creating a first one on first launch. */
export function ensureFirstProject(library: Y.Doc): Promise<string> {
  const existing = listProjects(library)
  if (existing[0]) return Promise.resolve(existing[0].id)
  // Effects can fire twice (StrictMode, re-renders): only ever create one starter project.
  firstProject ??= createProject(library, 'My first story').finally(() => {
    firstProject = null
  })
  return firstProject
}

export function markOpened(library: Y.Doc, projectId: string): void {
  updateProjectEntry(library, projectId, { openedAt: new Date().toISOString() })
}

/** Permanently deletes a chapter/note: its entry, its text on this device, and its local history. */
export async function deleteForever(projectDoc: Y.Doc, id: string): Promise<void> {
  purgeDoc(projectDoc, id)
  await deleteDocData(docName.content(id))
  await deleteSnapshots(id)
}

/** Clears trash older than 30 days. Runs when a project opens. */
export async function purgeExpiredTrash(projectDoc: Y.Doc): Promise<void> {
  for (const id of expiredTrash(projectDoc)) await deleteForever(projectDoc, id)
}
