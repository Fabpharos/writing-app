import { SyncSession } from '@spanreed/sync'
import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'

/*
 * End-to-end test against a running server (`npm run dev:server`), skipped by default.
 * Run with:  SPANREED_E2E_URL=http://localhost:8787 npx vitest run --project server e2e
 * It creates a throwaway account in the local D1 database.
 */
const BASE = process.env.SPANREED_E2E_URL
const ORIGIN = 'http://localhost:5173'

async function api(path: string, init: RequestInit & { token?: string } = {}) {
  const headers = new Headers(init.headers)
  headers.set('Origin', ORIGIN)
  if (init.body) headers.set('Content-Type', 'application/json')
  if (init.token) headers.set('Authorization', `Bearer ${init.token}`)
  return fetch(`${BASE}${path}`, { ...init, headers })
}

async function signUp(
  email = `e2e-${crypto.randomUUID().slice(0, 8)}@example.test`,
): Promise<string> {
  const res = await api('/api/auth/sign-up/email', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'correct horse battery', name: 'E2E' }),
  })
  expect(res.status).toBe(200)
  const token = res.headers.get('set-auth-token')
  expect(token).toBeTruthy()
  return token!
}

async function ticket(token: string): Promise<string> {
  const res = await api('/api/sync/ticket', { method: 'POST', token })
  expect(res.status).toBe(200)
  return ((await res.json()) as { ticket: string }).ticket
}

/** A "device": a doc, a session, and a real WebSocket to the server. */
async function device(url: string) {
  const doc = new Y.Doc()
  let ws: WebSocket | null = null
  const session = new SyncSession((data) => ws?.send(data))
  session.attach('c1', doc)
  ws = new WebSocket(url)
  ws.binaryType = 'arraybuffer'
  ws.onmessage = (e) => session.receive(new Uint8Array(e.data as ArrayBuffer))
  ws.onclose = () => session.close()
  await new Promise<void>((resolve, reject) => {
    ws!.onopen = () => {
      session.open()
      resolve()
    }
    ws!.onerror = () => reject(new Error(`could not connect to ${url}`))
  })
  await session.whenSynced('c1')
  return { doc, session, close: () => ws!.close() }
}

const waitFor = async (check: () => boolean, ms = 3000) => {
  const start = Date.now()
  while (!check()) {
    if (Date.now() - start > ms) throw new Error('timed out')
    await new Promise((r) => setTimeout(r, 20))
  }
}

describe.skipIf(!BASE)('end to end against a running server', () => {
  it('signs up, claims a project and syncs text between two devices', async () => {
    const token = await signUp()
    const projectId = crypto.randomUUID().replace(/-/g, '').slice(0, 16)

    const claim = await api(`/api/projects/${projectId}/claim`, { method: 'POST', token })
    expect(claim.status).toBe(200)

    const wsBase = BASE!.replace(/^http/, 'ws')
    const pc = await device(`${wsBase}/sync/project/${projectId}?ticket=${await ticket(token)}`)
    pc.doc.getText('body').insert(0, 'Written on the PC.')

    const phone = await device(`${wsBase}/sync/project/${projectId}?ticket=${await ticket(token)}`)
    expect(phone.doc.getText('body').toString()).toBe('Written on the PC.')

    phone.doc.getText('body').insert(0, 'Phone: ')
    await waitFor(() => pc.doc.getText('body').toString() === 'Phone: Written on the PC.')

    // The first stored edit also wrote an hourly history snapshot to R2.
    const list = await api(`/api/projects/${projectId}/history/c1`, { token })
    expect(list.status).toBe(200)
    const { snapshots } = (await list.json()) as { snapshots: { at: number }[] }
    expect(snapshots.length).toBeGreaterThanOrEqual(1)
    const snap = await api(`/api/projects/${projectId}/history/c1/${snapshots[0]!.at}`, { token })
    const restored = new Y.Doc()
    Y.applyUpdate(restored, new Uint8Array(await snap.arrayBuffer()))
    expect(restored.getText('body').toString()).toContain('Written on the PC.')

    pc.close()
    phone.close()
  })

  it("refuses another user's project", async () => {
    const owner = await signUp()
    const intruder = await signUp()
    const projectId = crypto.randomUUID().replace(/-/g, '').slice(0, 16)
    expect(
      (await api(`/api/projects/${projectId}/claim`, { method: 'POST', token: owner })).status,
    ).toBe(200)
    expect(
      (await api(`/api/projects/${projectId}/claim`, { method: 'POST', token: intruder })).status,
    ).toBe(403)

    expect((await api(`/api/projects/${projectId}/history/c1`, { token: intruder })).status).toBe(
      403,
    )

    const wsBase = BASE!.replace(/^http/, 'ws')
    await expect(
      device(`${wsBase}/sync/project/${projectId}?ticket=${await ticket(intruder)}`),
    ).rejects.toThrow()
  })

  it('deleting an account erases its synced data and history', async () => {
    const email = `e2e-${crypto.randomUUID().slice(0, 8)}@example.test`
    const token = await signUp(email)
    const projectId = crypto.randomUUID().replace(/-/g, '').slice(0, 16)
    expect((await api(`/api/projects/${projectId}/claim`, { method: 'POST', token })).status).toBe(
      200,
    )
    const wsBase = BASE!.replace(/^http/, 'ws')
    const pc = await device(`${wsBase}/sync/project/${projectId}?ticket=${await ticket(token)}`)
    pc.doc.getText('body').insert(0, 'Private draft.')
    await new Promise((r) => setTimeout(r, 300))
    pc.close()

    const del = await api('/api/auth/delete-user', {
      method: 'POST',
      token,
      body: JSON.stringify({ password: 'correct horse battery' }),
    })
    expect(del.status).toBe(200)
    expect((await api('/api/sync/ticket', { method: 'POST', token })).status).toBe(401)

    // Same email signs up again and claims the same project id: nothing of the old data remains.
    const again = await signUp(email)
    expect(
      (await api(`/api/projects/${projectId}/claim`, { method: 'POST', token: again })).status,
    ).toBe(200)
    const history = await api(`/api/projects/${projectId}/history/c1`, { token: again })
    expect(((await history.json()) as { snapshots: unknown[] }).snapshots).toEqual([])
    const fresh = await device(`${wsBase}/sync/project/${projectId}?ticket=${await ticket(again)}`)
    expect(fresh.doc.getText('body').toString()).toBe('')
    fresh.close()
  })

  it('rejects requests without a session', async () => {
    expect((await api('/api/sync/ticket', { method: 'POST' })).status).toBe(401)
  })
})
