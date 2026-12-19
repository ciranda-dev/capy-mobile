// The rooms, as the desktop's renderer/js/views/chat/state.js keeps them, and the worker's messages
// that feed them (chat.js's wireWorker). One store for every screen: the Rooms tab (B1), a room's
// chat (B3), its info pages and the call read the same rooms, so an unread count or a typing line
// is the same everywhere. Owned by the rooms area; chat and call import it read-only plus the
// actions below (ask the rooms area for more).
//
// API
//   init()                          wires the bus once (App.tsx, after bus.start())
//   subscribe(fn) / revision()      every change bumps the revision (useSyncExternalStore)
//   useRevision()                   hook: re-renders on any change, returns the revision
//   useRoom(id)                     hook: the room (or null), re-rendering when it changes
//   useListedRooms()                hook: the rooms on the list, in the list's order
//   useJoining()                    hook: the join that waits ({ invite, since, still }) or null
//   rooms                           Map id -> Room (mutable: read it, don't write it)
//   roomFor(id), getRoom(id), listedRooms(), roomOrder(list), activityOf(room)
//   lastMessage(room), unreadCount(room), unreadMentions(room), previewOf(room), textOf(message)
//   nameOf(room, key), authorOf(room, message), presentMembers(room), onlineMembers(room),
//   peersOnline(), myRole(room), isOwner(room), mayRun(room), roomLook(room)
//   isLine(message), inMainChat(message), isBlocked(room, message), startsGroup(prev, message)
//   threadsOf(room), threadReadOf(room, rootId), setThreadRead(room, rootId, id),
//   threadUnread(room, thread, rootId)
//   lastReadOf(room), setLastRead(room, id), markRead(room)       (markRead sends 'read' too)
//   isMuted(room), setMuted(room, on), isPinnedRoom(room), setPinnedRoom(room, on)
//                                   (15.13: they follow the account, followAccount on each 'rooms')
//   openRoom(id) / closeRoom(id)    the chat screen says which room is on screen (newFrom,
//                                   readAtOpen, asks for its tasks); current() reads it
//   askOlder(room)                  a page of older messages ('older')
//   create(name, { secure, capacity })   'add-room'
//   join(invite) / cancelJoin()     'join-room' / 'cancel-join', with the join's state here
//   joinedRoom(invite)              the room a join of that invite ended in
//   leave(room)                     'leave-room'
//   onEvent(fn)                     { type: 'landed', roomId, how: 'created' | 'joined' }
//                                   { type: 'already-in', roomId, rejoined }
//                                   { type: 'create-failed' } { type: 'join-failed', message, invite }
//                                   { type: 'gone', roomId, erased?: reason } (left or erased)
//                                   { type: 'fresh', roomId, messages } (new messages, for alerts)
//                                   { type: 'error', request, roomId, message } (any worker error)
import { useCallback, useRef, useSyncExternalStore } from 'react'
import * as bus from '../worker/bus'
import * as settings from './settings'
import { t } from '../i18n'
import { lookOf } from '../ui/Avatar'
import { getMe } from './me'
import { pollOf } from '../lib/polls'

export const MAX_HISTORY = 10000
const GROUP_GAP = 5 * 60 * 1000 // a pause this long starts a new group of bubbles
const STILL_AFTER = 10 * 60 * 1000 // a join waits this long before its row says it still does

export type Presence = 'active' | 'away' | 'busy' | null

// A person in a room, as the worker's 'members' says them
export type Member = {
  key: string
  tag: string
  name: string | null
  look?: number
  photo?: string | null
  status?: string // their profile's own status text
  presence?: Presence
  online?: boolean
  me?: boolean
  owner?: boolean
  role?: 'owner' | 'admin' | 'moderator' | 'member' | string
  grants?: string[] // the roles you may give them
  runs?: boolean // you may mute, remove or let them back in
  verified?: boolean
  blocked?: boolean
  banned?: boolean
  muted?: boolean
  left?: boolean
  [field: string]: any
}

// A message of the room's history, as the worker's 'messages' says it (ids start with the time)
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
  [field: string]: any
}

