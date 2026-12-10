import { countWords } from '@spanreed/model'
import { Fragment, useMemo } from 'react'
import styles from './WritingSurface.module.css'

interface Props {
  title: string
  text: string
}

/**
 * Phase 0 stand-in for the editor: renders Markdown-ish prose read-only so the
 * typography and layout can be judged. Replaced by CodeMirror + Yjs in Phase 1.
 */
export function WritingSurface({ title, text }: Props) {
  const blocks = useMemo(() => text.split(/\n{2,}/), [text])
  const words = useMemo(() => countWords(text), [text])

  return (
    <div className={styles.scroller}>
      <article className={styles.column}>
        <h1 className={styles.title}>{title}</h1>
        {blocks.map((block, i) =>
          block.trim() === '***' ? (
            <div key={i} className={styles.sceneBreak} role="separator" aria-label="Scene break">
              ⁂
            </div>
          ) : (
            <p key={i} className={styles.paragraph}>
              <Inline text={block} />
            </p>
          ),
        )}
      </article>

      <footer className={styles.status} aria-live="polite">
        <span>{words.toLocaleString()} words</span>
        <span className={styles.dot} aria-hidden="true" />
        <span>Saved on this device</span>
      </footer>
    </div>
  )
}

/** Renders *italic* and **bold** spans. Enough for the mock; CodeMirror takes over later. */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g)
  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith('**') && part.endsWith('**'))
          return <strong key={i}>{part.slice(2, -2)}</strong>
        if (part.startsWith('*') && part.endsWith('*') && part.length > 1)
          return <em key={i}>{part.slice(1, -1)}</em>
        return <Fragment key={i}>{part}</Fragment>
      })}
    </>
  )
}
