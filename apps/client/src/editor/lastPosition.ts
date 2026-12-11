import { EditorView, ViewPlugin } from '@codemirror/view'
import * as Y from 'yjs'

/**
 * Where you were in each chapter or note on this device: the cursor and the text at
 * the top of the screen. Kept as Yjs relative positions, so they stay on the same
 * words when text above them changes (on this device or another one).
 */
export interface Position {
  anchor: number
  head: number
  /** Position of the first line on screen, or null when scrolled to the very top. */
  top: number | null
}

interface Saved {
  anchor: unknown
  head: unknown
  top: unknown
  at: number
}

const KEY = 'spanreed:positions'
/** Oldest entries are dropped beyond this many documents. */
export const MAX_SAVED = 300
const SAVE_DELAY_MS = 400

function load(): Record<string, Saved> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, Saved>) : {}
  } catch {
    return {}
  }
}

function store(all: Record<string, Saved>): void {
  const ids = Object.keys(all)
  if (ids.length > MAX_SAVED) {
    ids.sort((a, b) => all[b]!.at - all[a]!.at)
    for (const id of ids.slice(MAX_SAVED)) delete all[id]
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    // Storage full or unavailable: losing your place isn't worth an error.
  }
}

const toRelative = (ytext: Y.Text, index: number): unknown =>
  Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(ytext, index))

function toIndex(ytext: Y.Text, json: unknown): number | null {
  if (!json || !ytext.doc) return null
  try {
    const abs = Y.createAbsolutePositionFromRelativePosition(
      Y.createRelativePositionFromJSON(json),
      ytext.doc,
    )
    if (!abs || abs.type !== ytext) return null
    return Math.min(abs.index, ytext.length)
  } catch {
    return null
  }
}

export function readPosition(docId: string, ytext: Y.Text): Position | null {
  const saved = load()[docId]
  if (!saved) return null
  const head = toIndex(ytext, saved.head)
  if (head === null) return null
  return {
    head,
    anchor: toIndex(ytext, saved.anchor) ?? head,
    top: saved.top === null ? null : toIndex(ytext, saved.top),
  }
}

export function writePosition(docId: string, ytext: Y.Text, pos: Position): void {
  const all = load()
  all[docId] = {
    anchor: toRelative(ytext, pos.anchor),
    head: toRelative(ytext, pos.head),
    top: pos.top === null ? null : toRelative(ytext, pos.top),
    at: Date.now(),
  }
  store(all)
}

/** The nearest ancestor that scrolls (the writing surface), or the page. */
function scrollParent(el: HTMLElement): HTMLElement {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node)
    if (overflowY === 'auto' || overflowY === 'scroll') return node
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement
}

/** The document position at the top of the visible area, or null if the text starts below it. */
function topOnScreen(view: EditorView, scroller: HTMLElement): number | null {
  const visibleTop = scroller.getBoundingClientRect().top
  if (visibleTop <= view.documentTop) return null
  const left = view.contentDOM.getBoundingClientRect().left
  return view.posAtCoords({ x: left + 2, y: visibleTop + 2 }, false)
}

/**
 * Saves the cursor and scroll position while you write, and puts them back when the
 * document is opened again. The cursor is restored by `restoreSelection` (at state
 * creation); this plugin restores the scroll position and keeps saving.
 */
export function rememberPosition(docId: string, ytext: Y.Text, saved: Position | null) {
  return ViewPlugin.define((view) => {
    // The editor isn't in the page yet while plugins start, so the scrolling
    // element is looked up on the first frame.
    let scroller: HTMLElement | null = null
    let top = saved?.top ?? null
    let timer: ReturnType<typeof setTimeout> | null = null
    let restoring = true

    const persist = () => {
      if (timer) clearTimeout(timer)
      timer = null
      if (scroller && !restoring && view.dom.isConnected) top = topOnScreen(view, scroller)
      const { anchor, head } = view.state.selection.main
      writePosition(docId, ytext, { anchor, head, top })
    }
    const schedule = () => {
      if (restoring) return
      if (timer) clearTimeout(timer)
      timer = setTimeout(persist, SAVE_DELAY_MS)
    }
    const onHide = () => {
      if (document.visibilityState === 'hidden') persist()
    }

    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', persist)

    // After the first layout (and any focus scrolling), bring back the old view.
    let frame = requestAnimationFrame(() => {
      scroller = scrollParent(view.dom)
      scroller.addEventListener('scroll', schedule, { passive: true })
      if (saved?.top != null) {
        view.dispatch({ effects: EditorView.scrollIntoView(saved.top, { y: 'start' }) })
      } else if (saved) {
        // Back to the very top, title included. Done through CodeMirror (not
        // scrollTop) so it doesn't later scroll to the cursor instead.
        const aboveText =
          view.documentTop - scroller.getBoundingClientRect().top + scroller.scrollTop
        view.dispatch({
          effects: EditorView.scrollIntoView(0, { y: 'start', yMargin: aboveText }),
        })
      }
      frame = requestAnimationFrame(() => {
        restoring = false
      })
    })

    return {
      update(update) {
        if (update.selectionSet || update.docChanged) schedule()
      },
      destroy() {
        cancelAnimationFrame(frame)
        scroller?.removeEventListener('scroll', schedule)
        document.removeEventListener('visibilitychange', onHide)
        window.removeEventListener('pagehide', persist)
        persist()
      },
    }
  })
}
