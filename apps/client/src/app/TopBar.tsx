import { CommandIcon, MoonIcon, SidebarIcon, SunIcon, SystemIcon } from '../ui/icons'
import type { ThemeChoice } from './useTheme'
import styles from './TopBar.module.css'

interface Props {
  title: string
  sidebarOpen: boolean
  onToggleSidebar: () => void
  themeChoice: ThemeChoice
  onCycleTheme: () => void
  onOpenPalette: () => void
}

const themeLabel: Record<ThemeChoice, string> = {
  system: 'Theme: system (click for light)',
  light: 'Theme: light (click for dark)',
  dark: 'Theme: dark (click for system)',
}

export function TopBar({
  title,
  sidebarOpen,
  onToggleSidebar,
  themeChoice,
  onCycleTheme,
  onOpenPalette,
}: Props) {
  const ThemeIcon =
    themeChoice === 'light' ? SunIcon : themeChoice === 'dark' ? MoonIcon : SystemIcon
  return (
    <header className={styles.bar}>
      <button
        className={styles.iconButton}
        onClick={onToggleSidebar}
        aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
        aria-expanded={sidebarOpen}
        title="Toggle sidebar (Ctrl+\)"
      >
        <SidebarIcon />
      </button>
      <span className={styles.title} data-visible={!sidebarOpen}>
        {title}
      </span>
      <button
        className={styles.iconButton}
        onClick={onOpenPalette}
        aria-label="Commands"
        title="Commands (Ctrl+K)"
      >
        <CommandIcon />
      </button>
      <button
        className={styles.iconButton}
        onClick={onCycleTheme}
        aria-label={themeLabel[themeChoice]}
        title={themeLabel[themeChoice]}
      >
        <ThemeIcon />
      </button>
    </header>
  )
}
