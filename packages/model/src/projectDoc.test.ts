import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import {
  createDoc,
  expiredTrash,
  initProject,
  purgeDoc,
  readDetails,
  updateDetails,
  moveDoc,
  readProject,
  resolvedOrder,
  restoreDoc,
  trashDoc,
  updateDoc,
} from './projectDoc'

const t = (n: number) => new Date(Date.UTC(2026, 11, 10, 12, 0, n))

function titles(doc: Y.Doc) {
  return readProject(doc).chapters.map((c) => c.title)
}

/** Exchanges all missing updates between two docs, like two devices reconnecting. */
function sync(a: Y.Doc, b: Y.Doc) {
  const toB = Y.encodeStateAsUpdate(a, Y.encodeStateVector(b))
  const toA = Y.encodeStateAsUpdate(b, Y.encodeStateVector(a))
  Y.applyUpdate(b, toB)
  Y.applyUpdate(a, toA)
}

function cloneDoc(source: Y.Doc): Y.Doc {
  const copy = new Y.Doc()
  Y.applyUpdate(copy, Y.encodeStateAsUpdate(source))
  return copy
}

describe('project doc', () => {
  it('starts a new project with a chapter and two notes', () => {
    const doc = new Y.Doc()
    initProject(doc, 'The Lantern Road', t(0))
    const p = readProject(doc)
    expect(p.title).toBe('The Lantern Road')
    expect(p.chapters.map((c) => c.title)).toEqual(['Chapter 1'])
    expect(p.notes.map((n) => n.title)).toEqual(['Characters', 'Outline'])
  })

  it('creates chapters at the end or after a given chapter', () => {
    const doc = new Y.Doc()
    const a = createDoc(doc, { kind: 'chapter', title: 'A', now: t(1) })
    createDoc(doc, { kind: 'chapter', title: 'C', now: t(2) })
    createDoc(doc, { kind: 'chapter', title: 'B', after: a, now: t(3) })
    expect(titles(doc)).toEqual(['A', 'B', 'C'])
  })

  it('moves chapters', () => {
    const doc = new Y.Doc()
    const a = createDoc(doc, { kind: 'chapter', title: 'A', now: t(1) })
    createDoc(doc, { kind: 'chapter', title: 'B', now: t(2) })
    createDoc(doc, { kind: 'chapter', title: 'C', now: t(3) })
    moveDoc(doc, a, 2)
    expect(titles(doc)).toEqual(['B', 'C', 'A'])
    moveDoc(doc, a, 0)
    expect(titles(doc)).toEqual(['A', 'B', 'C'])
    moveDoc(doc, a, 99)
    expect(titles(doc)).toEqual(['B', 'C', 'A'])
  })

  it('trashes and restores without losing metadata', () => {
    const doc = new Y.Doc()
    const a = createDoc(doc, { kind: 'chapter', title: 'A', now: t(1) })
    createDoc(doc, { kind: 'chapter', title: 'B', now: t(2) })
    updateDoc(doc, a, { status: 'revising', words: 120 })
    trashDoc(doc, a, t(5))
    expect(titles(doc)).toEqual(['B'])
    expect(readProject(doc).trash.map((x) => x.title)).toEqual(['A'])
    restoreDoc(doc, a)
    expect(titles(doc)).toEqual(['B', 'A'])
    expect(readProject(doc).chapters[1]).toMatchObject({ status: 'revising', words: 120 })
  })

  it('totals words across live chapters only', () => {
    const doc = new Y.Doc()
    const a = createDoc(doc, { kind: 'chapter', now: t(1) })
    const b = createDoc(doc, { kind: 'chapter', now: t(2) })
    const n = createDoc(doc, { kind: 'note', now: t(3) })
    updateDoc(doc, a, { words: 100 })
    updateDoc(doc, b, { words: 50 })
    updateDoc(doc, n, { words: 999 })
    expect(readProject(doc).totalWords).toBe(150)
    trashDoc(doc, b)
    expect(readProject(doc).totalWords).toBe(100)
  })

  it('keeps chapters in a sensible order when the order list is damaged', () => {
    const doc = new Y.Doc()
    const a = createDoc(doc, { kind: 'chapter', title: 'A', now: t(1) })
    const b = createDoc(doc, { kind: 'chapter', title: 'B', now: t(2) })
    const order = doc.getArray<string>('order:chapter')
    order.delete(0, order.length)
    order.push([b, 'ghost-id', b])
    expect(resolvedOrder(doc, 'chapter')).toEqual([b, a])
  })
})

