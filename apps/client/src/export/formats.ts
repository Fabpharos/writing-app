import type { StoryDetails } from '@spanreed/model'
import { strToU8, zipSync, type Zippable } from 'fflate'
import { parseProse, spansToPlain, type Block, type Span } from './prose'

/*
 * Export formats. All of them render from parseProse(), so italics, scene breaks
 * and "every line is a paragraph" behave the same everywhere.
 */

export interface ExportDoc {
  id: string
  title: string
  markdown: string
  status?: string
  synopsis?: string
}

export interface ExportProject {
  title: string
  /** Pen name, summary, fandom tags… (optional; see Story details). */
  details?: Partial<StoryDetails>
  chapters: ExportDoc[]
  notes: ExportDoc[]
}

/**
 * How Word and Rich Text files set paragraphs apart: an indented first line, as in
 * novels, or a gap after each paragraph, as in most stories online.
 */
export type ParagraphStyle = 'indented' | 'spaced'

export const chapterTitle = (doc: ExportDoc, index: number) =>
  doc.title.trim() || `Chapter ${index + 1}`

export function slug(text: string, fallback = 'untitled'): string {
  const s = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return s || fallback
}

// ---------------------------------------------------------------- HTML

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function spansToHtml(spans: Span[]): string {
  return spans
    .map((s) => {
      let h = escapeHtml(s.text)
      if (s.strike) h = `<del>${h}</del>`
      if (s.em) h = `<em>${h}</em>`
      if (s.strong) h = `<strong>${h}</strong>`
      return h
    })
    .join('')
}

/**
 * Body HTML for blocks. Also valid XHTML (for EPUB). `centred` is the attribute that
 * centres a scene break typed as a line of underscores or dashes.
 */
export function blocksToHtml(blocks: Block[], centred = 'class="scene-break"'): string {
  const out: string[] = []
  let inQuote = false
  for (const b of blocks) {
    const quote = b.type === 'paragraph' && !!b.quote
    if (quote !== inQuote) {
      out.push(quote ? '<blockquote>' : '</blockquote>')
      inQuote = quote
    }
    if (b.type === 'sceneBreak')
      out.push(b.text ? `<p ${centred}>${escapeHtml(b.text)}</p>` : '<hr />')
    else if (b.type === 'heading') {
      const level = Math.min(6, b.level + 1) // the chapter title is the h1
      out.push(`<h${level}>${spansToHtml(b.spans)}</h${level}>`)
    } else out.push(`<p>${spansToHtml(b.spans)}</p>`)
  }
  if (inQuote) out.push('</blockquote>')
  return out.join('\n')
}

/**
 * HTML for pasting into AO3's "HTML" editor: only tags AO3 allows, one paragraph
 * per line, scene breaks as <hr /> (or as typed, for ___ and ---). AO3 drops page
 * styles, so those are centred with `align`. The chapter title goes in AO3's own field.
 */
export const ao3Html = (markdown: string) => blocksToHtml(parseProse(markdown), 'align="center"')

const PAGE_CSS = `  body { max-width: 38em; margin: 3em auto; padding: 0 1.2em; font: 1.1rem/1.7 Georgia, 'Iowan Old Style', serif; color: #2b2a27; background: #faf9f5; }
  h1 { font-weight: normal; margin: 3em 0 1.2em; }
  .title { text-align: center; font-size: 2.4em; margin-top: 1em; margin-bottom: 0.3em; }
  .byline { text-align: center; color: #6f6b63; margin-bottom: 3em; }
  .summary { font-style: normal; color: #6f6b63; border-left: 2px solid #e6e3da; padding-left: 1em; }
  hr { border: 0; text-align: center; margin: 2em 0; }
  hr::after { content: '⁂'; color: #9c978d; }
  .scene-break { text-align: center; margin: 2em 0; overflow-wrap: anywhere; }
  blockquote { margin: 1em 2em; font-style: italic; }
  p { margin: 0 0 0.9em; }`

export function projectToHtml(project: ExportProject): string {
  const chapters = project.chapters
    .map(
      (c, i) =>
        `<section class="chapter">\n<h1>${escapeHtml(chapterTitle(c, i))}</h1>\n${blocksToHtml(parseProse(c.markdown))}\n</section>`,
    )
    .join('\n\n')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(project.title)}</title>
