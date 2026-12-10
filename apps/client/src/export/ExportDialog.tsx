import { useState } from 'react'
import type * as Y from 'yjs'
import { Dialog } from '../ui/Dialog'
import styles from './ExportDialog.module.css'
import {
  projectFiles,
  projectToDocx,
  projectToEpub,
  projectToHtml,
  projectToText,
  slug,
  zip,
} from './formats'
import { download, loadAllProjects, loadProjectForExport } from './load'

type Format = 'docx' | 'epub' | 'html' | 'txt' | 'md'

const FORMATS: { id: Format; label: string; hint: string }[] = [
  { id: 'docx', label: 'Word document', hint: '.docx · for editing, beta readers, or submitting' },
  { id: 'epub', label: 'E-book', hint: '.epub · read it on a phone, tablet or e-reader' },
  { id: 'html', label: 'Web page', hint: '.html · one page you can open in any browser' },
  { id: 'txt', label: 'Plain text', hint: '.txt · no formatting' },
  {
    id: 'md',
    label: 'Markdown files',
    hint: '.zip · every chapter and note as a file, your full backup',
  },
]

interface Props {
  library: Y.Doc
  projectId: string
  onClose: () => void
}

export function ExportDialog({ library, projectId, onClose }: Props) {
  const [format, setFormat] = useState<Format>('docx')
  const [everything, setEverything] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async () => {
    setBusy(true)
    setError(null)
    try {
      if (everything) {
        const projects = await loadAllProjects(library)
        const used = new Set<string>()
        const files = {}
        for (const p of projects) {
          let folder = slug(p.title, 'story')
          while (used.has(folder)) folder += '-2'
          used.add(folder)
          Object.assign(files, projectFiles(p, `${folder}/`))
        }
        const date = new Date().toISOString().slice(0, 10)
        download(zip(files), `spanreed-backup-${date}.zip`, 'application/zip')
      } else {
        const p = await loadProjectForExport(projectId)
        const name = slug(p.title, 'story')
        switch (format) {
          case 'docx':
            download(await projectToDocx(p), `${name}.docx`, '')
            break
          case 'epub':
            download(projectToEpub(p), `${name}.epub`, 'application/epub+zip')
            break
          case 'html':
            download(projectToHtml(p), `${name}.html`, 'text/html')
            break
          case 'txt':
            download(projectToText(p), `${name}.txt`, 'text/plain')
            break
          case 'md':
            download(zip(projectFiles(p, `${name}/`)), `${name}.zip`, 'application/zip')
            break
        }
      }
      onClose()
    } catch (err) {
      console.error(err)
      setError('The export didn’t work. Your writing is untouched; please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog title="Export" onClose={onClose}>
      <div className={styles.scope} role="radiogroup" aria-label="What to export">
        <button role="radio" aria-checked={!everything} onClick={() => setEverything(false)}>
          This story
        </button>
        <button role="radio" aria-checked={everything} onClick={() => setEverything(true)}>
          Everything (backup)
        </button>
      </div>

      {everything ? (
        <p className={styles.note}>
          Every project as Markdown files in one .zip: chapters, notes and their order. Open them in
          any text editor, no app needed.
        </p>
      ) : (
        <div className={styles.formats} role="radiogroup" aria-label="Format">
          {FORMATS.map((f) => (
            <button
              key={f.id}
              role="radio"
              aria-checked={format === f.id}
              className={styles.format}
              onClick={() => setFormat(f.id)}
            >
              <span className={styles.label}>{f.label}</span>
              <span className={styles.hint}>{f.hint}</span>
            </button>
          ))}
        </div>
      )}

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <button className={styles.primary} onClick={() => void run()} disabled={busy}>
        {busy ? 'Preparing…' : 'Download'}
      </button>
    </Dialog>
  )
}
