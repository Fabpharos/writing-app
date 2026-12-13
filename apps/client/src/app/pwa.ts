import { Workbox } from 'workbox-window'
import { create } from 'zustand'
import { downloadAndInstall, type DesktopUpdate } from './desktopUpdate'

/*
 * App updates and installation.
 *  - Web: the service worker (offline + updates) and the "install" affordances.
 *  - Desktop: Tauri's updater checks GitHub Releases for a newer signed build.
 * Either way, a ready update shows the same quiet "Reload" prompt.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

interface PwaState {
  /** A new version is downloaded and waiting. */
  updateReady: boolean
  /** Chromium's deferred install prompt, when the browser offers one. */
  installEvent: BeforeInstallPromptEvent | null
  iosHintDismissed: boolean
}

export const usePwa = create<PwaState>(() => ({
  updateReady: false,
  installEvent: null,
  iosHintDismissed: localStorage.getItem('spanreed:ios-hint-dismissed') === '1',
}))

export const isTauri = '__TAURI_INTERNALS__' in window

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

/** iPhone/iPad Safari (iPadOS reports itself as a Mac with touch). */
export const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)

let workbox: Workbox | null = null

let desktopUpdate: DesktopUpdate | null = null

async function checkDesktopUpdate() {
  try {
    const { check } = await import('@tauri-apps/plugin-updater')
    const update = await check({ timeout: 30_000 })
    if (update) {
      desktopUpdate = update
      usePwa.setState({ updateReady: true })
    }
  } catch {
    // Offline, or no release published yet: try again later.
  }
}

export function initPwa(): void {
  if (isTauri) {
    if (import.meta.env.PROD) {
      void checkDesktopUpdate()
      setInterval(() => void checkDesktopUpdate(), 6 * 60 * 60 * 1000)
    }
    return
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    usePwa.setState({ installEvent: e as BeforeInstallPromptEvent })
  })
  window.addEventListener('appinstalled', () => usePwa.setState({ installEvent: null }))

  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  workbox = new Workbox('/sw.js', { scope: '/' })
  workbox.addEventListener('waiting', () => usePwa.setState({ updateReady: true }))
  // Once the new worker takes over, reload so the page runs the new code.
  workbox.addEventListener('controlling', () => window.location.reload())
  void workbox.register()

  // Long writing sessions: look for updates hourly, not only on page load.
  setInterval(() => void workbox?.update(), 60 * 60 * 1000)
}

/**
 * Switches to the new version. Everything is already saved, so a reload is safe.
 * On desktop this downloads it first: `onProgress` gets the percentage, and it
 * rejects if the download fails or stalls, so the writer can try again.
 */
export async function applyUpdate(onProgress: (percent: number) => void): Promise<void> {
  if (desktopUpdate) {
    await downloadAndInstall(desktopUpdate, onProgress)
    const { relaunch } = await import('@tauri-apps/plugin-process')
    await relaunch()
    return
  }
  workbox?.messageSkipWaiting()
}

export async function promptInstall(): Promise<void> {
  const e = usePwa.getState().installEvent
  if (!e) return
  await e.prompt()
  await e.userChoice
  usePwa.setState({ installEvent: null })
}

export function dismissIosHint(): void {
  localStorage.setItem('spanreed:ios-hint-dismissed', '1')
  usePwa.setState({ iosHintDismissed: true })
}
