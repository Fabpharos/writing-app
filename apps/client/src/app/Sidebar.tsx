import {
  CHAPTER_STATUSES,
  moveDoc,
  restoreDoc,
  setProjectTitle,
  trashDoc,
  updateDoc,
  updateProjectEntry,
  type ChapterStatus,
  type DocEntry,
  type DocKind,
  type ProjectEntry,
  type ProjectSnapshot,
} from '@spanreed/model'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type * as Y from 'yjs'
import { ChevronIcon, MoreIcon, NoteIcon, PlusIcon } from '../ui/icons'
import { AccountButton } from '../sync/AccountButton'
import { useDocActions } from './docActions'
import { IosInstallHint } from './PwaPrompts'
import { isTauri } from './pwa'
import { Menu, type MenuItem } from '../ui/Menu'
import styles from './Sidebar.module.css'

interface Props {
  library: Y.Doc
  projects: ProjectEntry[]
  projectId: string
  projectDoc: Y.Doc | null
  project: ProjectSnapshot
  activeId: string | null
  open: boolean
  onSelect: (id: string) => void
  onAdd: (kind: DocKind) => void
  onNewProject: () => void
  onOpenProject: (id: string) => void
}

const STATUS_LABEL: Record<ChapterStatus, string> = {
  idea: 'Idea',
  draft: 'Draft',
  revising: 'Revising',
  done: 'Done',
}

export function Sidebar(props: Props) {
  const { project, projectDoc, activeId, open, onSelect, onAdd } = props
  const [trashOpen, setTrashOpen] = useState(false)

  return (
    <nav className={styles.sidebar} data-open={open} aria-label="Project" inert={!open}>
      <div className={styles.inner}>
        <div className={styles.brand}>Spanreed</div>

        <ProjectSwitcher {...props} />

        <Section title="Chapters">
          <DocList
            kind="chapter"
            docs={project.chapters}
            projectDoc={projectDoc}
            activeId={activeId}
            onSelect={onSelect}
          />
          <button className={styles.add} onClick={() => onAdd('chapter')}>
            <PlusIcon width={16} height={16} /> New chapter
          </button>
        </Section>

        <Section title="Notes">
          <DocList
            kind="note"
            docs={project.notes}
            projectDoc={projectDoc}
            activeId={activeId}
            onSelect={onSelect}
          />
          <button className={styles.add} onClick={() => onAdd('note')}>
            <PlusIcon width={16} height={16} /> New note
          </button>
        </Section>

        {project.trash.length > 0 && (
          <section className={styles.section}>
            <button
              className={styles.sectionToggle}
              onClick={() => setTrashOpen((o) => !o)}
              aria-expanded={trashOpen}
            >
              <ChevronIcon
                width={14}
                height={14}
                data-open={trashOpen}
                className={styles.chevron}
              />
              Trash ({project.trash.length})
            </button>
            {trashOpen && <TrashList trash={project.trash} projectDoc={projectDoc} />}
          </section>
        )}

        <div className={styles.footer}>
          <IosInstallHint />
          <AccountButton />
        </div>
      </div>
    </nav>
  )
}

/**
 * Trashed chapters and notes. Deleting forever asks once, inline (the button turns
 * into a confirmation) rather than with a pop-up.
 */
function TrashList({ trash, projectDoc }: { trash: DocEntry[]; projectDoc: Y.Doc | null }) {
  const actions = useDocActions()
  const [confirming, setConfirming] = useState<string | null>(null)
  return (
    <div className={styles.list}>
      <p className={styles.trashNote}>Deleted for good after 30 days.</p>
      {trash.map((d) => (
        <div key={d.id} className={styles.trashItem}>
          <span className={styles.label}>{d.title || untitled(d.kind)}</span>
          {confirming === d.id ? (
            <>
              <button className={styles.danger} onClick={() => actions.deleteForever(d.id)}>
                Delete forever
              </button>
              <button className={styles.restore} onClick={() => setConfirming(null)}>
                Keep
              </button>
            </>
          ) : (
            <>
              <button
                className={styles.restore}
                onClick={() => projectDoc && restoreDoc(projectDoc, d.id)}
              >
                Restore
              </button>
              <button className={styles.restore} onClick={() => setConfirming(d.id)}>
                Delete
              </button>
            </>
          )}
        </div>
      ))}
      {trash.length > 1 &&
        (confirming === 'all' ? (
          <div className={styles.trashItem}>
            <span className={styles.label}>Delete all {trash.length} forever?</span>
            <button className={styles.danger} onClick={actions.emptyTrash}>
              Delete all
            </button>
            <button className={styles.restore} onClick={() => setConfirming(null)}>
              Keep
            </button>
          </div>
        ) : (
          <button className={styles.emptyTrash} onClick={() => setConfirming('all')}>
            Empty trash
          </button>
        ))}
    </div>
  )
}

