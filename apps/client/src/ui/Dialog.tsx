import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import styles from './Dialog.module.css'

interface Props {
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
}

/** Modal panel: Escape or a click outside closes it; focus moves inside on open. */
export function Dialog({ title, onClose, children, wide }: Props) {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const restore = document.activeElement as HTMLElement | null
    panel.current?.querySelector<HTMLElement>('[autofocus], button, input, [tabindex]')?.focus()
    return () => restore?.focus?.()
  }, [])

  return createPortal(
    <div className={styles.backdrop} onPointerDown={onClose}>
      <div
        ref={panel}
        className={styles.panel}
        data-wide={wide}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            onClose()
          }
        }}
      >
        <header className={styles.header}>
          <h2 className={styles.title}>{title}</h2>
          <button className={styles.close} onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>
        {children}
      </div>
    </div>,
    document.body,
  )
}
