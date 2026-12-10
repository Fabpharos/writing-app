import { Hono } from 'hono'
import { cors } from 'hono/cors'

// `Env` is generated from wrangler.jsonc by `npm run types`.
export interface AppEnv {
  Bindings: Env
}

export const VERSION = '0.0.0'

/** HTTP API. Kept free of `cloudflare:` imports so it can be tested in Node. */
export const app = new Hono<AppEnv>()

app.use('/api/*', async (c, next) => {
  const allowed = c.env.ALLOWED_ORIGINS.split(',').map((o) => o.trim())
  return cors({ origin: (origin) => (allowed.includes(origin) ? origin : null) })(c, next)
})

app.get('/api/health', (c) => c.json({ ok: true, service: 'spanreed', version: VERSION }))

app.notFound((c) => c.json({ error: 'not_found' }, 404))

app.onError((err, c) => {
  console.error(err)
  return c.json({ error: 'internal_error' }, 500)
})
