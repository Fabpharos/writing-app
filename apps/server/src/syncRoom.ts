import { RoomCore, type Peer, type UpdateStore } from '@spanreed/sync'
import { DurableObject } from 'cloudflare:workers'
import { PURGE_PATH } from './purge'
import { ROOM_HEADER, SNAPSHOT_INTERVAL_MS, snapshotPrefix } from './rooms'
import { snapshotsAllowed } from './storageGuard'

/*
 * One instance per sync room: `project:<id>` (a project's structure + its chapters
 * and notes) or `library:<userId>` (the user's project list).
 *
 * Uses the hibernation API: connected devices that aren't typing cost nothing, and
 * each socket's subscriptions survive hibernation in its attachment.
 * All sync logic lives in RoomCore (@spanreed/sync); this class only adapts
 * Cloudflare's storage and sockets to it.
 */

interface Attachment {
  subs: string[]
}

export class SyncRoom extends DurableObject<Env> {
  private core!: RoomCore
  private peers = new WeakMap<WebSocket, Peer>()
  private roomName: string | null = null
  private lastSnapshot = new Map<string, number>()

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.init()
  }

  /** Creates the tables (if needed) and loads state. Also used to start over after a purge. */
  private init() {
    const ctx = this.ctx
    const sql = ctx.storage.sql
    this.lastSnapshot = new Map()
    sql.exec(`create table if not exists updates (
      seq integer primary key autoincrement,
      doc_id text not null,
      data blob not null
    )`)
    sql.exec('create index if not exists updates_doc on updates (doc_id, seq)')
    sql.exec('create table if not exists meta (key text primary key, value text not null)')
    sql.exec('create table if not exists snapshots (doc_id text primary key, at integer not null)')
    this.roomName =
      sql.exec<{ value: string }>("select value from meta where key = 'room'").toArray()[0]
        ?.value ?? null
    for (const r of sql.exec<{ doc_id: string; at: number }>('select doc_id, at from snapshots')) {
      this.lastSnapshot.set(r.doc_id, r.at)
    }

    const store: UpdateStore = {
      load: (docId) =>
        sql
          .exec<{ data: ArrayBuffer }>(
            'select data from updates where doc_id = ? order by seq',
            docId,
          )
          .toArray()
          .map((r) => new Uint8Array(r.data)),
      append: (docId, update) => {
        sql.exec('insert into updates (doc_id, data) values (?, ?)', docId, update)
      },
      usage: () => {
        const rows = sql
          .exec<{ doc_id: string; bytes: number }>(
            'select doc_id, sum(length(data)) as bytes from updates group by doc_id',
          )
          .toArray()
        return { docIds: rows.map((r) => r.doc_id), bytes: rows.reduce((n, r) => n + r.bytes, 0) }
      },
      replace: (docId, merged) => {
        ctx.storage.transactionSync(() => {
          sql.exec('delete from updates where doc_id = ?', docId)
          sql.exec('insert into updates (doc_id, data) values (?, ?)', docId, merged)
        })
      },
    }
    this.core = new RoomCore(store, { onStored: (docId) => this.maybeSnapshot(docId) })
  }

  /** Hourly history: the doc's full state (still opaque Yjs bytes) goes to R2. */
  private maybeSnapshot(docId: string) {
    const room = this.roomName
    if (!room) return
    const now = Date.now()
    if (now - (this.lastSnapshot.get(docId) ?? 0) < SNAPSHOT_INTERVAL_MS) return
    this.lastSnapshot.set(docId, now)
    this.ctx.storage.sql.exec(
      'insert into snapshots (doc_id, at) values (?, ?) on conflict (doc_id) do update set at = excluded.at',
      docId,
      now,
    )
    const state = this.core.current(docId)
    const key = `${snapshotPrefix(room, docId)}${now}`
    this.ctx.waitUntil(
      snapshotsAllowed(this.env.DB, now)
        // Over the storage limit: skip this one; the next try is an hour away.
        .then((allowed) => (allowed ? this.env.SNAPSHOTS.put(key, state) : null))
        .catch((err: unknown) => {
          console.error('snapshot failed', err)
          this.lastSnapshot.delete(docId) // try again on the next edit
        }),
    )
  }

  async fetch(request: Request): Promise<Response> {
    if (new URL(request.url).pathname === PURGE_PATH && request.method === 'POST') {
      // Only the Worker can reach this: public requests arrive with /sync/... paths.
      for (const ws of this.ctx.getWebSockets()) {
        try {
          ws.close(4001, 'account deleted')
        } catch {
          // already closed
        }
      }
      await this.ctx.storage.deleteAll()
      // Start over as a brand-new, empty room. (If the same project id is claimed again
      // later, by a new account, it must not see or inherit anything.)
      this.init()
      return new Response('purged')
    }
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected a WebSocket', { status: 426 })
    }
    const room = request.headers.get(ROOM_HEADER)
    if (room && room !== this.roomName) {
      this.roomName = room
      this.ctx.storage.sql.exec(
        "insert into meta (key, value) values ('room', ?) on conflict (key) do update set value = excluded.value",
        room,
      )
    }
    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment({ subs: [] } satisfies Attachment)
    return new Response(null, { status: 101, webSocket: client })
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    if (typeof message === 'string') return // the protocol is binary only
    const peers = this.ctx.getWebSockets().map((w) => this.peer(w))
    this.core.handleMessage(this.peer(ws), new Uint8Array(message), peers)
  }

  webSocketClose(ws: WebSocket, code: number, reason: string): void {
    try {
      ws.close(code, reason)
    } catch {
      // Already closed.
    }
  }

  webSocketError(ws: WebSocket): void {
    this.webSocketClose(ws, 1011, 'error')
  }

  /** One stable Peer object per socket (RoomCore compares peers by identity). */
  private peer(ws: WebSocket): Peer {
    let p = this.peers.get(ws)
    if (!p) {
      p = {
        send: (data) => {
          try {
            ws.send(data)
          } catch {
            // Socket closing; the device resyncs on reconnect.
          }
        },
        isSubscribed: (docId) => (ws.deserializeAttachment() as Attachment).subs.includes(docId),
        subscribe: (docId) => {
          const a = ws.deserializeAttachment() as Attachment
          if (!a.subs.includes(docId)) {
            a.subs.push(docId)
            ws.serializeAttachment(a)
          }
        },
      }
      this.peers.set(ws, p)
    }
    return p
  }
}
