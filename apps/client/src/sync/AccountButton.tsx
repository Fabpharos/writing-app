import { useRef, useState } from 'react'
import { Menu } from '../ui/Menu'
import { toast } from '../ui/toast'
import { resendVerification, signOut, useAccount } from './account'
import styles from './AccountButton.module.css'
import { DeleteAccountDialog } from './DeleteAccountDialog'
import { SignInDialog } from './SignInDialog'
import { useSyncState, type SyncState } from './syncManager'

export const SYNC_LABEL: Record<SyncState, string> = {
  'signed-out': 'Saved on this device',
  offline: 'Offline · saved on this device',
  syncing: 'Syncing…',
  synced: 'Synced',
  limited: 'Sync paused: storage limit reached',
}

/** Sidebar footer: sign in, or the account with its sync state. */
export function AccountButton() {
  const account = useAccount((s) => s.account)
  const state = useSyncState((s) => s.state)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const anchor = useRef<HTMLButtonElement>(null)

  if (!account) {
    return (
      <>
        <button className={styles.button} onClick={() => setDialogOpen(true)}>
          <span className={styles.dot} data-state="signed-out" aria-hidden="true" />
          <span className={styles.text}>
            <span className={styles.primary}>Sign in to sync</span>
            <span className={styles.secondary}>Saved on this device only</span>
          </span>
        </button>
        {dialogOpen && <SignInDialog onClose={() => setDialogOpen(false)} />}
      </>
    )
  }

  return (
    <>
      <button
        ref={anchor}
        className={styles.button}
        onClick={() => setMenuOpen(true)}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
      >
        <span className={styles.dot} data-state={state} aria-hidden="true" />
        <span className={styles.text}>
          <span className={styles.primary}>{account.email}</span>
          <span className={styles.secondary}>
            {account.emailVerified === false && state === 'synced'
              ? 'Synced · email not confirmed'
              : SYNC_LABEL[state]}
          </span>
        </span>
      </button>
      {menuOpen && (
        <Menu
          anchor={anchor}
          items={[
            ...(account.emailVerified === false
              ? [
                  {
                    label: 'Resend confirmation email',
                    onSelect: () =>
                      void resendVerification()
                        .then(() => toast('Sent. Check your inbox for the link.'))
                        .catch(() => toast('Couldn’t send it right now. Try again later.')),
                  },
                ]
              : []),
            { label: 'Delete account…', onSelect: () => setDeleting(true) },
            { separator: true },
            { label: 'Sign out', onSelect: () => void signOut() },
          ]}
          onClose={() => setMenuOpen(false)}
        />
      )}
      {deleting && <DeleteAccountDialog onClose={() => setDeleting(false)} />}
    </>
  )
}
