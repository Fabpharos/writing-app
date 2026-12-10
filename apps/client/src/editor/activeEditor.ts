import type { StateCommand } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { create } from 'zustand'

/**
 * The editor currently on screen, so controls outside it (the phone keyboard bar)
 * can run editor commands. `focused` drives whether that bar is shown.
 */
export const useActiveEditor = create<{ view: EditorView | null; focused: boolean }>(() => ({
  view: null,
  focused: false,
}))

export function runOnEditor(command: StateCommand | ((view: EditorView) => boolean)): void {
  const view = useActiveEditor.getState().view
  if (!view) return
  ;(command as (target: EditorView) => boolean)(view)
  view.focus()
}
