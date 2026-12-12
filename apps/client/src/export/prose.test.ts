import { describe, expect, it } from 'vitest'
import { parseProse, spansToPlain } from './prose'

describe('parseProse', () => {
  it('treats every line as its own paragraph', () => {
    expect(parseProse('First line.\nSecond line.')).toEqual([
      { type: 'paragraph', spans: [{ text: 'First line.' }] },
      { type: 'paragraph', spans: [{ text: 'Second line.' }] },
    ])
  })

  it('keeps italics, bold and strikethrough', () => {
    expect(parseProse('She *never* went **back**, ~~ever~~.')).toEqual([
      {
        type: 'paragraph',
        spans: [
          { text: 'She ' },
          { text: 'never', em: true },
          { text: ' went ' },
          { text: 'back', strong: true },
          { text: ', ' },
          { text: 'ever', strike: true },
          { text: '.' },
        ],
      },
    ])
  })

  it('handles bold italics', () => {
    expect(parseProse('***now***')[0]).toEqual({
      type: 'paragraph',
      spans: [{ text: 'now', em: true, strong: true }],
    })
  })

  it('reads scene breaks and headings', () => {
    expect(parseProse('# Part One\n\nA.\n\n***\n\nB.\n\n---\n\nC.')).toEqual([
      { type: 'heading', level: 1, spans: [{ text: 'Part One' }] },
      { type: 'paragraph', spans: [{ text: 'A.' }] },
      { type: 'sceneBreak' },
      { type: 'paragraph', spans: [{ text: 'B.' }] },
      { type: 'sceneBreak', text: '---' },
      { type: 'paragraph', spans: [{ text: 'C.' }] },
    ])
  })

  it('remembers how a line of underscores or dashes was typed', () => {
    expect(parseProse('Before.\n\n_______________\n\n———————\n\nAfter.')).toEqual([
      { type: 'paragraph', spans: [{ text: 'Before.' }] },
      { type: 'sceneBreak', text: '_______________' },
      { type: 'paragraph', spans: [{ text: '———————' }] },
      { type: 'paragraph', spans: [{ text: 'After.' }] },
    ])
  })

  it('does not turn a line above --- into a heading', () => {
    expect(parseProse('The end.\n---')).toEqual([
      { type: 'paragraph', spans: [{ text: 'The end.' }] },
      { type: 'sceneBreak', text: '---' },
    ])
  })

  it('keeps indented prose as prose', () => {
    expect(parseProse('    Indented paragraph.')).toEqual([
      { type: 'paragraph', spans: [{ text: 'Indented paragraph.' }] },
    ])
  })

  it('marks quotes and keeps link text', () => {
    expect(parseProse('> A letter.\n\nSee [the map](http://x).')).toEqual([
      { type: 'paragraph', spans: [{ text: 'A letter.' }], quote: true },
      { type: 'paragraph', spans: [{ text: 'See the map.' }] },
    ])
  })

  it('keeps square brackets that are not links', () => {
    const plain = (md: string) =>
      parseProse(md).map((b) => (b.type === 'sceneBreak' ? '' : spansToPlain(b.spans)))
    expect(plain('[Level up!] She *grinned*.')).toEqual(['[Level up!] She grinned.'])
    expect(plain('[He *never* left] [1][2]')).toEqual(['[He never left] [1][2]'])
    expect(plain('See [the *old* map](http://x "Map").')).toEqual(['See the old map.'])
  })

  it('leaves writer notes out', () => {
    expect(parseProse('She ran. <!-- pacing? --> Then stopped.\n\n<!-- a block note -->')).toEqual([
      { type: 'paragraph', spans: [{ text: 'She ran. Then stopped.' }] },
    ])
  })

  it('returns nothing for an empty chapter', () => {
    expect(parseProse('')).toEqual([])
    expect(parseProse('\n\n  \n')).toEqual([])
  })
})
