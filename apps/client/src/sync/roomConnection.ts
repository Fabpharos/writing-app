import { SyncSession, type SessionStatus } from '@spanreed/sync'
import type * as Y from 'yjs'
import { API_URL, api, ApiError } from './account'

const WS_URL = API_URL.replace(/^http/, 'ws')
const MAX_BACKOFF_MS = 30_000

/**
 * A self-healing WebSocket to one sync room. Fetches a fresh ticket for every
 * connection attempt, reconnects with backoff, and retries straight away when the
 * browser says it's back online.
 */
export class RoomConnection {
  readonly session: SyncSession
  private ws: WebSocket | null = null
  private stopped = false
  private attempt = 0
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private onOnline = () => {
    if (!this.ws) this.connectNow()
  }

  constructor(private path: string) {
    this.session = new SyncSession((data) => {
      if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(data as Uint8Array<ArrayBuffer>)
    })
    window.addEventListener('online', this.onOnline)
    void this.connect()
  }

  get status(): SessionStatus {
    return this.session.status
  }

  attach(docId: string, doc: Y.Doc) {
    this.session.attach(docId, doc)
  }

  detach(docId: string) {
    this.session.detach(docId)
  }

  stop() {
    this.stopped = true
    window.removeEventListener('online', this.onOnline)
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.ws?.close()
    this.ws = null
    this.session.close()
    this.session.destroy()
  }

  private connectNow() {
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.retryTimer = null
    void this.connect()
  }

  private async connect() {
    if (this.stopped || this.ws) return
    let ticket: string
    try {
      const { data } = await api<{ ticket: string }>('/api/sync/ticket', { method: 'POST' })
      ticket = data.ticket
    } catch (err) {
      // A 401 signs the account out (see api()); the manager then stops this room.
      if (!(err instanceof ApiError && err.status === 401)) this.scheduleRetry()
      return
    }
    if (this.stopped) return

    const ws = new WebSocket(`${WS_URL}${this.path}?ticket=${encodeURIComponent(ticket)}`)
    ws.binaryType = 'arraybuffer'
    this.ws = ws
    ws.onopen = () => {
      this.attempt = 0
      this.session.open()
    }
    ws.onmessage = (e) => {
      if (e.data instanceof ArrayBuffer) this.session.receive(new Uint8Array(e.data))
    }
    ws.onclose = () => {
      if (this.ws === ws) this.ws = null
      this.session.close()
      this.scheduleRetry()
    }
  }

  private scheduleRetry() {
    if (this.stopped || this.retryTimer) return
    const base = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** this.attempt)
    this.attempt++
    this.retryTimer = setTimeout(
      () => {
        this.retryTimer = null
        void this.connect()
      },
      base / 2 + Math.random() * (base / 2),
    )
  }
}
