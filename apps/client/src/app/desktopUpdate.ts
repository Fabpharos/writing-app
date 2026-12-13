/*
 * Downloading a desktop update. Tauri's updater has no time limit of its own, so a
 * connection that goes quiet would leave the app on "Updating…" forever.
 */

/** The part of Tauri's `Update` used here. */
export interface DesktopUpdate {
  download(
    onEvent?: (
      event:
        | { event: 'Started'; data: { contentLength?: number } }
        | { event: 'Progress'; data: { chunkLength: number } }
        | { event: 'Finished' },
    ) => void,
    options?: { timeout?: number },
  ): Promise<void>
  install(): Promise<void>
}

/** Give up when nothing has arrived for this long. Slow but moving downloads carry on. */
export const STALL_MS = 30_000
/** Also ends the request itself, so an abandoned download doesn't linger. */
const MAX_DOWNLOAD_MS = 15 * 60_000

/**
 * Downloads the update, then installs it. Rejects if the download fails or stalls;
 * a stalled download is never installed, even if it finishes later.
 * `onProgress` gets a whole percentage, when the size is known.
 */
export async function downloadAndInstall(
  update: DesktopUpdate,
  onProgress: (percent: number) => void,
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  let gaveUp = false
  let giveUp: (reason: Error) => void = () => {}
  const stalled = new Promise<never>((_, reject) => (giveUp = reject))
  const restartTimer = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      gaveUp = true
      giveUp(new Error('The update download stalled.'))
    }, STALL_MS)
  }
  restartTimer()
  let total = 0
  let received = 0
  try {
    await Promise.race([
      stalled,
      update.download(
        (e) => {
          if (gaveUp) return
          restartTimer()
          if (e.event === 'Started') total = e.data.contentLength ?? 0
          else if (e.event === 'Progress') {
            received += e.data.chunkLength
            if (total > 0) onProgress(Math.min(100, Math.floor((received / total) * 100)))
          }
        },
        { timeout: MAX_DOWNLOAD_MS },
      ),
    ])
  } finally {
    clearTimeout(timer)
  }
  await update.install()
}
