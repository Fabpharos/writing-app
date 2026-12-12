import { parser as baseParser, Strikethrough } from '@lezer/markdown'
import type { SyntaxNode } from '@lezer/common'

/*
 * Turns a chapter's Markdown into a small "prose" structure that every export
 * format renders from. It uses the same Markdown parser as the editor, configured
 * the same way, so exports match what the writer sees.
 *
 * Fiction rule: every line is its own paragraph. In the editor, pressing Enter
 * once starts a new line, and writers expect that to be a new paragraph (plain
 * Markdown would join the lines).
 */

export interface Span {
  text: string
  em?: boolean
  strong?: boolean
  strike?: boolean
}

export type Block =
  | { type: 'paragraph'; spans: Span[]; quote?: boolean }
  | { type: 'heading'; level: number; spans: Span[] }
  /** `text` is set for a break typed as a line (___ or ---): exports keep it as typed. */
  | { type: 'sceneBreak'; text?: string }

const parser = baseParser.configure([Strikethrough, { remove: ['SetextHeading', 'IndentedCode'] }])

type Marks = Omit<Span, 'text'>
const BREAK: Span = { text: '\n' }

function inline(
  node: SyntaxNode,
  src: string,
  marks: Marks,
  out: Span[],
  from = node.from,
  to = node.to,
) {
  let pos = from
  const push = (a: number, b: number) => {
    if (b > a) out.push({ text: src.slice(a, b), ...marks })
  }
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.from < from || child.to > to) continue // outside the part being read
    push(pos, child.from)
    pos = child.to
    switch (child.name) {
      case 'Emphasis':
        inline(child, src, { ...marks, em: true }, out)
        break
      case 'StrongEmphasis':
        inline(child, src, { ...marks, strong: true }, out)
        break
      case 'Strikethrough':
        inline(child, src, { ...marks, strike: true }, out)
        break
      case 'Link':
      case 'Image': {
        // Square brackets with no address, like [this], are just text: keep them.
        if (!child.getChild('URL')) {
          inline(child, src, marks, out)
          break
        }
        // A real link: keep its text, drop the URL.
        const marksInside = [...childNodes(child)].filter((c) => c.name === 'LinkMark')
        if (marksInside.length >= 2)
          inline(child, src, marks, out, marksInside[0]!.to, marksInside[1]!.from)
        break
      }
      case 'Escape':
        out.push({ text: src.slice(child.from + 1, child.to), ...marks })
        break
      case 'InlineCode': {
        const code = src.slice(child.from, child.to).replace(/^`+|`+$/g, '')
        out.push({ text: code, ...marks })
        break
      }
      case 'HardBreak':
        out.push(BREAK)
        break
      case 'LinkMark':
        if (node.name === 'Link' || node.name === 'Image') push(child.from, child.to)
        break
      case 'Comment': // writer's notes stay out of exports
      case 'EmphasisMark':
      case 'StrikethroughMark':
      case 'URL':
      case 'HeaderMark':
      case 'QuoteMark':
        break
      default:
        inline(child, src, marks, out)
    }
  }
  push(pos, to)
}

function* childNodes(node: SyntaxNode) {
  for (let c = node.firstChild; c; c = c.nextSibling) yield c
}

/** Splits spans on newlines into separate lines, trimming the edges of each line. */
function splitLines(spans: Span[]): Span[][] {
  const lines: Span[][] = [[]]
  for (const s of spans) {
    const parts = s.text.split('\n')
    parts.forEach((part, i) => {
      if (i > 0) lines.push([])
      if (part) lines[lines.length - 1]!.push({ ...s, text: part })
    })
  }
  return lines
    .map((line) => {
      if (line.length) {
        line[0] = { ...line[0]!, text: line[0]!.text.replace(/^\s+/, '') }
        const last = line.length - 1
        line[last] = { ...line[last]!, text: line[last]!.text.replace(/\s+$/, '') }
      }
      // Removing a note can leave two spaces where it was.
      return mergeSpans(line.filter((s) => s.text)).map((s) => ({
        ...s,
        text: s.text.replace(/ {2,}/g, ' '),
      }))
    })
    .filter((line) => line.length > 0)
}

function mergeSpans(spans: Span[]): Span[] {
  const out: Span[] = []
  for (const s of spans) {
    const prev = out[out.length - 1]
    if (
      prev &&
      !!prev.em === !!s.em &&
      !!prev.strong === !!s.strong &&
      !!prev.strike === !!s.strike
    ) {
      prev.text += s.text
    } else out.push({ ...s })
  }
  return out
}

export function parseProse(markdown: string): Block[] {
  const tree = parser.parse(markdown)
  const blocks: Block[] = []

  const visitBlock = (node: SyntaxNode, quote: boolean) => {
    const heading = /^ATXHeading(\d)$/.exec(node.name)
    if (heading) {
      const spans: Span[] = []
      inline(node, markdown, {}, spans)
      const line = splitLines(spans)[0]
      if (line) blocks.push({ type: 'heading', level: Number(heading[1]), spans: line })
      return
    }
    switch (node.name) {
      case 'HorizontalRule': {
        const text = markdown.slice(node.from, node.to).trim()
        blocks.push(text.startsWith('*') ? { type: 'sceneBreak' } : { type: 'sceneBreak', text })
        return
      }
      case 'CommentBlock':
        return
      case 'Paragraph': {
        const spans: Span[] = []
        inline(node, markdown, {}, spans)
        for (const line of splitLines(spans))
          blocks.push({ type: 'paragraph', spans: line, ...(quote ? { quote } : {}) })
        return
      }
      case 'Blockquote':
        for (const c of childNodes(node)) visitBlock(c, true)
        return
      case 'BulletList':
      case 'OrderedList':
      case 'ListItem':
        for (const c of childNodes(node)) visitBlock(c, quote)
        return
      case 'FencedCode':
      case 'CodeBlock':
      case 'HTMLBlock': {
        const text = markdown.slice(node.from, node.to)
        for (const line of text.split('\n'))
          if (line.trim()) blocks.push({ type: 'paragraph', spans: [{ text: line.trim() }] })
        return
      }
      default:
        for (const c of childNodes(node)) visitBlock(c, quote)
    }
  }

  for (const c of childNodes(tree.topNode)) visitBlock(c, false)
  return blocks
}

export const spansToPlain = (spans: Span[]) => spans.map((s) => s.text).join('')
