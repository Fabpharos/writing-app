import { syntaxTree } from '@codemirror/language'
import type { EditorState, Range } from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from '@codemirror/view'

/*
 * "Live preview": Markdown markers (*, **, #) are hidden except on the line(s) the
 * cursor is on, so prose reads cleanly while the file stays plain Markdown.
 * A scene-break line (*** or ---) is drawn as a centred ⁂.
 */

class SceneBreakWidget extends WidgetType {
  eq() {
    return true
  }
  toDOM() {
    const el = document.createElement('span')
    el.className = 'cm-scene-break'
    el.setAttribute('aria-label', 'Scene break')
    el.textContent = '⁂'
    return el
  }
}

const hide = Decoration.replace({})
// Inline markers are collapsed with CSS instead of replaced: replacing inserts widget
// buffers, which give the browser a place to wrap ("*turn*," could leave the comma alone).
const hideInline = Decoration.mark({ class: 'cm-md-hidden' })
const sceneBreak = Decoration.replace({ widget: new SceneBreakWidget() })
const sceneBreakLine = Decoration.line({ class: 'cm-scene-break-line' })

const headingLine = [1, 2, 3, 4, 5, 6].map((n) => Decoration.line({ class: `cm-h cm-h${n}` }))

function activeLines(state: EditorState): Set<number> {
  const lines = new Set<number>()
  for (const r of state.selection.ranges) {
    const from = state.doc.lineAt(r.from).number
    const to = state.doc.lineAt(r.to).number
    for (let n = from; n <= to; n++) lines.add(n)
  }
  return lines
}

function build(view: EditorView): DecorationSet {
  const { state } = view
  const active = view.hasFocus ? activeLines(state) : new Set<number>()
  const decos: Range<Decoration>[] = []

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(state).iterate({
      from,
      to,
      enter(node) {
        const line = state.doc.lineAt(node.from)
        const onActiveLine = active.has(line.number)
        const name = node.name

        const heading = /^ATXHeading(\d)$/.exec(name)
        if (heading) {
          decos.push(headingLine[Number(heading[1]) - 1]!.range(line.from))
          return
        }

        if (name === 'HorizontalRule') {
          decos.push(sceneBreakLine.range(line.from))
          if (!onActiveLine) decos.push(sceneBreak.range(node.from, node.to))
          return false
        }

        if (onActiveLine) return
        if (name === 'EmphasisMark' || name === 'StrikethroughMark') {
          decos.push(hideInline.range(node.from, node.to))
        } else if (name === 'HeaderMark') {
          // Hide "# " including the space after it.
          const end = Math.min(node.to + 1, line.to)
          decos.push(hide.range(node.from, end))
        }
      },
    })
  }
  return Decoration.set(decos, true)
}

export const livePreview = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet
    constructor(view: EditorView) {
      this.decorations = build(view)
    }
    update(u: ViewUpdate) {
      if (u.docChanged || u.selectionSet || u.viewportChanged || u.focusChanged) {
        this.decorations = build(u.view)
      }
    }
  },
  { decorations: (v) => v.decorations },
)
