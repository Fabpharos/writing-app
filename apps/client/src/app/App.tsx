import { listProjects, type ProjectEntry } from '@spanreed/model'
import { useEffect, useState } from 'react'
import { docName, requestPersistentStorage } from '../data/docStore'
import { useDocValue, useYDoc } from '../data/hooks'
import { ensureFirstProject } from './actions'
import { SyncController } from '../sync/SyncController'
import { ProjectView } from './ProjectView'
import { useUi } from './uiStore'

const NO_PROJECTS: ProjectEntry[] = []

export function App() {
  const library = useYDoc(docName.library)
  const projects = useDocValue(library?.doc, listProjects, NO_PROJECTS)
  const activeProjectId = useUi((s) => s.activeProjectId)
  const openProject = useUi((s) => s.openProject)
  const [bootError, setBootError] = useState<string | null>(null)

  useEffect(() => {
    void requestPersistentStorage()
  }, [])

  // First launch (or the active project is gone): pick or create a project.
  useEffect(() => {
    if (!library?.ready) return
    if (activeProjectId && projects.some((p) => p.id === activeProjectId)) return
    ensureFirstProject(library.doc)
      .then(openProject)
      .catch((err: unknown) => setBootError(String(err)))
  }, [library, projects, activeProjectId, openProject])

  if (bootError) {
    return <p style={{ padding: 32 }}>Spanreed couldn’t open its local storage: {bootError}</p>
  }
  const ready = library?.ready && activeProjectId && projects.some((p) => p.id === activeProjectId)
  if (!ready) return null

  return (
    <>
      <SyncController />
      <ProjectView
        key={activeProjectId}
        library={library.doc}
        projects={projects}
        projectId={activeProjectId}
      />
    </>
  )
}
