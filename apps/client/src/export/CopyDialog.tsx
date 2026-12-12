import { useEffect, useRef } from 'react'
import { Dialog } from '../ui/Dialog'
import type { CopyKind } from './copy'
import styles from './ExportDialog.module.css'

interface Props {
  kind: CopyKind
  markup: string
  onClose: () => void
}

/** Shown when the clipboard can't be used: the markup, selected and ready to copy. */
export function CopyDialog({ kind, markup, onClose }: Props) {
  const area = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    area.current?.focus()
    area.current?.select()
  }, [])
  return (
    <Dialog title={kind === 'ao3' ? 'Copy for AO3' : 'Copy as BBCode'} onClose={onClose}>
      <p className={styles.note}>
        Press Ctrl+C (⌘C on a Mac) to copy, then paste into{' '}
        {kind === 'ao3' ? (
          <>
            the <strong>HTML</strong> tab of AO3’s chapter text box.
          </>
        ) : (
          'the forum’s message box.'
        )}
      </p>
      <textarea ref={area} className={styles.code} readOnly value={markup} rows={12} />
    </Dialog>
  )
}
