import { useCallback, useRef, useSyncExternalStore } from 'react'
import * as bus from '../worker/bus'
import { lookOf } from '../ui/Avatar'
import { getMe, tagOf } from './me'
import { forgetPrefs, lastReadOf, setLastRead } from './roomPrefs'

const GROUP_GAP = 5 * 60 * 1000
const STILL_AFTER = 10 * 60 * 1000

type Presence = 'active' | 'away' | 'busy' | null

export type Member = {
  key: string
  tag: string
  name: string | null
  look?: number
  photo?: string | null
  status?: string
  clears?: number
  meeting?: boolean
  presence?: Presence
  online?: boolean
  me?: boolean
  owner?: boolean
  role?: 'owner' | 'admin' | 'moderator' | 'member' | string
  grants?: string[]
  runs?: boolean
  verified?: boolean
  blocked?: boolean
  banned?: boolean
  muted?: boolean
  left?: boolean
  [field: string]: any
}

export type Message = {
  id: string
  from: string
  at: number
  text?: string
  mine?: boolean
  [field: string]: any
}

export type Task = {
  id: string
  title: string
  owner?: string | null
  due?: string | null
  dueAt?: number | null
  done?: boolean
  callId?: string | null
  by?: string
  assignedBy?: string
  [field: string]: any
}

export type Room = {
  id: string
  name: string | null
  invite: string | null
  photo: string | null
  at: number
  rev: number
  bubbles: number
  history: Message[]
  known: Set<string>
  askedOlder: boolean
  olderFailed: number
  reachedStart: boolean
  loaded: boolean
  newFrom: string | null
  readAtOpen: string | null
  members: Map<string, Member>
  peers: number
  typing: string[]
  receipts: Record<string, string>
  delivered: Record<string, string>
  pins: { id: string; text?: string; from?: string; at?: number; by?: string }[]
  reactions: Record<string, { emoji: string; count: number; keys: string[]; mine: boolean }[]>
  joined: number | null
  syncing: boolean
  here: boolean
  refused: boolean
  broken: boolean
  waiting: boolean
  banned: boolean
  chatMuted: boolean
  call: { key: string; ms?: number; speaking?: boolean; me?: boolean; [f: string]: any }[]
  callInfo: { callId?: string | null; callMs?: number; limit?: number | null }
  calls: any[]
  meetings: any[]
  tasks: Task[]
  secure: { capacity?: number; eraseAt?: number; [f: string]: any } | null
  direct: { key: string; name: string; waiting: boolean } | null
}

type Joining = { invite: string; since: number }
type RoomEvent =
  | { type: 'landed'; roomId: string; how: 'created' | 'joined' }
  | { type: 'already-in'; roomId: string; rejoined: boolean }
  | { type: 'create-failed' }
  | { type: 'join-failed'; message: string; invite: string }
  | { type: 'gone'; roomId: string; erased?: string }
  | { type: 'fresh'; roomId: string; messages: Message[] }
  | { type: 'error'; request: string; roomId?: string; message: string }

export const rooms = new Map<string, Room>()
export const state = {
  current: null as string | null,
  creating: false,
  joining: null as Joining | null,
  signedIn: false,
  listed: false
}

let rev = 0
const listeners = new Set<() => void>()
const eventListeners = new Set<(event: RoomEvent) => void>()
let stillTimer: ReturnType<typeof setTimeout> | null = null

export function changed(room?: Room | null, { bubbles = true }: { bubbles?: boolean } = {}) {
  if (room) {
    room.rev++
    if (bubbles) room.bubbles++
  }
  rev++
  for (const fn of [...listeners]) {
    try {
      fn()
    } catch (err) {
      console.error('rooms listener', err)
    }
  }
}

export function emit(event: RoomEvent) {
  for (const fn of [...eventListeners]) {
    try {
      fn(event)
    } catch (err) {
      console.error('rooms event listener', err)
    }
  }
}

export function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function revision() {
  return rev
}

export function onEvent(fn: (event: RoomEvent) => void) {
  eventListeners.add(fn)
  return () => {
    eventListeners.delete(fn)
  }
}

