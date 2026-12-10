import type { ProjectMeta } from '@spanreed/model'
import type { ReactNode } from 'react'
import { NoteIcon, PlusIcon } from '../ui/icons'
import styles from './Sidebar.module.css'

interface Props {
  project: ProjectMeta
  activeId: string
  onSelect: (id: string) => void
  open: boolean
}

export function Sidebar({ project, activeId, onSelect, open }: Props) {
  const chapters = project.chapterOrder.map((id) => project.docs[id]).filter((d) => d !== undefined)
  const notes = Object.values(project.docs).filter((d) => d.kind === 'note')

  return (
    <nav className={styles.sidebar} data-open={open} aria-label="Project" inert={!open}>
      <div className={styles.inner}>
        <div className={styles.brand}>Spanreed</div>

        <button className={styles.project}>
          <span className={styles.projectTitle}>{project.title}</span>
          <span className={styles.projectMeta}>{chapters.length} chapters</span>
        </button>

        <Section title="Chapters">
          {chapters.map((doc, i) => (
            <Item key={doc.id} active={doc.id === activeId} onClick={() => onSelect(doc.id)}>
              <span className={styles.index}>{i + 1}</span>
              <span className={styles.label}>{doc.title}</span>
              <span
                className={styles.status}
                style={{ background: `var(--status-${doc.status})` }}
                title={doc.status}
                aria-label={`Status: ${doc.status}`}
              />
            </Item>
          ))}
          <button className={styles.add}>
            <PlusIcon width={16} height={16} /> New chapter
          </button>
        </Section>

        <Section title="Notes">
          {notes.map((doc) => (
            <Item key={doc.id} active={doc.id === activeId} onClick={() => onSelect(doc.id)}>
              <NoteIcon width={16} height={16} className={styles.noteIcon} />
              <span className={styles.label}>{doc.title}</span>
            </Item>
          ))}
        </Section>
      </div>
    </nav>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>{title}</h2>
      <div className={styles.list}>{children}</div>
    </section>
  )
}

function Item({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      className={styles.item}
      data-active={active}
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
    >
      {children}
    </button>
  )
}
