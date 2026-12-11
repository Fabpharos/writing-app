// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { MAX_SAVED, readPosition, writePosition } from './lastPosition'

function text(content: string): Y.Text {
  const doc = new Y.Doc()
  const ytext = doc.getText('body')
  ytext.insert(0, content)
  return ytext
}

describe('last position', () => {
  beforeEach(() => localStorage.clear())

  it('returns nothing for a document never opened', () => {
    expect(readPosition('new', text('Hello'))).toBeNull()
  })

  it('round-trips the cursor, selection and top line', () => {
    const ytext = text('One two three four five')
    writePosition('ch1', ytext, { anchor: 4, head: 7, top: 8 })
    expect(readPosition('ch1', ytext)).toEqual({ anchor: 4, head: 7, top: 8 })
  })

  it('keeps a null top (scrolled to the title)', () => {
    const ytext = text('One two')
    writePosition('ch1', ytext, { anchor: 3, head: 3, top: null })
    expect(readPosition('ch1', ytext)?.top).toBeNull()
  })

  it('stays on the same words when text is added above', () => {
    const ytext = text('The storm broke.')
    writePosition('ch1', ytext, { anchor: 10, head: 10, top: 4 })
    ytext.insert(0, 'A new opening line.\n')
    const pos = readPosition('ch1', ytext)!
    expect(ytext.toString().slice(pos.head)).toBe('broke.')
    expect(ytext.toString().slice(pos.top!)).toBe('storm broke.')
  })

  it('follows edits made on another device', () => {
    const here = text('Kaladin ran.')
    writePosition('ch1', here, { anchor: 8, head: 8, top: null })
    const there = new Y.Doc()
    Y.applyUpdate(there, Y.encodeStateAsUpdate(here.doc!))
    there.getText('body').insert(0, 'Rain. ')
    Y.applyUpdate(here.doc!, Y.encodeStateAsUpdate(there))
    expect(readPosition('ch1', here)?.head).toBe(14)
  })

  it('clamps to the end when the text was deleted', () => {
    const ytext = text('Short lived sentence')
    writePosition('ch1', ytext, { anchor: 15, head: 15, top: null })
    ytext.delete(5, 15)
    expect(readPosition('ch1', ytext)?.head).toBeLessThanOrEqual(ytext.length)
  })

  it('ignores corrupt storage', () => {
    localStorage.setItem('spanreed:positions', '{not json')
    expect(readPosition('ch1', text('Hi'))).toBeNull()
    writePosition('ch1', text('Hi'), { anchor: 1, head: 1, top: null })
    expect(JSON.parse(localStorage.getItem('spanreed:positions')!)).toHaveProperty('ch1')
  })

  it('forgets the oldest documents past the limit', () => {
    const ytext = text('Hi')
    for (let i = 0; i <= MAX_SAVED; i++) {
      writePosition(`doc${i}`, ytext, { anchor: 0, head: 0, top: null })
    }
    const saved = JSON.parse(localStorage.getItem('spanreed:positions')!) as object
    expect(Object.keys(saved)).toHaveLength(MAX_SAVED)
  })
})
