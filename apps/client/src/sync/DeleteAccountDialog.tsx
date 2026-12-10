import { useState, type FormEvent } from 'react'
import { Dialog } from '../ui/Dialog'
import { toast } from '../ui/toast'
import styles from './SignInDialog.module.css'
import { api, friendlyAuthError, useAccount } from './account'

/**
 * Deletes the account and everything the server holds for it: synced stories,
 * history snapshots, and the account itself. Writing saved on this device stays.
 */
export function DeleteAccountDialog({ onClose }: { onClose: () => void }) {
  const email = useAccount((s) => s.account?.email ?? '')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await api('/api/auth/delete-user', { method: 'POST', body: JSON.stringify({ password }) })
      useAccount.getState().setAccount(null)
      toast('Your account and its server copies have been deleted.', 4000)
      onClose()
    } catch (err) {
      setError(friendlyAuthError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog title="Delete account" onClose={onClose}>
      <form className={styles.stack} onSubmit={submit}>
        <p className={styles.lede}>
          This permanently deletes <strong>{email}</strong> and everything Spanreed’s server keeps
          for it: the synced copies of your stories and their version history. It can’t be undone.
        </p>
        <p className={styles.lede}>
          Writing saved on this device stays here. Your other devices keep theirs too, but stop
          syncing. To keep a copy of everything, use Export → Everything (backup) first.
        </p>
        <label className={styles.field}>
          <span>Password</span>
          <input
            type="password"
            autoComplete="current-password"
            required
            data-autofocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <button className={styles.danger} type="submit" disabled={busy || !password}>
          {busy ? 'Deleting…' : 'Delete my account'}
        </button>
      </form>
    </Dialog>
  )
}
