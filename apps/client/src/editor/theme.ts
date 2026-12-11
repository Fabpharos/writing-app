import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { EditorView } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'

/** Editor look. Colours and fonts come from the app's CSS tokens, so light/dark just work. */
export const editorTheme = EditorView.theme({
  '&': {
    color: 'var(--text)',
    backgroundColor: 'transparent',
    fontFamily: 'var(--font-prose)',
    fontSize: 'var(--text-prose)',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': {
    fontFamily: 'inherit',
    lineHeight: 'var(--leading-prose)',
    overflow: 'visible',
  },
  '.cm-content': {
    padding: '0 0 30vh',
    caretColor: 'var(--accent)',
    fontVariantLigatures: 'common-ligatures',
  },
  '.cm-line': { padding: '0' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--accent)', borderLeftWidth: '2px' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection':
    { backgroundColor: 'var(--selection) !important' },
  '.cm-placeholder': { color: 'var(--text-faint)', fontStyle: 'italic' },

  '.cm-h': { fontWeight: '500', letterSpacing: '-0.01em', lineHeight: '1.3' },
  '.cm-h1': { fontSize: '1.6em', paddingTop: '0.6em !important' },
  '.cm-h2': { fontSize: '1.35em', paddingTop: '0.5em !important' },
  '.cm-h3': { fontSize: '1.15em', paddingTop: '0.4em !important' },

  '.cm-md-hidden': { fontSize: '0' },
  '.cm-note': {
    display: 'inline-block',
    padding: '0 6px',
    margin: '0 2px',
    borderRadius: '999px',
    background: 'var(--accent-soft)',
    color: 'var(--text-muted)',
    fontFamily: 'var(--font-ui)',
    fontSize: '0.7em',
    lineHeight: '1.6',
    verticalAlign: '0.15em',
    cursor: 'text',
  },
  '.cm-scene-break-line': { textAlign: 'center', color: 'var(--text-faint)' },
  '.cm-scene-break': { letterSpacing: '0.5em', userSelect: 'none' },
  // A ___ line is text, not a scene break: full colour, not faint like markers.
  '.cm-plain-rule-line span': { color: 'inherit' },
})

const highlight = HighlightStyle.define([
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strong, fontWeight: '650' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: t.heading, fontWeight: '500' },
  { tag: t.processingInstruction, color: 'var(--text-faint)' }, // visible markers on the active line
  { tag: t.contentSeparator, color: 'var(--text-faint)' },
  { tag: t.quote, color: 'var(--text-muted)', fontStyle: 'italic' },
  { tag: t.link, color: 'var(--accent)' },
  { tag: t.url, color: 'var(--text-faint)' },
  // Notes being edited: quiet, so they don't read as story text.
  {
    tag: t.comment,
    color: 'var(--text-muted)',
    backgroundColor: 'var(--accent-soft)',
    fontStyle: 'italic',
  },
  { tag: t.monospace, fontFamily: 'ui-monospace, monospace', fontSize: '0.9em' },
])

export const editorHighlighting = syntaxHighlighting(highlight)
