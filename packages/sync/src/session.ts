import * as Y from 'yjs'
import { decodeMessage, encodeMessage, errorCode, MessageType } from './protocol'

/*
 * Client side of one room connection, independent of WebSocket so it can be tested.
 * The app wraps it with a real socket and reconnects; this class only needs
 * `open()`, `receive()`, `close()` calls and a `send` function.
 *
 * Offline edits need no queue: on every (re)connect each doc sends its state
 * vector, and both sides send each other exactly what the other is missing.
 */

export type SessionStatus = 'offline' | 'syncing' | 'synced'

interface Attached {
  doc: Y.Doc
  onUpdate: (update: Uint8Array, origin: unknown) => void
  /** Got the server's reply since the last connect. */
  synced: boolean
  waiters: Array<() => void>
}

export class SyncSession {
  private docs = new Map<string, Attached>()
  private connected = false
  private listeners = new Set<(status: SessionStatus) => void>()
  private errorListeners = new Set<(code: string, docId: string) => void>()

  constructor(private sendRaw: (data: Uint8Array) => void) {}

  get status(): SessionStatus {
    if (!this.connected) return 'offline'
    for (const a of this.docs.values()) if (!a.synced) return 'syncing'
    return 'synced'
  }

  onStatus(fn: (status: SessionStatus) => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  onError(fn: (code: string, docId: string) => void): () => void {
    this.errorListeners.add(fn)
    return () => this.errorListeners.delete(fn)
  }

  private emit() {
    const s = this.status
    for (const fn of this.listeners) fn(s)
  }

  /** Starts syncing a doc. Safe to call while offline. */
  attach(docId: string, doc: Y.Doc): void {
    if (this.docs.has(docId)) return
    const onUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin === this || !this.connected) return
      this.sendRaw(encodeMessage(MessageType.Update, docId, update))
    }
    doc.on('update', onUpdate)
    this.docs.set(docId, { doc, onUpdate, synced: false, waiters: [] })
    if (this.connected) this.sendStep1(docId, doc)
    this.emit()
  }

  detach(docId: string): void {
    const a = this.docs.get(docId)
    if (!a) return
    a.doc.off('update', a.onUpdate)
    this.docs.delete(docId)
    this.emit()
  }

  /** Resolves once the doc has exchanged state with the server (after connecting). */
  whenSynced(docId: string): Promise<void> {
    const a = this.docs.get(docId)
    if (!a) return Promise.reject(new Error(`${docId} is not attached`))
    if (a.synced && this.connected) return Promise.resolve()
    return new Promise((resolve) => a.waiters.push(resolve))
  }

  isAttached(docId: string): boolean {
    return this.docs.has(docId)
  }

  /** Call when the socket opens. */
  open(): void {
    this.connected = true
    for (const a of this.docs.values()) a.synced = false
    this.emit() // 'syncing' (or 'synced' if nothing is attached)
    for (const [docId, a] of this.docs) this.sendStep1(docId, a.doc)
  }

  /** Call when the socket closes. */
  close(): void {
    this.connected = false
    for (const a of this.docs.values()) a.synced = false
    this.emit()
  }

  /** Call with each binary message from the socket. */
  receive(data: Uint8Array): void {
    const msg = decodeMessage(data)
    if (!msg) return
    if (msg.type === MessageType.Error) {
      const code = errorCode(msg.payload)
      for (const fn of this.errorListeners) fn(code, msg.docId)
      return
    }
    const a = this.docs.get(msg.docId)
    if (!a) return

    switch (msg.type) {
      case MessageType.Step1: {
        const diff = Y.encodeStateAsUpdate(a.doc, msg.payload)
        this.sendRaw(encodeMessage(MessageType.Step2, msg.docId, diff))
        return
      }
      case MessageType.Step2: {
        Y.applyUpdate(a.doc, msg.payload, this)
        a.synced = true
        const waiters = a.waiters.splice(0)
        waiters.forEach((w) => w())
        this.emit()
        return
      }
      case MessageType.Update:
        Y.applyUpdate(a.doc, msg.payload, this)
        return
    }
  }

  destroy(): void {
    for (const id of [...this.docs.keys()]) this.detach(id)
    this.listeners.clear()
    this.errorListeners.clear()
  }

  private sendStep1(docId: string, doc: Y.Doc) {
    this.sendRaw(encodeMessage(MessageType.Step1, docId, Y.encodeStateVector(doc)))
  }
}
