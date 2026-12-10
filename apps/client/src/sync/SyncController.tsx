import { useEffect } from 'react'
import { useUi } from '../app/uiStore'
import { useAccount } from './account'
import { syncManager } from './syncManager'

/** Starts and stops sync as the account and the open project change. Renders nothing. */
export function SyncController() {
  const account = useAccount((s) => s.account)
  const activeProjectId = useUi((s) => s.activeProjectId)

  useEffect(() => {
    syncManager.setActiveProject(activeProjectId)
  }, [activeProjectId])

  useEffect(() => {
    if (account) syncManager.start(account)
    else syncManager.stop()
  }, [account])

  return null
}
