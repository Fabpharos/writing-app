import { app } from './app'
import { checkStorage } from './storageGuard'

export { SyncRoom } from './syncRoom'

export default {
  fetch: app.fetch,
  // Daily (see "triggers" in wrangler.jsonc): measure the snapshot bucket.
  scheduled(_controller, env, ctx) {
    ctx.waitUntil(checkStorage(env))
  },
} satisfies ExportedHandler<Env>