// the native stack doesn't freeze the screen right under the top one
export function useRevision(held = false) {
  const kept = useRef(rev)
  if (!held) kept.current = rev
  const snap = useCallback(() => (held ? kept.current : rev), [held])
  return useSyncExternalStore(subscribe, snap)
}

export function useRoom(id: string | null | undefined) {
  const snap = useCallback(() => (id ? (rooms.get(id)?.rev ?? -1) : -1), [id])
  useSyncExternalStore(subscribe, snap)
  return id ? (rooms.get(id) ?? null) : null
}

export function useListed() {
  return useSyncExternalStore(subscribe, () => state.listed)
}

export function useJoining(held = false) {
  useRevision(held)
  return state.joining ? { ...state.joining, still: stillWaiting() } : null
}

export function roomFor(id: string): Room {
  let room = rooms.get(id)
  if (!room) {
    room = {
      id,
      name: null,
      invite: null,
      photo: null,
      at: 0,
      rev: 0,
      bubbles: 0,
      history: [],
      known: new Set(),
      askedOlder: false,
      olderFailed: 0,
      reachedStart: false,
      loaded: false,
      newFrom: null,
      readAtOpen: null,
      members: new Map(),
      peers: 0,
      typing: [],
      receipts: {},
      delivered: {},
      pins: [],
      reactions: {},
      joined: null,
      syncing: false,
      here: false,
      refused: false,
      broken: false,
      waiting: false,
      banned: false,
      chatMuted: false,
      call: [],
      callInfo: {},
      calls: [],
      meetings: [],
      tasks: [],
      secure: null,
      direct: null
    }
    rooms.set(id, room)
  }
  return room
}

export function getRoom(id: string | null | undefined) {
  return id ? (rooms.get(id) ?? null) : null
}

export function forgetRoom(id: string) {
  rooms.delete(id)
  for (const [invite, roomId] of joinedBy) if (roomId === id) joinedBy.delete(invite)
  if (state.current === id) state.current = null
  forgetPrefs(new Set([id]))
}

export function resetRooms() {
  state.listed = false
  rooms.clear()
  joinedBy.clear()
  state.current = null
  state.creating = false
  state.joining = null
}

export function listedRooms() {
  const at = (room: Room) => (Number.isFinite(room.at) ? room.at : 0)
  return [...rooms.values()].filter((room) => room.name !== null).sort((a, b) => at(a) - at(b))
}

export function roomLook(room: Room) {
  return lookOf(room.name || room.id)
}

export function authorOf(room: Room, message: Message) {
  const member = room.members.get(message.from)
  if (member) return { ...member, legacy: false }
  const mine = getMe()
  if (message.mine && mine) {
    return { key: mine.key, tag: mine.tag, name: mine.name, look: mine.look, legacy: false }
  }
  return {
    key: message.from,
    tag: message.legacy ? '' : tagOf(message.from),
    name: message.legacy ? String(message.from || '').slice(0, 8) : null,
    look: lookOf(message.from),
    legacy: !!message.legacy
  }
}

export function nameOf(room: Room, key: string) {
  const member = room.members.get(key)
  return member?.name || tagOf(key)
}

export function forgetRoomsHere() {
  const ids = new Set(rooms.keys())
  if (ids.size > 0) forgetPrefs(ids)
}

export function markRead(room: Room) {
  const newest = room.history[room.history.length - 1]
  if (!newest) return
  if (setLastRead(room, newest.id)) bus.send({ type: 'read', roomId: room.id, until: newest.id })
}

export function isLine(message: Message) {
  return (
    !!message.left ||
    !!message.joined ||
    !!message.removed ||
    message.renamed !== undefined ||
    message.pictured !== undefined
  )
}

export function inMainChat(message: Message) {
  return !message.thread || message.also === true
}

export type Thread = { replies: Message[]; last: Message | null; people: string[] }

