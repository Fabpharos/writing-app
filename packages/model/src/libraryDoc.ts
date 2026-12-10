import * as Y from 'yjs'
import { newId } from './projectDoc'

/*
 * The library: one Y.Doc per user listing their projects.
 *   projects: Y.Map projectId -> Y.Map { title, createdAt, openedAt, trashedAt }
 * The project's own doc holds its structure; the title here is what the project
 * switcher shows without opening every project.
 */

export interface ProjectEntry {
  id: string
  title: string
  createdAt: string
  openedAt: string
  trashedAt: string | null
}

const projectsMap = (doc: Y.Doc) => doc.getMap<Y.Map<unknown>>('projects')

function readEntry(id: string, m: Y.Map<unknown>): ProjectEntry {
  return {
    id,
    title: (m.get('title') as string) ?? '',
    createdAt: (m.get('createdAt') as string) ?? '',
    openedAt: (m.get('openedAt') as string) ?? '',
    trashedAt: (m.get('trashedAt') as string | null) ?? null,
  }
}

/** Live projects, most recently opened first. */
export function listProjects(doc: Y.Doc): ProjectEntry[] {
  const out: ProjectEntry[] = []
  projectsMap(doc).forEach((m, id) => {
    if (!m.get('trashedAt')) out.push(readEntry(id, m))
  })
  return out.sort((a, b) => b.openedAt.localeCompare(a.openedAt) || a.title.localeCompare(b.title))
}

export function addProject(doc: Y.Doc, title: string, now = new Date(), id = newId()): string {
  const m = new Y.Map<unknown>()
  const ts = now.toISOString()
  doc.transact(() => {
    m.set('title', title)
    m.set('createdAt', ts)
    m.set('openedAt', ts)
    m.set('trashedAt', null)
    projectsMap(doc).set(id, m)
  })
  return id
}

export function updateProjectEntry(
  doc: Y.Doc,
  id: string,
  patch: Partial<Pick<ProjectEntry, 'title' | 'openedAt' | 'trashedAt'>>,
): void {
  const m = projectsMap(doc).get(id)
  if (!m) return
  doc.transact(() => {
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined && m.get(key) !== value) m.set(key, value)
    }
  })
}
