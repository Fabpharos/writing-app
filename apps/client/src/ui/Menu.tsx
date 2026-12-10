import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { CheckIcon } from './icons'
import styles from './Menu.module.css'

export type MenuItem =
  | {
      label: string
      onSelect: () => void
      checked?: boolean
      disabled?: boolean
      danger?: boolean
      separator?: undefined
    }
  | { separator: true }

interface Props {
  anchor: RefObject<HTMLElement | null>
  items: MenuItem[]
  onClose: () => void
}

/** A small popover menu anchored under an element. Arrow keys, Enter and Escape work. */
export function Menu({ anchor, items, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)

  useLayoutEffect(() => {
    if (!anchor.current || !ref.current) return
    const a = anchor.current.getBoundingClientRect()
    const m = ref.current.getBoundingClientRect()
    const top = a.bottom + 4 + m.height > window.innerHeight ? a.top - m.height - 4 : a.bottom + 4
    const left = Math.min(Math.max(8, a.left), window.innerWidth - m.width - 8)
    setPos({ top, left })
  }, [anchor])

  useEffect(() => {
    const first = ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')
    first?.focus()
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose()
    }
    window.addEventListener('pointerdown', onDown, true)
    return () => window.removeEventListener('pointerdown', onDown, true)
  }, [onClose])

  const onKeyDown = (e: KeyboardEvent) => {
    const buttons = [
      ...(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []),
    ]
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      buttons[(i + 1) % buttons.length]?.focus()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      buttons[(i - 1 + buttons.length) % buttons.length]?.focus()
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault()
      e.stopPropagation()
      onClose()
      anchor.current?.focus()
    }
  }

  return createPortal(
    <div
      ref={ref}
      role="menu"
      className={styles.menu}
      style={pos ? { top: pos.top, left: pos.left } : { visibility: 'hidden', top: 0, left: 0 }}
      onKeyDown={onKeyDown}
    >
      {items.map((item, i) =>
        item.separator ? (
          <div key={i} className={styles.separator} role="separator" />
        ) : (
          <button
            key={i}
            role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
            aria-checked={item.checked}
            className={styles.item}
            data-danger={item.danger}
            disabled={item.disabled}
            onClick={() => {
              onClose()
              item.onSelect()
            }}
          >
            <span className={styles.check}>
              {item.checked && <CheckIcon width={14} height={14} />}
            </span>
            {item.label}
          </button>
        ),
      )}
    </div>,
    document.body,
  )
}
