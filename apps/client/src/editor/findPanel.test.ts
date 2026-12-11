// @vitest-environment happy-dom
import { closeSearchPanel, getSearchQuery, searchPanelOpen } from '@codemirror/search'
import { EditorSelection, EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { afterEach, describe, expect, it } from 'vitest'
import { findAndReplace, openFind } from './findPanel'

let view: EditorView | null = null
afterEach(() => view?.destroy())

function editor(doc: string, from = 0, to = from) {
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc,
      selection: EditorSelection.single(from, to),
      extensions: [findAndReplace],
    }),
  })
  return view
}

const replaceShown = (v: EditorView) =>
  v.dom.querySelector<HTMLElement>('.cm-find')?.dataset.replace === 'true'

describe('find panel', () => {
  it('opens with the selected text as the search', () => {
    const v = editor('The ferry horn sounded twice.', 4, 9)
    expect(openFind(v)).toBe(true)
    expect(searchPanelOpen(v.state)).toBe(true)
    expect(getSearchQuery(v.state).search).toBe('ferry')
  })

  it('opens again after being closed', () => {
    const v = editor('one two one')
    openFind(v)
    closeSearchPanel(v)
    expect(searchPanelOpen(v.state)).toBe(false)
    openFind(v)
    expect(searchPanelOpen(v.state)).toBe(true)
    closeSearchPanel(v)
    openFind(v, true)
    expect(searchPanelOpen(v.state)).toBe(true)
    expect(replaceShown(v)).toBe(true)
  })

  it('shows the replace row when asked while already open', () => {
    const v = editor('one two one')
    openFind(v)
    expect(replaceShown(v)).toBe(false)
    openFind(v, true)
    expect(replaceShown(v)).toBe(true)
  })
})