export type Room = {
  id: string
  name: string | null // set once the room is on the list
  invite: string | null
  photo: string | null
  at: number
  rev: number // bumped on every change of this room
  // bumped on every change a message's bubble can show (all but who's typing, how many devices are
  // connected and who is in the call): the chat redraws its bubbles only then
  bubbles: number
  history: Message[]
  known: Set<string>
  askedOlder: boolean
  olderFailed: number // pages of older messages the worker couldn't give: a jump waiting on one ends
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
  // not open here yet (the worker's `syncing`): `here` when this phone holds the room (it was in
  // it: it opens with what it has), `waiting` too when it waits for a member to let it in; neither
  // when it comes over from your other devices, with nothing of it on this phone yet
  syncing: boolean
  here: boolean
  refused: boolean
  broken: boolean // 1.0.11: it couldn't open on this device; Capy tries again at the next start
  waiting: boolean
  banned: boolean
  chatMuted: boolean
  call: { key: string; ms?: number; speaking?: boolean; me?: boolean; [f: string]: any }[]
  callInfo: { callId?: string | null; callMs?: number; limit?: number | null }
  calls: any[]
  meetings: any[]
  tasks: Task[]
  secure: { capacity?: number; eraseAt?: number; [f: string]: any } | null
}

type Joining = { invite: string; since: number }
export type RoomEvent =
  | { type: 'landed'; roomId: string; how: 'created' | 'joined' }
  | { type: 'already-in'; roomId: string; rejoined: boolean }
  | { type: 'create-failed' }
  | { type: 'join-failed'; message: string; invite: string }
  | { type: 'gone'; roomId: string; erased?: string }
  | { type: 'fresh'; roomId: string; messages: Message[] }
  | { type: 'error'; request: string; roomId?: string; message: string }

export const rooms = new Map<string, Room>()
const state = {
  current: null as string | null, // the room the chat screen shows
  creating: false,
  joining: null as Joining | null,
  signedIn: false
}

// ---- the store's plumbing --------------------------------------------------------------------

let rev = 0
const listeners = new Set<() => void>()
const eventListeners = new Set<(event: RoomEvent) => void>()
let stillTimer: ReturnType<typeof setTimeout> | null = null

// bubbles: false for a change no message's bubble shows (who's typing, the devices connected, who
// is in the call), which then redraws the chat's list and header but none of its bubbles
function changed(room?: Room | null, { bubbles = true }: { bubbles?: boolean } = {}) {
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

// What the screens show of a room's call: who is in it (you or not), its id and its limit
function callLook(room: Room) {
  const people = Array.isArray(room.call) ? room.call : []
  return JSON.stringify([
    room.callInfo?.callId ?? null,
    room.callInfo?.limit ?? null,
    people.map((person: any) => [person?.key, person?.me === true])
  ])
}

function emit(event: RoomEvent) {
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

// held: a screen under another (the Rooms list under a chat) redraws for none of the changes
// meanwhile, and catches up at once when it shows again. The native stack doesn't freeze the screen
// right under the one on top, and the list redrew with every message the chat got (0.0.3 item 12)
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

export function useListedRooms(held = false) {
  useRevision(held)
  return roomOrder(listedRooms())
}

export function useJoining(held = false) {
  useRevision(held)
  return state.joining ? { ...state.joining, still: stillWaiting() } : null
}

// ---- rooms -----------------------------------------------------------------------------------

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
      secure: null
    }
    rooms.set(id, room)
  }
  return room
}

export function getRoom(id: string | null | undefined) {
  return id ? (rooms.get(id) ?? null) : null
}

export function current() {
  return state.current
}

// A secure room erased, or a room you left: nothing of it stays, nor in this phone's settings
function forgetRoom(id: string) {
  rooms.delete(id)
  if (state.current === id) state.current = null
  const lastRead = { ...(settings.get('lastRead') || {}) }
  delete lastRead[id]
  settings.set('lastRead', lastRead)
  const threadRead = { ...(settings.get('threadRead') || {}) }
  delete threadRead[id]
  settings.set('threadRead', threadRead)
  for (const key of ['mutedRooms', 'pinnedRooms']) {
    settings.set(
      key,
      (settings.get(key) || []).filter((other: string) => other !== id)
    )
  }
}

function resetRooms() {
  rooms.clear()
  state.current = null
  state.creating = false
  state.joining = null
}

export function listedRooms() {
  const at = (room: Room) => (Number.isFinite(room.at) ? room.at : 0)
  return [...rooms.values()].filter((room) => room.name !== null).sort((a, b) => at(a) - at(b))
}

// A room's colour comes from its name, which every member sees
export function roomLook(room: Room) {
  return lookOf(room.name || room.id)
}

