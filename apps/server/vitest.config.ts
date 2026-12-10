import { defineProject } from 'vitest/config'

// Route tests run the Hono app in Node. Durable Object tests (Phase 2) will use
// @cloudflare/vitest-pool-workers to run inside the real Workers runtime.
export default defineProject({
  test: { name: 'server', environment: 'node' },
})
