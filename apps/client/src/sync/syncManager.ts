import { listProjects, readProject } from '@spanreed/model'
import type { SessionStatus } from '@spanreed/sync'
import type * as Y from 'yjs'
import { create } from 'zustand'
import { acquireDoc, docName, releaseDoc } from '../data/docStore'
import { api, ApiError, type Account } from './account'
import { RoomConnection } from './roomConnection'

/*
 * Decides what to sync while signed in:
 *  - the library room (the list of projects), always;
 *  - the open project's room, live, with every chapter and note attached, so
 *    writing done elsewhere arrives even in chapters you haven't opened;
 *  - every other project once per session in the background, one at a time,
 *    so the server has a full copy and other devices get everything.
 * Local saving never depends on any of this.
 */

export type SyncState = 'signed-out' | 'offline' | 'syncing' | 'synced' | 'limited'

/** Server refusals that mean "you've hit a limit" rather than a bug. Writing still saves locally. */
const LIMIT_CODES = new Set([
  'quota_exceeded',
  'too_many_docs',
  'too_many_projects',
  'rate_limited',
])

export const useSyncState = create<{ state: SyncState }>(() => ({ state: 'signed-out' }))

const BACKGROUND_TIMEOUT_MS = 60_000

/** One project's room plus the local docs attached to it. */
class ProjectSync {
  room: RoomConnection | null = null
  private held = new Map<string, string>()
  private stopped = false
  private projectDoc: Y.Doc | null = null
  private onProjectUpdate = () => this.attachAllContent()

  /** Set when the server refused an edit because of a limit. */
  limited = false

  constructor(
    readonly projectId: string,
    private onStatus: () => void,
  ) {}

  async start(claim: (id: string) => Promise<void>) {
    await claim(this.projectId)
    if (this.stopped) return
    this.room = new RoomConnection(`/sync/project/${this.projectId}`)
    this.room.session.onStatus(this.onStatus)
    this.room.session.onError((code) => {
      if (LIMIT_CODES.has(code)) {
        this.limited = true
        this.onStatus()
      }
    })
    this.projectDoc = await this.attachDoc('project', docName.project(this.projectId))
    if (!this.projectDoc || this.stopped) return
    this.projectDoc.on('update', this.onProjectUpdate)
    await this.attachAllContent()
  }

  private async attachDoc(docId: string, name: string): Promise<Y.Doc | null> {
    if (this.held.has(docId)) return null
    this.held.set(docId, name)
    const open = acquireDoc(name)
    await open.ready // attach after local state loads, so the first exchange is minimal
    if (this.stopped || !this.room) return null
    this.room.attach(docId, open.doc)
    return open.doc
  }

  private async attachAllContent() {
    if (!this.projectDoc) return
    const p = readProject(this.projectDoc)
    const ids = [...p.chapters, ...p.notes, ...p.trash].map((d) => d.id)
    // Let go of docs deleted for good (so their local data can be removed).
    for (const [docId, name] of this.held) {
      if (docId !== 'project' && !ids.includes(docId)) {
        this.room?.detach(docId)
        releaseDoc(name)
        this.held.delete(docId)
      }
    }
    await Promise.all(ids.map((id) => this.attachDoc(id, docName.content(id))))
  }

  /** Resolves when the project doc and every content doc have synced once. */
  async syncedOnce(): Promise<void> {
    const session = this.room?.session
    if (!session || !this.projectDoc) return
    await session.whenSynced('project')
    await this.attachAllContent() // pick up chapters that only existed on the server
    await Promise.all([...this.held.keys()].map((id) => session.whenSynced(id).catch(() => {})))
  }

  get status(): SessionStatus {
    return this.room?.status ?? 'offline'
  }

  stop() {
    this.stopped = true
    this.projectDoc?.off('update', this.onProjectUpdate)
    this.room?.stop()
    for (const name of this.held.values()) releaseDoc(name)
    this.held.clear()
  }
}

class SyncManager {
  private account: Account | null = null
  private library: RoomConnection | null = null
  private libraryDoc: Y.Doc | null = null
  private libraryHeld = false
  private active: ProjectSync | null = null
  private activeId: string | null = null
  private backgroundDone = new Set<string>()
  private backgroundQueue: string[] = []
  private backgroundRunning = false
  private claimed = new Set<string>()
  private onLibraryUpdate = () => this.queueBackground()