export function tagOf(key: unknown) {
  return typeof key === 'string' ? key.slice(0, 4) : ''
}

// Who wrote a message, from the room's members (messages from before 1.6 carry a device key)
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

export function isMuted(room: Room) {
  return (settings.get('mutedRooms') || []).includes(room.id)
}

export function setMuted(room: Room, muted: boolean) {
  const list = (settings.get('mutedRooms') || []).filter((id: string) => id !== room.id)
  if (muted) list.push(room.id)
  settings.set('mutedRooms', list)
  ask(room.id, 'muted', muted)
  bus.send({ type: 'set-room-muted', roomId: room.id, muted }) // 15.13: on every device of yours
}

export function isPinnedRoom(room: Room) {
  return (settings.get('pinnedRooms') || []).includes(room.id)
}

// A room pinned now goes on top of the ones pinned before
export function setPinnedRoom(room: Room, pinned: boolean) {
  const list = (settings.get('pinnedRooms') || []).filter((id: string) => id !== room.id)
  if (pinned) list.unshift(room.id)
  settings.set('pinnedRooms', list)
  ask(room.id, 'pinned', pinned)
  bus.send({ type: 'set-room-pinned', roomId: room.id, pinned }) // 15.13: on every device of yours
}

// 15.13 (the desktop's chat/state.js followAccount, 0.0.2 item 17): pinned, muted and read follow
// the account, so every device of yours says the same. The rooms list brings the account's word on
// each room (`prefs`: pinned and muted true, false or null where it has none yet, `pinnedAt`,
// `read`; null for a room on no list, a secure room) and the settings keep it, the cache the list
// paints from at once. Where the list has no word, or this phone just asked for something the list
// doesn't say yet (for ASKED_FOR at most), the settings keep theirs. Read only goes forward
const ASKED_FOR = 10000
const asked = new Map<string, { value: boolean; until: number }>() // `${id}\n${name}` -> asked

function ask(id: string, name: 'pinned' | 'muted', value: boolean) {
  asked.set(id + '\n' + name, { value, until: Date.now() + ASKED_FOR })
}

export function followAccount(list: unknown) {
  const said = new Map<string, any>()
  for (const item of Array.isArray(list) ? list : []) {
    const prefs = item?.prefs
    if (typeof item?.id === 'string' && prefs && typeof prefs === 'object') said.set(item.id, prefs)
  }
  // The list's true or false for a room, or null to keep what the settings say
  const word = (id: string, name: 'pinned' | 'muted'): boolean | null => {
    const value = said.get(id)?.[name]
    const key = id + '\n' + name
    const wanted = asked.get(key)
    if (wanted && (wanted.until <= Date.now() || wanted.value === value)) asked.delete(key)
    else if (wanted) return null
    return typeof value === 'boolean' ? value : null
  }
  const number = (value: unknown) => (Number.isFinite(value) ? (value as number) : 0)
  const pinned: string[] = settings.get('pinnedRooms') || []
  const pins = new Map(
    [...new Set([...pinned, ...said.keys()])].map((id) => [id, word(id, 'pinned')])
  )
  const fromList = [...said]
    .filter(([id]) => pins.get(id) === true)
    .sort(([a, p], [b, q]) => number(q.pinnedAt) - number(p.pinnedAt) || (a < b ? -1 : 1))
    .map(([id]) => id)
  const nextPinned = [...pinned.filter((id) => pins.get(id) === null), ...fromList]
  if (nextPinned.join('\n') !== pinned.join('\n')) settings.set('pinnedRooms', nextPinned)

  const muted: string[] = settings.get('mutedRooms') || []
  const mutes = new Map(
    [...new Set([...muted, ...said.keys()])].map((id) => [id, word(id, 'muted')])
  )
  const nextMuted = [...mutes].filter(
    ([id, on]) => on === true || (on === null && muted.includes(id))
  )
  if (nextMuted.length !== muted.length || nextMuted.some(([id]) => !muted.includes(id))) {
    settings.set(
      'mutedRooms',
      nextMuted.map(([id]) => id)
    )
  }

  const read = { ...(settings.get('lastRead') || {}) }
  let moved = false
  for (const [id, prefs] of said) {
    if (typeof prefs.read === 'string' && prefs.read > (read[id] || '')) {
      read[id] = prefs.read
      moved = true
    }
  }
  if (moved) settings.set('lastRead', read)
}

