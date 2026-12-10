import * as Y from 'yjs'
import { API_URL, api, useAccount } from '../sync/account'

export interface ServerSnapshotInfo {
  at: number
  size: number
}

/** Server snapshots for a doc (signed-in, synced projects only). Empty when unavailable. */
export async function listServerSnapshots(
  projectId: string,
  docId: string,
): Promise<ServerSnapshotInfo[]> {
  if (!useAccount.getState().account) return []
  try {
    const { data } = await api<{ snapshots: ServerSnapshotInfo[] }>(
      `/api/projects/${projectId}/history/${docId}`,
    )
    return data.snapshots
  } catch {
    return [] // offline, or the project has never synced
  }
}

/** Downloads a server snapshot and turns its Yjs state back into text. */
export async function loadServerSnapshot(
  projectId: string,
  docId: string,
  at: number,
): Promise<string> {
  const token = useAccount.getState().account?.token
  const res = await fetch(`${API_URL}/api/projects/${projectId}/history/${docId}/${at}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!res.ok) throw new Error(`snapshot ${res.status}`)
  const doc = new Y.Doc()
  Y.applyUpdate(doc, new Uint8Array(await res.arrayBuffer()))
  const text = doc.getText('body').toString()
  doc.destroy()
  return text
}