<style>
${PAGE_CSS}
</style>
</head>
<body>
<h1 class="title">${escapeHtml(project.title)}</h1>
${project.details?.author ? `<p class="byline">${escapeHtml(project.details.author)}</p>` : ''}
${project.details?.summary ? `<blockquote class="summary">${blocksToHtml(parseProse(project.details.summary))}</blockquote>` : ''}
${chapters}
</body>
</html>
`
}

/**
 * One chapter or note as a web page: just its text, no story title or chapter
 * heading on the page (the title is only the page's name in the browser tab).
 */
export function chapterToHtml(title: string, markdown: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
${PAGE_CSS}
</style>
</head>
<body>
${blocksToHtml(parseProse(markdown))}
</body>
</html>
`
}

// ---------------------------------------------------------------- Plain text

export function blocksToText(blocks: Block[]): string {
  return blocks
    .map((b) => (b.type === 'sceneBreak' ? (b.text ?? '* * *') : spansToPlain(b.spans)))
    .join('\n\n')
}

/** One chapter or note as plain text: just its text, no headings. */
export const chapterToText = (markdown: string): string => blocksToText(parseProse(markdown)) + '\n'

export function projectToText(project: ExportProject): string {
  const parts = [project.title.toUpperCase()]
  project.chapters.forEach((c, i) => {
    parts.push(`\n\n${chapterTitle(c, i)}\n${'='.repeat(chapterTitle(c, i).length)}\n`)
    parts.push(blocksToText(parseProse(c.markdown)))
  })
  return parts.join('\n') + '\n'
}

// ---------------------------------------------------------------- BBCode (forums)

function spansToBbcode(spans: Span[]): string {
  return spans
    .map((s) => {
      let t = s.text
      if (s.strike) t = `[s]${t}[/s]`
      if (s.em) t = `[i]${t}[/i]`
      if (s.strong) t = `[b]${t}[/b]`
      return t
    })
    .join('')
}

/** Heading sizes as a percentage of normal text, which is how phpBB reads [size]. */
const bbcodeSize = (level: number) => (level === 1 ? 150 : level === 2 ? 130 : 115)

/**
 * One chapter or note as BBCode, for pasting into a phpBB-style forum. Only tags
 * such forums have by default, so scene breaks are plain text ([hr] and [center]
 * are add-ons) and paragraphs are separated by a blank line. Any BBCode typed in
 * the text itself is passed through.
 */
export function chapterToBbcode(markdown: string): string {
  const out: string[] = []
  let quote: string[] = []
  const endQuote = () => {
    if (quote.length) out.push(`[quote]${quote.join('\n\n')}[/quote]`)
    quote = []
  }
  for (const b of parseProse(markdown)) {
    if (b.type === 'paragraph' && b.quote) {
      quote.push(spansToBbcode(b.spans))
      continue
    }
    endQuote()
    if (b.type === 'sceneBreak') out.push(b.text ?? '* * *')
    else if (b.type === 'heading')
      out.push(`[size=${bbcodeSize(b.level)}]${spansToBbcode(b.spans)}[/size]`)
    else out.push(spansToBbcode(b.spans))
  }
  endQuote()
  return out.join('\n\n')
}

// ---------------------------------------------------------------- Markdown zip

const yamlString = (s: string) => JSON.stringify(s) // JSON strings are valid YAML

function withFrontMatter(doc: ExportDoc): string {
  const fm = [`title: ${yamlString(doc.title)}`]
  if (doc.status) fm.push(`status: ${doc.status}`)
  if (doc.synopsis) fm.push(`synopsis: ${yamlString(doc.synopsis)}`)
  return `---\n${fm.join('\n')}\n---\n\n${doc.markdown.trimEnd()}\n`
}

/** Files for one project, under `prefix`. Readable without the app. */
/**
 * The project as text files: numbered chapters and notes with front matter, plus
 * project.json (with story details). Readable without the app.
 * Used by the Markdown export, the backup and the desktop folder mirror.
 */