function untitled(kind: DocKind) {
  return kind === 'chapter' ? 'Untitled chapter' : 'Untitled note'
}

function ProjectSwitcher({
  library,
  projects,
  projectId,
  projectDoc,
  project,
  onNewProject,
  onOpenProject,
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const anchor = useRef<HTMLButtonElement>(null)
  const actions = useDocActions()

  const rename = (title: string) => {
    setRenaming(false)
    const clean = title.trim() || 'Untitled story'
    if (projectDoc) setProjectTitle(projectDoc, clean)
    updateProjectEntry(library, projectId, { title: clean })
  }

  const items: MenuItem[] = [
    ...projects
      .filter((p) => p.id !== projectId)
      .map((p) => ({ label: p.title || 'Untitled story', onSelect: () => onOpenProject(p.id) })),
    ...(projects.length > 1 ? [{ separator: true } as const] : []),
    { label: 'Rename project', onSelect: () => setRenaming(true) },
    { label: 'New project', onSelect: onNewProject },
    { separator: true },
    { label: 'Story details…', onSelect: actions.openDetails },
    { label: 'Export…', onSelect: actions.openExport },
    ...(isTauri ? [{ label: 'Mirror to folder…', onSelect: actions.openMirror }] : []),
  ]

  if (renaming) {
    return (
      <InlineInput
        className={styles.projectRename}
        initial={project.title}
        label="Project title"
        onDone={rename}
        onCancel={() => setRenaming(false)}
      />
    )
  }

  return (
    <>
      <button
        ref={anchor}
        className={styles.project}
        onClick={() => setMenuOpen(true)}
        onDoubleClick={() => setRenaming(true)}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
      >
        <span className={styles.projectTitle}>{project.title || 'Untitled story'}</span>
        <span className={styles.projectMeta}>
          {project.chapters.length} {project.chapters.length === 1 ? 'chapter' : 'chapters'} ·{' '}
          {project.totalWords.toLocaleString()} words
        </span>
      </button>
      {menuOpen && <Menu anchor={anchor} items={items} onClose={() => setMenuOpen(false)} />}
    </>
  )
}

function DocList({
  kind,
  docs,
  projectDoc,
  activeId,
  onSelect,
}: {
  kind: DocKind
  docs: DocEntry[]
  projectDoc: Y.Doc | null
  activeId: string | null
  onSelect: (id: string) => void
}) {
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropIndex, setDropIndex] = useState<number | null>(null)

  const finishDrop = () => {
    if (projectDoc && dragId !== null && dropIndex !== null) {
      const from = docs.findIndex((d) => d.id === dragId)
      // Dropping below its own position: account for the item being removed first.
      moveDoc(projectDoc, dragId, dropIndex > from ? dropIndex - 1 : dropIndex)
    }
    setDragId(null)
    setDropIndex(null)
  }

  return (
    <div className={styles.list} onDragEnd={finishDrop}>
      {docs.map((d, i) => (
        <DocRow
          key={d.id}
          doc={d}
          index={i}
          count={docs.length}
          kind={kind}
          projectDoc={projectDoc}
          active={d.id === activeId}
          dropBefore={dropIndex === i && dragId !== d.id}
          dropAfter={dropIndex === docs.length && i === docs.length - 1}
          onSelect={() => onSelect(d.id)}
          onDragStart={() => setDragId(d.id)}
          onDragOver={(after) => dragId && setDropIndex(after ? i + 1 : i)}
          onDrop={finishDrop}
        />
      ))}
    </div>
  )
}

