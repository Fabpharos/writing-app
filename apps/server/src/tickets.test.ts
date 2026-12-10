import { describe, expect, it } from 'vitest'
import { signTicket, TICKET_TTL_SECONDS, verifyTicket } from './tickets'

const SECRET = 'test-secret-that-is-long-enough'

describe('sync tickets', () => {
  it('round-trips the user id', async () => {
    const t = await signTicket(SECRET, 'user_123')
    expect(await verifyTicket(SECRET, t)).toBe('user_123')
  })

  it('rejects tickets signed with another secret', async () => {
    const t = await signTicket('another-secret', 'user_123')
    expect(await verifyTicket(SECRET, t)).toBeNull()
  })

  it('rejects tampered tickets', async () => {
    const t = await signTicket(SECRET, 'user_123')
    const [, exp, sig] = t.split('.')
    const forged = `${btoa('admin')}.${exp}.${sig}`
    expect(await verifyTicket(SECRET, forged)).toBeNull()
    expect(await verifyTicket(SECRET, 'garbage')).toBeNull()
    expect(await verifyTicket(SECRET, '')).toBeNull()
  })

  it('expires', async () => {
    const now = Date.UTC(2026, 11, 10)
    const t = await signTicket(SECRET, 'user_123', now)
    expect(await verifyTicket(SECRET, t, now + (TICKET_TTL_SECONDS - 1) * 1000)).toBe('user_123')
    expect(await verifyTicket(SECRET, t, now + (TICKET_TTL_SECONDS + 1) * 1000)).toBeNull()
  })
})
