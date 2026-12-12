import {
  createDoc,
  readProject,
  type DocEntry,
  type DocKind,
  type ProjectEntry,
  type ProjectSnapshot,
} from '@spanreed/model'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type * as Y from 'yjs'
import { docName } from '../data/docStore'
import { useDocValue, useYDoc } from '../data/hooks'
import { copyMarkup, type CopyKind } from '../export/copy'
import { CopyDialog } from '../export/CopyDialog'
import { StoryDetailsDialog } from '../details/StoryDetailsDialog'
import { GoalsDialog } from '../goals/GoalsDialog'
import { DictionaryDialog } from '../spelling/DictionaryDialog'
import { watchDictionary } from '../spelling/dictionaryStore'
import { addWordToDictionary } from '../spelling/spellcheck'
import { MirrorController } from '../mirror/MirrorController'
import { MirrorDialog } from '../mirror/MirrorDialog'
import { ExportDialog, type ExportTarget } from '../export/ExportDialog'
import { HistoryDialog } from '../history/HistoryDialog'
import { ToastHost } from '../ui/ToastHost'
import { createProject, deleteForever, markOpened, purgeExpiredTrash } from './actions'
import { DocActionsContext, type DocActions } from './docActions'
import styles from './App.module.css'
import { CommandPalette, type Command } from './CommandPalette'
import { KeyboardBar } from '../editor/KeyboardBar'
import { useActiveEditor } from '../editor/activeEditor'
import { useWritingModes } from '../editor/writingModes'
import { runOnEditor } from '../editor/activeEditor'
import { insertNote } from '../editor/commands'
import { openFind } from '../editor/findPanel'
import { UpdateToast } from './PwaPrompts'
import { isTauri, promptInstall, usePwa } from './pwa'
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

