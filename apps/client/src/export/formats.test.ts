import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import {
  ao3Html,
  chapterToBbcode,
  chapterToDocx,
  chapterToHtml,
  chapterToText,
  projectFiles,
  projectToDocx,
  projectToEpub,
  projectToHtml,
  projectToText,
  slug,
  zip,
  type ExportProject,
} from './formats'

const project: ExportProject = {
  title: 'The Lantern Road',
  chapters: [
    {
      id: 'a',
      title: 'The Letter',
      status: 'done',
      markdown: 'She *never* went back.\nNot once.\n\n***\n\nLater.',
    },
    { id: 'b', title: '', markdown: 'Wren & Aster <3' },
  ],
  notes: [{ id: 'n', title: 'Characters', markdown: '**Wren**: eleven years late.' }],
  details: {
    author: 'R. Quill',
    summary: 'A ferry, a letter.',
    fandoms: ['Original Work'],
    tags: ['Slow Burn'],
  },
}

describe('AO3 HTML', () => {
  it('uses paragraphs, emphasis and <hr /> scene breaks', () => {
    expect(ao3Html('She *never* went back.\nNot once.\n\n***\n\nLater.')).toBe(
      '<p>She <em>never</em> went back.</p>\n<p>Not once.</p>\n<hr />\n<p>Later.</p>',
    )
  })

  it('escapes special characters', () => {
    expect(ao3Html('Wren & Aster <3')).toBe('<p>Wren &amp; Aster &lt;3</p>')
  })
})

describe('BBCode', () => {
  it('marks italics, bold and strikethrough, with a blank line between paragraphs', () => {
    expect(chapterToBbcode('She *never* went **back**, ~~ever~~.\nNot once. <!-- fix -->')).toBe(
      'She [i]never[/i] went [b]back[/b], [s]ever[/s].\n\nNot once.',
    )
  })

  it('nests bold italics properly', () => {
    expect(chapterToBbcode('***now***')).toBe('[b][i]now[/i][/b]')
  })

  it('sizes headings and writes scene breaks as text', () => {
    expect(chapterToBbcode('# One\n\n## Two\n\nA.\n\n***\n\nB.\n\n_______\n\nC.')).toBe(
      '[size=150]One[/size]\n\n[size=130]Two[/size]\n\nA.\n\n* * *\n\nB.\n\n_______\n\nC.',
    )
  })

  it('keeps consecutive quoted lines in one quote', () => {
    expect(chapterToBbcode('> Dear *you*,\n> Come home.\n\nShe folded it.')).toBe(
      '[quote]Dear [i]you[/i],\n\nCome home.[/quote]\n\nShe folded it.',
    )
  })

  it('leaves special characters and typed BBCode alone', () => {
    expect(chapterToBbcode('Wren & Aster <3 [u]always[/u]')).toBe('Wren & Aster <3 [u]always[/u]')
  })
})

describe('plain text and HTML', () => {
  it('numbers untitled chapters', () => {
    const text = projectToText(project)
    expect(text).toContain('Chapter 2')
    expect(text).toContain('* * *')
    expect(text).not.toContain('*never*')
  })

  it('produces a standalone HTML book', () => {
    const html = projectToHtml(project)
    expect(html).toContain('<title>The Lantern Road</title>')
    expect(html).toContain('<h1>The Letter</h1>')
  })
})

describe('Markdown zip', () => {
  it('writes numbered chapters, notes and project.json', () => {
    const files = unzipSync(zip(projectFiles(project, 'the-lantern-road/')))
    expect(Object.keys(files).sort()).toEqual([
      'the-lantern-road/chapters/01-the-letter.md',
      'the-lantern-road/chapters/02-chapter.md',
      'the-lantern-road/notes/characters.md',
      'the-lantern-road/project.json',
    ])
    const ch1 = strFromU8(files['the-lantern-road/chapters/01-the-letter.md']!)
    expect(ch1).toMatch(/^---\ntitle: "The Letter"\nstatus: done\n---\n\nShe \*never\*/)
  })
})

describe('EPUB', () => {
  it('stores mimetype first and uncompressed, with one file per chapter', () => {
    const bytes = projectToEpub(project)
    // Local file header: name at offset 30, compression method at offset 8 (0 = stored).
    expect(strFromU8(bytes.slice(30, 38))).toBe('mimetype')
    expect(bytes[8]).toBe(0)
    const files = unzipSync(bytes)
    expect(strFromU8(files.mimetype!)).toBe('application/epub+zip')
    expect(files['OEBPS/chapter-1.xhtml']).toBeDefined()
    expect(files['OEBPS/chapter-2.xhtml']).toBeDefined()
    expect(strFromU8(files['OEBPS/content.opf']!)).toContain(
      '<dc:title>The Lantern Road</dc:title>',
    )
    expect(strFromU8(files['OEBPS/chapter-1.xhtml']!)).toContain('<em>never</em>')
    const opf = strFromU8(files['OEBPS/content.opf']!)
    expect(opf).toContain('<dc:creator>R. Quill</dc:creator>')
    expect(opf).toContain('<dc:description>A ferry, a letter.</dc:description>')
    expect(opf).toContain('<dc:subject>Slow Burn</dc:subject>')
  })
})