export function projectTextFiles(
  project: ExportProject,
  prefix = '',
  { timestamp = true }: { timestamp?: boolean } = {},
): Record<string, string> {
  const files: Record<string, string> = {}
  const pad = Math.max(2, String(project.chapters.length).length)
  project.chapters.forEach((c, i) => {
    const name = `${String(i + 1).padStart(pad, '0')}-${slug(c.title, 'chapter')}.md`
    files[`${prefix}chapters/${name}`] = withFrontMatter({ ...c, title: chapterTitle(c, i) })
  })
  const used = new Set<string>()
  for (const n of project.notes) {
    let name = slug(n.title, 'note')
    while (used.has(name)) name += '-2'
    used.add(name)
    files[`${prefix}notes/${name}.md`] = withFrontMatter(n)
  }
  files[`${prefix}project.json`] =
    JSON.stringify(
      {
        title: project.title,
        chapters: project.chapters.map((c, i) => chapterTitle(c, i)),
        ...(project.details ? { details: project.details } : {}),
        ...(timestamp ? { exportedAt: new Date().toISOString() } : {}),
        exportedBy: 'Spanreed',
      },
      null,
      2,
    ) + '\n'
  return files
}

export function projectFiles(project: ExportProject, prefix = ''): Zippable {
  const files: Zippable = {}
  for (const [path, text] of Object.entries(projectTextFiles(project, prefix)))
    files[path] = strToU8(text)
  return files
}

export const zip = (files: Zippable): Uint8Array => zipSync(files, { level: 6 })

// ---------------------------------------------------------------- EPUB 3

const xhtml = (title: string, body: string) => `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en" xml:lang="en">
<head><meta charset="utf-8" /><title>${escapeHtml(title)}</title><link rel="stylesheet" href="style.css" /></head>
<body>
${body}
</body>
</html>
`

const EPUB_CSS = `body { font-family: serif; line-height: 1.5; }
h1 { font-weight: normal; text-align: center; margin: 2em 0 1.5em; }
p { margin: 0; text-indent: 1.5em; }
h1 + p, hr + p, p.scene-break + p, blockquote + p { text-indent: 0; }
hr { border: 0; margin: 1.2em 0; text-align: center; }
hr::after { content: '* * *'; }
p.scene-break { margin: 1.2em 0; text-align: center; text-indent: 0; }
blockquote { margin: 1em 1.5em; font-style: italic; }
.title-page { text-align: center; margin-top: 30%; }
.title-page h1 { font-size: 2em; }
.summary { margin-top: 3em; font-style: italic; }
.summary p { text-indent: 0; margin-bottom: 0.6em; }
`