  start(account: Account) {
    if (this.account?.userId === account.userId && this.account.token === account.token) return
    this.stop()
    this.account = account
    this.claimed = new Set(JSON.parse(localStorage.getItem(this.claimKey()) ?? '[]') as string[])

    this.library = new RoomConnection('/sync/library')
    this.library.session.onStatus(() => this.publish())
    const open = acquireDoc(docName.library)
    this.libraryHeld = true
    void open.ready.then(() => {
      if (!this.library) return
      this.libraryDoc = open.doc
      this.library.attach('library', open.doc)
      open.doc.on('update', this.onLibraryUpdate)
      this.queueBackground()
    })

    if (this.activeId) this.openActive(this.activeId)
    this.publish()
  }

  stop() {
    if (!this.account) return
    this.libraryDoc?.off('update', this.onLibraryUpdate)
    if (this.libraryHeld) releaseDoc(docName.library)
    this.libraryHeld = false
    this.libraryDoc = null
    this.library?.stop()
    this.library = null
    this.active?.stop()
    this.active = null
    this.backgroundQueue = []
    this.backgroundDone.clear()
    this.account = null
    this.publish()
  }

  setActiveProject(id: string | null) {
    if (id === this.activeId) return
    this.activeId = id
    this.active?.stop()
    this.active = null
    if (id && this.account) this.openActive(id)
    this.publish()
  }

  private openActive(id: string) {
    const ps = new ProjectSync(id, () => this.publish())
    this.active = ps
    this.backgroundDone.add(id)
    ps.start((pid) => this.claim(pid)).catch((err: unknown) => {
      if (err instanceof ApiError && LIMIT_CODES.has(err.code)) {
        ps.limited = true
        this.publish()
        return
      }
      // Claim failed (offline): retry the whole start when the browser is back online.
      window.addEventListener(
        'online',
        () => {
          if (this.active === ps) {
            this.active = null
            this.openActive(id)
          }
        },
        { once: true },
      )
    })
  }

  /** Registers a project with the server the first time it syncs. */
  private async claim(projectId: string) {
    if (this.claimed.has(projectId)) return
    await api(`/api/projects/${projectId}/claim`, { method: 'POST', body: '{}' })
    this.claimed.add(projectId)
    localStorage.setItem(this.claimKey(), JSON.stringify([...this.claimed]))
  }

  private claimKey() {
    return `spanreed:claimed:${this.account?.userId ?? ''}`
  }

  private queueBackground() {
    if (!this.libraryDoc) return
    for (const p of listProjects(this.libraryDoc)) {
      if (!this.backgroundDone.has(p.id) && !this.backgroundQueue.includes(p.id)) {
        this.backgroundQueue.push(p.id)
      }
    }
    void this.runBackground()
  }

  private async runBackground() {
    if (this.backgroundRunning) return
    this.backgroundRunning = true
    try {
      while (this.account && this.backgroundQueue.length) {
        const id = this.backgroundQueue.shift()!
        if (this.backgroundDone.has(id)) continue
        const ps = new ProjectSync(id, () => {})
        try {
          await ps.start((pid) => this.claim(pid))
          await Promise.race([
            ps.syncedOnce(),
            new Promise((_, reject) =>
              setTimeout(() => reject(new Error('timeout')), BACKGROUND_TIMEOUT_MS),
            ),
          ])
          this.backgroundDone.add(id)
        } catch {
          // Offline or slow: it'll be retried next session (or when opened).
        } finally {
          ps.stop()
        }
      }
    } finally {
      this.backgroundRunning = false
    }
  }

  private publish() {
    let state: SyncState
    if (!this.account) state = 'signed-out'
    else {
      const statuses = [
        this.library?.status ?? 'offline',
        ...(this.active ? [this.active.status] : []),
      ]
      if (this.active?.limited) state = 'limited'
      else if (statuses.includes('offline')) state = 'offline'
      else if (statuses.includes('syncing')) state = 'syncing'
      else state = 'synced'
    }
    if (useSyncState.getState().state !== state) useSyncState.setState({ state })
  }
}

export const syncManager = new SyncManager()
