import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface UiState {
  activeProjectId: string | null
  /** Last open chapter or note per project. */
  activeDocByProject: Record<string, string>
  sidebarOpen: boolean
  focusMode: boolean
  paletteOpen: boolean

  openProject: (id: string) => void
  openDoc: (projectId: string, docId: string) => void
  setSidebarOpen: (open: boolean) => void
  toggleSidebar: () => void
  setFocusMode: (on: boolean) => void
  setPaletteOpen: (open: boolean) => void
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

      openProject: (id) => set({ activeProjectId: id }),
      openDoc: (projectId, docId) =>
        set((s) => ({ activeDocByProject: { ...s.activeDocByProject, [projectId]: docId } })),
      setSidebarOpen: (open) => set({ sidebarOpen: open }),
      toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
      setFocusMode: (on) => set({ focusMode: on }),
      setPaletteOpen: (open) => set({ paletteOpen: open }),
    }),
    {
      name: 'spanreed:ui',
      // Only remember where you were, not transient UI.
      partialize: (s) => ({
        activeProjectId: s.activeProjectId,
        activeDocByProject: s.activeDocByProject,
      }),
    },
  ),
)

/** Words written this session, per doc: count when first opened vs now. */
interface SessionState {
  baseline: Record<string, number>
  current: Record<string, number>
  record: (docId: string, words: number) => void
}

export const useSession = create<SessionState>()((set) => ({
  baseline: {},
  current: {},
  record: (docId, words) =>
    set((s) => ({
      baseline: docId in s.baseline ? s.baseline : { ...s.baseline, [docId]: words },
      current: { ...s.current, [docId]: words },
    })),
}))

export function sessionWords(s: Pick<SessionState, 'baseline' | 'current'>): number {
  let total = 0
  for (const id in s.current) total += (s.current[id] ?? 0) - (s.baseline[id] ?? 0)
  return Math.max(0, total)
}
