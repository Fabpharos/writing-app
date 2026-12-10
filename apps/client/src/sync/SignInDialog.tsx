import { useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { friendlyAuthError, signIn, signUp } from './account'
import styles from './SignInDialog.module.css'

interface Props {
  onClose: () => void
}

/** Sign in or create an account. Writing keeps working without one; this only turns on sync. */
export function SignInDialog({ onClose }: Props) {
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await (mode === 'sign-in' ? signIn(email, password) : signUp(email, password))
      onClose()
    } catch (err) {
      setError(friendlyAuthError(err))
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
          {mode === 'sign-in' ? 'Sign in to sync' : 'Create an account'}
        </h2>
        <p className={styles.lede}>
          Your writing is already saved on this device. An account keeps it in step across your
          other devices and backs it up.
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
        <label className={styles.field}>
          <span>Password</span>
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

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        <button className={styles.primary} type="submit" disabled={busy}>
          {busy ? 'One moment…' : mode === 'sign-in' ? 'Sign in' : 'Create account'}
        </button>

        <p className={styles.switch}>
          {mode === 'sign-in' ? 'New here?' : 'Already have an account?'}{' '}
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')
              setError(null)
            }}
          >
            {mode === 'sign-in' ? 'Create an account' : 'Sign in'}
          </button>
        </p>
      </form>
    </div>,
    document.body,
  )
}
