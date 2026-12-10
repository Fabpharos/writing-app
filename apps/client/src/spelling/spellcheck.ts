import { RangeSetBuilder, StateEffect } from '@codemirror/state'
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view'
import { toast } from '../ui/toast'
import { addWord, useDictionary } from './dictionaryStore'
import { knownWordRanges, wordAt } from './words'

/*
 * Spellcheck itself is the browser's (or the OS's, in the desktop app). Web pages
 * can't add words to that dictionary, so instead words in the personal dictionary
 * are wrapped in spellcheck="false", which the checker skips.
 */

const known = Decoration.mark({ attributes: { spellcheck: 'false' } })
const dictionaryChanged = StateEffect.define<null>()

function build(view: EditorView): DecorationSet {
  const { keys } = useDictionary.getState()
  const builder = new RangeSetBuilder<Decoration>()
  for (const { from, to } of view.visibleRanges) {
    // Whole lines, so a word straddling the edge of the visible range is still seen.
    const start = view.state.doc.lineAt(from).from
    const end = view.state.doc.lineAt(to).to
    const text = view.state.sliceDoc(start, end)
    for (const [a, b] of knownWordRanges(text, keys)) builder.add(start + a, start + b, known)
  }
  return builder.finish()
}

export const dictionaryExemptions = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet
    private stop: () => void

    constructor(view: EditorView) {
      this.decorations = build(view)
      this.stop = useDictionary.subscribe((state, prev) => {
        if (state.keys !== prev.keys) {
          queueMicrotask(() => view.dispatch({ effects: dictionaryChanged.of(null) }))
        }
      })
    }

    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.viewportChanged ||
        update.transactions.some((tr) => tr.effects.some((e) => e.is(dictionaryChanged)))
      ) {
        this.decorations = build(update.view)
      }
    }

    destroy() {
      this.stop()
    }
  },
  { decorations: (plugin) => plugin.decorations },
)

/** The selection, if it's a short single line, else the word at the cursor. */
export function wordForDictionary(view: EditorView): string | null {
  const { state } = view
  const sel = state.selection.main
  if (!sel.empty) {
    const text = state.sliceDoc(sel.from, sel.to).trim()
    return text && text.length <= 60 && !text.includes('\n') ? text : null
  }
  const line = state.doc.lineAt(sel.head)
  return wordAt(line.text, sel.head - line.from)
}

/** Command (Ctrl+Alt+D): adds the selection or the word at the cursor, and says so. */
export function addWordToDictionary(view: EditorView): boolean {
  const word = wordForDictionary(view)
  if (!word) toast('Put the cursor on a word to add it')
  else if (addWord(word)) toast(`Added “${word}” to your dictionary`)
  else toast(`“${word}” is already in your dictionary`)
  return true
}
