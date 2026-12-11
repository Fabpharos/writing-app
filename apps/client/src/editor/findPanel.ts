import {
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  openSearchPanel,
  replaceAll,
  replaceNext,
  search,
  searchKeymap,
  searchPanelOpen,
  SearchQuery,
  setSearchQuery,
} from '@codemirror/search'
import { Prec, type Extension } from '@codemirror/state'
import { EditorView, keymap, type Panel, type ViewUpdate } from '@codemirror/view'

/*
 * Find and replace for the open chapter or note: CodeMirror's search logic with a
 * quieter panel than its default. Ctrl+F finds, Ctrl+H also shows the replace row.
 */

/** Counting stops here; "1000+ matches" is plenty to know it's a lot. */
const COUNT_LIMIT = 1000

type Option = 'caseSensitive' | 'wholeWord' | 'regexp'

/** Tells the next panel opened (or the open one) whether to show the replace row. */
let wantReplace = false

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { className?: string } = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}

class FindPanel implements Panel {
  dom: HTMLElement
  top = true
  private query: SearchQuery
  private find: HTMLInputElement
  private replace: HTMLInputElement
  private count: HTMLElement
  private replaceRow: HTMLElement
  private toggles = new Map<Option, HTMLButtonElement>()
  private replaceShown = false

  constructor(private view: EditorView) {
    this.query = getSearchQuery(view.state)

    const input = (label: string, value: string) =>
      el('input', {
        className: 'cm-find-input',
        value,
        placeholder: label,
        spellcheck: false,
        ariaLabel: label,
        autocomplete: 'off',
      })
    this.find = input('Find', this.query.search)
    this.find.setAttribute('main-field', 'true') // CodeMirror focuses this on open
    this.replace = input('Replace with', this.query.replace)
    this.count = el('span', { className: 'cm-find-count', role: 'status' })

    const button = (label: string, text: string, run: () => void, className = 'cm-find-btn') => {
      const b = el('button', { type: 'button', className, title: label, ariaLabel: label }, text)
      b.addEventListener('mousedown', (e) => e.preventDefault()) // keep focus in the field
      b.addEventListener('click', run)
      return b
    }
    const toggle = (option: Option, label: string, text: string) => {
      const b = button(
        label,
        text,
        () => this.commit({ [option]: !this.query[option] }),
        'cm-find-toggle',
      )
      this.toggles.set(option, b)
      return b
    }

    const showReplace = button('Replace (Ctrl+H)', '⇄', () =>
      this.setReplaceVisible(!this.replaceShown, true),
    )
    showReplace.classList.add('cm-find-toggle')

    this.replaceRow = el(
      'div',
      { className: 'cm-find-row' },
      this.replace,
      button('Replace this match', 'Replace', () => replaceNext(this.view), 'cm-find-action'),
      button('Replace every match', 'All', () => replaceAll(this.view), 'cm-find-action'),
    )

    this.dom = el(
      'div',
      { className: 'cm-find', role: 'search' },
      el(
        'div',
        { className: 'cm-find-row' },
        this.find,
        this.count,
        button('Previous match (Shift+Enter)', '↑', () => findPrevious(this.view)),
        button('Next match (Enter)', '↓', () => findNext(this.view)),
        toggle('caseSensitive', 'Match case', 'Aa'),
        toggle('wholeWord', 'Whole words only', 'W'),
        toggle('regexp', 'Regular expression', '.*'),
        showReplace,
        button('Close (Esc)', '×', () => closeSearchPanel(this.view)),
      ),
      this.replaceRow,
    )

    this.find.addEventListener('input', () => this.commit({ search: this.find.value }))
    this.replace.addEventListener('input', () => this.commit({ replace: this.replace.value }))
    this.dom.addEventListener('keydown', (e) => this.onKey(e))

    this.setReplaceVisible(wantReplace, false)
    this.sync()
  }

  destroy() {
    if (panels.get(this.view) === this) panels.delete(this.view)
  }

