import type { KeyBinding } from '@codemirror/view'
import { useEffect, useState, type ReactNode } from 'react'
import { yUndoManagerKeymap } from 'y-codemirror.next'
import { runOnEditor, useActiveEditor } from './activeEditor'
import { insertNote, insertSceneBreak, toggleWrap } from './commands'
import styles from './KeyboardBar.module.css'

// y-codemirror.next only exports undo/redo through its keymap.
const findRun = (key: string) =>
  (yUndoManagerKeymap as KeyBinding[]).find((b) => b.key === key)?.run ?? (() => false)
const undo = findRun('Mod-z')
const redo = findRun('Mod-y')

/**
 * How far the on-screen keyboard pushes into the layout. Chrome on Android resizes
 * the page itself (see `interactive-widget` in index.html); iOS Safari doesn't, so
 * measure the visual viewport instead.
 */
function useKeyboardInset(): number {
  const [inset, setInset] = useState(0)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const update = () => setInset(Math.max(0, window.innerHeight - vv.height - vv.offsetTop))
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    update()
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [])
  return inset
}

/** Formatting row above the phone keyboard while writing. */
export function KeyboardBar() {
  const focused = useActiveEditor((s) => s.focused)
  const inset = useKeyboardInset()
  if (!focused) return null

  return (
    <div className={styles.bar} style={{ bottom: inset }} role="toolbar" aria-label="Formatting">
      <Key label="Italic" onPress={() => runOnEditor(toggleWrap('*'))}>
        <em>I</em>
      </Key>
      <Key label="Bold" onPress={() => runOnEditor(toggleWrap('**'))}>
        <strong>B</strong>
      </Key>
      <Key label="Scene break" onPress={() => runOnEditor(insertSceneBreak)}>
        ⁂
      </Key>
      <Key label="Add note" onPress={() => runOnEditor(insertNote)}>
        <span className={styles.done}>Note</span>
      </Key>
      <span className={styles.spacer} />
      <Key label="Undo" onPress={() => runOnEditor(undo)}>
        ↶
      </Key>
      <Key label="Redo" onPress={() => runOnEditor(redo)}>
        ↷
      </Key>
      <Key label="Done" onPress={() => useActiveEditor.getState().view?.contentDOM.blur()}>
        <span className={styles.done}>Done</span>
      </Key>
    </div>
  )
}

function Key({
  label,
  onPress,
  children,
}: {
  label: string
  onPress: () => void
  children: ReactNode
}) {
  return (
    <button
      className={styles.key}
      aria-label={label}
      // Keep focus (and the keyboard) in the editor.
      onPointerDown={(e) => e.preventDefault()}
      onClick={onPress}
    >
      {children}
    </button>
  )
}
