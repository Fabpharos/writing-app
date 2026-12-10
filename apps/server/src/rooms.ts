/** Shared by the Worker (app.ts) and the Durable Object (syncRoom.ts). No Cloudflare imports. */

/** Header the Worker sets so a room knows its own name (used in snapshot keys). */
export const ROOM_HEADER = 'X-Spanreed-Room'

/** Take a history snapshot of a doc at most this often. */
export const SNAPSHOT_INTERVAL_MS = 60 * 60 * 1000

export const projectRoom = (projectId: string) => `project:${projectId}`
export const libraryRoom = (userId: string) => `library:${userId}`

/** R2 key prefix for a doc's snapshots; each object is named by its timestamp (ms). */
export const snapshotPrefix = (room: string, docId: string) => `history/${room}/${docId}/`
