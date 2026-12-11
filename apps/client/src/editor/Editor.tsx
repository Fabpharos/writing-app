import { defaultKeymap, indentLess, insertNewlineAndIndent, insertTab } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { indentUnit } from '@codemirror/language'
import { Compartment, EditorState } from '@codemirror/state'
import { EditorView, keymap, placeholder } from '@codemirror/view'
import { countWords } from '@spanreed/model'
import { useEffect, useRef } from 'react'
import { yCollab, yUndoManagerKeymap } from 'y-codemirror.next'
import * as Y from 'yjs'
import { useActiveEditor } from './activeEditor'
import { watchForSnapshots } from './autoSnapshot'
import { insertNote, insertSceneBreak, toggleWrap } from './commands'
import { findAndReplace } from './findPanel'
import { readPosition, rememberPosition } from './lastPosition'
import { livePreview } from './livePreview'
import { addWordToDictionary, dictionaryExemptions } from '../spelling/spellcheck'
import { editorHighlighting, editorTheme } from './theme'
import { useWritingModes, writingModeExtensions } from './writingModes'

interface Props {
  /** The chapter/note Y.Doc. Its text lives in the "body" Y.Text. */
  doc: Y.Doc
  /** Used to file version-history snapshots. */
  docId: string
  placeholderText?: string
  autoFocus?: boolean
  /** `fromElsewhere` is true when the change since the last count came from sync, not typing. */
  onWordCount?: (words: number, fromElsewhere: boolean) => void
}

const WORD_COUNT_DELAY_MS = 400

/** Typewriter scrolling and paragraph dimming, swappable without rebuilding the editor. */
const modes = new Compartment()

export function Editor({
  doc,
  docId,
  placeholderText = 'Start writing…',
  autoFocus,
  onWordCount,
}: Props) {
  const host = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const typewriter = useWritingModes((s) => s.typewriter)
  const dimOthers = useWritingModes((s) => s.dimOthers)
  const onWordCountRef = useRef(onWordCount)
  useEffect(() => {
    onWordCountRef.current = onWordCount
  }, [onWordCount])

  useEffect(() => {
    const ytext = doc.getText('body')
    const undoManager = new Y.UndoManager(ytext, { captureTimeout: 600 })
    // Pick up where you left off in this document on this device.
    const lastPosition = readPosition(docId, ytext)

    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: ytext.toString(),
        selection: lastPosition
          ? { anchor: lastPosition.anchor, head: lastPosition.head }
          : undefined,
        extensions: [
          // Fiction-friendly Markdown: no setext headings (a "---" under a paragraph
          // stays a scene break) and no indented code blocks (indented prose stays prose).
          markdown({
            base: markdownLanguage,
            extensions: [{ remove: ['SetextHeading', 'IndentedCode'] }],
          }),
          yCollab(ytext, null, { undoManager }),
          keymap.of([
            { key: 'Mod-b', run: toggleWrap('**') },
            { key: 'Mod-i', run: toggleWrap('*') },
            { key: 'Mod-Shift-x', run: toggleWrap('~~') },
            { key: 'Mod-Enter', run: insertSceneBreak },
            { key: 'Mod-Alt-m', run: insertNote },
            { key: 'Mod-Alt-d', run: addWordToDictionary },
            { key: 'Enter', run: insertNewlineAndIndent },
            // Tab indents, like a word processor: a tab at the cursor, or every
            // selected line. Escape then Tab still moves focus out of the editor.
            { key: 'Tab', run: insertTab, shift: indentLess },
            ...yUndoManagerKeymap,
            ...defaultKeymap,
          ]),
          indentUnit.of('\t'),
          EditorView.lineWrapping,
          // Keep the caret clear of the phone keyboard bar and the status pill.
          EditorView.scrollMargins.of(() => ({ bottom: 96 })),
          EditorView.focusChangeEffect.of((_state, focused) => {
            useActiveEditor.setState({ focused })
            return null
          }),
          EditorView.contentAttributes.of({
            spellcheck: 'true',
            autocorrect: 'on',
            autocapitalize: 'sentences',
            'aria-label': 'Chapter text',
          }),
          placeholder(placeholderText),
          findAndReplace,
          rememberPosition(docId, ytext, lastPosition),
          livePreview,
          dictionaryExemptions,
          modes.of(writingModeExtensions(useWritingModes.getState())),
          editorTheme,
          editorHighlighting,
        ],
      }),
    })

    let timer: ReturnType<typeof setTimeout> | null = null
    let remoteSinceCount = false
    const report = () => {
      onWordCountRef.current?.(countWords(ytext.toString()), remoteSinceCount)
      remoteSinceCount = false
    }
    const scheduleCount = (event: Y.YTextEvent) => {
      // Edits applied from another device (via sync) aren't "local" transactions.
      if (!event.transaction.local) remoteSinceCount = true
      if (timer) clearTimeout(timer)
      timer = setTimeout(report, WORD_COUNT_DELAY_MS)
    }
    ytext.observe(scheduleCount)
    const stopSnapshots = watchForSnapshots(docId, ytext)
    report()

    viewRef.current = view
    useActiveEditor.setState({ view, focused: view.hasFocus })
    if (autoFocus) view.focus()

    return () => {
      if (timer) clearTimeout(timer)
      ytext.unobserve(scheduleCount)
      stopSnapshots()
      report()
      if (useActiveEditor.getState().view === view) {
        useActiveEditor.setState({ view: null, focused: false })
      }
      view.destroy()
      undoManager.destroy()
    }
    // Recreate the editor only when switching to a different document.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc])

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: modes.reconfigure(writingModeExtensions({ typewriter, dimOthers })),
    })
  }, [typewriter, dimOthers])

  return <div ref={host} className="editor-host" />
}