export function threadsOf(room: Room) {
  const threads = new Map<string, Thread>()
  for (const message of room.history) {
    if (!message.thread || message.deleted || isBlocked(room, message)) continue
    let thread = threads.get(message.thread)
    if (!thread) threads.set(message.thread, (thread = { replies: [], last: null, people: [] }))
    thread.replies.push(message)
    thread.last = message
  }
  for (const thread of threads.values()) {
    for (let i = thread.replies.length - 1; i >= 0; i--) {
      const from = thread.replies[i].from
      if (!thread.people.includes(from)) thread.people.push(from)
    }
  }
  return threads
}

export function isBlocked(room: Room, message: Message) {
  return !!room.members.get(message.from)?.blocked
}

export function presentMembers(room: Room) {
  return [...room.members.values()].filter((member) => !member.left)
}

export function onlineMembers(room: Room) {
  return [...room.members.values()].filter((member) => member.online)
}

export function peersOnline() {
  const keys = new Set<string>()
  for (const room of rooms.values()) {
    for (const member of room.members.values()) {
      if (member.online && !member.me) keys.add(member.key)
    }
  }
  return keys.size
}

export function myRole(room: Room) {
  const mine = [...room.members.values()].find((member) => member.me)
  if (!mine) return 'member'
  if (mine.owner) return 'owner'
  return mine.role === 'admin' || mine.role === 'moderator' ? mine.role : 'member'
}

export function roomTitle(room: Room) {
  return room.direct?.name || room.name || ''
}

export function isOwner(room: Room) {
  return myRole(room) === 'owner'
}

export function mayRun(room: Room) {
  if (room.banned) return false
  const role = myRole(room)
  return room.secure ? role === 'owner' : role === 'owner' || role === 'admin'
}

export function startsGroup(previous: Message | null | undefined, message: Message) {
  return (
    !previous ||
    previous.from !== message.from ||
    message.at - previous.at > GROUP_GAP ||
    new Date(previous.at).toDateString() !== new Date(message.at).toDateString()
  )
}

export function openRoom(id: string) {
  const room = rooms.get(id)
  if (!room) return
  if (state.current !== id) {
    state.current = id
    const lastRead = lastReadOf(room)
    room.newFrom = lastRead
      ? (room.history.find((m) => m.id > lastRead && !m.mine && !isLine(m) && inMainChat(m))?.id ??
        null)
      : null
    room.readAtOpen = lastRead
    if (!room.syncing && !room.refused) bus.send({ type: 'get-tasks', roomId: id })
    changed(room)
  }
}

export function closeRoom(id: string) {
  if (state.current === id) {
    state.current = null
    changed()
  }
}

export function askOlder(room: Room) {
  if (room.askedOlder || room.reachedStart || room.history.length === 0) return
  room.askedOlder = true
  bus.send({ type: 'older', roomId: room.id, before: room.history[0].id })
}

export function create(name: string, { secure = false, capacity = 2 } = {}) {
  const clean = name.trim()
  if (!clean || state.creating) return false
  state.creating = true
  bus.send(
    secure
      ? { type: 'add-room', name: clean, secure: true, capacity }
      : { type: 'add-room', name: clean }
  )
  changed()
  return true
}

export function creating() {
  return state.creating
}

export function join(invite: string) {
  if (state.joining) return false
  state.joining = { invite, since: performance.now() }
  bus.send({ type: 'join-room', invite })
  if (stillTimer) clearTimeout(stillTimer)
  stillTimer = setTimeout(() => changed(), STILL_AFTER)
  changed()
  return true
}

export function joining() {
  return state.joining
}

export function stillWaiting() {
  return state.joining !== null && performance.now() - state.joining.since >= STILL_AFTER
}

export const joinedBy = new Map<string, string>()

export function joinedRoom(invite: string) {
  return joinedBy.get(invite)
}

export function endJoin() {
  const was = state.joining
  state.joining = null
  if (stillTimer) clearTimeout(stillTimer)
  stillTimer = null
  return was
}

export function cancelJoin() {
  const was = endJoin()
  if (!was) return
  bus.send({ type: 'cancel-join', invite: was.invite })
  changed()
}

export function leave(room: Room) {
  bus.send({ type: 'leave-room', roomId: room.id })
}
