import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type * as Y from 'yjs'
import { acquireDoc, releaseDoc, type OpenDoc } from './docStore'

/** Opens a named Y.Doc for as long as the component is mounted. */
export function useYDoc(name: string | null): { doc: Y.Doc; ready: boolean } | null {
  const [state, setState] = useState<{ name: string; open: OpenDoc; ready: boolean } | null>(null)

  useEffect(() => {
    if (!name) return
    const open = acquireDoc(name)
    let cancelled = false
    // Defer so the setState happens outside the effect body.
    queueMicrotask(() => {
      if (!cancelled) setState({ name, open, ready: open.isReady() })
    })
    void open.ready.then(() => {
      if (!cancelled) setState({ name, open, ready: true })
    })
    return () => {
      cancelled = true
      releaseDoc(name)
    }
  }, [name])

  // Stable object identity while nothing changes, so it's safe in effect dependencies.
  return useMemo(
    () =>
      name && state && state.name === name ? { doc: state.open.doc, ready: state.ready } : null,
    [name, state],
  )
}

/**
 * Reads a value derived from a Y.Doc and re-renders when the doc changes.
 * The derived value is cached until the next update, as useSyncExternalStore requires.
 */
export function useDocValue<T>(
  doc: Y.Doc | null | undefined,
  read: (doc: Y.Doc) => T,
  empty: T,
): T {
  const store = useMemo(() => {
    if (!doc) return null
    let cached: T | undefined
    let stale = true
    return {
      subscribe(notify: () => void) {
        const onUpdate = () => {
          stale = true
          notify()
        }
        doc.on('update', onUpdate)
        return () => doc.off('update', onUpdate)
      },
      get(): T {
        if (stale) {
          cached = read(doc)
          stale = false
        }
        return cached as T
      },
    }
    // `read` is expected to be a stable module-level function.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc])

  return useSyncExternalStore(
    store ? store.subscribe : noopSubscribe,
    store ? store.get : () => empty,
  )
}

const noopSubscribe = () => () => {}
