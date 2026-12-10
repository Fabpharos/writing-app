import { create } from 'zustand'

/** One short confirmation at a time ("Copied for AO3"). */
export const useToast = create<{ message: string | null; id: number }>(() => ({
  message: null,
  id: 0,
}))

let timer: ReturnType<typeof setTimeout> | null = null

export function toast(message: string, ms = 2600): void {
  if (timer) clearTimeout(timer)
  useToast.setState((s) => ({ message, id: s.id + 1 }))
  timer = setTimeout(() => useToast.setState({ message: null }), ms)
}
