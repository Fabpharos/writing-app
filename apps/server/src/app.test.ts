import { describe, expect, it } from 'vitest'
import { app } from './app'

const env = {
  ALLOWED_ORIGINS: 'http://localhost:5173,tauri://localhost',
  PROJECT_ROOM: {},
} as unknown as Env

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
})
