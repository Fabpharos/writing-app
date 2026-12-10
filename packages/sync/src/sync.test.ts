import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { decodeMessage, encodeMessage, errorCode, MessageType } from './protocol'
import { COMPACT_THRESHOLD, MemoryUpdateStore, RoomCore, type Peer, type RoomLimits } from './room'
import { SyncSession } from './session'

/** A simulated server room: a RoomCore plus its connected peers. */
class TestRoom {
  peers = new Set<Peer>()
  core: RoomCore
  constructor(
    public store = new MemoryUpdateStore(),
    private limits?: RoomLimits,
  ) {
    this.core = new RoomCore(store, { limits })
  }
  /** Simulates the Durable Object being evicted and restarted from storage. */
  restart() {
    this.core = new RoomCore(this.store, { limits: this.limits })
  }
}

/** A simulated device: some docs, a sync session, and a "socket" to a room. */
class Device {
  docs = new Map<string, Y.Doc>()
  session: SyncSession
  private peer: Peer | null = null
  private room: TestRoom | null = null
  sent = 0

  constructor() {
    this.session = new SyncSession((data) => {
      this.sent++
      if (this.peer && this.room) this.room.core.handleMessage(this.peer, data, this.room.peers)
    })
  }

  doc(id: string): Y.Doc {
    let d = this.docs.get(id)
    if (!d) {
      d = new Y.Doc()
      this.docs.set(id, d)
      this.session.attach(id, d)
    }
    return d
  }

  text(id: string) {
    return this.doc(id).getText('body').toString()
  }

  type(id: string, text: string, at?: number) {
    const t = this.doc(id).getText('body')
    t.insert(at ?? t.length, text)
  }

  connect(room: TestRoom) {
    const subs = new Set<string>()
    const peer: Peer = {
      send: (data) => this.session.receive(data),
      isSubscribed: (id) => subs.has(id),
      subscribe: (id) => subs.add(id),
    }
    this.peer = peer
    this.room = room
    room.peers.add(peer)
    this.session.open()
  }

  disconnect() {
    if (this.peer && this.room) this.room.peers.delete(this.peer)
    this.peer = null
    this.room = null
    this.session.close()
  }
}

describe('sync', () => {
  it('sends live edits to other connected devices', () => {
    const room = new TestRoom()
    const pc = new Device()
    const phone = new Device()
    pc.doc('c1')
    phone.doc('c1')
    pc.connect(room)
    phone.connect(room)

    pc.type('c1', 'Hello')
    expect(phone.text('c1')).toBe('Hello')
    phone.type('c1', ' world')
    expect(pc.text('c1')).toBe('Hello world')
  })

  it('merges edits made on two devices while both were offline', () => {
    const room = new TestRoom()
    const pc = new Device()
    const phone = new Device()
    pc.doc('c1')
    phone.doc('c1')
    pc.connect(room)
    pc.type('c1', 'The tide went out.')
    phone.connect(room)
    expect(phone.text('c1')).toBe('The tide went out.')

    pc.disconnect()
    phone.disconnect()
    pc.type('c1', ' Wren waited.')
    phone.type('c1', 'Morning. ', 0)

    pc.connect(room)
    phone.connect(room)
    // The phone reconnected last, so the PC got its edits live; the phone got the PC's on connect.
    expect(pc.text('c1')).toBe('Morning. The tide went out. Wren waited.')
    expect(phone.text('c1')).toBe(pc.text('c1'))
  })

  it('catches up a device that was offline while others kept writing', () => {
    const room = new TestRoom()
    const pc = new Device()
    const phone = new Device()
    pc.connect(room)
    pc.type('c1', 'Chapter one.')
    pc.disconnect() // the PC goes away before the phone ever connects

    phone.connect(room)
    phone.doc('c1')
    expect(phone.text('c1')).toBe('Chapter one.')
  })

  it('survives the server restarting from storage', () => {
    const room = new TestRoom()
    const pc = new Device()
    pc.connect(room)
    pc.type('c1', 'Saved on the server.')
    pc.disconnect()
    room.restart()

    const phone = new Device()
    phone.connect(room)
    expect(phone.text('c1')).toBe('Saved on the server.')
  })

  it('keeps several docs in one room separate', () => {
    const room = new TestRoom()
    const pc = new Device()
    const phone = new Device()
    pc.connect(room)
    phone.connect(room)
    pc.type('c1', 'one')
    pc.type('c2', 'two')
    expect(phone.text('c1')).toBe('one')
    expect(phone.text('c2')).toBe('two')
  })

  it('only relays a doc to devices that have it open', () => {
    const room = new TestRoom()
    const pc = new Device()
    const phone = new Device()
    pc.connect(room)
    phone.connect(room)
    phone.doc('c1')
    const before = phone.sent
    let received = 0
    const original = phone.session.receive.bind(phone.session)
    phone.session.receive = (data) => {
      received++
      original(data)
    }
    pc.type('c2', 'not open on the phone')
    expect(received).toBe(0)
    pc.type('c1', 'open on the phone')
    expect(received).toBe(1)
    expect(phone.sent).toBe(before)
  })

  it('compacts long histories without losing text', () => {
    const room = new TestRoom()
    const pc = new Device()
    pc.connect(room)
    for (let i = 0; i < COMPACT_THRESHOLD + 50; i++) pc.type('c1', `${i % 10}`)
    expect(room.store.load('c1').length).toBeLessThan(COMPACT_THRESHOLD)

    room.restart()
    const phone = new Device()
    phone.connect(room)
    expect(phone.text('c1')).toBe(pc.text('c1'))
    expect(phone.text('c1')).toHaveLength(COMPACT_THRESHOLD + 50)
  })

  it('reports status: offline, syncing, synced', () => {
    const room = new TestRoom()
    const pc = new Device()
    const seen: string[] = []
    pc.session.onStatus((s) => seen.push(s))
    pc.doc('c1')
    expect(pc.session.status).toBe('offline')
    pc.connect(room)
    expect(pc.session.status).toBe('synced')
    expect(seen).toContain('syncing')
    pc.disconnect()
    expect(pc.session.status).toBe('offline')
  })

  it('resolves whenSynced after connecting', async () => {
    const room = new TestRoom()
    const pc = new Device()
    pc.doc('c1')
    const synced = pc.session.whenSynced('c1')
    pc.connect(room)
    await expect(synced).resolves.toBeUndefined()
  })
})