// "Log out and erase": what this phone's settings keep per room (pinned, muted, read, threads
// read) goes for every room of the identity erased, as it goes for a room left
export function forgetRoomsHere() {
  const ids = new Set(rooms.keys())
  if (ids.size === 0) return
  for (const key of ['lastRead', 'threadRead']) {
    const all = { ...(settings.get(key) || {}) }
    for (const id of ids) delete all[id]
    settings.set(key, all)
  }
  for (const key of ['mutedRooms', 'pinnedRooms']) {
    settings.set(
      key,
      (settings.get(key) || []).filter((id: string) => !ids.has(id))
    )
  }
}

// "Log out and erase": the identity's mark goes from the settings file with the rest of it
export function forgetRoomPrefsMigrated(key: string) {
  const all = { ...(settings.get('roomPrefsMigrated') || {}) }
  if (!(key in all)) return
  delete all[key]
  settings.set('roomPrefsMigrated', all)
}

// The first start with 15.13 on this phone: what it kept goes to the account, which adds it only
// where its list has no word yet. Once per identity, when the worker says it's done
let migrating = false

export function migrateRoomPrefs() {
  const me = getMe()
  if (!me?.key || migrating || (settings.get('roomPrefsMigrated') || {})[me.key]) return
  migrating = true
  const off = bus.on((message) => {
    if (message.type !== 'room-prefs-migrated') return
    off()
    migrating = false
    if (message.done !== true) return // this phone can't write in the account yet: next time
    settings.set('roomPrefsMigrated', {
      ...(settings.get('roomPrefsMigrated') || {}),
      [me.key]: true
    })
  })
  bus.send({
    type: 'migrate-room-prefs',
    pinned: settings.get('pinnedRooms') || [],
    muted: settings.get('mutedRooms') || [],
    lastRead: settings.get('lastRead') || {}
  })
}

// When something last happened in a room: its newest message, or when you joined or made it
export function activityOf(room: Room) {
  return Math.max(lastMessage(room)?.at || 0, room.joined || room.at || 0)
}

// The list's order: the rooms pinned on this phone first, in their pin order, then the others by
// their latest activity, newest first
export function roomOrder(list: Room[]) {
  const pinned: string[] = settings.get('pinnedRooms') || []
  const rank = (room: Room) => {
    const at = pinned.indexOf(room.id)
    return at === -1 ? pinned.length : at
  }
  const number = (value: unknown) => (Number.isFinite(value) ? (value as number) : 0)
  const idOf = (room: Room) => (typeof room.id === 'string' ? room.id : '')
  const activity = new Map(list.map((room) => [room.id, number(activityOf(room))]))
  return [...list].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      activity.get(b.id)! - activity.get(a.id)! ||
      number(b.at) - number(a.at) ||
      (idOf(a) < idOf(b) ? -1 : idOf(a) > idOf(b) ? 1 : 0)
  )
}

export function lastReadOf(room: Room): string {
  return (settings.get('lastRead') || {})[room.id] || ''
}

export function setLastRead(room: Room, id: string) {
  const all = { ...(settings.get('lastRead') || {}) }
  if ((all[room.id] || '') >= id) return false
  all[room.id] = id
  settings.set('lastRead', all)
  return true
}

// Everything in the room read up to its newest message, here and (a receipt) for the others
export function markRead(room: Room) {
  const newest = room.history[room.history.length - 1]
  if (!newest) return
  if (setLastRead(room, newest.id)) bus.send({ type: 'read', roomId: room.id, until: newest.id })
}

// Messages from others newer than the last one read here
export function unreadCount(room: Room) {
  const lastRead = lastReadOf(room)
  let count = 0
  for (let i = room.history.length - 1; i >= 0; i--) {
    const message = room.history[i]
    if (message.id <= lastRead) break
    if (!message.mine && !isLine(message) && !isBlocked(room, message) && inMainChat(message)) {
      count++
    }
  }
  return count
}

// Messages newer than the last one read here that mention me (9.1)
export function unreadMentions(room: Room) {
  const lastRead = lastReadOf(room)
  let count = 0
  for (let i = room.history.length - 1; i >= 0; i--) {
    const message = room.history[i]
    if (message.id <= lastRead) break
    if (message.mentionsMe) count++
  }
  return count
}

