import * as Y from 'yjs'
import {
  RATINGS,
  type ChapterStatus,
  type DocKind,
  type Rating,
  type StoryDetails,
} from './project'

/*
 * Yjs schema for a project's structure. One Y.Doc per project holds:
 *   meta:   Y.Map  { title }
 *   docs:   Y.Map  docId -> Y.Map { kind, title, status, synopsis, words, createdAt, trashedAt }
 *   order:chapter, order:note:  Y.Array<docId>  (reading order / list order)
 *
 * Chapter/note text lives in separate Y.Docs (one Y.Text "body" each), so opening a
 * project doesn't load every chapter.
 *
 * Every function here is a pure operation on a Y.Doc, so the same code runs in the
 * client, in tests, and (if ever needed) on the server.
 */

export interface DocEntry {
  id: string
  kind: DocKind
  title: string
  status: ChapterStatus
  synopsis: string
  words: number
  createdAt: string
  trashedAt: string | null
}

export interface ProjectSnapshot {
  title: string
  chapters: DocEntry[]
  notes: DocEntry[]
  trash: DocEntry[]
  totalWords: number
}

// Web Crypto exists in browsers, Workers and Node 19+, but this package's TS lib has no DOM types.
const webCrypto = (globalThis as unknown as { crypto: { randomUUID(): string } }).crypto

export const newId = (): string => webCrypto.randomUUID().replace(/-/g, '').slice(0, 16)

const metaMap = (doc: Y.Doc) => doc.getMap<unknown>('meta')
const docsMap = (doc: Y.Doc) => doc.getMap<Y.Map<unknown>>('docs')
/**
 * Order lists are top-level types ("order:chapter", "order:note"). Top-level types
 * are identified by name, so every device shares the same list. (Lists nested in a
 * map would be created separately on each device, and one device's empty list could
 * replace another's whole order when they sync.) Getting a top-level type also
 * doesn't write anything to the doc, so reading a project never changes it.
 */
const orderArray = (doc: Y.Doc, kind: DocKind) => doc.getArray<string>(`order:${kind}`)

function readEntry(id: string, m: Y.Map<unknown>): DocEntry {
  return {
    id,
    kind: (m.get('kind') as DocKind) ?? 'chapter',
    title: (m.get('title') as string) ?? '',
    status: (m.get('status') as ChapterStatus) ?? 'draft',
    synopsis: (m.get('synopsis') as string) ?? '',
    words: (m.get('words') as number) ?? 0,
    createdAt: (m.get('createdAt') as string) ?? '',
    trashedAt: (m.get('trashedAt') as string | null) ?? null,
  }
}

/**
 * The visible order for a kind. Robust to anything concurrent edits can produce:
 * duplicate ids (two devices moved the same item), ids of deleted or trashed docs,
 * and docs missing from the array (created on another device). Missing docs are
 * appended in creation order, so nothing is ever hidden.
 */
export function resolvedOrder(doc: Y.Doc, kind: DocKind): string[] {
  const docs = docsMap(doc)
  const seen = new Set<string>()
  const result: string[] = []
  for (const id of orderArray(doc, kind).toArray()) {
    const m = docs.get(id)
    if (seen.has(id) || !m) continue
    if (m.get('kind') !== kind || m.get('trashedAt')) continue
    seen.add(id)
    result.push(id)
  }
  const missing: DocEntry[] = []
  docs.forEach((m, id) => {
    if (!seen.has(id) && m.get('kind') === kind && !m.get('trashedAt')) {
      missing.push(readEntry(id, m))
    }
  })
  missing.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
  return result.concat(missing.map((e) => e.id))
}

export function readProject(doc: Y.Doc): ProjectSnapshot {
  const docs = docsMap(doc)
  const entry = (id: string) => readEntry(id, docs.get(id)!)
  const chapters = resolvedOrder(doc, 'chapter').map(entry)
  const notes = resolvedOrder(doc, 'note').map(entry)
  const trash: DocEntry[] = []
  docs.forEach((m, id) => {
    if (m.get('trashedAt')) trash.push(readEntry(id, m))
  })
  trash.sort((a, b) => (b.trashedAt ?? '').localeCompare(a.trashedAt ?? ''))
  return {
    title: (metaMap(doc).get('title') as string) ?? '',
    chapters,
    notes,
    trash,
    totalWords: chapters.reduce((sum, c) => sum + c.words, 0),
  }
}

export function getEntry(doc: Y.Doc, id: string): DocEntry | undefined {
  const m = docsMap(doc).get(id)
  return m ? readEntry(id, m) : undefined
}

export function setProjectTitle(doc: Y.Doc, title: string): void {
  metaMap(doc).set('title', title)
}

export interface CreateDocOptions {
  kind: DocKind
  title?: string
  status?: ChapterStatus
  /** Insert after this doc; defaults to the end. */
  after?: string
  id?: string
  now?: Date
}

