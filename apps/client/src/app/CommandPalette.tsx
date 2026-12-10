import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import styles from './CommandPalette.module.css'

export interface Command {
  id: string
  label: string
  group?: string
  hint?: string
  run: () => void
}

interface Props {
  commands: Command[]
  onClose: () => void
}

/** Scores how well `query` matches `text`: all query characters in order, bonus for word starts. */
export function fuzzyScore(query: string, text: string): number {
  const q = query.toLowerCase().trim()
  if (!q) return 1
  const t = text.toLowerCase()
  if (t.includes(q)) return 100 - t.indexOf(q)
  let score = 0
  let ti = 0
  for (const ch of q) {
    if (ch === ' ') continue
    const found = t.indexOf(ch, ti)
    if (found < 0) return 0
    score += found === 0 || t[found - 1] === ' ' ? 3 : 1
    ti = found + 1
  }
  return score
}

export function CommandPalette({ commands, onClose }: Props) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  const results = useMemo(() => {
    return commands
      .map((c) => ({ c, score: fuzzyScore(query, `${c.label} ${c.group ?? ''}`) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => (query ? b.score - a.score : 0))
      .map((r) => r.c)
  }, [commands, query])

  const current = Math.min(selected, Math.max(0, results.length - 1))

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${current}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [current])

  const run = (c: Command | undefined) => {
    if (!c) return
    onClose()
    c.run()
  }

  return createPortal(
    <div className={styles.backdrop} onPointerDown={onClose}>
      <div
        className={styles.palette}
        role="dialog"
        aria-label="Command palette"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <input
          className={styles.input}
          autoFocus
          placeholder="Type a command or chapter…"
          value={query}
          aria-controls="palette-results"
          aria-activedescendant={results[current] ? `cmd-${results[current].id}` : undefined}
          onChange={(e) => {
            setQuery(e.target.value)
            setSelected(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setSelected((current + 1) % Math.max(1, results.length))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setSelected((current - 1 + results.length) % Math.max(1, results.length))
            } else if (e.key === 'Enter') {
              e.preventDefault()
              run(results[current])
            } else if (e.key === 'Escape') {
              e.preventDefault()
              e.stopPropagation()
              onClose()
            }
          }}
        />
        <div className={styles.results} id="palette-results" role="listbox" ref={listRef}>
          {results.length === 0 && <div className={styles.empty}>No matches</div>}
          {results.map((c, i) => (
            <div
              key={c.id}
              id={`cmd-${c.id}`}
              data-index={i}
              role="option"
              aria-selected={i === current}
              className={styles.result}
              onPointerMove={() => setSelected(i)}
              onClick={() => run(c)}
            >
              <span className={styles.label}>{c.label}</span>
              {c.group && <span className={styles.group}>{c.group}</span>}
              {c.hint && <kbd className={styles.hint}>{c.hint}</kbd>}
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  )
}
