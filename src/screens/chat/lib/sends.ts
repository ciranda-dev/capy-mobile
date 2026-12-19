// What you were writing in each room (and each thread), and the text messages you sent that the
// room doesn't show yet, as the desktop's drafts.js keeps them (14.24): a draft lives as long as
// the app does (here, in memory: a secure room's never goes anywhere else either), and a message
// you sent stays "Sending…" at the end of the chat until the worker writes it into the room and it
// comes back in 'messages'; the worker's refusal turns it into "Couldn't send", with Retry. An edit
// (1.0.21) left open when its room closed is kept apart from the draft.
import * as bus from '../../../worker/bus'
import type { Message } from '../../../store/rooms'
import { keyed } from './live'

const MAX = 8192 // characters: past the composer's own limit
const drafts = new Map<string, string>()

const keyOf = (roomId: string, thread?: string | null) => roomId + (thread ? ':' + thread : '')

export function draftOf(roomId: string, thread?: string | null) {
  return drafts.get(keyOf(roomId, thread)) || ''
}

export function saveDraft(roomId: string, text: string, thread?: string | null) {
  const value = typeof text === 'string' ? text.slice(0, MAX) : ''
  if (value) drafts.set(keyOf(roomId, thread), value)
  else drafts.delete(keyOf(roomId, thread))
}

// An edit in progress when its room closed (1.0.21: leaving the room ends it): its words, under an
// `edit:` key of its own so it never takes the room's draft's place, and the message and the text
// it was of, so they come back only when the same message is edited again as it was then
// (lib/editRules.ts keptText). In memory only, as the drafts are
type KeptEdit = { id: string; base: string; text: string }
const edits = new Map<string, KeptEdit>()

export function keptEditOf(roomId: string, thread?: string | null) {
  return edits.get('edit:' + keyOf(roomId, thread)) || null
}

export function keepEdit(roomId: string, thread: string | null | undefined, edit: KeptEdit | null) {
  const key = 'edit:' + keyOf(roomId, thread)
  if (edit && edit.text !== edit.base) {
    edits.set(key, { id: edit.id, base: edit.base, text: edit.text.slice(0, MAX) })
  } else edits.delete(key)
}

// ---- Text messages on their way

export type Pending = {
  ref: string
  roomId: string
  text: string
  extras: Record<string, unknown>
  at: number
  failed: boolean
}

// roomId -> its sends, oldest first
export const pending = keyed<Pending[]>()
let nextRef = 0

// Sends a text message (with its reply, mentions, sticker, thread and preview); it shows as yours,
// "Sending…", until the room has it
export function sendText(roomId: string, text: string, extras: Record<string, unknown> = {}) {
  const item: Pending = {
    ref: 'text-' + ++nextRef,
    roomId,
    text,
    extras,
    at: Date.now(),
    failed: false
  }
  pending.update(roomId, (list = []) => [...list, item])
  bus.send({ type: 'add-message', roomId, text, ...extras })
}

export function retry(item: Pending) {
  pending.update(item.roomId, (list = []) => list.filter((other) => other.ref !== item.ref))
  sendText(item.roomId, item.text, item.extras)
}

export function discard(item: Pending) {
  pending.update(item.roomId, (list = []) => list.filter((other) => other.ref !== item.ref))
}

// The sends of a room still on their way: those of the room's chat, or of one thread
export function pendingOf(roomId: string, thread: string | null = null) {
  return (pending.get(roomId) || []).filter((item) =>
    thread === null
      ? !item.extras.thread || item.extras.also === true
      : item.extras.thread === thread
  )
}

function arrived(roomId: string, messages: Message[]) {
  const list = pending.get(roomId)
  if (!list?.length) return
  const mine = messages.filter((message) => message?.mine && typeof message.text === 'string')
  if (mine.length === 0) return
  const left = [...list]
  for (const message of mine) {
    const at = left.findIndex(
      (item) =>
        item.text === message.text &&
        (item.extras.thread || null) === (message.thread || null) &&
        (item.extras.sticker || null) === (message.sticker || null)
    )
    if (at !== -1) left.splice(at, 1)
  }
  if (left.length !== list.length) pending.set(roomId, left)
}

let wired = false
export function wire() {
  if (wired) return
  wired = true
  bus.on((message) => {
    if (message.type === 'messages' && typeof message.roomId === 'string') {
      arrived(message.roomId, Array.isArray(message.messages) ? message.messages : [])
    } else if (message.type === 'error' && message.request === 'add-message') {
      // errors don't say which send: the oldest one still on its way in that room
      const roomId = typeof message.roomId === 'string' ? message.roomId : null
      if (!roomId) return
      const list = pending.get(roomId) || []
      const first = list.find((item) => !item.failed)
      if (!first) return
      pending.set(
        roomId,
        list.map((item) => (item === first ? { ...item, failed: true } : item))
      )
    } else if (message.type === 'identity' && message.state !== 'ready') {
      pending.clear()
      drafts.clear()
      edits.clear()
    } else if (
      (message.type === 'room-left' || message.type === 'room-erased') &&
      typeof message.roomId === 'string'
    ) {
      pending.delete(message.roomId)
      for (const key of [...drafts.keys()]) {
        if (key === message.roomId || key.startsWith(message.roomId + ':')) drafts.delete(key)
      }
      const edit = 'edit:' + message.roomId
      for (const key of [...edits.keys()]) {
        if (key === edit || key.startsWith(edit + ':')) edits.delete(key)
      }
    }
  })
}