export function createDoc(doc: Y.Doc, opts: CreateDocOptions): string {
  const id = opts.id ?? newId()
  doc.transact(() => {
    const m = new Y.Map<unknown>()
    m.set('kind', opts.kind)
    m.set('title', opts.title ?? '')
    m.set('status', opts.status ?? 'draft')
    m.set('synopsis', '')
    m.set('words', 0)
    m.set('createdAt', (opts.now ?? new Date()).toISOString())
    m.set('trashedAt', null)
    docsMap(doc).set(id, m)

    const arr = orderArray(doc, opts.kind)
    const current = arr.toArray()
    const afterIdx = opts.after ? current.indexOf(opts.after) : -1
    if (afterIdx >= 0) arr.insert(afterIdx + 1, [id])
    else arr.push([id])
  })
  return id
}

export type EntryPatch = Partial<Pick<DocEntry, 'title' | 'status' | 'synopsis' | 'words'>>

export function updateDoc(doc: Y.Doc, id: string, patch: EntryPatch): void {
  const m = docsMap(doc).get(id)
  if (!m) return
  doc.transact(() => {
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined && m.get(key) !== value) m.set(key, value)
    }
  })
}

/**
 * Moves a doc to `toIndex` within the visible order. Rewrites the order array from
 * the resolved order so stale or duplicate ids get cleaned up as a side effect.
 */
export function moveDoc(doc: Y.Doc, id: string, toIndex: number): void {
  const entry = getEntry(doc, id)
  if (!entry || entry.trashedAt) return
  const order = resolvedOrder(doc, entry.kind).filter((x) => x !== id)
  const clamped = Math.max(0, Math.min(toIndex, order.length))
  order.splice(clamped, 0, id)
  const arr = orderArray(doc, entry.kind)
  if (arraysEqual(arr.toArray(), order)) return
  doc.transact(() => {
    arr.delete(0, arr.length)
    arr.insert(0, order)
  })
}

/** Soft delete: hides the doc and keeps its text so it can be restored. */
export function trashDoc(doc: Y.Doc, id: string, now = new Date()): void {
  const m = docsMap(doc).get(id)
  if (!m || m.get('trashedAt')) return
  const kind = m.get('kind') as DocKind
  doc.transact(() => {
    m.set('trashedAt', now.toISOString())
    const arr = orderArray(doc, kind)
    // Remove every occurrence (concurrent moves can leave duplicates).
    for (let i = arr.length - 1; i >= 0; i--) if (arr.get(i) === id) arr.delete(i, 1)
  })
}

export function restoreDoc(doc: Y.Doc, id: string): void {
  const m = docsMap(doc).get(id)
  if (!m || !m.get('trashedAt')) return
  const kind = m.get('kind') as DocKind
  doc.transact(() => {
    m.set('trashedAt', null)
    orderArray(doc, kind).push([id])
  })
}

/** Starter content for a brand-new project. */
export function initProject(doc: Y.Doc, title: string, now = new Date()): { firstChapter: string } {
  let firstChapter = ''
  doc.transact(() => {
    setProjectTitle(doc, title)
    firstChapter = createDoc(doc, { kind: 'chapter', title: 'Chapter 1', now })
    createDoc(doc, { kind: 'note', title: 'Characters', now })
    createDoc(doc, { kind: 'note', title: 'Outline', now })
  })
  return { firstChapter }
}

function arraysEqual(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i])
}

/** How long trashed chapters and notes are kept before they're deleted for good. */
export const TRASH_DAYS = 30

/** Removes a doc from the project entirely (after "Delete forever" or the 30-day purge). */
export function purgeDoc(doc: Y.Doc, id: string): void {
  const m = docsMap(doc).get(id)
  if (!m) return
  const kind = m.get('kind') as DocKind
  doc.transact(() => {
    const arr = orderArray(doc, kind)
    for (let i = arr.length - 1; i >= 0; i--) if (arr.get(i) === id) arr.delete(i, 1)
    docsMap(doc).delete(id)
  })
}

/** Trashed docs older than TRASH_DAYS. */
export function expiredTrash(doc: Y.Doc, now = new Date()): string[] {
  const cutoff = now.getTime() - TRASH_DAYS * 24 * 60 * 60 * 1000
  return readProject(doc)
    .trash.filter((d) => d.trashedAt && Date.parse(d.trashedAt) < cutoff)
    .map((d) => d.id)
}

// ---------------------------------------------------------------- Story details

const detailsMap = (doc: Y.Doc) => doc.getMap<unknown>('details')

/** Each field is stored separately, so two devices editing different fields both win. */
export function readDetails(doc: Y.Doc): StoryDetails {
  const m = detailsMap(doc)
  const list = (k: keyof StoryDetails) => {
    const v = m.get(k)
    return Array.isArray(v) ? (v.filter((x) => typeof x === 'string') as string[]) : []
  }
  const str = (k: keyof StoryDetails) => {
    const v = m.get(k)
    return typeof v === 'string' ? v : ''
  }
  const rating = m.get('rating')
  return {
    author: str('author'),
    summary: str('summary'),
    fandoms: list('fandoms'),
    relationships: list('relationships'),
    characters: list('characters'),
    rating: RATINGS.includes(rating as Rating) ? (rating as Rating) : 'not-rated',
    warnings: list('warnings'),
    tags: list('tags'),
  }
}

export function updateDetails(doc: Y.Doc, patch: Partial<StoryDetails>): void {
  const m = detailsMap(doc)
  doc.transact(() => {
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue
      const current = m.get(key)
      if (JSON.stringify(current) !== JSON.stringify(value)) m.set(key, value)
    }
  })
}
