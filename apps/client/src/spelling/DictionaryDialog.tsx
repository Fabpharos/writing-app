import { useMemo, useRef, useState } from 'react'
import { Dialog } from '../ui/Dialog'
import { addWord, removeWord, useDictionary } from './dictionaryStore'
import styles from './DictionaryDialog.module.css'

const SHOW_MAX = 200

export function DictionaryDialog({ onClose }: { onClose: () => void }) {
  const words = useDictionary((s) => s.words)
  const ready = useDictionary((s) => s.library !== null)
  const [query, setQuery] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const q = query.trim().toLocaleLowerCase()
  const matches = useMemo(() => {
    const filtered = q ? words.filter((w) => w.word.toLocaleLowerCase().includes(q)) : words
    // The writer's own words first; built-in ones after.
    return [...filtered.filter((w) => !w.builtIn), ...filtered.filter((w) => w.builtIn)]
  }, [words, q])
  const exact = words.some((w) => w.word.toLocaleLowerCase() === q)

  const add = () => {
    const word = query.trim()
    if (!word) return
    setMessage(addWord(word) ? `Added “${word}”.` : `“${word}” is already in your dictionary.`)
    setQuery('')
  }

  return (
    <Dialog title="Dictionary" onClose={onClose}>
      <p className={styles.hint}>
        Spellcheck skips these words. They sync to all your devices. Starts with every Pokémon name.
      </p>
      <form
        className={styles.addRow}
        onSubmit={(e) => {
          e.preventDefault()
          add()
        }}
      >
        <input
          ref={input}
          className={styles.input}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setMessage(null)
          }}
          placeholder="Search or add a word"
          aria-label="Search or add a word"
          spellCheck={false}
          data-autofocus
        />
        <button className={styles.add} type="submit" disabled={!ready || !q || exact}>
          Add
        </button>
      </form>
      <p className={styles.status} role="status">
        {message ?? `${words.length.toLocaleString()} words`}
      </p>
      <ul className={styles.list}>
        {matches.slice(0, SHOW_MAX).map((w) => (
          <li key={w.word} className={styles.item}>
            <span>{w.word}</span>
            {w.builtIn && <span className={styles.tag}>Built in</span>}
            <button
              className={styles.remove}
              onClick={() => {
                removeWord(w.word)
                setMessage(`Removed “${w.word}”.`)
                // The button is about to disappear; keep focus (and Escape) in the dialog.
                input.current?.focus()
              }}
              disabled={!ready}
              aria-label={`Remove ${w.word}`}
            >
              Remove
            </button>
          </li>
        ))}
        {matches.length === 0 && (
          <li className={styles.empty}>No matches. Press Enter to add it.</li>
        )}
        {matches.length > SHOW_MAX && (
          <li className={styles.empty}>
            {(matches.length - SHOW_MAX).toLocaleString()} more. Search to narrow the list.
          </li>
        )}
      </ul>
    </Dialog>
  )
}