  mount() {
    this.find.select()
  }

  update(update: ViewUpdate) {
    const next = getSearchQuery(update.state)
    if (!next.eq(this.query)) {
      this.query = next
      if (this.find.value !== next.search) this.find.value = next.search
      if (this.replace.value !== next.replace) this.replace.value = next.replace
      this.sync()
    } else if (update.docChanged || update.selectionSet) {
      this.updateCount()
    }
  }

  /** Called by `openFind` when the panel is already open. */
  showReplace(show: boolean) {
    this.setReplaceVisible(show, true)
  }

  private setReplaceVisible(show: boolean, focus: boolean) {
    this.replaceShown = show
    this.replaceRow.hidden = !show
    this.dom.dataset.replace = String(show)
    if (focus) (show ? this.replace : this.find).focus()
  }

  private commit(patch: Partial<Record<Option, boolean>> & { search?: string; replace?: string }) {
    const q = this.query
    const query = new SearchQuery({
      search: patch.search ?? q.search,
      replace: patch.replace ?? q.replace,
      caseSensitive: patch.caseSensitive ?? q.caseSensitive,
      wholeWord: patch.wholeWord ?? q.wholeWord,
      regexp: patch.regexp ?? q.regexp,
      literal: true, // "\n" in the box means a backslash and an n, not a newline
    })
    if (!query.eq(q)) this.view.dispatch({ effects: setSearchQuery.of(query) })
  }

  private sync() {
    for (const [option, b] of this.toggles)
      b.setAttribute('aria-pressed', String(this.query[option]))
    this.find.classList.toggle('cm-find-invalid', Boolean(this.query.search) && !this.query.valid)
    this.updateCount()
  }

  private updateCount() {
    const { query, view } = this
    if (!query.search) {
      this.count.textContent = ''
      return
    }
    if (!query.valid) {
      this.count.textContent = 'Invalid pattern'
      return
    }
    const sel = view.state.selection.main
    const cursor = query.getCursor(view.state)
    let total = 0
    let current = 0
    for (let r = cursor.next(); !r.done && total < COUNT_LIMIT; r = cursor.next()) {
      total++
      if (r.value.from === sel.from && r.value.to === sel.to) current = total
    }
    this.count.textContent = !total
      ? 'No matches'
      : total >= COUNT_LIMIT
        ? `${COUNT_LIMIT}+ matches`
        : current
          ? `${current} of ${total}`
          : `${total} ${total === 1 ? 'match' : 'matches'}`
  }

  private onKey(e: KeyboardEvent) {
    const mod = e.ctrlKey || e.metaKey
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation() // don't also leave focus mode
      closeSearchPanel(this.view)
      this.view.focus()
    } else if (e.key === 'Enter' && e.target === this.find) {
      e.preventDefault()
      ;(e.shiftKey ? findPrevious : findNext)(this.view)
    } else if (e.key === 'Enter' && e.target === this.replace) {
      e.preventDefault()
      ;(mod ? replaceAll : replaceNext)(this.view)
    } else if (mod && e.key.toLowerCase() === 'h') {
      e.preventDefault()
      this.setReplaceVisible(!this.replaceShown, true)
    } else if (mod && e.key.toLowerCase() === 'f') {
      e.preventDefault()
      this.find.select()
    }
  }
}

const panels = new WeakMap<EditorView, FindPanel>()

