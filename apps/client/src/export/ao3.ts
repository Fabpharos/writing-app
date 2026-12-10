import { toast } from '../ui/toast'
import { ao3Html } from './formats'
import { readDocText } from './load'

/**
 * Copies a chapter as AO3-ready HTML, for the "HTML" tab of AO3's chapter editor.
 * The clipboard write starts immediately (with the text still loading) because
 * browsers only allow clipboard access right after a click or key press.
 * If the clipboard is unavailable, `onFallback` gets the HTML to show instead.
 */
export async function copyForAo3(docId: string, onFallback: (html: string) => void): Promise<void> {
  const htmlPromise = readDocText(docId).then(ao3Html)
  try {
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      const blob = htmlPromise.then((h) => new Blob([h], { type: 'text/plain' }))
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })])
    } else {
      await navigator.clipboard.writeText(await htmlPromise)
    }
    toast('Copied for AO3. Paste it into the HTML tab of the chapter text.', 4000)
  } catch {
    onFallback(await htmlPromise)
  }
}
