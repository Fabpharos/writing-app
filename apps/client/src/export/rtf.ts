import { chapterTitle, type ExportProject, type ParagraphStyle } from './formats'
import { parseProse, type Span } from './prose'

/*
 * Rich Text (.rtf) export: a formatted document that nearly every word processor
 * opens, and that upload sites often accept. It's plain text, so it needs no library.
 * The look matches the .docx export: Georgia 12pt, 1.5 lines, indented or spaced paragraphs.
 *
 * Measurements: \fs is in half-points, everything else in twips (1/1440 inch).
 */

const STYLE = {
  heading1: String.raw`\s1\qc\sb240\sa240\keepn\outlinelevel0\b\fs32 `,
  heading2: String.raw`\s2\sb240\sa120\keepn\outlinelevel1\b\fs28 `,
  title: String.raw`\s3\qc\sb2400\sa240\fs56 `,
}

const HEADER =
  String.raw`{\rtf1\ansi\ansicpg1252\deff0\uc1` +
  String.raw`{\fonttbl{\f0\froman\fcharset0 Georgia;}}` +
  String.raw`{\stylesheet{\s0\sl360\slmult1\f0\fs24 Normal;}` +
  String.raw`{${STYLE.heading1}\sbasedon0\snext0 heading 1;}` +
  String.raw`{${STYLE.heading2}\sbasedon0\snext0 heading 2;}` +
  String.raw`{${STYLE.title}\sbasedon0\snext0 Title;}}`

const PAGE = String.raw`\paperw11906\paperh16838\margl1440\margr1440\margt1440\margb1440`

/** Plain ASCII RTF for any text: control characters escaped, the rest as \uN. */
function escapeRtf(text: string): string {
  let out = ''
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    const code = text.charCodeAt(i)
    if (ch === '\\' || ch === '{' || ch === '}') out += `\\${ch}`
    else if (ch === '\t') out += '\\tab '
    else if (code >= 32 && code < 127) out += ch
    // Signed 16-bit; emoji are written as their two halves. "?" is for readers without Unicode.
    else if (code > 127) out += `\\u${code > 32767 ? code - 65536 : code}?`
  }
  return out
}

const spansToRtf = (spans: Span[]) =>
  spans
    .map((s) => {
      const marks = `${s.strong ? '\\b' : ''}${s.em ? '\\i' : ''}${s.strike ? '\\strike' : ''}`
      const text = escapeRtf(s.text)
      return marks ? `{${marks} ${text}}` : text
    })
    .join('')

const paragraph = (format: string, content: string) =>
  `{\\pard\\plain\\sl360\\slmult1\\f0\\fs24${format}${content}\\par}`

/** A chapter's text. If paragraphs are indented, the first one after a break isn't. */
function bodyToRtf(markdown: string, style: ParagraphStyle): string[] {
  const spaced = style === 'spaced'
  const gap = spaced ? '\\sa240' : ''
  const out: string[] = []
  let first = true
  for (const b of parseProse(markdown)) {
    if (b.type === 'sceneBreak') {
      out.push(paragraph(`\\qc${gap} `, escapeRtf(b.text ?? '* * *')))
      first = true
    } else if (b.type === 'heading') {
      out.push(paragraph(STYLE.heading2, spansToRtf(b.spans)))
      first = true
    } else {
      const indent = b.quote ? '\\li720\\ri720' : first || spaced ? '' : '\\fi432'
      out.push(paragraph(`${indent}${gap} `, spansToRtf(b.spans)))
      first = false
    }
  }
  return out
}

const rtfDocument = (title: string, author: string, paragraphs: string[]) =>
  `${HEADER}{\\info{\\title ${escapeRtf(title)}}{\\author ${escapeRtf(author)}}}${PAGE}\n${paragraphs.join('\n')}\n}`

/** One chapter or note as Rich Text: just its text, no title or headings. */
export const chapterToRtf = (
  title: string,
  markdown: string,
  style: ParagraphStyle = 'indented',
): string => rtfDocument(title, '', bodyToRtf(markdown, style))

/** The whole story as Rich Text: title page, then each chapter on a new page. */
export function projectToRtf(project: ExportProject, style: ParagraphStyle = 'indented'): string {
  const author = project.details?.author?.trim() ?? ''
  const out = [paragraph(STYLE.title, escapeRtf(project.title))]
  if (author) out.push(paragraph('\\qc ', escapeRtf(author)))
  for (const b of parseProse(project.details?.summary ?? ''))
    if (b.type !== 'sceneBreak') out.push(paragraph('\\sb240 ', spansToRtf(b.spans)))
  project.chapters.forEach((c, i) => {
    out.push(paragraph(`\\pagebb${STYLE.heading1}`, escapeRtf(chapterTitle(c, i))))
    out.push(...bodyToRtf(c.markdown, style))
  })
  return rtfDocument(project.title, author, out)
}
