import { useEffect, useRef } from 'react'
import { Dialog } from '../ui/Dialog'
import styles from './ExportDialog.module.css'

/** Shown when the clipboard can't be used: the AO3 HTML, selected and ready to copy. */
export function Ao3Dialog({ html, onClose }: { html: string; onClose: () => void }) {
  const area = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    area.current?.focus()
    area.current?.select()
  }, [])
  return (
    <Dialog title="Copy for AO3" onClose={onClose}>
      <p className={styles.note}>
        Press Ctrl+C (⌘C on a Mac) to copy, then paste into the <strong>HTML</strong> tab of AO3’s
        chapter text box.
      </p>
      <textarea ref={area} className={styles.code} readOnly value={html} rows={12} />
    </Dialog>
  )
}
