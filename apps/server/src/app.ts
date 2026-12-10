import { Hono, type Context } from 'hono'
import { cors } from 'hono/cors'
import { allowedOrigins, createAuth, type Auth } from './auth'
import { libraryRoom, projectRoom, ROOM_HEADER, snapshotPrefix } from './rooms'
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
    allowHeaders: ['Content-Type', 'Authorization', 'x-captcha-response'],
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    // The bearer plugin returns the session token in this header after sign-in.
    exposeHeaders: ['set-auth-token'],
    maxAge: 600,
  })(c, next)
})

// Sign-in, sign-up and email-sending endpoints get a tighter limit (guessing passwords,
// mass sign-ups, email spam). Everything else gets a generous one.
const AUTH_LIMITED =
  /^\/api\/auth\/(sign-in|sign-up|request-password-reset|forget-password|reset-password|send-verification-email|delete-user)/

/** Max projects per account. Keeps one account from filling storage with empty rooms. */
export const MAX_PROJECTS_PER_USER = 500

app.use('*', async (c, next) => {
  const path = new URL(c.req.url).pathname
  const limited = path.startsWith('/api/') || path.startsWith('/sync/')
  if (!limited || c.req.method === 'OPTIONS' || path === '/api/health') return next()
  const ip = c.req.header('CF-Connecting-IP') ?? 'unknown'
  const auth = AUTH_LIMITED.test(path)
  const limiter = auth ? c.env.AUTH_LIMITER : c.env.API_LIMITER
  if (limiter) {
    const { success } = await limiter.limit({ key: `${auth ? 'auth' : 'api'}:${ip}` })
    if (!success) {
      return c.json(
        { error: 'rate_limited', message: 'Too many attempts. Please wait a minute.' },
        429,
        {
          'Retry-After': '60',
        },
      )
    }
  }
  return next()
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
  const existing = await c.env.DB.prepare('select "ownerId" from "project" where "id" = ?')
    .bind(id)
    .first<{ ownerId: string }>()
  if (!existing) {
    const count = await c.env.DB.prepare('select count(*) as n from "project" where "ownerId" = ?')
      .bind(userId)
      .first<{ n: number }>()
    if ((count?.n ?? 0) >= MAX_PROJECTS_PER_USER) {
      return c.json({ error: 'too_many_projects' }, 403)
    }
  }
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

async function ownsProject(env: Env, projectId: string, userId: string): Promise<boolean> {
  if (!PROJECT_ID.test(projectId)) return false
  const row = await env.DB.prepare('select "ownerId" from "project" where "id" = ?')
    .bind(projectId)
    .first<{ ownerId: string }>()
  return row?.ownerId === userId
}

const DOC_ID = /^[a-z0-9][a-z0-9:_-]{0,63}$/

/** Lists server-side history snapshots of one chapter/note, newest first. */
app.get('/api/projects/:id/history/:docId', requireUser, async (c) => {
  const id = c.req.param('id') ?? ''
  const docId = c.req.param('docId') ?? ''
  if (!DOC_ID.test(docId) || !(await ownsProject(c.env, id, c.get('userId')))) {
    return c.json({ error: 'forbidden' }, 403)
  }
  const prefix = snapshotPrefix(projectRoom(id), docId)
  const snapshots: { at: number; size: number }[] = []
  let cursor: string | undefined
  do {
    const page = await c.env.SNAPSHOTS.list({ prefix, cursor })
    for (const o of page.objects)
      snapshots.push({ at: Number(o.key.slice(prefix.length)), size: o.size })
    cursor = page.truncated ? page.cursor : undefined
  } while (cursor)
  snapshots.sort((a, b) => b.at - a.at)
  return c.json({ snapshots })
})

/** One snapshot: the doc's full Yjs state at that time, as raw bytes. */
app.get('/api/projects/:id/history/:docId/:at', requireUser, async (c) => {
  const id = c.req.param('id') ?? ''
  const docId = c.req.param('docId') ?? ''
  const at = c.req.param('at') ?? ''
  if (
    !DOC_ID.test(docId) ||
    !/^\d{1,16}$/.test(at) ||
    !(await ownsProject(c.env, id, c.get('userId')))
  ) {
    return c.json({ error: 'forbidden' }, 403)
  }
  const obj = await c.env.SNAPSHOTS.get(`${snapshotPrefix(projectRoom(id), docId)}${at}`)
  if (!obj) return c.json({ error: 'not_found' }, 404)
  return new Response(obj.body, { headers: { 'Content-Type': 'application/octet-stream' } })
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
  const req = new Request(c.req.raw)
  req.headers.set(ROOM_HEADER, name)
  return stub.fetch(req)
}

app.get('/sync/library', (c) => openRoom(c, async (userId) => libraryRoom(userId)))

app.get('/sync/project/:id', (c) =>
  openRoom(c, async (userId) => {
    const id = c.req.param('id') ?? ''
    return (await ownsProject(c.env, id, userId)) ? projectRoom(id) : null
  }),
)

app.notFound((c) => c.json({ error: 'not_found' }, 404))

app.onError((err, c) => {
  console.error(err)
  return c.json({ error: 'internal_error' }, 500)
})
