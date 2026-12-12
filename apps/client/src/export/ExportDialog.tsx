import { useState } from 'react'
import type * as Y from 'yjs'
import { useDocActions } from '../app/docActions'
import { useUi } from '../app/uiStore'
import { Dialog } from '../ui/Dialog'
import { chapterToRtf, projectToRtf } from './rtf'
import styles from './ExportDialog.module.css'
import {
  chapterToDocx,
  chapterToHtml,
  chapterToText,
  projectFiles,
  projectToDocx,
  projectToEpub,
  projectToHtml,
  projectToText,
  slug,
  zip,
} from './formats'
import { download, loadAllProjects, loadProjectForExport, readDocText } from './load'

type Format = 'docx' | 'rtf' | 'epub' | 'html' | 'txt' | 'md' | 'bbcode'
type Scope = 'chapter' | 'story' | 'everything'

/** The chapter or note that "This chapter" exports. */
export interface ExportTarget {
  id: string
  title: string
  kind: 'chapter' | 'note'
  /** 1-based chapter number, for the file name of an untitled chapter. */
  number: number
}

const FORMATS: { id: Format; label: string; hint: string }[] = [
  { id: 'docx', label: 'Word document', hint: '.docx · for editing, beta readers, or submitting' },
  { id: 'rtf', label: 'Rich Text', hint: '.rtf · opens in almost any word processor' },
  { id: 'epub', label: 'E-book', hint: '.epub · read it on a phone, tablet or e-reader' },
  { id: 'html', label: 'Web page', hint: '.html · one page you can open in any browser' },
  { id: 'txt', label: 'Plain text', hint: '.txt · no formatting' },
  {
    id: 'md',
    label: 'Markdown files',
    hint: '.zip · every chapter and note as a file, your full backup',
  },
]

/**
 * For a single chapter: same choices minus the e-book, the Markdown is one file, and
 * BBCode, which is copied for pasting rather than downloaded.
 */
const CHAPTER_FORMATS: typeof FORMATS = [
  ...FORMATS.filter((f) => f.id !== 'epub' && f.id !== 'md'),
  { id: 'md', label: 'Markdown', hint: '.md · the text exactly as written, notes included' },
  { id: 'bbcode', label: 'Copy as BBCode', hint: 'for pasting into a forum post or message' },
]

interface Props {
  library: Y.Doc
  projectId: string
  /** The open (or chosen) chapter or note, offered as "This chapter". */
  target?: ExportTarget | null
  /** Start on "This chapter" (when opened from a chapter's menu). */
  chapterFirst?: boolean
  onClose: () => void
}

export function ExportDialog({ library, projectId, target, chapterFirst, onClose }: Props) {
  const [format, setFormat] = useState<Format>('docx')
  const [scope, setScope] = useState<Scope>(target && chapterFirst ? 'chapter' : 'story')
  const everything = scope === 'everything'
  const formats = scope === 'chapter' ? CHAPTER_FORMATS : FORMATS
  const chosen = formats.some((f) => f.id === format) ? format : 'docx'
  const targetLabel = target?.kind === 'note' ? 'This note' : 'This chapter'
  const copies = scope === 'chapter' && chosen === 'bbcode'
  const { copyAsBbcode } = useDocActions()
  const hasParagraphStyle = !everything && (chosen === 'docx' || chosen === 'rtf')
  const paragraphs = useUi((s) => s.exportParagraphs)
  const setParagraphs = useUi((s) => s.setExportParagraphs)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async () => {
    if (copies && target) {
      onClose()
      copyAsBbcode(target.id)
      return
    }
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
      } else if (scope === 'chapter' && target) {
        // Just the text: no story title, chapter title or headings in the file.
        const markdown = await readDocText(target.id)
        const title =
          target.title.trim() ||
          (target.kind === 'chapter' ? `Chapter ${target.number}` : 'Untitled note')
        const name = slug(title, target.kind)
        switch (chosen) {
          case 'docx':
            download(await chapterToDocx(title, markdown, paragraphs), `${name}.docx`, '')
            break
          case 'rtf':
            download(chapterToRtf(title, markdown, paragraphs), `${name}.rtf`, 'application/rtf')
            break
          case 'html':
            download(chapterToHtml(title, markdown), `${name}.html`, 'text/html')
            break
          case 'txt':
            download(chapterToText(markdown), `${name}.txt`, 'text/plain')
            break
          case 'md':
            download(markdown, `${name}.md`, 'text/markdown')
            break
        }
      } else {
        const p = await loadProjectForExport(projectId)
        const name = slug(p.title, 'story')
        switch (chosen) {
          case 'docx':
            download(await projectToDocx(p, paragraphs), `${name}.docx`, '')
            break
          case 'rtf':
            download(projectToRtf(p, paragraphs), `${name}.rtf`, 'application/rtf')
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
        {target && (
          <button
            role="radio"
            aria-checked={scope === 'chapter'}
            onClick={() => setScope('chapter')}
          >
            {targetLabel}
          </button>
        )}
        <button role="radio" aria-checked={scope === 'story'} onClick={() => setScope('story')}>
          This story
        </button>
        <button role="radio" aria-checked={everything} onClick={() => setScope('everything')}>
          Everything
        </button>
      </div>

      {everything ? (
        <p className={styles.note}>
          A backup of every project as Markdown files in one .zip: chapters, notes and their order.
          Open them in any text editor, no app needed.
        </p>
      ) : (
        <div className={styles.formats} role="radiogroup" aria-label="Format">
          {scope === 'chapter' && (
            <p className={styles.note}>
              Just the text of “{target?.title.trim() || targetLabel.toLowerCase()}”, with no story
              title or chapter heading.
            </p>
          )}
          {formats.map((f) => (
            <button
              key={f.id}
              role="radio"
              aria-checked={chosen === f.id}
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

      <div className={styles.footer}>
        {hasParagraphStyle && (
          <div className={styles.option}>
            <span id="export-paragraphs" className={styles.hint}>
              Paragraphs
            </span>
            <div className={styles.scope} role="radiogroup" aria-labelledby="export-paragraphs">
              <button
                role="radio"
                aria-checked={paragraphs === 'indented'}
                onClick={() => setParagraphs('indented')}
              >
                Indented
              </button>
              <button
                role="radio"
                aria-checked={paragraphs === 'spaced'}
                onClick={() => setParagraphs('spaced')}
              >
                Spaced apart
              </button>
            </div>
          </div>
        )}
        <button className={styles.primary} onClick={() => void run()} disabled={busy}>
          {busy ? 'Preparing…' : copies ? 'Copy' : 'Download'}
        </button>
      </div>
    </Dialog>
  )
}
