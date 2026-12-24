import * as bus from '../../../worker/bus'
import { getRoom, type Message } from '../../../store/rooms'
import { keyed } from './live'

const MAX = 8192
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

export type Pending = {
  ref: string
  roomId: string
  text: string
  extras: Record<string, unknown>
  at: number
  seq: number
  failed: boolean
  guessed: boolean
  messageId: string | null
  older: string[]
}

type Taken = { id: string; item: Pending }

const TAKEN = 50
export const pending = keyed<Pending[]>()
// rows a record took by their text, until the worker's answer says whose record it was
const taken = new Map<string, Taken[]>()
// a worker outliving a reload of this side must not take its old refs for new ones
const run = Math.random().toString(36).slice(2, 8)
let nextRef = 0

export function sendText(roomId: string, text: string, extras: Record<string, unknown> = {}) {
  wire()
  const seq = ++nextRef
  const item: Pending = {
    ref: 'text-' + run + '-' + seq,
    seq,
    roomId,
    text,
    extras,
    at: Date.now(),
    failed: false,
    guessed: false,
    messageId: null,
    // records this row is not: my copies of its text already here, then those other rows took
    older: (getRoom(roomId)?.history || [])
      .filter((message) => message.mine && message.text === text)
      .map((message) => message.id)
  }
  pending.update(roomId, (list = []) => [...list, item])
  bus.send({ type: 'add-message', roomId, text, ...extras, ref: item.ref })
}

export function retry(item: Pending) {
  const list = pending.get(item.roomId) || []
  if (!list.some((other) => other.ref === item.ref && other.failed)) return
  pending.set(
    item.roomId,
    list.filter((other) => other.ref !== item.ref)
  )
  sendText(item.roomId, item.text, item.extras)
}

export function discard(item: Pending) {
  pending.update(item.roomId, (list = []) => list.filter((other) => other.ref !== item.ref))
}

export function pendingOf(roomId: string, thread: string | null = null) {
  return (pending.get(roomId) || []).filter((item) =>
    thread === null
      ? !item.extras.thread || item.extras.also === true
      : item.extras.thread === thread
  )
}

function sentAs(item: Pending, message: Message) {
  return (
    item.messageId === null &&
    !message.files &&
    !message.clip &&
    !item.older.includes(message.id) &&
    item.text === message.text &&
    (item.extras.thread || null) === (message.thread || null) &&
    (item.extras.also === true) === (message.also === true) &&
    (item.extras.sticker || null) === (message.sticker || null)
  )
}

function restore(list: Pending[], item: Pending) {
  const at = list.findIndex((other) => other.seq > item.seq)
  return at === -1 ? [...list, item] : [...list.slice(0, at), item, ...list.slice(at)]
}

function take(roomId: string, id: string, item: Pending) {
  taken.set(roomId, [...(taken.get(roomId) || []), { id, item }].slice(-TAKEN))
}

function untake(roomId: string, match: (entry: Taken) => boolean) {
  const list = taken.get(roomId) || []
  const found = list.find(match)
  if (!found) return null
  taken.set(
    roomId,
    list.filter((entry) => entry !== found)
  )
  return { id: found.id, item: { ...found.item, older: [...found.item.older, found.id] } }
}

function arrived(roomId: string, messages: Message[]) {
  const list = pending.get(roomId)
  if (!list?.length) return
  let left = list
  for (const message of messages) {
    if (!message?.mine) continue
    let item = left.find((other) => other.messageId === message.id)
    if (!item && typeof message.text === 'string') {
      item =
        left.find((other) => !other.failed && sentAs(other, message)) ||
        left.find((other) => other.guessed && sentAs(other, message))
      if (item) take(roomId, message.id, item)
    }
    if (!item) continue
    const notThis = (other: Pending) =>
      other.text === message.text ? { ...other, older: [...other.older, message.id] } : other
    left = left.filter((other) => other !== item).map(notThis)
    taken.set(
      roomId,
      (taken.get(roomId) || []).map((entry) =>
        entry.id === message.id ? entry : { ...entry, item: notThis(entry.item) }
      )
    )
  }
  if (left !== list) pending.set(roomId, left)
}

function added(roomId: string, ref: unknown, messageId: unknown) {
  if (typeof ref !== 'string' || typeof messageId !== 'string') return
  const list = pending.get(roomId) || []
  const landed = !!getRoom(roomId)?.known.has(messageId)
  const item = list.find((other) => other.ref === ref)
  const mine = item ? null : untake(roomId, (entry) => entry.item.ref === ref)
  let next = item ? list.filter((other) => other !== item) : list
  if (!landed) {
    const answered = item || (mine && mine.id !== messageId ? mine.item : null)
    if (answered) {
      next = restore(next, { ...answered, messageId, failed: false, guessed: false })
    }
  } else {
    const wrong = untake(roomId, (entry) => entry.id === messageId && entry.item.ref !== ref)
    if (wrong) next = restore(next, wrong.item)
  }
  if (next !== list) pending.set(roomId, next)
}

function refused(roomId: string, ref: unknown) {
  const list = pending.get(roomId) || []
  if (typeof ref === 'string') {
    const item = list.find((other) => other.ref === ref)
    const gone = item ? null : untake(roomId, (entry) => entry.item.ref === ref)
    const failed = item || gone?.item
    if (!failed) return
    const left = list.filter((other) => other !== item)
    pending.set(roomId, restore(left, { ...failed, failed: true, guessed: false }))
    return
  }
  // a worker that names no ref leaves a guess: the oldest send still out, else the newest taken
  const live = list.find((item) => !item.failed && item.messageId === null)
  if (live) {
    pending.set(
      roomId,
      list.map((item) => (item === live ? { ...item, failed: true, guessed: true } : item))
    )
    return
  }
  const newest = (taken.get(roomId) || []).at(-1)
  const gone = newest ? untake(roomId, (entry) => entry === newest) : null
  if (!gone) return
  // a guess: the record that took it may be its own, so that record may still take it
  const older = gone.item.older.filter((id) => id !== gone.id)
  pending.set(roomId, restore(list, { ...gone.item, older, failed: true, guessed: true }))
}

let wired = false
export function wire() {
  if (wired) return
  wired = true
  bus.on((message) => {
    if (message.type === 'messages' && typeof message.roomId === 'string') {
      arrived(message.roomId, Array.isArray(message.messages) ? message.messages : [])
    } else if (message.type === 'message-added' && typeof message.roomId === 'string') {
      added(message.roomId, message.ref, message.messageId)
    } else if (message.type === 'error' && message.request === 'add-message') {
      if (typeof message.roomId === 'string') refused(message.roomId, message.ref)
    } else if (message.type === 'identity' && message.state !== 'ready') {
      pending.clear()
      taken.clear()
      drafts.clear()
      edits.clear()
    } else if (
      (message.type === 'room-left' || message.type === 'room-erased') &&
      typeof message.roomId === 'string'
    ) {
      pending.delete(message.roomId)
      taken.delete(message.roomId)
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
