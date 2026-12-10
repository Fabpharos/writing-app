/*
 * Sync tickets: short-lived signed tokens for opening a WebSocket.
 * Browsers can't set an Authorization header on a WebSocket, and putting the
 * long-lived session token in a URL would leak it into logs. So the client
 * trades its session for a ticket over normal HTTPS, then connects with that.
 *
 * Format: base64url(userId) "." expiresAtSeconds "." base64url(HMAC-SHA256)
 */

export const TICKET_TTL_SECONDS = 60

const enc = new TextEncoder()

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

const fromB64url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

async function key(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )
}

export async function signTicket(
  secret: string,
  userId: string,
  now = Date.now(),
): Promise<string> {
  const exp = Math.floor(now / 1000) + TICKET_TTL_SECONDS
  const body = `${b64url(enc.encode(userId))}.${exp}`
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await key(secret), enc.encode(body)))
  return `${body}.${b64url(sig)}`
}

/** Returns the user id, or null if the ticket is forged, malformed or expired. */
export async function verifyTicket(
  secret: string,
  ticket: string,
  now = Date.now(),
): Promise<string | null> {
  const parts = ticket.split('.')
  if (parts.length !== 3) return null
  const [user, expStr, sig] = parts as [string, string, string]
  try {
    const ok = await crypto.subtle.verify(
      'HMAC',
      await key(secret),
      fromB64url(sig),
      enc.encode(`${user}.${expStr}`),
    )
    if (!ok) return null
    const exp = Number(expStr)
    if (!Number.isInteger(exp) || exp * 1000 < now) return null
    return new TextDecoder().decode(fromB64url(user))
  } catch {
    return null
  }
}
