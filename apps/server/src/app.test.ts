import { describe, expect, it } from 'vitest'
import { app } from './app'

const env = {
  ALLOWED_ORIGINS: 'http://localhost:5173,tauri://localhost',
  BETTER_AUTH_URL: 'http://localhost:8787',
  BETTER_AUTH_SECRET: 'test-secret-that-is-long-enough',
  SYNC_ROOM: {},
  DB: {},
} as unknown as Env

describe('rate limits', () => {
  const limitedEnv = (allow: boolean, seen: string[]) =>
    ({
      ...env,
      AUTH_LIMITER: {
        limit: async ({ key }: { key: string }) => (seen.push(key), { success: allow }),
      },
      API_LIMITER: {
        limit: async ({ key }: { key: string }) => (seen.push(key), { success: allow }),
      },
    }) as unknown as Env

  it('returns 429 when the limiter says no', async () => {
    const seen: string[] = []
    const res = await app.request(
      '/api/auth/sign-in/email',
      { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.9' } },
      limitedEnv(false, seen),
    )
    expect(res.status).toBe(429)
    expect(seen).toEqual(['auth:203.0.113.9'])
  })

  it('uses the general limiter for other API routes and skips health checks', async () => {
    const seen: string[] = []
    await app.request('/api/sync/ticket', { method: 'POST' }, limitedEnv(false, seen))
    await app.request('/api/health', {}, limitedEnv(false, seen))
    expect(seen).toEqual(['api:unknown'])
  })
})

describe('API', () => {
  it('reports health', async () => {
    const res = await app.request('/api/health', {}, env)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true, service: 'spanreed' })
  })

  it('allows CORS from the web app origin', async () => {
    const res = await app.request(
      '/api/health',
      { headers: { Origin: 'http://localhost:5173' } },
      env,
    )
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:5173')
  })

  it('does not allow CORS from unknown origins', async () => {
    const res = await app.request(
      '/api/health',
      { headers: { Origin: 'https://evil.example' } },
      env,
    )
    expect(res.headers.get('access-control-allow-origin')).toBeNull()
  })

  it('returns JSON 404s', async () => {
    const res = await app.request('/api/nope', {}, env)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'not_found' })
  })

  it('refuses sync sockets without a valid ticket', async () => {
    const res = await app.request(
      '/sync/library?ticket=forged',
      { headers: { Upgrade: 'websocket' } },
      env,
    )
    expect(res.status).toBe(401)
  })

  it('requires a WebSocket upgrade for sync routes', async () => {
    const res = await app.request('/sync/library', {}, env)
    expect(res.status).toBe(426)
  })

  it('exposes the bearer token header to the web app', async () => {
    const res = await app.request(
      '/api/health',
      {
        method: 'OPTIONS',
        headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'POST' },
      },
      env,
    )
    expect(res.headers.get('access-control-allow-headers')).toContain('Authorization')
  })
})
