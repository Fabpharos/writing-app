import { type Extension, type Range } from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
} from '@codemirror/view'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/** Writing-mode preferences for this device. */
export const useWritingModes = create<{
  typewriter: boolean
  dimOthers: boolean
  toggleTypewriter: () => void
  toggleDimOthers: () => void
}>()(
  persist(
    (set) => ({
      typewriter: false,
      dimOthers: false,
      toggleTypewriter: () => set((s) => ({ typewriter: !s.typewriter })),
      toggleDimOthers: () => set((s) => ({ dimOthers: !s.dimOthers })),
    }),
    { name: 'spanreed:writing-modes' },
  ),
)

/** Keeps the line being written in the middle of the screen, like a typewriter. */
const typewriterScroll = ViewPlugin.fromClass(
  class {
    update(u: ViewUpdate) {
      if (!u.view.hasFocus || !(u.selectionSet || u.docChanged)) return
      const head = u.state.selection.main.head
      // Can't dispatch during an update; do it right after.
      queueMicrotask(() => {
        if (u.view.state.selection.main.head !== head) return
        u.view.dispatch({ effects: EditorView.scrollIntoView(head, { y: 'center' }) })
      })
    }
  },
)

const typewriterTheme = EditorView.theme({
  // Room below the last line so it, too, can sit in the middle.
  '.cm-content': { paddingBottom: '50vh' },
})

const dimmed = Decoration.line({ class: 'cm-dimmed' })

/** Fades every paragraph except the one with the cursor. */
const dimOthers = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet
    constructor(view: EditorView) {
      this.decorations = this.build(view)
    }
    update(u: ViewUpdate) {
      if (u.docChanged || u.selectionSet || u.viewportChanged || u.focusChanged) {
        this.decorations = this.build(u.view)
      }
    }
    build(view: EditorView): DecorationSet {
      if (!view.hasFocus) return Decoration.none
      const active = view.state.doc.lineAt(view.state.selection.main.head).number
      const decos: Range<Decoration>[] = []
      for (const { from, to } of view.visibleRanges) {
        for (let pos = from; pos <= to;) {
          const line = view.state.doc.lineAt(pos)
          if (line.number !== active && line.length > 0) decos.push(dimmed.range(line.from))
          pos = line.to + 1
        }
      }
      return Decoration.set(decos)
    }
  },
  { decorations: (v) => v.decorations },
)

const dimTheme = EditorView.theme({
  '.cm-line': { transition: 'opacity 200ms ease' },
  '.cm-dimmed': { opacity: '0.3' },
})

export function writingModeExtensions(modes: {
  typewriter: boolean
  dimOthers: boolean
}): Extension {
  return [
    modes.typewriter ? [typewriterScroll, typewriterTheme] : [],
    modes.dimOthers ? [dimOthers, dimTheme] : [],
  ]
}