export function projectToEpub(project: ExportProject, now = new Date()): Uint8Array {
  const id = `urn:uuid:${crypto.randomUUID()}`
  const author = project.details?.author?.trim() || 'Anonymous'
  const summary = project.details?.summary?.trim() ?? ''
  const subjects = [...(project.details?.fandoms ?? []), ...(project.details?.tags ?? [])]
  const chapters = project.chapters.map((c, i) => ({
    file: `chapter-${i + 1}.xhtml`,
    title: chapterTitle(c, i),
    body: `<h1>${escapeHtml(chapterTitle(c, i))}</h1>\n${blocksToHtml(parseProse(c.markdown))}`,
  }))

  const manifest = [
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
    '<item id="css" href="style.css" media-type="text/css"/>',
    '<item id="title" href="title.xhtml" media-type="application/xhtml+xml"/>',
    ...chapters.map(
      (c, i) => `<item id="c${i + 1}" href="${c.file}" media-type="application/xhtml+xml"/>`,
    ),
  ].join('\n    ')
  const spine = [
    '<itemref idref="title"/>',
    ...chapters.map((_, i) => `<itemref idref="c${i + 1}"/>`),
  ].join('\n    ')

  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="en">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">${id}</dc:identifier>
    <dc:title>${escapeHtml(project.title)}</dc:title>
    <dc:creator>${escapeHtml(author)}</dc:creator>
    <dc:language>en</dc:language>${
      summary
        ? `
    <dc:description>${escapeHtml(summary)}</dc:description>`
        : ''
    }${subjects
      .map(
        (t) => `
    <dc:subject>${escapeHtml(t)}</dc:subject>`,
      )
      .join('')}
    <meta property="dcterms:modified">${now.toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
  </metadata>
  <manifest>
    ${manifest}
  </manifest>
  <spine>
    ${spine}
  </spine>
</package>
`
  const nav = xhtml(
    'Contents',
    `<nav epub:type="toc" id="toc"><h1>Contents</h1><ol>\n${chapters
      .map((c) => `<li><a href="${c.file}">${escapeHtml(c.title)}</a></li>`)
      .join('\n')}\n</ol></nav>`,
  )

  const files: Zippable = {
    // The EPUB spec requires "mimetype" first and uncompressed.
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8(`<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>
`),
    'OEBPS/content.opf': strToU8(opf),
    'OEBPS/nav.xhtml': strToU8(nav),
    'OEBPS/style.css': strToU8(EPUB_CSS),
    'OEBPS/title.xhtml': strToU8(
      xhtml(
        project.title,
        `<div class="title-page"><h1>${escapeHtml(project.title)}</h1><p>${escapeHtml(author)}</p></div>${summary ? `<div class="summary">${blocksToHtml(parseProse(summary))}</div>` : ''}`,
      ),
    ),
  }
  for (const c of chapters) files[`OEBPS/${c.file}`] = strToU8(xhtml(c.title, c.body))
  return zipSync(files, { level: 9 })
}

// ---------------------------------------------------------------- Word (.docx)

type Docx = typeof import('docx')

/** A chapter's text as Word paragraphs. If indented, the first one after a break isn't. */
function docxBody(docx: Docx, markdown: string, style: ParagraphStyle) {
  const spaced = style === 'spaced'
  const spacing = spaced ? { after: 240 } : undefined
  const { AlignmentType, HeadingLevel, Paragraph, TextRun } = docx
  const runs = (spans: Span[]) =>
    spans.map((s) => new TextRun({ text: s.text, italics: s.em, bold: s.strong, strike: s.strike }))
  const out: InstanceType<Docx['Paragraph']>[] = []
  let first = true
  for (const b of parseProse(markdown)) {
    if (b.type === 'sceneBreak') {
      out.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing,
          children: [new TextRun(b.text ?? '* * *')],
        }),
      )
      first = true
    } else if (b.type === 'heading') {
      out.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: runs(b.spans) }))
      first = true
    } else {
      out.push(
        new Paragraph({
          children: runs(b.spans),
          spacing,
          indent: b.quote
            ? { left: 720, right: 720 }
            : first || spaced
              ? undefined
              : { firstLine: 432 },
        }),
      )
      first = false
    }
  }
  return out
}

function docxDocument(
  docx: Docx,
  title: string,
  children: InstanceType<Docx['Paragraph']>[],
): Promise<Blob> {
  const doc = new docx.Document({
    creator: 'Spanreed',
    title,
    styles: {
      default: {
        document: {
          run: { font: 'Georgia', size: 24 }, // 12pt
          paragraph: { spacing: { line: 360, after: 0 } }, // 1.5 lines
        },
      },
    },
    sections: [{ children }],
  })
  return docx.Packer.toBlob(doc)
}

/** Builds a .docx in a book-like style. The docx library is loaded only when needed. */
export async function projectToDocx(
  project: ExportProject,
  style: ParagraphStyle = 'indented',
): Promise<Blob> {
  const docx = await import('docx')
  const { AlignmentType, HeadingLevel, Paragraph, TextRun } = docx

  const children = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      alignment: AlignmentType.CENTER,
      children: [new TextRun(project.title)],
    }),
  ]
  if (project.details?.author) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun(project.details.author)],
      }),
    )
  }
  for (const b of parseProse(project.details?.summary ?? '')) {
    if (b.type !== 'sceneBreak') {
      children.push(
        new Paragraph({
          spacing: { before: 240 },
          children: b.spans.map(
            (s) => new TextRun({ text: s.text, italics: s.em, bold: s.strong, strike: s.strike }),
          ),
        }),
      )
    }
  }
  project.chapters.forEach((c, i) => {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        pageBreakBefore: true,
        alignment: AlignmentType.CENTER,
        children: [new TextRun(chapterTitle(c, i))],
      }),
      ...docxBody(docx, c.markdown, style),
    )
  })
  return docxDocument(docx, project.title, children)
}

/** One chapter or note as a .docx: just its text, no title or headings. */
export async function chapterToDocx(
  title: string,
  markdown: string,
  style: ParagraphStyle = 'indented',
): Promise<Blob> {
  const docx = await import('docx')
  return docxDocument(docx, title, docxBody(docx, markdown, style))
}
