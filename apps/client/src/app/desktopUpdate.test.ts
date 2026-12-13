import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { downloadAndInstall, STALL_MS, type DesktopUpdate } from './desktopUpdate'

type OnEvent = NonNullable<Parameters<DesktopUpdate['download']>[0]>

/** A download the test moves along by hand. */
function fakeUpdate() {
  let emit: OnEvent = () => {}
  let finish = () => {}
  let fail: (e: Error) => void = () => {}
  const install = vi.fn(async () => {})
  const download = vi.fn((onEvent?: OnEvent) => {
    emit = onEvent ?? emit
    return new Promise<void>((resolve, reject) => {
      finish = resolve
      fail = reject
    })
  })
  return {
    update: { download, install } satisfies DesktopUpdate,
    install,
    emit: (e: Parameters<OnEvent>[0]) => emit(e),
    finish: () => finish(),
    fail: (e: Error) => fail(e),
  }
}

describe('downloadAndInstall', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('reports progress, then installs', async () => {
    const f = fakeUpdate()
    const progress: number[] = []
    const done = downloadAndInstall(f.update, (p) => progress.push(p))
    f.emit({ event: 'Started', data: { contentLength: 200 } })
    f.emit({ event: 'Progress', data: { chunkLength: 50 } })
    f.emit({ event: 'Progress', data: { chunkLength: 150 } })
    expect(f.install).not.toHaveBeenCalled()
    f.finish()
    await done
    expect(progress).toEqual([25, 100])
    expect(f.install).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('gives up when the connection never answers', async () => {
    const f = fakeUpdate()
    const done = expect(downloadAndInstall(f.update, () => {})).rejects.toThrow('stalled')
    await vi.advanceTimersByTimeAsync(STALL_MS)
    await done
  })

  it('gives up when it stops partway, and never installs a late finish', async () => {
    const f = fakeUpdate()
    const done = expect(downloadAndInstall(f.update, () => {})).rejects.toThrow('stalled')
    f.emit({ event: 'Started', data: { contentLength: 200 } })
    f.emit({ event: 'Progress', data: { chunkLength: 50 } })
    await vi.advanceTimersByTimeAsync(STALL_MS)
    await done
    f.finish()
    await vi.advanceTimersByTimeAsync(1000)
    expect(f.install).not.toHaveBeenCalled()
  })

  it('lets a slow download that keeps moving finish', async () => {
    const f = fakeUpdate()
    const done = downloadAndInstall(f.update, () => {})
    for (let i = 0; i < 10; i++) {
      await vi.advanceTimersByTimeAsync(STALL_MS - 1000)
      f.emit({ event: 'Progress', data: { chunkLength: 1 } })
    }
    f.finish()
    await done
    expect(f.install).toHaveBeenCalledOnce()
  })

  it('passes on a failed download', async () => {
    const f = fakeUpdate()
    const done = expect(downloadAndInstall(f.update, () => {})).rejects.toThrow('offline')
    f.fail(new Error('offline'))
    await done
    expect(f.install).not.toHaveBeenCalled()
  })
})
