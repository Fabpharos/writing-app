import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { projectTextFiles } from '../export/formats'
import { loadProjectForExport } from '../export/load'

/*
 * Desktop only: a live Markdown copy of a project in a folder the writer picks.
 * One-way (app → folder). The folder is chosen per project and remembered on
 * this computer.
 */

interface MirrorState {
  folders: Record<string, string>
  lastSync: Record<string, number>
  errors: Record<string, string>
  setFolder: (projectId: string, folder: string | null) => void
}

export const useMirror = create<MirrorState>()(
  persist(
    (set) => ({
      folders: {},
      lastSync: {},
      errors: {},
      setFolder: (projectId, folder) =>
        set((s) => {
          const folders = { ...s.folders }
          if (folder) folders[projectId] = folder
          else delete folders[projectId]
          const errors = { ...s.errors }
          delete errors[projectId]
          return { folders, errors }
        }),
    }),
    { name: 'spanreed:mirror', partialize: (s) => ({ folders: s.folders, lastSync: s.lastSync }) },
  ),
)

export async function pickFolder(): Promise<string | null> {
  const { open } = await import('@tauri-apps/plugin-dialog')
  const picked = await open({ directory: true, title: 'Choose a folder for the Markdown copy' })
  return typeof picked === 'string' ? picked : null
}

const running = new Set<string>()

/** Writes the project's current state to its mirror folder (if it has one). */
export async function mirrorNow(projectId: string): Promise<void> {
  const folder = useMirror.getState().folders[projectId]
  if (!folder || running.has(projectId)) return
  running.add(projectId)
  try {
    const project = await loadProjectForExport(projectId)
    const files = Object.entries(projectTextFiles(project, '', { timestamp: false })).map(
      ([path, contents]) => ({ path, contents }),
    )
    const { invoke } = await import('@tauri-apps/api/core')
    await invoke<number>('mirror_sync', { root: folder, files })
    useMirror.setState((s) => {
      const errors = { ...s.errors }
      delete errors[projectId]
      return { lastSync: { ...s.lastSync, [projectId]: Date.now() }, errors }
    })
  } catch (err) {
    useMirror.setState((s) => ({ errors: { ...s.errors, [projectId]: String(err) } }))
  } finally {
    running.delete(projectId)
  }
}
