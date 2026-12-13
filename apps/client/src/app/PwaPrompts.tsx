import { useState } from 'react'
import { applyUpdate, dismissIosHint, isIOS, isStandalone, isTauri, usePwa } from './pwa'
import styles from './PwaPrompts.module.css'

/** A quiet bar shown when a new version of the app is ready. */
export function UpdateToast() {
  const ready = usePwa((s) => s.updateReady)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [percent, setPercent] = useState<number | null>(null)
  if (!ready) return null
  return (
    <div className={styles.toast} role="status">
      <span>
        {failed
          ? 'The update didn’t download. Check your connection and try again.'
          : 'A new version of Spanreed is ready.'}
      </span>
      <button
        className={styles.action}
        disabled={busy}
        onClick={() => {
          setBusy(true)
          setFailed(false)
          setPercent(null)
          applyUpdate(setPercent).catch((err: unknown) => {
            console.error(err)
            setBusy(false)
            setFailed(true)
          })
        }}
      >
        {busy
          ? percent === null
            ? 'Updating…'
            : `Updating… ${percent}%`
          : failed
            ? 'Try again'
            : isTauri
              ? 'Restart'
              : 'Reload'}
      </button>
    </div>
  )
}

/**
 * iOS can clear a website's storage after a few weeks without visits, but not an app
 * added to the Home Screen. Safari has no install prompt, so explain the steps once.
 */
export function IosInstallHint() {
  const dismissed = usePwa((s) => s.iosHintDismissed)
  if (isTauri || dismissed || !isIOS() || isStandalone()) return null
  return (
    <div className={styles.hint}>
      <p>
        <strong>Add Spanreed to your Home Screen</strong> so iOS keeps your writing safe on this
        device. Tap <em>Share</em>, then <em>Add to Home Screen</em>.
      </p>
      <button className={styles.action} onClick={dismissIosHint}>
        Got it
      </button>
    </div>
  )
}
