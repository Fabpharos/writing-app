import { EditorSelection, type StateCommand } from '@codemirror/state'

/**
 * Wraps each selection in `marker` (e.g. "*" for italic), or unwraps it if it is
 * already wrapped. With an empty selection, inserts a pair and puts the cursor inside.
 */
export function toggleWrap(marker: string): StateCommand {
  return ({ state, dispatch }) => {
    const len = marker.length
    const tr = state.changeByRange((range) => {
      const before = state.sliceDoc(range.from - len, range.from)
      const after = state.sliceDoc(range.to, range.to + len)
      const inner = state.sliceDoc(range.from, range.to)

      // Selection sits just inside the markers: remove them.
      if (
        before === marker &&
        after === marker &&
        !isLongerRun(state.sliceDoc(range.from - len - 1, range.from - len), marker)
      ) {
        return {
          changes: [
            { from: range.from - len, to: range.from },
            { from: range.to, to: range.to + len },
          ],
          range: EditorSelection.range(range.from - len, range.to - len),
        }
      }
      // Selection includes the markers: remove them.
      if (inner.length >= 2 * len && inner.startsWith(marker) && inner.endsWith(marker)) {
        return {
          changes: [
            { from: range.from, to: range.from + len },
            { from: range.to - len, to: range.to },
          ],
          range: EditorSelection.range(range.from, range.to - 2 * len),
        }
      }
      return {
        changes: [
          { from: range.from, insert: marker },
          { from: range.to, insert: marker },
        ],
        range: EditorSelection.range(range.from + len, range.to + len),
      }
    })
    dispatch(state.update(tr, { scrollIntoView: true, userEvent: 'input.format' }))
    return true
  }
}

// "**bold**" selected as "bold" should not be treated as italic-wrapped.
function isLongerRun(charBefore: string, marker: string): boolean {
  return marker === '*' && charBefore === '*'
}

/** Inserts a scene break on its own line, with blank lines around it. */
export const insertSceneBreak: StateCommand = ({ state, dispatch }) => {
  const tr = state.changeByRange((range) => {
    const line = state.doc.lineAt(range.head)
    const atLineStart = range.head === line.from && line.length === 0
    const text = (atLineStart ? '' : '\n\n') + '***\n\n'
    return {
      changes: { from: range.head, to: range.head, insert: text },
      range: EditorSelection.cursor(range.head + text.length),
    }
  })
  dispatch(state.update(tr, { scrollIntoView: true, userEvent: 'input' }))
  return true
}

/** Inserts a writer's note after the selection (or at the cursor) and puts the cursor inside it. */
export const insertNote: StateCommand = ({ state, dispatch }) => {
  const tr = state.changeByRange((range) => {
    const before = state.sliceDoc(range.to - 1, range.to)
    const open = (before && !/\s/.test(before) ? ' ' : '') + '<!-- '
    return {
      changes: { from: range.to, insert: open + ' -->' },
      range: EditorSelection.cursor(range.to + open.length),
    }
  })
  dispatch(state.update(tr, { scrollIntoView: true, userEvent: 'input' }))
  return true
}
