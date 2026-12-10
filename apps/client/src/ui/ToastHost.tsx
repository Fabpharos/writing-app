import { useToast } from './toast'
import styles from './ToastHost.module.css'

export function ToastHost() {
  const { message, id } = useToast()
  if (!message) return null
  return (
    <div key={id} className={styles.toast} role="status" aria-live="polite">
      {message}
    </div>
  )
}
