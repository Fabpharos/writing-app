import { useState, type FormEvent } from 'react'
import { friendlyAuthError, resetPassword } from './account'
import styles from './SignInDialog.module.css'

/** Opened from the emailed link: /reset-password?token=… */
export function ResetPasswordScreen() {
  const token = new URLSearchParams(window.location.search).get('token') ?? ''
  const [password, setPassword] = useState('')
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await resetPassword(token, password)
      setDone(true)
    } catch (err) {
      setError(friendlyAuthError(err))
    } finally {
      setBusy(false)
    }
  }

  const backToApp = () => window.location.replace('/')

  return (
    <div className={styles.backdrop} style={{ background: 'var(--bg)' }}>
      <form className={styles.dialog} onSubmit={submit} aria-labelledby="reset-title">
        <h1 id="reset-title" className={styles.title}>
          Choose a new password
        </h1>
        {done ? (
          <>
            <p className={styles.notice} role="status">
              Your password has been changed. Sign in again on each of your devices; your writing is
              all still there.
            </p>
            <button type="button" className={styles.primary} onClick={backToApp}>
              Open Spanreed
            </button>
          </>
        ) : !token ? (
          <>
            <p className={styles.error}>
              This link is incomplete. Ask for a new one from the sign-in screen.
            </p>
            <button type="button" className={styles.primary} onClick={backToApp}>
              Open Spanreed
            </button>
          </>
        ) : (
          <>
            <label className={styles.field}>
              <span>New password</span>
              <input
                type="password"
                autoComplete="new-password"
                required
                minLength={10}
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <small>At least 10 characters.</small>
            </label>
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
            <button className={styles.primary} type="submit" disabled={busy}>
              {busy ? 'One moment…' : 'Save new password'}
            </button>
          </>
        )}
      </form>
    </div>
  )
}
