import * as Y from 'yjs'
import {
  decodeMessage,
  encodeMessage,
  errorMessage,
  MAX_MESSAGE_BYTES,
  MessageType,
} from './protocol'

/*
 * Server-side room logic, independent of Cloudflare so it can be tested in Node.
 *
 * The room never builds a Y.Doc or reads text. It stores each doc as a list of
 * opaque Yjs update blobs and uses Yjs's update helpers (merge, diff, state
 * vector) to answer sync requests. That keeps the server cheap, and means
 * end-to-end encryption later only changes what's inside the blobs' container.
 */

/** Persistent storage for one room's update log. */
export interface UpdateStore {
  /** All stored updates for a doc, oldest first. */
  load(docId: string): Uint8Array[]
  append(docId: string, update: Uint8Array): void
  /** Replaces a doc's whole log with one merged update (compaction). */
  replace(docId: string, merged: Uint8Array): void
  /** Ids of docs with stored data, and total stored bytes (read once per room start). */
  usage(): { docIds: string[]; bytes: number }
}

export interface RoomLimits {
  /** Total stored bytes the room may hold. */
  maxBytes: number
  /** How many separate docs (chapters, notes…) the room may hold. */
  maxDocs: number
}

/** Generous for writing: a long novel with full history is a few MB. */
export const DEFAULT_LIMITS: RoomLimits = { maxBytes: 50 * 1024 * 1024, maxDocs: 5000 }

export interface RoomOptions {
  /** Called after an update for a doc has been stored (e.g. to take history snapshots). */
  onStored?: (docId: string) => void
  limits?: RoomLimits
}

/** One connected device. */
export interface Peer {
  send(data: Uint8Array): void
  isSubscribed(docId: string): boolean
  subscribe(docId: string): void
}

/** Merge a doc's log into a single update once it has this many entries. */
export const COMPACT_THRESHOLD = 200

// An update that contains no changes encodes to two zero bytes.
const EMPTY = new Uint8Array([0, 0])
const isEmptyUpdate = (u: Uint8Array) => u.length <= 2 && u.every((b) => b === 0)

export class RoomCore {
  /**
   * Per-doc cache: the log merged into one update, plus updates received since.
   * Merging is deferred until someone asks (STEP1) so a typing burst costs one
   * merge, not one per keystroke.
   */
  private docs = new Map<string, { merged: Uint8Array; pending: Uint8Array[]; entries: number }>()

  private onStored?: (docId: string) => void
  private limits: RoomLimits
  private usage: { docIds: Set<string>; bytes: number } | null = null
  private docBytes = new Map<string, number>()

  constructor(
    private store: UpdateStore,
    options: RoomOptions = {},
  ) {
    this.onStored = options.onStored
    this.limits = options.limits ?? DEFAULT_LIMITS
  }

  private getUsage() {
    if (!this.usage) {
      const u = this.store.usage()
      this.usage = { docIds: new Set(u.docIds), bytes: u.bytes }
    }
    return this.usage
  }

  /** Total bytes currently stored, and how many docs. */
  stats(): { bytes: number; docs: number } {
    const u = this.getUsage()
    return { bytes: u.bytes, docs: u.docIds.size }
  }

  private state(docId: string) {
    let s = this.docs.get(docId)
    if (!s) {
      const log = this.store.load(docId)
      s = { merged: log.length ? Y.mergeUpdates(log) : EMPTY, pending: [], entries: log.length }
      this.docs.set(docId, s)
      this.docBytes.set(
        docId,
        log.reduce((n, u) => n + u.byteLength, 0),
      )
    }
    return s
  }

  /** The doc's full state as one update. */
  current(docId: string): Uint8Array {
    const s = this.state(docId)
    if (s.pending.length) {
      s.merged = Y.mergeUpdates([s.merged, ...s.pending])
      s.pending = []
    }
    return s.merged
  }

  handleMessage(from: Peer, data: Uint8Array, peers: Iterable<Peer>): void {
    if (data.byteLength > MAX_MESSAGE_BYTES) {
      from.send(errorMessage('room', 'too_large'))
      return
    }
    const msg = decodeMessage(data)
    if (!msg) {
      from.send(errorMessage('room', 'bad_message'))
      return
    }

    switch (msg.type) {
      case MessageType.Step1: {
        from.subscribe(msg.docId)
        const update = this.current(msg.docId)
        let diff: Uint8Array
        try {
          diff = Y.diffUpdate(update, msg.payload)
        } catch {
          from.send(errorMessage(msg.docId, 'bad_state_vector'))
          return
        }
        from.send(encodeMessage(MessageType.Step2, msg.docId, diff))
        // Ask for whatever the device has that the server doesn't.
        from.send(
          encodeMessage(MessageType.Step1, msg.docId, Y.encodeStateVectorFromUpdate(update)),
        )
        return
      }
      case MessageType.Step2:
      case MessageType.Update: {
        const update = msg.payload
        try {
          // Rejects anything that isn't a well-formed Yjs update.
          Y.encodeStateVectorFromUpdate(update)
        } catch {
          from.send(errorMessage(msg.docId, 'bad_update'))
          return
        }
        if (isEmptyUpdate(update)) return
        // Quotas: refuse (without storing or relaying) rather than lose anything.
        // The device keeps the edit and sends it again on a later sync.
        const usage = this.getUsage()
        if (!usage.docIds.has(msg.docId) && usage.docIds.size >= this.limits.maxDocs) {
          from.send(errorMessage(msg.docId, 'too_many_docs'))
          return
        }
        if (usage.bytes + update.byteLength > this.limits.maxBytes) {
          from.send(errorMessage(msg.docId, 'quota_exceeded'))
          return
        }
        this.persist(msg.docId, update)
        const relay = encodeMessage(MessageType.Update, msg.docId, update)
        for (const peer of peers) {
          if (peer !== from && peer.isSubscribed(msg.docId)) peer.send(relay)
        }
        return
      }
      default:
        return
    }
  }

  private persist(docId: string, update: Uint8Array): void {
    const s = this.state(docId)
    s.pending.push(update)
    s.entries++
    const usage = this.getUsage()
    usage.docIds.add(docId)
    if (s.entries >= COMPACT_THRESHOLD) {
      const merged = this.current(docId)
      this.store.replace(docId, merged)
      s.entries = 1
      usage.bytes += merged.byteLength - (this.docBytes.get(docId) ?? 0)
      this.docBytes.set(docId, merged.byteLength)
    } else {
      this.store.append(docId, update)
      usage.bytes += update.byteLength
      this.docBytes.set(docId, (this.docBytes.get(docId) ?? 0) + update.byteLength)
    }
    this.onStored?.(docId)
  }
}

/** In-memory store for tests and local experiments. */
export class MemoryUpdateStore implements UpdateStore {
  logs = new Map<string, Uint8Array[]>()
  load(docId: string) {
    return [...(this.logs.get(docId) ?? [])]
  }
  append(docId: string, update: Uint8Array) {
    const log = this.logs.get(docId) ?? []
    log.push(update)
    this.logs.set(docId, log)
  }
  replace(docId: string, merged: Uint8Array) {
    this.logs.set(docId, [merged])
  }
  usage() {
    let bytes = 0
    for (const log of this.logs.values()) for (const u of log) bytes += u.byteLength
    return { docIds: [...this.logs.keys()], bytes }
  }
}
