import { useEffect, useRef } from 'react'
import { isTauri } from '../app/pwa'

/*
 * Cloudflare Turnstile: a privacy-friendly bot check, usually invisible or one click.
 * Shown on sign-up and password-reset when VITE_TURNSTILE_SITE_KEY is set (the server
 * then needs TURNSTILE_SECRET_KEY). The desktop app can't load it (its pages aren't on
 * a web domain), so with Turnstile on, accounts are created in the web app.
 */

export const TURNSTILE_SITE_KEY: string | undefined = isTauri
  ? undefined
  : ((import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) ?? undefined)

interface TurnstileApi {
  render(el: HTMLElement, opts: Record<string, unknown>): string
  remove(id: string): void
}

let scriptPromise: Promise<TurnstileApi> | null = null

function loadScript(): Promise<TurnstileApi> {
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    s.async = true
    s.onload = () => resolve((window as unknown as { turnstile: TurnstileApi }).turnstile)
    s.onerror = () => {
      scriptPromise = null
      reject(new Error('turnstile'))
    }
    document.head.appendChild(s)
  })
  return scriptPromise
}

export function Turnstile({ onToken }: { onToken: (token: string | null) => void }) {
  const host = useRef<HTMLDivElement>(null)
  const callback = useRef(onToken)
  useEffect(() => {
    callback.current = onToken
  }, [onToken])

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return
    let id: string | null = null
    let api: TurnstileApi | null = null
    let cancelled = false
    loadScript()
      .then((t) => {
        if (cancelled || !host.current) return
        api = t
        id = t.render(host.current, {
          sitekey: TURNSTILE_SITE_KEY,
          theme: 'auto',
          callback: (token: string) => callback.current(token),
          'expired-callback': () => callback.current(null),
          'error-callback': () => callback.current(null),
        })
      })
      .catch(() => callback.current(null))
    return () => {
      cancelled = true
      if (api && id) api.remove(id)
    }
  }, [])

  return <div ref={host} style={{ minHeight: 65 }} />
}
