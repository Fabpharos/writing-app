import { EditorSelection, EditorState, type StateCommand } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { insertNote, insertSceneBreak, toggleWrap } from './commands'

function run(cmd: StateCommand, doc: string, from: number, to = from) {
  let state = EditorState.create({ doc, selection: EditorSelection.range(from, to) })
  cmd({ state, dispatch: (tr) => (state = tr.state) })
  const sel = state.selection.main
  return { text: state.doc.toString(), selected: state.sliceDoc(sel.from, sel.to) }
}

describe('toggleWrap', () => {
  it('wraps a selection in italics', () => {
    expect(run(toggleWrap('*'), 'she said no', 9, 11)).toEqual({
      text: 'she said *no*',
      selected: 'no',
    })
  })

  it('unwraps when the selection is just inside the markers', () => {
    expect(run(toggleWrap('*'), 'she said *no*', 10, 12)).toEqual({
      text: 'she said no',
      selected: 'no',
    })
  })

  it('unwraps when the selection includes the markers', () => {
    expect(run(toggleWrap('**'), 'a **bold** b', 2, 10)).toEqual({
      text: 'a bold b',
      selected: 'bold',
    })
  })

  it('does not mistake bold for italic', () => {
    expect(run(toggleWrap('*'), '**bold**', 2, 6).text).toBe('***bold***')
  })

  it('bolds a triple-clicked line without spilling onto the next line', () => {
    // A triple-click selects the line and the line break after it.
    expect(run(toggleWrap('**'), 'First line.\nSecond line.', 0, 12)).toEqual({
      text: '**First line.**\nSecond line.',
      selected: 'First line.',
    })
  })

  it('formats each line of a multi-line selection separately', () => {
    const r = run(toggleWrap('*'), 'One.\n\nTwo.\n', 0, 11)
    expect(r.text).toBe('*One.*\n\n*Two.*\n')
    expect(run(toggleWrap('*'), r.text, 0, 14).text).toBe('One.\n\nTwo.\n')
  })

  it('leaves spaces and indents outside the markers', () => {
    expect(run(toggleWrap('**'), '\tShe ran ', 0, 9).text).toBe('\t**She ran** ')
  })

  it('wraps only the unformatted lines of a mixed selection', () => {
    expect(run(toggleWrap('*'), '*One.*\nTwo.', 0, 11).text).toBe('*One.*\n*Two.*')
  })

  it('inserts an empty pair with the cursor inside', () => {
    const r = run(toggleWrap('*'), 'x ', 2)
    expect(r.text).toBe('x **')
  })
})

describe('insertSceneBreak', () => {
  it('adds a break after the current paragraph', () => {
    expect(run(insertSceneBreak, 'The end.', 8).text).toBe('The end.\n\n***\n\n')
  })

  it('does not add extra blank lines on an empty line', () => {
    expect(run(insertSceneBreak, 'The end.\n\n', 10).text).toBe('The end.\n\n***\n\n')
  })
})

describe('insertNote', () => {
  it('adds a note after the selection with the cursor inside', () => {
    expect(run(insertNote, 'She ran.', 0, 8)).toEqual({ text: 'She ran. <!--  -->', selected: '' })
  })

  it('does not double the space', () => {
    expect(run(insertNote, 'She ran. ', 9).text).toBe('She ran. <!--  -->')
  })
})
