import { createContext, useContext } from 'react'

/** Actions on chapters/notes that open dialogs owned by ProjectView. */
export interface DocActions {
  showHistory: (docId: string) => void
  copyForAo3: (docId: string) => void
  copyAsBbcode: (docId: string) => void
  openExport: () => void
  /** Opens Export on "This chapter" for a chapter or note. */
  exportDoc: (docId: string) => void
  openDetails: () => void
  openGoals: () => void
  openMirror: () => void
  deleteForever: (docId: string) => void
  emptyTrash: () => void
}

const noop = () => {}
export const DocActionsContext = createContext<DocActions>({
  showHistory: noop,
  copyForAo3: noop,
  copyAsBbcode: noop,
  openExport: noop,
  exportDoc: noop,
  openDetails: noop,
  openGoals: noop,
  openMirror: noop,
  deleteForever: noop,
  emptyTrash: noop,
})

export const useDocActions = () => useContext(DocActionsContext)
