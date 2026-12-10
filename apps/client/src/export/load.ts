import { listProjects, readDetails, readProject } from '@spanreed/model'
import type * as Y from 'yjs'
import { acquireDoc, docName, releaseDoc } from '../data/docStore'
import type { ExportProject } from './formats'

/** Reads a chapter's or note's text from local storage. */
export async function readDocText(id: string): Promise<string> {
  const name = docName.content(id)
  const open = acquireDoc(name)
  try {
    await open.ready
    return open.doc.getText('body').toString()
  } finally {
    releaseDoc(name)
  }
}

/** Gathers a whole project (structure + all text) from local storage. */
export async function loadProjectForExport(projectId: string): Promise<ExportProject> {
  const name = docName.project(projectId)
  const open = acquireDoc(name)
  try {
    await open.ready
    const p = readProject(open.doc)
    const load = async (d: (typeof p.chapters)[number]) => ({
      id: d.id,
      title: d.title,
      status: d.kind === 'chapter' ? d.status : undefined,
      synopsis: d.synopsis || undefined,
      markdown: await readDocText(d.id),
    })
    return {
      title: p.title || 'Untitled story',
      details: readDetails(open.doc),
      chapters: await Promise.all(p.chapters.map(load)),
      notes: await Promise.all(p.notes.map(load)),
    }
  } finally {
    releaseDoc(name)
  }
}

export async function loadAllProjects(library: Y.Doc): Promise<ExportProject[]> {
  const out: ExportProject[] = []
  for (const p of listProjects(library)) out.push(await loadProjectForExport(p.id))
  return out
}

/** Saves a file through the browser's download mechanism (also works in the desktop app). */
export function download(data: Blob | Uint8Array | string, filename: string, type: string): void {
  const blob = data instanceof Blob ? data : new Blob([data as BlobPart], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
