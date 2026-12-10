import { DurableObject } from 'cloudflare:workers'

/**
 * One instance per project. In Phase 2 this becomes the Yjs sync hub:
 * it accepts hibernatable WebSockets from the user's devices, appends incoming
 * edits to its SQLite storage, relays them to other devices, and compacts
 * snapshots to R2. It treats document content as opaque bytes.
 */
export class ProjectRoom extends DurableObject {
  async fetch(): Promise<Response> {
    return new Response('ProjectRoom: sync not implemented yet', { status: 501 })
  }
}