// The newest message the room shows: none from someone you blocked (9.3)
export function lastMessage(room: Room) {
  for (let i = room.history.length - 1; i >= 0; i--) {
    if (!isBlocked(room, room.history[i])) return room.history[i]
  }
  return null
}

// A line only the worker writes: someone left, the room renamed, its picture changed
export function isLine(message: Message) {
  return !!message.left || message.renamed !== undefined || message.pictured !== undefined
}

// Whether the room's chat shows this message (a thread's reply only when also sent there)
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

export function threadReadOf(room: Room, rootId: string): string {
  const own = ((settings.get('threadRead') || {})[room.id] || {})[rootId]
  return own || (room.readAtOpen !== null ? room.readAtOpen : lastReadOf(room))
}

export function setThreadRead(room: Room, rootId: string, id: string) {
  if (threadReadOf(room, rootId) >= id) return false
  const all = { ...(settings.get('threadRead') || {}) }
  const mine = { ...(all[room.id] || {}) }
  mine[rootId] = id
  all[room.id] = mine
  settings.set('threadRead', all)
  return true
}

export function threadUnread(room: Room, thread: Thread, rootId: string) {
  const read = threadReadOf(room, rootId)
  return thread.replies.filter((reply) => !reply.mine && reply.id > read).length
}

// A message from someone you blocked (9.3): kept, unseen, until you unblock them
export function isBlocked(room: Room, message: Message) {
  return !!room.members.get(message.from)?.blocked
}

// The people in a room: the list keeps the ones who left (9.10) to name what they wrote
export function presentMembers(room: Room) {
  return [...room.members.values()].filter((member) => !member.left)
}

export function onlineMembers(room: Room) {
  return [...room.members.values()].filter((member) => member.online)
}

// Distinct people online in any room, not counting me
export function peersOnline() {
  const keys = new Set<string>()
  for (const room of rooms.values()) {
    for (const member of room.members.values()) {
      if (member.online && !member.me) keys.add(member.key)
    }
  }
  return keys.size
}

// Your own role in a room: 'owner', 'admin', 'moderator' or 'member'
export function myRole(room: Room) {
  const mine = [...room.members.values()].find((member) => member.me)
  if (!mine) return 'member'
  if (mine.owner) return 'owner'
  return mine.role === 'admin' || mine.role === 'moderator' ? mine.role : 'member'
}

export function isOwner(room: Room) {
  return myRole(room) === 'owner'
}

// The room's owner and its admins rename it, change its picture and run its calls (a secure
// room's owner alone)
export function mayRun(room: Room) {
  if (room.banned) return false
  const role = myRole(room)
  return room.secure ? role === 'owner' : role === 'owner' || role === 'admin'
}

// Bubbles from one person in a row, within a few minutes, form a group
export function startsGroup(previous: Message | null | undefined, message: Message) {
  return (
    !previous ||
    previous.from !== message.from ||
    message.at - previous.at > GROUP_GAP ||
    new Date(previous.at).toDateString() !== new Date(message.at).toDateString()
  )
}

// Put a message in its place by id. Returns its index, or -1 if it was already there.
export function insertMessage(room: Room, message: Message) {
  if (room.known.has(message.id)) return -1
  room.known.add(message.id)
  let i = room.history.length
  while (i > 0 && room.history[i - 1].id > message.id) i--
  room.history.splice(i, 0, message)
  if (room.history.length > MAX_HISTORY) {
    room.known.delete(room.history.shift()!.id)
    room.reachedStart = false
  }
  return i
}

function replaceMessage(room: Room, message: Message) {
  const index = room.history.findIndex((other) => other.id === message.id)
  if (index === -1) return false
  room.history[index] = message
  return true
}

// ---- what a message says where nothing is drawn (the list, a quote, a notification) -------------

const PHOTO = /^image\/(png|jpeg|gif|webp|avif|bmp)$/
const VIDEO = /^video\//
const AUDIO = /^audio\//
const GIF = 'image/gif'
const CAPY_TOKEN = /:capy-([a-z0-9]+(?:-[a-z0-9]+)*):/g

