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
  /** False until the address is confirmed via the emailed link. */
  emailVerified: boolean
}

/** Where email links should bring people back to (the web app; the desktop app has no URL). */
export const webAppUrl = (): string | undefined =>
  window.location.protocol.startsWith('http') ? window.location.origin : undefined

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
  user: { id: string; email: string; emailVerified?: boolean }
}

const captchaHeader = (token?: string | null): HeadersInit =>
  token ? { 'x-captcha-response': token } : {}

async function authenticate(path: string, body: object, captcha?: string | null): Promise<Account> {
  const { data, res } = await api<AuthResponse>(path, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: captchaHeader(captcha),
  })
  const token = res.headers.get('set-auth-token')
  if (!token) throw new ApiError(500, 'no_token', 'The server didn’t return a session.')
  const account = {
    token,
    userId: data.user.id,
    email: data.user.email,
    emailVerified: !!data.user.emailVerified,
  }
  useAccount.getState().setAccount(account)
  return account
}

export function signIn(email: string, password: string) {
  return authenticate('/api/auth/sign-in/email', { email, password })
}

export function signUp(email: string, password: string, captcha?: string | null) {
  // Better Auth requires a display name; the part before the @ will do for now.
  const back = webAppUrl()
  return authenticate(
    '/api/auth/sign-up/email',
    {
      email,
      password,
      name: email.split('@')[0],
      ...(back ? { callbackURL: `${back}/?email-verified=1` } : {}),
    },
    captcha,
  )
}

export async function signOut() {
  try {
    await api('/api/auth/sign-out', { method: 'POST', body: '{}' })
  } catch {
    // Signing out locally is what matters; the server session expires on its own.
  }
  useAccount.getState().setAccount(null)
}

/** Re-reads the session: picks up a newly verified email, and signs out if the session ended. */
export async function refreshAccount(): Promise<void> {
  const current = useAccount.getState().account
  if (!current) return
  try {
    const { data } = await api<{ user: AuthResponse['user'] } | null>('/api/auth/get-session')
    if (!data?.user) {
      useAccount.getState().setAccount(null)
      return
    }
    useAccount.getState().setAccount({ ...current, emailVerified: !!data.user.emailVerified })
  } catch {
    // Offline: keep the stored account; sync will retry.
  }
}

export async function resendVerification(): Promise<void> {
  const account = useAccount.getState().account
  if (!account) return
  const back = webAppUrl()
  await api('/api/auth/send-verification-email', {
    method: 'POST',
    body: JSON.stringify({
      email: account.email,
      ...(back ? { callbackURL: `${back}/?email-verified=1` } : {}),
    }),
  })
}

/** Emails a reset link. Always "succeeds" so it can't be used to check who has an account. */
export async function requestPasswordReset(email: string, captcha?: string | null): Promise<void> {
  const back = webAppUrl() ?? API_URL
  await api('/api/auth/request-password-reset', {
    method: 'POST',
    headers: captchaHeader(captcha),
    body: JSON.stringify({ email, redirectTo: `${back}/reset-password` }),
  })
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  await api('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, newPassword }),
  })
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
    case 'MISSING_RESPONSE':
    case 'VERIFICATION_FAILED':
      return 'The bot check didn’t go through. Please try again (or create your account in the web app).'
    case 'EMAIL_NOT_VERIFIED':
      return 'Please confirm your email first: check your inbox for the link.'
    case 'INVALID_TOKEN':
      return 'That reset link has expired or was already used. Ask for a new one.'
    case 'INVALID_EMAIL':
      return 'That doesn’t look like an email address.'
    case 'network':
      return err.message
    default:
      return err.message || 'Something went wrong. Please try again.'
  }
}
