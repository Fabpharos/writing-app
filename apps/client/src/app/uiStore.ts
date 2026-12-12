import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ParagraphStyle } from '../export/formats'

interface UiState {
  activeProjectId: string | null
  /** Last open chapter or note per project. */
  activeDocByProject: Record<string, string>
  sidebarOpen: boolean
  focusMode: boolean
  paletteOpen: boolean
  /** Last choice in Export, for Word and Rich Text files. */
  exportParagraphs: ParagraphStyle

  openProject: (id: string) => void
  openDoc: (projectId: string, docId: string) => void
  setSidebarOpen: (open: boolean) => void
  toggleSidebar: () => void
  setFocusMode: (on: boolean) => void
  setPaletteOpen: (open: boolean) => void
  setExportParagraphs: (style: ParagraphStyle) => void
}

const startsNarrow = () =>
  typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      activeProjectId: null,
      activeDocByProject: {},
      sidebarOpen: !startsNarrow(),
      focusMode: false,
      paletteOpen: false,
      exportParagraphs: 'indented',

      openProject: (id) => set({ activeProjectId: id }),
      openDoc: (projectId, docId) =>
        set((s) => ({ activeDocByProject: { ...s.activeDocByProject, [projectId]: docId } })),
      setSidebarOpen: (open) => set({ sidebarOpen: open }),
      toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
      setFocusMode: (on) => set({ focusMode: on }),
      setPaletteOpen: (open) => set({ paletteOpen: open }),
      setExportParagraphs: (style) => set({ exportParagraphs: style }),
    }),
    {
      name: 'spanreed:ui',
      // Only remember where you were and export choices, not transient UI.
      partialize: (s) => ({
        activeProjectId: s.activeProjectId,
        activeDocByProject: s.activeDocByProject,
        exportParagraphs: s.exportParagraphs,
      }),
    },
  ),
)

/** Words written this session, per doc: count when first opened vs now. */
interface SessionState {
  baseline: Record<string, number>
  current: Record<string, number>
  /** Words from other devices move the baseline, so they don't count as written here. */
  record: (docId: string, words: number, fromElsewhere?: boolean) => void
}

export const useSession = create<SessionState>()((set) => ({
  baseline: {},
  current: {},
  record: (docId, words, fromElsewhere = false) =>
    set((s) => {
      const previous = s.current[docId]
      let base = s.baseline[docId]
      if (base === undefined || previous === undefined) base = words
      else if (fromElsewhere) base += words - previous
      return {
        baseline: { ...s.baseline, [docId]: base },
        current: { ...s.current, [docId]: words },
      }
    }),
}))

export function sessionWords(s: Pick<SessionState, 'baseline' | 'current'>): number {
  let total = 0
  for (const id in s.current) total += (s.current[id] ?? 0) - (s.baseline[id] ?? 0)
  return Math.max(0, total)
}