// Code as what it says (no backticks, no language), a Capy emoji as its name in brackets
function plainText(text: string) {
  return text
    .replace(/```[^\n`]*\n?([\s\S]*?)```/g, (_all, inner) => inner.replace(/\n$/, ''))
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(CAPY_TOKEN, (_all, id: string) => '[' + capyName(id) + ']')
}

function capyName(id: string) {
  return id
    .split('-')
    .map((part, i) => (i === 0 ? part.charAt(0).toUpperCase() + part.slice(1) : part))
    .join(' ')
}

export function textOf(message: Message) {
  if (message.deleted) return t('Message deleted')
  if (message.left) return t('left the room')
  if (message.renamed !== undefined) {
    return t('renamed the room to {room}', { room: message.renamed })
  }
  if (message.pictured === 'removed') return t('removed the room’s picture')
  if (message.pictured !== undefined) return t('changed the room’s picture')
  if (message.locked) return t('New message')
  // 1.0.21: a poll says its question; times proposed say for what (the worker's English line)
  const poll = pollOf(message)
  if (poll) return t('Poll · {question}', { question: poll.question })
  if (message.proposal && typeof message.text === 'string') {
    const title = /^Proposed times for “([\s\S]*)”$/.exec(message.text)?.[1]
    if (title !== undefined) return t('Proposed times for “{title}”', { title })
  }
  if (message.sticker) return 'Sticker · ' + message.text
  const text = plainText(typeof message.text === 'string' ? message.text : '')
  const files: any[] = Array.isArray(message.files) ? message.files : []
  // a voice message (7.1) or a video message (3.1): the worker's view says clip, and voice for one
  if (message.clip || message.voice) {
    const what = message.voice ? t('Voice message') : t('Video message')
    return text ? what + ' · ' + text : what
  }
  if (!files.length) return text
  const gifs = files.filter((file) => file?.type === GIF).length
  if (gifs === files.length) {
    const what = gifs === 1 ? '🎞️ GIF' : `🎞️ ${gifs} GIFs`
    return text ? what + ' · ' + text : what
  }
  const photos = files.filter((file) => PHOTO.test(file?.type)).length
  const videos = files.filter((file) => VIDEO.test(file?.type)).length
  const what =
    photos === files.length
      ? photos === 1
        ? t('📷 Photo')
        : t('📷 {count} photos', { count: photos })
      : videos === files.length
        ? videos === 1
          ? t('🎬 Video')
          : t('🎬 {count} videos', { count: videos })
        : files.length === 1
          ? (AUDIO.test(files[0]?.type) ? '🎵 ' : '📎 ') + files[0]?.name
          : t('📎 {count} files', { count: files.length })
  return text ? what + ' · ' + text : what
}

// The room's line in the list: who is in its call, who types, or its last message
export function previewOf(room: Room): { text: string; kind: 'call' | 'typing' | 'message' } {
  if (room.call.length > 0) {
    const names = room.call.map((person) =>
      person.me || person.mine ? t('you') : nameOf(room, person.key)
    )
    return { text: t('In the call: {names}', { names: names.join(', ') }), kind: 'call' }
  }
  if (room.typing.length > 0) {
    const names = room.typing.map((key) => nameOf(room, key))
    return {
      text:
        names.length === 1
          ? t('{name} is typing…', { name: names[0] })
          : t('{count} people are typing…', { count: names.length }),
      kind: 'typing'
    }
  }
  const message = lastMessage(room)
  if (!message) {
    if (room.refused) return { text: t('Didn’t let this device in'), kind: 'message' }
    return {
      text: !room.syncing
        ? t('No messages yet')
        : room.waiting
          ? t('Waiting for a member to let this device in…')
          : room.here
            ? t('Opening…')
            : t('Coming over from your other devices…'),
      kind: 'message'
    }
  }
  const text = textOf(message)
  if (message.mine) return { text: t('you: {text}', { text }), kind: 'message' }
  if (isLine(message)) {
    return { text: nameOf(room, message.from) + ' ' + text, kind: 'message' }
  }
  const member = room.members.get(message.from)
  return { text: member?.name ? member.name + ': ' + text : text, kind: 'message' }
}

// ---- what the screens ask ------------------------------------------------------------------------

// The chat screen shows a room: where its news start, and its tasks
export function openRoom(id: string) {
  const room = rooms.get(id)
  if (!room) return
  if (state.current !== id) {
    state.current = id
    const lastRead = lastReadOf(room)
    room.newFrom = lastRead
      ? (room.history.find((m) => m.id > lastRead && !m.mine && inMainChat(m))?.id ?? null)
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
  state.joining = { invite, since: Date.now() }
  bus.send({ type: 'join-room', invite })
  if (stillTimer) clearTimeout(stillTimer)
  stillTimer = setTimeout(() => changed(), STILL_AFTER)
  changed()
  return true
}

export function joining() {
  return state.joining
}

// The join has waited 10 minutes and nobody let it in yet (13.19)
export function stillWaiting() {
  return state.joining !== null && Date.now() - state.joining.since >= STILL_AFTER
}

const joinedBy = new Map<string, string>()

export function joinedRoom(invite: string) {
  return joinedBy.get(invite)
}

function endJoin() {
  const was = state.joining
  state.joining = null
  if (stillTimer) clearTimeout(stillTimer)
  stillTimer = null
  return was
}

// 13.19: the join called off: the worker stops its pairing and purges what it opened
export function cancelJoin() {
  const was = endJoin()
  if (!was) return
  bus.send({ type: 'cancel-join', invite: was.invite })
  changed()
}

export function leave(room: Room) {
  bus.send({ type: 'leave-room', roomId: room.id })
}

// ---- the worker's messages -----------------------------------------------------------------------

const listOf = (value: unknown): any[] => (Array.isArray(value) ? value : [])
const records = (value: unknown) =>
  listOf(value).filter((item) => item !== null && typeof item === 'object')
const objectOf = (value: unknown) =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as any) : {}

// What a secure room says when it won't let you in (6.3), as the worker words it
const REFUSALS = ['This room is full', 'This invite has expired', 'The room refused this invite']

let wired = false

export function init() {
  if (wired) return
  wired = true
  settings.subscribe(() => changed())
  bus.on(handle)
}

function handle(message: bus.Message) {
  switch (message.type) {
    case 'identity': {
      const before = state.signedIn
      state.signedIn = message.state === 'ready'
      // A log out leaves nothing of the old identity's rooms on screen
      if (!state.signedIn && before) resetRooms()
      changed()
      break
    }
    case 'rooms': {
      const list = records(message.rooms).filter((item) => typeof item.id === 'string')
      const added = list.filter((item) => roomFor(item.id).name === null).map((i) => i.id)
      for (const item of list) {
        const room = roomFor(item.id)
        room.name = typeof item.name === 'string' ? item.name : ''
        room.invite = typeof item.invite === 'string' ? item.invite : null
        room.photo = item.photo ?? null
        room.at = Number.isFinite(item.info?.at) ? item.info.at : 0
        room.joined = Number.isFinite(item.info?.joined) ? item.info.joined : null
        room.secure = item.secure || null
        room.banned = item.banned === true
        room.chatMuted = item.muted === true
        room.syncing = Boolean(item.syncing)
        room.here = item.here === true
        room.refused = Boolean(item.refused)
        room.broken = Boolean(item.broken)
        room.waiting = Boolean(item.waiting)
        room.rev++
      }
      // 15.13: what the account says of each room's pin, mute and read, before the list redraws
      followAccount(list)
      migrateRoomPrefs()
      if (added.length > 0) {
        const id = added[added.length - 1]
        if (state.creating) {
          state.creating = false
          emit({ type: 'landed', roomId: id, how: 'created' })
        } else if (state.joining) {
          joinedBy.set(endJoin()!.invite, id)
          emit({ type: 'landed', roomId: id, how: 'joined' })
        }
      }
      changed()
      break
    }
    case 'room-erased': {
      forgetRoom(message.roomId)
      changed()
      emit({ type: 'gone', roomId: message.roomId, erased: message.reason || 'erased' })
      break
    }
    case 'room-left': {
      forgetRoom(message.roomId)
      changed()
      emit({ type: 'gone', roomId: message.roomId })
      break
    }
    // 13.18: the invite was of a room you're in: that room opens instead
    case 'room-existing': {
      const was = endJoin()
      if (was) joinedBy.set(was.invite, message.roomId)
      changed()
      emit({ type: 'already-in', roomId: message.roomId, rejoined: message.rejoined === true })
      break
    }
    case 'messages': {
      const room = roomFor(message.roomId)
      const firstBatch = !room.loaded
      room.loaded = true
      const fresh = records(message.messages).filter(
        (item) => typeof item.id === 'string' && insertMessage(room, item as Message) !== -1
      ) as Message[]
      if (fresh.length === 0) return
      changed(room)
      if (!firstBatch) {
        const lastRead = lastReadOf(room)
        const news = fresh.filter((item) => item.id > lastRead)
        if (news.length) emit({ type: 'fresh', roomId: room.id, messages: news })
      }
      break
    }
    case 'messages-changed': {
      const room = roomFor(message.roomId)
      const any = records(message.messages).filter((item) => replaceMessage(room, item as Message))
      if (any.length) changed(room)
      break
    }
    case 'older': {
      const room = roomFor(message.roomId)
      room.askedOlder = false
      const list = records(message.messages)
      if (list.length === 0) room.reachedStart = true
      for (const item of list) insertMessage(room, item as Message)
      changed(room)
      break
    }
    case 'members': {
      const room = roomFor(message.roomId)
      room.members = new Map(
        records(message.members)
          .filter((member) => typeof member.key === 'string')
          .map((member) => [member.key, member as Member])
      )
      changed(room)
      break
    }
    case 'call': {
      // Every second while a call runs: the list is kept, and the screens told only when who is in
      // it (or the call itself) changed, which is all they show of it (each telling redraws every
      // screen of the rooms, the call's too)
      const room = roomFor(message.roomId)
      const before = callLook(room)
      room.call = records(message.people) as Room['call']
      // 15.16 (0.0.4 item 12): your other device in the call while this phone isn't: you are in
      // it, once (the room's call pill says Join with you counted, its line names you), never
      // someone else, as the desktop's chat.js adds you
      const me = getMe()
      const mine = Array.isArray(message.mine) ? message.mine.filter(Boolean) : []
      if (me && mine.length > 0 && !room.call.some((person) => person?.me)) {
        room.call.push({ key: me.key, me: false, mine: true })
      }
      room.callInfo = {
        callId: message.callId ?? null,
        callMs: message.callMs,
        limit: message.limit
      }
      if (callLook(room) !== before) changed(room, { bubbles: false })
      break
    }
    case 'tasks': {
      if (message.open) return // someone's question for the open ones only
      const room = roomFor(message.roomId)
      room.tasks = records(message.tasks) as Task[]
      changed(room)
      break
    }
    case 'calls': {
      const room = roomFor(message.roomId)
      room.calls = records(message.calls)
      changed(room)
      break
    }
    case 'meetings': {
      if (typeof message.roomId !== 'string') return
      const room = roomFor(message.roomId)
      room.meetings = records(message.meetings)
      changed(room)
      break
    }
    case 'peers': {
      const room = roomFor(message.roomId)
      const count = Number.isFinite(message.count) ? message.count : 0
      if (count === room.peers) break // the same again: nothing to redraw
      room.peers = count
      changed(room, { bubbles: false })
      break
    }
    case 'typing': {
      // "Ana is typing…" comes and goes while you write too: the chat's list and header redraw for
      // it, its bubbles don't (each redraw of them held the JavaScript thread your keys wait on)
      const room = roomFor(message.roomId)
      const typing = listOf(message.keys).filter((key) => typeof key === 'string')
      if (typing.join('\n') === room.typing.join('\n')) break
      room.typing = typing
      changed(room, { bubbles: false })
      break
    }
    case 'receipts': {
      const room = roomFor(message.roomId)
      room.receipts = objectOf(message.receipts)
      changed(room)
      break
    }
    case 'delivered': {
      const room = roomFor(message.roomId)
      room.delivered = objectOf(message.delivered)
      changed(room)
      break
    }
    case 'reactions': {
      const room = roomFor(message.roomId)
      room.reactions = objectOf(message.reactions)
      changed(room)
      break
    }
    case 'pins': {
      const room = roomFor(message.roomId)
      room.pins = records(message.pins) as Room['pins']
      changed(room)
      break
    }
    case 'error': {
      const { request, roomId } = message
      const text = typeof message.message === 'string' ? message.message : ''
      if (request === 'older' && roomId) {
        const room = rooms.get(roomId)
        if (room) {
          room.askedOlder = false
          room.olderFailed++
          changed(room, { bubbles: false })
        }
      }
      if (request === 'add-room' && state.creating) {
        state.creating = false
        changed()
        emit({ type: 'create-failed' })
      }
      if (request === 'join-room' && state.joining) {
        const was = endJoin()!
        changed()
        emit({
          type: 'join-failed',
          invite: was.invite,
          message: REFUSALS.includes(text)
            ? t('{reason}. Ask whoever invited you for a new invite.', { reason: t(text) })
            : t("That invite doesn't work. Ask for a new one, or check you pasted all of it.")
        })
      }
      emit({ type: 'error', request, roomId, message: text })
      break
    }
  }
}
