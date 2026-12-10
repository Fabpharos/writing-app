import { libraryRoom, projectRoom } from './rooms'

/** Internal path the Worker uses to tell a room to erase itself. Never reachable from outside. */
export const PURGE_PATH = '/__purge'

/**
 * Erases everything the server holds for a user, before Better Auth deletes the
 * account row: each project room's stored edits, the project-list room, all
 * history snapshots in R2, and the project ownership rows.
 */
export async function purgeUserData(env: Env, userId: string): Promise<void> {
  const { results } = await env.DB.prepare('select "id" from "project" where "ownerId" = ?')
    .bind(userId)
    .all<{ id: string }>()
  const rooms = [...results.map((r) => projectRoom(r.id)), libraryRoom(userId)]

  for (const room of rooms) {
    const stub = env.SYNC_ROOM.get(env.SYNC_ROOM.idFromName(room))
    const res = await stub.fetch(`https://room${PURGE_PATH}`, { method: 'POST' })
    if (!res.ok) throw new Error(`Couldn't erase ${room}`)
    await deletePrefix(env.SNAPSHOTS, `history/${room}/`)
  }
  await env.DB.prepare('delete from "project" where "ownerId" = ?').bind(userId).run()
}

async function deletePrefix(bucket: R2Bucket, prefix: string): Promise<void> {
  let cursor: string | undefined
  do {
    const page = await bucket.list({ prefix, cursor, limit: 1000 })
    if (page.objects.length) await bucket.delete(page.objects.map((o) => o.key))
    cursor = page.truncated ? page.cursor : undefined
  } while (cursor)
}