describe('room safety', () => {
  const peer = () => {
    const out: Uint8Array[] = []
    const p: Peer = { send: (d) => out.push(d), isSubscribed: () => true, subscribe: () => {} }
    return { p, out }
  }

  it('rejects garbage without storing it', () => {
    const room = new TestRoom()
    const { p, out } = peer()
    room.core.handleMessage(p, new Uint8Array([200, 1, 2, 3]), [p])
    expect(decodeMessage(out[0]!)?.type).toBe(MessageType.Error)
    room.core.handleMessage(p, encodeMessage(MessageType.Update, 'c1', new Uint8Array([9, 9, 9])), [
      p,
    ])
    expect(errorCode(decodeMessage(out[1]!)!.payload)).toBe('bad_update')
    expect(room.store.load('c1')).toEqual([])
  })

  it('rejects invalid doc ids', () => {
    expect(decodeMessage(encodeMessage(MessageType.Step1, '../etc', new Uint8Array()))).toBeNull()
    expect(decodeMessage(encodeMessage(MessageType.Step1, 'Project', new Uint8Array()))).toBeNull()
    expect(
      decodeMessage(encodeMessage(MessageType.Step1, 'project', new Uint8Array())),
    ).not.toBeNull()
  })

  it('does not store empty updates', () => {
    const room = new TestRoom()
    const { p } = peer()
    const empty = Y.encodeStateAsUpdate(new Y.Doc())
    room.core.handleMessage(p, encodeMessage(MessageType.Step2, 'c1', empty), [p])
    expect(room.store.load('c1')).toEqual([])
  })
})

describe('quotas', () => {
  it('refuses updates past the byte limit, keeps them on the device, and accepts them later', () => {
    const room = new TestRoom(new MemoryUpdateStore(), { maxBytes: 200, maxDocs: 10 })
    const pc = new Device()
    const errors: string[] = []
    pc.session.onError((code) => errors.push(code))
    pc.connect(room)
    pc.type('c1', 'short')
    pc.type('c1', 'x'.repeat(300))
    expect(errors).toContain('quota_exceeded')
    expect(room.core.stats().bytes).toBeLessThanOrEqual(200)
    expect(pc.text('c1')).toBe('short' + 'x'.repeat(300)) // nothing lost locally

    // Limit raised (e.g. a bigger plan): the next sync delivers the refused edit.
    pc.disconnect()
    const bigger = new TestRoom(room.store, { maxBytes: 10_000, maxDocs: 10 })
    pc.connect(bigger)
    const phone = new Device()
    phone.connect(bigger)
    expect(phone.text('c1')).toBe(pc.text('c1'))
  })

  it('refuses new docs past the doc limit but keeps accepting edits to existing ones', () => {
    const room = new TestRoom(new MemoryUpdateStore(), { maxBytes: 1_000_000, maxDocs: 2 })
    const pc = new Device()
    const errors: string[] = []
    pc.session.onError((code) => errors.push(code))
    pc.connect(room)
    pc.type('a', 'one')
    pc.type('b', 'two')
    pc.type('c', 'three')
    expect(errors).toEqual(['too_many_docs'])
    pc.type('a', ' more')
    expect(room.core.stats().docs).toBe(2)
    expect(errors).toEqual(['too_many_docs'])
  })

  it('counts stored bytes correctly across compaction and restarts', () => {
    const room = new TestRoom()
    const pc = new Device()
    pc.connect(room)
    for (let i = 0; i < COMPACT_THRESHOLD + 10; i++) pc.type('c1', 'x')
    const live = room.core.stats().bytes
    room.restart()
    expect(room.core.stats().bytes).toBe(live)
    expect(room.core.stats().docs).toBe(1)
  })
})
