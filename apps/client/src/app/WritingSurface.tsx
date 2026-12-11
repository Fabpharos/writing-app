import { updateDoc, type DocEntry } from '@spanreed/model'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type * as Y from 'yjs'
import { docName } from '../data/docStore'
import { useYDoc } from '../data/hooks'
import { Editor } from '../editor/Editor'
import { SYNC_LABEL } from '../sync/AccountButton'
import { useSyncState } from '../sync/syncManager'
import { recordTypedWords } from '../goals/wordLog'
import { TodayCount } from '../goals/TodayCount'
import { useSession } from './uiStore'
import styles from './WritingSurface.module.css'

interface Props {
  projectDoc: Y.Doc
  entry: DocEntry
  /** 1-based chapter number, or 0 for notes. */
  chapterNumber: number
  projectWords: number
  /** Changes to a new value when the title should take focus (e.g. a new chapter). */
  focusTitle: number
}

export function WritingSurface({
  projectDoc,
  entry,
  chapterNumber,
  projectWords,
  focusTitle,
}: Props) {
  const content = useYDoc(docName.content(entry.id))
  const scroller = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLTextAreaElement>(null)
  const session = useSession()
  const [statusPinned, setStatusPinned] = useState(false)
  const syncState = useSyncState((s) => s.state)

  // A new chapter opens with its title selected, ready to type over.
  const [initialFocusTitle] = useState(focusTitle)
  const wantsTitleFocus = focusTitle > 0 && focusTitle === initialFocusTitle

  useEffect(() => {
    if (wantsTitleFocus) titleRef.current?.focus()
  }, [wantsTitleFocus])

  const onWordCount = useCallback(
    (words: number, fromElsewhere: boolean) => {
      updateDoc(projectDoc, entry.id, { words })
      const previous = useSession.getState().current[entry.id]
      if (!fromElsewhere && previous !== undefined) recordTypedWords(words - previous)
      session.record(entry.id, words, fromElsewhere)
    },
    [projectDoc, entry.id, session],
  )

  // Enter in the title moves to the text. If the editor hasn't appeared yet (a new
  // chapter still loading), it takes focus as soon as it does.
  const [editorFocusPending, setEditorFocusPending] = useState(false)
  const focusEditor = () => {
    const editor = scroller.current?.querySelector<HTMLElement>('.cm-content')
    if (editor) editor.focus()
    else setEditorFocusPending(true)
  }

  const kindLabel = entry.kind === 'chapter' ? `Chapter ${chapterNumber}` : 'Note'

  return (
    <div className={styles.scroller} ref={scroller}>
      <article className={styles.column}>
        <div className={styles.kicker}>{kindLabel}</div>
        <TitleField
          inputRef={titleRef}
          value={entry.title}
          placeholder={entry.kind === 'chapter' ? 'Untitled chapter' : 'Untitled note'}
          onChange={(title) => updateDoc(projectDoc, entry.id, { title })}
          onEnter={focusEditor}
        />
        {content?.ready ? (
          <Editor
            doc={content.doc}
            docId={entry.id}
            autoFocus={!wantsTitleFocus || editorFocusPending}
            onWordCount={onWordCount}
            placeholderText={entry.kind === 'chapter' ? 'Start writing…' : 'Jot it down…'}
          />
        ) : (
          <div className={styles.loading} aria-busy="true" />
        )}
      </article>

      <footer
        className={styles.status}
        data-pinned={statusPinned}
        onClick={() => setStatusPinned((p) => !p)}
        aria-live="polite"
      >
        <span>{entry.words.toLocaleString()} words</span>
        <Dot />
        <TodayCount />
        {entry.kind === 'chapter' && (
          <>
            <Dot />
            <span>{projectWords.toLocaleString()} in story</span>
          </>
        )}
        <span className={styles.saved}>
          <Dot />
          <span>{SYNC_LABEL[syncState]}</span>
        </span>
      </footer>
    </div>
  )
}

function Dot() {
  return <span className={styles.dot} aria-hidden="true" />
}

/**
 * Title field with local state, so typing never fights the Yjs round-trip.
 * Picks up changes from elsewhere (e.g. another device) while not focused.
 * A textarea so long titles wrap onto more lines instead of being cut off; it
 * grows to fit, and Enter still moves to the text rather than adding a line.
 */
function TitleField({
  inputRef,
  value,
  placeholder,
  onChange,
  onEnter,
}: {
  inputRef: RefObject<HTMLTextAreaElement | null>
  value: string
  placeholder: string
  onChange: (value: string) => void
  onEnter: () => void
}) {
  const [draft, setDraft] = useState(value)
  const [focused, setFocused] = useState(false)
  const shown = focused ? draft : value

  // Fit the height to the wrapped text, now and whenever the column width changes.
  useLayoutEffect(() => {
    const field = inputRef.current
    if (!field) return
    const fit = () => {
      field.style.height = 'auto'
      field.style.height = `${field.scrollHeight}px`
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(field.parentElement ?? field)
    return () => observer.disconnect()
  }, [inputRef, shown])

  return (
    <textarea
      ref={inputRef}
      className={styles.title}
      value={shown}
      rows={1}
      placeholder={placeholder}
      aria-label="Title"
      onFocus={(e) => {
        setDraft(value)
        setFocused(true)
        e.currentTarget.select()
      }}
      onBlur={() => setFocused(false)}
      onChange={(e) => {
        // A title is one line: pasted line breaks become spaces.
        const next = e.target.value.replace(/\s*[\r\n]+\s*/g, ' ')
        setDraft(next)
        onChange(next)
      }}
      onKeyDown={(e) => {
        const field = e.currentTarget
        const atEnd = field.selectionStart === field.value.length
        if (e.key === 'Enter' || (e.key === 'ArrowDown' && atEnd)) {
          e.preventDefault()
          onEnter()
        }
      }}
    />
  )
}
