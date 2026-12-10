import { RoomCore, type Peer, type UpdateStore } from '@spanreed/sync'
import { DurableObject } from 'cloudflare:workers'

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
  private core: RoomCore
  private peers = new WeakMap<WebSocket, Peer>()

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    const sql = ctx.storage.sql
    sql.exec(`create table if not exists updates (
      seq integer primary key autoincrement,
      doc_id text not null,
      data blob not null
    )`)
    sql.exec('create index if not exists updates_doc on updates (doc_id, seq)')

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
      replace: (docId, merged) => {
        ctx.storage.transactionSync(() => {
          sql.exec('delete from updates where doc_id = ?', docId)
          sql.exec('insert into updates (doc_id, data) values (?, ?)', docId, merged)
        })
      },
    }
    this.core = new RoomCore(store)
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected a WebSocket', { status: 426 })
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
