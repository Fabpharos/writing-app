import {
  createDoc,
  readProject,
  type DocKind,
  type ProjectEntry,
  type ProjectSnapshot,
} from '@spanreed/model'
import { useCallback, useEffect, useState } from 'react'
import type * as Y from 'yjs'
import { docName } from '../data/docStore'
import { useDocValue, useYDoc } from '../data/hooks'
import { createProject, markOpened } from './actions'
import styles from './App.module.css'
import { CommandPalette, type Command } from './CommandPalette'
import { KeyboardBar } from '../editor/KeyboardBar'
import { useActiveEditor } from '../editor/activeEditor'
import { UpdateToast } from './PwaPrompts'
import { promptInstall, usePwa } from './pwa'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { useUi } from './uiStore'
import { useMediaQuery } from './useMediaQuery'
import { useTheme } from './useTheme'
import { WritingSurface } from './WritingSurface'

interface Props {
  library: Y.Doc
  projects: ProjectEntry[]
  projectId: string
}

const EMPTY: ProjectSnapshot = { title: '', chapters: [], notes: [], trash: [], totalWords: 0 }

export function ProjectView({ library, projects, projectId }: Props) {
  const projectDoc = useYDoc(docName.project(projectId))
  const doc = projectDoc?.ready ? projectDoc.doc : null
  const project = useDocValue(doc, readProject, EMPTY)

  const ui = useUi()
  const theme = useTheme()
  const isNarrow = useMediaQuery('(max-width: 767px)')
  const [titleFocusKey, setTitleFocusKey] = useState(0)
  const canInstall = usePwa((s) => s.installEvent !== null)
  const writing = useActiveEditor((s) => s.focused)

  const storedActive = ui.activeDocByProject[projectId]
  const visible = [...project.chapters, ...project.notes]
  const activeEntry =
    visible.find((d) => d.id === storedActive) ?? project.chapters[0] ?? project.notes[0]

  useEffect(() => {
    markOpened(library, projectId)
  }, [library, projectId])

  // On phones the sidebar is an overlay: close it when the window narrows.
  useEffect(() => {
    const mql = window.matchMedia('(max-width: 767px)')
    const onChange = (e: MediaQueryListEvent) => {
      if (e.matches) useUi.getState().setSidebarOpen(false)
    }
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [])

  const select = useCallback(
    (id: string) => {
      ui.openDoc(projectId, id)
      if (isNarrow) ui.setSidebarOpen(false)
    },
    [ui, projectId, isNarrow],
  )

  const addDoc = useCallback(
    (kind: DocKind) => {
      if (!doc) return
      const after =
        kind === 'chapter' && activeEntry?.kind === 'chapter' ? activeEntry.id : undefined
      const id = createDoc(doc, { kind, after })
      select(id)
      setTitleFocusKey((k) => k + 1)
    },
    [doc, activeEntry, select],
  )

  const newProject = useCallback(async () => {
    const id = await createProject(library)
    ui.openProject(id)
  }, [library, ui])

  // Global shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key === '\\') {
        e.preventDefault()
        ui.toggleSidebar()
      } else if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        ui.setPaletteOpen(!ui.paletteOpen)
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        ui.setFocusMode(!ui.focusMode)
      } else if (mod && e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        addDoc('chapter')
      } else if (e.key === 'Escape') {
        if (ui.focusMode) ui.setFocusMode(false)
        else if (isNarrow && ui.sidebarOpen) ui.setSidebarOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ui, addDoc, isNarrow])

  const commands: Command[] = [
    { id: 'new-chapter', label: 'New chapter', hint: 'Ctrl+Alt+N', run: () => addDoc('chapter') },
    { id: 'new-note', label: 'New note', run: () => addDoc('note') },
    {
      id: 'focus',
      label: ui.focusMode ? 'Leave focus mode' : 'Focus mode',
      hint: 'Ctrl+Shift+F',
      run: () => ui.setFocusMode(!ui.focusMode),
    },
    { id: 'sidebar', label: 'Toggle sidebar', hint: 'Ctrl+\\', run: ui.toggleSidebar },
    { id: 'theme', label: 'Change theme', run: theme.cycle },
    { id: 'new-project', label: 'New project', run: () => void newProject() },
    ...(canInstall
      ? [{ id: 'install', label: 'Install Spanreed as an app', run: () => void promptInstall() }]
      : []),
    ...project.chapters.map((c, i) => ({
      id: `go-${c.id}`,
      label: c.title || 'Untitled chapter',
      group: `Chapter ${i + 1}`,
      run: () => select(c.id),
    })),
    ...project.notes.map((n) => ({
      id: `go-${n.id}`,
      label: n.title || 'Untitled note',
      group: 'Note',
      run: () => select(n.id),
    })),
    ...projects
      .filter((p) => p.id !== projectId)
      .map((p) => ({
        id: `project-${p.id}`,
        label: p.title || 'Untitled story',
        group: 'Switch project',
        run: () => ui.openProject(p.id),
      })),
  ]

  const sidebarOpen = ui.sidebarOpen && !ui.focusMode

  return (
    <div
      className={styles.shell}
      data-layout={isNarrow ? 'narrow' : 'wide'}
      data-focus={ui.focusMode}
      data-writing={writing}
    >
      <Sidebar
        library={library}
        projects={projects}
        projectId={projectId}
        projectDoc={doc}
        project={project}
        activeId={activeEntry?.id ?? null}
        open={sidebarOpen}
        onSelect={select}
        onAdd={addDoc}
        onNewProject={() => void newProject()}
        onOpenProject={ui.openProject}
      />
      {isNarrow && sidebarOpen && (
        <div className={styles.scrim} onClick={() => ui.setSidebarOpen(false)} aria-hidden="true" />
      )}
      <main className={styles.main}>
        <TopBar
          title={
            activeEntry?.title ||
            (activeEntry?.kind === 'note' ? 'Untitled note' : 'Untitled chapter')
          }
          sidebarOpen={sidebarOpen}
          onToggleSidebar={ui.toggleSidebar}
          themeChoice={theme.choice}
          onCycleTheme={theme.cycle}
          onOpenPalette={() => ui.setPaletteOpen(true)}
        />
        {doc && activeEntry ? (
          <WritingSurface
            key={activeEntry.id}
            projectDoc={doc}
            entry={activeEntry}
            chapterNumber={project.chapters.findIndex((c) => c.id === activeEntry.id) + 1}
            projectWords={project.totalWords}
            focusTitle={titleFocusKey}
          />
        ) : (
          doc && (
            <div className={styles.empty}>
              <p>This project is empty.</p>
              <button className={styles.emptyButton} onClick={() => addDoc('chapter')}>
                Start a chapter
              </button>
            </div>
          )
        )}
      </main>
      <UpdateToast />
      {isNarrow && <KeyboardBar />}
      {ui.paletteOpen && (
        <CommandPalette commands={commands} onClose={() => ui.setPaletteOpen(false)} />
      )}
    </div>
  )
}
