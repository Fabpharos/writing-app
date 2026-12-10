import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/*
 * Account state and the few Better Auth endpoints the app uses.
 * Sessions use a bearer token (stored on this device) rather than cookies, so the
 * same code works in the web app and the desktop app, whatever their origin.
 */

export const API_URL: string =
  (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:8787'

export interface Account {
  token: string
  userId: string
  email: string
}

interface AccountState {
  account: Account | null
  setAccount: (a: Account | null) => void
}

export const useAccount = create<AccountState>()(
  persist(
    (set) => ({
      account: null,
      setAccount: (account) => set({ account }),
    }),
    { name: 'spanreed:account' },
  ),
)

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message?: string,
  ) {
    super(message ?? code)
  }
}

export async function api<T>(
  path: string,
  init: RequestInit = {},
): Promise<{ data: T; res: Response }> {
  const headers = new Headers(init.headers)
  if (init.body) headers.set('Content-Type', 'application/json')
  const token = useAccount.getState().account?.token
  if (token && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`)

  let res: Response
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, headers })
  } catch {
    throw new ApiError(0, 'network', 'Can’t reach the sync server. Check your connection.')
  }
  const data = (await res.json().catch(() => ({}))) as T & {
    message?: string
    code?: string
    error?: string
  }
  if (!res.ok) {
    if (res.status === 401 && token) useAccount.getState().setAccount(null)
    throw new ApiError(res.status, data.code ?? data.error ?? 'error', data.message)
  }
  return { data, res }
}

interface AuthResponse {
  user: { id: string; email: string }
}

async function authenticate(path: string, body: object): Promise<Account> {
  const { data, res } = await api<AuthResponse>(path, {
    method: 'POST',
    body: JSON.stringify(body),
  })
  const token = res.headers.get('set-auth-token')
  if (!token) throw new ApiError(500, 'no_token', 'The server didn’t return a session.')
  const account = { token, userId: data.user.id, email: data.user.email }
  useAccount.getState().setAccount(account)
  return account
}

export function signIn(email: string, password: string) {
  return authenticate('/api/auth/sign-in/email', { email, password })
}

export function signUp(email: string, password: string) {
  // Better Auth requires a display name; the part before the @ will do for now.
  return authenticate('/api/auth/sign-up/email', { email, password, name: email.split('@')[0] })
}

export async function signOut() {
  try {
    await api('/api/auth/sign-out', { method: 'POST', body: '{}' })
  } catch {
    // Signing out locally is what matters; the server session expires on its own.
  }
  useAccount.getState().setAccount(null)
}

/** Turns Better Auth error codes into something a writer can act on. */
export function friendlyAuthError(err: unknown): string {
  if (!(err instanceof ApiError)) return 'Something went wrong. Please try again.'
  switch (err.code) {
    case 'INVALID_EMAIL_OR_PASSWORD':
      return 'That email and password don’t match.'
    case 'USER_ALREADY_EXISTS':
    case 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL':
      return 'There’s already an account with that email. Try signing in.'
    case 'PASSWORD_TOO_SHORT':
      return 'Use at least 10 characters for your password.'
    case 'INVALID_EMAIL':
      return 'That doesn’t look like an email address.'
    case 'network':
      return err.message
    default:
      return err.message || 'Something went wrong. Please try again.'
  }
}
