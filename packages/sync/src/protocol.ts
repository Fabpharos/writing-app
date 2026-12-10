import * as decoding from 'lib0/decoding'
import * as encoding from 'lib0/encoding'
import { decodeUtf8, encodeUtf8 } from 'lib0/string'

/*
 * Wire format for one WebSocket to one sync room. A room holds several Y.Docs
 * (a project's structure doc plus its chapters and notes), so every message
 * names the doc it's about.
 *
 *   [type: varUint] [docId: varString] [payload: varUint8Array]
 *
 * The exchange follows the standard Yjs pattern:
 *   STEP1  "here's what I have" (state vector). Also subscribes to the doc.
 *   STEP2  "here's what you're missing" (update diff), the reply to STEP1.
 *   UPDATE a live edit.
 *   ERROR  payload is a UTF-8 error code, e.g. "too_large".
 */

export const MessageType = {
  Step1: 0,
  Step2: 1,
  Update: 2,
  Error: 9,
} as const
export type MessageType = (typeof MessageType)[keyof typeof MessageType]

export interface Message {
  type: MessageType
  docId: string
  payload: Uint8Array
}

/** Largest single message accepted. A whole novel's history is far smaller. */
export const MAX_MESSAGE_BYTES = 4 * 1024 * 1024

const DOC_ID = /^[a-z0-9][a-z0-9:_-]{0,63}$/

export function isValidDocId(id: string): boolean {
  return DOC_ID.test(id)
}

export function encodeMessage(type: MessageType, docId: string, payload: Uint8Array): Uint8Array {
  const enc = encoding.createEncoder()
  encoding.writeVarUint(enc, type)
  encoding.writeVarString(enc, docId)
  encoding.writeVarUint8Array(enc, payload)
  return encoding.toUint8Array(enc)
}

/** Returns null for anything malformed, so callers can drop it without throwing. */
export function decodeMessage(data: Uint8Array): Message | null {
  try {
    const dec = decoding.createDecoder(data)
    const type = decoding.readVarUint(dec) as MessageType
    if (!Object.values(MessageType).includes(type)) return null
    const docId = decoding.readVarString(dec)
    if (!isValidDocId(docId)) return null
    const payload = decoding.readVarUint8Array(dec)
    return { type, docId, payload }
  } catch {
    return null
  }
}

export const errorMessage = (docId: string, code: string) =>
  encodeMessage(MessageType.Error, docId, encodeUtf8(code))

export const errorCode = (payload: Uint8Array): string => decodeUtf8(payload)