describe('story details', () => {
  it('starts empty and saves each field', () => {
    const doc = new Y.Doc()
    expect(readDetails(doc).rating).toBe('not-rated')
    updateDetails(doc, { fandoms: ['Original Work'], rating: 'teen', summary: 'A ferry.' })
    expect(readDetails(doc)).toMatchObject({
      fandoms: ['Original Work'],
      rating: 'teen',
      summary: 'A ferry.',
    })
  })

  it('keeps edits to different fields from two devices', () => {
    const pc = new Y.Doc()
    const phone = cloneDoc(pc)
    updateDetails(pc, { summary: 'From the PC' })
    updateDetails(phone, { tags: ['Slow Burn'] })
    sync(pc, phone)
    expect(readDetails(pc)).toMatchObject({ summary: 'From the PC', tags: ['Slow Burn'] })
  })

  it('ignores malformed stored values', () => {
    const doc = new Y.Doc()
    doc.getMap('details').set('rating', 'R18')
    doc.getMap('details').set('tags', ['ok', 3])
    expect(readDetails(doc)).toMatchObject({ rating: 'not-rated', tags: ['ok'] })
  })
})

describe('trash', () => {
  it('purges a doc completely', () => {
    const doc = new Y.Doc()
    const a = createDoc(doc, { kind: 'chapter', title: 'A', now: t(1) })
    trashDoc(doc, a, t(2))
    purgeDoc(doc, a)
    const p = readProject(doc)
    expect(p.chapters).toEqual([])
    expect(p.trash).toEqual([])
  })

  it('finds trash older than 30 days', () => {
    const doc = new Y.Doc()
    const old = createDoc(doc, { kind: 'chapter', now: t(1) })
    const recent = createDoc(doc, { kind: 'chapter', now: t(1) })
    const now = new Date(Date.UTC(2026, 11, 10))
    trashDoc(doc, old, new Date(Date.UTC(2026, 10, 1)))
    trashDoc(doc, recent, new Date(Date.UTC(2026, 11, 1)))
    expect(expiredTrash(doc, now)).toEqual([old])
  })
})

describe('two devices editing offline', () => {
  it('never writes to a doc just by reading it', () => {
    const doc = new Y.Doc()
    let updates = 0
    doc.on('update', () => updates++)
    readProject(doc)
    resolvedOrder(doc, 'chapter')
    expect(updates).toBe(0)
  })

  it('keeps the order when another device opens the project before it has synced', () => {
    const pc = new Y.Doc()
    const a = createDoc(pc, { kind: 'chapter', title: 'A', now: t(1) })
    const b = createDoc(pc, { kind: 'chapter', title: 'B', after: a, now: t(2) })
    moveDoc(pc, b, 0)
    trashDoc(pc, a, t(3))
    restoreDoc(pc, a)
    expect(titles(pc)).toEqual(['B', 'A'])

    // The phone shows the project (still empty locally), then receives it.
    const phone = new Y.Doc()
    readProject(phone)
    sync(pc, phone)

    expect(titles(phone)).toEqual(['B', 'A'])
    expect(titles(pc)).toEqual(['B', 'A'])
  })

  it('keeps chapters created on both devices', () => {
    const pc = new Y.Doc()
    initProject(pc, 'Story', t(0))
    const phone = cloneDoc(pc)

    createDoc(pc, { kind: 'chapter', title: 'From PC', now: t(10) })
    createDoc(phone, { kind: 'chapter', title: 'From phone', now: t(11) })
    sync(pc, phone)

    expect(titles(pc)).toEqual(titles(phone))
    expect(new Set(titles(pc))).toEqual(new Set(['Chapter 1', 'From PC', 'From phone']))
  })

  it('never duplicates or drops chapters when both devices reorder', () => {
    const pc = new Y.Doc()
    const ids = ['A', 'B', 'C', 'D'].map((title, i) =>
      createDoc(pc, { kind: 'chapter', title, now: t(i) }),
    )
    const phone = cloneDoc(pc)

    moveDoc(pc, ids[0]!, 3) // B C D A
    moveDoc(phone, ids[3]!, 0) // D A B C
    sync(pc, phone)

    expect(titles(pc)).toEqual(titles(phone))
    expect([...titles(pc)].sort()).toEqual(['A', 'B', 'C', 'D'])
  })

  it('keeps a chapter one device trashed while the other edited its title', () => {
    const pc = new Y.Doc()
    const a = createDoc(pc, { kind: 'chapter', title: 'Old', now: t(1) })
    const phone = cloneDoc(pc)

    trashDoc(pc, a, t(5))
    updateDoc(phone, a, { title: 'New' })
    sync(pc, phone)

    // Trash wins for visibility, but the rename survives so restore brings back "New".
    expect(titles(pc)).toEqual([])
    restoreDoc(pc, a)
    expect(titles(pc)).toEqual(['New'])
  })

  it('merges chapter text typed on both devices', () => {
    const pc = new Y.Doc()
    pc.getText('body').insert(0, 'The tide went out.')
    const phone = cloneDoc(pc)

    pc.getText('body').insert(0, 'Morning. ')
    phone.getText('body').insert(phone.getText('body').length, ' Wren waited.')
    sync(pc, phone)

    expect(pc.getText('body').toString()).toBe('Morning. The tide went out. Wren waited.')
    expect(phone.getText('body').toString()).toBe(pc.getText('body').toString())
  })
})
