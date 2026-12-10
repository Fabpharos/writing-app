import { Dialog } from '../ui/Dialog'
import styles from '../export/ExportDialog.module.css'
import { mirrorNow, pickFolder, useMirror } from './mirror'

export function MirrorDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const folder = useMirror((s) => s.folders[projectId])
  const lastSync = useMirror((s) => s.lastSync[projectId])
  const error = useMirror((s) => s.errors[projectId])
  const setFolder = useMirror((s) => s.setFolder)

  const choose = async () => {
    const picked = await pickFolder()
    if (!picked) return
    setFolder(projectId, picked)
    await mirrorNow(projectId)
  }

  return (
    <Dialog title="Mirror to folder" onClose={onClose}>
      <p className={styles.note}>
        Keeps a Markdown copy of this story in a folder on this computer: one file per chapter and
        note, updated as you write. Handy for backups or other tools. Changes made in the folder
        aren’t read back into Spanreed.
      </p>
      {folder ? (
        <>
          <p className={styles.note}>
            <strong>Folder:</strong> {folder}
            <br />
            {lastSync
              ? `Last updated ${new Date(lastSync).toLocaleTimeString()}.`
              : 'Not written yet.'}
          </p>
          {error && (
            <p className={styles.error} role="alert">
              Couldn’t write to the folder: {error}
            </p>
          )}
          <button className={styles.primary} onClick={() => void choose()}>
            Choose a different folder
          </button>
          <button className={styles.format} onClick={() => setFolder(projectId, null)}>
            <span className={styles.label}>Stop mirroring</span>
            <span className={styles.hint}>The files already written stay where they are.</span>
          </button>
        </>
      ) : (
        <button className={styles.primary} onClick={() => void choose()}>
          Choose a folder
        </button>
      )}
    </Dialog>
  )
}
