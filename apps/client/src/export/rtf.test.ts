import { describe, expect, it } from 'vitest'
import { chapterToRtf, projectToRtf } from './rtf'

describe('Rich Text export', () => {
  const rtfOf = (md: string) => chapterToRtf('The Letter', md)

  it('is Rich Text with balanced groups, in plain ASCII', () => {
    const rtf = rtfOf('“Odd {braces} and \\\\ slashes,” she said — *café* 🐟')
    expect(rtf.startsWith('{\\rtf1')).toBe(true)
    // eslint-disable-next-line no-control-regex
    expect(rtf).toMatch(/^[\x00-\x7f]*$/)
    const groups = rtf.replace(/\\[\\{}]/g, '')
    expect(groups.split('{').length).toBe(groups.split('}').length)
  })

  it('escapes special characters and writes others as Unicode', () => {
    expect(rtfOf('{a} é 🐟')).toContain('\\{a\\} \\u233? \\u-10179?\\u-9185?')
  })

  it('keeps italics, bold and strikethrough', () => {
    const rtf = rtfOf('She *never* went **back**, ~~ever~~ ***again***.')
    expect(rtf).toContain('She {\\i never} went {\\b back}, {\\strike ever} {\\b\\i again}.')
  })

  it('centres scene breaks, as typed, and indents all but the first paragraph', () => {
    const rtf = rtfOf('One.\nTwo.\n\n_______\n\nThree.\n\n***\n\nFour. <!-- fix -->')
    expect(rtf).toContain('\\fs24 One.\\par')
    expect(rtf).toContain('\\fi432 Two.\\par')
    expect(rtf).toContain('\\qc _______\\par')
    expect(rtf).toContain('\\fs24 Three.\\par')
    expect(rtf).toContain('\\qc * * *\\par')
    expect(rtf).not.toContain('fix')
  })

  it('can space paragraphs apart instead of indenting them', () => {
    const rtf = chapterToRtf('One', 'One.\nTwo.\n\n> Dear you.\n\n***\n\nThree.', 'spaced')
    expect(rtf).not.toContain('\\fi432')
    expect(rtf).toContain('\\sa240 Two.\\par')
    expect(rtf).toContain('\\li720\\ri720\\sa240 Dear you.\\par')
    expect(rtf).toContain('\\qc\\sa240 * * *\\par')
  })

  it('has no visible title for a single chapter', () => {
    const body = rtfOf('Text.').split('\n').slice(1).join('\n')
    expect(body).not.toContain('The Letter')
  })

  it('writes a whole story with a title page and a new page for each chapter', () => {
    const rtf = projectToRtf({
      title: 'The Lantern Road',
      chapters: [
        { id: 'a', title: 'The Letter', markdown: 'One.' },
        { id: 'b', title: '', markdown: 'Two.' },
      ],
      notes: [{ id: 'n', title: 'Secret', markdown: 'Plot.' }],
      details: { author: 'R. Quill', summary: 'A ferry.' },
    })
    expect(rtf).toContain('R. Quill\\par')
    expect(rtf).toContain('A ferry.\\par')
    expect(rtf).toContain('Chapter 2\\par')
    expect(rtf.match(/\\pagebb/g)).toHaveLength(2)
    expect(rtf).not.toContain('Plot.')
  })
})
