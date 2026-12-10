import { useCallback, useEffect, useState } from 'react'
import { sampleChapterText, sampleProject } from './sampleProject'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { WritingSurface } from './WritingSurface'
import { useMediaQuery } from './useMediaQuery'
import { useTheme } from './useTheme'
import styles from './App.module.css'

export function App() {
  const isNarrow = useMediaQuery('(max-width: 767px)')
  const [sidebarOpen, setSidebarOpen] = useState(
    () => !window.matchMedia('(max-width: 767px)').matches,
  )
  const [activeId, setActiveId] = useState('c3')
  const theme = useTheme()

  const toggleSidebar = useCallback(() => setSidebarOpen((o) => !o), [])

  // Close the overlay sidebar when the window shrinks to phone width.
  // (Adjusting state during render is React's recommended pattern for this.)
  const [wasNarrow, setWasNarrow] = useState(isNarrow)
  if (isNarrow !== wasNarrow) {
    setWasNarrow(isNarrow)
    if (isNarrow) setSidebarOpen(false)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
        e.preventDefault()
        toggleSidebar()
      }
      if (e.key === 'Escape' && isNarrow) setSidebarOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggleSidebar, isNarrow])

  const activeDoc = sampleProject.docs[activeId]

  const selectDoc = (id: string) => {
    setActiveId(id)
    if (isNarrow) setSidebarOpen(false)
  }

  return (
    <div
      className={styles.shell}
      data-sidebar={sidebarOpen ? 'open' : 'closed'}
      data-layout={isNarrow ? 'narrow' : 'wide'}
    >
      <Sidebar
        project={sampleProject}
        activeId={activeId}
        onSelect={selectDoc}
        open={sidebarOpen}
      />
      {isNarrow && sidebarOpen && (
        <div className={styles.scrim} onClick={() => setSidebarOpen(false)} aria-hidden="true" />
      )}
      <main className={styles.main}>
        <TopBar
          title={activeDoc?.title ?? ''}
          sidebarOpen={sidebarOpen}
          onToggleSidebar={toggleSidebar}
          themeChoice={theme.choice}
          onCycleTheme={theme.cycle}
        />
        <WritingSurface title={activeDoc?.title ?? ''} text={sampleChapterText} />
      </main>
    </div>
  )
}
