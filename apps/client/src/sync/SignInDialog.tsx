import { useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { friendlyAuthError, requestPasswordReset, signIn, signUp } from './account'
import styles from './SignInDialog.module.css'
import { TURNSTILE_SITE_KEY, Turnstile } from './Turnstile'

interface Props {
  onClose: () => void
}

type Mode = 'sign-in' | 'sign-up' | 'forgot'

const TITLE: Record<Mode, string> = {
  'sign-in': 'Sign in to sync',
  'sign-up': 'Create an account',
  forgot: 'Reset your password',
}

/** Sign in, create an account, or ask for a reset link. Writing never needs an account. */
export function SignInDialog({ onClose }: Props) {
  const [mode, setMode] = useState<Mode>('sign-in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [captcha, setCaptcha] = useState<string | null>(null)

  const needsCaptcha = !!TURNSTILE_SITE_KEY && mode !== 'sign-in'

  const switchTo = (next: Mode) => {
    setMode(next)
    setError(null)
    setNotice(null)
    setCaptcha(null)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (needsCaptcha && !captcha) {
      setError('Please complete the check above the button.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      if (mode === 'sign-in') {
        await signIn(email, password)
        onClose()
      } else if (mode === 'sign-up') {
        await signUp(email, password, captcha)
        onClose()
      } else {
        await requestPasswordReset(email, captcha)
        setNotice(
          'If there’s an account for that address, a reset link is on its way. It works for one hour.',
        )
      }
    } catch (err) {
      setError(friendlyAuthError(err))
      setCaptcha(null) // tokens are single-use
    } finally {
      setBusy(false)
    }
  }

  return createPortal(
    <div className={styles.backdrop} onPointerDown={onClose}>
      <form
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="signin-title"
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            onClose()
          }
        }}
        onSubmit={submit}
      >
        <h2 id="signin-title" className={styles.title}>
          {TITLE[mode]}
        </h2>
        <p className={styles.lede}>
          {mode === 'forgot'
            ? 'We’ll email you a link to choose a new password. Your writing isn’t affected.'
            : 'Your writing is already saved on this device. An account keeps it in step across your other devices and backs it up.'}
        </p>

        <label className={styles.field}>
          <span>Email</span>
          <input
            type="email"
            autoComplete="email"
            required
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>

        {mode !== 'forgot' && (
          <label className={styles.field}>
            <span className={styles.labelRow}>
              Password
              {mode === 'sign-in' && (
                <button
                  type="button"
                  className={styles.inlineLink}
                  onClick={() => switchTo('forgot')}
                >
                  Forgot password?
                </button>
              )}
            </span>
            <input
              type="password"
              autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
              required
              minLength={mode === 'sign-up' ? 10 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {mode === 'sign-up' && <small>At least 10 characters.</small>}
          </label>
        )}

        {needsCaptcha && <Turnstile key={mode} onToken={setCaptcha} />}

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className={styles.notice} role="status">
            {notice}
          </p>
        )}

        {!notice && (
          <button className={styles.primary} type="submit" disabled={busy}>
            {busy
              ? 'One moment…'
              : mode === 'sign-in'
                ? 'Sign in'
                : mode === 'sign-up'
                  ? 'Create account'
                  : 'Send reset link'}
          </button>
        )}

        {mode === 'sign-up' && (
          <p className={styles.fine}>
            By creating an account you agree to the{' '}
            <a href="/terms.html" target="_blank" rel="noreferrer">
              Terms
            </a>{' '}
            and{' '}
            <a href="/privacy.html" target="_blank" rel="noreferrer">
              Privacy Policy
            </a>
            . You must be at least 13 (16 in the EU and UK).
          </p>
        )}

        <p className={styles.switch}>
          {mode === 'sign-in' ? 'New here?' : mode === 'sign-up' ? 'Already have an account?' : ''}{' '}
          <button
            type="button"
            onClick={() => switchTo(mode === 'sign-in' ? 'sign-up' : 'sign-in')}
          >
            {mode === 'sign-in'
              ? 'Create an account'
              : mode === 'sign-up'
                ? 'Sign in'
                : 'Back to sign in'}
          </button>
        </p>
      </form>
    </div>,
    document.body,
  )
}