/** Opens find (or find and replace), starting from the selection if there is one. */
export function openFind(view: EditorView, withReplace = false): boolean {
  wantReplace = withReplace
  // Only trust the stored panel while CodeMirror says it's open; a closed one lingers.
  const open = searchPanelOpen(view.state) ? panels.get(view) : undefined
  const sel = view.state.selection.main
  const selected = view.state.sliceDoc(sel.from, sel.to)
  if (!sel.empty && !selected.includes('\n')) {
    const q = getSearchQuery(view.state)
    view.dispatch({
      effects: setSearchQuery.of(
        new SearchQuery({ ...q, search: q.regexp ? escapeRegExp(selected) : selected }),
      ),
    })
  }
  if (open) {
    open.showReplace(withReplace)
    return true
  }
  return openSearchPanel(view)
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export const findAndReplace: Extension = [
  search({
    top: true,
    literal: true,
    createPanel: (view) => {
      const panel = new FindPanel(view)
      panels.set(view, panel)
      return panel
    },
  }),
  // Ahead of the default keymap so Ctrl+F/H open this panel, not the browser's find.
  Prec.high(
    keymap.of([
      { key: 'Mod-f', run: (view) => openFind(view, false), preventDefault: true },
      { key: 'Mod-h', run: (view) => openFind(view, true), preventDefault: true },
    ]),
  ),
  keymap.of(searchKeymap.filter((b) => b.key !== 'Mod-f' && b.key !== 'Escape')),
  EditorView.theme({
    '.cm-panels': { backgroundColor: 'var(--bg)', color: 'var(--text)', zIndex: '3' },
    '.cm-panels-top': { borderBottom: 'none' },
    '.cm-find': {
      display: 'flex',
      flexDirection: 'column',
      gap: '6px',
      padding: '8px',
      margin: '0 0 12px',
      border: '1px solid var(--border)',
      borderRadius: 'var(--radius-md)',
      background: 'var(--bg-raised)',
      boxShadow: '0 1px 3px rgb(0 0 0 / 0.06)',
      fontFamily: 'var(--font-ui)',
      fontSize: 'var(--text-sm)',
    },
    '.cm-find-row': { display: 'flex', alignItems: 'center', gap: '4px' },
    '.cm-find-row[hidden]': { display: 'none' },
    '.cm-find-input': {
      flex: '1',
      minWidth: '0',
      padding: '5px 8px',
      border: '1px solid var(--border)',
      borderRadius: 'var(--radius-sm)',
      background: 'var(--bg)',
      color: 'var(--text)',
      font: 'inherit',
      outline: 'none',
    },
    '.cm-find-input:focus': { borderColor: 'var(--accent)' },
    '.cm-find-input.cm-find-invalid': { borderColor: 'var(--accent)', borderStyle: 'dashed' },
    '.cm-find-count': {
      minWidth: '72px',
      padding: '0 4px',
      color: 'var(--text-muted)',
      fontSize: 'var(--text-xs)',
      fontVariantNumeric: 'tabular-nums',
      textAlign: 'right',
      whiteSpace: 'nowrap',
    },
    '.cm-find-btn, .cm-find-toggle, .cm-find-action': {
      minWidth: '28px',
      height: '28px',
      padding: '0 6px',
      border: 'none',
      borderRadius: 'var(--radius-sm)',
      background: 'none',
      color: 'var(--text-muted)',
      font: 'inherit',
      cursor: 'pointer',
    },
    '.cm-find-btn:hover, .cm-find-toggle:hover, .cm-find-action:hover': {
      background: 'var(--bg-hover)',
      color: 'var(--text)',
    },
    '.cm-find-toggle[aria-pressed="true"], .cm-find[data-replace="true"] .cm-find-toggle[title^="Replace"]':
      { background: 'var(--accent-soft)', color: 'var(--text)' },
    '.cm-find-action': { border: '1px solid var(--border)', padding: '0 10px' },
    '.cm-searchMatch': {
      backgroundColor: 'var(--accent-soft)',
      borderRadius: '2px',
      outline: '1px solid color-mix(in srgb, var(--accent) 35%, transparent)',
    },
    '.cm-searchMatch-selected': {
      backgroundColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
    },
    '@media (max-width: 767px)': {
      '.cm-find-count': { minWidth: '0' },
      '.cm-find-toggle[title="Whole words only"], .cm-find-toggle[title="Regular expression"]': {
        display: 'none',
      },
    },
  }),
]