function DocRow({
  doc,
  index,
  count,
  kind,
  projectDoc,
  active,
  dropBefore,
  dropAfter,
  onSelect,
  onDragStart,
  onDragOver,
  onDrop,
}: {
  doc: DocEntry
  index: number
  count: number
  kind: DocKind
  projectDoc: Y.Doc | null
  active: boolean
  dropBefore: boolean
  dropAfter: boolean
  onSelect: () => void
  onDragStart: () => void
  onDragOver: (after: boolean) => void
  onDrop: () => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const moreRef = useRef<HTMLButtonElement>(null)
  const move = (to: number) => projectDoc && moveDoc(projectDoc, doc.id, to)
  const actions = useDocActions()

  const items: MenuItem[] = [
    ...(kind === 'chapter'
      ? CHAPTER_STATUSES.map((s) => ({
          label: STATUS_LABEL[s],
          checked: doc.status === s,
          onSelect: () => projectDoc && updateDoc(projectDoc, doc.id, { status: s }),
        }))
      : []),
    ...(kind === 'chapter' ? [{ separator: true } as const] : []),
    { label: 'Move up', disabled: index === 0, onSelect: () => move(index - 1) },
    { label: 'Move down', disabled: index === count - 1, onSelect: () => move(index + 1) },
    { separator: true },
    { label: 'Version history', onSelect: () => actions.showHistory(doc.id) },
    { label: 'Export…', onSelect: () => actions.exportDoc(doc.id) },
    ...(kind === 'chapter'
      ? [
          { label: 'Copy for AO3', onSelect: () => actions.copyForAo3(doc.id) },
          { label: 'Copy as BBCode', onSelect: () => actions.copyAsBbcode(doc.id) },
        ]
      : []),
    { separator: true },
    {
      label: 'Move to trash',
      danger: true,
      onSelect: () => projectDoc && trashDoc(projectDoc, doc.id),
    },
  ]

  return (
    <div
      className={styles.row}
      data-drop-before={dropBefore}
      data-drop-after={dropAfter}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', doc.title)
        onDragStart()
      }}
      onDragOver={(e) => {
        e.preventDefault()
        const rect = e.currentTarget.getBoundingClientRect()
        onDragOver(e.clientY > rect.top + rect.height / 2)
      }}
      onDrop={(e) => {
        e.preventDefault()
        onDrop()
      }}
    >
      <button
        className={styles.item}
        data-active={active}
        aria-current={active ? 'page' : undefined}
        onClick={onSelect}
        onKeyDown={(e) => {
          if (e.altKey && e.key === 'ArrowUp' && index > 0) {
            e.preventDefault()
            move(index - 1)
          } else if (e.altKey && e.key === 'ArrowDown' && index < count - 1) {
            e.preventDefault()
            move(index + 1)
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault()
          setMenuOpen(true)
        }}
      >
        {kind === 'chapter' ? (
          <span className={styles.index}>{index + 1}</span>
        ) : (
          <NoteIcon width={16} height={16} className={styles.noteIcon} />
        )}
        <span className={styles.label} data-untitled={!doc.title}>
          {doc.title || untitled(kind)}
        </span>
        {kind === 'chapter' && (
          <span
            className={styles.status}
            style={{ background: `var(--status-${doc.status})` }}
            title={STATUS_LABEL[doc.status]}
            aria-label={`Status: ${STATUS_LABEL[doc.status]}`}
          />
        )}
      </button>
      <button
        ref={moreRef}
        className={styles.more}
        aria-label={`Options for ${doc.title || untitled(kind)}`}
        aria-haspopup="menu"
        onClick={() => setMenuOpen(true)}
      >
        <MoreIcon width={16} height={16} />
      </button>
      {menuOpen && <Menu anchor={moreRef} items={items} onClose={() => setMenuOpen(false)} />}
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>{title}</h2>
      {children}
    </section>
  )
}

function InlineInput({
  initial,
  label,
  className,
  onDone,
  onCancel,
}: {
  initial: string
  label: string
  className?: string
  onDone: (value: string) => void
  onCancel: () => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  const settled = useRef(false)
  // Enter and the blur that follows unmounting must only commit once.
  const finish = (fn: () => void) => {
    if (settled.current) return
    settled.current = true
    fn()
  }
  useEffect(() => {
    ref.current?.select()
  }, [])
  return (
    <input
      ref={ref}
      className={className}
      defaultValue={initial}
      aria-label={label}
      onBlur={(e) => {
        const value = e.currentTarget.value
        finish(() => onDone(value))
      }}
      onKeyDown={(e) => {
        const value = e.currentTarget.value
        if (e.key === 'Enter') finish(() => onDone(value))
        if (e.key === 'Escape') finish(onCancel)
      }}
    />
  )
}
