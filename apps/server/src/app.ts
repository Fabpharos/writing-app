import { Hono, type Context } from 'hono'
import { cors } from 'hono/cors'
import { allowedOrigins, createAuth, type Auth } from './auth'
import { signTicket, verifyTicket } from './tickets'

// `Env` is generated from wrangler.jsonc by `npm run types`.
export interface AppEnv {
  Bindings: Env
  Variables: { userId: string }
}

export const VERSION = '0.1.0'

const PROJECT_ID = /^[a-f0-9]{16}$/

// The env object is stable per isolate, so build Better Auth once per env.
const authCache = new WeakMap<Env, Auth>()
function auth(env: Env): Auth {
  let a = authCache.get(env)
  if (!a) {
    a = createAuth(env)
    authCache.set(env, a)
  }
  return a
}

/** HTTP API and WebSocket entry points. Kept free of `cloudflare:` imports so it runs in Node tests. */
export const app = new Hono<AppEnv>()

app.use('/api/*', async (c, next) => {
  const allowed = allowedOrigins(c.env)
  return cors({
    origin: (origin) => (allowed.includes(origin) ? origin : null),
    allowHeaders: ['Content-Type', 'Authorization'],
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    // The bearer plugin returns the session token in this header after sign-in.
    exposeHeaders: ['set-auth-token'],
    maxAge: 600,
  })(c, next)
})

app.get('/api/health', (c) => c.json({ ok: true, service: 'spanreed', version: VERSION }))

app.on(['GET', 'POST'], '/api/auth/*', (c) => auth(c.env).handler(c.req.raw))

/** Rejects the request unless it carries a valid session; sets `userId`. */
async function requireUser(c: Context<AppEnv>, next: () => Promise<void>) {
  const session = await auth(c.env).api.getSession({ headers: c.req.raw.headers })
  if (!session) return c.json({ error: 'unauthorized' }, 401)
  c.set('userId', session.user.id)
  await next()
}

/** Trades a session for a 60-second ticket used to open sync WebSockets. */
app.post('/api/sync/ticket', requireUser, async (c) => {
  const userId = c.get('userId')
  return c.json({ ticket: await signTicket(c.env.BETTER_AUTH_SECRET, userId), userId })
})

/**
 * Registers a project (created offline on a device) as belonging to the user.
 * Idempotent for the owner; another user gets 403 (ids are random, so this
 * only happens if someone guesses or copies an id).
 */
app.post('/api/projects/:id/claim', requireUser, async (c) => {
  const id = c.req.param('id') ?? ''
  if (!PROJECT_ID.test(id)) return c.json({ error: 'bad_project_id' }, 400)
  const userId = c.get('userId')
  await c.env.DB.prepare(
    'insert into "project" ("id", "ownerId", "createdAt") values (?, ?, ?) on conflict ("id") do nothing',
  )
    .bind(id, userId, Date.now())
    .run()
  const row = await c.env.DB.prepare('select "ownerId" from "project" where "id" = ?')
    .bind(id)
    .first<{ ownerId: string }>()
  if (row?.ownerId !== userId) return c.json({ error: 'forbidden' }, 403)
  return c.json({ ok: true })
})

/** Opens the WebSocket for a sync room, after checking the ticket. */
async function openRoom(c: Context<AppEnv>, roomName: (userId: string) => Promise<string | null>) {
  if (c.req.header('Upgrade')?.toLowerCase() !== 'websocket') {
    return c.json({ error: 'expected_websocket' }, 426)
  }
  const ticket = c.req.query('ticket') ?? ''
  const userId = await verifyTicket(c.env.BETTER_AUTH_SECRET, ticket)
  if (!userId) return c.json({ error: 'unauthorized' }, 401)
  const name = await roomName(userId)
  if (!name) return c.json({ error: 'forbidden' }, 403)
  const stub = c.env.SYNC_ROOM.get(c.env.SYNC_ROOM.idFromName(name))
  return stub.fetch(c.req.raw)
}

app.get('/sync/library', (c) => openRoom(c, async (userId) => `library:${userId}`))

app.get('/sync/project/:id', (c) =>
  openRoom(c, async (userId) => {
    const id = c.req.param('id') ?? ''
    if (!PROJECT_ID.test(id)) return null
    const row = await c.env.DB.prepare('select "ownerId" from "project" where "id" = ?')
      .bind(id)
      .first<{ ownerId: string }>()
    return row?.ownerId === userId ? `project:${id}` : null
  }),
)

app.notFound((c) => c.json({ error: 'not_found' }, 404))

app.onError((err, c) => {
  console.error(err)
  return c.json({ error: 'internal_error' }, 500)
})
