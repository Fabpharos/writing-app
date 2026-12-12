import { toast } from '../ui/toast'
import { ao3Html, chapterToBbcode } from './formats'
import { readDocText } from './load'

/** Where copied markup is going: AO3's HTML tab, or a forum's message box. */
export type CopyKind = 'ao3' | 'bbcode'

const KINDS: Record<CopyKind, { render: (markdown: string) => string; done: string }> = {
  ao3: {
    render: ao3Html,
    done: 'Copied for AO3. Paste it into the HTML tab of the chapter text.',
  },
  bbcode: {
    render: chapterToBbcode,
    done: 'Copied as BBCode. Paste it into the forum’s message box.',
  },
}

/**
 * Copies a chapter or note as ready-to-paste markup.
 * The clipboard write starts immediately (with the text still loading) because
 * browsers only allow clipboard access right after a click or key press.
 * If the clipboard is unavailable, `onFallback` gets the markup to show instead.
 */
export async function copyMarkup(
  kind: CopyKind,
  docId: string,
  onFallback: (markup: string) => void,
): Promise<void> {
  const { render, done } = KINDS[kind]
  const markup = readDocText(docId).then(render)
  try {
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      const blob = markup.then((m) => new Blob([m], { type: 'text/plain' }))
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })])
    } else {
      await navigator.clipboard.writeText(await markup)
    }
    toast(done, 4000)
  } catch {
    onFallback(await markup)
  }
}