describe('Word', () => {
  it('builds a .docx (a zip with word/document.xml)', async () => {
    const blob = await projectToDocx(project)
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()))
    const xml = strFromU8(files['word/document.xml']!)
    expect(xml).toContain('The Letter')
    expect(xml).toContain('never')
    expect(xml).toContain('<w:i/>')
  })
})

describe('slug', () => {
  it('makes safe file names', () => {
    expect(slug('Crossing the Wéir!')).toBe('crossing-the-weir')
    expect(slug('???')).toBe('untitled')
  })
})

describe('a single chapter', () => {
  const md = 'She *never* went back.\nNot once. <!-- fix -->\n\n***\n\nLater.'

  it('exports plain text with no title or headings', () => {
    expect(chapterToText(md)).toBe('She never went back.\n\nNot once.\n\n* * *\n\nLater.\n')
  })

  it('exports a web page whose body is only the text', () => {
    const html = chapterToHtml('The Letter', md)
    const body = html.slice(html.indexOf('<body>'))
    expect(html).toContain('<title>The Letter</title>')
    expect(body).not.toContain('The Letter')
    expect(body).not.toMatch(/<h\d/)
    expect(body).toContain('<em>never</em>')
    expect(body).not.toContain('fix')
  })

  it('exports a .docx with no title or heading paragraphs', async () => {
    const blob = await chapterToDocx('The Letter', md)
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()))
    const xml = strFromU8(files['word/document.xml']!)
    expect(xml).toContain('never')
    expect(xml).toContain('Later.')
    expect(xml).not.toContain('The Letter')
    expect(xml).not.toMatch(/w:pStyle w:val="(Title|Heading)/)
  })
})

describe('Word paragraph style', () => {
  const xmlOf = async (blob: Blob) =>
    strFromU8(unzipSync(new Uint8Array(await blob.arrayBuffer()))['word/document.xml']!)
  const md = 'One.\nTwo.\nThree.'

  it('indents paragraphs after the first by default', async () => {
    const xml = await xmlOf(await chapterToDocx('One', md))
    expect(xml.match(/w:firstLine="432"/g)).toHaveLength(2)
    expect(xml).not.toContain('w:after="240"')
  })

  it('can space them apart instead', async () => {
    const one = await xmlOf(await chapterToDocx('One', md, 'spaced'))
    expect(one).not.toContain('w:firstLine')
    expect(one.match(/w:after="240"/g)).toHaveLength(3)
    const story = await xmlOf(await projectToDocx(project, 'spaced'))
    expect(story).not.toContain('w:firstLine')
    expect(story).toContain('w:after="240"')
  })
})

describe('scene breaks typed as a line', () => {
  const md = 'Before.\n\n_______\n\nMiddle.\n\n-----\n\nAfter.'

  it('keeps underscores and dashes in plain text', () => {
    expect(chapterToText(md)).toBe('Before.\n\n_______\n\nMiddle.\n\n-----\n\nAfter.\n')
  })

  it('keeps them, centred, in HTML and for AO3', () => {
    const html = chapterToHtml('One', md)
    expect(html).toContain('<p class="scene-break">_______</p>')
    expect(html).toContain('<p class="scene-break">-----</p>')
    expect(html).not.toContain('<hr />')
    expect(ao3Html(md)).toContain('<p align="center">_______</p>')
  })

  it('keeps them in Word and EPUB', async () => {
    const blob = await chapterToDocx('One', md)
    const doc = unzipSync(new Uint8Array(await blob.arrayBuffer()))
    const xml = strFromU8(doc['word/document.xml']!)
    expect(xml).toContain('_______')
    expect(xml).toContain('-----')
    expect(xml).not.toContain('* * *')

    const chapters = [{ id: 'x', title: 'One', markdown: md }]
    const epub = unzipSync(projectToEpub({ title: 'T', chapters, notes: [] }))
    const pages = Object.entries(epub).filter(([name]) => name.endsWith('.xhtml'))
    const all = pages.map(([, bytes]) => strFromU8(bytes)).join('')
    expect(all).toContain('<p class="scene-break">_______</p>')
    expect(all).toContain('<p class="scene-break">-----</p>')
  })
})
