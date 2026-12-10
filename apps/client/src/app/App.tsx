import { listProjects, type ProjectEntry } from '@spanreed/model'
import { useEffect, useState } from 'react'
import { docName, requestPersistentStorage } from '../data/docStore'
import { useDocValue, useYDoc } from '../data/hooks'
import { ensureFirstProject } from './actions'
import { refreshAccount } from '../sync/account'
import { ResetPasswordScreen } from '../sync/ResetPasswordScreen'
import { SyncController } from '../sync/SyncController'
import { toast } from '../ui/toast'
import { ProjectView } from './ProjectView'
import { useUi } from './uiStore'

const NO_PROJECTS: ProjectEntry[] = []

export function App() {
  if (window.location.pathname === '/reset-password') return <ResetPasswordScreen />
  return <WritingApp />
}

function WritingApp() {
  const library = useYDoc(docName.library)
  const projects = useDocValue(library?.doc, listProjects, NO_PROJECTS)
  const activeProjectId = useUi((s) => s.activeProjectId)
  const openProject = useUi((s) => s.openProject)
  const [bootError, setBootError] = useState<string | null>(null)

  useEffect(() => {
    void requestPersistentStorage()
    void refreshAccount()
    // Back from the emailed confirmation link.
    const params = new URLSearchParams(window.location.search)
    if (params.has('email-verified')) {
      window.history.replaceState(null, '', '/')
      setTimeout(() => toast('Email confirmed. Thanks!'), 500)
    }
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