/** Not via runOnEditor: that refocuses the text, and the find field should keep focus. */
function findInEditor(withReplace: boolean): void {
  const view = useActiveEditor.getState().view
  if (view) openFind(view, withReplace)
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
  const writingModes = useWritingModes()

  const storedActive = ui.activeDocByProject[projectId]
  const visible = [...project.chapters, ...project.notes]
  const activeEntry =
    visible.find((d) => d.id === storedActive) ?? project.chapters[0] ?? project.notes[0]

  useEffect(() => {
    markOpened(library, projectId)
  }, [library, projectId])

  useEffect(() => watchDictionary(library), [library])

  // Trash older than 30 days is deleted for good when the project opens.
  useEffect(() => {
    if (doc) void purgeExpiredTrash(doc)
  }, [doc])

  const [dialog, setDialog] = useState<
    | { type: 'export'; docId?: string }
    | { type: 'details' }
    | { type: 'goals' }
    | { type: 'dictionary' }
    | { type: 'mirror' }
    | { type: 'history'; id: string }
    | { type: 'copy'; kind: CopyKind; markup: string }
    | null
  >(null)
  const actions = useMemo<DocActions>(() => {
    const copy = (kind: CopyKind, id: string) =>
      void copyMarkup(kind, id, (markup) => setDialog({ type: 'copy', kind, markup }))
    return {
      showHistory: (id) => setDialog({ type: 'history', id }),
      copyForAo3: (id) => copy('ao3', id),
      copyAsBbcode: (id) => copy('bbcode', id),
      openExport: () => setDialog({ type: 'export' }),
      exportDoc: (id) => setDialog({ type: 'export', docId: id }),
      openDetails: () => setDialog({ type: 'details' }),
      openGoals: () => setDialog({ type: 'goals' }),
      openMirror: () => setDialog({ type: 'mirror' }),
      deleteForever: (id) => {
        if (doc) void deleteForever(doc, id)
      },
      emptyTrash: () => {
        if (!doc) return
        for (const d of readProject(doc).trash) void deleteForever(doc, d.id)
      },
    }
  }, [doc])
  const historyEntry =
    dialog?.type === 'history'
      ? [...project.chapters, ...project.notes, ...project.trash].find((d) => d.id === dialog.id)
      : undefined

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
    {
      id: 'typewriter',
      label: writingModes.typewriter ? 'Turn off typewriter scrolling' : 'Typewriter scrolling',
      hint: 'Keep the current line centred',
      run: writingModes.toggleTypewriter,
    },
    {
      id: 'dim',
      label: writingModes.dimOthers ? 'Stop dimming other paragraphs' : 'Dim other paragraphs',
      run: writingModes.toggleDimOthers,
    },
    { id: 'theme', label: 'Change theme', run: theme.cycle },
    {
      id: 'note',
      label: 'Add a note',
      hint: 'Ctrl+Alt+M',
      run: () => setTimeout(() => runOnEditor(insertNote)),
    },
    {
      id: 'find',
      label: 'Find',
      hint: 'Ctrl+F',
      run: () => setTimeout(() => findInEditor(false)),
    },
    {
      id: 'replace',
      label: 'Find and replace',
      hint: 'Ctrl+H',
      run: () => setTimeout(() => findInEditor(true)),
    },
    { id: 'export', label: 'Export…', run: actions.openExport },
    { id: 'goals', label: 'Writing goal and streak', run: actions.openGoals },
    {
      id: 'add-word',
      label: 'Add word to dictionary',
      hint: 'Ctrl+Alt+D · the word at the cursor',
      run: () => setTimeout(() => runOnEditor(addWordToDictionary)),
    },
    { id: 'dictionary', label: 'Dictionary…', run: () => setDialog({ type: 'dictionary' }) },
    ...(isTauri ? [{ id: 'mirror', label: 'Mirror to folder…', run: actions.openMirror }] : []),
    {
      id: 'details',
      label: 'Story details',
      hint: 'Fandom, tags, summary',
      run: actions.openDetails,
    },
    ...(activeEntry
      ? [
          {
            id: 'history',
            label: 'Version history',
            group: activeEntry.title || undefined,
            run: () => actions.showHistory(activeEntry.id),
          },
        ]
      : []),
    ...(activeEntry
      ? [
          {
            id: 'export-doc',
            label: activeEntry.kind === 'note' ? 'Export this note…' : 'Export this chapter…',
            hint: 'Just the text, no headings',
            run: () => actions.exportDoc(activeEntry.id),
          },
        ]
      : []),
    ...(activeEntry?.kind === 'chapter'
      ? [
          {
            id: 'ao3',
            label: 'Copy chapter for AO3',
            run: () => actions.copyForAo3(activeEntry.id),
          },
          {
            id: 'bbcode',
            label: 'Copy chapter as BBCode',
            hint: 'For forum posts',
            run: () => actions.copyAsBbcode(activeEntry.id),
          },
        ]
      : []),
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
    <DocActionsContext.Provider value={actions}>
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
          <div
            className={styles.scrim}
            onClick={() => ui.setSidebarOpen(false)}
            aria-hidden="true"
          />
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
        {dialog?.type === 'export' && (
          <ExportDialog
            library={library}
            projectId={projectId}
            target={exportTarget(project, dialog.docId ?? activeEntry?.id)}
            chapterFirst={dialog.docId !== undefined}
            onClose={() => setDialog(null)}
          />
        )}
        {historyEntry && (
          <HistoryDialog
            projectId={projectId}
            entry={historyEntry}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog?.type === 'details' && doc && (
          <StoryDetailsDialog projectDoc={doc} onClose={() => setDialog(null)} />
        )}
        {dialog?.type === 'mirror' && (
          <MirrorDialog projectId={projectId} onClose={() => setDialog(null)} />
        )}
        <MirrorController
          projectId={projectId}
          projectDoc={doc}
          activeDocId={activeEntry?.id ?? null}
        />
        {dialog?.type === 'goals' && <GoalsDialog onClose={() => setDialog(null)} />}
        {dialog?.type === 'dictionary' && <DictionaryDialog onClose={() => setDialog(null)} />}
        {dialog?.type === 'copy' && (
          <CopyDialog kind={dialog.kind} markup={dialog.markup} onClose={() => setDialog(null)} />
        )}
        <ToastHost />
      </div>
    </DocActionsContext.Provider>
  )
}

/** The chapter or note to offer as "This chapter" in Export. */
function exportTarget(
  project: { chapters: DocEntry[]; notes: DocEntry[] },
  id: string | undefined,
): ExportTarget | null {
  if (!id) return null
  const index = project.chapters.findIndex((c) => c.id === id)
  const entry = index >= 0 ? project.chapters[index] : project.notes.find((n) => n.id === id)
  if (!entry) return null
  return {
    id: entry.id,
    title: entry.title,
    kind: entry.kind === 'note' ? 'note' : 'chapter',
    number: index + 1,
  }
}
