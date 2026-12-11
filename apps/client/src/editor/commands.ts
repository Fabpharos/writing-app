import {
  EditorSelection,
  type ChangeSpec,
  type EditorState,
  type StateCommand,
} from '@codemirror/state'

/**
 * Wraps each selection in `marker` (e.g. "*" for italic), or unwraps it if it is
 * already wrapped. With an empty selection, inserts a pair and puts the cursor inside.
 *
 * Markdown formatting can't cross a line break, so a selection is handled one line
 * at a time, without the spaces and line breaks at its edges. A triple-clicked line
 * (which includes the line break after it) becomes **line** rather than splitting
 * the markers across two lines.
 */
export function toggleWrap(marker: string): StateCommand {
  return ({ state, dispatch }) => {
    const len = marker.length
    const tr = state.changeByRange((range) => {
      if (range.empty) {
        return {
          changes: { from: range.from, insert: marker + marker },
          range: EditorSelection.cursor(range.from + len),
        }
      }

      const pieces = linePieces(state, range.from, range.to)
      if (!pieces.length) return { range }

      // Unwrap only if every line is already wrapped; otherwise wrap the rest.
      const states = pieces.map((p) => wrapState(state, p, marker))
      const unwrap = states.every((w) => w !== 'none')
      const specs: ChangeSpec[] = []
      pieces.forEach(({ from, to }, i) => {
        const w = states[i]
        if (unwrap && w === 'outside') {
          specs.push({ from: from - len, to: from }, { from: to, to: to + len })
        } else if (unwrap && w === 'inside') {
          specs.push({ from, to: from + len }, { from: to - len, to })
        } else if (!unwrap && w === 'none') {
          specs.push({ from, insert: marker }, { from: to, insert: marker })
        }
      })
      const changes = state.changes(specs)
      const first = pieces[0]!.from
      const last = pieces[pieces.length - 1]!.to
      return {
        changes,
        range: EditorSelection.range(changes.mapPos(first, 1), changes.mapPos(last, -1)),
      }
    })
    dispatch(state.update(tr, { scrollIntoView: true, userEvent: 'input.format' }))
    return true
  }
}

/** The selected part of each line, trimmed of surrounding spaces; empty parts skipped. */
function linePieces(state: EditorState, from: number, to: number): { from: number; to: number }[] {
  const pieces: { from: number; to: number }[] = []
  for (let pos = from; pos <= to;) {
    const line = state.doc.lineAt(pos)
    let start = Math.max(from, line.from)
    let end = Math.min(to, line.to)
    while (start < end && /\s/.test(state.sliceDoc(start, start + 1))) start++
    while (end > start && /\s/.test(state.sliceDoc(end - 1, end))) end--
    if (start < end) pieces.push({ from: start, to: end })
    pos = line.to + 1
  }
  return pieces
}

/** Whether a piece is wrapped: markers just outside it, markers inside its ends, or not. */
function wrapState(
  state: EditorState,
  { from, to }: { from: number; to: number },
  marker: string,
): 'outside' | 'inside' | 'none' {
  const len = marker.length
  if (
    state.sliceDoc(from - len, from) === marker &&
    state.sliceDoc(to, to + len) === marker &&
    !isLongerRun(state.sliceDoc(from - len - 1, from - len), marker)
  ) {
    return 'outside'
  }
  const inner = state.sliceDoc(from, to)
  if (inner.length >= 2 * len && inner.startsWith(marker) && inner.endsWith(marker)) {
    return 'inside'
  }
  return 'none'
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
