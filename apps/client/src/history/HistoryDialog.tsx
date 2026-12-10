import { countWords, type DocEntry } from '@spanreed/model'
import { diffWordsWithSpace } from 'diff'
import { useEffect, useMemo, useState } from 'react'
import { listSnapshots, type Snapshot } from '../data/history'
import { listServerSnapshots, loadServerSnapshot } from '../data/serverHistory'
import { Dialog } from '../ui/Dialog'
import { toast } from '../ui/toast'
import styles from './HistoryDialog.module.css'
import { currentText, restoreVersion } from './restore'

interface Version {
  key: string
  at: number
  source: 'device' | 'server'
  reason?: Snapshot['reason']
  /** Loaded lazily for server versions. */
  text?: string
}

const REASON: Record<Snapshot['reason'], string> = {
  opened: 'Before editing',
  autosave: 'While writing',
  closed: 'After editing',
  'before-restore': 'Before a restore',
}

interface Props {
  projectId: string
  entry: DocEntry
  onClose: () => void
}

export function HistoryDialog({ projectId, entry, onClose }: Props) {
  const [versions, setVersions] = useState<Version[] | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [now, setNow] = useState<string>('')
  const [view, setView] = useState<'changes' | 'text'>('changes')
  const [confirming, setConfirming] = useState(false)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const [local, server, current] = await Promise.all([
        listSnapshots(entry.id),
        listServerSnapshots(projectId, entry.id),
        currentText(entry.id),
      ])
      if (cancelled) return
      const all: Version[] = [
        ...local.map((s) => ({
          key: `d${s.at}`,
          at: s.at,
          source: 'device' as const,
          reason: s.reason,
          text: s.text,
        })),
        ...server.map((s) => ({ key: `s${s.at}`, at: s.at, source: 'server' as const })),
      ].sort((a, b) => b.at - a.at)
      setNow(current)
      setVersions(all)
      setSelected(all[0]?.key ?? null)
    })()
    return () => {
      cancelled = true
    }
  }, [projectId, entry.id])

  const version = versions?.find((v) => v.key === selected)

  // Fetch a server version's text the first time it's selected.
  useEffect(() => {
    if (!version || version.text !== undefined || version.source !== 'server') return
    let cancelled = false
    loadServerSnapshot(projectId, entry.id, version.at)
      .then((text) => {
        if (cancelled) return
        setVersions((vs) => vs?.map((v) => (v.key === version.key ? { ...v, text } : v)) ?? null)
      })
      .catch(() => toast('Couldn’t load that version. Check your connection.'))
    return () => {
      cancelled = true
    }
  }, [version, projectId, entry.id])

  const restore = async () => {
    if (version?.text === undefined) return
    await restoreVersion(entry.id, version.text)
    toast("Restored. The text you replaced is saved in this chapter's history.", 3500)
    onClose()
  }

  const title = entry.title || (entry.kind === 'chapter' ? 'Untitled chapter' : 'Untitled note')

  return (
    <Dialog title={`History · ${title}`} onClose={onClose} wide>
      {versions === null ? (
        <p className={styles.muted}>Loading…</p>
      ) : versions.length === 0 ? (
        <p className={styles.muted}>
          No earlier versions yet. Spanreed saves one when you start editing, every 10 minutes while
          you write, and when you leave a chapter.
        </p>
      ) : (
        <div className={styles.layout}>
          <ol className={styles.list} aria-label="Versions">
            {versions.map((v) => (
              <li key={v.key}>
                <button
                  className={styles.version}
                  aria-current={v.key === selected}
                  onClick={() => {
                    setSelected(v.key)
                    setConfirming(false)
                  }}
                >
                  <span className={styles.when}>{formatWhen(v.at)}</span>
                  <span className={styles.meta}>
                    {v.source === 'server'
                      ? 'Saved on server'
                      : v.reason
                        ? REASON[v.reason]
                        : 'On this device'}
                    {v.text !== undefined && ` · ${countWords(v.text).toLocaleString()} words`}
                  </span>
                </button>
              </li>
            ))}
          </ol>

          <section className={styles.preview} aria-label="Selected version">
            <div className={styles.toolbar}>
              <div className={styles.tabs} role="tablist">
                <button
                  role="tab"
                  aria-selected={view === 'changes'}
                  onClick={() => setView('changes')}
                >
                  Changes from now
                </button>
                <button role="tab" aria-selected={view === 'text'} onClick={() => setView('text')}>
                  Full text
                </button>
              </div>
              {confirming ? (
                <span className={styles.confirm}>
                  Replace the current text?
                  <button className={styles.primary} onClick={() => void restore()}>
                    Restore
                  </button>
                  <button className={styles.secondary} onClick={() => setConfirming(false)}>
                    Cancel
                  </button>
                </span>
              ) : (
                <button
                  className={styles.primary}
                  disabled={version?.text === undefined || version.text === now}
                  onClick={() => setConfirming(true)}
                >
                  Restore this version
                </button>
              )}
            </div>
            {confirming && (
              <p className={styles.note}>
                The current text is saved to history first, so you can switch back.
              </p>
            )}
            <div className={styles.body}>
              {version?.text === undefined ? (
                <p className={styles.muted}>Loading…</p>
              ) : version.text === now ? (
                <p className={styles.muted}>This version is the same as the current text.</p>
              ) : view === 'text' ? (
                <div className={styles.text}>{version.text}</div>
              ) : (
                <Changes from={now} to={version.text} />
              )}
            </div>
          </section>
        </div>
      )}
    </Dialog>
  )
}

/** What restoring would change: struck-out text would be removed, highlighted text would come back. */
function Changes({ from, to }: { from: string; to: string }) {
  const parts = useMemo(() => diffWordsWithSpace(from, to), [from, to])
  return (
    <>
      <p className={styles.legend}>
        <del>Removed</del> and <ins>brought back</ins> if you restore.
      </p>
      <div className={styles.text}>
        {parts.map((p, i) =>
          p.added ? (
            <ins key={i}>{p.value}</ins>
          ) : p.removed ? (
            <del key={i}>{p.value}</del>
          ) : (
            <span key={i}>{p.value}</span>
          ),
        )}
      </div>
    </>
  )
}

function formatWhen(at: number): string {
  const diff = Date.now() - at
  const minutes = Math.round(diff / 60_000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} min ago`
  const d = new Date(at)
  const sameDay = new Date().toDateString() === d.toDateString()
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  if (sameDay) return `Today, ${time}`
  const yesterday = new Date(Date.now() - 86_400_000).toDateString() === d.toDateString()
  if (yesterday) return `Yesterday, ${time}`
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}
